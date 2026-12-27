import test from 'node:test';
import assert from 'node:assert/strict';
import { REVIEW_TOOL_NAMES, reviewToolDefinitions, resolveVersion, diffView, renderFile, renderListing, renderThreads, runReviewTool, READ_LINES } from '../src/review-tools.mjs';
import { zipFiles } from './fake-azure.mjs';

const snapshot = { head: 'b'.repeat(40), base: 'a'.repeat(40), baseKind: 'merge-base' };
const file = (text, extra = {}) => ({ path: '/src/a.ts', version: snapshot.head, text, size: text.length, ...extra });

test('definitions are read-only tools with strict JSON schemas', () => {
  const definitions = reviewToolDefinitions();
  assert.deepEqual(definitions.map(tool => tool.name), [...REVIEW_TOOL_NAMES]);
  for (const tool of definitions) {
    assert.equal(tool.input.type, 'object');
    assert.equal(tool.input.additionalProperties, false);
    assert.ok(tool.description.length > 20);
  }
  assert.deepEqual(definitions[0].input.required, ['path']);
});

test('versions resolve to the snapshot; anything else is refused', () => {
  assert.deepEqual(resolveVersion(undefined, snapshot), { sha: snapshot.head, label: 'HEAD (PR source)' });
  assert.deepEqual(resolveVersion('BASE', snapshot), { sha: snapshot.base, label: 'BASE (merge base)' });
  assert.deepEqual(resolveVersion('A'.repeat(40), snapshot), { sha: snapshot.base, label: 'BASE (merge base)' });
  assert.equal(resolveVersion('c'.repeat(40), snapshot).label, 'commit');
  assert.equal(resolveVersion('base', { ...snapshot, baseKind: 'target' }).label, 'BASE (target branch)');
  assert.deepEqual(resolveVersion('base', { ...snapshot, baseKind: 'reported' }), { sha: snapshot.base, label: 'BASE (the commit the findings were reported at)' });
  for (const bad of ['main', 'abc123', 42]) assert.throws(() => resolveVersion(bad, snapshot), /version/);
});

test('a stage that compares with another commit reads that one as BASE, and no page of it is taken for one of the PR\'s', async () => {
  const ORIGIN = 'c'.repeat(40), run = {}, reads = [];
  const azure = { readFile: async (_run, _snapshot, path, version) => { reads.push(version[0]); return { path, version, text: `${version[0]}\nsame\n`, size: 7 }; } };
  const review = { ...snapshot, changes: [{ path: '/src/a.ts', changeType: ['edit'] }] }, check = { ...snapshot, base: ORIGIN, baseKind: 'reported', changes: [{ path: '/src/a.ts', changeType: ['edit'] }] };
  const read = (name, path, from, args = {}) => runReviewTool(name, { path, ...args }, { azure, run, snapshot: from }).then(answer => answer.text);
  assert.match(await read('azpr_read_diff', '/src/a.ts', review), /^\/src\/a\.ts — BASE aaaaaaaaaaaa → HEAD bbbbbbbbbbbb \(edit\)[^]*\n- 1   \| a\n\+   1 \| b\n/);
  assert.match(await read('azpr_read_diff', '/src/a.ts', check), /^\/src\/a\.ts — BASE cccccccccccc → HEAD bbbbbbbbbbbb \(edit\)[^]*\n- 1   \| c\n\+   1 \| b\n/);
  assert.match(await read('azpr_read_file', '/src/a.ts', check, { version: 'base' }), /BASE \(the commit the findings were reported at\) cccccccccccc[^]*\n1 \| c\n/);
  // The list of a check says what changed between its two commits, which is not what the PR changed.
  assert.match(await read('azpr_read_diff', '/src/b.ts', review), /\(not in the PR's changed files\)/);
  assert.match(await read('azpr_read_diff', '/src/b.ts', check), /\(not in the list of files changed between the two\)/);
  // The same two commits under the other name are another page: its text says which list it speaks of.
  assert.match(await read('azpr_read_diff', '/src/b.ts', { ...review, baseKind: 'reported' }), /\(not in the list of files changed between the two\)/);
  assert.deepEqual([...new Set(reads)].sort(), ['a', 'b', 'c']);
});

test('file reads are numbered with real line numbers and bounded by lines and bytes', () => {
  const long = Array.from({ length: READ_LINES + 5 }, (_, i) => `l${i + 1}`).join('\n') + '\n';
  const first = renderFile(file(long), { label: 'HEAD (PR source)' }).text;
  assert.match(first, new RegExp(`lines 1-${READ_LINES} of ${READ_LINES + 5}\\. Continue with startLine ${READ_LINES + 1}\\.`));
  assert.match(first, /\n1 \| l1\n2 \| l2\n/);
  assert.match(renderFile(file(long), { label: 'x', startLine: READ_LINES + 4 }).text, /lines 1004-1005 of 1005\.\n[\s\S]*1005 \| l1005$/);
  assert.match(renderFile(file('a\r\nb\r\n'), { label: 'x' }).text, /lines 1-2 of 2\.\n[\s\S]*1 \| a\n2 \| b$/);
  assert.match(renderFile(file(''), { label: 'x' }).text, /is empty\./);
  assert.match(renderFile(file('a\n'), { label: 'x', startLine: 5 }).text, /has 1 lines; startLine 5 is past the end/);
  const wide = Array.from({ length: 50 }, () => 'y'.repeat(2000)).join('\n');
  const bounded = renderFile(file(wide), { label: 'x' }).text;
  assert.ok(Buffer.byteLength(bounded) < 48000);
  assert.match(bounded, /lines 1-22 of 50\. Continue with startLine 23\./);
  const chinese = Array.from({ length: 50 }, () => '中'.repeat(1000)).join('\n');
  const wideBytes = renderFile(file(chinese), { label: 'x' }).text;
  assert.ok(Buffer.byteLength(wideBytes) < 48000, 'Multi-byte text is bounded in bytes, as OpenCode measures tool output.');
  assert.match(wideBytes, /lines 1-14 of 50\. Continue with startLine 15\./);
  assert.match(renderFile(file('', { text: undefined, binary: true, size: 9 }), { label: 'x' }).text, /binary file \(9 bytes\)/);
});

test('listings and threads are compact, sorted and exclude deleted or system comments', () => {
  const listing = renderListing([{ path: '/src', isFolder: true }, { path: '/src/b.ts' }, { path: '/src/a', isFolder: true }], { path: '/src', label: 'HEAD', version: snapshot.head }).text;
  assert.equal(listing, `/src at HEAD ${'b'.repeat(12)} — 2 entries.\n/src/a/\n/src/b.ts`);
  const threads = [
    { id: 1, status: 'active', threadContext: { filePath: '/src/a.ts', rightFileStart: { line: 3 }, rightFileEnd: { line: 4 } },
      comments: [{ content: 'Real note <!-- azpr-comment:' + 'f'.repeat(32) + ' -->', commentType: 'text', author: { displayName: 'Ann' } }, { content: 'voted', commentType: 'system' }] },
    { id: 2, isDeleted: true, comments: [{ content: 'gone' }] },
    { id: 3, comments: [{ content: 'removed', isDeleted: true }] },
    { id: 4, status: 'fixed', comments: [{ content: 'z'.repeat(3000), commentType: 'text' }] },
  ];
  const all = renderThreads(threads, {}).text;
  assert.match(all, /^2 live thread\(s\)\./);
  const rows = JSON.parse(all.slice(all.indexOf('\n') + 1));
  assert.deepEqual(rows[0], { threadId: 1, status: 'active', path: '/src/a.ts', startLine: 3, endLine: 4, side: 'right', azpr: true, comments: [{ author: 'Ann', published: null, content: 'Real note' }] });
  assert.match(rows[1].comments[0].content, /shortened; read threadId 4 for the full text\]$/);
  assert.equal(JSON.parse(renderThreads(threads, { threadId: 4 }).text.split('\n').slice(1).join('\n'))[0].comments[0].content.length, 3000);
  assert.match(renderThreads(threads, { path: '/src/a.ts' }).text, /^1 live thread\(s\) on \/src\/a\.ts\./);
  assert.match(renderThreads(threads, { threadId: 2 }).text, /Thread 2 does not exist on this PR or has no live comments/);
});

test('tool arguments are validated before any Azure call', async () => {
  const azure = { readFile: async () => { throw new Error('must not be called'); }, listItems: async () => [], threads: async () => [] };
  const context = { azure, run: {}, snapshot };
  for (const [name, input, message] of [
    ['azpr_read_file', {}, /path must be a repository path/],
    ['azpr_read_file', { path: ' ' }, /path must be a repository path/],
    ['azpr_read_file', { path: '/a', startLine: 0 }, /startLine must be a positive integer/],
    ['azpr_read_file', { path: '/a', startLine: 5, endLine: 2 }, /endLine must not be smaller/],
    ['azpr_list_files', { recursive: 'yes' }, /recursive must be true or false/],
    ['azpr_pr_threads', { threadId: -1 }, /threadId must be a positive integer/],
    ['azpr_unknown', {}, /Unknown AZPR tool/],
  ]) await assert.rejects(runReviewTool(name, input, context), message);
  const read = await runReviewTool('azpr_read_file', { path: 'src/a.ts', version: 'base' }, { ...context, azure: { readFile: async (_run, _snapshot, path, version) => ({ path, version, text: 'x\n', size: 2 }) } });
  assert.deepEqual(read.observation, { path: '/src/a.ts', version: snapshot.base, text: 'x\n' });
  // Optional arguments sent as null or blank text count as not given.
  const listed = [];
  const lenient = { ...context, azure: { readFile: async (_run, _snapshot, path, version) => ({ path, version, text: 'x\n', size: 2 }), threads: async () => [],
    listItems: async (_run, _snapshot, path, version, recursive) => { listed.push([path, version, recursive]); return []; } } };
  assert.match((await runReviewTool('azpr_read_file', { path: '/a', version: '', startLine: null, endLine: null }, lenient)).text, /^\/a at HEAD/);
  await assert.rejects(runReviewTool('azpr_read_file', { path: '/a', startColumn: 5 }, lenient), /startColumn continues startLine; give both/);
  await assert.rejects(runReviewTool('azpr_read_file', { path: '/a', startLine: 1, startColumn: 0 }, lenient), /startColumn must be a positive integer/);
  await runReviewTool('azpr_list_files', { path: '', version: null, recursive: null }, lenient);
  await runReviewTool('azpr_find_files', { pattern: '*.py', path: ' ' }, lenient);
  assert.deepEqual(listed, [['/', snapshot.head, false], ['/', snapshot.head, true]]);
  assert.match((await runReviewTool('azpr_pr_threads', { path: '', threadId: null }, lenient)).text, /^0 live thread\(s\)\./);
});

test('diffs show both sides of every change and whole content for added or deleted files', async () => {
  const sources = {
    [`${snapshot.base}:/src/a.ts`]: 'function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.price;\n  return sum;\n}\n',
    [`${snapshot.head}:/src/a.ts`]: 'function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.price * item.qty;\n  return sum;\n}\n',
    [`${snapshot.head}:/src/new.ts`]: 'export const flag = true;\n',
    [`${snapshot.base}:/src/old.ts`]: 'export const legacy = 1;\nexport const more = 2;\n',
    [`${snapshot.base}:/src/before.ts`]: 'a\nb\n', [`${snapshot.head}:/src/after.ts`]: 'a\nB\n',
    [`${snapshot.base}:/src/same.ts`]: 'x\n', [`${snapshot.head}:/src/same.ts`]: 'x\n',
  };
  const reads = [];
  const azure = { readFile: async (_run, _snapshot, path, version) => {
    reads.push(`${version.slice(0, 1)}:${path}`);
    if (path === '/src/image.png') return { path, version, binary: true, size: 40 };
    const text = sources[`${version}:${path}`];
    if (text === undefined) throw Object.assign(new Error('missing'), { kind: 'not-found' });
    return { path, version, text, size: text.length };
  } };
  const changes = [{ path: '/src/a.ts', changeType: ['edit'] }, { path: '/src/new.ts', changeType: ['add'] }, { path: '/src/old.ts', changeType: ['delete'] },
    { path: '/src/after.ts', changeType: ['rename', 'edit'], originalPath: '/src/before.ts' }, { path: '/src/image.png', changeType: ['edit'] }];
  const context = { azure, run: {}, snapshot: { ...snapshot, changes } };
  const edit = await runReviewTool('azpr_read_diff', { path: '/src/a.ts' }, context);
  assert.match(edit.text, /^\/src\/a\.ts — BASE aaaaaaaaaaaa → HEAD bbbbbbbbbbbb \(edit\): 1 hunk\(s\); BASE 5 lines, HEAD 5 lines\./);
  assert.match(edit.text, /\n- 3   \|   for \(const item of items\) sum \+= item\.price;\n\+   3 \|   for \(const item of items\) sum \+= item\.price \* item\.qty;\n/);
  assert.deepEqual(edit.observation, { path: '/src/a.ts', version: snapshot.head, text: sources[`${snapshot.head}:/src/a.ts`] }, 'HEAD text stays available for comment anchors.');
  reads.length = 0;
  assert.match((await runReviewTool('azpr_read_diff', { path: '/src/new.ts' }, context)).text, /\(add\): the whole file \(1 lines\) is new in HEAD\.[\s\S]*\n\+   1 \| export const flag = true;$/);
  assert.deepEqual(reads, ['b:/src/new.ts'], 'An added file has no BASE to read.');
  const deleted = await runReviewTool('azpr_read_diff', { path: '/src/old.ts' }, context);
  assert.match(deleted.text, /\(delete\): the whole file \(2 lines\) exists only in BASE\.[\s\S]*\n- 1   \| export const legacy = 1;\n- 2   \| export const more = 2;$/);
  assert.equal(deleted.observation, undefined);
  assert.match((await runReviewTool('azpr_read_diff', { path: '/src/after.ts' }, context)).text, /\(rename, edit from \/src\/before\.ts\): 1 hunk/);
  // Of a path that two entries give, a file deleted and another renamed onto it, the diff is of the file that is there now.
  for (const order of [entries => entries, entries => entries.reverse()]) {
    const twice = order([{ path: '/src/after.ts', changeType: ['delete'] }, { path: '/src/after.ts', changeType: ['rename', 'edit'], originalPath: '/src/before.ts' }]);
    const { text, reads: read } = await runReviewTool('azpr_read_diff', { path: '/src/after.ts' }, { azure, run: {}, snapshot: { ...snapshot, changes: twice } });
    assert.match(text, /\(rename, edit from \/src\/before\.ts\): 1 hunk\(s\)[^]*\n- 2   \| b\n\+   2 \| B/);
    assert.deepEqual(read, [{ path: '/src/before.ts', version: snapshot.base }, { path: '/src/after.ts', version: snapshot.head }]);
  }
  assert.match((await runReviewTool('azpr_read_diff', { path: '/src/same.ts' }, context)).text, /\(not in the PR's changed files\): no differences between BASE and HEAD\./);
  assert.match((await runReviewTool('azpr_read_diff', { path: '/src/image.png' }, context)).text, /binary at BASE; no diff is shown\./);
  assert.match((await runReviewTool('azpr_read_diff', { path: '/src/gone.ts' }, context)).text, /the file exists in neither version\./);
  await assert.rejects(runReviewTool('azpr_read_diff', { path: '/src/a.ts', context: 99 }, context), /context must be an integer from 0 to 50/);
  await assert.rejects(runReviewTool('azpr_read_diff', { path: '/src/a.ts', fromHunk: 0 }, context), /fromHunk must be a positive integer/);
  // Many hunks are paged by characters.
  const many = Array.from({ length: 4000 }, (_, i) => `line ${i} ${'z'.repeat(40)}`);
  sources[`${snapshot.base}:/src/big.ts`] = many.join('\n');
  sources[`${snapshot.head}:/src/big.ts`] = many.map((line, i) => i % 20 === 0 ? `${line} changed${i}` : line).join('\n');
  const first = await runReviewTool('azpr_read_diff', { path: '/src/big.ts' }, context);
  const next = Number(/call again with fromHunk (\d+)\./.exec(first.text)[1]);
  assert.ok(first.text.length < 65000 && next > 1);
  assert.match((await runReviewTool('azpr_read_diff', { path: '/src/big.ts', fromHunk: next }, context)).text, new RegExp(`@@ #${next} BASE ${(next - 1) * 20 - 4}-`));
  // The same edit repeated through a file is folded and explained.
  sources[`${snapshot.head}:/src/big.ts`] = many.map((line, i) => i % 20 === 0 ? `${line} changed` : line).join('\n');
  context.run = {};
  const repeated = (await runReviewTool('azpr_read_diff', { path: '/src/big.ts' }, context)).text;
  assert.match(repeated, /: 200 hunk\(s\), 199 folded;/);
  assert.match(repeated, /199 hunk\(s\) repeat an earlier change and are folded to one line/);
  assert.match(repeated, /\n@@ #2 BASE 21-21 → HEAD 21-21 @@ folded: 2 changed line\(s\) repeating #1 with 0→20, 0→20\n/);
  assert.ok(repeated.length < 30000);
});

test('content search covers unchanged files at one commit, filtered by folder or glob', async () => {
  const archives = [];
  const trees = {
    [snapshot.head]: [['src/parse.py', 'def parse(value):\n    return MutableSequence(value)\n'], ['src/util.py', 'from collections.abc import MutableSequence\n'], ['tests/test_parse.py', 'def test_parse():\n    assert parse([1]) == [1]\n']],
    [snapshot.base]: [['src/parse.py', 'def parse(value):\n    return list(value)\n']],
  };
  const azure = { archive: async (_run, _snapshot, version) => { archives.push(version); return { bytes: zipFiles(trees[version]) }; } };
  const context = { azure, run: {}, snapshot };
  const search = async args => (await runReviewTool('azpr_search_code', args, context)).text;
  assert.equal(await search({ query: 'MutableSequence' }),
    `2 match(es) for "MutableSequence" in 2 file(s) (searched 3 text file(s) at HEAD (PR source) ${'b'.repeat(12)}).\n/src/parse.py:2: return MutableSequence(value)\n/src/util.py:1: from collections.abc import MutableSequence`);
  assert.match(await search({ query: 'parse(', path: '/tests' }), /^2 match\(es\)[\s\S]*\/tests\/test_parse\.py:1: def test_parse\(\):/);
  assert.match(await search({ query: 'parse(', path: '/tests', wholeWord: true }), /^1 match\(es\) for "parse\(" in 1 file\(s\) \(searched 1 text file\(s\)[\s\S]*\n\/tests\/test_parse\.py:2: assert parse\(\[1\]\) == \[1\]$/);
  assert.match(await search({ query: 'def ', path: 'test_*.py' }), /^1 match\(es\)[\s\S]*\/tests\/test_parse\.py:1: def test_parse\(\):$/);
  assert.match(await search({ query: 'MutableSequence', path: '', caseSensitive: null }), /^2 match\(es\) for "MutableSequence" in 2 file\(s\) \(searched 3 text/, 'A blank path searches everything.');
  assert.match(await search({ query: 'mutablesequence', caseSensitive: true }), /^No match for "mutablesequence" in 3 text file\(s\) at HEAD[^.]*\. Try a shorter or different name/);
  assert.match(await search({ query: 'MutableSequence', version: 'BASE' }), /^No match for "MutableSequence" in 1 text file\(s\) at BASE \(merge base\) a{12}\./, 'BASE is searched in its own archive.');
  await search({ query: 'parse' });
  assert.deepEqual(archives, [snapshot.head, snapshot.base], 'One archive per commit and run.');
  const unavailable = { azure: { archive: async () => ({ tooLarge: true, size: 123456789 }) }, run: {}, snapshot };
  assert.match((await runReviewTool('azpr_search_code', { query: 'parse' }, unavailable)).text,
    /^Content search is unavailable for this repository: the repository archive is larger than the azure\.archiveMegabytes setting allows \(123456789 bytes\)\. Find files with azpr_find_files/);
  // The run remembers each reason once for the report and the receipt, without the bytes read before stopping.
  await runReviewTool('azpr_search_code', { query: 'parse', version: 'BASE' }, unavailable);
  assert.deepEqual([...unavailable.run.searchUnavailable], [['the repository archive is larger than the azure.archiveMegabytes setting allows', true]]);
  const damaged = { azure: { archive: async () => ({ bytes: new Uint8Array(40) }) }, run: {}, snapshot };
  assert.match((await runReviewTool('azpr_search_code', { query: 'parse' }, damaged)).text, /^Content search is unavailable for this repository: the repository archive is not a zip file\./);
  assert.deepEqual([...damaged.run.searchUnavailable], [['the repository archive is not a zip file', false]]);
  assert.equal(context.run.searchUnavailable, undefined, 'A run whose searches all ran records nothing.');
  const refused = { azure: { archive: async () => assert.fail('Invalid input reaches Azure DevOps.') }, run: {}, snapshot };
  for (const [args, message] of [[{}, /query must be literal text/], [{ query: ' x ' }, /query must be literal text/], [{ query: 'a\nb' }, /query must be literal text/], [{ query: 'x'.repeat(201) }, /query must be literal text/],
    [{ query: 'parse', wholeWord: 'yes' }, /wholeWord must be true or false/], [{ query: 'parse', path: '/src\n/tests' }, /path must be a folder/], [{ query: 'parse', version: 'main' }, /version/]])
    await assert.rejects(runReviewTool('azpr_search_code', args, refused), message);
});

test('files are found by glob or plain text in one cached recursive listing', async () => {
  let listings = 0;
  const items = ['/', '/src', '/src/app.ts', '/src/config.ts', '/src/lib', '/src/lib/config.yml', '/src/lib/myconfig.ts', '/tests', '/tests/test_app.py', '/tests/unit/test_config.py', '/docs/Routing.md']
    .map(path => ({ path, isFolder: !/\.\w+$/.test(path) }));
  const azure = { listItems: async (run, _snapshot, path, version, recursive) => {
    assert.equal(recursive, true);
    const cache = run.listCache ??= new Map(), key = `${version}\n${path}`;
    if (!cache.has(key)) { listings++; cache.set(key, Promise.resolve(items)); }
    return cache.get(key);
  } };
  const context = { azure, run: {}, snapshot };
  const find = async (pattern, extra = {}) => (await runReviewTool('azpr_find_files', { pattern, ...extra }, context)).text.split('\n').slice(1);
  assert.deepEqual(await find('test_*.py'), ['/tests/test_app.py', '/tests/unit/test_config.py']);
  assert.deepEqual(await find('/src/**/config*'), ['/src/config.ts', '/src/lib/config.yml'], '"**/" spans whole folders only.');
  assert.deepEqual(await find('tests/*.py'), ['/tests/test_app.py']);
  assert.deepEqual(await find('routing'), ['/docs/Routing.md'], 'Plain text is a case-insensitive substring.');
  assert.deepEqual(await find('lib'), ['/src/lib/', '/src/lib/config.yml', '/src/lib/myconfig.ts']);
  assert.match((await runReviewTool('azpr_find_files', { pattern: '*.rs' }, context)).text, /^0 path\(s\) under \/ at HEAD \(PR source\) bbbbbbbbbbbb match "\*\.rs"\. Check the folder/);
  assert.equal(listings, 1, 'One recursive listing serves every search of the same folder and commit.');
  await assert.rejects(runReviewTool('azpr_find_files', { pattern: ' ' }, context), /pattern must be a glob/);
});

test('a transiently missing HEAD cannot make a later diff look like a deletion', async () => {
  const path = '/retry.ts', run = {};
  let missing = true;
  const azure = { readFile: async (_run, _snapshot, file, version) => {
    if (missing && version === snapshot.head) throw Object.assign(new Error('missing'), { kind: 'not-found' });
    return { path: file, version, text: version === snapshot.head ? 'after' : 'before' };
  } };
  const diff = () => runReviewTool('azpr_read_diff', { path }, { run, snapshot, azure });
  assert.match((await diff()).text, /exists only in BASE/);
  assert.equal(run.renderCache?.pages.size ?? 0, 0);
  missing = false;
  const next = await diff();
  assert.match(next.text, /1 hunk/);
  assert.equal(next.observation.text, 'after');
});

test('snapshot additions and deletions can reuse their one-sided diff pages', async () => {
  const run = {}, changes = [{ path: '/new.ts', changeType: ['add'] }, { path: '/old.ts', changeType: ['delete'] }];
  const azure = { readFile: async (_run, _snapshot, path, version) => ({ path, version, text: 'source' }) };
  const diff = path => runReviewTool('azpr_read_diff', { path }, { run, snapshot: { ...snapshot, changes }, azure });
  const first = await diff('/new.ts'), second = await diff('/old.ts');
  const pages = run.renderCache.pages, [added, deleted] = pages.values();
  assert.equal(pages.size, 2);
  assert.deepEqual(await diff('/new.ts'), first);
  assert.equal([...pages.values()].at(-1), added);
  assert.deepEqual(await diff('/old.ts'), second);
  assert.equal([...pages.values()].at(-1), deleted);
});

test('cached pages preserve evidence, isolate windows, path and version, and retry missing sides', async () => {
  const run = {}, path = '/src/a.ts';
  let missing = true, renders = 0;
  const azure = { async readFile(_run, _snapshot, name, version) {
    if (missing && version === snapshot.base) throw Object.assign(new Error('missing'), { kind: 'not-found' });
    return { path: name, version, get text() { if (version === snapshot.base) renders++; return `shared\n${version[0]}\nthird\n`; } };
  } };
  const read = (name, args) => runReviewTool(name, { path, ...args }, { run, snapshot, azure });
  const diff = args => read('azpr_read_diff', args), source = args => read('azpr_read_file', args);
  assert.match((await diff()).text, /is new in HEAD/);
  missing = false;
  const first = await diff();
  assert.match(first.text, /1 hunk/);
  first.reads.length = 0;
  const before = renders;
  const second = await diff({ fromHunk: 1 });
  assert.equal(second.text, first.text);
  assert.deepEqual(second.reads, [{ path, version: snapshot.base }, { path, version: snapshot.head }]);
  assert.ok(before > 0);
  assert.equal(renders, before, 'A repeated diff reuses the rendered page without reading BASE text again.');
  assert.doesNotMatch((await diff({ context: 0 })).text, /shared/);
  const rendered = run.renderCache.pages.size;
  assert.deepEqual((await diff({ fromHunk: 2 })).reads, []);
  assert.deepEqual((await source({ startLine: 99 })).reads, []);
  assert.equal(run.renderCache.pages.size, rendered);
  assert.match((await source({ version: 'base' })).text, /2 \| a/);
  assert.match((await source({ version: 'head' })).text, /2 \| b/);
  assert.doesNotMatch((await source({ endLine: 1 })).text, /third/);
  assert.match((await source({ startLine: 1, startColumn: 2 })).text, /1 \| hared/);
  for (let i = 0; i < 140; i++) assert.ok((await source({ path: '/other' + i })).text.startsWith('/other' + i + ' '));
  assert.ok(run.renderCache.pages.size > 140, 'Small pages can remain cached past 128 entries.');
  const charged = run.renderCache.bytes, afterWindows = renders;
  assert.equal((await diff()).text, first.text);
  assert.equal(renders, afterWindows, 'Reading a cached diff does not render its BASE again.');
  assert.equal(run.renderCache.bytes, charged);
  run.active = false;
  run.renderCache = undefined;
  await source({ startLine: 2 });
  assert.equal(run.renderCache, undefined, 'A late response cannot repopulate the cache after a stop.');
});

test('the rendered page budget charges keys and text, refreshes hits and evicts as many old pages as needed', async () => {
  const limit = 6 * 1024 * 1024, run = {};
  const azure = { async readFile(_run, _snapshot, path, version) {
    return { path, version, text: path.startsWith('/large') ? 'x'.repeat(44000) : '中文😀'.repeat(500) };
  } };
  const source = path => runReviewTool('azpr_read_file', { path }, { run, snapshot, azure });
  const first = await source('/small0');
  const { pages } = run.renderCache;
  const weight = () => [...pages].reduce((sum, [key, page]) => sum + 256 + 2 * (key.length + page.text.length), 0);
  assert.equal(run.renderCache.bytes, weight());
  for (let i = 1; i < 30; i++) await source('/small' + i);
  // Fill to within 5,000 bytes of the limit while retaining the oldest small pages.
  for (let i = 0; limit - run.renderCache.bytes > 90000 && i < 80; i++) await source('/large' + i);
  for (let i = 30; limit - run.renderCache.bytes > 5000 && i < 60; i++) await source('/small' + i);
  const oldest = pages.keys().next().value;
  assert.equal(JSON.parse(oldest)[1], '/small0');
  const before = run.renderCache.bytes, count = pages.size;
  assert.deepEqual(await source('/small0'), first);
  assert.equal(run.renderCache.bytes, before);
  assert.equal([...pages.keys()].at(-1), oldest);
  await source('/large-last');
  assert.ok(pages.size < count - 1, 'A large page displaces several smaller ones.');
  assert.ok(pages.has(oldest), 'The recently reused page survives.');
  assert.ok(run.renderCache.bytes <= limit);
  assert.equal(run.renderCache.bytes, weight());
  assert.deepEqual(await source('/small1'), await runReviewTool('azpr_read_file', { path: '/small1' }, { run: {}, snapshot, azure }));
  assert.ok(run.renderCache.bytes <= limit);
  assert.equal(run.renderCache.bytes, weight());
});

test('one oversized thread is cut inside instead of looping forever', () => {
  const long = [{ id: 7, comments: [{ content: 'x'.repeat(41000), author: { displayName: 'A' } }] }];
  const text = renderThreads(long, { threadId: 7 }).text;
  assert.ok(text.length < 41000);
  assert.match(text, /shortened: this thread is longer than AZPR shows/);
  const chatty = [{ id: 8, comments: Array.from({ length: 400 }, (_, i) => ({ content: `reply ${i} ${'y'.repeat(200)}`, author: { displayName: 'B' } })) }];
  const shown = JSON.parse(renderThreads(chatty, {}).text.split('\n').slice(1).join('\n'));
  assert.equal(shown.length, 1);
  assert.ok(shown[0].omittedComments > 0 && shown[0].comments.length > 0);
});

test('a single very long source line is read losslessly in parts and bounded in diffs', () => {
  const line = Array.from({ length: 220000 }, (_, i) => `v${i % 10}x中`).join('').slice(0, 2_200_000) + 'TAIL_MARKER';
  const source = file(`${line}\nnext\n`);
  let text = renderFile(source, { label: 'HEAD (PR source)' }).text, rebuilt = '', reads = 0;
  for (;;) {
    reads++;
    assert.ok(Buffer.byteLength(text) < 48000);
    rebuilt += text.split('\n\n').slice(1).join('\n\n').replace(/^1 \| /, '');
    const next = /Line 1 continues: call again with startLine 1 and startColumn (\d+)\./.exec(text);
    if (!next) break;
    text = renderFile(source, { label: 'HEAD (PR source)', startLine: 1, startColumn: Number(next[1]) }).text;
  }
  assert.ok(reads > 10);
  assert.equal(rebuilt.split('\n')[0], line, 'Every character of the line is returned exactly once.');
  assert.match(text, /lines 1-2 of 2 \(line 1 from character \d+\)\./, 'The last part of the line is followed by the next line.');
  assert.match(renderFile(source, { label: 'x', startLine: 2, startColumn: 9 }).text, /line 2 has 4 characters; startColumn 9 is past its end/);
  const diff = diffView({ path: '/min.js', change: { changeType: ['edit'] }, snapshot,
    base: { path: '/min.js', version: snapshot.base, text: 'short\n' }, head: { path: '/min.js', version: snapshot.head, text: `${line}\n` } }).text;
  assert.ok(Buffer.byteLength(diff) < 48000, `diff is ${Buffer.byteLength(diff)} bytes`);
  const added = diffView({ path: '/min.js', change: { changeType: ['add'] }, snapshot, base: null, head: { path: '/min.js', version: snapshot.head, text: `${line}\n` } }).text;
  assert.ok(Buffer.byteLength(added) < 48000);
  assert.match(added, /continue it with azpr_read_file \(version "head", startLine 1, startColumn \d+\)/);
});

test('a tool call counts as a read only for the versions whose source it showed', async () => {
  const kept = 'export const enabled = true;\n';
  const lines = (count, line) => Array.from({ length: count }, (_, i) => line(i)).join('\n') + '\n';
  const long = prefix => lines(500, i => `${prefix}_${i} = "${'x'.repeat(150)}";`);
  const repeated = value => lines(60, i => i % 20 === 10 ? `value = "${value}${i}";` : `keep_${i}`);
  const sources = {
    [`${snapshot.base}:/src/a.ts`]: 'const enabled = false;\n', [`${snapshot.head}:/src/a.ts`]: 'const enabled = true;\n',
    [`${snapshot.head}:/src/new.ts`]: 'export const flag = true;\n', [`${snapshot.base}:/src/old.ts`]: 'export const legacy = 1;\n',
    [`${snapshot.base}:/src/same.ts`]: 'x\n', [`${snapshot.head}:/src/same.ts`]: 'x\n', [`${snapshot.head}:/src/empty.ts`]: '',
    [`${snapshot.base}:/src/before.ts`]: 'a\nb\n', [`${snapshot.head}:/src/after.ts`]: 'a\nB\n',
    [`${snapshot.base}:/src/del.ts`]: `removed();\n${kept}`, [`${snapshot.head}:/src/del.ts`]: kept,
    [`${snapshot.base}:/src/ins.ts`]: kept, [`${snapshot.head}:/src/ins.ts`]: `${kept}added();\n`,
    [`${snapshot.base}:/src/long.ts`]: long('old'), [`${snapshot.head}:/src/long.ts`]: long('new'),
    [`${snapshot.base}:/src/repeat.ts`]: repeated('a'), [`${snapshot.head}:/src/repeat.ts`]: repeated('b'),
  };
  const azure = { readFile: async (_run, _snapshot, path, version) => {
    if (path === '/src/image.png') return { path, version, binary: true, size: 40 };
    const text = sources[`${version}:${path}`];
    if (text === undefined) throw Object.assign(new Error('missing'), { kind: 'not-found' });
    return { path, version, text, size: text.length };
  } };
  const changes = [{ path: '/src/a.ts', changeType: ['edit'] }, { path: '/src/new.ts', changeType: ['add'] }, { path: '/src/old.ts', changeType: ['delete'] },
    { path: '/src/empty.ts', changeType: ['add'] }, { path: '/src/after.ts', changeType: ['rename', 'edit'], originalPath: '/src/before.ts' }, { path: '/src/image.png', changeType: ['edit'] },
    ...['/src/del.ts', '/src/ins.ts', '/src/long.ts', '/src/repeat.ts'].map(path => ({ path, changeType: ['edit'] }))];
  const context = { azure, run: {}, snapshot: { ...snapshot, changes } };
  const reads = async (name, input) => (await runReviewTool(name, input, context)).reads.map(read => `${read.version.slice(0, 1)}:${read.path}`);
  assert.deepEqual(await reads('azpr_read_file', { path: '/src/a.ts' }), ['b:/src/a.ts']);
  assert.deepEqual(await reads('azpr_read_file', { path: '/src/a.ts', version: 'base' }), ['a:/src/a.ts']);
  // Answers about the range show no source (the PR #9 review's reproduction).
  assert.deepEqual(await reads('azpr_read_file', { path: '/src/a.ts', startLine: 99 }), []);
  assert.deepEqual(await reads('azpr_read_file', { path: '/src/a.ts', startLine: 1, startColumn: 99 }), []);
  assert.deepEqual(await reads('azpr_read_file', { path: '/src/empty.ts' }), []);
  assert.deepEqual(await reads('azpr_read_file', { path: '/src/image.png' }), []);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/a.ts' }), ['a:/src/a.ts', 'b:/src/a.ts']);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/a.ts', fromHunk: 99 }), []);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/new.ts' }), ['b:/src/new.ts']);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/old.ts' }), ['a:/src/old.ts']);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/after.ts' }), ['a:/src/before.ts', 'b:/src/after.ts']);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/empty.ts' }), []);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/same.ts' }), [], 'Identical versions show no lines.');
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/image.png' }), []);
  // A diff reads a version only through the rows it shows: "-" BASE, "+" HEAD,
  // a blank mark both (the PR #9 re-review's reproduction).
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/del.ts', context: 0 }), ['a:/src/del.ts']);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/del.ts' }), ['a:/src/del.ts', 'b:/src/del.ts'], 'A context row is in both versions.');
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/ins.ts', context: 0 }), ['b:/src/ins.ts']);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/long.ts' }), ['a:/src/long.ts'], 'The byte cut came before any HEAD row.');
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/repeat.ts' }), ['a:/src/repeat.ts', 'b:/src/repeat.ts']);
  assert.deepEqual(await reads('azpr_read_diff', { path: '/src/repeat.ts', fromHunk: 2 }), [], 'Folded repeats show no row.');
  // The tool-output safety cut may remove the rows of a version: a cut answer is no read.
  const far = `/${'文'.repeat(999)}`, near = `/${'舊'.repeat(999)}`;
  sources[`${snapshot.base}:${near}`] = long('old');
  sources[`${snapshot.head}:${far}`] = long('new');
  const beforeCut = context.run.renderCache.pages.size;
  const cut = await runReviewTool('azpr_read_diff', { path: far }, { ...context, snapshot: { ...context.snapshot, changes: [{ path: far, changeType: ['rename', 'edit'], originalPath: near }] } });
  assert.match(cut.text, /\[Output cut to the tool-output limit; request a narrower range\.\]$/);
  assert.deepEqual(cut.reads, []);
  assert.equal(context.run.renderCache.pages.size, beforeCut);
  // The observation used for comment anchors is the file read itself, whatever the answer showed.
  assert.equal((await runReviewTool('azpr_read_file', { path: '/src/a.ts', startLine: 99 }, context)).observation.text, sources[`${snapshot.head}:/src/a.ts`]);
});
