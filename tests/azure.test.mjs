import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { rootCertificates } from 'node:tls';
import {
  API_VERSION, buildSnapshot, changeTypes, changedFiles, createAzureClient, deletedThreads, endsPlainly, fetchTransport, isBinary, latestIteration, listedFiles, listedWhole, listingOf, markersInThreads, markerTexts,
  namedPaths, noSuchFile, openThreads, parsePullRequestUrl, pemCertificates, prStatus, prVersions, proxyLabel, pullRequestPage, renamedPaths, restBaseUrl, threadPage, threadPlaces,
} from '../src/azure.mjs';
import { createToolQueue } from '../src/tool-queue.mjs';
import { fakeAzure, azureError, blobId, AZURE_HEADERS, FAKE_PAT } from './fake-azure.mjs';
import { replaced } from './replaced.mjs';

const target = { organization: 'org', project: 'proj', repository: 'repo', pullRequestId: 123 };
const H = 'A'.repeat(40), M = 'B'.repeat(40), T = 'C'.repeat(40);
const pr = (extra = {}) => ({ pullRequestId: 123, status: 'active', title: 'T', description: 'D', isDraft: false,
  repository: { id: 'rid', name: 'repo', project: { id: 'pid', name: 'proj' } },
  lastMergeSourceCommit: { commitId: H }, lastMergeTargetCommit: { commitId: T }, sourceRefName: 'refs/heads/f', targetRefName: 'refs/heads/main', ...extra });
const iterations = [{ id: 1, sourceRefCommit: { commitId: 'd'.repeat(40) }, commonRefCommit: { commitId: M } },
  { id: 2, sourceRefCommit: { commitId: H }, commonRefCommit: { commitId: M }, targetRefCommit: { commitId: T } }];
const run = () => ({ id: 'run1', controller: new AbortController() });
const marker = id => `<!-- azpr-comment:${id.repeat(32)} -->`;
const client = (azure, options = {}) => createAzureClient({ organization: options.organization ?? 'org', pat: FAKE_PAT, queue: createToolQueue({ concurrency: 2, timeoutMs: options.timeoutMs ?? 2000 }),
  retryDelayMs: 1, fetch: options.fetch ?? azure.fetch, onCall: options.onCall, maxArchiveBytes: options.maxArchiveBytes, transport: options.transport });

test('snapshot: latest iteration head against its merge base, lowercased SHAs, normalized unique paths and change types', () => {
  const snapshot = buildSnapshot({ pr: pr(), iterations, complete: true, changes: [
    { changeTrackingId: 1, item: { path: '/src/a.ts' }, changeType: 'edit' },
    { changeTrackingId: 2, item: { path: 'src/b.ts' }, changeType: 'rename, edit', originalPath: '/src/old-b.ts' },
    { item: { path: '/src', isFolder: true, gitObjectType: 'tree' }, changeType: 'edit' },
    { item: { path: '/src/a.ts' }, changeType: 'edit' },
  ] }, target);
  assert.equal(snapshot.head, H.toLowerCase());
  assert.equal(snapshot.base, M.toLowerCase());
  assert.equal(snapshot.baseKind, 'merge-base');
  assert.equal(snapshot.iteration, 2);
  assert.deepEqual(snapshot.files, ['/src/a.ts', '/src/b.ts']);
  assert.deepEqual(snapshot.changes[1], { path: '/src/b.ts', changeType: ['rename', 'edit'], originalPath: '/src/old-b.ts' });
  assert.equal(snapshot.filesComplete, true);
  assert.deepEqual([snapshot.projectId, snapshot.repositoryId, snapshot.status], ['pid', 'rid', 'active']);
  assert.deepEqual(snapshot.snapshotWarnings, []);
});

test('snapshot warnings: no merge base falls back to the target tip; a lagging merge and multiple merge bases are named', () => {
  const noBase = buildSnapshot({ pr: pr({ lastMergeSourceCommit: { commitId: 'e'.repeat(40) }, hasMultipleMergeBases: true }),
    iterations: [{ id: 1, sourceRefCommit: { commitId: H } }], changes: [], complete: true }, target);
  assert.equal(noBase.base, T.toLowerCase());
  assert.equal(noBase.baseKind, 'target');
  assert.equal(noBase.snapshotWarnings.length, 3);
  assert.match(noBase.snapshotWarnings.join(' '), /not finished merging the latest push[\s\S]*no merge base[\s\S]*multiple merge bases/);
  assert.throws(() => buildSnapshot({ pr: pr({ pullRequestId: 9 }), iterations, changes: [], complete: true }, target), /returned PR 9 instead of 123/);
  assert.throws(() => buildSnapshot({ pr: pr({ lastMergeSourceCommit: null, lastMergeTargetCommit: null }), iterations: [], changes: [], complete: true }, target), /no source\/base commit yet/);
});

test('enum, iteration and binary helpers', () => {
  assert.deepEqual(changeTypes(2), ['edit']);
  assert.deepEqual(changeTypes(8 | 2), ['edit', 'rename']);
  assert.deepEqual(changeTypes('rename, edit'), ['rename', 'edit']);
  assert.equal(prStatus(1), 'active');
  assert.equal(prStatus('Completed'), 'completed');
  assert.equal(latestIteration([{ id: 3 }, { id: 7 }, { id: 5 }]).id, 7);
  assert.equal(latestIteration([]), null);
  assert.deepEqual(prVersions(pr(), iterations), { head: H.toLowerCase(), base: M.toLowerCase(), baseKind: 'merge-base', iteration: 2, status: 'active' });
  assert.equal(isBinary(Buffer.from('text\nonly')), false);
  assert.equal(isBinary(Buffer.from([0x47, 0x00, 0x48])), true);
});

test('markers are found in live comments only', () => {
  const found = markersInThreads([
    { id: 1, comments: [{ content: `a ${marker('a')}` }] },
    { id: 2, isDeleted: true, comments: [{ content: marker('b') }] },
    { id: 3, comments: [{ content: marker('c'), isDeleted: true }, { content: `${marker('d')}` }] },
  ]);
  assert.deepEqual([...found.entries()], [[marker('a'), 1], [marker('d'), 3]]);
});

test('a marker is the thread\'s whose opening comment holds it, whatever order the threads are listed in', () => {
  const threads = [
    // A reply that quotes the comment of thread 8.
    { id: 7, comments: [{ id: 1, parentCommentId: 0, content: `own ${marker('a')}` }, { id: 2, parentCommentId: 1, content: `As in ${marker('b')}` }] },
    { id: 8, comments: [{ id: 1, parentCommentId: 0, content: `quoted ${marker('b')}` }] },
    // Comment 1 is gone: a reply that holds its marker opens nothing, and is where that marker is found.
    { id: 9, comments: [{ id: 1, isDeleted: true }, { id: 2, parentCommentId: 1, content: `kept ${marker('c')}` }] },
    // Comment 1 is gone, and a later comment without a parent opens nothing either: its quote yields to thread 15.
    { id: 14, comments: [{ id: 1, isDeleted: true }, { id: 2, parentCommentId: 0, content: `quote ${marker('2')}` }] },
    { id: 15, comments: [{ id: 1, parentCommentId: 0, content: `opener ${marker('2')}` }] },
    // Comments without numbers: the one without a parent opened the thread.
    { id: 10, comments: [{ parentCommentId: 3, content: `reply ${marker('d')}` }, { content: `opener ${marker('e')}` }] },
    { id: 11, comments: [{ content: `opener ${marker('d')}` }] },
    // A thread has one opener: without numbers and parents, a later comment that quotes is not one.
    { id: 12, comments: [{ content: `opener ${marker('f')}` }, { content: `quote ${marker('1')}` }] },
    { id: 13, comments: [{ content: `opener ${marker('1')}` }] },
  ];
  for (const listed of [threads, [...threads].reverse()]) {
    const found = markersInThreads(listed), texts = markerTexts(listed);
    assert.deepEqual(['a', 'b', 'c', 'd', 'e', 'f', '1', '2'].map(id => found.get(marker(id))), [7, 8, 9, 11, 10, 12, 13, 15]);
    assert.deepEqual(['b', 'd', '1', '2'].map(id => texts.get(marker(id))), [`quoted ${marker('b')}`, `opener ${marker('d')}`, `opener ${marker('1')}`, `opener ${marker('2')}`]);
    assert.equal(found.size, 8);
  }
});

test('where the opening comments of two threads hold one marker, the thread listed first is the marker\'s, with its text', () => {
  // AZPR's comment, and a thread that someone opened with a quote of it, hidden marker and all: with the numbers
  // Azure DevOps gives comments, and without them.
  for (const own of [{ id: 1, parentCommentId: 0 }, {}]) {
    const posted = { id: 21, comments: [{ ...own, content: `posted ${marker('a')}` }] }, copied = { id: 22, comments: [{ ...own, content: `copied ${marker('a')}` }] };
    for (const [listed, first] of [[[posted, copied], posted], [[copied, posted], copied]]) {
      assert.deepEqual([...markersInThreads(listed)], [[marker('a'), first.id]], 'The first of two opening comments with one marker decides its thread.');
      assert.deepEqual([...markerTexts(listed)], [[marker('a'), first.comments[0].content]], 'The first of two opening comments with one marker decides its text.');
    }
  }
});

test('a thread that is still open is one that AZPR opened, whose opening comment is still there with its marker and that nobody closed', () => {
  const opened = (id, sign, more = {}) => ({ id, status: 'active', comments: [{ id: 1, parentCommentId: 0, content: `own ${marker(sign)}` }], ...more });
  const open = threads => [...openThreads(threads)].map(([id, markers]) => [id, [...markers]]);
  assert.deepEqual(open([opened(1, 'a'), opened(2, 'b', { status: 'pending' }), opened(3, 'c', { status: 'Active' }), opened(4, 'd', { status: 1 }), opened(5, 'e', { status: 6 })]),
    ['a', 'b', 'c', 'd', 'e'].map((sign, index) => [index + 1, [marker(sign)]]), 'Active and pending, as the service writes them and as numbers.');
  // Any other state was given by someone, or says nothing.
  for (const status of ['fixed', 'wontFix', 'closed', 'byDesign', 'unknown', 2, 3, 4, 5, 0, undefined, null, '']) assert.deepEqual(open([opened(1, 'a', { status })]), [], String(status));
  assert.deepEqual(open([opened(1, 'a', { isDeleted: true })]), [], 'A deleted thread.');
  // The opening comment is gone, and what is left of the thread quotes its marker: nothing of AZPR's is there to close.
  const reply = { id: 2, parentCommentId: 1, content: `> quoted ${marker('a')}` };
  assert.deepEqual(open([opened(1, 'a', { comments: [{ id: 1, isDeleted: true, content: marker('a') }, reply] }), opened(2, 'a', { comments: [{ id: 1, isDeleted: true }, reply] })]), []);
  // A person's thread whose opening comment holds no marker, though a reply quotes one, is not AZPR's.
  assert.deepEqual(open([opened(1, 'a', { comments: [{ id: 1, parentCommentId: 0, content: 'A question.' }, reply] }), { id: 2, status: 'active' }, { id: 3, status: 'active', comments: [{ id: 1 }] }, null]), []);
  // One with a reply stays open, and is known by the markers of its opening comment alone.
  assert.deepEqual(open([opened(7, 'a', { comments: [{ id: 1, parentCommentId: 0, content: `${marker('a')} ${marker('b')}` }, { id: 2, parentCommentId: 1, content: marker('c') }] })]), [[7, [marker('a'), marker('b')]]]);
  // A marker in the opening comments of two threads says of neither whose it is: someone copied AZPR's comment, hidden
  // marker and all, into a thread of their own. Which came first, and that one of them was closed, does not settle it.
  const both = opened(9, 'a', { comments: [{ id: 1, parentCommentId: 0, content: `${marker('a')} ${marker('b')}` }] });
  for (const threads of [[opened(8, 'a'), both], [both, opened(8, 'a')], [opened(8, 'a', { status: 'fixed' }), both]]) assert.deepEqual(open(threads), [[9, [marker('b')]]]);
  assert.deepEqual(open([opened(8, 'a', { isDeleted: true }), opened(9, 'a')]), [[9, [marker('a')]]], 'One that is deleted holds nothing.');
  assert.deepEqual(open([opened(8, 'a', { comments: [{ id: 1, parentCommentId: 0, content: `${marker('a')} ${marker('a')}` }] })]), [[8, [marker('a')]]], 'Twice in one comment is once.');
});

test('a thread is reached by the file it stands on where the Files tab shows that, and otherwise by the second its opening comment was posted in, unless another comment on the PR has it too', () => {
  const files = new Set(['/src/a.ts', '/src/b.ts']), POSTED = '2026-12-26T04:19:58.833Z', SECOND = Date.UTC(2026, 11, 26, 4, 19, 58) / 1000;
  const threadPlace = (threads, id, shown) => threadPlaces(threads, shown)(id);
  const thread = (id, publishedDate, filePath, more = {}) => ({ id, status: 'active', threadContext: filePath ? { filePath, rightFileStart: { line: 3, offset: 1 } } : null, comments: [{ id: 1, parentCommentId: 0, content: 'A comment.', publishedDate }], ...more });
  // The file is the thread's own, wherever it is listed, and no time is needed with it.
  const others = [thread(2, POSTED, '/src/b.ts'), thread(3, '2026-12-26T04:20:00Z')];
  for (const threads of [[thread(1, POSTED, '/src/a.ts'), ...others], [...others, thread(1, POSTED, '/src/a.ts')]]) assert.deepEqual(threadPlace(threads, 1, files), { path: '/src/a.ts' });
  // A file that the tab does not show, under any spelling of its own, and a comment on no file.
  for (const path of ['/src/gone.ts', '/src/A.ts', 'src/a.ts', null]) assert.deepEqual(threadPlace([thread(1, POSTED, path), thread(3, '2026-12-26T04:20:00Z')], 1, files), { posted: SECOND }, String(path));
  assert.deepEqual(threadPlace([{ ...thread(1, POSTED), threadContext: undefined }], 1, files), { posted: SECOND });
  // The second is cut, not rounded, and it is the opening comment's: not the thread's date, nor a reply's.
  const answered = { ...thread(1, '2026-12-26T04:19:58.999Z'), publishedDate: '2026-12-26T04:19:50Z', comments: [{ id: 2, parentCommentId: 1, content: 'A reply.', publishedDate: '2026-12-26T05:00:00Z' }, { id: 1, parentCommentId: 0, content: 'A comment.', publishedDate: '2026-12-26T04:19:58.999Z' }] };
  assert.deepEqual(threadPlace([answered, thread(2, '2026-12-26T04:19:57.999Z'), thread(3, '2026-12-26T04:19:59.000Z')], 1, files), { posted: SECOND });
  // Another comment of that second takes it away: of another thread, also one with a file, a reply (of the thread itself too), or one that was deleted.
  const beside = [thread(2, '2026-12-26T04:19:58.001Z'), thread(2, '2026-12-26T04:19:58Z', '/src/b.ts'), thread(2, '2026-12-26T04:00:00Z', null, { comments: [{ id: 1, content: 'x', publishedDate: '2026-12-26T04:00:00Z' }, { id: 2, parentCommentId: 1, content: 'y', publishedDate: '2026-12-26T04:19:58.5Z' }] }),
    thread(2, '2026-12-26T04:19:58.2Z', null, { isDeleted: true, comments: [{ id: 1, isDeleted: true, publishedDate: '2026-12-26T04:19:58.2Z' }] })];
  for (const other of beside) for (const threads of [[thread(1, POSTED), other], [other, thread(1, POSTED)]]) assert.deepEqual(threadPlace(threads, 1, files), {}, JSON.stringify(other));
  assert.deepEqual(threadPlace([thread(1, POSTED, null, { comments: [{ id: 1, parentCommentId: 0, content: 'A comment.', publishedDate: POSTED }, { id: 2, parentCommentId: 1, content: 'A reply.', publishedDate: '2026-12-26T04:19:58.9Z' }] })], 1, files), {});
  // A date that says nothing names no comment, whether it stands alone or beside others, and takes no other comment's name away.
  for (const date of [undefined, null, '', 'yesterday', 0, 1798258798000, { toString: null }]) {
    for (const others of [[], [thread(2, date)], [thread(2, '2026-12-26T04:20:00Z')]]) assert.deepEqual(threadPlace([thread(1, date), ...others], 1, files), {}, `${typeof date} ${JSON.stringify(date)}`);
    assert.deepEqual(threadPlace([thread(1, POSTED), thread(2, date), thread(3, date)], 1, files), { posted: SECOND }, `${typeof date} ${JSON.stringify(date)}`);
  }
  // Entries without comments are no comments.
  assert.deepEqual(threadPlace([null, { id: 4 }, thread(1, POSTED)], 1, files), { posted: SECOND });
  const place = threadPlaces([thread(1, POSTED), thread(2, '2026-12-26T04:20:00Z', '/src/a.ts'), thread(3, '2026-12-26T04:20:01Z', '/src/gone.ts')], files);
  assert.deepEqual([1, 2, 3, 4].map(place), [{ posted: SECOND }, { path: '/src/a.ts' }, { posted: SECOND + 3 }, {}]);
  // All the threads are gone through once, not again for each one that is asked for.
  let reads = 0;
  const many = Array.from({ length: 100 }, (_, index) => ({ id: index + 1, get comments() { reads++; return [{ id: 1, content: 'A comment.', publishedDate: new Date(Date.UTC(2026, 11, 26) + index * 1000).toISOString() }]; } })), each = threadPlaces(many, files);
  assert.equal(many.filter(({ id }) => each(id).posted).length, 100);
  assert.ok(reads <= 1000, `${reads} reads of the comments of 100 threads`);
});

test('the address of a thread is the Files tab at its file, or the overview, with the second of its comment where that is known, and reads back as the PR', () => {
  const page = 'https://dev.azure.com/org/proj/_git/repo/pullrequest/12', target = parsePullRequestUrl(page);
  assert.equal(threadPage(target, { thread: 345 }), `${page}?discussionId=345`);
  assert.equal(threadPage(target, { thread: 345, findings: ['F-1'], path: '/src/a.ts' }), `${page}?_a=files&path=/src/a.ts&discussionId=345`);
  assert.equal(threadPage(target, { thread: 345, findings: ['F-1'], posted: 1798258798 }), `${page}?discussionId=345#1798258798`);
  // A path that holds what an address, Markdown or a terminal reads as its own comes back whole, and stands there encoded.
  for (const path of ['/a b/c#d?e&f=g%20.ts', "/it's (a) [b]/*c* `d` _e_ <f>.ts", '/src/a+b;c,d:e@f$g!.ts', '/專案/檔案.cs', '/"quoted"/end.', '/a\\b|c.ts']) {
    const written = threadPage(target, { thread: 345, path }), read = new URL(written);
    assert.match(written, /\/pullrequest\/12\?_a=files&path=[\w.~%/-]+&discussionId=345$/, path);
    assert.deepEqual([...read.searchParams], [['_a', 'files'], ['path', path], ['discussionId', '345']]);
    assert.equal(pullRequestPage(parsePullRequestUrl(written)), page);
  }
  // Half of a character has no address: it is replaced, and the page is still the PR's.
  assert.equal(threadPage(target, { thread: 345, path: '/src/\ud800.ts' }), `${page}?_a=files&path=/src/%EF%BF%BD.ts&discussionId=345`);
});

test('the page of a PR is written of what its URL named and of nothing else that was typed, and reads back as the same PR', () => {
  const page = 'https://dev.azure.com/org/My%20Project/_git/repo%20%281%29/pullrequest/12';
  for (const typed of ['https://dev.azure.com/org/My%20Project/_git/repo%20(1)/pullrequest/12', 'https://org.visualstudio.com/My%20Project/_git/repo%20(1)/pullrequest/12', 'https://org.visualstudio.com/DefaultCollection/My%20Project/_git/repo%20(1)/pullRequest/12',
    'https://dev.azure.com/org/My%20Project/_git/repo%20(1)/pullrequest/12?_a=files&path=/src/a.ts#top']) {
    assert.equal(pullRequestPage(parsePullRequestUrl(typed)), page, typed);
  }
  // Names that hold what an address, Markdown or a command line reads as its own come back whole, and stand there encoded.
  for (const name of ['a b', 'a#b?c&d=e', 'a+b%20c', "it's (a) [b] *c* `d` _e_ <f>", '"quoted" --publish', '專案 一', 'a/b\\c', '--since', 'e!~.-']) {
    const parts = { organization: 'org', project: name, repository: name, pullRequestId: 7 }, written = pullRequestPage(parts);
    assert.match(written, /^https:\/\/dev\.azure\.com\/org\/[\w.~%-]+\/_git\/[\w.~%-]+\/pullrequest\/7$/, name);
    const { url, ...read } = parsePullRequestUrl(written);
    assert.deepEqual(read, parts, name);
    assert.equal(url, written, name);
  }
});

test('threads whose first comment was deleted on the PR are recognized by ID', () => {
  // Azure DevOps lists a deleted comment without its content (and flags the thread once nothing is left).
  const deleted = deletedThreads([
    { id: 236, isDeleted: true, status: 'active', comments: [{ id: 1, isDeleted: true, commentType: 'text' }] },
    { id: 237, isDeleted: false, comments: [{ id: 1, isDeleted: true, commentType: 'text' }, { id: 2, parentCommentId: 1, content: 'a reply' }] },
    { id: 238, comments: [{ id: 1, content: 'live' }, { id: 2, parentCommentId: 1, isDeleted: true }] },
    { id: 239, comments: [{ id: 1, content: 'live' }] },
    { id: 'x', isDeleted: true, comments: [] },
  ]);
  assert.deepEqual([...deleted], [236, 237], 'A deleted reply leaves the thread live; an ID that is not an integer is ignored.');
});

test('base URL overrides are accepted only for loopback test servers', () => {
  assert.equal(restBaseUrl(), 'https://dev.azure.com');
  assert.equal(restBaseUrl('http://127.0.0.1:4100/'), 'http://127.0.0.1:4100');
  assert.equal(restBaseUrl('https://127.0.0.2:4100'), 'https://127.0.0.2:4100', 'All of 127.0.0.0/8 is loopback.');
  for (const bad of ['https://evil.example', 'http://10.0.0.1:80', 'http://128.0.0.1:1', 'http://127.example:1', 'http://user:p@127.0.0.1:1', 'ftp://127.0.0.1']) assert.throws(() => restBaseUrl(bad), /loopback test server/);
});

test('client: pinned api-version and Basic PAT, paged change list, threads and exact thread bodies', async () => {
  const azure = fakeAzure({ files: Array.from({ length: 2500 }, (_, i) => `/src/f${String(i).padStart(4, '0')}.ts`) });
  const c = client(azure), r = run();
  const snapshot = await c.snapshot(r, target);
  assert.equal(snapshot.files.length, 2500);
  assert.equal(snapshot.filesComplete, true);
  assert.deepEqual(azure.callsTo('changes').map(call => [call.query.$top, call.query.$skip]), [['2000', undefined], ['2000', '2000']]);
  assert.ok(azure.state.calls.every(call => call.query['api-version'] === API_VERSION));
  assert.equal(snapshot.base, azure.state.base);
  assert.deepEqual(await c.versions(r, snapshot), { head: azure.state.head, base: azure.state.base, baseKind: 'merge-base', iteration: 1, status: 'active' });
  const summary = await c.createThread(r, snapshot, { kind: 'summary', content: 'Summary <!-- azpr-comment:' + 'a'.repeat(32) + ' -->' });
  const inline = await c.createThread(r, snapshot, { kind: 'inline', path: '/src/f0001.ts', startLine: 2, startOffset: 1, endLine: 3, endOffset: 9, content: 'Inline' });
  assert.deepEqual([summary.contentMatches, inline.contentMatches], [true, true]);
  const [first, second] = azure.callsTo('createThread').map(call => call.body);
  assert.deepEqual(first, { comments: [{ parentCommentId: 0, content: 'Summary <!-- azpr-comment:' + 'a'.repeat(32) + ' -->', commentType: 1 }], status: 1 });
  assert.deepEqual(second.threadContext, { filePath: '/src/f0001.ts', rightFileStart: { line: 2, offset: 1 }, rightFileEnd: { line: 3, offset: 9 } });
  assert.equal(second.pullRequestThreadContext, undefined, 'Azure DevOps fills the iteration context itself.');
  assert.equal((await c.threads(r, snapshot)).length, 2);
  assert.equal(r.azureCalls, azure.state.calls.length);
});

test('a snapshot is refused where Azure DevOps answers without an iteration list or without a change list, never taken for a PR without files', async () => {
  for (const [route, message] of [['iterations', 'Azure DevOps returned no iteration list.'], ['changes', 'Azure DevOps returned no change list.']]) {
    const azure = fakeAzure();
    azure.state.fail[route] = () => ({ status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: '{}' });
    await assert.rejects(client(azure).snapshot(run(), target), { name: 'AzureError', message });
  }
});

test('client errors: a rejected PAT and not-found are permanent; 5xx, throttling and network failures retry reads only', async () => {
  const records = [];
  const azure = fakeAzure();
  const c = client(azure, { onCall: (_run, record) => records.push(record) });
  const r = run();
  const snapshot = await c.snapshot(r, target);

  azure.state.fail.threads = () => azureError(503, 'ServiceUnavailableException', 'Busy.');
  await assert.rejects(c.threads(r, snapshot), error => error.kind === 'server' && /HTTP 503 ServiceUnavailableException: Busy\.\) after 3 attempts\.$/.test(error.message));
  assert.equal(azure.callsTo('threads').length, 3);
  let throttled = 0;
  azure.state.fail.threads = () => (throttled++ ? undefined : { ...azureError(429, 'RequestBlockedException', 'Slow down.'), headers: { ...AZURE_HEADERS, 'content-type': 'application/json', 'retry-after': '0' } });
  assert.equal((await c.threads(r, snapshot)).length, 0);
  delete azure.state.fail.threads;

  azure.state.fail.createThread = () => azureError(503, 'ServiceUnavailableException', 'Busy.');
  await assert.rejects(c.createThread(r, snapshot, { kind: 'summary', content: 'x' }), error => error.transient && !error.uncertain);
  assert.equal(azure.callsTo('createThread').length, 1, 'Writes are never retried.');
  delete azure.state.fail.createThread;

  await assert.rejects(c.fileContent(r, snapshot, '/missing.txt', snapshot.head), error => error.kind === 'not-found' && /HTTP 404 GitItemNotFoundException: TF401174/.test(error.message));
  assert.equal(azure.callsTo('items').length, 1);
  // Only that 404 says that no file is at the path: one for the repository or the commit says nothing of the file.
  await assert.rejects(c.fileBytes(r, snapshot, '/missing.txt', snapshot.head), error => noSuchFile(error) === true);
  for (const [key, message] of [['GitRepositoryNotFoundException', 'TF401019: The Git repository does not exist.'], ['GitCommitDoesNotExistException', 'TF401029: The commit does not exist.'], ['', 'Not found.']]) {
    azure.state.fail.items = () => azureError(404, key, message);
    await assert.rejects(c.fileBytes(r, snapshot, '/src/Main.java', snapshot.head), error => error.kind === 'not-found' && noSuchFile(error) === false, key);
  }
  delete azure.state.fail.items;
  for (const other of [null, undefined, new Error('x'), { kind: 'not-found' }, { kind: 'server', code: 'GitItemNotFoundException' }]) assert.equal(noSuchFile(other), false);

  azure.state.pat = 'another-valid-token-0123456789abc';
  await assert.rejects(c.threads(r, snapshot), error => error.kind === 'auth' && /rejected the PAT for organization "org" \(HTTP 203\)/.test(error.message));
  assert.equal(azure.callsTo('threads').length, 6, 'Authentication failures are not retried.');
  const serialized = JSON.stringify(records);
  assert.ok(!serialized.includes(FAKE_PAT) && !serialized.includes(Buffer.from(':' + FAKE_PAT).toString('base64')));
  assert.ok(records.some(record => record.call === 'PR threads' && record.status === 503 && record.willRetry === true));

  let failures = 0;
  const flaky = async (url, init) => {
    if (failures++ < 1) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
    return azure.fetch(url, init);
  };
  const d = client(azure, { fetch: flaky });
  azure.state.pat = FAKE_PAT;
  assert.equal((await d.threads(r, snapshot)).length, 0);
  failures = 0;
  await assert.rejects(d.createThread(r, snapshot, { kind: 'summary', content: 'x' }), error => error.kind === 'network' && error.uncertain === true);
});

test('a read that is tried again waits longer the second time, and at least as long as Retry-After asks', async t => {
  // Every wait is recorded and ends at once. Without a per-call timeout the queue sets no timer, so each is a pause.
  const waits = [];
  replaced(t, globalThis, 'setTimeout', original => (done, ms, ...rest) => { waits.push(ms); return original(done, 0, ...rest); });
  const azure = fakeAzure(), snapshot = await client(azure).snapshot(run(), target);
  const c = createAzureClient({ organization: 'org', pat: FAKE_PAT, queue: createToolQueue({ timeoutMs: 0 }), retryDelayMs: 100, fetch: azure.fetch });
  const waited = async (status, retryAfter) => {
    waits.length = 0;
    let refusals = 0;
    azure.state.fail.threads = () => {
      if (++refusals > 2) return undefined;
      const answer = azureError(status, 'RequestBlockedException', 'Slow down.');
      return retryAfter === undefined ? answer : { ...answer, headers: { ...answer.headers, 'retry-after': retryAfter } };
    };
    await c.threads(run(), snapshot);
    assert.equal(waits.length, 2, 'There is one wait before each of the two retries.');
    return [...waits];
  };
  for (const status of [429, 503]) {
    const [first, second] = await waited(status);
    assert.ok(first >= 100 && second > first, `HTTP ${status} without Retry-After: the waits grow from retryDelayMs, not ${first} and ${second} ms.`);
  }
  const asked = await waited(429, '7');
  assert.ok(asked.every(ms => ms >= 7000), `Retry-After: 7 asks for at least 7000 ms before each retry, not ${asked.join(' and ')} ms.`);
  // The header can also name the time. It counts whole seconds.
  const until = await waited(429, new Date(Date.now() + 40_000).toUTCString());
  assert.ok(until.every(ms => ms > 20_000 && ms <= 40_000), `A Retry-After that names a time asks for the wait until then, not ${until.join(' and ')} ms.`);
  assert.deepEqual(await waited(429, '3600'), [60_000, 60_000], 'Retry-After is honoured up to 60 seconds.');
});

test('access: one small read says whether the PAT is accepted for the organization, and is never repeated', async () => {
  const records = [];
  const azure = fakeAzure();
  const c = client(azure, { onCall: (_run, record) => records.push(record) });
  await c.access(run());
  assert.deepEqual(azure.state.calls.map(call => [call.method, call.route, call.path, call.query]), [['GET', 'access', '/org/_apis/git/pullrequests', { $top: '1', 'api-version': API_VERSION }]]);
  // What was refused is told by the error's kind; a person waits for this answer, so a transient failure is not tried again.
  azure.state.fail.access = () => azureError(503, 'ServiceUnavailableException', 'Busy.');
  await assert.rejects(c.access(run()), error => error.kind === 'server' && error.status === 503 && !/attempts/.test(error.message));
  assert.equal(azure.callsTo('access').length, 2);
  azure.state.fail.access = () => ({ status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: '{"count":0}' });
  await assert.rejects(c.access(run()), /returned no pull request list/);
  delete azure.state.fail.access;
  azure.state.pat = 'another-valid-token-0123456789abc';
  await assert.rejects(c.access(run()), error => error.kind === 'auth' && error.status === 203);
  azure.state.pat = FAKE_PAT;
  await assert.rejects(client(azure, { organization: 'elsewhere' }).access(run()), error => error.kind === 'not-found' && error.status === 404);
  // Azure DevOps answers an unknown token with 401 and no content, and an unknown organization with 404 as plain text.
  const answered = (status, type) => client(azure, { fetch: async () => new Response(type ? 'Not found' : null, { status, headers: { ...AZURE_HEADERS, ...(type ? { 'content-type': type } : {}) } }) });
  await assert.rejects(answered(401).access(run()), error => error.kind === 'auth' && error.status === 401);
  await assert.rejects(answered(404, 'text/plain').access(run()), error => error.kind === 'not-found');
  let attempts = 0;
  const refused = client(azure, { fetch: async () => { attempts++; throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); } });
  await assert.rejects(refused.access(run()), error => error.kind === 'network');
  assert.equal(attempts, 1);
  assert.ok(!JSON.stringify(records).includes(FAKE_PAT));
});

test('a create that Azure DevOps answered with success is uncertain where the answer breaks off or cannot be read, and is never sent again', async () => {
  const azure = fakeAzure(), snapshot = await client(azure).snapshot(run(), target);
  const breaking = () => new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('{"id": 10')); },
    pull(controller) { controller.error(Object.assign(new TypeError('terminated'), { cause: { code: 'ECONNRESET' } })); },
  });
  for (const [status, body] of [[200, breaking], [201, breaking], [200, () => '{"id": 10'], [200, () => '']]) {
    azure.state.fail.createThread = () => ({ status, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: body() });
    const before = azure.callsTo('createThread').length;
    await assert.rejects(client(azure).createThread(run(), snapshot, { kind: 'summary', content: 'x' }), error => {
      assert.deepEqual([error.name, error.kind, error.uncertain], ['AzureError', 'network', true]);
      return true;
    });
    assert.equal(azure.callsTo('createThread').length, before + 1);
  }
  // A read has nothing to be uncertain about: it is asked for again.
  let broken = 0;
  azure.state.fail.threads = () => (broken++ ? undefined : { status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: breaking() });
  assert.deepEqual(await client(azure).threads(run(), snapshot), []);
  azure.state.fail.threads = () => ({ status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: breaking() });
  await assert.rejects(client(azure).threads(run(), snapshot), error => error.kind === 'network' && error.uncertain === false);
});

test('a read answered with a page instead of JSON fails as that page says, also where the page breaks off, and is not asked for again', async () => {
  const azure = fakeAzure(), snapshot = await client(azure).snapshot(run(), target);
  const breaking = () => new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('<html><body>Sign in')); },
    pull(controller) { controller.error(Object.assign(new TypeError('terminated'), { cause: { code: 'ECONNRESET' } })); },
  });
  // Azure DevOps' own page is its sign-in page: the token was not accepted. A page without its headers is a proxy's.
  for (const [headers, expected] of [[AZURE_HEADERS, ['auth', 203]], [{}, ['proxy', 200]]]) {
    for (const body of [() => '<html><body>Sign in</body></html>', breaking]) {
      azure.state.fail.threads = () => ({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...headers }, body: body() });
      const before = azure.callsTo('threads').length;
      await assert.rejects(client(azure).threads(run(), snapshot), error => {
        assert.deepEqual([error.name, error.kind, error.status, Boolean(error.transient), Boolean(error.uncertain)], ['AzureError', ...expected, false, false]);
        return true;
      });
      assert.equal(azure.callsTo('threads').length, before + 1, 'A page that is no JSON is no failure of the connection: the read is not tried again.');
    }
  }
});

test('client timeouts abort the request, retry reads and mark writes uncertain', async () => {
  const azure = fakeAzure();
  const c = client(azure, { timeoutMs: 30 });
  const r = run();
  const snapshot = await c.snapshot(r, target);
  let aborted = 0;
  const hang = () => new Promise(() => {});
  azure.state.fail.threads = hang;
  const original = azure.fetch;
  const watching = client(azure, { timeoutMs: 30, fetch: (url, init) => { init.signal.addEventListener('abort', () => aborted++); return original(url, init); } });
  await assert.rejects(watching.threads(r, snapshot), error => error.kind === 'timeout' && error.transient);
  assert.equal(aborted, 3, 'Each timed-out attempt aborts its HTTP request.');
  azure.state.fail.createThread = hang;
  await assert.rejects(c.createThread(r, snapshot, { kind: 'summary', content: 'x' }), error => error.kind === 'timeout' && error.uncertain === true);
});

test('file reads: exact text, binary detection, oversized files and a per-run cache', async () => {
  const azure = fakeAzure({ files: ['/a.json', '/logo.png'], binary: ['/logo.png'], sources: { '/a.json': '{"literal": true}\n' } });
  const c = client(azure), r = run();
  const snapshot = await c.snapshot(r, target);
  assert.equal(await c.fileContent(r, snapshot, '/a.json', snapshot.head), '{"literal": true}\n');
  assert.equal(await c.fileContent(r, snapshot, 'a.json', snapshot.head), '{"literal": true}\n');
  assert.equal(azure.callsTo('items').length, 1, 'The second read is served from the run cache.');
  const binary = await c.readFile(r, snapshot, '/logo.png', snapshot.head);
  assert.deepEqual([binary.binary, binary.size], [true, 8]);
  await assert.rejects(c.fileContent(r, snapshot, '/logo.png', snapshot.head), /binary file/);
  const big = client(azure, { fetch: async () => new Response('x', { status: 200, headers: { 'content-type': 'application/octet-stream', 'content-length': String(11 * 1024 * 1024) } }) });
  assert.equal((await big.readFile(run(), snapshot, '/a.json', snapshot.head)).tooLarge, true);
  const listing = await c.listItems(r, snapshot, '/', snapshot.head);
  assert.deepEqual(listing.map(item => item.path), ['/', '/a.json', '/logo.png']);
});

test('a file or an archive whose download breaks off is read again like any read, and a stopped run ends it at once', async () => {
  const path = '/src/a.ts', azure = fakeAzure({ files: [path], sources: { [path]: 'whole\n' } }), snapshot = await client(azure).snapshot(run(), target);
  const breaking = () => {
    let sent = false;
    return new ReadableStream({ pull(controller) {
      if (sent) return controller.error(Object.assign(new TypeError('terminated'), { cause: { code: 'ECONNRESET' } }));
      sent = true;
      controller.enqueue(new TextEncoder().encode('who'));
    } });
  };
  const cut = () => ({ status: 200, headers: { 'content-type': 'application/octet-stream', ...AZURE_HEADERS }, body: breaking() });
  // An answer without a stream reader is read whole, and breaks off the same way.
  const whole = async (url, init) => {
    const response = await azure.fetch(url, init);
    return { status: response.status, headers: response.headers, arrayBuffer: () => response.arrayBuffer() };
  };
  for (const fetch of [azure.fetch, whole]) {
    const reads = [
      ['readFile', (c, r) => c.readFile(r, snapshot, path, snapshot.head), file => assert.equal(file.text, 'whole\n')],
      ['fileBytes', (c, r) => c.fileBytes(r, snapshot, path, snapshot.head), file => assert.equal(file.latin1, 'whole\n')],
      ['archive', (c, r) => c.archive(r, snapshot, snapshot.head), archive => assert.ok(archive.bytes.length > 22)],
    ];
    for (const [name, read, check] of reads) {
      let broken = 0;
      azure.state.fail.items = () => (broken++ ? undefined : cut());
      const r = run();
      check(await read(client(azure, { fetch }), r));
      assert.deepEqual([broken, r.azureRetries], [2, 1], name);
      broken = 0;
      azure.state.fail.items = () => { broken++; return cut(); };
      await assert.rejects(read(client(azure, { fetch }), run()), error => error.name === 'AzureError' && error.kind === 'network' && error.transient === true && error.uncertain === false &&
        / failed: network error \(ECONNRESET\) after 3 attempts\.$/.test(error.message), name);
      assert.equal(broken, 3, name);
    }
  }
  // A stop while the body is read is no network error: it stays the stop, and nothing is asked for again.
  let asked = 0;
  const r = run(), stopped = new Error('Stopped by a person.');
  const slow = client(azure, { fetch: async (_url, init) => {
    asked++;
    return new Response(new ReadableStream({
      start(controller) { init.signal.addEventListener('abort', () => controller.error(init.signal.reason)); },
      pull() { queueMicrotask(() => r.controller.abort(stopped)); },
    }), { status: 200, headers: { 'content-type': 'application/octet-stream' } });
  } });
  await assert.rejects(slow.readFile(r, snapshot, path, snapshot.head), error => error === stopped);
  assert.deepEqual([asked, r.azureRetries], [1, undefined]);
});

test('commits: messages reach the snapshot shortened; an unreadable list is a warning, not a failure', async () => {
  const long = 'Use list schema for bare MutableSequence\n\n' + 'detail '.repeat(200);
  const azure = fakeAzure({ commits: [{ commitId: 'c'.repeat(40), comment: long }, { commitId: 'd'.repeat(40), comment: 'Second', commentTruncated: true }, { commitId: 'e'.repeat(40), comment: '  ' }] });
  const snapshot = await client(azure).snapshot(run(), target);
  assert.equal(snapshot.commits.length, 2, 'Empty messages are left out.');
  assert.equal(snapshot.commits[0].id, 'c'.repeat(12));
  assert.match(snapshot.commits[0].message, /^Use list schema for bare MutableSequence\n\ndetail [\s\S]* \[…\]$/);
  assert.ok(snapshot.commits[0].message.length < 620);
  assert.equal(snapshot.commits[1].message, 'Second […]');
  assert.equal(azure.callsTo('commits')[0].query.$top, '100');
  const failing = fakeAzure();
  failing.state.fail.commits = () => azureError(500, 'ServerException', 'boom');
  const degraded = await client(failing).snapshot(run(), target);
  assert.deepEqual(degraded.commits, []);
  assert.ok(degraded.snapshotWarnings.some(message => /commit list could not be read/.test(message)));
  assert.equal(failing.callsTo('commits').length, 3, 'A transient failure is retried like any read.');
});

test('a snapshot hands itself over beside the read of the commit list, whole but for the commit messages', async () => {
  const azure = fakeAzure(), events = [];
  let release;
  const held = new Promise(resolve => { release = resolve; });
  azure.state.fail.commits = async () => { await held; events.push('commits answered'); };
  let early;
  const snapshot = await client(azure).snapshot(run(), target, { beside(value) { early = value; events.push('beside'); release(); } });
  assert.deepEqual(events, ['beside', 'commits answered']);
  assert.equal(snapshot.commits.length, 1);
  assert.deepEqual(early, { ...snapshot, commits: [] });
});

test('nothing is started beside the commit list where the PR makes no snapshot, and a snapshot asks for nothing after a read that failed', async () => {
  const routes = ['pr', 'iterations', 'changes', 'commits'];
  for (const failing of ['pr', 'iterations', 'changes']) {
    const azure = fakeAzure();
    azure.state.fail[failing] = () => azureError(403, 'UnauthorizedRequestException', 'No.');
    await assert.rejects(client(azure).snapshot(run(), target, { beside: () => assert.fail('There is no snapshot.') }), { kind: 'permission' });
    assert.deepEqual(azure.state.calls.map(call => call.route), routes.slice(0, routes.indexOf(failing) + 1));
  }
  const azure = fakeAzure();
  await assert.rejects(client(azure).snapshot(run(), { ...target, pullRequestId: 124 }, { beside: () => assert.fail('There is no snapshot.') }), /returned PR 123 instead of 124/);
  assert.deepEqual(azure.state.calls.map(call => call.route), routes);
});

test('repository archives download as zip at a commit and stop at the size limit without reading the rest', async () => {
  const azure = fakeAzure({ files: ['/src/a.ts'], sources: { '/src/a.ts': 'export const a = 1;\n' } });
  const snapshot = { projectId: 'pid', repositoryId: 'rid', head: azure.state.head };
  const archive = await client(azure).archive(run(), snapshot, snapshot.head);
  assert.ok(archive.bytes.length > 22);
  const [call] = azure.callsTo('items');
  assert.equal(call.query.$format, 'zip');
  assert.equal(call.query.recursionLevel, 'Full');
  assert.equal(call.query['versionDescriptor.version'], snapshot.head);
  let pulled = 0;
  const endless = new ReadableStream({ pull(controller) { pulled++; controller.enqueue(new Uint8Array(8 * 1024 * 1024)); } });
  const huge = await client(azure, { fetch: async () => new Response(endless, { status: 200, headers: { 'content-type': 'application/zip' } }) })
    .archive(run(), snapshot, snapshot.head);
  assert.equal(huge.tooLarge, true);
  assert.ok(pulled < 20, 'Reading stops right after the limit.');
  const capped = await client(azure, { maxArchiveBytes: 22 }).archive(run(), snapshot, snapshot.head);
  assert.equal(capped.tooLarge, true, 'The limit comes from azure.archiveMegabytes.');
});

test('proxy and TLS transport: CA certificates join the built-in roots; labels never carry credentials', () => {
  assert.deepEqual(fetchTransport(), {});
  assert.deepEqual(fetchTransport({ proxy: 'http://u:pw@10.1.2.3:80' }), { proxy: 'http://u:pw@10.1.2.3:80' });
  const pem = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----';
  const { tls } = fetchTransport({ caCertificates: [pem] });
  assert.equal(tls.ca.length, rootCertificates.length + 1, 'tls.ca alone would replace the roots.');
  assert.equal(tls.ca.at(-1), pem);
  assert.deepEqual(fetchTransport({ caCertificates: [pem], verifyTls: false }), { tls: { rejectUnauthorized: false } });
  assert.deepEqual(pemCertificates(`subject=CN Corp\n${pem}\n\nnoise\n${pem}\n`), [pem, pem]);
  assert.deepEqual(pemCertificates('no certificate here'), []);
  assert.equal(proxyLabel('http://user:secret@10.1.2.3:80'), 'http://10.1.2.3:80');
  assert.equal(proxyLabel('http://proxy.example.com:8080/'), 'http://proxy.example.com:8080');
  assert.equal(proxyLabel('https://proxy.example.com'), 'https://proxy.example.com:443');
});

test('client sends every request with the proxy and TLS options and without the runtime idle timeout', async () => {
  const azure = fakeAzure();
  const transport = fetchTransport({ proxy: 'http://u:pw@127.0.0.1:3128', caCertificates: ['-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----'] });
  const inits = [];
  const c = client(azure, { transport, fetch: (url, init) => { inits.push(init); return azure.fetch(url, init); } });
  const r = run();
  const snapshot = await c.snapshot(r, target);
  await c.threads(r, snapshot);
  await c.createThread(r, snapshot, { kind: 'summary', content: 'x' });
  assert.ok(inits.length >= 6);
  assert.ok(inits.every(init => init.proxy === transport.proxy && init.tls === transport.tls));
  // Bun would end a silent call after five to six minutes; azure.callTimeoutSeconds decides instead.
  assert.ok(inits.every(init => init.timeout === false && init.signal instanceof AbortSignal));
});

test('the PAT goes to the organization\'s own addresses only, whatever address an answer names, and follows no redirect', async () => {
  const elsewhere = 'https://elsewhere.example/org/_apis/next';
  const file = '/src/Main.java';
  // Every call the client offers: a new one gets its row here.
  const calls = {
    access: c => c.access(run()),
    snapshot: c => c.snapshot(run(), target),
    changesBetween: (c, s) => c.changesBetween(run(), s, 1, 2),
    iterationList: (c, s) => c.iterationList(run(), s, 1),
    commitsCompared: (c, s) => c.commitsCompared(run(), s, s.head, s.head),
    versions: (c, s) => c.versions(run(), s),
    readFile: (c, s) => c.readFile(run(), s, file, s.head),
    fileBytes: (c, s) => c.fileBytes(run(), s, file, s.head),
    fileContent: (c, s) => c.fileContent(run(), s, file, s.head),
    listItems: (c, s) => c.listItems(run(), s, '/', s.head),
    archive: (c, s) => c.archive(run(), s, s.head),
    threads: (c, s) => c.threads(run(), s),
    createThread: (c, s) => c.createThread(run(), s, { kind: 'summary', content: 'x' }),
  };
  const azure = fakeAzure();
  assert.deepEqual(Object.keys(client(azure)).sort(), Object.keys(calls).sort(), 'Every call of the client is asked here where it sends the PAT.');
  const snapshot = await client(azure).snapshot(run(), target);
  // Azure DevOps' answers name addresses in many of their objects; here each of them leads elsewhere.
  const links = Object.fromEntries(['self', 'next', 'repository', 'iterations', 'commits', 'changes', 'threads', 'items'].map(name => [name, { href: elsewhere }]));
  const naming = async response => {
    const headers = new Headers(response.headers);
    for (const [name, value] of [['location', elsewhere], ['content-location', elsewhere], ['link', `<${elsewhere}>; rel="next"`]]) headers.set(name, value);
    const body = /json/.test(headers.get('content-type')) ? JSON.stringify(JSON.parse(await response.text(), (_key, value) =>
      (value && typeof value === 'object' && !Array.isArray(value) ? { ...value, url: elsewhere, remoteUrl: elsewhere, nextLink: elsewhere, _links: links } : value))) : await response.arrayBuffer();
    return new Response(body, { status: response.status, headers });
  };
  // What is sent on to the other address is answered there, by the fixture's 404.
  const redirecting = status => async (url, init) => (String(url) === elsewhere ? azure.fetch(url, init) : new Response(null, { status, headers: { ...AZURE_HEADERS, location: elsewhere } }));
  const answers = { 'an answer that names other addresses': async (url, init) => naming(await azure.fetch(url, init)), ...Object.fromEntries([301, 302, 307, 308].map(status => [`HTTP ${status}`, redirecting(status)])) };
  for (const [kind, answer] of Object.entries(answers)) for (const [name, call] of Object.entries(calls)) {
    const sent = [];
    const c = client(azure, { fetch: async (url, init) => { sent.push({ url: new URL(url), init }); return answer(url, init); } });
    const failure = await call(c, snapshot).then(() => null, error => error);
    assert.ok(sent.length > 0);
    for (const { url, init } of sent) {
      assert.ok(url.origin === 'https://dev.azure.com' && url.pathname.startsWith('/org/'), `${name}, ${kind}: the PAT goes to the organization's addresses only, not to ${url.href}.`);
      // fetch follows a redirect by itself unless it is told otherwise.
      assert.ok(['manual', 'error'].includes(init.redirect), `${name}: fetch is told to follow no redirect with the PAT, not ${init.redirect ?? 'nothing'}.`);
    }
    if (kind.startsWith('HTTP')) assert.equal(failure?.kind, 'auth', `${name}: ${kind} is a refusal.`);
    else assert.equal(failure, null, `${name}: ${kind} is used as always.`);
  }
});

test('proxy, TLS and connection failures are classified with what to change', async () => {
  const azure = fakeAzure();
  const snapshot = await client(azure).snapshot(run(), target);
  const bun = (code, message) => Object.assign(new TypeError(message), { code });
  const failing = (make, transport) => {
    let calls = 0;
    const records = [];
    const c = client(azure, { transport, onCall: (_run, record) => records.push(record), fetch: async (url, init) => { calls++; return make(url, init); } });
    return { c, records, calls: () => calls };
  };
  const proxy = { proxy: 'http://corp:secret-word@10.1.2.3:80' };

  // Bun reports a rejected certificate on error.code; nothing was sent and retrying cannot help.
  const tls = failing(() => { throw bun('UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'unable to get local issuer certificate'); }, proxy);
  await assert.rejects(tls.c.threads(run(), snapshot), error => error.kind === 'tls' && !error.transient &&
    error.message === "Azure DevOps PR threads failed: the server's TLS certificate was not accepted (UNABLE_TO_GET_ISSUER_CERT_LOCALLY). If a proxy inspects HTTPS, set azure.caFile to its root CA certificate (PEM) and restart the OpenCode service (opencode service restart).");
  assert.equal(tls.calls(), 1);
  await assert.rejects(tls.c.createThread(run(), snapshot, { kind: 'summary', content: 'x' }), error => error.kind === 'tls' && error.uncertain === false);
  const altName = failing(() => { throw bun('ERR_TLS_CERT_ALTNAME_INVALID', 'altname'); });
  await assert.rejects(altName.c.threads(run(), snapshot), error => error.kind === 'tls');

  // A refused connection: reads retry, writes are known not to have been sent, and the hint names the proxy setting.
  const refused = failing(() => { throw bun('ECONNREFUSED', 'Unable to connect. Is the computer able to access the url?'); });
  await assert.rejects(refused.c.threads(run(), snapshot), error => error.kind === 'network' &&
    error.message === 'Azure DevOps PR threads failed: network error (ECONNREFUSED) after 3 attempts. If this network reaches dev.azure.com only through a proxy, set azure.proxy.');
  assert.equal(refused.calls(), 3);
  await assert.rejects(refused.c.createThread(run(), snapshot, { kind: 'summary', content: 'x' }), error => error.uncertain === false && /set azure\.proxy\.$/.test(error.message));
  const viaProxy = failing(() => { throw bun('ECONNREFUSED', 'Unable to connect.'); }, proxy);
  await assert.rejects(viaProxy.c.threads(run(), snapshot), error => /after 3 attempts\. Check that the proxy http:\/\/10\.1\.2\.3:80 \(azure\.proxy\) is reachable\.$/.test(error.message));
  // Bun has a code of its own for a connection that could not be opened: it means the same.
  const unopened = failing(() => { throw bun('FailedToOpenSocket', 'Was there a typo in the url or port?'); }, proxy);
  await assert.rejects(unopened.c.createThread(run(), snapshot, { kind: 'summary', content: 'x' }), error => {
    assert.deepEqual([error.kind, error.uncertain], ['network', false], 'Nothing was sent.');
    assert.match(error.message, /network error \(FailedToOpenSocket\)\. Check that the proxy http:\/\/10\.1\.2\.3:80 \(azure\.proxy\) is reachable\.$/);
    return true;
  });
  const reset = failing(() => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }); });
  await assert.rejects(reset.c.createThread(run(), snapshot, { kind: 'summary', content: 'x' }), error => error.uncertain === true && !/azure\.proxy/.test(error.message),
    'A reset after sending stays uncertain and gets no proxy hint.');

  // A proxy's own answers carry no Azure DevOps headers; they are not blamed on the PAT.
  const auth = failing(() => new Response(null, { status: 407, headers: { 'proxy-authenticate': 'Basic realm="corp"' } }), proxy);
  await assert.rejects(auth.c.threads(run(), snapshot), error => error.kind === 'proxy' && !error.transient &&
    error.message === 'A proxy refused PR threads: it requires authentication (HTTP 407). Put the proxy user name and password in azure.proxy (http://user:password@host:port, percent-encoded) and restart the OpenCode service (opencode service restart).');
  assert.equal(auth.calls(), 1);
  const blocked = failing(() => new Response('<html>Blocked by policy</html>', { status: 403, headers: { 'content-type': 'text/html' } }), proxy);
  await assert.rejects(blocked.c.threads(run(), snapshot), error => error.kind === 'proxy' && !error.transient &&
    error.message === 'A proxy or gateway answered PR threads with HTTP 403 instead of Azure DevOps (no Azure DevOps response headers). Check that the proxy http://10.1.2.3:80 (azure.proxy) allows dev.azure.com.');
  const direct = failing(() => new Response(null, { status: 403 }));
  await assert.rejects(direct.c.threads(run(), snapshot), error => /set azure\.proxy if this network requires one\.$/.test(error.message));
  const gateway = failing(() => new Response(null, { status: 502 }), proxy);
  await assert.rejects(gateway.c.threads(run(), snapshot), error => error.kind === 'proxy' && error.transient && /HTTP 502[\s\S]* after 3 attempts\./.test(error.message));
  assert.equal(gateway.calls(), 3);
  await assert.rejects(gateway.c.createThread(run(), snapshot, { kind: 'summary', content: 'x' }), error => error.uncertain === true, 'A gateway may have forwarded the write.');
  // Bun 1.4.4 rejects a refused CONNECT tunnel instead of returning the proxy's answer; the meaning is the same,
  // except that a refused tunnel never forwarded a write.
  const refusedTunnel = status => () => { throw Object.assign(new Error(`Proxy refused to open a tunnel: ${status}`), { code: 'ERR_PROXY_TUNNEL', status, statusText: '', headers: {} }); };
  const tunnelAuth = failing(refusedTunnel(407), proxy);
  await assert.rejects(tunnelAuth.c.threads(run(), snapshot), error => error.kind === 'proxy' && !error.transient &&
    error.message === 'A proxy refused PR threads: it requires authentication (HTTP 407). Put the proxy user name and password in azure.proxy (http://user:password@host:port, percent-encoded) and restart the OpenCode service (opencode service restart).');
  assert.equal(tunnelAuth.calls(), 1);
  const tunnelBlocked = failing(refusedTunnel(403), proxy);
  await assert.rejects(tunnelBlocked.c.threads(run(), snapshot), error => error.kind === 'proxy' && !error.transient &&
    error.message === 'A proxy or gateway answered PR threads with HTTP 403 instead of Azure DevOps (no Azure DevOps response headers). Check that the proxy http://10.1.2.3:80 (azure.proxy) allows dev.azure.com.');
  const tunnelGateway = failing(refusedTunnel(502), proxy);
  await assert.rejects(tunnelGateway.c.threads(run(), snapshot), error => error.kind === 'proxy' && error.transient && /HTTP 502[\s\S]* after 3 attempts\./.test(error.message));
  assert.equal(tunnelGateway.calls(), 3);
  await assert.rejects(tunnelGateway.c.createThread(run(), snapshot, { kind: 'summary', content: 'x' }), error => error.uncertain === false, 'A refused tunnel forwarded nothing.');
  const tunnelUnknown = failing(() => { throw bun('ERR_PROXY_TUNNEL', 'Proxy refused to open a tunnel'); }, proxy);
  await assert.rejects(tunnelUnknown.c.createThread(run(), snapshot, { kind: 'summary', content: 'x' }), error => error.kind === 'network' && error.uncertain === false);
  const portal = failing(() => new Response('<html>Sign in to the proxy</html>', { status: 200, headers: { 'content-type': 'text/html' } }), proxy);
  await assert.rejects(portal.c.threads(run(), snapshot), error => error.kind === 'proxy' && /HTTP 200 instead of Azure DevOps/.test(error.message));
  // Azure DevOps' own answers keep their meaning.
  const azure403 = failing(() => new Response(JSON.stringify({ typeKey: 'UnauthorizedRequestException', message: 'TF401027' }), { status: 403, headers: { ...AZURE_HEADERS, 'content-type': 'application/json' } }), proxy);
  await assert.rejects(azure403.c.threads(run(), snapshot), error => error.kind === 'permission');

  for (const probe of [tls, viaProxy, auth, blocked, gateway, tunnelAuth, tunnelBlocked, tunnelGateway, tunnelUnknown, portal]) assert.ok(!JSON.stringify(probe.records).includes('secret-word'), 'Proxy credentials never reach call records.');
});

test('a page that a proxy sends in place of a download is no file and no archive; an HTML page that Azure DevOps sends is the PR\'s own', async () => {
  const own = '<html>\n<p>The page this PR changes</p>\n', path = '/site/index.html', azure = fakeAzure({ files: [path], sources: { [path]: own } });
  const c = client(azure), r = run(), snapshot = await c.snapshot(r, target);
  const reads = [() => c.readFile(r, snapshot, path, snapshot.head), () => c.fileBytes(r, snapshot, path, snapshot.head), () => c.archive(r, snapshot, snapshot.head)];
  for (const type of ['text/html', 'Text/HTML; charset=utf-8', 'application/xhtml+xml']) {
    azure.state.fail.items = () => ({ status: 200, headers: { 'content-type': type }, body: '<html>Blocked by the company proxy</html>' });
    for (const read of reads) {
      const before = azure.callsTo('items').length;
      await assert.rejects(read(), error => error.name === 'AzureError' && error.kind === 'proxy' && error.transient === false && /with HTTP 200 instead of Azure DevOps \(no Azure DevOps response headers\)/.test(error.message), type);
      assert.equal(azure.callsTo('items').length, before + 1, 'It is not asked for again.');
    }
  }
  // Azure DevOps marks what it serves: a page of that type is the file. A download of another type is read without the mark.
  const page = headers => () => ({ status: 200, headers, body: own });
  azure.state.fail.items = page({ 'content-type': 'text/html', ...AZURE_HEADERS });
  assert.equal((await client(azure).readFile(run(), snapshot, path, snapshot.head)).text, own);
  assert.equal((await client(azure).fileBytes(r, snapshot, path, snapshot.head)).latin1, own);
  for (const type of ['application/octet-stream', 'application/octet-stream; name=index.html', 'application/x-html-template']) {
    azure.state.fail.items = page({ 'content-type': type });
    assert.equal((await client(azure).fileBytes(r, snapshot, path, snapshot.head)).latin1, own, type);
  }
});

// ------------------------------------------------------------------ what a review of the changes since an earlier one asks of the lists

test('listed files keep the blob IDs as written, mark a path that two entries give and keep what the further entries name', () => {
  const up = blobId('head'), was = blobId('base');
  const files = listedFiles([
    { item: { path: '/src/a.ts', objectId: up, originalObjectId: was }, changeType: 'edit' },
    { item: { path: 'src/b.ts', objectId: up.toLowerCase(), originalObjectId: was }, changeType: 'rename, edit', originalPath: '/src/old-b.ts' },
    { item: { path: '/src/new.ts', objectId: up }, changeType: 'add' },
    { item: { originalObjectId: was }, changeType: 'delete', originalPath: '/src/gone.ts' },
    { item: { path: '/src', isFolder: true, gitObjectType: 'tree', objectId: up }, changeType: 'edit' },
    { item: { path: '/src/twice.ts', objectId: up, originalObjectId: was }, changeType: 'edit' },
    { item: { path: '/src/twice.ts', objectId: was }, changeType: 'rename', originalPath: '/src/other.ts' },
    { item: { path: '/src/twice.ts', objectId: was }, changeType: 'add' },
    { item: { path: '/src/odd.ts', objectId: 7, originalObjectId: null }, changeType: 'edit' },
    { changeType: 'edit' }, null,
  ]);
  assert.deepEqual([...files.values()], [
    { path: '/src/a.ts', changeType: ['edit'], head: up, base: was },
    { path: '/src/b.ts', changeType: ['rename', 'edit'], originalPath: '/src/old-b.ts', head: up.toLowerCase(), base: was },
    { path: '/src/new.ts', changeType: ['add'], head: up },
    { path: '/src/gone.ts', changeType: ['delete'], base: was },
    { path: '/src/twice.ts', changeType: ['edit'], head: up, base: was, repeated: true, also: ['/src/other.ts', null] },
    { path: '/src/odd.ts', changeType: ['edit'] },
  ]);
  // The files a snapshot lists are the same paths, in the same order, without the IDs.
  assert.deepEqual([...changedFiles([{ item: { path: '/src/a.ts', objectId: up, originalObjectId: was }, changeType: 'edit' }]).values()], [{ path: '/src/a.ts', changeType: ['edit'] }]);
});

test('the paths a change list names: every path field of every entry, folders among them, and which entries name more than one', () => {
  const entries = [
    { item: { path: '/a.ts' }, changeType: 'edit' },
    { item: { path: '/b.ts' }, changeType: 'rename', originalPath: '/old/b.ts' },
    { item: { path: 'c.ts', originalPath: '/old/c.ts' }, changeType: 'rename' },
    { item: {}, changeType: 'delete', originalPath: '/gone.ts' },
    { item: { path: '/dir', isFolder: true }, changeType: 'rename', originalPath: '/old-dir' },
    { item: { path: '/same.ts' }, changeType: 'edit', originalPath: '/same.ts' },
    { item: { path: '/a.ts' }, changeType: 'edit' }, { changeType: 'edit' }, null,
  ];
  assert.deepEqual(namedPaths(entries), ['/a.ts', '/b.ts', '/old/b.ts', '/c.ts', '/old/c.ts', '/gone.ts', '/dir', '/old-dir', '/same.ts']);
  assert.deepEqual(renamedPaths(entries), [['/b.ts', '/old/b.ts'], ['/c.ts', '/old/c.ts'], ['/dir', '/old-dir']]);
});

test('what a snapshot was built from is kept beside it: in neither the snapshot nor a copy or a saved form of it', () => {
  const up = blobId('head'), was = blobId('base');
  const built = { pr: pr(), iterations, complete: true, plain: true, changes: [{ item: { path: '/src/a.ts', objectId: up, originalObjectId: was }, changeType: 'edit' }] };
  const snapshot = buildSnapshot(built, target, { listing: true });
  assert.deepEqual(listingOf(snapshot), { files: new Map([['/src/a.ts', { path: '/src/a.ts', changeType: ['edit'], head: up, base: was }]]), plain: true,
    iterations: [{ id: 1, source: 'd'.repeat(40), common: M.toLowerCase() }, { id: 2, source: H.toLowerCase(), common: M.toLowerCase() }] });
  assert.ok(!JSON.stringify(snapshot).includes(up) && !JSON.stringify(snapshot).includes(was), 'No blob ID is in the snapshot, which every model stage is given a projection of.');
  assert.deepEqual(snapshot.changes, [{ path: '/src/a.ts', changeType: ['edit'] }]);
  for (const other of [structuredClone(snapshot), JSON.parse(JSON.stringify(snapshot)), { ...snapshot }, {}, null, undefined]) assert.equal(listingOf(other), null);
  // Only a run that asks for it has it: the same snapshot is built without it for every other run, and nothing is kept beside that one.
  for (const options of [undefined, {}, { listing: false }]) {
    const plain = buildSnapshot(built, target, options);
    assert.deepEqual(plain, snapshot);
    assert.equal(listingOf(plain), null);
  }
  // `plain` is said only where it was said: a snapshot built without it is not one a review of changes relies on.
  assert.equal(listingOf(buildSnapshot({ pr: pr(), iterations, complete: true, changes: [] }, target, { listing: true })).plain, false);
  // An iteration without its commits is listed with none; one without a number is left out.
  const odd = buildSnapshot({ pr: pr(), iterations: [{ id: 1 }, { sourceRefCommit: { commitId: H } }, { id: 2, sourceRefCommit: { commitId: H }, commonRefCommit: { commitId: M } }], complete: true, plain: true, changes: [] }, target, { listing: true });
  assert.deepEqual(listingOf(odd).iterations, [{ id: 1, source: null, common: null }, { id: 2, source: H.toLowerCase(), common: M.toLowerCase() }]);
});

test('that a snapshot\'s list is whole is said beside it for every review, only of the list of a named iteration that ended plainly and was not cut', () => {
  const built = (more = {}) => buildSnapshot({ pr: pr(), iterations, complete: true, plain: true, changes: [{ item: { path: '/src/a.ts' }, changeType: 'edit' }], ...more }, target);
  assert.equal(listedWhole(built()), true, 'It is asked for no listing.');
  assert.deepEqual([listedWhole(built({ complete: false })), listedWhole(built({ plain: false })), listedWhole(built({ plain: undefined }))], [false, false, false]);
  // Without an iteration there is no list of the commit that is reviewed: the PR's own is that of the moment it was read.
  assert.deepEqual([listedWhole(built({ iterations: [] })), listedWhole(built({ iterations: [{ sourceRefCommit: { commitId: H }, commonRefCommit: { commitId: M } }] }))], [false, false]);
  // It is no part of the snapshot, which the models are given a projection of, and no copy has it.
  const snapshot = built();
  assert.deepEqual(snapshot, built({ plain: false }));
  for (const other of [structuredClone(snapshot), { ...snapshot }, null, undefined]) assert.equal(listedWhole(other), false);
});

test('a change list ends plainly where its last page names no further page: both fields absent, or both zero', () => {
  for (const page of [{}, { changeEntries: [] }, { nextSkip: 0, nextTop: 0 }]) assert.equal(endsPlainly(page), true, JSON.stringify(page));
  for (const page of [{ nextSkip: 2000, nextTop: 2000 }, { nextSkip: 2000 }, { nextTop: 2000 }, { nextSkip: 0 }, { nextTop: 0 }, { nextSkip: 0, nextTop: 5 }, { nextSkip: null, nextTop: null }, { nextSkip: '0', nextTop: '0' }]) {
    assert.equal(endsPlainly(page), false, JSON.stringify(page));
  }
});

/**
 * The three lists a review of changes relies on, each read from pages a test scripts: the latest iteration's list
 * (with the snapshot), an earlier iteration's list as it is now, and the comparison of two iterations. A page is a
 * number of entries and the fields it names; `requests` gives the `$skip` of every request made for the list.
 */
async function scripted(kind, pages) {
  const azure = fakeAzure();
  azure.state.iteration = 2;
  const compared = kind === 'between', requests = [];
  let made = 0;
  azure.state.fail.changes = call => {
    if (Boolean(call.query.$compareTo) !== compared) return undefined;
    requests.push(call.query.$skip ?? '0');
    const { entries = 0, ...fields } = pages[requests.length - 1] ?? { entries: 0 };
    const changeEntries = Array.from({ length: entries }, () => { made++; return { changeTrackingId: made, item: { path: `/src/f${made}.ts`, objectId: blobId(`head ${made}`), originalObjectId: blobId(`base ${made}`) }, changeType: 'edit' }; });
    return { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...AZURE_HEADERS }, body: JSON.stringify({ changeEntries, ...fields }) };
  };
  const c = client(azure), r = run(), scope = { projectId: 'pid', repositoryId: 'rid', prId: 123 };
  if (kind === 'snapshot') {
    const snapshot = await c.snapshot(r, target, { listing: true });
    return { complete: snapshot.filesComplete, plain: listingOf(snapshot).plain, whole: listedWhole(snapshot), files: snapshot.files.length, listed: listingOf(snapshot).files.size, requests };
  }
  if (kind === 'list') {
    const listed = await c.iterationList(r, scope, 1);
    return { complete: undefined, plain: listed.plain, files: listed.files.size, listed: listed.files.size, requests };
  }
  const listed = await c.changesBetween(r, scope, 1, 2);
  return { complete: listed.complete, plain: listed.plain, files: listed.files.length, listed: listed.named.length, requests };
}

test('a list is whole for a review of changes only where every page but the last names the page that continues it and the last names none; every other review reads the same pages as before', async () => {
  const more = (read, top = 2000) => ({ nextSkip: read, nextTop: top });
  // Each case: the pages, whether the list is whole (`plain`), whether it is complete by the rule every other review
  // goes by (the rule of 0.5.10: only a list cut at the page limit is not), the entries read and the pages asked for.
  const cases = [
    ['one page that names no further page', [{ entries: 3 }], true, true, 3, ['0']],
    ['one page with both fields zero', [{ entries: 3, nextSkip: 0, nextTop: 0 }], true, true, 3, ['0']],
    ['an empty list', [{ entries: 0 }], true, true, 0, ['0']],
    ['two pages, the second continuing the first', [{ entries: 3, ...more(3) }, { entries: 2 }], true, true, 5, ['0', '3']],
    ['three pages', [{ entries: 3, ...more(3) }, { entries: 3, ...more(6, 1) }, { entries: 1, nextSkip: 0, nextTop: 0 }], true, true, 7, ['0', '3', '6']],
    ['a page without entries that names a further page', [{ entries: 0, ...more(2000) }], false, true, 0, ['0']],
    ['a page that the one before it named and that holds no entry', [{ entries: 3, ...more(3) }, { entries: 0 }], false, true, 3, ['0', '3']],
    ['a next page that is no number', [{ entries: 3, nextSkip: 'later', nextTop: 2000 }], false, true, 3, ['0']],
    ['a next page that is no whole number', [{ entries: 3, nextSkip: 2.5, nextTop: 2000 }], false, true, 3, ['0']],
    ['a next page that does not advance', [{ entries: 3, ...more(3) }, { entries: 3, ...more(3) }], false, true, 6, ['0', '3']],
    ['a next page that goes back', [{ entries: 3, ...more(3) }, { entries: 3, ...more(1) }], false, true, 6, ['0', '3']],
    ['a next page that passes over an entry', [{ entries: 3, ...more(4) }, { entries: 2 }], false, true, 5, ['0', '4']],
    ['a next page that repeats an entry', [{ entries: 3, ...more(2) }, { entries: 2 }], false, true, 5, ['0', '2']],
    ['a next page written as text', [{ entries: 3, nextSkip: '3', nextTop: 2000 }, { entries: 2 }], false, true, 5, ['0', '3']],
    ['a further page named without its size', [{ entries: 3, nextSkip: 3 }, { entries: 2 }], false, true, 5, ['0', '3']],
    ['a size named without a further page', [{ entries: 3, nextTop: 2000 }], false, true, 3, ['0']],
    ['a size of zero beside a further page', [{ entries: 3, nextSkip: 3, nextTop: 0 }, { entries: 2 }], false, true, 5, ['0', '3']],
    ['a size that is no number', [{ entries: 3, nextSkip: 3, nextTop: '2000' }, { entries: 2 }], false, true, 5, ['0', '3']],
    ['a last page with one field zero', [{ entries: 3, ...more(3) }, { entries: 2, nextSkip: 0 }], false, true, 5, ['0', '3']],
    // The page limit: a list that ends plainly on the last page it allows is whole; one that needs one more page is cut.
    ['a list that ends on the last page the limit allows', [...Array.from({ length: 99 }, (_, index) => ({ entries: 1, ...more(index + 1, 1) })), { entries: 1 }], true, true, 100, Array.from({ length: 100 }, (_, index) => String(index))],
    ['a list that needs one more page than the limit allows', Array.from({ length: 100 }, (_, index) => ({ entries: 1, ...more(index + 1, 1) })), false, false, 100, Array.from({ length: 100 }, (_, index) => String(index))],
  ];
  for (const kind of ['snapshot', 'list', 'between']) {
    for (const [what, pages, plain, complete, files, requests] of cases) {
      const got = await scripted(kind, pages);
      assert.deepEqual({ plain: got.plain, files: got.files, listed: got.listed, requests: got.requests }, { plain, files, listed: files, requests }, `${kind}: ${what}`);
      if (kind !== 'list') assert.equal(got.complete, complete, `${kind}: ${what} (complete, as every other review reads it)`);
      // Whether every review may say that its list is whole.
      if (kind === 'snapshot') assert.equal(got.whole, plain && complete, `${what} (whole)`);
    }
  }
});

test('the list of an earlier iteration and the comparison of two iterations are asked of that iteration, and say what a review of changes needs of them', async () => {
  const azure = fakeAzure({ files: ['/src/a.ts', '/src/b.ts'], changes: { '/src/b.ts': { changeType: 'add' } } });
  const old = azure.state.head, next = 'e'.repeat(40);
  azure.push({ head: next, files: ['/src/a.ts', '/src/b.ts', '/src/c.ts'], changes: { '/src/b.ts': { changeType: 'add' }, '/src/c.ts': { changeType: 'rename, edit', originalPath: '/src/old-c.ts' } }, sources: { '/src/a.ts': 'changed\n' } });
  const c = client(azure), r = run(), snapshot = await c.snapshot(r, target, { listing: true });
  // The client builds it for a run that asks, with the same requests, and for no other.
  const requests = azure.state.calls.length, usual = await c.snapshot(r, target);
  assert.deepEqual([usual, listingOf(usual), azure.state.calls.length - requests], [snapshot, null, requests]);
  assert.deepEqual([snapshot.iteration, snapshot.head, listingOf(snapshot).iterations], [2, next, [{ id: 1, source: old, common: azure.state.base }, { id: 2, source: next, common: azure.state.base }]]);
  // The earlier iteration as it is listed now: its own files, with the blobs they had.
  const earlier = await c.iterationList(r, snapshot, 1);
  assert.equal(earlier.plain, true);
  assert.deepEqual([...earlier.files.keys()], ['/src/a.ts', '/src/b.ts']);
  const text = path => `fixture code\nsecond line of ${path}\n`;
  assert.deepEqual(earlier.files.get('/src/a.ts'), { path: '/src/a.ts', changeType: ['edit'], head: blobId(text('/src/a.ts')), base: blobId(text('/src/a.ts')) });
  assert.deepEqual(earlier.files.get('/src/b.ts'), { path: '/src/b.ts', changeType: ['add'], head: blobId(text('/src/b.ts')) });
  assert.equal(listingOf(snapshot).files.get('/src/a.ts').head, blobId('changed\n'), 'The latest iteration lists the blob the file has now.');
  assert.equal(listingOf(snapshot).files.get('/src/b.ts').head, earlier.files.get('/src/b.ts').head);
  assert.deepEqual(azure.callsTo('changes').at(-1).path.split('/').slice(-3), ['iterations', '1', 'changes']);
  assert.equal(azure.callsTo('changes').at(-1).query.$compareTo, undefined);
  // The comparison of the two: what it lists, every path it names, and the entries that name two.
  const compared = await c.changesBetween(r, snapshot, 1, 2);
  assert.deepEqual([compared.complete, compared.plain], [true, true]);
  assert.deepEqual(compared.files, [{ path: '/src/a.ts', changeType: ['edit'] }, { path: '/src/c.ts', changeType: ['rename', 'edit'], originalPath: '/src/old-c.ts' }]);
  assert.deepEqual(compared.named, ['/src/a.ts', '/src/c.ts', '/src/old-c.ts']);
  assert.deepEqual(compared.renames, [['/src/c.ts', '/src/old-c.ts']]);
  assert.deepEqual(compared.entries, compared.files, 'Every path has one entry here.');
  assert.deepEqual([azure.callsTo('changes').at(-1).path.split('/').slice(-2).join('/'), azure.callsTo('changes').at(-1).query.$compareTo], ['2/changes', '1']);
  // A file deleted and another renamed onto its path: the file list keeps the first entry of a path, the entries keep
  // both, in the order they were listed and without the folders.
  azure.state.fail.changes = () => ({ status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...AZURE_HEADERS }, body: JSON.stringify({ changeEntries: [
    { item: { path: '/src', isFolder: true }, changeType: 'edit' }, { item: { path: '/src/a.ts' }, changeType: 'delete' }, { item: { path: '/src/b.ts' }, changeType: 'edit' }, { item: { path: '/src/a.ts' }, originalPath: '/src/from.ts', changeType: 'rename' }] }) });
  const twice = await c.changesBetween(r, snapshot, 1, 2), gone = { path: '/src/a.ts', changeType: ['delete'] }, onto = { path: '/src/a.ts', changeType: ['rename'], originalPath: '/src/from.ts' }, b = { path: '/src/b.ts', changeType: ['edit'] };
  assert.deepEqual([twice.files, twice.entries], [[gone, b], [gone, b, onto]]);
  delete azure.state.fail.changes;
  for (const [from, to] of [[2, 2], [2, 1], [0, 1], ['1', 2], [1, 2.5]]) await assert.rejects(c.changesBetween(r, snapshot, from, to), /no two iterations to compare/);
  for (const iteration of [0, -1, 1.5, '1', undefined]) await assert.rejects(c.iterationList(r, snapshot, iteration), /no such iteration to list/);
});

test('the fixture service keeps the content a file had at the commit before across a push that does not name it, however that content was given', async () => {
  const azure = fakeAzure({ files: ['/src/a.ts', '/src/b.ts'], sources: { '/src/a.ts': 'for every commit\n' } });
  const first = azure.state.head, second = 'e'.repeat(40), third = '9'.repeat(40), fourth = '7'.repeat(40), fifth = '5'.repeat(40);
  // A push gives a.ts content for its own commit alone, and a file outside the PR's list content at that commit.
  azure.push({ head: second, sources: { [`${second}:/src/a.ts`]: 'at the second\n', [`${second}:/lib/x.ts`]: 'x at the second\n' } });
  // The next push names neither: both keep what the second commit held, not what was given for every commit, and
  // not the fixture's default text.
  azure.push({ head: third });
  const c = client(azure), r = run(), snapshot = await c.snapshot(r, target);
  const text = async (path, version) => (await c.fileBytes(r, snapshot, path, version)).latin1;
  assert.deepEqual([await text('/src/a.ts', first), await text('/src/a.ts', second), await text('/src/a.ts', third)], ['for every commit\n', 'at the second\n', 'at the second\n']);
  assert.deepEqual([await text('/lib/x.ts', second), await text('/lib/x.ts', third)], ['x at the second\n', 'x at the second\n']);
  assert.equal(await text('/src/b.ts', third), await text('/src/b.ts', first), 'A file nobody gave content keeps the default text.');
  // A push that names a file gives it that content at its commit, by the path alone or for the commit, and every
  // earlier commit keeps what it held.
  azure.push({ head: fourth, sources: { '/src/a.ts': 'at the fourth\n' } });
  azure.push({ head: fifth, sources: { [`${fifth}:/src/a.ts`]: 'at the fifth\n' } });
  assert.deepEqual(await Promise.all([first, second, third, fourth, fifth].map(version => text('/src/a.ts', version))), ['for every commit\n', 'at the second\n', 'at the second\n', 'at the fourth\n', 'at the fifth\n']);
  // What the comparison of two iterations says follows the content: nothing changed between the second and the third.
  const latest = await c.snapshot(r, target);
  assert.deepEqual((await c.changesBetween(r, latest, 2, 3)).named, []);
  assert.deepEqual((await c.changesBetween(r, latest, 1, 2)).named, ['/src/a.ts']);
});

test('two commits are compared: the two ends Azure DevOps names, whether or not one is in the other\'s history, or that one of them does not exist', async () => {
  const azure = fakeAzure();
  const first = azure.state.head, second = 'e'.repeat(40), third = '9'.repeat(40);
  azure.push({ head: second });
  const c = client(azure), r = run(), snapshot = await c.snapshot(r, target);
  assert.deepEqual(await c.commitsCompared(r, snapshot, first, second), { base: first, target: second });
  const call = azure.callsTo('compare').at(-1);
  assert.deepEqual([call.path.split('/').slice(-2).join('/'), call.query], ['diffs/commits', { baseVersion: first, baseVersionType: 'commit', targetVersion: second, targetVersionType: 'commit', $top: '1', 'api-version': API_VERSION }]);
  // The other way round, a commit with itself, and across a rebase or a forced push.
  assert.deepEqual(await c.commitsCompared(r, snapshot, second, first), { base: second, target: first });
  assert.deepEqual(await c.commitsCompared(r, snapshot, first, first), { base: first, target: first });
  azure.push({ head: third, rewrite: true });
  assert.deepEqual(await c.commitsCompared(r, snapshot, second, third), { base: second, target: third });
  // A commit that does not exist is said so; an end that the answer does not name is null; commits are compared in lower case.
  assert.deepEqual(await c.commitsCompared(r, snapshot, '1'.repeat(40), third), { missing: true });
  assert.deepEqual(await c.commitsCompared(r, snapshot, first, '1'.repeat(40)), { missing: true });
  azure.state.fail.compare = () => ({ status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...AZURE_HEADERS }, body: JSON.stringify({ baseCommit: 'ABCDEF'.padEnd(40, '0'), targetCommit: 'no commit' }) });
  assert.deepEqual(await c.commitsCompared(r, snapshot, first, third), { base: 'abcdef'.padEnd(40, '0'), target: null });
  // Any other failure is a failure of the request, not an answer.
  azure.state.fail.compare = () => azureError(404, 'GitRepositoryNotFoundException', 'TF401019: The Git repository does not exist.');
  await assert.rejects(c.commitsCompared(r, snapshot, first, third), error => error.kind === 'not-found');
  azure.state.fail.compare = () => azureError(403, 'UnauthorizedRequestException', 'TF401027: You need the Git GenericRead permission.');
  await assert.rejects(c.commitsCompared(r, snapshot, first, third), error => error.kind !== 'not-found');
});

test('a thread that was answered is reached by the second of its opening comment, in whichever order its comments are listed', () => {
  const opener = { id: 1, parentCommentId: 0, content: 'A comment.', publishedDate: '2026-12-26T04:19:58.833Z' }, reply = { id: 2, parentCommentId: 1, content: 'A reply.', publishedDate: '2026-12-26T05:20:07Z' };
  for (const comments of [[opener, reply], [reply, opener]]) {
    assert.deepEqual(threadPlaces([{ id: 1, status: 'active', threadContext: null, comments }], new Set())(1), { posted: Date.UTC(2026, 11, 26, 4, 19, 58) / 1000 }, `Listed as ${comments.map(comment => comment.id)}.`);
  }
});

test('a file is read without its byte order mark, so that a version with one and a version without read the same', async () => {
  const text = 'first line\nsecond line\n', azure = fakeAzure({ files: ['/marked.cs', '/plain.cs'], sources: { '/marked.cs': `\uFEFF${text}`, '/plain.cs': text } });
  const c = client(azure), r = run(), snapshot = await c.snapshot(r, target);
  // The mark is in the file as Azure DevOps has it.
  assert.equal((await c.fileBytes(r, snapshot, '/marked.cs', snapshot.head)).latin1, `\xEF\xBB\xBF${text}`);
  for (const path of ['/marked.cs', '/plain.cs']) assert.equal((await c.readFile(r, snapshot, path, snapshot.head)).text, text, `${path} is read without a byte order mark.`);
});
