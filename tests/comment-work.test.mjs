import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fileSystem, { chmod, mkdir, mkdtemp, readdir, rm, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareComments, publishPlan, plansWithoutModel, PLANNING_FINDINGS_PER_PAGE, PAGE_CONTINUATIONS, discussionDigest, pairable, sourceWindow, candidatePages, repeatEligible, severitySets, boundedGroups } from '../src/comment-work.mjs';
import { createCommentData, captureObservation, observationIndex, anchorObservations, savedSource, observationKey, putOnce, pageRows, textPages, pagesOf as writtenPages, ROW_CHARACTERS } from '../src/comment-data.mjs';
import { HOST_READ_LINE_CHARACTERS } from '../src/host.mjs';
import { createAzureClient, parsePullRequestUrl, markersInThreads } from '../src/azure.mjs';
import { createToolQueue } from '../src/tool-queue.mjs';
import { parseLocation, publicationItems, sendingOrder, assemblePlan, describeEarlierText, inlineMarker, sharedMarker, summaryMarker, publishableFindings, publicationStarted,
  postedRows, postedCover } from '../src/comments.mjs';
import { renderPublication, publicationEntries, movedPublication, renderOtherPlaces, listedPlaces, listablePlace, commentAttribution } from '../src/attribution.mjs';
import { PROMPTS, roleFor, buildAgents, validateSettings } from '../src/config.mjs';
import { createReviewStore, withTexts, serializeReview, deserializeReview } from '../src/store.mjs';
import { fakeAzure, azureError, AZURE_HEADERS, FAKE_PAT } from './fake-azure.mjs';
import { replaced } from './replaced.mjs';
import { byMarker, deferred, sleep, within } from './runtime-fixture.mjs';

const head = 'b'.repeat(40);
// The attribution of a comment as the runtime writes it, in English.
const ATTRIBUTION = commentAttribution({ stages: [{ model: 'fixture/reviewer' }] }, 'en', 'fixture/planner');
// The lines AZPR 0.5.0 to 0.6.1 wrote under the comments of a verified and of a quick review saved by 0.4.x, word for
// word as they stand on PRs (the same provenance and planner): nothing writes them any more, and they are still read.
const EARLIER_ATTRIBUTIONS = {
  verified: 'AI-generated review; not human review or approval. Models: `fixture/reviewer`, `fixture/planner`',
  quick: 'AI-generated review; not human review or approval. Review method: quick review, not independently verified. Models: `fixture/reviewer`, `fixture/planner`',
};
const literal = text => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const finding = (id, severity = 'high') => ({ id, summary: `Defect ${id}`, evidence: 'e', counterevidence: 'c', location: 'head:/src/Main.java:2', severity, suggestion: 's' });

// What the record of a review of this pipeline says of itself (reviewer passes, a duplicate check and a rating; the
// record names that method), and the row a finding is in it. A finding may name the session that reported it (`shard`).
const RECORD = { profile: 'review', verification: 'none', method: { kind: 'reviewers', version: 1, requested: ['fixture/reviewer', 'fixture/reviewer'],
  passes: [{ pass: 1, model: 'fixture/reviewer', sessions: 1, failed: 0 }, { pass: 2, model: 'fixture/reviewer', sessions: 1, failed: 0 }],
  duplicateCheck: { groups: 0, failed: 0, merged: 0, refused: 0 }, rating: { state: 'first', model: 'fixture/reviewer', sessions: 1, failed: 0, rated: 0, kept: 0 } } };
const reportedRow = ({ id, shard = '1/1 pass 1', ...own }) => ({ id, status: 'REPORTED', reason: 'r', finding: own, inline: true, reviewerSeverity: own.severity, shard, pass: 1, localId: id, sessions: [shard] });
// The line of a file that `comment(id)` quotes for a finding.
const codeFor = id => `code for ${id}`;

// A private data store in a directory of its own, which goes when the test ends.
async function privateStore(t) {
  const directory = await mkdtemp(join(tmpdir(), 'azpr-comment-data-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, store: await createCommentData({ root: directory }) };
}

/**
 * A saved review of this pipeline with these findings, its private data store and a fake Azure DevOps. A finding is
 * REPORTED only when its own session read its file at that commit, so the review has those reads on record, and a
 * comment for it must quote text found in them or in what the runtime reads. `source` gives a file's text as the
 * sessions read it; by default it holds the line `comment(id)` quotes for each of the file's findings.
 */
async function setup(t, findings, azure = fakeAzure(), { source = (path, located) => located.map(f => codeFor(f.id)).join('\n') + '\n' } = {}) {
  const { store } = await privateStore(t);
  const target = parsePullRequestUrl(azure.prUrl());
  const review = {
    id: 'abcdef12', target, outputLanguage: 'en', attribution: ATTRIBUTION, ...RECORD,
    snapshot: { head, base: 'a'.repeat(40), files: ['/src/Main.java'], prId: azure.state.prId, repositoryId: 'rid', projectId: 'pid' },
    final: { report: 'Final report text', reviewWarnings: [], newFindings: [],
      dispositions: findings.map(reportedRow) },
    toolText: [], publication: new Map(),
  };
  const paths = [...new Set(findings.map(f => parseLocation(f.location)?.path).filter(Boolean))];
  review.toolText = await Promise.all(paths.map(path => captureObservation(store, 'azpr_read_file', { path, version: head },
    source(path, findings.filter(f => parseLocation(f.location)?.path === path)))));
  return { review, store, azure };
}

/**
 * Mirror the runtime's stage loop: evaluate, repair up to twice, then finalize. Like the runtime's, it asks the
 * handler before each correction whether its work is still wanted.
 */
function stages(answer) {
  const payloads = [];
  const invoke = async (payload, handler) => {
    payloads.push(payload);
    let evaluation, text;
    for (let turn = 0; ; turn++) {
      text = await answer(payload, turn, evaluation);
      evaluation = await handler.evaluate(text, evaluation?.result);
      if (!evaluation.issues?.length || turn >= 2 || handler.abandoned?.() === true) break;
    }
    return evaluation.issues?.length && handler.finalize ? handler.finalize(text) : evaluation.result;
  };
  return { invoke, payloads };
}
const comment = id => ({ findingId: id, severity: 'high', path: '/src/Main.java', startLine: 1, endLine: 1, anchor: codeFor(id), body: `🔴 high: ${id} loses state` });
// A wait that must end by what it waits for: running out of time fails the test instead of letting it pass late.
const inTime = (promise, what, ms = 5000) => {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out waiting for ${what}.`)), ms); })]).finally(() => clearTimeout(timer));
};

test('planning pages hold at most four findings and assemble one plan with every finding accounted for', async t => {
  const findings = Array.from({ length: 10 }, (_, i) => finding(`F-${i + 1}`, i === 9 ? 'low' : 'high'));
  const { review, store } = await setup(t, findings);
  const { invoke, payloads } = stages(async payload => JSON.stringify({ status: 'READY',
    comments: payload.findings.filter(f => f.severity !== 'low').map(f => comment(f.id)),
    skipped: payload.findings.filter(f => f.severity === 'low').map(f => ({ findingId: f.id, cause: 'low-severity', reason: 'Low.' })),
    ...(payload.commentWork.allowSummary ? { summary: 'Purpose.' } : {}) }));
  const plan = await prepareComments(review, store, invoke);
  assert.equal(payloads.length, 3);
  assert.ok(payloads.every(p => p.findings.length <= PLANNING_FINDINGS_PER_PAGE));
  assert.equal(plan.comments.length, 9);
  assert.deepEqual(plan.skipped.map(s => s.findingId), ['F-10']);
  assert.equal(new Set(plan.comments.map(c => c.marker)).size, 9);
  assert.match(plan.summary.content, /Purpose\./);
  assert.equal(payloads.filter(p => p.commentWork.allowSummary).length, 1, 'Only the first page writes the summary note.');
});

test('a page with problems is repaired in place; what stays broken is skipped, not fatal', async t => {
  const { review, store } = await setup(t, [finding('F-1'), finding('F-2')]);
  let turns = 0;
  const { invoke } = stages(async (payload, turn) => {
    turns++;
    if (turn === 0) return JSON.stringify({ status: 'READY', comments: [{ ...comment('F-1'), path: '/elsewhere.java' }], skipped: [] });
    return JSON.stringify({ status: 'READY', comments: [comment('F-1')], skipped: [] });
  });
  const plan = await prepareComments(review, store, invoke);
  assert.equal(turns, 3);
  assert.deepEqual(plan.comments.map(c => c.findingId), ['F-1']);
  assert.deepEqual(plan.skipped.map(s => s.findingId), ['F-2']);
  assert.match(plan.skipped[0].reason, /did not address/);
});

test('a skip whose cause the page contradicts goes back to the planner, which then comments', async t => {
  // As in a live PR #3 plan: the page showed the finding's whole file and the planner said it had no source.
  const file = 'line one\nconst value = load();\n';
  const { review, store } = await setup(t, [finding('F-1'), finding('F-2')], undefined, { source: () => file });
  const thread = { findingId: 'F-2', cause: 'existing-thread', threadId: 5, reason: 'Thread 5 covers it.' };
  const { invoke, payloads } = stages(async (payload, turn) => turn === 0
    ? JSON.stringify({ status: 'READY', comments: [], skipped: [{ findingId: 'F-1', cause: 'cannot-anchor', reason: 'This page has no source passage for F-1.' }, thread] })
    : JSON.stringify({ status: 'READY', comments: [{ ...comment('F-1'), startLine: 2, endLine: 2, anchor: 'const value = load();' }], skipped: [thread] }));
  const plan = await prepareComments(review, store, invoke, { fetchSource: async () => file, discussions: [{ threadId: 5, path: '/src/Main.java', line: 2 }] });
  assert.deepEqual(payloads[0].sourceExcerpts.map(item => [item.findingIds.join(), item.firstLine, item.lastLine]), [['F-1,F-2', 1, 2]]);
  assert.deepEqual(plan.comments.map(c => [c.findingId, c.startLine]), [['F-1', 2]]);
  assert.deepEqual(plan.skipped, [thread]);
});

test('on a large PR a page carries the files and dispositions of its findings and references the complete lists', async t => {
  const findings = Array.from({ length: 6 }, (_, i) => ({ ...finding(`F-${i + 1}`), location: `head:/src/File${i + 1}.java:2` }));
  const { review, store } = await setup(t, findings);
  const files = Array.from({ length: 316 }, (_, i) => `/src/File${i + 1}.java`);
  review.snapshot.files = files;
  review.final.dispositions.push(...Array.from({ length: 40 }, (_, i) => ({ id: `R-${i + 1}`, status: 'MERGED', mergedInto: i ? 'F-6' : 'F-1', reason: 'Same root cause as the finding it merged into.' })));
  const { invoke, payloads } = stages(async payload => JSON.stringify({ status: 'READY', comments: payload.findings.map(f => ({ ...comment(f.id), path: /head:([^:]+)/.exec(f.location)[1] })), skipped: [] }));
  const plan = await prepareComments(review, store, invoke);
  assert.equal(plan.comments.length, 6, 'The runtime still checks paths against every changed file.');
  // Pages are prepared side by side, so read their payloads by page.
  const [first, second] = [1, 2].map(page => payloads.find(p => p.commentWork.page === page));
  assert.deepEqual(first.snapshot.files, ['/src/File1.java', '/src/File2.java', '/src/File3.java', '/src/File4.java']);
  assert.equal(first.snapshot.changedFileCount, 316);
  assert.deepEqual(JSON.parse(await store.read(first.snapshot.allFiles.azprData)), files);
  assert.deepEqual(first.dispositions.map(row => row.id), ['F-1', 'F-2', 'F-3', 'F-4', 'R-1'], "A page keeps its findings' decisions and what merged into them.");
  assert.equal(JSON.parse(await store.read(second.allDispositions.azprData)).length, 46);
  assert.ok(JSON.stringify(first).length < 9000, `${JSON.stringify(first).length} characters`);
  // A small PR keeps both lists inline, as before.
  const small = await setup(t, [finding('F-1')]);
  const few = stages(async () => JSON.stringify({ status: 'READY', comments: [comment('F-1')], skipped: [] }));
  await prepareComments(small.review, small.store, few.invoke);
  assert.deepEqual([few.payloads[0].snapshot.files, few.payloads[0].dispositions.length, few.payloads[0].allFiles, few.payloads[0].allDispositions], [['/src/Main.java'], 1, undefined, undefined]);
});

test('CONTINUE checkpoints keep finished work; a checkpoint without progress skips what is open instead of failing', async t => {
  const { review, store } = await setup(t, [finding('F-1'), finding('F-2')]);
  let sessions = 0;
  const { invoke, payloads } = stages(async payload => {
    sessions++;
    if (!payload.continuation) return JSON.stringify({ status: 'CONTINUE', comments: [comment('F-1')], skipped: [], continuation: 'Check F-2 next.' });
    return JSON.stringify({ status: 'READY', comments: [comment('F-2')], skipped: [] });
  });
  const plan = await prepareComments(review, store, invoke);
  assert.equal(sessions, 2);
  assert.equal(payloads[1].findings.length, 1);
  assert.deepEqual(plan.comments.map(c => c.findingId), ['F-1', 'F-2']);
  const stuck = await setup(t, [finding('F-1'), finding('F-2')]);
  const notices = [];
  const loop = stages(async payload => JSON.stringify(payload.continuation
    ? { status: 'CONTINUE', comments: [], skipped: [], continuation: 'Still reading.' }
    : { status: 'CONTINUE', comments: [comment('F-1')], skipped: [], continuation: 'Check F-2 next.' }));
  const kept = await prepareComments(stuck.review, stuck.store, loop.invoke, { progress: message => notices.push(message) });
  assert.equal(loop.payloads.length, 2, 'The first continuation repeats the checkpoint and ends the page.');
  assert.deepEqual(kept.comments.map(c => c.findingId), ['F-1'], 'Finished work is kept.');
  assert.deepEqual(kept.skipped.map(s => [s.findingId, s.reason]), [['F-2', 'The comment planner repeated a checkpoint without progress; it remains in the summary index.']]);
  assert.match(kept.summary.content, /F-2/, 'The skipped finding stays in the summary index.');
  assert.deepEqual(notices.filter(n => /without progress/.test(n)), ['Planning comments, page 1 of 1: the planner repeated a checkpoint without progress; 1 finding(s) skipped.']);
  // The notice that a page starts, which the panel shows while the comments are planned.
  assert.equal(notices.filter(n => n === 'Planning comments, page 1 of 1').length, 1, notices.join('\n'));
});

test('a page gets at most three continuation sessions even when each one reads something new; later pages still run', async t => {
  const findings = Array.from({ length: PLANNING_FINDINGS_PER_PAGE + 1 }, (_, i) => finding(`F-${i + 1}`));
  const { review, store } = await setup(t, findings);
  let reads = 0;
  const { invoke, payloads } = stages(async payload => {
    if (payload.commentWork.page === 2) return JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [] });
    // Page 1 never finishes, but every session reads new source, so its checkpoint always differs.
    if (++reads > 10) throw new Error('Page 1 kept continuing: the continuation cap is missing.');
    review.commentEvidence = [...(review.commentEvidence ?? []), { page: 1, tool: 'azpr_read_file', input: { path: '/src/Main.java', offset: reads }, result: await store.object({ output: `part ${reads}` }) }];
    return JSON.stringify({ status: 'CONTINUE', comments: payload.continuation ? [] : [comment('F-1')], skipped: [], continuation: `Read part ${reads}; more to read.` });
  });
  const notices = [];
  const plan = await prepareComments(review, store, invoke, { progress: message => notices.push(message) });
  assert.equal(payloads.filter(p => p.commentWork.page === 1).length, 1 + PAGE_CONTINUATIONS, 'Page 1 stops after its first session and three continuations.');
  // Each continuation is handed what the page's sessions before it read.
  const handed = await Promise.all(payloads.filter(p => p.commentWork.page === 1).slice(1).map(async p => (await store.read(p.workEvidence)).trim().split('\n').map(row => JSON.parse(row).input.offset)));
  assert.deepEqual(handed, [[1], [1, 2], [1, 2, 3]]);
  assert.equal(payloads.filter(p => p.commentWork.page === 2).length, 1);
  assert.deepEqual(plan.comments.map(c => c.findingId), ['F-1', 'F-5']);
  assert.deepEqual(plan.skipped.map(s => s.findingId), ['F-2', 'F-3', 'F-4']);
  assert.ok(plan.skipped.every(s => s.reason === 'The comment planner did not finish the page in 4 sessions; it remains in the summary index.'));
  assert.ok(notices.includes('Planning comments, page 1 of 2: the planner did not finish the page in 4 sessions; 3 finding(s) skipped.'));
});

test('what every planning page is handed alike is put once for the whole planning', async t => {
  // Two pages, one of which continues once, and a report in two segments, so that every page is handed a
  // reference to the whole report. Putting it reads and checks the stored value each time; planning does it once.
  const findings = Array.from({ length: PLANNING_FINDINGS_PER_PAGE + 1 }, (_, i) => finding(`F-${i + 1}`));
  const { review, store } = await setup(t, findings);
  review.final.report = Array.from({ length: 400 }, (_, i) => `Report line ${i} about the change under review.`).join('\n');
  const puts = [];
  const counting = { ...store, put(text, format) { puts.push(text); return store.put(text, format); }, object(value) { return this.put(JSON.stringify(value, null, 2), 'json'); } };
  const { invoke, payloads } = stages(async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [] })
    : payload.commentWork.page === 1 && !payload.continuation
      ? JSON.stringify({ status: 'CONTINUE', comments: [comment('F-1')], skipped: [], continuation: 'F-2 to F-4 are still to check.' })
      : JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [] }));
  const plan = await prepareComments(review, counting, invoke);
  assert.equal(plan.comments.length, findings.length);
  const planned = payloads.filter(payload => payload.commentWork.kind === 'plan');
  assert.deepEqual(planned.map(payload => `${payload.commentWork.page}${payload.continuation ? ' continued' : ''}`).sort(), ['1', '1 continued', '2'], 'Page 1, its continuation, and page 2.');
  assert.ok(planned.every(payload => payload.reportReference && payload.reportReference.sha256 === planned[0].reportReference.sha256), 'Each is handed the whole report.');
  assert.equal(await store.read(planned[0].reportReference), review.final.report);
  assert.equal(puts.filter(text => text === review.final.report).length, 1, 'The whole report was put once.');
});

test('pages planned side by side assemble exactly as one at a time, whichever page finishes first', async t => {
  // F-1 (page 1) and F-5 (page 2) quote the same line, so their ordinals follow page order.
  const findings = Array.from({ length: PLANNING_FINDINGS_PER_PAGE + 2 }, (_, i) => finding(`F-${i + 1}`));
  const answer = payload => JSON.stringify({ status: 'READY', skipped: [], summaryDetails: `Details of page ${payload.commentWork.page}.`,
    comments: payload.findings.map(f => ({ ...comment(f.id), anchor: ['F-1', 'F-5'].includes(f.id) ? 'shared line' : `code for ${f.id}` })),
    ...(payload.commentWork.allowSummary ? { summary: 'Purpose.' } : {}) });
  // The file as the review's sessions read it: the line both comments quote, then each finding's own.
  const source = (path, located) => ['shared line', ...located.map(f => codeFor(f.id))].join('\n') + '\n';
  const one = await setup(t, findings, undefined, { source });
  const sequential = await prepareComments(one.review, one.store, stages(async payload => answer(payload)).invoke, { parallel: 1 });
  const two = await setup(t, findings, undefined, { source });
  const secondDone = deferred(), finished = [];
  const { invoke, payloads } = stages(async payload => {
    if (payload.commentWork.page === 1) await within(secondDone.promise);
    return answer(payload);
  });
  const parallel = await prepareComments(two.review, two.store, async (payload, handler) => {
    const page = await invoke(payload, handler);
    finished.push(payload.commentWork.page);
    if (payload.commentWork.page === 2) secondDone.resolve();
    return page;
  }, { parallel: 2 });
  assert.deepEqual(finished, [2, 1], 'Page 2 finished first.');
  const pairs = plan => plan.comments.map(c => [(c.findingIds ?? [c.findingId]).join('+'), c.marker]);
  assert.deepEqual(pairs(parallel), pairs(sequential), 'Every finding keeps the marker it gets when pages run one at a time.');
  assert.deepEqual(parallel, sequential);
  const shared = parallel.comments.filter(c => c.anchor === 'shared line');
  assert.deepEqual(shared.map(c => [c.findingId, c.marker]),
    [['F-1', inlineMarker(two.review.target, shared[0], 0)], ['F-5', inlineMarker(two.review.target, shared[1], 1)]], 'Ordinals follow page order.');
  assert.match(parallel.summary.content, /Purpose\.[\s\S]*Details of page 1\.\n\nDetails of page 2\./);
  assert.ok(payloads.every(p => !('priorPages' in p)), 'No page depends on what another page produced.');
});

test('at most `parallel` pages are planned at once, and two lanes do overlap', async t => {
  const findings = Array.from({ length: PLANNING_FINDINGS_PER_PAGE * 3 + 1 }, (_, i) => finding(`F-${i + 1}`));
  for (const parallel of [2, 1]) {
    const { review, store } = await setup(t, findings);
    let running = 0, most = 0;
    const together = deferred();
    const { invoke, payloads } = stages(async payload => {
      most = Math.max(most, ++running);
      // The first two pages wait for each other, briefly, so one lane cannot hang the test.
      if (payload.commentWork.page <= 2) { if (running === 2) together.resolve(); await Promise.race([together.promise, sleep(200)]); }
      await sleep(2);
      running--;
      return JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [] });
    });
    const plan = await prepareComments(review, store, invoke, { parallel });
    assert.equal(most, parallel, `${parallel} lane(s)`);
    assert.equal(payloads.length, 4);
    assert.equal(plan.comments.length, findings.length);
  }
});

test('only the first page writes the summary note; a note from another page is dropped without a repair turn', async t => {
  const findings = Array.from({ length: PLANNING_FINDINGS_PER_PAGE + 1 }, (_, i) => finding(`F-${i + 1}`));
  const { review, store } = await setup(t, findings);
  const turns = [], results = [];
  const { invoke, payloads } = stages(async payload => {
    turns.push(payload.commentWork.page);
    // Page 1 writes no note; page 2 writes one although it may not.
    return JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [],
      ...(payload.commentWork.page === 2 ? { summary: 'Page 2 note.', summaryDetails: '### Details from page 2' } : {}) });
  });
  const plan = await prepareComments(review, store, async (payload, handler) => {
    const page = await invoke(payload, handler);
    results.push([payload.commentWork.page, page]);
    return page;
  });
  assert.deepEqual(payloads.map(p => [p.commentWork.page, p.commentWork.allowSummary]).sort(), [[1, true], [2, false]]);
  assert.deepEqual(turns.sort(), [1, 2], 'The dropped note cost no repair turn.');
  const second = results.find(([page]) => page === 2)[1];
  assert.equal(second.summary, undefined);
  assert.ok(second.corrections.some(c => c.action === 'drop-unallowed-summary'));
  assert.doesNotMatch(plan.summary.content, /Page 2 note|Review notes/, 'Without a note from page 1 the summary has no review notes.');
  assert.match(plan.summary.content, /### Details from page 2/, 'The page keeps its summary details.');
  // The first page may still write the note in a continuation session.
  const cont = await setup(t, [finding('F-1'), finding('F-2')]);
  const later = stages(async payload => JSON.stringify(payload.continuation
    ? { status: 'READY', comments: [comment('F-2')], skipped: [], summary: 'Purpose.' }
    : { status: 'CONTINUE', comments: [comment('F-1')], skipped: [], continuation: 'Check F-2 next.' }));
  const kept = await prepareComments(cont.review, cont.store, later.invoke);
  assert.deepEqual(later.payloads.map(p => p.commentWork.allowSummary), [true, true]);
  assert.match(kept.summary.content, /\*\*Review notes\*\*\n\nPurpose\./);
});

test('a continuing page keeps its own checkpoint and evidence while another page runs', async t => {
  const findings = Array.from({ length: PLANNING_FINDINGS_PER_PAGE + 1 }, (_, i) => finding(`F-${i + 1}`));
  const { review, store } = await setup(t, findings);
  // What a planner session read, as the runtime keeps it: the result is a value the store holds.
  const read = async (page, offset) => ({ sessionID: `ses_${page}`, page, tool: 'azpr_read_file', input: { path: '/src/Main.java', offset }, result: await store.object({ output: `page ${page}, offset ${offset}` }) });
  // Page 2 reads before page 1's first session ends and finishes, with details, before its second ends.
  const secondRead = deferred(), firstSession = deferred(), secondDone = deferred();
  const { invoke, payloads } = stages(async payload => {
    if (payload.commentWork.page === 2) {
      review.commentEvidence = [...(review.commentEvidence ?? []), await read(2, 99)];
      secondRead.resolve();
      await within(firstSession.promise);
      return JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [], summaryDetails: 'Page 2 details.' });
    }
    if (!payload.continuation) {
      await within(secondRead.promise);
      const own = await read(1, 1);
      review.commentEvidence = [...(review.commentEvidence ?? []), own];
      return JSON.stringify({ status: 'CONTINUE', comments: [comment('F-1')], skipped: [], continuation: 'Check F-2 to F-4 next.' });
    }
    await within(secondDone.promise);
    return JSON.stringify({ status: 'CONTINUE', comments: [], skipped: [], continuation: 'Still checking F-2 to F-4.' });
  });
  const notices = [];
  const plan = await prepareComments(review, store, async (payload, handler) => {
    const page = await invoke(payload, handler);
    if (payload.commentWork.page === 2) secondDone.resolve();
    else if (!payload.continuation) firstSession.resolve();
    return page;
  }, { progress: message => notices.push(message) });
  const first = payloads.filter(p => p.commentWork.page === 1);
  assert.equal(first.length, 2, "Page 2's read and details were not page 1's progress.");
  const work = (await store.read(first[1].workEvidence)).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(work.map(item => item.page), [1], "A continuation sees only its own page's reads.");
  assert.deepEqual(plan.comments.map(c => c.findingId), ['F-1', 'F-5']);
  assert.deepEqual(plan.skipped.map(s => s.findingId), ['F-2', 'F-3', 'F-4']);
  assert.ok(notices.includes('Planning comments, page 1 of 2: the planner repeated a checkpoint without progress; 3 finding(s) skipped.'));
});

test('after a page fails no page or continuation starts; the running page finishes before the failure is thrown', async t => {
  const findings = Array.from({ length: PLANNING_FINDINGS_PER_PAGE * 2 + 1 }, (_, i) => finding(`F-${i + 1}`));
  const { review, store } = await setup(t, findings);
  const firstEntered = deferred(), secondFailed = deferred(), started = [];
  let firstFinished = false;
  await assert.rejects(prepareComments(review, store, async (payload, handler) => {
    started.push(`${payload.commentWork.page}${payload.continuation ? ' continued' : ''}`);
    if (payload.commentWork.page === 2) {
      await within(firstEntered.promise);
      secondFailed.resolve();
      throw new Error('Page 2 failed permanently.');
    }
    firstEntered.resolve();
    await within(secondFailed.promise);
    await sleep(10);
    firstFinished = true;
    // Page 1 asks to continue, but no continuation starts after a failure.
    return (await handler.evaluate(JSON.stringify({ status: 'CONTINUE', comments: [comment('F-1')], skipped: [], continuation: 'Check the rest next.' }))).result;
  }), /Page 2 failed permanently/);
  assert.ok(firstFinished, 'The failure is thrown only after the running page finished.');
  assert.deepEqual(started.sort(), ['1', '2'], 'Neither page 3 nor a continuation of page 1 started.');
  // When both running pages fail, the lower page's failure is thrown.
  const both = await setup(t, findings);
  const entered = deferred(), failed = deferred();
  await assert.rejects(prepareComments(both.review, both.store, async payload => {
    if (payload.commentWork.page === 2) { await within(entered.promise); failed.resolve(); throw new Error('Page 2 failed.'); }
    entered.resolve();
    await within(failed.promise);
    await sleep(5);
    throw new Error('Page 1 failed.');
  }), /Page 1 failed/);
});

test('a page still preparing its input when another page fails starts no model work', async t => {
  // F-5 has a severity of its own, so no two places could share a comment: nothing is read before the pages.
  const findings = [...Array.from({ length: PLANNING_FINDINGS_PER_PAGE }, (_, i) => finding(`F-${i + 1}`)), { ...finding('F-5', 'medium'), location: 'head:/src/Other.java:2' }];
  const { review, store } = await setup(t, findings);
  review.snapshot.files.push('/src/Other.java');
  const fetching = deferred(), release = deferred(), started = [];
  const fetchSource = async path => {
    if (path === '/src/Other.java') { fetching.resolve(); await within(release.promise); }
    return 'line one\nline two\n';
  };
  await assert.rejects(prepareComments(review, store, async payload => {
    started.push(payload.commentWork.page);
    // Page 2 is still fetching its source; it may go on only after this failure is recorded.
    await within(fetching.promise);
    setTimeout(release.resolve, 20);
    throw new Error('Page 1 failed.');
  }, { fetchSource }), /Page 1 failed/);
  assert.deepEqual(started, [1]);
});

test('a page whose comments are being checked when another page fails reads no further saved observation', async t => {
  // Two pages side by side. Page 2 has its answer and reads the review's saved observations of the file to check
  // its comment's anchor, eight values at a time; page 1 fails meanwhile. No plan will be made, so the values
  // after the batch that is under way are not read.
  const findings = Array.from({ length: PLANNING_FINDINGS_PER_PAGE + 1 }, (_, i) => finding(`F-${i + 1}`));
  const { review, store } = await setup(t, findings);
  // The file itself, which holds the line that page 2's comment quotes, is the last of them: it is not read.
  review.toolText.unshift(...await Promise.all(Array.from({ length: 20 }, (_, i) => captureObservation(store, 'azpr_read_diff', { path: '/src/Main.java', version: head, context: i }, `diff window ${i}\n`))));
  const checking = deferred(), failed = deferred();
  let reads = 0, checked;
  const turns = [];
  const counting = { ...store, async read(reference) {
    if (++reads === 1) {
      checking.resolve();
      await inTime(failed.promise, 'page 1 to fail');
      // The failure is recorded by the time the next task runs.
      await new Promise(resolve => setImmediate(resolve));
    }
    return store.read(reference);
  } };
  // The stage's own loop, as the runtime runs it: an answer with problems gets a correction turn while turns are
  // left, unless the handler says that its work was given up.
  const staged = (pageTwo, seen) => stages(async (payload, turn, evaluation) => {
    if (payload.commentWork.kind === 'group') return JSON.stringify({ status: 'READY', groups: [] });
    if (payload.commentWork.page === 1) { await seen.started; seen.fail(); throw new Error('Page 1 failed.'); }
    turns.push(turn);
    if (turn) checked = evaluation;
    return pageTwo(payload, turn);
  }).invoke;
  await assert.rejects(prepareComments(review, counting, staged(payload => { reads = 0; return JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [] }); },
    { started: inTime(checking.promise, 'page 2 to check its comments'), fail: failed.resolve }), { parallel: 2 }), /Page 1 failed/);
  assert.equal(reads, 8, 'The batch that was under way, of twenty-one values.');
  // The quote was not found, because the file that holds it was not read. That says nothing of the comment, and
  // the model is asked for no correction of a plan that is given up: the page had its one turn.
  assert.deepEqual([turns, checked], [[0], undefined]);
  // The same for an answer that cannot be read at all: it is taken as its last turn would take it, and nothing
  // is asked of the model again.
  const again = await setup(t, findings);
  const entered = deferred(), broke = deferred();
  turns.length = 0;
  let taken;
  const invoke = staged(async () => { entered.resolve(); await inTime(broke.promise, 'page 1 to fail'); await new Promise(resolve => setImmediate(resolve)); return 'This is no JSON.'; },
    { started: inTime(entered.promise, 'page 2 to start'), fail: broke.resolve });
  await assert.rejects(prepareComments(again.review, again.store, async (payload, handler) => {
    const page = await invoke(payload, handler);
    if (payload.commentWork.page === 2) taken = page;
    return page;
  }, { parallel: 2 }), /Page 1 failed/);
  assert.deepEqual([turns, taken.comments, taken.skipped.map(item => item.findingId)], [[0], [], ['F-5']]);
  // While no page has failed, such an answer is asked to be corrected as ever.
  const alone = await setup(t, [finding('F-1')]);
  turns.length = 0;
  const plan = await prepareComments(alone.review, alone.store, stages(async (payload, turn) => { turns.push(turn); return turn ? JSON.stringify({ status: 'READY', comments: [comment('F-1')], skipped: [] }) : 'This is no JSON.'; }).invoke);
  assert.deepEqual([turns, plan.comments.length], [[0, 1], 1]);
});

test('a comment stands in its own finding\'s file, and a page\'s plan is the same whichever fetch finishes first', async t => {
  // Page 1 (F-1 to F-4, in A) quotes a line of B for F-1; page 2 (F-5, in B) quotes a line of its own file. F-5 has
  // a severity of its own, so no two places could share a comment and no file is read before the pages: the
  // fetches below are the pages' own.
  const findings = [...Array.from({ length: PLANNING_FINDINGS_PER_PAGE }, (_, i) => ({ ...finding(`F-${i + 1}`), location: 'head:/src/A.java:2' })),
    { ...finding('F-5', 'medium'), location: 'head:/src/B.java:2' }];
  const sources = { '/src/A.java': 'a0\nonly in A\n', '/src/B.java': 'b0\nonly in B\n' };
  const answer = payload => JSON.stringify(payload.commentWork.page === 1
    ? { status: 'READY', comments: [{ ...comment('F-1'), path: '/src/B.java', startLine: 2, endLine: 2, anchor: 'only in B' }],
      skipped: ['F-2', 'F-3', 'F-4'].map(findingId => ({ findingId, cause: 'too-long', reason: 'Too long to state faithfully.' })) }
    : { status: 'READY', comments: [{ ...comment('F-5'), path: '/src/B.java', startLine: 2, endLine: 2, anchor: 'only in B' }], skipped: [] });
  const plans = [];
  for (const parallel of [1, 2]) {
    const { review, store } = await setup(t, findings);
    review.snapshot.files = ['/src/A.java', '/src/B.java'];
    // No read of a review session is on record here: what counts as observed is what the runtime fetches for a page.
    review.toolText = [];
    // Two lanes: A is still being fetched while page 2 checks its answer, and
    // page 1 checks its answer only after page 2, which fetched B, finished.
    const aFetched = deferred(), secondDone = deferred();
    const fetchSource = async path => { if (parallel === 2 && path === '/src/A.java') await inTime(aFetched.promise, 'page 2 to release the read of A'); return sources[path]; };
    const { invoke } = stages(async payload => {
      if (parallel === 2 && payload.commentWork.page === 1) await inTime(secondDone.promise, 'page 2 to finish before page 1 answers');
      if (parallel === 2 && payload.commentWork.page === 2) setTimeout(aFetched.resolve, 20);
      return answer(payload);
    });
    plans.push(await prepareComments(review, store, async (payload, handler) => {
      const page = await invoke(payload, handler);
      if (payload.commentWork.page === 2) secondDone.resolve();
      return page;
    }, { fetchSource, parallel }));
  }
  assert.deepEqual(plans[1], plans[0]);
  // F-1's comment quotes another file, an excerpt of another place; F-5's stands. A finding needs an anchor in
  // text the runtime read, and page 1 has not read B, which is said first.
  assert.deepEqual(plans[0].comments.map(c => [c.findingId, c.path, c.startLine]), [['F-5', '/src/B.java', 2]]);
  assert.match(plans[0].skipped.find(s => s.findingId === 'F-1').reason, /anchor text was not found in the HEAD source/);
});

/** Publication attempts as the store keeps them per PR; `fail` makes every write throw. */
function memoryAttempts() {
  const entries = {};
  return { entries, fail: false, get: marker => entries[marker],
    async set(marker, entry) { if (this.fail) throw new Error('disk full'); entries[marker] = entry; },
    async remove(markers) { if (this.fail) throw new Error('disk full'); for (const marker of markers) delete entries[marker]; } };
}
function publisher(azure, attempts = memoryAttempts()) {
  const api = createAzureClient({ organization: 'org', pat: FAKE_PAT, queue: createToolQueue({ concurrency: 2, timeoutMs: 1000 }), fetch: azure.fetch, retryDelayMs: 1 });
  return { api, attempts, run: { id: 'run1', active: true, controller: new AbortController() } };
}
// Publication reads a review's saved plan, its snapshot and its ledger, and its findings only for the order of the
// summary index's rows, which it takes as the summary was rendered. The tests below post the plan of a review of this
// pipeline; one of them posts it with the disclosure line an earlier version wrote (`attribution`) as well.
async function plannedReview(t, azure, { attribution = ATTRIBUTION, id = 'abcdef12' } = {}) {
  const ctx = await setup(t, [finding('F-1'), finding('F-2')], azure);
  Object.assign(ctx.review, { attribution, id });
  const { invoke } = stages(async payload => JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [] }));
  ctx.review.plan = await prepareComments(ctx.review, ctx.store, invoke);
  return ctx;
}
// The order in which a publication of such a plan creates its threads, whose comments follow the summary index's
// rows: the comments in reverse, then the summary.
const createdOrder = plan => [...[...plan.comments].reverse(), plan.summary];

test('publication posts exact saved text, reads every marker back, and is idempotent on re-run', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  let persisted = 0;
  const first = await publishPlan({ run, review, azure: api, attempts, persist: async () => { persisted++; } });
  assert.equal(first.status, 'POSTED');
  assert.equal(azure.state.threads.length, 3);
  assert.deepEqual(azure.state.threads.map(thread => thread.comments[0].content), createdOrder(review.plan).map(item => item.content));
  // What is on the PR carries the disclosure of the review: under each comment, and at the top of the summary.
  const contents = azure.state.threads.map(thread => thread.comments[0].content), summary = contents.at(-1), inline = contents.slice(0, -1);
  assert.ok(summary.startsWith(`🤖 ${ATTRIBUTION}\n\n## PR Review Summary\n\nhigh: 2 · medium: 0 · low: 0\n\n`), summary);
  assert.deepEqual(inline, ['F-2', 'F-1'].map(id => `🔴 high: ${id} loses state\n\n---\n${ATTRIBUTION}\n\n${review.plan.comments.find(c => c.findingId === id).marker}`));
  assert.ok([...review.publication.values()].every(entry => entry.state === 'VERIFIED' && entry.threadId));
  assert.ok(persisted >= 3);
  const writes = () => azure.callsTo('createThread').length;
  const before = writes();
  const second = await publishPlan({ run, review, azure: api, attempts });
  assert.equal(second.status, 'POSTED');
  assert.equal(writes(), before, 'Existing markers are skipped, not posted again.');
  assert.ok([...review.publication.values()].every(entry => entry.state === 'ALREADY_PRESENT'));
});

test('a review finds the comments an earlier version posted for a review of 0.4.x on the same lines, and posts none of them again', async t => {
  const azure = fakeAzure();
  // AZPR 0.6.1 posted the comments of a verified review of 0.4.x of this commit, with the line it wrote for such a
  // review and in the order of a publication: the comments in reverse, then the summary.
  const earlier = (await plannedReview(t, azure, { attribution: EARLIER_ATTRIBUTIONS.verified })).review;
  const { api, run, attempts } = publisher(azure);
  for (const item of createdOrder(earlier.plan)) await api.createThread(run, earlier.snapshot, item);
  const writes = azure.callsTo('createThread').length;
  // The same commit reviewed again by this version: the same findings, quoted on the same lines.
  const later = (await plannedReview(t, azure, { id: 'fedcba98' })).review;
  const markers = review => publicationItems(review.plan).map(item => item.marker), texts = review => publicationItems(review.plan).map(item => item.content);
  assert.deepEqual(markers(later), markers(earlier), 'A marker holds nothing of the review that made the comment.');
  assert.ok(texts(later).every((text, index) => text !== texts(earlier)[index]), 'The texts differ: each says how its review was made.');
  const again = await publishPlan({ run, review: later, azure: api, attempts, compare: true });
  assert.deepEqual([again.status, again.counts, again.otherComments, azure.callsTo('createThread').length], ['POSTED', { ALREADY_PRESENT: 3 }, 0, writes]);
  // The PR keeps what it has, as for any item found there: nothing posted is changed, and the record says so.
  assert.ok([...later.publication.values()].every(entry => entry.earlierText === true));
  // Each item is recorded with the thread the earlier version created for it.
  for (const [index, item] of createdOrder(earlier.plan).entries()) assert.equal(later.publication.get(item.marker).threadId, azure.state.threads[index].id);
  assert.deepEqual(azure.state.threads.map(thread => thread.comments[0].content), createdOrder(earlier.plan).map(item => item.content));
});

/**
 * A saved plan whose summary index lists its findings in an order that is neither theirs nor the plan's: levels
 * mixed, one level a person changed (F-1 medium -> high), two findings reported on the same lines, which have a
 * comment and a row each (F-2 and F-8), one defect at two places whose comment stands at the later one
 * (F-7, also at F-4), and a low finding without a comment (F-3). Each comment's text begins with its finding's ID.
 */
async function orderedReview(t) {
  const azure = fakeAzure();
  const at = (id, severity, line) => ({ ...finding(id, severity), location: `head:/src/Main.java:${line}` });
  const { review } = await setup(t, [at('F-1', 'medium', 1), at('F-2', 'high', 2), at('F-3', 'low', 3), at('F-4', 'high', 4), at('F-5', 'medium', 5),
    at('F-6', 'high', 6), at('F-7', 'high', 7), at('F-8', 'high', 2)], azure);
  review.adjustments = { excluded: [], severity: { 'F-1': 'high' } };
  const own = (id, line, severity = 'high') => ({ findingId: id, severity, path: '/src/Main.java', startLine: line, endLine: line, anchor: codeFor(id), body: `${id} at line ${line}` });
  review.plan = assemblePlan(review, [{ summary: 'Note.', skipped: [{ findingId: 'F-3', cause: 'low-severity', reason: 'Low.' }], comments: [own('F-5', 5, 'medium'),
    own('F-8', 2), own('F-2', 2), own('F-6', 6), own('F-1', 1),
    { ...own('F-7', 7), findingIds: ['F-7', 'F-4'], mergeReason: 'One defect.', otherPlaces: [{ findingId: 'F-4', place: '/src/Main.java:4' }] }] }]);
  return { review, azure };
}
const sentIds = azure => azure.callsTo('createThread').map(call => call.body.threadContext ? /^(F-\d+) at line /.exec(call.body.comments[0].content)[1] : 'summary');
const receiptRows = (review, result) => renderPublication(review, result).split('\n').filter(line => line.startsWith('- ')).map(line => /^- (PR summary|F-\d+)/.exec(line)[1]);

test('a publication sends its comments in the reverse of the summary index\'s order and the summary last; its receipt keeps the plan\'s order', async t => {
  const { review: planned, azure } = await orderedReview(t);
  // The summary's own index, top to bottom: the adjusted level, a row each for the two findings on line 2, F-4's row of its own.
  const rows = [...planned.plan.summary.content.matchAll(/^\| \S+ (?:high|medium|low) \| (F-\d+)/gm)].map(match => match[1]);
  assert.deepEqual(rows, ['F-1', 'F-2', 'F-4', 'F-6', 'F-7', 'F-8', 'F-5', 'F-3']);
  for (const id of ['F-2', 'F-8']) assert.match(planned.plan.summary.content, new RegExp(`^\\| 🔴 high \\| ${id} — Defect ${id} \\| `, 'm'), 'Findings on the same lines keep a row each, with their own text.');
  assert.deepEqual(publicationItems(planned.plan).map(item => item.findingId ?? 'summary'), ['summary', 'F-5', 'F-8', 'F-2', 'F-6', 'F-1', 'F-7'], 'The plan keeps its order.');
  // The preview as a later process reads it from disk, with two rows an earlier plan left (its publication failed before
  // a person adjusted the review and it was planned again).
  const review = deserializeReview(JSON.parse(JSON.stringify(serializeReview(planned))));
  for (const [marker, id] of [['earlier-b', 'F-10'], ['earlier-a', 'F-9']]) review.publication.set(marker, { kind: 'inline', findingId: id, path: '/src/Old.java', startLine: 9, state: 'FAILED', error: 'HTTP 503', at: '2026-12-05T00:00:00.000Z' });
  // One create at a time: each is answered before the next is sent.
  let open = 0, most = 0;
  azure.state.fail.createThread = async () => { most = Math.max(most, ++open); await sleep(2); open--; };
  const { api, run, attempts } = publisher(azure);
  const result = await publishPlan({ run, review, azure: api, attempts });
  assert.deepEqual([result.status, result.counts, most], ['POSTED', { VERIFIED: 7 }, 1]);
  // Newer threads are listed first: read from the newest, the summary and then the comments in the index's order.
  assert.deepEqual(sentIds(azure), ['F-5', 'F-8', 'F-7', 'F-6', 'F-2', 'F-1', 'summary']);
  assert.deepEqual(sentIds(azure).slice(0, -1), rows.filter(id => review.plan.comments.some(c => c.findingId === id)).reverse());
  // Each request is the one its item always made, and every marker went once.
  const byMarker = new Map(azure.callsTo('createThread').map(call => [/<!-- azpr-comment:[a-f0-9]{32} -->$/.exec(call.body.comments[0].content)[0], call.body]));
  assert.equal(byMarker.size, 7);
  for (const item of publicationItems(review.plan)) {
    assert.deepEqual(byMarker.get(item.marker), { comments: [{ parentCommentId: 0, content: item.content, commentType: 1 }], status: 1,
      ...(item.kind === 'summary' ? {} : { threadContext: { filePath: item.path, rightFileStart: { line: item.startLine, offset: item.startOffset }, rightFileEnd: { line: item.endLine, offset: item.endOffset } } }) });
  }
  // The receipt lists the items in the plan's order, whatever order they were sent and recorded in; the rows of no item
  // of the plan follow, in the order they were recorded.
  assert.deepEqual(receiptRows(review, result), ['PR summary', 'F-5', 'F-8', 'F-2', 'F-6', 'F-1', 'F-7', 'F-10', 'F-9']);
  // The same markers with other text: the PR keeps its earlier text, and the note that says so lists them in the plan's
  // order too, also where the review's records of them are in the order they were sent.
  const changed = { ...review, publication: new Map(review.publication), plan: { ...review.plan, summary: { ...review.plan.summary, content: `${review.plan.summary.content}.` },
    comments: review.plan.comments.map(item => ({ ...item, content: `${item.content}.` })) } };
  assert.deepEqual((await publishPlan({ run, review: changed, azure: api, attempts, compare: true })).counts, { ALREADY_PRESENT: 7 });
  const kept = /this preview is not what the PR shows there: (.*)\. Edit them/.exec(describeEarlierText(changed))[1].split('; ').map(row => /^(the PR summary|F-\d+)/.exec(row)[1]);
  assert.deepEqual(kept, ['the PR summary', 'F-5', 'F-8', 'F-2', 'F-6', 'F-1', 'F-7']);
});

test('a publication of some items sends them in that order too, the summary last among them; a later one sends the rest the same way', async t => {
  // Automatic publication held F-6 for a person, then the person posts what is left.
  const held = await orderedReview(t);
  const first = publisher(held.azure), heldMarker = held.review.plan.comments.find(c => c.findingId === 'F-6').marker;
  const only = new Set(publicationItems(held.review.plan).map(item => item.marker).filter(marker => marker !== heldMarker));
  const some = await publishPlan({ run: first.run, review: held.review, azure: first.api, attempts: first.attempts, only });
  assert.equal(some.status, 'POSTED');
  assert.deepEqual(sentIds(held.azure), ['F-5', 'F-8', 'F-7', 'F-2', 'F-1', 'summary']);
  assert.deepEqual(receiptRows(held.review, some), ['PR summary', 'F-5', 'F-8', 'F-2', 'F-1', 'F-7'], 'The held item has no row.');
  const rest = await publishPlan({ run: first.run, review: held.review, azure: first.api, attempts: first.attempts });
  assert.equal(rest.status, 'POSTED');
  assert.deepEqual(sentIds(held.azure), ['F-5', 'F-8', 'F-7', 'F-2', 'F-1', 'summary', 'F-6'], 'What a later publication sends stands above the summary.');
  assert.deepEqual(receiptRows(held.review, rest), ['PR summary', 'F-5', 'F-8', 'F-2', 'F-6', 'F-1', 'F-7']);
  // A held summary goes when a person posts it: last, so it stands above every comment.
  const summaryHeld = await orderedReview(t);
  const second = publisher(summaryHeld.azure);
  const comments = new Set(summaryHeld.review.plan.comments.map(item => item.marker));
  await publishPlan({ run: second.run, review: summaryHeld.review, azure: second.api, attempts: second.attempts, only: comments });
  assert.deepEqual(sentIds(summaryHeld.azure), ['F-5', 'F-8', 'F-7', 'F-6', 'F-2', 'F-1'], 'The held summary is not sent.');
  assert.equal(markersInThreads(summaryHeld.azure.state.threads).has(summaryHeld.review.plan.summary.marker), false);
  await publishPlan({ run: second.run, review: summaryHeld.review, azure: second.api, attempts: second.attempts });
  assert.deepEqual(sentIds(summaryHeld.azure), ['F-5', 'F-8', 'F-7', 'F-6', 'F-2', 'F-1', 'summary'], 'The person\'s publication sends the summary alone.');
});

test('what became of each comment is saved before anything is done for the next one', async t => {
  const { review, azure } = await orderedReview(t);
  const { api, run, attempts } = publisher(azure);
  // The ledger as the last save kept it: a process that ends now has no more than this.
  let saved = new Map();
  const persist = async () => { saved = new Map([...review.publication].map(([marker, entry]) => [marker, { ...entry }])); };
  // What became of each create, noted as it is answered, and every later step that began before it was saved.
  const became = new Map(), unsaved = [];
  const step = what => {
    for (const [marker, [id, ...expected]] of became) {
      const entry = saved.get(marker), kept = [entry?.state, entry?.threadId];
      if (JSON.stringify(kept) !== JSON.stringify(expected)) unsaved.push(`${what}: ${id} is saved as ${kept[0]}, and is ${expected[0]}`);
    }
  };
  // Created, refused, and created or not (the answer names no thread), in turn.
  azure.state.fail.createThread = call => {
    const item = publicationItems(review.plan).find(entry => entry.content === call.body.comments[0].content), id = item.findingId ?? 'summary';
    step(`the create of ${id}`);
    const turn = became.size % 3;
    became.set(item.marker, [id, ...(turn === 0 ? ['POSTED', azure.state.nextThread] : [turn === 1 ? 'FAILED' : 'UNCERTAIN', undefined])]);
    return turn === 0 ? undefined : turn === 1 ? azureError(400, 'InvalidArgumentValueException', 'No.') : { status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: '{}' };
  };
  azure.state.fail.threads = () => { step('a thread list'); };
  const set = attempts.set.bind(attempts);
  attempts.set = async (marker, entry) => { if (entry.state === 'SENDING') step('the attempt of the next item'); return set(marker, entry); };
  const result = await publishPlan({ run, review, azure: api, attempts, persist });
  assert.deepEqual([result.status, result.counts], ['PARTIALLY_POSTED', { VERIFIED: 3, FAILED: 2, UNCERTAIN: 2 }]);
  assert.deepEqual(unsaved, [], 'Each result is saved right after its create, before the next item or the read-back.');
});

test('every save of a publication writes the bytes an ordinary save of the same state writes, whatever became of the comments', async t => {
  const roots = await Promise.all([1, 2].map(() => mkdtemp(join(tmpdir(), 'azpr-saves-'))));
  t.after(() => Promise.all(roots.map(directory => rm(directory, { recursive: true, force: true }))));
  const [ordinary, store] = await Promise.all(roots.map(directory => createReviewStore({ root: directory })));
  const states = new Set();
  let saves = 0;
  // One publication, as a comment command runs it; each of its saves is compared.
  const publish = ({ review, api, run, attempts }, options = {}) => withTexts(texts => publishPlan({ run, review, azure: api, attempts, ...options, persist: async () => {
    await ordinary.save(review);
    await store.save(review, texts);
    const [expected, written] = await Promise.all(roots.map(directory => readFile(join(directory, 'reviews', `${review.id}.json`))));
    assert.ok(expected.equals(written), `Save ${++saves}`);
    for (const entry of review.publication.values()) states.add(entry.state);
  } }));
  const settled = async (...args) => (await publish(...args)).counts;

  // Items a person decides about are held back first and posted by a later publication; then the comments are adjusted
  // rows, a comment for two findings and one the summary alone names, and every kind of answer.
  const ordered = await orderedReview(t), mixed = { ...ordered, ...publisher(ordered.azure) };
  const markers = publicationItems(ordered.review.plan).map(item => item.marker);
  assert.deepEqual(await settled(mixed, { only: new Set(markers.slice(-1)) }), { VERIFIED: 1 });
  let turn = 0;
  ordered.azure.state.fail.createThread = () => [undefined, azureError(400, 'InvalidArgumentValueException', 'No.'),
    { status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: '{}' }][turn++ % 3];
  assert.deepEqual(await settled(mixed, { compare: true }), { ALREADY_PRESENT: 1, VERIFIED: 2, FAILED: 2, UNCERTAIN: 2 });
  // Published again: what is there, what is not known, and what failed and is sent now.
  delete ordered.azure.state.fail.createThread;
  assert.deepEqual(await settled(mixed, { compare: true }), { ALREADY_PRESENT: 3, VERIFIED: 2, UNCERTAIN: 2 });

  // Stopped during a create, and resumed by a later process from what the last save left.
  const stopped = await orderedReview(t), first = { ...stopped, ...publisher(stopped.azure) };
  Object.assign(stopped.review, { id: 'abcdef13', origin: 'ses_a', completedAt: '2026-01-01T00:00:00Z' });
  let creates = 0;
  stopped.azure.state.fail.createThread = () => { if (++creates === 3) { first.run.active = false; return azureError(503, 'ServiceUnavailableException', 'Busy.'); } };
  await assert.rejects(publish(first));
  delete stopped.azure.state.fail.createThread;
  const resumed = { ...publisher(stopped.azure, first.attempts), review: await store.saved('abcdef13') };
  assert.deepEqual(await settled(resumed, { now: () => Date.now() + 60 * 60 * 1000 }), { VERIFIED: 5, ALREADY_PRESENT: 2 });

  // Placed on other lines, and not placed at all.
  await settled(await movedReview(t, 'added\n' + reviewedText));
  assert.deepEqual(await settled(await movedReview(t, 'code for F-1\nnew\n')), { VERIFIED: 2, CHANGED: 1 });
  // Halted by an attempt that cannot be recorded.
  const halted = await plannedReview(t, fakeAzure()), refused = { ...halted, ...publisher(fakeAzure()) };
  refused.attempts.fail = true;
  assert.deepEqual(await settled(refused), { FAILED: 3 });
  assert.deepEqual([...states].sort(), ['ALREADY_PRESENT', 'CHANGED', 'FAILED', 'POSTED', 'SENDING', 'UNCERTAIN', 'VERIFIED']);
  assert.ok(saves > 30, `${saves} saves`);
});

test('a publication halted after a create sends no summary, and the next one sends what is left, the summary last', async t => {
  const { review, azure } = await orderedReview(t);
  const { api, run, attempts } = publisher(azure);
  // Azure DevOps created F-5's thread, and the record of it could not be written: nothing more is sent.
  const set = attempts.set.bind(attempts);
  attempts.set = async (marker, entry) => { if (entry.state === 'CREATED') throw new Error('disk full'); return set(marker, entry); };
  const halted = await publishPlan({ run, review, azure: api, attempts });
  assert.deepEqual([halted.status, halted.counts, sentIds(azure)], ['PARTIALLY_POSTED', { FAILED: 6, VERIFIED: 1 }, ['F-5']]);
  assert.match(halted.reason, /^The created thread could not be recorded/);
  attempts.set = set;
  const next = await publishPlan({ run, review, azure: api, attempts });
  assert.deepEqual([next.status, sentIds(azure)], ['POSTED', ['F-5', 'F-8', 'F-7', 'F-6', 'F-2', 'F-1', 'summary']]);
  assert.equal(next.counts.ALREADY_PRESENT, 1);
});

test('what needs no request is recorded before anything is sent, so a halt or a stop among the requests changes none of it', async t => {
  // The summary's earlier create has an outcome still unknown, and no attempt can be saved now: the summary stays
  // UNCERTAIN, so the review counts as posted (it may still land), and nothing is sent.
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  await attempts.set(review.plan.summary.marker, { state: 'SENDING', at: new Date().toISOString(), review: review.id });
  attempts.fail = true;
  const halted = await publishPlan({ run, review, azure: api, attempts });
  assert.deepEqual([halted.status, halted.counts, azure.callsTo('createThread').length], ['FAILED', { UNCERTAIN: 1, FAILED: 2 }, 0]);
  assert.match(halted.reason, /^The publication attempt could not be saved \(disk full\); nothing was sent\.$/);
  assert.equal(publicationStarted(review), true);
  // A summary an earlier publication created and someone deleted on the PR since stays DELETED, whatever becomes of
  // the comments sent before it.
  const other = fakeAzure();
  const { review: deleted } = await plannedReview(t, other);
  const p = publisher(other);
  await publishPlan({ run: p.run, review: deleted, azure: p.api, attempts: p.attempts, only: new Set([deleted.plan.summary.marker]) });
  deleteOnPr(other.state.threads[0]);
  p.attempts.fail = true;
  const after = await publishPlan({ run: p.run, review: deleted, azure: p.api, attempts: p.attempts });
  assert.deepEqual([after.counts, other.callsTo('createThread').length], [{ DELETED: 1, FAILED: 2 }, 1]);
  // A stop while a comment is placed on a moved PR: the summary found there is in the ledger of the preview that found
  // it, so that preview counts as posted.
  const f = await movedReview(t, reviewedText);
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts, only: new Set([f.review.plan.summary.marker]) });
  const second = { ...f.review, publication: new Map() }, saved = [];
  let savedBeforeRead;
  f.azure.state.fail.items = () => {
    savedBeforeRead ??= saved.some(states => states.includes('ALREADY_PRESENT'));
    f.run.active = false;
    return azureError(503, 'ServiceUnavailableException', 'Busy.');
  };
  const persist = async () => { saved.push([...second.publication.values()].map(entry => entry.state)); };
  await assert.rejects(publishPlan({ run: f.run, review: second, azure: f.api, attempts: f.attempts, persist }));
  assert.deepEqual([...second.publication.values()].map(entry => [entry.kind, entry.state]), [['summary', 'ALREADY_PRESENT']]);
  assert.equal(publicationStarted(second), true);
  assert.equal(savedBeforeRead, true, 'What needs no request is saved before the first file is read, so a process that ends there keeps it.');
});

test('a progress notice counts the items a publication posted, not those it found on the PR or failed to create', async t => {
  const ids = Array.from({ length: 12 }, (_, index) => `F-${index + 1}`);
  const twelve = async azure => {
    const { review } = await setup(t, ids.map((id, index) => ({ ...finding(id), location: `head:/src/Main.java:${index + 1}` })), azure);
    review.plan = assemblePlan(review, [{ summary: 'Note.', skipped: [], comments: ids.map((id, index) => ({ findingId: id, severity: 'high', path: '/src/Main.java', startLine: index + 1, endLine: index + 1, anchor: codeFor(id), body: `${id} at line ${index + 1}` })) }]);
    return review;
  };
  const azure = fakeAzure(), review = await twelve(azure);
  const { api, run, attempts } = publisher(azure);
  // The two comments sent first are on the PR already.
  const first = sendingOrder(review, publicationItems(review.plan)).slice(0, 2);
  await publishPlan({ run, review, azure: api, attempts, only: new Set(first.map(item => item.marker)) });
  const notices = [];
  const result = await publishPlan({ run, review, azure: api, attempts, progress: message => notices.push(message) });
  assert.deepEqual([result.counts, azure.callsTo('createThread').length], [{ ALREADY_PRESENT: 2, VERIFIED: 11 }, 13]);
  assert.deepEqual(notices, ['Posted 10/13 comment item(s)']);
  // Creates that Azure DevOps refuses were sent, not posted.
  const refusing = fakeAzure(), refused = await twelve(refusing), p = publisher(refusing), seen = [];
  refusing.state.fail.createThread = () => azureError(400, 'InvalidArgumentValueException', 'No.');
  const failed = await publishPlan({ run: p.run, review: refused, azure: p.api, attempts: p.attempts, progress: message => seen.push(message) });
  assert.deepEqual([failed.counts, refusing.callsTo('createThread').length, seen], [{ FAILED: 13 }, 13, ['Posted 0/13 comment item(s)']]);
});

test('the sending order puts a comment whose finding has no row of the index first, and keeps the reverse of the plan among such comments', async t => {
  const { review } = await setup(t, [finding('F-1', 'medium'), finding('F-2', 'high')], fakeAzure());
  const item = (findingId, kind = 'inline') => ({ kind, findingId, marker: `m-${findingId}` });
  // Q-1 and Q-2 name no finding of the review: none is expected, and they are listed last.
  const items = [item(undefined, 'summary'), item('Q-1'), item('F-1'), item('Q-2'), item('F-2')];
  review.plan = { summary: items[0], comments: items.slice(1), skipped: [] };
  assert.deepEqual(sendingOrder(review, items).map(entry => entry.findingId ?? 'summary'), ['Q-2', 'Q-1', 'F-1', 'F-2', 'summary']);
  assert.deepEqual(items.map(entry => entry.findingId ?? 'summary'), ['summary', 'Q-1', 'F-1', 'Q-2', 'F-2'], 'The items given are not reordered.');
  // A plan without a summary has no index: its comments go in the reverse of its order.
  review.plan = { summary: null, comments: items.slice(1), skipped: [] };
  assert.deepEqual(sendingOrder(review, items.slice(1)).map(entry => entry.findingId), ['F-2', 'Q-2', 'F-1', 'Q-1']);
});

test('on a moved PR the comments that are not posted are listed in the plan\'s order, whatever order they were sent in', async t => {
  const f = await movedReview(t, 'code for F-1, changed\ncode for F-2, changed\n');
  const result = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.deepEqual([result.status, result.counts, sentIds(f.azure)], ['POSTED', { VERIFIED: 1, CHANGED: 2 }, ['summary']]);
  assert.deepEqual(result.moved.changed.map(entry => entry.findingIds), [['F-1'], ['F-2']]);
  assert.match(movedPublication(result.moved), /: F-1 at `\/src\/Main\.java:1` \([^)]*\); F-2 at `\/src\/Main\.java:2` \(/);
});

test('an uncertain write that did land is confirmed by read-back', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  azure.state.fail.createThread = call => {
    azure.state.threads.push({ id: 77, comments: [{ content: call.body.comments[0].content }] });
    return { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ comments: [] }) };
  };
  const result = await publishPlan({ run, review, azure: api, attempts });
  assert.equal(result.status, 'POSTED');
  assert.ok([...review.publication.values()].every(entry => entry.state === 'VERIFIED' && entry.threadId === 77));
});

test('an uncertain write is never repeated until its marker appears or the settle time passes', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const now = () => clock;
  const late = [];
  // The create's outcome is unknown and it lands only later (a delayed server commit).
  azure.state.fail.createThread = call => {
    late.push(call.body.comments[0].content);
    return { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ comments: [] }) };
  };
  const first = await publishPlan({ run, review, azure: api, attempts, now });
  assert.equal(first.status, 'FAILED');
  assert.match(first.reason, /not posted again until their marker appears or 15 minutes/);
  assert.ok([...review.publication.values()].every(entry => entry.state === 'UNCERTAIN'), 'No read-back marker does not prove the write failed.');
  const writes = () => azure.callsTo('createThread').length;
  const sent = writes();
  clock += 5 * 60 * 1000;
  assert.equal((await publishPlan({ run, review, azure: api, attempts, now })).status, 'FAILED');
  assert.equal(writes(), sent, 'A retry within the settle time sends nothing.');
  azure.state.threads.push({ id: 90, comments: [{ content: late[0] }] });
  const landed = await publishPlan({ run, review, azure: api, attempts, now });
  assert.equal(landed.counts.ALREADY_PRESENT, 1, 'The delayed create is found by its marker.');
  assert.equal(writes(), sent);
  delete azure.state.fail.createThread;
  clock += 15 * 60 * 1000;
  assert.equal((await publishPlan({ run, review, azure: api, attempts, now })).status, 'POSTED');
  assert.equal(azure.state.threads.length, 3, 'After the settle time the missing items are written once.');
  review.publication.get(publicationItems(review.plan)[0].marker).state = 'SENDING';
  assert.equal((await publishPlan({ run, review, azure: api, attempts, now })).status, 'POSTED', 'Existing markers win over a leftover SENDING record.');
});

test('a create whose successful answer breaks off keeps its attempt on record: it is not sent again while the thread list lags', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  // Azure DevOps creates each thread and lists it only later; the connection ends inside its answer.
  const landed = [];
  azure.state.fail.createThread = call => {
    landed.push({ id: 100 + landed.length, comments: [{ id: 1, content: call.body.comments[0].content }] });
    return { status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: '{"id": 10' };
  };
  const items = publicationItems(review.plan);
  const first = await publishPlan({ run, review, azure: api, attempts });
  assert.deepEqual(first.counts, { UNCERTAIN: items.length });
  assert.ok(items.every(item => attempts.get(item.marker)?.state === 'SENDING'));
  delete azure.state.fail.createThread;
  const again = await publishPlan({ run, review, azure: api, attempts });
  assert.deepEqual([again.counts, azure.callsTo('createThread').length, azure.state.threads.length], [{ UNCERTAIN: items.length }, items.length, 0]);
  azure.state.threads.push(...landed);
  const listed = await publishPlan({ run, review, azure: api, attempts });
  assert.deepEqual([listed.status, listed.counts, azure.callsTo('createThread').length], ['POSTED', { ALREADY_PRESENT: items.length }, items.length]);
});

test('another review of the same PR does not resend an unresolved create', async t => {
  const azure = fakeAzure();
  const first = (await plannedReview(t, azure)).review, second = (await plannedReview(t, azure, { id: 'fedcba98' })).review;
  assert.deepEqual(publicationItems(second.plan).map(item => item.marker), publicationItems(first.plan).map(item => item.marker));
  const { api, run, attempts } = publisher(azure);
  azure.state.fail.createThread = () => ({ status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ comments: [] }) });
  await publishPlan({ run, review: first, azure: api, attempts });
  const sent = azure.callsTo('createThread').length;
  const other = await publishPlan({ run, review: second, azure: api, attempts });
  assert.equal(azure.callsTo('createThread').length, sent, 'The second review sends nothing while the first one\'s creates are unresolved.');
  assert.ok([...second.publication.values()].every(entry => entry.state === 'UNCERTAIN'));
  assert.match(other.reason, /earlier attempt whose outcome is unknown/);
});

test('a create that returned a thread is not sent again while the thread list lags', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  let id = 50;
  azure.state.fail.createThread = () => ({ status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: ++id, comments: [] }) });
  const first = await publishPlan({ run, review, azure: api, attempts });
  assert.ok([...review.publication.values()].every(entry => entry.state === 'UNVERIFIED'));
  assert.equal(first.status, 'FAILED');
  const sent = azure.callsTo('createThread').length;
  await publishPlan({ run, review, azure: api, attempts });
  assert.equal(azure.callsTo('createThread').length, sent, 'Returned threads are not sent again.');
  assert.ok([...review.publication.values()].every(entry => entry.state === 'UNVERIFIED' && entry.threadId > 50 && entry.earlierAttempt), 'Still reported as not read back.');
});

// As in Azure DevOps: the thread stays listed, flagged deleted, and the deleted comment has no content.
const deleteOnPr = thread => Object.assign(thread, { isDeleted: true, comments: [{ id: 1, isDeleted: true, commentType: 'text' }] });

test('a comment deleted on the PR is DELETED, settled and never posted again, also for another review', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  assert.equal((await publishPlan({ run, review, azure: api, attempts })).status, 'POSTED');
  assert.deepEqual((await publishPlan({ run, review, azure: api, attempts })).counts, { ALREADY_PRESENT: 3 }, 'A re-run while the comments are visible keeps their record.');
  const [, ...inline] = azure.state.threads;
  inline.forEach(deleteOnPr);
  const writes = azure.callsTo('createThread').length;
  const again = await publishPlan({ run, review, azure: api, attempts });
  assert.equal(again.status, 'POSTED', 'A deleted comment is not a failure to retry.');
  assert.deepEqual(again.counts, { ALREADY_PRESENT: 1, DELETED: 2 });
  assert.deepEqual([...review.publication.values()].filter(entry => entry.state === 'DELETED').map(entry => entry.threadId), inline.map(thread => thread.id));
  const other = (await plannedReview(t, azure, { id: 'fedcba98' })).review;
  assert.deepEqual((await publishPlan({ run, review: other, azure: api, attempts })).counts, { ALREADY_PRESENT: 1, DELETED: 2 });
  assert.equal(azure.callsTo('createThread').length, writes, 'Neither review posts the deleted comments again.');
});

test('a comment found on the PR without a record of its own is remembered, so its deletion is recognized', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  await publishPlan({ run, review, azure: api, attempts });
  // Posted before this record existed, or by another installation.
  for (const marker of Object.keys(attempts.entries)) delete attempts.entries[marker];
  assert.deepEqual((await publishPlan({ run, review, azure: api, attempts })).counts, { ALREADY_PRESENT: 3 });
  // Each marker is recorded with the thread whose comment carries it.
  assert.equal(Object.keys(attempts.entries).length, 3);
  for (const item of publicationItems(review.plan)) {
    const thread = azure.state.threads.find(each => each.comments[0].content === item.content);
    assert.deepEqual([attempts.entries[item.marker].state, attempts.entries[item.marker].threadId], ['CREATED', thread.id], item.findingId ?? 'summary');
  }
  // One deleted comment is that comment's row.
  const [one] = azure.state.threads, oneId = one.id;
  const oneMarker = publicationItems(review.plan).find(item => item.content === one.comments[0].content).marker;
  deleteOnPr(one);
  assert.deepEqual((await publishPlan({ run, review, azure: api, attempts })).counts, { ALREADY_PRESENT: 2, DELETED: 1 });
  assert.deepEqual([review.publication.get(oneMarker).state, review.publication.get(oneMarker).threadId], ['DELETED', oneId]);
  azure.state.threads.forEach(deleteOnPr);
  const writes = azure.callsTo('createThread').length;
  assert.deepEqual((await publishPlan({ run, review, azure: api, attempts })).counts, { DELETED: 3 });
  assert.equal(azure.callsTo('createThread').length, writes);
});

test('a comment that only the list read back shows is remembered at once, so its deletion before the next publication is recognized', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const now = () => clock;
  // Every item is on the PR once its create was answered, and no create returns a thread. The first is refused
  // while the same comment arrives from elsewhere; the answers to the others break off after Azure DevOps created
  // their threads.
  let id = 70;
  azure.state.fail.createThread = call => {
    azure.state.threads.push({ id: ++id, comments: [{ id: 1, content: call.body.comments[0].content }] });
    return id === 71 ? azureError(400, 'InvalidArgumentValueException', 'No.') : { status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: '{"id": 7' };
  };
  const first = await publishPlan({ run, review, azure: api, attempts, now });
  assert.deepEqual([first.status, first.counts], ['POSTED', { VERIFIED: 3 }]);
  // Each marker is recorded with the thread that was read back, whatever its create answered.
  for (const item of publicationItems(review.plan)) {
    const thread = azure.state.threads.find(each => each.comments[0].content === item.content);
    assert.deepEqual([attempts.entries[item.marker]?.state, attempts.entries[item.marker]?.threadId], ['CREATED', thread.id], item.findingId ?? 'summary');
  }
  // Someone deletes all three before another publication has listed them.
  delete azure.state.fail.createThread;
  azure.state.threads.forEach(deleteOnPr);
  const writes = azure.callsTo('createThread').length;
  // One minute later, and once the time in which an unknown outcome is not sent again has passed.
  for (const minutes of [1, 15]) {
    clock += minutes * 60 * 1000;
    assert.deepEqual((await publishPlan({ run, review, azure: api, attempts, now })).counts, { DELETED: 3 }, `${minutes} more minute(s)`);
  }
  assert.equal(azure.callsTo('createThread').length, writes, 'No deleted comment is posted again.');
});

test('a reply that quotes the summary, marker and all, changes neither the summary\'s thread nor its text in the records', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  await publishPlan({ run, review, azure: api, attempts });
  const own = azure.state.threads.find(thread => thread.comments[0].content === review.plan.summary.content);
  // Someone replies under the first comment the publication created, which is listed before the summary's thread.
  const [first] = azure.state.threads;
  assert.notEqual(first.id, own.id);
  first.comments.push({ id: 2, parentCommentId: 1, content: `> ${review.plan.summary.content}\n\nAgreed.`, commentType: 'text' });
  const copy = { ...review, publication: new Map() };
  const again = await publishPlan({ run, review: copy, azure: api, attempts, compare: true });
  assert.deepEqual([again.counts, again.otherComments], [{ ALREADY_PRESENT: 3 }, 0]);
  const summary = copy.publication.get(review.plan.summary.marker);
  assert.deepEqual([summary.state, summary.threadId, summary.earlierText], ['ALREADY_PRESENT', own.id, undefined], 'The summary is unchanged on the PR.');
  assert.equal(attempts.entries[review.plan.summary.marker].threadId, own.id);
});

test('a thread that is already deleted when it is read back is DELETED, not UNVERIFIED', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  azure.state.fail.createThread = () => {
    const thread = deleteOnPr({ id: azure.state.nextThread++ });
    azure.state.threads.push(thread);
    return { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: thread.id, comments: [] }) };
  };
  const result = await publishPlan({ run, review, azure: api, attempts });
  assert.equal(result.status, 'POSTED');
  assert.ok([...review.publication.values()].every(entry => entry.state === 'DELETED' && entry.threadId >= 1000));
});

test('the PR\'s status stops nothing and is named', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  // A PR completed before its review was commented on (merged too early, say) takes the comments like an active one.
  azure.state.status = 'completed';
  const posted = await publishPlan({ run, review, azure: api, attempts });
  assert.equal(posted.status, 'POSTED');
  assert.equal(posted.prStatus, 'completed');
  assert.equal(azure.state.threads.length, 3);
  assert.match(renderPublication(review, posted), /^Publication \(VERIFIED=3\); the PR is completed:\n/);
  // So does an abandoned one, and a second run still posts nothing twice.
  azure.state.status = 'abandoned';
  const again = await publishPlan({ run, review, azure: api, attempts });
  assert.deepEqual([again.status, again.prStatus, again.counts], ['POSTED', 'abandoned', { ALREADY_PRESENT: 3 }]);
  assert.equal(azure.state.threads.length, 3);
  // An active PR is not mentioned: the receipt of the usual case stays as it was.
  azure.state.status = 'active';
  const active = await publishPlan({ run, review, azure: api, attempts });
  assert.equal(Object.hasOwn(active, 'prStatus'), false);
  assert.match(renderPublication(review, active), /^Publication \(ALREADY_PRESENT=3\):\n/);
});

const H2 = 'c'.repeat(40);
const reviewedText = 'code for F-1\ncode for F-2\n';
/** A planned review of this pipeline whose comments quote line 1 (F-1) and line 2 (F-2) of /src/Main.java at the reviewed head; the PR then moves to H2 with `after` as that file's text. */
async function movedReview(t, after) {
  const azure = fakeAzure();
  azure.state.sources[`${head}:/src/Main.java`] = reviewedText;
  const ctx = await plannedReview(t, azure);
  assert.deepEqual(ctx.review.plan.comments.map(c => [c.findingId, c.startLine, c.endLine]), [['F-1', 1, 1], ['F-2', 2, 2]]);
  azure.state.head = H2;
  if (after !== undefined) azure.state.sources[`${H2}:/src/Main.java`] = after;
  return { ...ctx, ...publisher(azure) };
}
const created = azure => azure.callsTo('createThread').map(call => [call.body.threadContext?.rightFileStart.line ?? null, call.body.threadContext?.rightFileEnd.line ?? null,
  call.body.threadContext ? /high: (F-\d+) loses/.exec(call.body.comments[0].content)[1] : 'summary']);
const row = (review, id) => [...review.publication.values()].find(entry => entry.findingId === id);

test('a publication to a PR whose source moved posts each inline comment where the lines it quotes are now, and only there', async t => {
  // A push to another file: the comments stand on the same lines of the commit the publication read.
  const same = await movedReview(t, reviewedText);
  const first = await publishPlan({ run: same.run, review: same.review, azure: same.api, attempts: same.attempts });
  assert.equal(first.status, 'POSTED');
  assert.deepEqual(created(same.azure), [[2, 2, 'F-2'], [1, 1, 'F-1'], [null, null, 'summary']]);
  assert.deepEqual(first.moved, { reviewed: head, current: H2, shifted: 0, changed: [] });
  assert.deepEqual(row(same.review, 'F-1').sentAt, { head: H2, startLine: 1, endLine: 1 });
  // Lines added above: each comment is sent on the lines its quoted code moved to, with its saved offsets, and the
  // receipt shows both places.
  const shifted = await movedReview(t, 'added\nadded too\n' + reviewedText);
  const result = await publishPlan({ run: shifted.run, review: shifted.review, azure: shifted.api, attempts: shifted.attempts });
  assert.equal(result.status, 'POSTED');
  assert.deepEqual(created(shifted.azure), [[4, 4, 'F-2'], [3, 3, 'F-1'], [null, null, 'summary']]);
  const sentF1 = shifted.azure.callsTo('createThread')[1].body.threadContext;
  assert.deepEqual([sentF1.rightFileStart.offset, sentF1.rightFileEnd.offset], [1, 'code for F-1'.length]);
  assert.deepEqual(result.moved, { reviewed: head, current: H2, shifted: 2, changed: [] });
  // What the document opens with says what was read, not when the source moved.
  assert.equal(movedPublication(result.moved), 'The PR\'s source is not the reviewed commit: the review describes bbbbbbbbbbbb, and this publication read cccccccccccc. An inline comment was sent only where the lines it quotes are unchanged there, on the lines they are on now (2 on other lines than the preview shows).');
  const receipt = renderPublication(shifted.review, result);
  assert.match(receipt, /^Publication \(VERIFIED=3\):\n/);
  assert.match(receipt, /- F-1 \(`\/src\/Main\.java:1` → 3 at cccccccccccc\): VERIFIED; thread=/);
  // Only what was sent and is on the PR counts as placed on other lines: a send that was refused does not.
  const refused = await movedReview(t, 'added\nadded too\n' + reviewedText);
  refused.azure.state.fail.createThread = call => /F-1 loses/.test(call.body.comments[0].content) ? azureError(400, 'InvalidArgumentValueException', 'No.') : undefined;
  const partly = await publishPlan({ run: refused.run, review: refused.review, azure: refused.api, attempts: refused.attempts });
  assert.deepEqual([partly.status, row(refused.review, 'F-1').state, partly.moved.shifted], ['PARTIALLY_POSTED', 'FAILED', 1]);
  assert.match(movedPublication(partly.moved), /\(1 on other lines than the preview shows\)\.$/);
  // Nor does a send whose outcome is unknown (it timed out): it may still land, and its row says so.
  const unknown = await movedReview(t, 'added\nadded too\n' + reviewedText);
  unknown.azure.state.fail.createThread = call => /F-1 loses/.test(call.body.comments[0].content) ? new Promise(() => {}) : undefined;
  const pending = await publishPlan({ run: unknown.run, review: unknown.review, azure: unknown.api, attempts: unknown.attempts });
  assert.deepEqual([row(unknown.review, 'F-1').state, row(unknown.review, 'F-1').sentAt?.startLine, pending.moved.shifted], ['UNCERTAIN', 3, 1]);
  // A publication counts only what it sent itself: a later one that finds an earlier creation (the thread list lags)
  // sends nothing, and counts nothing, though the row keeps that creation's place.
  const lagging = await movedReview(t, 'added\n' + reviewedText);
  const once = await publishPlan({ run: lagging.run, review: lagging.review, azure: lagging.api, attempts: lagging.attempts });
  assert.equal(once.moved.shifted, 2);
  lagging.azure.state.fail.threads = () => ({ status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'x-tfs-processid': 'fixture' }, body: JSON.stringify({ value: [], count: 0 }) });
  const twice = await publishPlan({ run: lagging.run, review: lagging.review, azure: lagging.api, attempts: lagging.attempts });
  assert.deepEqual([twice.moved.shifted, row(lagging.review, 'F-1').state, row(lagging.review, 'F-1').sentAt?.startLine, lagging.azure.callsTo('createThread').length], [0, 'UNVERIFIED', 2, 3]);
  // The markers are the plan's: nothing of the place goes into them, so a later run finds the comment.
  assert.deepEqual(markersInThreads(shifted.azure.state.threads).size, 3);
  const again = await publishPlan({ run: shifted.run, review: shifted.review, azure: shifted.api, attempts: shifted.attempts });
  assert.deepEqual([again.status, again.counts, shifted.azure.callsTo('createThread').length], ['POSTED', { ALREADY_PRESENT: 3 }, 3]);
});

test('an inline comment whose quoted lines changed, moved apart or cannot be told from a copy is not posted, and the receipt says which and why', async t => {
  const outcome = async (after, mutate) => {
    const f = await movedReview(t, after);
    mutate?.(f.review.plan, f.azure);
    const result = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
    return { ...f, result, rows: ['F-1', 'F-2'].map(id => [id, row(f.review, id).state, row(f.review, id).reason ?? '']) };
  };
  // F-1's line changed; F-2's did not.
  const changed = await outcome('code for F-1, changed\ncode for F-2\n');
  assert.deepEqual(changed.rows, [['F-1', 'CHANGED', 'the lines it quotes changed since the reviewed commit'], ['F-2', 'VERIFIED', '']]);
  assert.deepEqual(created(changed.azure), [[2, 2, 'F-2'], [null, null, 'summary']]);
  assert.deepEqual(changed.result.counts, { VERIFIED: 2, CHANGED: 1 });
  assert.equal(changed.result.status, 'POSTED');
  assert.deepEqual(changed.result.moved.changed, [{ findingIds: ['F-1'], path: '/src/Main.java', startLine: 1, endLine: 1, why: 'the lines it quotes changed since the reviewed commit' }]);
  assert.equal(Object.hasOwn(changed.attempts.entries, changed.review.plan.comments[0].marker), false, 'No attempt is recorded for what is not sent.');
  // Each place left out as literal text, so that `__init__` in a path stays what it is.
  assert.match(movedPublication(changed.result.moved), / 1 comment\(s\) were not posted because the lines they quote changed or could not be placed: F-1 at `\/src\/Main\.java:1` \(the lines it quotes changed since the reviewed commit\)\.$/);
  assert.match(movedPublication({ ...changed.result.moved, changed: [{ findingIds: ['F-7'], path: '/pkg/__init__.py', startLine: 3, endLine: 4, why: 'x' }] }), /F-7 at `\/pkg\/__init__\.py:3-4` \(x\)/);
  const text = renderPublication(changed.review, changed.result);
  assert.match(text, /^Publication \(VERIFIED=2, CHANGED=1\):\n/);
  assert.match(text, /- F-1 \(`\/src\/Main\.java:1`\): CHANGED; the lines it quotes changed since the reviewed commit\n/);
  assert.match(text, /CHANGED entries were not posted: /);
  // A line came in between the lines of a range: it is no longer the quoted text.
  const inside = await outcome('code for F-1\ninserted\ncode for F-2\n', plan => { plan.comments[0].endLine = 2; });
  assert.deepEqual(inside.rows[0], ['F-1', 'CHANGED', 'the lines it quotes changed since the reviewed commit']);
  // The quoted text became repeated: which copy is the quoted one cannot be told, so it is not posted.
  const copied = await outcome('code for F-2\ncode for F-1\ncode for F-2\n');
  assert.deepEqual(copied.rows, [['F-1', 'VERIFIED', ''], ['F-2', 'CHANGED', 'the text it quotes is repeated in its file and its occurrences changed since the reviewed commit']]);
  assert.deepEqual(created(copied.azure).slice(0, -1), [[2, 2, 'F-1']]);
  // A file that changed beyond the diff's limit: lines in its middle cannot be mapped.
  const many = Array.from({ length: 3000 }, (_, index) => `line ${index}`);
  const limit = await outcome(many.map((line, index) => index % 2 ? `${line} changed` : line).join('\n') + '\n', (plan, azure) => {
    azure.state.sources[`${head}:/src/Main.java`] = many.join('\n') + '\n';
    Object.assign(plan.comments[0], { startLine: 1000, endLine: 1000 });
    Object.assign(plan.comments[1], { startLine: 1, endLine: 1 });
  });
  assert.deepEqual(limit.rows, [['F-1', 'CHANGED', 'its file changed too much since the reviewed commit to map the lines it quotes'], ['F-2', 'VERIFIED', '']]);
  // The file is not at that path at the commit the publication read.
  const gone = await outcome(undefined, (plan, azure) => { azure.state.missing.add(`${H2}:/src/Main.java`); });
  assert.deepEqual(gone.rows, [['F-1', 'CHANGED', 'its file is not at this path at the commit the publication read'], ['F-2', 'CHANGED', 'its file is not at this path at the commit the publication read']]);
  // Only the summary was posted; that is what the status says, and the summary closes the adjustments as before.
  assert.equal(gone.result.status, 'POSTED');
  assert.deepEqual(gone.result.counts, { VERIFIED: 1, CHANGED: 2 });
  assert.equal(publicationStarted(gone.review), true);
});

test('a comment for several places is posted on a moved PR only where every place it lists is unchanged on the same lines', async t => {
  const listing = plan => { plan.comments[0].otherPlaces = [{ findingId: 'F-2', place: '/src/Main.java:2' }]; };
  // The places it lists are where its text says: it is posted.
  const kept = await movedReview(t, reviewedText + 'added below\n');
  listing(kept.review.plan);
  assert.equal((await publishPlan({ run: kept.run, review: kept.review, azure: kept.api, attempts: kept.attempts })).status, 'POSTED');
  assert.equal(row(kept.review, 'F-1').state, 'VERIFIED');
  // A line above the listed place moves it: the list would name the wrong line, so the comment is not posted, while
  // its own quoted line did not move.
  const moved = await movedReview(t, 'code for F-1\nadded\ncode for F-2\n');
  listing(moved.review.plan);
  const result = await publishPlan({ run: moved.run, review: moved.review, azure: moved.api, attempts: moved.attempts });
  assert.deepEqual([row(moved.review, 'F-1').state, row(moved.review, 'F-1').reason], ['CHANGED', 'a place it lists (`/src/Main.java:2`) changed or moved since the reviewed commit']);
  assert.deepEqual(created(moved.azure).map(([, , id]) => id), ['F-2', 'summary']);
  assert.match(movedPublication(result.moved), /F-1 at `\/src\/Main\.java:1` \(a place it lists \(`\/src\/Main\.java:2`\)/);
});

test('on a moved PR a read that fails for another reason fails its item and sends nothing for it; the next publication tries again', async t => {
  const f = await movedReview(t, reviewedText);
  let refusing = true;
  f.azure.state.fail.items = call => refusing && call.query['versionDescriptor.version'] === H2 ? azureError(503, 'ServiceUnavailableException', 'Busy.') : undefined;
  const failed = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.deepEqual(['F-1', 'F-2'].map(id => row(f.review, id).state), ['FAILED', 'FAILED']);
  assert.match(row(f.review, 'F-1').error, /^Its file could not be read to place it on cccccccccccc \(.*HTTP 503.*\); nothing was sent\.$/);
  assert.deepEqual(created(f.azure), [[null, null, 'summary']]);
  assert.equal(failed.status, 'PARTIALLY_POSTED');
  assert.equal(publicationStarted(f.review), true, 'The summary is on the PR.');
  refusing = false;
  const retried = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.deepEqual([retried.status, retried.counts], ['POSTED', { ALREADY_PRESENT: 1, VERIFIED: 2 }]);
  // A summary that fails while every inline comment was not placed is a publication that failed.
  const none = await movedReview(t, 'all\nnew\n');
  none.azure.state.fail.createThread = () => azureError(400, 'InvalidArgumentValueException', 'No.');
  const nothing = await publishPlan({ run: none.run, review: none.review, azure: none.api, attempts: none.attempts });
  assert.deepEqual([nothing.status, nothing.counts], ['FAILED', { FAILED: 1, CHANGED: 2 }]);
  assert.equal(publicationStarted(none.review), false, 'Nothing was sent: the review can still be adjusted.');
});

test('on a moved PR an item already there is found without reading a file, and a comment whose lines came back is posted by a later publication', async t => {
  const f = await movedReview(t, 'code for F-1, changed\ncode for F-2\n');
  const first = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.deepEqual(first.counts, { VERIFIED: 2, CHANGED: 1 });
  // Another push puts F-1's line back: the next publication places it; what is on the PR is found by its marker.
  f.azure.state.head = 'e'.repeat(40);
  f.azure.state.sources[`${'e'.repeat(40)}:/src/Main.java`] = 'top\n' + reviewedText;
  const reads = () => f.azure.callsTo('items').length;
  const before = reads();
  const second = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.deepEqual([second.status, second.counts], ['POSTED', { ALREADY_PRESENT: 2, VERIFIED: 1 }]);
  assert.deepEqual(created(f.azure).at(-1), [2, 2, 'F-1']);
  assert.equal(reads() - before, 2, 'Only the file of the comment that was still to be sent is read: at the reviewed commit and at the new head (placement keeps no bytes between publications).');
  // A publication of a moved PR where every item is on the PR already reads no file at all.
  const fresh = publisher(f.azure, f.attempts);
  f.azure.state.head = 'f'.repeat(40);
  const before2 = reads();
  const all = await publishPlan({ run: fresh.run, review: f.review, azure: fresh.api, attempts: f.attempts });
  assert.deepEqual([all.status, all.counts, reads() - before2], ['POSTED', { ALREADY_PRESENT: 3 }, 0]);
});

test('where a comment goes is in its attempt record when it is sent, whatever becomes of the review\'s save, and a later publication\'s row of that thread keeps it', async t => {
  const f = await movedReview(t, 'added\n' + reviewedText);
  const [markerF1, markerF2] = f.review.plan.comments.map(c => c.marker);
  let atPost;
  f.azure.state.fail.createThread = call => { if (/F-1 loses/.test(call.body.comments[0].content) && !atPost) atPost = structuredClone(f.attempts.entries); return undefined; };
  // The review's record cannot be saved: the attempt record is what is on disk.
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts, persist: async () => false });
  assert.deepEqual([atPost[markerF1].state, atPost[markerF1].sentAt], ['SENDING', { head: H2, startLine: 2, endLine: 2 }]);
  assert.deepEqual(f.attempts.entries[markerF2].sentAt, { head: H2, startLine: 3, endLine: 3 });
  assert.equal(f.attempts.entries[markerF2].state, 'CREATED');
  // The next publication finds the comments by their markers and still says where they went.
  const again = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.deepEqual(['F-1', 'F-2'].map(id => [row(f.review, id).state, row(f.review, id).sentAt?.startLine]), [['ALREADY_PRESENT', 2], ['ALREADY_PRESENT', 3]]);
  assert.match(renderPublication(f.review, again), /- F-1 \(`\/src\/Main\.java:1` → 2 at cccccccccccc\): ALREADY_PRESENT; thread=/);
  // A thread on the PR that the attempt record does not name is not given its place, also where the record could not
  // be brought up to date with the thread found (its write fails, and nothing is to be sent).
  f.attempts.entries[markerF1] = { ...f.attempts.entries[markerF1], threadId: 999999 };
  f.attempts.fail = true;
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.equal(f.attempts.entries[markerF1].threadId, 999999);
  assert.equal(Object.hasOwn(row(f.review, 'F-1'), 'sentAt'), false);
  assert.equal(row(f.review, 'F-2').sentAt?.startLine, 3, 'The thread its record names keeps its place.');
});

test('a file that is no UTF-8 is compared by its bytes: a changed letter is a changed line, an unchanged file places its comments', async t => {
  const latin1 = text => Buffer.from(text, 'latin1');
  // é and è at the reviewed commit and after it: as UTF-8 both read as one replacement character.
  const changed = await movedReview(t, latin1('code for F-1 caf\u00e8\ncode for F-2\n'));
  changed.azure.state.sources[`${head}:/src/Main.java`] = latin1('code for F-1 caf\u00e9\ncode for F-2\n');
  await publishPlan({ run: changed.run, review: changed.review, azure: changed.api, attempts: changed.attempts });
  assert.deepEqual(['F-1', 'F-2'].map(id => row(changed.review, id).state), ['CHANGED', 'VERIFIED']);
  // The same bytes at both commits, moved by a line above: placed, as any unchanged file.
  const same = await movedReview(t, latin1('added\ncode for F-1 caf\u00e9\ncode for F-2\n'));
  same.azure.state.sources[`${head}:/src/Main.java`] = latin1('code for F-1 caf\u00e9\ncode for F-2\n');
  await publishPlan({ run: same.run, review: same.review, azure: same.api, attempts: same.attempts });
  assert.deepEqual(['F-1', 'F-2'].map(id => [row(same.review, id).state, row(same.review, id).sentAt?.startLine]), [['VERIFIED', 2], ['VERIFIED', 3]]);
  // A byte order mark is part of the first line's bytes: the same mark at both commits is no change, also where a
  // later line is no UTF-8 at one of them, and a mark added after the review is one.
  const bom = text => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'latin1')]);
  const kept = await movedReview(t, bom('code for F-1\ncode for F-2\nafter \u00e9\n'));
  kept.azure.state.sources[`${head}:/src/Main.java`] = bom('code for F-1\ncode for F-2\n');
  await publishPlan({ run: kept.run, review: kept.review, azure: kept.api, attempts: kept.attempts });
  assert.deepEqual(['F-1', 'F-2'].map(id => row(kept.review, id).state), ['VERIFIED', 'VERIFIED']);
  const added = await movedReview(t, bom('code for F-1\ncode for F-2\n'));
  await publishPlan({ run: added.run, review: added.review, azure: added.api, attempts: added.attempts });
  assert.deepEqual(['F-1', 'F-2'].map(id => row(added.review, id).state), ['CHANGED', 'VERIFIED']);
});

test('on a moved PR a binary or oversized file holds no placeable lines: its comments are CHANGED, with no attempt and no create', async t => {
  const binary = await movedReview(t, reviewedText);
  binary.azure.state.binary.add('/src/Main.java');
  await publishPlan({ run: binary.run, review: binary.review, azure: binary.api, attempts: binary.attempts });
  assert.deepEqual(['F-1', 'F-2'].map(id => [row(binary.review, id).state, row(binary.review, id).reason]),
    [['CHANGED', 'its file is binary at one of the two commits'], ['CHANGED', 'its file is binary at one of the two commits']]);
  assert.deepEqual([created(binary.azure).map(([, , id]) => id), Object.keys(binary.attempts.entries).length], [['summary'], 1]);
  // Over the size a file is read at, at the commit the publication read.
  const large = await movedReview(t, reviewedText + 'x'.repeat(10 * 1024 * 1024));
  await publishPlan({ run: large.run, review: large.review, azure: large.api, attempts: large.attempts });
  assert.deepEqual(['F-1', 'F-2'].map(id => [row(large.review, id).state, row(large.review, id).reason]),
    [['CHANGED', 'its file is too large to read at one of the two commits'], ['CHANGED', 'its file is too large to read at one of the two commits']]);
  assert.deepEqual([created(large.azure).map(([, , id]) => id), Object.keys(large.attempts.entries).length], [['summary'], 1]);
});

test('a placement is never given to another thread: the read-back that finds a comment on a thread its record does not name drops it', async t => {
  const f = await movedReview(t, reviewedText);
  const [markerF1] = f.review.plan.comments.map(c => c.marker);
  // An earlier attempt recorded a thread that is not on the PR; the comment is on another thread, which the first list
  // of this publication misses and the read-back finds.
  f.attempts.entries[markerF1] = { state: 'CREATED', threadId: 1000, at: new Date().toISOString(), review: 'earlier', sentAt: { head: H2, startLine: 1, endLine: 1 } };
  f.azure.state.threads.push({ id: 1001, status: 'active', isDeleted: false, comments: [{ id: 1, parentCommentId: 0, content: `elsewhere\n\n${markerF1}`, commentType: 'text' }], threadContext: { filePath: '/src/Main.java', rightFileStart: { line: 1, offset: 1 }, rightFileEnd: { line: 1, offset: 5 } } });
  f.azure.state.nextThread = 2000;
  let lists = 0;
  f.azure.state.fail.threads = () => (lists++ === 0 ? { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'x-tfs-processid': 'fixture' }, body: JSON.stringify({ value: [], count: 0 }) } : undefined);
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.deepEqual([row(f.review, 'F-1').state, row(f.review, 'F-1').threadId, Object.hasOwn(row(f.review, 'F-1'), 'sentAt')], ['VERIFIED', 1001, false]);
  // The record of the earlier creation is not the read-back's to change. Once the other thread is gone and thread
  // 1000 is listed again, the row of that thread still says where the comment was sent.
  const sentAt = { head: H2, startLine: 1, endLine: 1 };
  assert.deepEqual([f.attempts.entries[markerF1].state, f.attempts.entries[markerF1].threadId, f.attempts.entries[markerF1].sentAt], ['CREATED', 1000, sentAt]);
  const other = f.azure.state.threads.find(thread => thread.id === 1001);
  f.azure.state.threads.splice(f.azure.state.threads.indexOf(other), 1, { ...other, id: 1000 });
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.deepEqual([row(f.review, 'F-1').state, row(f.review, 'F-1').threadId, row(f.review, 'F-1').sentAt], ['ALREADY_PRESENT', 1000, sentAt]);
});

test('the place of a comment is on record before it is sent, and a publication of an unmoved PR reads no file and sends what it always sent', async t => {
  const f = await movedReview(t, 'added\n' + reviewedText);
  const seen = [];
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts, persist: async () => { for (const entry of f.review.publication.values()) if (entry.state === 'SENDING') seen.push(JSON.stringify(entry.sentAt ?? null)); } });
  assert.ok(seen.includes(JSON.stringify({ head: H2, startLine: 2, endLine: 2 })), seen.join(' '));
  // The usual case: the head is the reviewed one, and nothing but the PR, its iterations and threads is read.
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  const plain = await publishPlan({ run, review, azure: api, attempts });
  assert.equal(plain.status, 'POSTED');
  assert.equal(Object.hasOwn(plain, 'moved'), false);
  assert.deepEqual(azure.state.calls.map(call => call.route), ['pr', 'iterations', 'threads', 'createThread', 'createThread', 'createThread', 'threads']);
  assert.ok([...review.publication.values()].every(entry => !Object.hasOwn(entry, 'sentAt')));
});

test('a publication to a moved PR makes its requests in one order: each item is placed right before it is sent, and a file is read once per commit, the reviewed commit first', async t => {
  const requests = azure => azure.state.calls.map(call => call.route === 'items' ? `items ${call.query.path} at ${call.query['versionDescriptor.version'] === head ? 'the reviewed commit' : call.query['versionDescriptor.version'] === H2 ? 'the new head' : call.query['versionDescriptor.version']}`
    : call.route === 'createThread' ? `createThread ${call.body.threadContext ? `${call.body.threadContext.filePath}:${call.body.threadContext.rightFileStart.line}` : 'summary'}` : call.route);
  // A plan as planning assembles it: one comment for two places (F-1 in A.java, which lists F-2's place in B.java,
  // with the marker of such a comment) and a comment of its own for F-3, on another line of A.java.
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), { ...placed('F-3', 'A', 'medium'), location: 'head:/src/A.java:3' }];
  const f = await placedSetup(t, findings);
  const planner = stages(async payload => JSON.stringify({ status: 'READY', skipped: [], comments: [
    ...payload.repeatCandidates.map(ids => ({ findingIds: ids, mergeReason: 'The same unchecked call.', severity: 'high', path: '/src/A.java', startLine: 2, endLine: 2, anchor: 'line two', body: '🔴 high: Unchecked call\n\nBody.' })),
    { ...comment('F-3'), severity: 'medium', path: '/src/A.java', startLine: 3, endLine: 3, anchor: 'line three' }] }));
  f.review.plan = await prepareComments(f.review, f.store, planner.invoke, { fetchSource: sourceOf });
  const [shared, single] = f.review.plan.comments;
  assert.deepEqual([shared.findingIds, shared.otherPlaces, shared.marker === sharedMarker(f.review.target, shared, 0), typeof shared.linesMarker, single.findingId, single.otherPlaces, single.linesMarker],
    [['F-1', 'F-2'], [{ findingId: 'F-2', place: '/src/B.java:2' }], true, 'string', 'F-3', undefined, undefined]);
  // The PR moves: a line above the quoted ones in A.java, a line below the listed place in B.java.
  for (const file of ['A', 'B']) f.azure.state.sources[`${head}:/src/${file}.java`] = PLACED_SOURCE;
  f.azure.state.head = H2;
  f.azure.state.sources[`${H2}:/src/A.java`] = 'added\n' + PLACED_SOURCE;
  f.azure.state.sources[`${H2}:/src/B.java`] = PLACED_SOURCE + 'added below\n';
  const { api, run, attempts } = publisher(f.azure);
  const before = f.azure.state.calls.length;
  const result = await publishPlan({ run, review: f.review, azure: api, attempts });
  assert.deepEqual([result.status, result.counts], ['POSTED', { VERIFIED: 3 }]);
  // The comments go out in the reverse of the summary's rows: F-3's first, whose file is read then; the lines of the
  // comment for two places are in that file, which is not read again, and the place it lists is in another one.
  assert.deepEqual(requests(f.azure).slice(before), [
    'pr', 'iterations', 'threads',
    'items /src/A.java at the reviewed commit', 'items /src/A.java at the new head',
    'createThread /src/A.java:4',
    'items /src/B.java at the reviewed commit', 'items /src/B.java at the new head',
    'createThread /src/A.java:3', 'createThread summary',
    'threads',
  ]);
  // What was sent is the comment as it was planned, the places it lists and both its markers among it.
  assert.deepEqual(f.azure.callsTo('createThread').map(call => call.body.comments[0].content), [single.content, shared.content, f.review.plan.summary.content]);
  // A file that is not at the reviewed commit is not read at the new head, and one that changed there is read once.
  const g = await movedReview(t, 'code for F-1, changed\ncode for F-2\n');
  g.azure.state.missing.add(`${head}:/src/Gone.java`);
  g.review.plan.comments[1].otherPlaces = [{ findingId: 'F-1', place: '/src/Gone.java:1' }];
  const start = g.azure.state.calls.length;
  const partly = await publishPlan({ run: g.run, review: g.review, azure: g.api, attempts: g.attempts });
  assert.deepEqual(partly.counts, { VERIFIED: 1, CHANGED: 2 });
  assert.deepEqual(['F-1', 'F-2'].map(id => row(g.review, id).reason), ['the lines it quotes changed since the reviewed commit', 'a place it lists (`/src/Gone.java:1`) changed or moved since the reviewed commit']);
  assert.deepEqual(requests(g.azure).slice(start), [
    'pr', 'iterations', 'threads',
    'items /src/Main.java at the reviewed commit', 'items /src/Main.java at the new head',
    'items /src/Gone.java at the reviewed commit',
    'createThread summary',
    'threads',
  ]);
});

test('automatic publication sends nothing to a PR whose source moved, the summary included', async t => {
  const f = await movedReview(t, reviewedText);
  const result = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts, automatic: true });
  assert.deepEqual(result, { status: 'MOVED', moved: { reviewed: head, current: H2, shifted: 0, changed: [] } });
  assert.deepEqual([f.azure.callsTo('createThread').length, f.azure.callsTo('threads').length, f.azure.callsTo('items').length], [0, 0, 0]);
  assert.equal(f.review.publication.size, 0);
  // Where the head is the reviewed one, automatic publication posts as before.
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  assert.equal((await publishPlan({ run, review, azure: api, attempts, automatic: true })).status, 'POSTED');
});

// What a publication of this review says and records, without the times.
const outcomeOf = async (azure, api, run, review, entries, options = {}) => {
  const attempts = memoryAttempts();
  Object.assign(attempts.entries, structuredClone(entries));
  const before = azure.state.calls.length, own = { ...review, publication: structuredClone(options.ledger ?? review.publication) };
  const result = await publishPlan({ run, review: own, azure: api, attempts, compare: Boolean(options.compare) });
  const timeless = ({ at, ...entry }) => entry;
  return { said: { result, receipt: renderPublication(own, result), ledger: [...own.publication].map(([marker, entry]) => [marker, timeless(entry)]), attempts: Object.entries(attempts.entries).map(([marker, entry]) => [marker, timeless(entry)]) },
    routes: azure.state.calls.slice(before).map(call => call.route) };
};

test('a repeated publication with nothing to post makes one round trip: the threads are listed once, beside the read of the head', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  await publishPlan({ run, review, azure: api, attempts });
  // The first publication left every item VERIFIED, the second ALREADY_PRESENT; the third is to a PR that moved.
  for (const at of [head, head, H2]) {
    azure.state.head = at;
    const asked = deferred(), before = azure.state.calls.length;
    // The PR is answered only once the threads were asked for.
    azure.state.fail.pr = async () => { await asked.promise; };
    azure.state.fail.threads = () => { asked.resolve(); };
    const result = await within(publishPlan({ run, review, azure: api, attempts }), 10_000);
    assert.deepEqual([result.status, result.counts, result.readBack, result.moved?.current], ['POSTED', { ALREADY_PRESENT: 3 }, 'complete', at === head ? undefined : H2]);
    assert.deepEqual(azure.state.calls.slice(before).map(call => call.route), ['pr', 'iterations', 'threads']);
  }
});

test('a publication whose record does not say that every item is on the PR, and an automatic one, list the threads after the head and read them back', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  let headRead = false;
  azure.state.fail.pr = async () => { headRead = false; await sleep(5); headRead = true; };
  const early = [];
  azure.state.fail.threads = () => { if (!headRead) early.push('threads'); };
  const requests = async options => {
    const before = azure.state.calls.length;
    await publishPlan({ run, review, azure: api, attempts, ...options });
    return azure.state.calls.slice(before).map(call => call.route);
  };
  const [marker] = review.plan.comments.map(item => item.marker), create = 'createThread';
  assert.deepEqual(await requests(), ['pr', 'iterations', 'threads', create, create, create, 'threads'], 'a first publication');
  const verified = structuredClone(review.publication);
  // The comment is on the PR, and this review's record of it says something else, or nothing.
  for (const state of ['POSTED', 'UNVERIFIED', 'UNCERTAIN', 'SENDING', 'FAILED', 'DELETED', 'CHANGED', null]) {
    review.publication = structuredClone(verified);
    if (state) review.publication.get(marker).state = state;
    else review.publication.delete(marker);
    assert.deepEqual(await requests(), ['pr', 'iterations', 'threads', 'threads'], String(state));
  }
  assert.deepEqual(await requests({ automatic: true }), ['pr', 'iterations', 'threads', 'threads'], 'automatic');
  // The comment is not on the PR either: it is sent.
  azure.state.threads = azure.state.threads.filter(thread => !thread.comments[0].content.includes(marker));
  await attempts.remove([marker]);
  review.publication = structuredClone(verified);
  review.publication.get(marker).state = 'FAILED';
  assert.deepEqual(await requests(), ['pr', 'iterations', 'threads', create, 'threads'], 'one item left');
  assert.deepEqual(early, [], 'The threads were asked for before the head was read.');
});

test('a comment that lands on the PR while the read of the head waits is never posted a second time', async t => {
  for (const [name, prepare] of Object.entries({
    'nothing was published before': () => {},
    'an attempt whose outcome is unknown settles during the wait': ({ review, attempts, clock }) => {
      for (const item of publicationItems(review.plan)) attempts.entries[item.marker] = { state: 'SENDING', at: new Date(clock.now - 14.5 * 60_000).toISOString(), review: review.id };
    },
    'the review\'s record says that the comments are on the PR, and they are not': ({ review }) => {
      review.publication = new Map(publicationItems(review.plan).map(item => [item.marker, { kind: item.kind ?? 'inline', state: 'VERIFIED', threadId: 7 }]));
    },
  })) {
    const azure = fakeAzure(), clock = { now: Date.parse('2026-01-01T00:00:00Z') };
    const { review } = await plannedReview(t, azure);
    const { api, run, attempts } = publisher(azure);
    prepare({ review, attempts, clock });
    const items = publicationItems(review.plan);
    azure.state.fail.pr = async () => {
      // Long enough for a list that does not wait for the head to be answered without the comments.
      await sleep(50);
      clock.now += 60_000;
      for (const [index, item] of items.entries()) azure.state.threads.push({ id: 70 + index, status: 'active', isDeleted: false, comments: [{ id: 1, parentCommentId: 0, content: item.content, commentType: 'text' }] });
    };
    const result = await publishPlan({ run, review, azure: api, attempts, now: () => clock.now });
    assert.deepEqual([result.counts, azure.callsTo('createThread').length], [{ ALREADY_PRESENT: 3 }, 0], name);
    assert.deepEqual(items.map(item => azure.state.threads.filter(thread => thread.comments[0].content.includes(item.marker)).length), [1, 1, 1], name);
  }
});

test('a repeated publication says and records what one that lists the threads after the head and again at its end does, whatever became of the comments on the PR', async t => {
  const first = azure => azure.state.threads[0];
  const once = ['pr', 'iterations', 'threads'], again = [...once, 'threads', 'threads'];
  for (const [name, routes, counts, change, compare] of [
    ['nothing changed', once, { ALREADY_PRESENT: 3 }, () => {}],
    ['a thread was closed', once, { ALREADY_PRESENT: 3 }, azure => { first(azure).status = 'closed'; }],
    ['someone replied', once, { ALREADY_PRESENT: 3 }, azure => { first(azure).comments.push({ id: 2, parentCommentId: 1, content: 'Fixed.', commentType: 'text' }); }],
    ['a comment was edited', once, { ALREADY_PRESENT: 3 }, azure => { first(azure).comments[0].content = `Edited. ${first(azure).comments[0].content}`; }, true],
    ['the PR was completed', once, { ALREADY_PRESENT: 3 }, azure => { azure.state.status = 'completed'; }],
    ['a comment was deleted and a reply elsewhere quotes it', once, { ALREADY_PRESENT: 3 }, azure => {
      const { content } = first(azure).comments[0];
      deleteOnPr(first(azure));
      azure.state.threads.push({ id: 5000, status: 'active', isDeleted: false, comments: [{ id: 1, parentCommentId: 0, content: 'See:' }, { id: 2, parentCommentId: 1, content }] });
    }],
    // Here the record is wrong: the list beside the head is dropped.
    ['a comment was deleted', again, { DELETED: 1, ALREADY_PRESENT: 2 }, azure => { deleteOnPr(first(azure)); }],
    ['a thread is no longer listed', again, { UNVERIFIED: 1, ALREADY_PRESENT: 2 }, azure => { azure.state.threads.shift(); }],
  ]) {
    const azure = fakeAzure();
    const { review } = await plannedReview(t, azure);
    const { api, run, attempts } = publisher(azure);
    await publishPlan({ run, review, azure: api, attempts });
    change(azure);
    const writes = azure.callsTo('createThread').length;
    // The same publication without the record of the first one lists the threads twice, in turn.
    const full = await outcomeOf(azure, api, run, review, attempts.entries, { compare, ledger: new Map() });
    const repeated = await outcomeOf(azure, api, run, review, attempts.entries, { compare });
    const sorted = ({ ledger, ...said }) => ({ ...said, ledger: [...ledger].sort(([a], [b]) => (a < b ? -1 : 1)) });
    assert.deepEqual(sorted(repeated.said), sorted(full.said), name);
    assert.deepEqual([full.routes, repeated.routes], [[...once, 'threads'], routes], name);
    assert.deepEqual(repeated.said.result.counts, counts, name);
    assert.equal(repeated.said.ledger.filter(([, entry]) => entry.earlierText).length, compare ? 1 : 0, name);
    assert.equal(azure.callsTo('createThread').length, writes, `${name}: nothing is posted again.`);
  }
});

test('the receipt of a repeated publication names a read-back that failed only where one was needed', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  await publishPlan({ run, review, azure: api, attempts });
  // The lists that fail, by their number in the publication.
  const publishing = async (failing, ledger) => {
    let lists = 0;
    azure.state.fail.threads = () => (failing.includes(++lists) ? azureError(400, 'InvalidArgumentValueException', 'No list.') : undefined);
    return outcomeOf(azure, api, run, review, attempts.entries, { ledger });
  };
  const intact = await publishing([]);
  // A second list would fail; it is not asked for.
  const second = await publishing([2]);
  assert.deepEqual(second, intact);
  // The record says nothing: the threads are listed again at the end, that fails, and the receipt says so. It differs in nothing else.
  const needed = await publishing([2], new Map());
  assert.match(needed.said.receipt, /^Publication \(ALREADY_PRESENT=3\); read-back unavailable: [^\n]*No list\.[^\n]*:\n/);
  assert.equal(needed.said.receipt.replace(/; read-back unavailable: [^\n]*(?=:\n)/, ''), intact.said.receipt);
  // The list beside the head fails: the publication ends with that error, as one whose list after the head fails,
  // and the threads are asked for no second time.
  const before = azure.state.calls.length;
  await assert.rejects(publishing([1]), /No list\./);
  assert.deepEqual(azure.state.calls.slice(before).map(call => call.route).sort(), ['iterations', 'pr', 'threads']);
});

test('the list that a repeated publication reads beside the head stands for the PR only while it is new: more than a second after its answer the threads are listed again and read back', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  await publishPlan({ run, review, azure: api, attempts });
  // The PR is answered `later` milliseconds, by the publication's clock, after the list of the threads was.
  const publishing = async later => {
    const clock = { now: Date.parse('2026-01-01T00:00:00Z') }, asked = deferred(), before = azure.state.calls.length;
    azure.state.fail.threads = () => { asked.resolve(); };
    azure.state.fail.pr = async () => { await asked.promise; await sleep(20); clock.now += later; };
    const result = await within(publishPlan({ run, review, azure: api, attempts, now: () => clock.now }), 10_000);
    azure.state.fail.threads = azure.state.fail.pr = undefined;
    return [result.status, result.counts, result.readBack, azure.state.calls.slice(before).map(call => call.route).filter(route => route === 'threads').length];
  };
  assert.deepEqual(await publishing(1000), ['POSTED', { ALREADY_PRESENT: 3 }, 'complete', 1]);
  assert.deepEqual(await publishing(1001), ['POSTED', { ALREADY_PRESENT: 3 }, 'complete', 3]);
});

test('a repeated publication whose head cannot be read ends with that error and ends the list beside it; one that is stopped while it saves ends stopped', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  await publishPlan({ run, review, azure: api, attempts });
  let listing;
  const unread = { ...api, versions: async () => { throw new Error('No head.'); },
    threads: (_run, _snapshot, signal) => new Promise((_, reject) => { listing = signal; signal.addEventListener('abort', () => reject(signal.reason)); }) };
  await assert.rejects(publishPlan({ run, review, azure: unread, attempts }), /No head\./);
  assert.equal(listing.aborted, true);
  const persist = async () => { run.active = false; run.reason = 'Stopped by the user.'; run.controller.abort(new Error(run.reason)); };
  await assert.rejects(publishPlan({ run, review, azure: api, attempts, persist }), /Stopped by the user\./);
});

test('the discussion digest lists only live threads, compactly', () => {
  const marker = '<!-- azpr-comment:' + 'a'.repeat(32) + ' -->';
  const digest = discussionDigest([
    { id: 1, status: 1, comments: [], threadContext: { filePath: '/a.ts', rightFileStart: { line: 3 } } },
    { id: 2, status: 1, isDeleted: true, comments: [{ content: 'gone' }] },
    { id: 3, status: 2, comments: [{ isDeleted: true, content: 'deleted' }, { content: `Real question about   the guard ${marker}`, author: { displayName: 'Ann' } }], threadContext: { filePath: '/a.ts', rightFileStart: { line: 9 } } },
    { id: 4, status: 1, comments: [{ content: 'x'.repeat(500) }] },
    { id: 5, status: 'active', comments: [{ content: 'Ann voted 10', commentType: 'system' }] },
  ]);
  assert.deepEqual(digest.map(d => d.threadId), [3, 4]);
  assert.deepEqual(digest[0], { threadId: 3, status: 2, path: '/a.ts', line: 9, author: 'Ann', comments: 1, azpr: true, excerpt: 'Real question about the guard' });
  assert.equal(digest[1].excerpt.length, 300);
});

test('a posted comment for several places tells a later plan which other places it covers', () => {
  // As such a comment ends: the marker of its lines, a blank line, its own marker.
  const marker = '<!-- azpr-comment:' + 'b'.repeat(32) + ' -->\n\n<!-- azpr-comment:' + 'd'.repeat(32) + ' -->';
  const places = [{ findingId: 'F-2', place: '/src/b.ts:30-34' }, { findingId: 'F-3', place: '/src/c`d.ts:12' }];
  for (const language of ['en', 'zh-TW', 'zh-CN']) for (const [kind, attribution] of Object.entries({ reviewers: ATTRIBUTION, ...EARLIER_ATTRIBUTIONS })) {
    // The text is what the runtime posts: the planner's body, the list, the attribution and the two markers. A
    // comment of any kind of review says so: this pipeline's, and one that AZPR 0.5.0 to 0.6.1 posted for a verified
    // or a quick review of 0.4.x.
    const content = `🔴 high: Unchecked call\n\n${'Body. '.repeat(80)}\n\n${renderOtherPlaces(places, language)}\n\n---\n${attribution}\n\n${marker}`;
    assert.deepEqual(listedPlaces(content), ['/src/b.ts:30-34', '/src/c`d.ts:12'], `${language} ${kind}`);
    const [entry] = discussionDigest([{ id: 7, status: 1, comments: [{ content }], threadContext: { filePath: '/src/a.ts', rightFileStart: { line: 4 } } }]);
    assert.deepEqual(entry.alsoAt, ['/src/b.ts:30-34', '/src/c`d.ts:12'], 'The list lies beyond the excerpt, so the digest names the places.');
    assert.equal(entry.excerpt.length, 300);
  }
  // So does a comment of a review made with --since, whose line has words of its own in each language, with the
  // models of the reviews it builds on and with or without a comment model.
  for (const language of ['en', 'zh-TW', 'zh-CN']) for (const planner of ['fixture/planner', null]) {
    const attribution = commentAttribution({ stages: [{ model: 'fixture/reviewer' }] }, language, planner, { since: { models: ['fixture/earlier', 'fixture/older#high'] } });
    assert.notEqual(attribution, commentAttribution({ stages: [{ model: 'fixture/reviewer' }] }, language, 'fixture/planner'));
    assert.deepEqual(listedPlaces(`🔴 high: Unchecked call\n\nBody.\n\n${renderOtherPlaces(places, language)}\n\n---\n${attribution}\n\n${marker}`), ['/src/b.ts:30-34', '/src/c`d.ts:12'], `${language} since ${planner}`);
  }
  // Only AZPR's own comment is read this way: the same words from anyone else, or without a file, are just text.
  const list = renderOtherPlaces(places, 'en'), lookalike = `Note\n\n${list}`, tail = `\n\n---\n${ATTRIBUTION}\n\n${marker}`;
  const at = { filePath: '/src/a.ts', rightFileStart: { line: 4 } };
  assert.equal(Object.hasOwn(discussionDigest([{ id: 8, comments: [{ content: lookalike }], threadContext: at }])[0], 'alsoAt'), false);
  assert.equal(Object.hasOwn(discussionDigest([{ id: 9, comments: [{ content: `${lookalike}\n\n${marker}` }] }])[0], 'alsoAt'), false);
  // ... and only where it opened the thread, as AZPR posts it. A reply that quotes such a comment, marker and
  // all, says nothing about the thread it is in, also when it is the first comment left there.
  const posted = `Note\n\n${list}${tail}`;
  const quoting = discussionDigest([{ id: 10, comments: [{ id: 1, parentCommentId: 0, content: 'Is this still right?' }, { id: 2, parentCommentId: 1, content: posted }], threadContext: at }])[0];
  assert.deepEqual([Object.hasOwn(quoting, 'alsoAt'), quoting.azpr], [false, true]);
  const orphan = discussionDigest([{ id: 11, comments: [{ id: 1, parentCommentId: 0, isDeleted: true }, { id: 2, parentCommentId: 1, content: posted }], threadContext: at }])[0];
  assert.equal(Object.hasOwn(orphan, 'alsoAt'), false);
  assert.deepEqual(discussionDigest([{ id: 12, comments: [{ id: 1, parentCommentId: 0, content: posted }, { id: 2, parentCommentId: 1, content: 'Fixed in both.' }], threadContext: at }])[0].alsoAt, ['/src/b.ts:30-34', '/src/c`d.ts:12']);
  // The opener is the comment without a parent, in whatever order the comments come, and what the digest says
  // of the thread is that one comment's: the places are never shown next to the words of a reply.
  const reply = { id: 2, parentCommentId: 1, author: { displayName: 'Ben' }, content: 'Retries are a separate matter.' };
  const opener = { id: 1, parentCommentId: 0, author: { displayName: 'Review bot' }, content: posted };
  for (const comments of [[opener, reply], [reply, opener]]) {
    const [entry] = discussionDigest([{ id: 13, comments, threadContext: at }]);
    assert.deepEqual([entry.alsoAt, entry.author, entry.excerpt.startsWith('Note **📍 Also at** (the same defect'), entry.comments], [['/src/b.ts:30-34', '/src/c`d.ts:12'], 'Review bot', true, 2]);
  }
  // A thread whose opener is gone is described by the first comment that is left, as before.
  const left = discussionDigest([{ id: 14, comments: [{ id: 1, parentCommentId: 0, isDeleted: true }, reply], threadContext: at }])[0];
  assert.deepEqual([left.author, left.excerpt, Object.hasOwn(left, 'alsoAt')], ['Ben', 'Retries are a separate matter.', false]);
  // The opener is comment 1 of its thread, as publication takes it. When it is gone, no later comment stands
  // for it, whatever that one says of its parent (none, or no such field): what it quotes is not this thread's.
  for (const parent of [{ parentCommentId: 0 }, {}]) {
    const quoted = discussionDigest([{ id: 15, comments: [{ id: 1, parentCommentId: 0, isDeleted: true }, { id: 2, ...parent, author: { displayName: 'Ben' }, content: posted }], threadContext: at }])[0];
    assert.deepEqual([Object.hasOwn(quoted, 'alsoAt'), quoted.author, quoted.azpr], [false, 'Ben', true]);
  }
});

test('the list of other places is read back only in the form the runtime writes it', () => {
  // A comment for several places ends with the marker of its lines, a blank line and its own marker.
  const one = '<!-- azpr-comment:' + 'c'.repeat(32) + ' -->', marker = `${one}\n\n<!-- azpr-comment:${'e'.repeat(32)} -->`, tail = `\n\n---\n${ATTRIBUTION}\n\n${marker}`;
  const places = [{ findingId: 'F-2', place: '/src/b.ts:30-34' }, { findingId: 'Q-1003', place: '/src/c.ts:12' }], read = ['/src/b.ts:30-34', '/src/c.ts:12'];
  const list = renderOtherPlaces(places, 'en');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}${tail}`), read);
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n${marker}`), read, 'Without an attribution the markers follow at once.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION}\n\n${one}`), [], 'One marker ends a comment for one place, which has no list.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION}\n\n${one}\n${one}`), [], 'The two markers stand apart.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}${tail}\n\n${one}`), [], 'A third marker is not what the runtime writes.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}${tail}`.replaceAll('\n', '\r\n')), read, 'Line ends as a service may return them.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}${tail}\n\n`), read);
  // Anything else is text: no marker, another heading, the heading inside a line, rows that do not follow it, text after the rows.
  assert.deepEqual(listedPlaces('🔴 high: Title\n\nNo list here.'), []);
  assert.deepEqual(listedPlaces(`Body.\n\n${list}`), [], 'No marker.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION}`), [], 'No marker at the end.');
  assert.deepEqual(listedPlaces(`Body.\n\n**📍 Also at** (…):\n- \`/x.ts:1\` (F-1)${tail}`), [], 'Another heading.');
  assert.deepEqual(listedPlaces(`Body.\n\nSee **📍 Also at** (the same defect; fix these places with it):\n- \`/x.ts:1\` (F-1)${tail}`), [], 'The heading is a line of its own.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list.replace('\n', '\nnot a row\n')}${tail}`), [], 'Rows follow the heading directly.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n- no place here${tail}`), [], 'Every line under the heading is a row.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\nMore of the body.${tail}`), [], 'A list inside someone\'s text is not the runtime\'s.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n${marker}`), [], 'A blank line ends the list.');
  // After the rows comes what the runtime writes and nothing else: the markers, or a rule, the attribution's line and the markers.
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\nThe list above is only an example.\n\n---\n${ATTRIBUTION}\n\n${marker}`), [], 'A paragraph between the list and the attribution.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION}\n\nOne more paragraph.\n\n${marker}`), []);
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n\n${marker}`), [], 'A rule without an attribution.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n${ATTRIBUTION}\n\n${marker}`), [], 'An attribution without its rule.');
  // The attribution is the one line the runtime writes, which ends with its models: a comment that someone continued
  // after it (a heading and a withdrawal, say, with or without a blank line) no longer says what it lists.
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION}\n## Correction\nThe second place is withdrawn.\n\n${marker}`), []);
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION} The second place is withdrawn.\n\n${marker}`), []);
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\nAI review\n\n${marker}`), [], 'Not an attribution of the runtime\'s: no models.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION} No change is needed in \`/src/b.ts:30-34\`\n\n${marker}`), [], 'Text after the models, though it ends with a code span.');
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\nAI review \`fixture/planner\`\n\n${marker}`), [], 'The models follow the word for them.');
  // The whole line is the runtime's wording: other words before the models are someone's sentence, whatever it ends with.
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\nThe places above are withdrawn. Models: \`provider/model\`\n\n${marker}`), []);
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION.replace('Models:', 'The places above are withdrawn. Models:')}\n\n${marker}`), []);
  // ... and the models are model references, as settings take them: a sentence in a code span, a placeholder or an
  // overlong name is none.
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION}, \`the other place was withdrawn\`\n\n${marker}`), []);
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION}, \`YOUR_PROVIDER/YOUR_MODEL\`\n\n${marker}`), []);
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION}, \`provider/${'m'.repeat(510)}\`\n\n${marker}`), []);
  assert.deepEqual(listedPlaces(`Body.\n\n${list}\n\n---\n${ATTRIBUTION}, \`provider/model#high\`\n\n${marker}`), read);
  // A row is a place and a finding's ID, as the runtime writes IDs: a row whose ID someone replaced is no row, and the list no list.
  assert.deepEqual(listedPlaces(`Body.\n\n${list.replace('(F-2)', '(withdrawn)')}${tail}`), []);
  assert.deepEqual(listedPlaces(`Body.\n\n${list.replace('(Q-1003)', '(Q-1003, fixed)')}${tail}`), []);
  // ... and a place is a path with its lines, as a finding's place is written: one row of another form makes the whole list none.
  for (const other of ['not a location', '/src/b.ts', '/src/b.ts:0', '/src/b.ts:3-', 'src/b.ts:3', '/src/b.ts:3-x', '/src/b.ts:12-7', '/src/a.ts:1` or `/src/b.ts:2', '/src/b.ts:3\ttab', '/src/a.ts:4 corrected to /src/b.ts:8', '/:3']) {
    assert.deepEqual(listedPlaces(`Body.\n\n${list.replace('/src/b.ts:30-34', other)}${tail}`), [], other);
  }
  // A row is the row the runtime writes for that place and ID under that heading, to the character: other spacing,
  // other brackets, the other language's brackets or anything after the row are not.
  for (const [from, to] of [['- `/src/b.ts:30-34` (F-2)', '-  `/src/b.ts:30-34` (F-2)'], ['` (F-2)', '`(F-2)'], ['` (F-2)', '` （F-2）'], ['` (F-2)', '`（F-2）'], ['- `/src/b.ts:30-34`', '- `` /src/b.ts:30-34 ``'], ['(F-2)', '(F-2)\t'], ['(F-2)', '(F-2) ']]) {
    assert.deepEqual(listedPlaces(`Body.\n\n${list.replace(from, to)}${tail}`), [], JSON.stringify(to));
  }
  const chinese = renderOtherPlaces(places, 'zh-TW');
  assert.deepEqual(listedPlaces(`Body.\n\n${chinese}${tail}`), read);
  assert.deepEqual(listedPlaces(`Body.\n\n${chinese.replace('（F-2）', ' (F-2)')}${tail}`), [], 'English brackets under the Chinese heading.');
  // What `commentAttribution` writes for a comment, in each language, is such a line.
  const provenance = { stages: [{ model: 'provider/reviewer' }, { model: 'provider/verifier#high' }] };
  const under = (attribution, language) => listedPlaces(`Body.\n\n${renderOtherPlaces(places, language)}\n\n---\n${attribution}\n\n${marker}`);
  for (const language of ['en', 'zh-TW', 'zh-CN']) for (const options of [{}, { coverage: { complete: true } }]) {
    const attribution = commentAttribution(provenance, language, 'provider/planner', options);
    assert.deepEqual(under(attribution, language), read, `${language} ${JSON.stringify(options)}: ${attribution}`);
  }
  // ... and so are the lines AZPR 0.5.0 to 0.6.1 wrote, word for word as they stand on PRs: the comments they posted
  // for a verified and for a quick review of 0.4.x are still read, though nothing writes those lines any more.
  const models = '`provider/reviewer`, `provider/verifier#high`, `provider/planner`';
  for (const [language, verified, quick] of [
    ['en', `AI-generated review; not human review or approval. Models: ${models}`, `AI-generated review; not human review or approval. Review method: quick review, not independently verified. Models: ${models}`],
    ['zh-TW', `AI 審查，非人工審查或核准。模型： ${models}`, `AI 審查，非人工審查或核准。審查方式：快速審查，未經獨立驗證。模型： ${models}`],
    ['zh-CN', `AI 审查，非人工审查或批准。模型： ${models}`, `AI 审查，非人工审查或批准。审查方式：快速审查，未经独立验证。模型： ${models}`],
  ]) {
    assert.deepEqual([under(verified, language), under(quick, language)], [read, read], language);
  }
  // The line under a comment never states coverage: the summary's does, and the summary lists no places.
  const gap = { complete: false, unreviewedFiles: 2, filesComplete: true, reasons: ['shard-failed'] };
  assert.deepEqual(under(commentAttribution(provenance, 'en', 'provider/planner', { coverage: gap }), 'en'), []);
  assert.deepEqual(under(`AI-generated review; not human review or approval. Review method: quick review, not independently verified; coverage incomplete (2 changed file(s) not reviewed). Models: ${models}`, 'en'), []);
  // One kind's words in another kind's line are nobody's line.
  assert.deepEqual(under(`AI-generated review; not human review or approval. Review method: findings checked by a verifier. Models: ${models}`, 'en'), []);
  assert.deepEqual(listedPlaces(null), []);
  // A text that quotes such a list above the runtime's own: the rows are those under the last heading.
  assert.deepEqual(listedPlaces(`Body.\n\n${renderOtherPlaces([{ findingId: 'F-9', place: '/fake.ts:1' }], 'en')}\n\nMore.\n\n${list}${tail}`), read);
  // Whatever a file is called, a place that may be listed reads back as it was written, in each language.
  for (const place of ['/src/a b.ts:3', '/src/a`b``c.ts:3-9', '/src/(F-1) x.ts:7', '/src/名前.ts:1', '/src/a（F-2）.ts:5', '/src/` (F-1)`.ts:2', '/src/&lt;!--.ts:4', '/`.ts:1', '/src/a - `x` (F-3).ts:10-11']) {
    assert.equal(listablePlace(place), true, place);
    for (const language of ['en', 'zh-TW', 'zh-CN']) {
      assert.deepEqual(listedPlaces(`Body.\n\n${renderOtherPlaces([{ findingId: 'F-2', place }, { findingId: 'F-3', place: '/z.ts:1' }], language)}${tail}`), [place, '/z.ts:1'], `${place} ${language}`);
    }
  }
  // One that cannot (a control character, an end of an HTML comment, which the posted text would change) is never offered for a list.
  for (const place of ['/src/x-->y.ts:2', '/src/x<!--y.ts:2', '/src/a\tb.ts:2', '/src/a\nb.ts:2', '/src/a\u007fb.ts:2', '/src/a\u0085b.ts:2', '/src/a\u2028b.ts:2', 7, null, undefined]) assert.equal(listablePlace(place), false, String(place));
  // Nor is a path with a colon: the reader takes the first colon for the start of the lines, so the place would not
  // read back.
  assert.equal(listablePlace('/a:b.ts:2'), false);
});

test('locations and source windows', () => {
  assert.deepEqual(parseLocation('head:/src/a.ts:12-14'), { side: 'head', path: '/src/a.ts', start: 12, end: 14 });
  assert.deepEqual(parseLocation('/src/a.ts:7'), { side: 'head', path: '/src/a.ts', start: 7, end: 7 });
  assert.deepEqual(parseLocation('head:/src/a.ts'), { side: 'head', path: '/src/a.ts', start: null, end: null });
  // Several leading slashes are one.
  assert.deepEqual(parseLocation('head://src/a.ts:3'), { side: 'head', path: '/src/a.ts', start: 3, end: 3 });
  // A BASE location keeps its side, so HEAD source is never shown for BASE line numbers.
  assert.deepEqual(parseLocation('base:/src/old.ts:3'), { side: 'base', path: '/src/old.ts', start: 3, end: 3 });
  for (const nothing of ['somewhere', '', 'head:']) assert.equal(parseLocation(nothing), null, nothing);
  // A path with one of these characters names no file.
  for (const character of ['\0', '\r', '\n']) assert.equal(parseLocation(`head:/src/a${character}b.ts:3`), null, JSON.stringify(character));
  // A range stays as it was written, a reversed one too.
  assert.deepEqual(parseLocation('head:/a.ts:3-2'), { side: 'head', path: '/a.ts', start: 3, end: 2 });
  const small = sourceWindow('a\nb\nc\n', { start: 2 });
  assert.deepEqual({ ...small, text: small.text.split('\n') }, { firstLine: 1, lastLine: 3, totalLines: 3, text: ['1 | a', '2 | b', '3 | c'] });
  const big = sourceWindow(Array.from({ length: 1000 }, (_, i) => `line ${i + 1}`).join('\n'), { start: 500, end: 502, context: 5 });
  assert.equal(big.firstLine, 495);
  assert.equal(big.lastLine, 507);
  assert.match(big.text, /^495 \| line 495/);
});

test('planning payloads inline source excerpts and the discussion digest; tools are rarely needed', async t => {
  const { review, store } = await setup(t, [finding('F-1'), finding('F-2')]);
  const fetched = [];
  const { invoke, payloads } = stages(async payload => JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [] }));
  const plan = await prepareComments(review, store, invoke, {
    discussions: [{ threadId: 9, path: '/src/Main.java', line: 1, excerpt: 'Existing note' }],
    // The file at HEAD: the two lines the comments quote.
    fetchSource: async path => { fetched.push(path); return `${codeFor('F-1')}\n${codeFor('F-2')}\n`; },
  });
  assert.deepEqual(fetched, ['/src/Main.java'], 'Each file is fetched once.');
  const payload = payloads[0];
  assert.equal(payload.discussionsRead, true);
  assert.deepEqual(payload.existingDiscussions, [{ threadId: 9, path: '/src/Main.java', line: 1, excerpt: 'Existing note' }]);
  assert.deepEqual(payload.sourceExcerpts.map(e => [e.path, e.findingIds, e.firstLine, e.lastLine]), [['/src/Main.java', ['F-1', 'F-2'], 1, 2]]);
  assert.equal(payload.sourceExcerpts[0].text, '1 | code for F-1\n2 | code for F-2');
  assert.equal(payload.evidenceIndex, undefined, 'No evidence index when every finding has an excerpt.');
  assert.equal(payload.reportReference, undefined, 'A one-segment report needs no file reference.');
  assert.equal(typeof payload.findings[0].evidence, 'string', 'Findings are inline.');
  assert.equal(plan.comments.length, 2);
  // A file of one line gives a window of one line: that is an excerpt, and its comment stands in its file.
  const single = await setup(t, [{ ...finding('F-1'), location: 'head:/src/Main.java:1' }]);
  const one = stages(async payload => JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [] }));
  const onePlan = await prepareComments(single.review, single.store, one.invoke, { discussions: [], fetchSource: async () => `${codeFor('F-1')}\n` });
  assert.deepEqual(one.payloads[0].sourceExcerpts.map(e => [e.path, e.findingIds]), [['/src/Main.java', ['F-1']]]);
  assert.deepEqual(onePlan.comments.map(c => [c.findingId, c.path, c.startLine]), [['F-1', '/src/Main.java', 1]]);
  // Without discussions or source the planner is told to read them itself.
  const other = await setup(t, [finding('F-1')]);
  const second = stages(async payload => JSON.stringify({ status: 'READY', comments: [comment(payload.findings[0].id)], skipped: [] }));
  await prepareComments(other.review, other.store, second.invoke, {});
  assert.equal(second.payloads[0].discussionsRead, false);
  assert.ok(second.payloads[0].evidenceIndex, 'The evidence index remains available without excerpts.');
  // A saved line past the end of a long file gives a window with no line: that is no excerpt, and the evidence
  // index stays.
  const long = Array.from({ length: 500 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
  const beyond = await setup(t, [{ ...finding('F-1'), location: 'head:/src/Main.java:600' }]);
  const third = stages(async () => JSON.stringify({ status: 'READY', comments: [], skipped: [{ findingId: 'F-1', cause: 'no-inline-location', reason: 'Its line is not in the file.' }] }));
  await prepareComments(beyond.review, beyond.store, third.invoke, { discussions: [], fetchSource: async () => long });
  assert.deepEqual([third.payloads[0].sourceExcerpts ?? [], Boolean(third.payloads[0].evidenceIndex)], [[], true]);
});

// A finding that names the session that reported it.
const sessionFinding = (id, shard, location) => ({ id, shard, location, severity: 'medium', summary: `Defect ${id}`, evidence: 'e', counterevidence: 'c', suggestion: 's' });

test('candidate pages keep a group of one defect at several places on one page', () => {
  // A group of repeats as a review of this pipeline has them: one severity, other files.
  const at = (id, file) => ({ ...finding(id, 'medium'), location: `head:/${file}.ts:1` });
  const a = at('F-1', 'a'), x = at('F-2', 'b'), y = at('F-3', 'c'), z = at('F-4', 'd'), b = at('F-5', 'e');
  const ids = pages => pages.map(page => page.map(finding => finding.id));
  const grouped = candidatePages([a, x, y, z, b], [['F-1', 'F-5']]);
  assert.deepEqual(ids(grouped.pages), [['F-1', 'F-5', 'F-2', 'F-3'], ['F-4']]);
  assert.deepEqual(grouped.offered, [['F-1', 'F-5']]);
  assert.deepEqual(ids(candidatePages([a, x, y, z, b], []).pages), [['F-1', 'F-2', 'F-3', 'F-4'], ['F-5']], 'Without candidates paging is unchanged.');
});

// ------------------------------------------------------------ one defect at several places
// Findings on line 2 of their own files: the same mistake wherever a test says so.
const placed = (id, file, severity = 'high', extra = {}) => ({ ...finding(id, severity), location: `head:/src/${file}.java:2`, ...extra });
const PLACED_SOURCE = 'line one\nline two\nline three\n';
const sourceOf = async () => PLACED_SOURCE;
async function placedSetup(t, findings) {
  // The review has its sessions' reads of these files on record, with the text the runtime reads.
  const prepared = await setup(t, findings, undefined, { source: () => PLACED_SOURCE });
  prepared.review.snapshot.files = [...new Set(findings.map(f => parseLocation(f.location).path))];
  return prepared;
}
// The planning pages among recorded payloads, in page order (lanes record them as they start).
const pagesOf = payloads => payloads.filter(p => p.commentWork.kind !== 'group').sort((x, y) => x.commentWork.page - y.commentWork.page);
// A planner that writes one comment for every listed group and its own comment for every other finding.
const groupwise = payload => {
  const grouped = new Set((payload.repeatCandidates ?? []).flat());
  const at = f => ({ path: parseLocation(f.location).path, startLine: 2, endLine: 2, anchor: 'line two' });
  const byId = new Map(payload.findings.map(f => [f.id, f]));
  return JSON.stringify({ status: 'READY', skipped: payload.findings.filter(f => f.severity === 'low').map(f => ({ findingId: f.id, cause: 'low-severity', reason: 'Low.' })),
    comments: [...(payload.repeatCandidates ?? []).map(ids => ({ findingIds: ids, mergeReason: 'The same unchecked call.', severity: byId.get(ids[0]).severity, ...at(byId.get(ids[0])), body: `🔴 high: Unchecked call\n\nBody.` })),
      ...payload.findings.filter(f => f.severity !== 'low' && !grouped.has(f.id)).map(f => ({ ...comment(f.id), severity: f.severity, ...at(f) }))] });
};

test('repeat candidates: high and medium findings on HEAD lines; a set needs one severity and two places', () => {
  const a = placed('F-1', 'A'), b = placed('F-2', 'B'), c = placed('F-3', 'C', 'medium'), d = placed('F-4', 'A');
  assert.deepEqual(repeatEligible([a, b, c, placed('F-5', 'D', 'low'), { ...placed('F-6', 'E'), inline: false }, { ...placed('F-7', 'F'), location: 'base:/src/F.java:2' },
    { ...placed('F-8', 'G'), location: 'head:/src/G.java' }]).map(f => f.id), ['F-1', 'F-2', 'F-3']);
  assert.deepEqual(repeatEligible([a, b, c], ['/src/A.java', '/src/C.java']).map(f => f.id), ['F-1', 'F-3'], 'Only places on files the PR changes.');
  assert.deepEqual(repeatEligible([a, { ...b, location: 'head:/src/B.java:5-3' }, { ...c, location: 'head:/src/x-->y.java:2' }, { ...d, location: 'head:/src/a\tb.java:2' }]).map(f => f.id), ['F-1'],
    'Lines that end before they begin are no place, and a file name a list cannot hold as it is is listed nowhere.');
  assert.deepEqual(severitySets([a, b, c]), [['F-1', 'F-2']], 'One medium finding is no set.');
  assert.deepEqual(severitySets([a, d]), [], 'Findings that all share lines lie at one place.');
  assert.deepEqual(severitySets([a, d, b]), [['F-1', 'F-4', 'F-2']]);
  assert.deepEqual(severitySets([a, { ...d, location: 'head:/src/A.java:3-5' }]), [['F-1', 'F-4']], 'Other lines of one file are another place.');
  assert.deepEqual(severitySets([a, c]), []);
});

test('a group larger than a page\'s text is planned in parts of two or more findings; no place is dropped', () => {
  const big = 'x'.repeat(5000);
  const findings = ['A', 'B', 'C', 'D', 'E'].map((file, i) => placed(`F-${i + 1}`, file, 'high', { evidence: big }));
  assert.deepEqual(boundedGroups([['F-1', 'F-2', 'F-3', 'F-4', 'F-5']], findings), [['F-1', 'F-2'], ['F-3', 'F-4']], 'F-5 is left alone and gets its own comment.');
  assert.deepEqual(boundedGroups([['F-1', 'F-2', 'F-3', 'F-4']], findings), [['F-1', 'F-2'], ['F-3', 'F-4']]);
  const small = findings.map(f => ({ ...f, evidence: 'e' }));
  assert.deepEqual(boundedGroups([['F-1', 'F-2', 'F-3', 'F-4', 'F-5'], ['F-9']], small), [['F-1', 'F-2', 'F-3', 'F-4', 'F-5']]);
  // A long finding before two short ones: it is planned alone, and the part that follows fits a page.
  const uneven = [placed('F-1', 'A', 'high', { evidence: 'x'.repeat(9000) }), placed('F-2', 'B', 'high', { evidence: 'x'.repeat(4000) }), placed('F-3', 'C', 'high', { evidence: 'x'.repeat(4000) })];
  const parts = boundedGroups([['F-1', 'F-2', 'F-3']], uneven);
  assert.deepEqual(parts, [['F-2', 'F-3']]);
  const length = ids => ids.reduce((sum, id) => sum + JSON.stringify(uneven.find(f => f.id === id)).length, 0);
  assert.ok(parts.every(ids => length(ids) <= 12000), 'No part is larger than a page.');
  assert.deepEqual(boundedGroups([['F-1', 'F-2', 'F-3']], [uneven[1], uneven[0], uneven[2]].map((f, i) => ({ ...f, id: `F-${i + 1}` }))), [], 'A long finding between two short ones leaves no two for one page.');
});

test('on one page the findings of equal severity at different places are offered; one comment lists the other places', async t => {
  const { review, store } = await placedSetup(t, [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C', 'medium'), placed('F-4', 'D', 'low')]);
  const { invoke, payloads } = stages(async payload => groupwise(payload));
  const plan = await prepareComments(review, store, invoke, { fetchSource: sourceOf });
  assert.equal(payloads.length, 1, 'No grouping pass: the page sees every finding itself.');
  assert.deepEqual(payloads[0].repeatCandidates, [['F-1', 'F-2']]);
  assert.deepEqual(payloads[0].findings.map(f => f.id), ['F-1', 'F-2', 'F-3', 'F-4'], 'The page keeps its order.');
  assert.deepEqual(plan.comments.map(c => [c.findingIds ?? c.findingId, c.path, c.otherPlaces ?? null]),
    [[['F-1', 'F-2'], '/src/A.java', [{ findingId: 'F-2', place: '/src/B.java:2' }]], ['F-3', '/src/C.java', null]]);
  assert.match(plan.comments[0].content, new RegExp(`Body\\.\\n\\n\\*\\*📍 Also at\\*\\* \\(the same defect; fix these places with it\\):\\n- \`/src/B\\.java:2\` \\(F-2\\)\\n\\n---\\n${literal(review.attribution)}\\n\\n<!-- azpr-comment:[a-f0-9]{32} -->\\n\\n<!-- azpr-comment:[a-f0-9]{32} -->$`));
  assert.deepEqual(plan.skipped.map(s => s.findingId), ['F-4']);
  assert.match(plan.summary.content, /high: 2 · medium: 1 · low: 1/, 'Every place keeps its row and its count.');
});

test('only a place whose lines the HEAD file has is offered; without that text nothing is', async t => {
  // F-3 names line 40 of a file of three lines, F-4 a file that cannot be read at HEAD (deleted in this PR, say).
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C', 'high', { location: 'head:/src/C.java:40' }), placed('F-4', 'D')];
  const fetchSource = async path => { if (path === '/src/D.java') throw new Error('not found'); return 'line one\nline two\nline three\n'; };
  const { review, store } = await placedSetup(t, findings);
  const one = stages(async payload => groupwise(payload));
  const plan = await prepareComments(review, store, one.invoke, { fetchSource });
  assert.deepEqual(one.payloads[0].repeatCandidates, [['F-1', 'F-2']]);
  assert.deepEqual(plan.comments.map(c => c.findingIds ?? c.findingId), [['F-1', 'F-2'], 'F-3', 'F-4']);
  // A planner that combines them all the same is refused, with the place and the reason.
  const forced = await placedSetup(t, findings), issues = [];
  const insisting = stages(async (payload, turn, evaluation) => {
    if (turn) { issues.push(...evaluation.issues); return groupwise(payload); }
    return JSON.stringify({ status: 'READY', skipped: [{ findingId: 'F-4', cause: 'cannot-anchor', reason: 'No source.' }], comments: [{ findingIds: ['F-1', 'F-2', 'F-3'], mergeReason: 'Same.', severity: 'high', path: '/src/A.java', startLine: 2, endLine: 2, anchor: 'line two', body: '🔴 high: Unchecked call\n\nBody.' }] });
  });
  await prepareComments(forced.review, forced.store, insisting.invoke, { fetchSource });
  assert.match(issues.join('\n'), /combined comment for F-1, F-2, F-3: the findings are not all in one listed group/);
  // With several pages the pass sees only such places.
  const many = [...findings, placed('F-5', 'E'), placed('F-6', 'F')];
  const paged = await placedSetup(t, many);
  const pass = stages(async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [] }) : groupwise(payload));
  await prepareComments(paged.review, paged.store, pass.invoke, { fetchSource });
  assert.deepEqual(pass.payloads[0].findings.map(f => f.id), ['F-1', 'F-2', 'F-5', 'F-6']);
  // Without the text of the files nothing can be listed, so nothing is offered and no pass runs.
  const blind = await placedSetup(t, many);
  const none = stages(async payload => JSON.stringify({ status: 'READY', skipped: payload.findings.map(f => ({ findingId: f.id, cause: 'cannot-anchor', reason: 'No source.' })), comments: [] }));
  await prepareComments(blind.review, blind.store, none.invoke);
  assert.ok(none.payloads.every(p => p.commentWork.kind === 'plan' && !Object.hasOwn(p, 'repeatCandidates')));
});

test('a comment for several places planned onto lines that already carry a comment of AZPR\'s goes back to the planner, which moves it', async t => {
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C')];
  const { review, store } = await placedSetup(t, findings);
  // What an earlier publication left at F-1's lines: a comment for that place alone.
  const first = await prepareComments(review, store, stages(async payload => groupwise({ ...payload, repeatCandidates: [] })).invoke, { fetchSource: sourceOf });
  const threads = [{ id: 31, status: 'active', comments: [{ id: 1, parentCommentId: 0, content: first.comments[0].content }], threadContext: { filePath: '/src/A.java', rightFileStart: { line: 2 } } }];
  const issues = [];
  const { invoke } = stages(async (payload, turn, evaluation) => {
    if (!turn) return groupwise(payload);
    issues.push(...evaluation.issues);
    // The planner anchors the comment at another of its places.
    return JSON.stringify({ status: 'READY', skipped: [], comments: [{ findingIds: ['F-1', 'F-2', 'F-3'], mergeReason: 'Same.', severity: 'high', path: '/src/B.java', startLine: 2, endLine: 2, anchor: 'line two', body: '🔴 high: Unchecked call\n\nBody.' }] });
  });
  const plan = await prepareComments(review, store, invoke, { fetchSource: sourceOf, discussions: discussionDigest(threads), posted: markersInThreads(threads) });
  assert.match(issues.join('\n'), /the PR already has a comment of AZPR's on these quoted lines \(thread 31\), and a second one is not put on them/);
  assert.deepEqual(plan.comments.map(c => [c.findingId, c.path, c.otherPlaces.map(other => other.place)]), [['F-2', '/src/B.java', ['/src/A.java:2', '/src/C.java:2']]]);
  // Once that comment is on the PR, the same plan made again is that very comment: nothing is sent back.
  const there = [...threads, { id: 32, status: 'active', comments: [{ id: 1, parentCommentId: 0, content: plan.comments[0].content }], threadContext: { filePath: '/src/B.java', rightFileStart: { line: 2 } } }];
  const again = stages(async () => JSON.stringify({ status: 'READY', skipped: [], comments: [{ findingIds: ['F-1', 'F-2', 'F-3'], mergeReason: 'Same.', severity: 'high', path: '/src/B.java', startLine: 2, endLine: 2, anchor: 'line two', body: '🔴 high: Unchecked call\n\nBody.' }] }));
  const same = await prepareComments(review, store, async (payload, handler) => { const page = await again.invoke(payload, handler); assert.deepEqual(page.corrections, []); return page; },
    { fetchSource: sourceOf, discussions: discussionDigest(there), posted: markersInThreads(there) });
  assert.equal(same.comments[0].marker, plan.comments[0].marker);
});

test('publication knows a comment for several places by its own marker: it is skipped only when the PR has this very comment', async t => {
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C')];
  const { review, store, azure } = await placedSetup(t, findings);
  const { api, run, attempts } = publisher(azure);
  const plan = (answer, options = {}) => prepareComments(review, store, stages(answer).invoke, { fetchSource: sourceOf, ...options });
  const separate = await plan(async payload => groupwise({ ...payload, repeatCandidates: [] })), shared = await plan(async payload => groupwise(payload));
  const item = shared.comments[0];
  assert.deepEqual([shared.comments.length, item.marker === sharedMarker(review.target, item, 0), item.marker === separate.comments[0].marker], [1, true, false]);
  const only = comments => ({ ...review, publication: new Map(), plan: { summary: null, skipped: [], comments } });
  // An earlier publication put a comment for F-1 alone on the PR.
  assert.equal((await publishPlan({ run, review: only(separate.comments.slice(0, 1)), azure: api, attempts })).status, 'POSTED');
  // A plan made without a look at the PR has the shared comment on the same lines. It is another comment: it is posted
  // with every place, and the receipt says of it only what is so.
  const later = only(shared.comments);
  const result = await publishPlan({ run, review: later, azure: api, attempts });
  assert.deepEqual([result.status, result.counts, azure.callsTo('createThread').length], ['POSTED', { VERIFIED: 1 }, 2]);
  assert.deepEqual(azure.state.threads.map(thread => thread.comments[0].content), [separate.comments[0].content, item.content], 'The earlier comment is as it was; the new one lists the other places.');
  assert.match(renderPublication(later, result), /^Publication \(VERIFIED=1\):\n- F-1, F-2, F-3 \(`\/src\/A\.java:2`\): VERIFIED; thread=\d+\n\nPOSTED\/VERIFIED entries/);
  // Published again, it is found by its own marker, which no other comment has; its record is under that marker alone.
  const again = await publishPlan({ run, review: only(shared.comments), azure: api, attempts });
  assert.deepEqual([again.counts, azure.callsTo('createThread').length], [{ ALREADY_PRESENT: 1 }, 2]);
  assert.deepEqual([attempts.entries[item.marker].state, Object.hasOwn(attempts.entries, item.linesMarker)], ['CREATED', false]);
  // Other places on the same quoted lines are another comment; the same places are the same one whoever is named first.
  assert.notEqual(sharedMarker(review.target, { ...item, otherPlaces: item.otherPlaces.slice(0, 1) }), item.marker);
  assert.equal(sharedMarker(review.target, { ...item, otherPlaces: [...item.otherPlaces].reverse() }), item.marker);
  // With a person's adjustments, the other AZPR comments of the PR are counted by comment: the shared comment of the
  // preview is none, whatever second marker it carries, and one outside the preview is one.
  const counted = await publishPlan({ run, review: only(shared.comments), azure: api, attempts, compare: true });
  assert.deepEqual([counted.counts, counted.otherComments], [{ ALREADY_PRESENT: 1 }, 1], 'The comment for F-1 alone is the other one.');
  const outside = await publishPlan({ run, review: only(separate.comments.slice(0, 1)), azure: api, attempts, compare: true });
  assert.equal(outside.otherComments, 1, 'The shared comment, with its two markers, is one comment.');
  // A reply in the preview's own thread that quotes another thread's marker does not hide that thread.
  azure.state.threads[0].comments.push({ id: 2, parentCommentId: 1, content: `See also ${item.marker}`, commentType: 'text' });
  const quoted = await publishPlan({ run, review: only(separate.comments.slice(0, 1)), azure: api, attempts, compare: true });
  assert.equal(quoted.otherComments, 1, 'The shared comment\'s thread is still another comment.');
  azure.state.threads[0].comments.pop();
  // Which thread a quoted marker is found in first does not matter: a preview's two comments, one of them quoted in
  // the other's thread, are the preview's own in either order of the threads.
  const quoting = await placedSetup(t, findings), q = publisher(quoting.azure);
  const twoItems = { ...quoting.review, publication: new Map(), plan: { summary: null, skipped: [], comments: separate.comments.slice(0, 2) } };
  await publishPlan({ run: q.run, review: twoItems, azure: q.api, attempts: q.attempts });
  // The reply stands in the first comment's thread and quotes the second one's marker: one marker in two threads.
  const opening = thread => thread.comments.find(comment => comment.id === 1).content;
  const destination = quoting.azure.state.threads.find(thread => opening(thread).includes(separate.comments[0].marker));
  assert.ok(destination && !opening(destination).includes(separate.comments[1].marker));
  destination.comments.push({ id: 2, parentCommentId: 1, content: `As in ${separate.comments[1].marker}`, commentType: 'text' });
  // A thread someone opened, whose only AZPR marker is in a reply that quotes a comment of the preview, is no other
  // comment of AZPR's: a thread counts by the markers it holds, not by which thread each marker's comment opened.
  quoting.azure.state.threads.push({ id: 900, status: 'active', comments: [{ id: 1, parentCommentId: 0, content: 'A question about this change.', commentType: 'text' },
    { id: 2, parentCommentId: 1, content: `> ${separate.comments[0].content}`, commentType: 'text' }] });
  for (const reversed of [false, true]) {
    if (reversed) quoting.azure.state.threads.reverse();
    const ownOnly = await publishPlan({ run: q.run, review: { ...twoItems, publication: new Map() }, azure: q.api, attempts: q.attempts, compare: true });
    assert.deepEqual([ownOnly.counts, ownOnly.otherComments], [{ ALREADY_PRESENT: 2 }, 0], reversed ? 'reversed' : 'in order');
  }
  // Two defects at the same places are two comments on the PR.
  const twin = { ...item, findingId: 'F-9', findingIds: ['F-9', 'F-8'], marker: sharedMarker(review.target, item, 1) };
  twin.content = item.content.replace(item.marker, twin.marker);
  const both = await placedSetup(t, findings), pair = publisher(both.azure);
  const result2 = await publishPlan({ run: pair.run, review: { ...both.review, publication: new Map(), plan: { summary: null, skipped: [], comments: [item, twin] } }, azure: pair.api, attempts: pair.attempts });
  assert.deepEqual([result2.counts, both.azure.callsTo('createThread').length], [{ VERIFIED: 2 }, 2]);
  // Planning keeps the two kinds off each other's lines. With the shared comment on the PR, a plan that comments on
  // F-1 alone at those lines is sent back; left as it is, F-1 is skipped with the reason and the others are planned.
  const threads = [{ id: 51, status: 'active', comments: [{ id: 1, parentCommentId: 0, content: item.content }], threadContext: { filePath: '/src/A.java', rightFileStart: { line: 2 } } }];
  const issues = [];
  const alone = await plan(async (payload, turn, evaluation) => { if (turn) issues.push(...evaluation.issues); return groupwise({ ...payload, repeatCandidates: [] }); }, { discussions: discussionDigest(threads), posted: markersInThreads(threads) });
  assert.match(issues.join('\n'), /comment for F-1: the PR already has a comment of AZPR's on these quoted lines \(thread 51\), and a second one is not put on them\. Skip F-1 with cause existing-thread when that thread covers it, or quote other lines\./);
  assert.deepEqual([alone.comments.map(c => c.findingId), alone.skipped.map(s => s.findingId)], [['F-2', 'F-3'], ['F-1']]);
});

test('publication posts a comment at a place that a comment on the PR lists or stands at: only its own marker says that it is there', async t => {
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C')];
  for (const options of [{}, { compare: true }, { automatic: true }]) {
    const { review, store, azure } = await placedSetup(t, findings);
    const { api, run, attempts } = publisher(azure);
    const plan = answer => prepareComments(review, store, stages(answer).invoke, { fetchSource: sourceOf });
    const shared = await plan(async payload => groupwise(payload)), separate = await plan(async payload => groupwise({ ...payload, repeatCandidates: [] }));
    const publish = comments => publishPlan({ run, review: { ...review, publication: new Map(), plan: { summary: null, skipped: [], comments } }, azure: api, attempts, ...options });
    await publish(shared.comments);
    // The PR has one comment, which stands at F-1's place and lists those of F-2 and F-3.
    const [thread] = discussionDigest(azure.state.threads);
    assert.deepEqual([azure.state.threads.length, thread.path, thread.line, thread.alsoAt], [1, '/src/A.java', 2, ['/src/B.java:2', '/src/C.java:2']]);
    const result = await publish(separate.comments);
    assert.deepEqual([result.status, result.counts], ['POSTED', { VERIFIED: 3 }], 'A place that another comment lists or stands at skips nothing.');
    assert.deepEqual(azure.callsTo('createThread').slice(1).map(call => call.body.comments[0].content).sort(), separate.comments.map(item => item.content).sort(), 'Each comment is sent as it was planned.');
  }
});

test('publication does not go by the marker of the quoted lines: a comment for several places is posted beside another one on the same lines', async t => {
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C')];
  const { review, store, azure } = await placedSetup(t, findings);
  const { api, run, attempts } = publisher(azure);
  const all = (await prepareComments(review, store, stages(async payload => groupwise(payload)).invoke, { fetchSource: sourceOf })).comments;
  const two = await placedSetup(t, findings.slice(0, 2));
  const fewer = (await prepareComments(two.review, two.store, stages(async payload => groupwise(payload)).invoke, { fetchSource: sourceOf })).comments;
  assert.deepEqual([all, fewer].map(comments => comments.map(item => item.otherPlaces.map(other => other.place))), [[['/src/B.java:2', '/src/C.java:2']], [['/src/B.java:2']]]);
  assert.equal(all[0].linesMarker, fewer[0].linesMarker, 'Both quote the same lines.');
  const publish = (comments, known = attempts) => publishPlan({ run, review: { ...review, publication: new Map(), plan: { summary: null, skipped: [], comments } }, azure: api, attempts: known });
  await publish(fewer);
  assert.equal(markersInThreads(azure.state.threads).has(all[0].linesMarker), true, 'The marker of those lines is on the PR.');
  const beside = await publish(all);
  assert.deepEqual([beside.status, beside.counts, azure.callsTo('createThread').length], ['POSTED', { VERIFIED: 1 }, 2], 'The marker of the quoted lines stands for no comment: the other one is posted.');
  // The same text without the comment's own marker is not that comment either, for a publication that has no record of it.
  const posted = azure.state.threads.at(-1).comments[0];
  posted.content = posted.content.replace(all[0].marker, '').trimEnd();
  const again = await publish(all, memoryAttempts());
  assert.deepEqual([again.counts, azure.callsTo('createThread').length], [{ VERIFIED: 1 }, 3], 'A comment is known by its own marker, not by its text.');
});

test('a page continued in a new session still offers what is open of a group, while two of its findings are', async t => {
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C'), placed('F-4', 'D', 'medium')];
  const { review, store } = await placedSetup(t, findings);
  const { invoke, payloads } = stages(async payload => {
    // The first session comments on F-1 alone and stops; the next one sees what is left.
    if (payload.findings.length === 4) return JSON.stringify({ status: 'CONTINUE', continuation: 'F-1 is done; F-2, F-3 and F-4 remain.', skipped: [],
      comments: [{ ...comment('F-1'), path: '/src/A.java', startLine: 2, endLine: 2, anchor: 'line two' }] });
    return groupwise(payload);
  });
  const plan = await prepareComments(review, store, invoke, { fetchSource: sourceOf });
  assert.deepEqual(payloads.map(p => [p.findings.map(f => f.id), p.repeatCandidates ?? null]), [[['F-1', 'F-2', 'F-3', 'F-4'], [['F-1', 'F-2', 'F-3']]], [['F-2', 'F-3', 'F-4'], [['F-2', 'F-3']]]]);
  assert.deepEqual(plan.comments.map(c => c.findingIds ?? c.findingId), ['F-1', ['F-2', 'F-3'], 'F-4']);
  // What is left of a set must still lie at two places: two findings on the same lines can share no comment.
  const same = await placedSetup(t, [placed('F-1', 'A', 'medium'), placed('F-2', 'A', 'medium'), placed('F-3', 'B', 'medium')]);
  const left = stages(async payload => payload.findings.length === 3
    ? JSON.stringify({ status: 'CONTINUE', continuation: 'F-3 is done; F-1 and F-2 remain.', skipped: [], comments: [{ ...comment('F-3'), severity: 'medium', path: '/src/B.java', startLine: 2, endLine: 2, anchor: 'line two' }] })
    : groupwise(payload));
  await prepareComments(same.review, same.store, left.invoke, { fetchSource: sourceOf });
  assert.deepEqual(left.payloads.map(p => [p.findings.map(f => f.id), p.repeatCandidates ?? null]), [[['F-1', 'F-2', 'F-3'], [['F-1', 'F-2', 'F-3']]], [['F-1', 'F-2'], null]]);
  // One finding left of a group is no group.
  const pair = await placedSetup(t, findings.slice(0, 2));
  const alone = stages(async payload => payload.findings.length === 2
    ? JSON.stringify({ status: 'CONTINUE', continuation: 'F-1 is done; F-2 remains.', skipped: [], comments: [{ ...comment('F-1'), path: '/src/A.java', startLine: 2, endLine: 2, anchor: 'line two' }] })
    : groupwise(payload));
  await prepareComments(pair.review, pair.store, alone.invoke, { fetchSource: sourceOf });
  assert.deepEqual(alone.payloads.map(p => p.repeatCandidates ?? null), [[['F-1', 'F-2']], null]);
});

test('the grouping pass reads its findings inline: a long list goes without the evidence, and one that is still too long is not grouped', async t => {
  const answer = async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [] }) : groupwise(payload);
  const files = Array.from({ length: 40 }, (_, i) => `F${i}`);
  // 40 findings with 2,000 characters of evidence each: more than the pass takes, but not without the evidence.
  const long = await placedSetup(t, files.map((file, i) => placed(`F-${i + 1}`, file, 'high', { evidence: 'e'.repeat(2000) })));
  const some = stages(answer), notes = [];
  await prepareComments(long.review, long.store, some.invoke, { fetchSource: sourceOf, progress: note => notes.push(note) });
  const pass = some.payloads.find(p => p.commentWork.kind === 'group');
  assert.ok(Array.isArray(pass.findings), 'The findings are inline, never a reference the pass would have to read.');
  assert.equal(pass.findings.length, 40);
  assert.deepEqual(Object.keys(pass.findings[0]), ['id', 'severity', 'location', 'summary', 'suggestion']);
  assert.ok(JSON.stringify(pass.findings).length <= 60000);
  // Summaries alone beyond that size: no pass, a note, and every finding planned on its own.
  const huge = await placedSetup(t, files.map((file, i) => ({ ...placed(`F-${i + 1}`, file), summary: 's'.repeat(2000) })));
  const skipped = stages(answer), said = [];
  const plan = await prepareComments(huge.review, huge.store, skipped.invoke, { fetchSource: sourceOf, progress: note => said.push(note) });
  assert.ok(skipped.payloads.every(p => p.commentWork.kind === 'plan' && !Object.hasOwn(p, 'repeatCandidates')));
  assert.match(said.join('\n'), /Planning comments: 40 findings are too many to look through for one defect at several places; planning goes on without grouping them\./);
  assert.equal(plan.comments.length, 40);
});

test('with several pages one grouping pass runs first; a group shares a page, which may then hold more than four findings', async t => {
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C'), placed('F-4', 'D'), placed('F-5', 'E'), placed('F-6', 'F'), placed('F-7', 'G', 'medium'), placed('F-8', 'H', 'low')];
  const { review, store } = await placedSetup(t, findings);
  const notes = [];
  const { invoke, payloads } = stages(async payload => payload.commentWork.kind === 'group'
    // F-2 to F-6 repeat one mistake. F-7 is the only medium finding: no group could hold it, so the pass is not asked about it.
    ? JSON.stringify({ status: 'READY', groups: [{ findingIds: ['F-6', 'F-2', 'F-5', 'F-3', 'F-4'], reason: 'The same unchecked call in each handler.' }] })
    : groupwise(payload));
  const plan = await prepareComments(review, store, invoke, { fetchSource: sourceOf, progress: note => notes.push(note) });
  const pass = payloads[0], pages = pagesOf(payloads);
  assert.equal(payloads.filter(p => p.commentWork.kind === 'group').length, 1, 'One pass, before any page.');
  assert.deepEqual(pass.commentWork, { kind: 'group' });
  assert.deepEqual(pass.findings.map(f => f.id), ['F-1', 'F-2', 'F-3', 'F-4', 'F-5', 'F-6'], 'The pass sees the findings that could share a comment: not the low one, nor the one that is alone in its severity.');
  assert.deepEqual(Object.keys(pass.findings[0]), ['id', 'severity', 'location', 'summary', 'evidence', 'suggestion']);
  assert.deepEqual(Object.keys(pass).sort(), ['commentWork', 'findings', 'outputLanguage', 'reviewId']);
  assert.match(notes[0], /looking for one defect at several places \(6 findings\)/);
  assert.deepEqual(pages.map(p => p.findings.map(f => f.id)), [['F-1'], ['F-2', 'F-3', 'F-4', 'F-5', 'F-6'], ['F-7', 'F-8']], 'The group has a page of its own, in the order of the findings.');
  assert.deepEqual(pages.map(p => p.repeatCandidates ?? null), [null, [['F-2', 'F-3', 'F-4', 'F-5', 'F-6']], null]);
  assert.deepEqual(pages.map(p => [p.commentWork.page, p.commentWork.pages]), [[1, 3], [2, 3], [3, 3]]);
  assert.deepEqual(plan.comments.map(c => c.findingIds ?? c.findingId), ['F-1', ['F-2', 'F-3', 'F-4', 'F-5', 'F-6'], 'F-7']);
  assert.deepEqual(plan.comments[1].otherPlaces.map(place => place.place), ['/src/C.java:2', '/src/D.java:2', '/src/E.java:2', '/src/F.java:2']);
  assert.deepEqual(plan.skipped.map(s => s.findingId), ['F-8']);
  // A pass that finds nothing leaves the pages exactly as they are without it.
  const none = await placedSetup(t, findings);
  const plain = stages(async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [] }) : groupwise(payload));
  await prepareComments(none.review, none.store, plain.invoke, { fetchSource: sourceOf });
  assert.deepEqual(pagesOf(plain.payloads).map(p => p.findings.map(f => f.id)), [['F-1', 'F-2', 'F-3', 'F-4'], ['F-5', 'F-6', 'F-7', 'F-8']]);
  assert.ok(pagesOf(plain.payloads).every(p => !Object.hasOwn(p, 'repeatCandidates')));
});

test('the grouping pass is corrected like a page; a group that stays wrong is dropped and its findings are planned alone', async t => {
  const findings = ['A', 'B', 'C', 'D', 'E'].map((file, i) => placed(`F-${i + 1}`, file));
  const { review, store } = await placedSetup(t, findings);
  const turns = [];
  const { invoke, payloads } = stages(async (payload, turn, evaluation) => {
    if (payload.commentWork.kind !== 'group') return groupwise(payload);
    turns.push(evaluation?.issues ?? null);
    // F-9 does not exist; the planner never corrects it, and keeps one valid group.
    return JSON.stringify({ status: 'READY', groups: [{ findingIds: ['F-1', 'F-9'] }, { findingIds: ['F-4', 'F-5'], reason: 'Same.' }] });
  });
  const plan = await prepareComments(review, store, invoke, { fetchSource: sourceOf });
  assert.equal(turns.length, 3, 'Two correction turns, as for a page.');
  assert.match(turns[1].join('\n'), /group F-1, F-9: F-9 is not in findings/);
  assert.deepEqual(pagesOf(payloads).map(p => [p.findings.map(f => f.id), p.repeatCandidates ?? null]), [[['F-1', 'F-2', 'F-3'], null], [['F-4', 'F-5'], [['F-4', 'F-5']]]]);
  assert.deepEqual(plan.comments.map(c => c.findingIds ?? c.findingId), ['F-1', 'F-2', 'F-3', ['F-4', 'F-5']]);
});

test('a grouping pass that fails costs only the grouping; a stopped run is not continued', async t => {
  const findings = ['A', 'B', 'C', 'D', 'E'].map((file, i) => placed(`F-${i + 1}`, file));
  const failing = pages => async (payload, handler) => {
    if (payload.commentWork.kind === 'group') throw Object.assign(new Error('Provider unavailable.'), { failureClass: 'transient' });
    return pages.invoke(payload, handler);
  };
  const { review, store } = await placedSetup(t, findings);
  const pages = stages(async payload => groupwise(payload)), notes = [];
  const plan = await prepareComments(review, store, failing(pages), { fetchSource: sourceOf, progress: note => notes.push(note) });
  assert.match(notes.join('\n'), /the grouping failed \(Provider unavailable\.\); planning goes on without grouping repeated places\./);
  assert.deepEqual(pagesOf(pages.payloads).map(p => p.findings.map(f => f.id)), [['F-1', 'F-2', 'F-3', 'F-4'], ['F-5']]);
  assert.ok(pages.payloads.every(p => !Object.hasOwn(p, 'repeatCandidates')));
  assert.deepEqual(plan.comments.map(c => c.findingId), ['F-1', 'F-2', 'F-3', 'F-4', 'F-5']);
  // A run that was stopped meanwhile plans nothing more, whatever the failure looked like.
  const stopped = await placedSetup(t, findings), later = stages(async payload => groupwise(payload));
  await assert.rejects(prepareComments(stopped.review, stopped.store, async (payload, handler) => {
    if (payload.commentWork.kind === 'group') throw Object.assign(new Error('Review stopped.'), { failureClass: 'cancelled' });
    return later.invoke(payload, handler);
  }, { fetchSource: sourceOf }), /Review stopped/);
  assert.equal(later.payloads.length, 0, 'No page starts after a stop.');
  // A stop that arrives while the pass is ending, so that it still answers: no page is prepared, and no further file is read.
  const late = await placedSetup(t, [...findings, placed('F-6', 'F', 'low')]), after = stages(async payload => groupwise(payload)), files = [];
  let running = true;
  await assert.rejects(prepareComments(late.review, late.store, async (payload, handler) => {
    if (payload.commentWork.kind === 'group') { running = false; return { status: 'READY', groups: [['F-1', 'F-2']], corrections: [] }; }
    return after.invoke(payload, handler);
  }, { active: () => running, fetchSource: async path => { files.push(path); return 'line one\nline two\nline three\n'; } }), /Comment planning was stopped/);
  assert.deepEqual([after.payloads.length, files.includes('/src/F.java')], [0, false], 'The low finding\'s file is read for its page only, and no page is prepared.');
  // Stopped while the files are read ahead of the pages: no further file is read, no pass is asked and no page starts.
  for (const stopAfter of [0, 2]) {
    const early = await placedSetup(t, findings), none = stages(async payload => groupwise(payload)), read = [];
    let active = stopAfter > 0;
    await assert.rejects(prepareComments(early.review, early.store, none.invoke, { parallel: 1, active: () => active,
      fetchSource: async path => { read.push(path); if (read.length >= stopAfter) active = false; return 'line one\nline two\nline three\n'; } }), /Comment planning was stopped/);
    assert.deepEqual([read.length, none.payloads.length], [stopAfter, 0]);
  }
});

test('a review of this pipeline is offered no merge candidates: what its duplicate check kept apart stays apart', async t => {
  // Two findings of different sessions on the same lines, which this pipeline's duplicate check left apart, and two
  // more of that severity at other places.
  const sessions = ['1/1 pass 1', '1/1 pass 2'];
  const found = [sessionFinding('F-1', sessions[0], 'head:/src/A.java:2'), sessionFinding('F-2', sessions[1], 'head:/src/A.java:2'), sessionFinding('F-3', sessions[0], 'head:/src/B.java:2'), sessionFinding('F-4', sessions[0], 'head:/src/C.java:2')];
  const at = file => ({ severity: 'medium', path: `/src/${file}.java`, startLine: 2, endLine: 2, anchor: 'line two' });
  const twice = { findingIds: ['F-1', 'F-2'], mergeReason: 'Reported twice.', ...at('A'), body: '🟡 medium: Twice\n\nBody.' };
  const each = ['F-1', 'F-2'].map(id => ({ findingId: id, ...at('A'), body: `🟡 medium: ${id} loses state\n\nBody.` }));
  const places = { findingIds: ['F-3', 'F-4'], mergeReason: 'The same call.', ...at('C'), body: '🟡 medium: Repeated\n\nBody.' };
  const fields = ['counterevidence', 'evidence', 'id', 'location', 'severity', 'suggestion', 'summary'];
  const { review, store } = await placedSetup(t, found);
  // The planner tries one comment for the two findings on the same lines. Sent back, it comments on each.
  const issues = [];
  const { invoke, payloads } = stages(async (payload, turn, evaluation) => {
    if (turn) issues.push(...evaluation.issues);
    return JSON.stringify({ status: 'READY', skipped: [], comments: [...(turn ? each : [twice]), places] });
  });
  const plan = await prepareComments(review, store, invoke, { fetchSource: sourceOf });
  assert.equal(payloads.length, 1);
  const [payload] = payloads;
  // The input: the findings the review publishes, as its record has them, and no merge candidates. The four findings
  // of one severity are possible repeats, and that rule knows the same lines for one place.
  assert.equal(Object.hasOwn(payload, 'mergeCandidates'), false);
  assert.deepEqual(payload.repeatCandidates, [['F-1', 'F-2', 'F-3', 'F-4']]);
  assert.deepEqual(payload.findings, publishableFindings(review));
  assert.deepEqual([payload.findings.map(f => f.id), Object.keys(payload.findings[1]).sort(), payload.findings.map(f => f.shard), payload.dispositions.map(row => row.status)],
    [['F-1', 'F-2', 'F-3', 'F-4'], [...fields, 'shard'].sort(), [sessions[0], sessions[1], sessions[0], sessions[0]], Array(4).fill('REPORTED')]);
  assert.deepEqual(issues, ['combined comment for F-1, F-2: F-1 and F-2 are on the same lines, which is not another place. Correct it, or comment on each finding separately.']);
  // The two stay two comments on the same quoted line, told apart by their order, and two rows of the summary;
  // the defect at two places is one comment.
  assert.deepEqual(plan.comments.map(c => [c.findingIds ?? c.findingId, c.otherPlaces ?? null]), [['F-1', null], ['F-2', null], [['F-4', 'F-3'], [{ findingId: 'F-3', place: '/src/B.java:2' }]]]);
  assert.deepEqual(plan.comments.slice(0, 2).map(c => c.marker), [0, 1].map(ordinal => inlineMarker(review.target, plan.comments[0], ordinal)));
  assert.match(plan.summary.content, /\| 🟡 medium \| F-1 — Defect F-1 \|[^\n]*\n\| 🟡 medium \| F-2 — Defect F-2 \|/);
  assert.deepEqual(plan.skipped, []);
});

test('the planner of every mode runs with the mode\'s first model', async () => {
  const prompts = Object.fromEntries(await Promise.all(PROMPTS.map(async name => [name, await readFile(new URL(`../src/prompts/${name}.md`, import.meta.url), 'utf8')])));
  const settings = validateSettings({ version: 3, models: { review: { reviewers: ['provider/first', 'provider/second'] }, deep: { reviewers: ['provider/deep'] }, quick: { reviewers: ['provider/quick'] } },
    azure: { organization: 'org', pat: FAKE_PAT } });
  const agents = buildAgents(settings, prompts);
  for (const mode of ['review', 'deep', 'quick']) {
    const { model } = agents[roleFor(mode, 'comment-plan')];
    assert.equal(`${model.providerID}/${model.id}`, settings.models[mode].reviewers[0], mode);
  }
});

test('no grouping pass is asked where no two findings of a set fit one page together', async t => {
  // Two high findings in different files, each with 6,500 characters of evidence: a pair is larger than a page.
  const long = await placedSetup(t, [placed('F-1', 'A', 'high', { evidence: 'e'.repeat(6500) }), placed('F-2', 'B', 'high', { evidence: 'e'.repeat(6500) })]);
  const none = stages(async payload => groupwise(payload));
  const plan = await prepareComments(long.review, long.store, none.invoke, { fetchSource: sourceOf });
  // Two lanes plan the two pages; either may reach the model first.
  assert.ok(none.payloads.every(p => p.commentWork.kind === 'plan'), 'No grouping pass was asked.');
  assert.deepEqual(pagesOf(none.payloads).map(p => [p.findings.map(f => f.id), p.repeatCandidates ?? null]), [[['F-1'], null], [['F-2'], null]]);
  assert.deepEqual(plan.comments.map(c => c.findingId), ['F-1', 'F-2']);
  // Nor is any file read ahead of the pages for it: each page reads its own, when its turn comes.
  const four = await placedSetup(t, ['A', 'B', 'C', 'D'].map((name, i) => placed(`F-${i + 1}`, name, 'high', { evidence: 'e'.repeat(6500) })));
  const reads = [], started = [];
  await prepareComments(four.review, four.store, async (payload, handler) => { started.push([payload.commentWork.page, [...reads]]); return stages(async p => groupwise(p)).invoke(payload, handler); },
    { fetchSource: async path => { reads.push(path); return 'line one\nline two\nline three\n'; }, parallel: 1 });
  assert.deepEqual(started, [[1, ['/src/A.java']], [2, ['/src/A.java', '/src/B.java']], [3, ['/src/A.java', '/src/B.java', '/src/C.java']], [4, ['/src/A.java', '/src/B.java', '/src/C.java', '/src/D.java']]]);
  // With a third, short finding of that severity a pair fits, so the pass is asked.
  const mixed = await placedSetup(t, [placed('F-1', 'A', 'high', { evidence: 'e'.repeat(6500) }), placed('F-2', 'B', 'high', { evidence: 'e'.repeat(6500) }), placed('F-3', 'C')]);
  const some = stages(async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [{ findingIds: ['F-2', 'F-3'] }] }) : groupwise(payload));
  const grouped = await prepareComments(mixed.review, mixed.store, some.invoke, { fetchSource: sourceOf });
  assert.equal(some.payloads.filter(p => p.commentWork.kind === 'group').length, 1);
  assert.deepEqual(grouped.comments.map(c => c.findingIds ?? c.findingId), ['F-1', ['F-2', 'F-3']]);
  // A pair of another severity, or on the same lines, is no pair.
  assert.deepEqual(pairable([placed('F-1', 'A'), placed('F-2', 'B', 'medium')]), []);
  assert.deepEqual(pairable([placed('F-1', 'A'), placed('F-2', 'A')]), []);
  // A finding that fits a page with no other one takes no part in any group. With several pages nothing is read
  // ahead for it and the pass is not asked about it, so that it takes none of the pass's input: here a finding
  // longer than a page, and one that is alone in its severity.
  const unpaired = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C', 'high', { evidence: 'e'.repeat(12000) }), placed('F-4', 'D', 'medium')];
  assert.deepEqual(pairable(unpaired).map(f => f.id), ['F-1', 'F-2']);
  const lone = await placedSetup(t, unpaired);
  const fetched = [], asked = [];
  const pair = stages(async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [{ findingIds: ['F-1', 'F-2'] }] }) : groupwise(payload));
  const paired = await prepareComments(lone.review, lone.store, async (payload, handler) => {
    if (payload.commentWork.kind === 'group') asked.push([...fetched], payload.findings.map(f => f.id));
    return pair.invoke(payload, handler);
  }, { fetchSource: async path => { fetched.push(path); return 'line one\nline two\nline three\n'; }, parallel: 1 });
  assert.deepEqual(asked, [['/src/A.java', '/src/B.java'], ['F-1', 'F-2']]);
  assert.deepEqual(paired.comments.map(c => c.findingIds ?? c.findingId), [['F-1', 'F-2'], 'F-3', 'F-4']);
});

test('the files of possible repeats are read a few at a time before the pages, never all at once', async t => {
  const files = Array.from({ length: 9 }, (_, i) => `F${i}`);
  const findings = files.map((file, i) => placed(`F-${i + 1}`, file));
  for (const parallel of [1, 2, 3]) {
    const { review, store } = await placedSetup(t, findings);
    let reading = 0, most = 0;
    const read = [];
    const fetchSource = async path => { read.push(path); most = Math.max(most, ++reading); await sleep(5); reading--; return 'line one\nline two\nline three\n'; };
    const { invoke } = stages(async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [] }) : groupwise(payload));
    await prepareComments(review, store, invoke, { fetchSource, parallel });
    assert.equal(most, parallel, `at most ${parallel} read(s) under way`);
    assert.deepEqual(read, files.map(file => `/src/${file}.java`), 'Each file once, in the order of the findings.');
  }
});

test('a person\'s adjustments reach the planner only when there are some; the planning input is otherwise unchanged', async t => {
  const { review, store } = await setup(t, [finding('F-1'), finding('F-2'), finding('F-3', 'low')]);
  const answer = async payload => JSON.stringify({ status: 'READY',
    comments: payload.findings.filter(f => f.severity !== 'low').map(f => comment(f.id)),
    skipped: payload.findings.filter(f => f.severity === 'low').map(f => ({ findingId: f.id, cause: 'low-severity', reason: 'Low.' })),
    ...(payload.commentWork.allowSummary ? { summary: 'Purpose.' } : {}) });
  const plain = stages(answer);
  const before = await prepareComments(review, store, plain.invoke);
  assert.ok(plain.payloads.every(payload => !Object.hasOwn(payload, 'adjustments')), 'Without adjustments the input has no new field.');
  // An emptied record, as --reset leaves it, plans exactly as none.
  const emptied = stages(answer);
  const again = await prepareComments({ ...review, adjustments: { excluded: [], severity: {}, changes: [] } }, store, emptied.invoke);
  assert.deepEqual(emptied.payloads.map(payload => Object.keys(payload)), plain.payloads.map(payload => Object.keys(payload)));
  assert.deepEqual(emptied.payloads.map(payload => payload.findings), plain.payloads.map(payload => payload.findings));
  assert.deepEqual(again, before);
  const adjusted = stages(answer);
  const plan = await prepareComments({ ...review, adjustments: { excluded: ['F-1'], severity: { 'F-2': 'low', 'F-3': 'medium' } } }, store, adjusted.invoke);
  const [payload] = adjusted.payloads;
  assert.deepEqual(payload.findings.map(f => [f.id, f.severity]), [['F-2', 'low'], ['F-3', 'medium']]);
  assert.deepEqual(payload.adjustments.excludedFindings, ['F-1']);
  assert.deepEqual(payload.adjustments.severityChanges, [{ id: 'F-2', from: 'high', to: 'low' }, { id: 'F-3', from: 'low', to: 'medium' }]);
  assert.deepEqual(plan.comments.map(c => [c.findingId, c.severity]), [['F-3', 'medium']], 'A raised low finding gets an inline comment; a lowered one stays in the summary.');
  assert.match(plan.comments[0].content, /^🟡 medium: F-3 loses state/);
  assert.deepEqual(plan.skipped.map(s => s.findingId), ['F-2']);
  assert.doesNotMatch(plan.summary.content, /F-1/);
  assert.match(plan.summary.content, /high: 0 · medium: 1 · low: 1/);
});

test('an excluded finding is no repeat candidate; the other one is planned on its own', async t => {
  const { review, store } = await placedSetup(t, [placed('F-1', 'A'), placed('F-2', 'B')]);
  const plain = stages(async payload => groupwise(payload));
  await prepareComments(review, store, plain.invoke, { fetchSource: sourceOf });
  assert.deepEqual(plain.payloads[0].repeatCandidates, [['F-1', 'F-2']]);
  const adjusted = stages(async payload => groupwise(payload));
  const plan = await prepareComments({ ...review, adjustments: { excluded: ['F-1'], severity: {} } }, store, adjusted.invoke, { fetchSource: sourceOf });
  assert.equal(Object.hasOwn(adjusted.payloads[0], 'repeatCandidates'), false);
  assert.deepEqual(adjusted.payloads[0].findings.map(f => f.id), ['F-2']);
  // F-2 is commented on alone; F-1 is in neither list.
  assert.deepEqual([...plan.comments, ...plan.skipped].map(item => item.findingId), ['F-2']);
  assert.equal(plan.comments[0].findingIds, undefined);
  assert.doesNotMatch(plan.summary.content, /F-1\b/);
});

// The same markers with other text, as after a person changed a severity in another review of this commit.
const withOtherText = review => ({ ...review, publication: new Map(), plan: { ...review.plan,
  summary: { ...review.plan.summary, content: review.plan.summary.content.replace('high: 2', 'high: 1 · medium: 1') },
  comments: review.plan.comments.map((item, index) => index ? item : { ...item, content: item.content.replace('🔴 high:', '🟡 medium:') }) } });
test('items the PR already has are skipped as always; with `compare` those with other text are marked and other comments counted', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  assert.equal((await publishPlan({ run, review, azure: api, attempts })).status, 'POSTED');
  const writes = azure.callsTo('createThread').length;
  const plain = withOtherText(review);
  const skipped = await publishPlan({ run, review: plain, azure: api, attempts });
  assert.equal(skipped.status, 'POSTED');
  assert.ok([...plain.publication.values()].every(entry => entry.state === 'ALREADY_PRESENT' && !Object.hasOwn(entry, 'earlierText')));
  assert.equal(Object.hasOwn(skipped, 'otherComments'), false, 'Without `compare` the result is as before.');
  const compared = withOtherText(review);
  const result = await publishPlan({ run, review: compared, azure: api, attempts, compare: true });
  assert.equal(result.status, 'POSTED');
  assert.equal(azure.callsTo('createThread').length, writes, 'Nothing is posted again or replaced.');
  const entries = publicationEntries(compared);
  assert.ok(entries.every(entry => entry.state === 'ALREADY_PRESENT'));
  assert.deepEqual(entries.filter(entry => entry.earlierText).map(entry => entry.kind === 'summary' ? 'summary' : entry.findingId), ['summary', 'F-1']);
  assert.equal(result.otherComments, 0);
  // A plan without one of the comments leaves that comment on the PR, counted as another one.
  const smaller = { ...review, publication: new Map(), plan: { ...review.plan, comments: review.plan.comments.slice(1) } };
  assert.equal((await publishPlan({ run, review: smaller, azure: api, attempts, compare: true })).otherComments, 1);
});

test('an earlier comment that only the read-back lists is marked as keeping its earlier text', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const { api, run, attempts } = publisher(azure);
  assert.equal((await publishPlan({ run, review, azure: api, attempts })).status, 'POSTED');
  const writes = azure.callsTo('createThread').length;
  // Another review of this commit with other text on the same lines; the first thread list lags behind.
  const changed = withOtherText(review);
  let listings = 0;
  azure.state.fail.threads = () => listings++ ? undefined : { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: [], count: 0 }) };
  const result = await publishPlan({ run, review: changed, azure: api, attempts, compare: true });
  assert.equal(result.status, 'POSTED');
  assert.equal(azure.callsTo('createThread').length, writes, 'The earlier creates are not sent again.');
  const entries = publicationEntries(changed);
  assert.ok(entries.every(entry => entry.state === 'VERIFIED' && entry.earlierAttempt));
  assert.deepEqual(entries.filter(entry => entry.earlierText).map(entry => entry.kind === 'summary' ? 'summary' : entry.findingId), ['summary', 'F-1']);
});

test('without a local record, a refused write whose marker the read-back finds is compared too', async t => {
  const azure = fakeAzure();
  const { review } = await plannedReview(t, azure);
  const first = publisher(azure);
  assert.equal((await publishPlan({ run: first.run, review, azure: first.api, attempts: first.attempts })).status, 'POSTED');
  const threads = azure.state.threads.length;
  // Another machine: no publication record of its own. Its first thread list lags, and Azure DevOps refuses the writes.
  const other = publisher(azure);
  const changed = withOtherText(review);
  let listings = 0;
  azure.state.fail.threads = () => listings++ ? undefined : { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: [], count: 0 }) };
  azure.state.fail.createThread = () => azureError(403, 'AccessDeniedException', 'Fixture writes denied.');
  await publishPlan({ run: other.run, review: changed, azure: other.api, attempts: other.attempts, compare: true });
  assert.equal(azure.state.threads.length, threads, 'Nothing was written.');
  const entries = publicationEntries(changed);
  assert.ok(entries.every(entry => entry.state === 'VERIFIED'), 'The read-back finds every marker, as before.');
  assert.deepEqual(entries.filter(entry => entry.earlierText).map(entry => entry.kind === 'summary' ? 'summary' : entry.findingId), ['summary', 'F-1']);
});

// The rows are kept under HOST_READ_LINE_CHARACTERS, where the native read of earlier hosts cut a line and said so at
// its end (`hostRead` below); a model reads the pages of a private value with that tool, one row per line.
test('the rows of a private value\'s pages come back whole through the host\'s read, and together they are the value', async t => {
  const { store } = await privateStore(t);
  const hostRead = line => line.length <= HOST_READ_LINE_CHARACTERS ? line : `${line.slice(0, HOST_READ_LINE_CHARACTERS)}... (line truncated to ${HOST_READ_LINE_CHARACTERS} chars)`;
  const texts = {
    prose: Array.from({ length: 60 }, (_, i) => `Paragraph ${i}: the "retry budget" check moves before the cache lookup; see /src/file-0.ts.`).join('\n'),
    code: Array.from({ length: 400 }, (_, i) => `  const value${i} = compute(input${i}, options) // step ${i}`).join('\n'),
    oneLine: 'x'.repeat(12000),
    quotes: '"\\'.repeat(4000),
    control: '\u0000\u0001\u001f'.repeat(1500),
    pairs: '中文說明與🙂表情'.repeat(700),
  };
  for (const [name, text] of Object.entries(texts)) {
    for (const [reference, written] of [[await store.put(text), text], [await store.object({ value: text, list: [text.slice(0, 5000)] }), JSON.stringify({ value: text, list: [text.slice(0, 5000)] }, null, 2)]]) {
      // The pages as the put left them: this version's own file, which is one layout for one text.
      const content = await readFile(reference.pages, 'utf8');
      assert.ok(reference.pages.endsWith('.rows.jsonl'), name);
      assert.equal(content, writtenPages(written), name);
      // The same rows are there under the name an earlier version hands out, as one file.
      if (HARD_LINKS) assert.deepEqual([await readFile(earlierPages(reference), 'utf8'), await inode(earlierPages(reference))], [content, await inode(reference.pages)], name);
      assert.equal(await store.read(reference), written, name);
      const lines = content.split('\n');
      assert.equal(lines.pop(), '', name);
      assert.ok(lines.length > 1, `${name}: more than one row`);
      const rows = lines.map(line => { assert.ok(line.length <= ROW_CHARACTERS, `${name}: a row of ${line.length} characters`); return JSON.parse(hostRead(line)); });
      assert.equal(rows.map(row => row.text).join(''), written, `${name}: the rows are the value`);
      rows.forEach((row, index) => {
        assert.deepEqual([row.start, row.end - row.start], [index ? rows[index - 1].end : 0, row.text.length], `${name}: row ${index} continues the one before`);
        assert.doesNotMatch(row.text, /[\uD800-\uDBFF]$/, `${name}: no surrogate pair is split`);
      });
    }
  }
  // An empty value has no row, and its pages file is empty: a line break alone would be a row of nothing, which
  // a reader that takes each line for JSON cannot read.
  assert.deepEqual([pageRows(''), writtenPages('')], [[], '']);
  const nothing = await store.put('');
  assert.deepEqual([await readFile(nothing.file, 'utf8'), await readFile(nothing.pages, 'utf8'), nothing.characters, await store.handed(nothing), await store.read(nothing)], ['', '', 0, nothing, '']);
  assert.ok(ROW_CHARACTERS < HOST_READ_LINE_CHARACTERS, 'A row is shorter than what the host\'s read returns of a line.');
  assert.deepEqual(pageRows('abc').map(row => JSON.parse(row)), [{ start: 0, end: 3, text: 'abc' }]);
  assert.equal(writtenPages('abc'), '{"start":0,"end":3,"text":"abc"}\n');
  // A row ends at a line break where one lies in its second half.
  const broken = pageRows(`${'a'.repeat(1200)}\n${'b'.repeat(1200)}`).map(row => JSON.parse(row));
  assert.deepEqual(broken.map(row => [row.start, row.end]), [[0, 1201], [1201, 2401]]);
  // One name, one layout: a model reads a pages file by itself, row by row, and a file that is complete is never
  // written again in another layout. A change that makes other rows of these texts (the length of a row, what
  // the host's read returns of a line, where a row ends) needs another name for the pages it writes (`PAGES`
  // in comment-data.mjs), and then this digest is that layout's.
  assert.equal(createHash('sha256').update(Object.values(texts).map(writtenPages).join('')).digest('hex'), '75a1ee1de340a33b1cee0405c36587c5ec903a5fe46f8f0dac3fde1fdad05bbc',
    'The rows of a `.rows.jsonl` file are no longer what this version wrote: give the pages of another layout another name.');
});

// As 0.5.0 and earlier wrote a pages file, under their name for it: the rows of `textPages(text, 3000)`, which
// is that version's function still (up to 3,000 characters of text, ending at a line break in a row's second
// half, never inside a surrogate pair).
const earlierRows = text => textPages(text, 3000).map(({ start, end, text: row }) => JSON.stringify({ start, end, text: row })).join('\n') + '\n';
const earlierPages = reference => `${reference.file}.pages.jsonl`;
test('the pages of an earlier version in these tests are what that version wrote', () => {
  // A row ends at a line break in its second half, and a surrogate pair is never split: the boundaries of 0.5.0.
  const lines = Array.from({ length: 300 }, (_, i) => `line ${i} of a tool output that a review saved`).join('\n');
  const rows = text => earlierRows(text).trimEnd().split('\n').map(row => JSON.parse(row));
  assert.deepEqual(rows(lines).slice(0, 2).map(row => [row.start, row.end]), [[0, 2960], [2960, 5916]]);
  assert.ok(rows(lines).every(row => row.end === lines.length || row.text.endsWith('\n')));
  const pairs = `${'a'.repeat(2999)}🙂${'b'.repeat(10)}`;
  assert.deepEqual(rows(pairs).map(row => [row.start, row.end]), [[0, 2999], [2999, 3011]]);
  assert.equal(rows('x'.repeat(7000)).map(row => row.text.length).join(), '3000,3000,1000');
});
// A reference as a review that 0.5.0 saved holds it: it names that version's pages.
const savedEarlier = reference => ({ ...reference, pages: earlierPages(reference) });
const inode = async path => (await stat(path)).ino;
// Whether the file system these tests write to has hard links. A value's rows are left under the earlier name as
// one, and the tests that look at that name need them; without them the store works all the same, which a test
// of its own shows with a link that fails.
const HARD_LINKS = await (async () => {
  const directory = await mkdtemp(join(tmpdir(), 'azpr-links-'));
  try { await writeFile(join(directory, 'a'), ''); await fileSystem.link(join(directory, 'a'), join(directory, 'b')); return true; }
  catch { return false; }
  finally { await rm(directory, { recursive: true, force: true }); }
})();
const linked = HARD_LINKS ? {} : { skip: 'This file system has no hard links.' };
// A file as something else left it, or gone (`null`): a file of its own, since a put leaves a value's rows under
// two names that are one file, and what is written into one of them would be in the other.
const leave = async (path, content) => { await rm(path, { force: true, recursive: true }); if (content !== null) await writeFile(path, content); };

test('this version\'s pages are a file of their own name and one layout; a value is made ready when it is handed out, and what an earlier version wrote is left as it is', linked, async t => {
  const { directory, store: first } = await privateStore(t);
  const text = Array.from({ length: 300 }, (_, i) => `line ${i} of a tool output that a review saved`).join('\n');
  const right = async (reference, value) => assert.deepEqual([await readFile(reference.file, 'utf8'), await readFile(`${reference.file}.rows.jsonl`, 'utf8')], [value, writtenPages(value)]);
  // A value as 0.5.0 saved it: its object, and pages with rows that the read of earlier hosts cut. No pages of this version.
  const put = await first.put(text), saved = savedEarlier(put);
  await rm(put.pages);
  await leave(saved.pages, earlierRows(text));
  assert.ok((await readFile(saved.pages, 'utf8')).split('\n').some(row => row.length > HOST_READ_LINE_CHARACTERS), 'The earlier rows are longer than this version\'s rows may be.');
  // Pages of this version in every state a writer that was cut off, or anything else, can leave them in.
  const values = Object.fromEntries(['missing', 'empty', 'cut in a row', 'cut after a row', 'another text', 'no rows', 'a row that says its text twice', 'rows of another length'].map(name => [name, `${name}: ${'v'.repeat(4000)}`]));
  const stored = {};
  for (const [name, value] of Object.entries(values)) stored[name] = await first.put(value);
  const written = async name => readFile(stored[name].pages, 'utf8');
  await rm(stored.missing.pages);
  await leave(stored.empty.pages, '');
  await leave(stored['cut in a row'].pages, (await written('cut in a row')).slice(0, 2500));
  await leave(stored['cut after a row'].pages, `${(await written('cut after a row')).split('\n')[0]}\n`);
  await leave(stored['another text'].pages, (await written('another text')).replace('another text', 'another TEXT'));
  await leave(stored['no rows'].pages, 'left by something else\n');
  await leave(stored['a row that says its text twice'].pages, (await written('a row that says its text twice')).replace('"text":', '"text":"something else","text":'));
  await leave(stored['rows of another length'].pages, earlierRows(values['rows of another length']));
  // Opening the store looks at nothing and changes nothing: a value is made ready when it is handed out. Only
  // the directory is looked at, not what it holds: a store whose values cannot be listed is opened like any
  // other (an administrator lists every directory, so there is nothing to see as one), and one without its
  // directory is not.
  if (process.getuid?.() !== 0) {
    await chmod(join(first.directory, 'objects'), 0o300);
    await assert.rejects(readdir(join(first.directory, 'objects')), { code: 'EACCES' });
    assert.equal(await (await createCommentData({ directory: first.directory })).read(put), text);
    await chmod(join(first.directory, 'objects'), 0o700);
  }
  await assert.rejects(createCommentData({ directory: join(directory, 'nowhere') }), { code: 'ENOENT' });
  await writeFile(join(directory, 'objects'), 'a file where a store would have its values');
  await assert.rejects(createCommentData({ directory }), { code: 'ENOTDIR' });
  await rm(join(directory, 'objects'));
  const reopened = await createCommentData({ directory: first.directory });
  await assert.rejects(readFile(put.pages), { code: 'ENOENT' });
  await assert.rejects(readFile(stored.missing.pages), { code: 'ENOENT' });
  // The reference that 0.5.0 saved is handed out with this version's pages, which are written for it. The
  // earlier pages are left as they are: a process of that version may be reading them.
  const earlier = await readFile(saved.pages, 'utf8'), earlierFile = await inode(saved.pages);
  assert.deepEqual(await reopened.handed(saved), put, 'The reference that is handed out names the pages of this version.');
  await right(put, text);
  assert.deepEqual([await readFile(saved.pages, 'utf8'), await inode(saved.pages)], [earlier, earlierFile]);
  assert.equal(await reopened.read(saved), text, 'The reference a saved review holds still names the object.');
  // Pages of this version that are not what it writes are written again, each time the value is handed out;
  // pages that are right are not touched, so that their layout never changes under a model that reads them.
  for (const [name, value] of Object.entries(values)) {
    assert.deepEqual(await reopened.handed(stored[name]), stored[name], name);
    await right(stored[name], value);
    const file = await inode(stored[name].pages);
    assert.equal(await reopened.holds(stored[name]), true, name);
    assert.equal(await inode(stored[name].pages), file, `${name}: pages that are right are left as they are`);
  }
  await leave(stored.empty.pages, '');
  assert.equal(await reopened.holds(stored.empty), true);
  await right(stored.empty, values.empty);
  assert.deepEqual((await readdir(first.directory)).sort(), ['.gitignore', 'objects'], 'The store holds no mark of its own.');
  // Pages that cannot be read are no pages: with a sound object they are replaced, when the value is handed out
  // and when it is put.
  const locked = `locked ${'k'.repeat(5000)}`, lock = await reopened.put(locked);
  if (process.getuid?.() !== 0) {
    for (const hand of [() => reopened.holds(lock), () => reopened.put(locked)]) {
      await chmod(lock.pages, 0o000);
      await assert.rejects(readFile(lock.pages, 'utf8'), { code: 'EACCES' });
      assert.ok(await hand());
      await right(lock, locked);
      assert.equal((await stat(lock.pages)).mode & 0o777, 0o600);
    }
  }
  // The same when a value is put that another writer has written: an earlier version with its pages, a writer
  // cut off in the object or in the pages, an object that is something else. The text in hand is the value, the
  // files are right as the put leaves them, before anything is read through the store, and what the earlier
  // version wrote under its own name stays. Where there is nothing of that name, the put leaves these rows
  // under it too, as the same file: an earlier version that opens the store hands that name out for every
  // object it finds, and writes no pages for them.
  const late = (name, object, rows, old) => ({ value: `${name} ${'q'.repeat(7000)}`, object, rows, old });
  for (const [name, { value, object, rows, old }] of Object.entries({
    'an earlier version': late('an earlier version', v => v, null, earlierRows),
    'cut off in the object': late('cut off in the object', v => v.slice(0, 3000), null, null),
    'cut off in the pages': late('cut off in the pages', v => v, v => writtenPages(v).slice(0, 1000), null),
    'an object that is something else': late('an object that is something else', () => 'not the value', () => `${JSON.stringify({ start: 0, end: 5, text: 'other' })}\n`, v => earlierRows(v).slice(0, 900)),
  })) {
    const file = join(first.directory, 'objects', `${createHash('sha256').update(value).digest('hex')}.txt`);
    await writeFile(file, object(value));
    if (rows) await writeFile(`${file}.rows.jsonl`, rows(value));
    if (old) await writeFile(`${file}.pages.jsonl`, old(value));
    const earlierFile = old ? await inode(`${file}.pages.jsonl`) : undefined;
    const again = await reopened.put(value);
    assert.deepEqual([again.file, again.pages], [file, `${file}.rows.jsonl`], name);
    await right(again, value);
    if (old) assert.deepEqual([await readFile(`${file}.pages.jsonl`, 'utf8'), await inode(`${file}.pages.jsonl`)], [old(value), earlierFile], `${name}: the earlier pages are left as they are`);
    else assert.deepEqual([await readFile(`${file}.pages.jsonl`, 'utf8'), await inode(`${file}.pages.jsonl`)], [writtenPages(value), await inode(again.pages)], `${name}: these rows are there under the earlier name too`);
    assert.equal(await reopened.read(again), value, name);
  }
  // Nor does a put say anything of a later one: a value this very store put before is looked at again when it is
  // put again, since its files may have been damaged since.
  const twice = `put twice ${'t'.repeat(6000)}`, once = await reopened.put(twice);
  await leave(once.file, twice.slice(0, 100));
  await leave(once.pages, earlierRows(twice));
  assert.deepEqual(await reopened.put(twice), once);
  await right(once, twice);
  // Two puts of one value at once are one, and each gets the reference: the files are written once (the rows
  // and the object), not once for each put.
  let writes = 0, both;
  const restore = replaced(t, fileSystem, 'writeFile', writing => (...given) => { writes++; return writing(...given); });
  try { both = await Promise.all([reopened.put(`${twice}!`), reopened.put(`${twice}!`)]); } finally { restore(); }
  assert.deepEqual([both[0], writes], [both[1], 2]);
  await right(both[0], `${twice}!`);
  assert.deepEqual((await readdir(join(first.directory, 'objects'))).filter(name => name.endsWith('.tmp')), [], 'No working file is left.');
});

test('a store this version wrote is one an earlier version can use: every object it finds there has pages of the name it hands out, which are there before the object is', linked, async t => {
  const { store } = await privateStore(t);
  const texts = [`report ${'r'.repeat(9000)}`, Array.from({ length: 200 }, (_, i) => `line ${i} "quoted" \\ and more`).join('\n'), ''];
  await store.put(texts[0]); await store.object({ list: texts[1] }); await store.put(texts[2]);
  // As 0.5.0 opens a store and puts a value that is there: it lists the objects, writes nothing for one it
  // found, and hands out the pages of its own name. After going back to that version, a review that this one
  // saved is planned with them.
  const found = (await readdir(join(store.directory, 'objects'))).filter(name => /^[a-f0-9]{64}\.txt$/.test(name));
  assert.equal(found.length, 3);
  for (const name of found) {
    const file = join(store.directory, 'objects', name), lines = (await readFile(`${file}.pages.jsonl`, 'utf8')).split('\n');
    assert.equal(lines.pop(), '');
    assert.equal(lines.filter(Boolean).map(row => JSON.parse(row).text).join(''), await readFile(file, 'utf8'), 'The pages an earlier version hands out are the object, whole.');
  }
  // The pages are there before the object is: whoever finds an object finds its pages. A put that cannot write
  // its object (a directory stands where it belongs) has written them, under both names.
  const blocked = `blocked ${'b'.repeat(4000)}`, file = join(store.directory, 'objects', `${createHash('sha256').update(blocked).digest('hex')}.txt`);
  await mkdir(file);
  await writeFile(join(file, 'in the way'), '');
  await assert.rejects(store.put(blocked));
  assert.deepEqual([await readFile(`${file}.rows.jsonl`, 'utf8'), await readFile(`${file}.pages.jsonl`, 'utf8')], [writtenPages(blocked), writtenPages(blocked)]);
  await rm(file, { recursive: true });
  assert.equal(await store.read(await store.put(blocked)), blocked);
  // What stands under the earlier name is never replaced, whatever it is, and a value is ready without it:
  // this version reads its own pages.
  const other = `something else under the earlier name ${'s'.repeat(4000)}`, place = join(store.directory, 'objects', `${createHash('sha256').update(other).digest('hex')}.txt`);
  await mkdir(`${place}.pages.jsonl`);
  const reference = await store.put(other);
  assert.deepEqual([await readFile(reference.pages, 'utf8'), await store.read(reference), await store.handed(reference), (await stat(`${place}.pages.jsonl`)).isDirectory()], [writtenPages(other), other, reference, true]);
});

test('where no link can be made a value is ready all the same, and nothing is left under the earlier name', async t => {
  // A file system without hard links (the link is refused as not supported). This version reads its own pages,
  // so nothing of a review is lost; going back to an earlier version is then not provided for.
  const { store } = await privateStore(t);
  let refused = 0;
  replaced(t, fileSystem, 'link', () => async () => { refused++; throw Object.assign(new Error('operation not supported'), { code: 'EOPNOTSUPP' }); });
  const value = `no hard links here ${'n'.repeat(5000)}`, reference = await store.put(value);
  const files = async () => [await readFile(reference.file, 'utf8'), await readFile(reference.pages, 'utf8'), await readFile(earlierPages(reference), 'utf8').catch(error => error.code)];
  assert.deepEqual([await files(), refused > 0], [[value, writtenPages(value), 'ENOENT'], true]);
  assert.deepEqual([await store.handed(reference), await store.holds(reference), await store.read(reference)], [reference, true, value]);
  // An object that is gone is written again from the pages, and the value is handed out, as with links.
  await rm(reference.file);
  assert.equal(await store.read(reference), value);
  assert.deepEqual(await files(), [value, writtenPages(value), 'ENOENT']);
  await rm(reference.file);
  await leave(reference.pages, writtenPages(value).slice(0, -1));
  assert.deepEqual(await store.handed(reference), reference);
  assert.deepEqual(await files(), [value, writtenPages(value), 'ENOENT']);
});

test('an object is what its name says by its bytes; one that is damaged or gone is written again from complete pages, and a value that cannot be made ready is not handed out', linked, async t => {
  const { directory, store: first } = await privateStore(t);
  const sound = await first.put('x'.repeat(5000)), damaged = await first.put('z'.repeat(9000));
  const fresh = await readFile(damaged.pages, 'utf8');
  const store = await createCommentData({ directory: first.directory });
  const whole = async (reference, value) => {
    assert.deepEqual([await store.handed(reference), await store.holds(reference), await store.read(reference), await readFile(reference.file, 'utf8'), await readFile(reference.pages, 'utf8')],
      [reference, true, value, value, writtenPages(value)]);
  };
  const lost = async (reference, name) => {
    assert.deepEqual([await store.handed(reference), await store.holds(reference)], [undefined, false], name);
    await assert.rejects(store.read(reference), /Private comment data changed; no plan was accepted\./, name);
  };
  // An object that lost its end and has no pages: a write that was cut off, or another process that still writes.
  // Nothing is derived from it and the store does not hand its reference out; the other values are not held back
  // for it; and putting its value writes it again.
  await leave(damaged.file, 'z'.repeat(4000));
  await rm(damaged.pages);
  await rm(earlierPages(damaged));
  await lost(damaged, 'cut off, without pages');
  await assert.rejects(readFile(damaged.pages), { code: 'ENOENT' });
  await assert.rejects(readFile(earlierPages(damaged)), { code: 'ENOENT' });
  await whole(sound, 'x'.repeat(5000));
  assert.deepEqual(await store.put('z'.repeat(9000)), damaged);
  await whole(damaged, 'z'.repeat(9000));
  // The object damaged or gone, its pages complete: they hold the value, whether they are this version's, an
  // earlier version's under its own name, or lack only their last line end, and the object is written again
  // from them.
  for (const [name, rows, old] of [['pages of this version', fresh, null], ['pages of an earlier version', null, earlierRows('z'.repeat(9000))], ['both', fresh, earlierRows('z'.repeat(9000))],
    ['without the last line end', fresh.slice(0, -1), null], ['an earlier version\'s without the last line end', null, earlierRows('z'.repeat(9000)).slice(0, -1)]]) {
    for (const object of ['z'.repeat(4000), null]) {
      await leave(damaged.file, object);
      await leave(damaged.pages, rows);
      await leave(earlierPages(damaged), old);
      // The value itself is read from them, and the object is written again as a put writes one: after its
      // pages, which are there under both names, so that whoever finds the object finds them. The earlier
      // pages are left as they are, and where there were none these rows are there under that name.
      const left = async () => [await readFile(damaged.file, 'utf8'), await readFile(damaged.pages, 'utf8'), await readFile(earlierPages(damaged), 'utf8')];
      assert.equal(await store.read(savedEarlier(damaged)), 'z'.repeat(9000), name);
      assert.deepEqual(await left(), ['z'.repeat(9000), fresh, old ?? fresh], name);
      await whole(damaged, 'z'.repeat(9000));
      assert.deepEqual(await left(), ['z'.repeat(9000), fresh, old ?? fresh], name);
    }
  }
  // The pages come first then too: where the object cannot be written again (a directory stands where it
  // belongs), they have been written, and the value is not given out.
  await leave(damaged.file, null);
  await mkdir(damaged.file);
  await writeFile(join(damaged.file, 'in the way'), '');
  await leave(damaged.pages, null);
  await leave(earlierPages(damaged), earlierRows('z'.repeat(9000)));
  await lost(damaged, 'an object that cannot be written again');
  assert.equal(await readFile(damaged.pages, 'utf8'), fresh);
  await rm(damaged.file, { recursive: true });
  await whole(damaged, 'z'.repeat(9000));
  // Handing out a value whose object had to be written again settles its pages once: they are read for the
  // value, and once more to see that they are right, not a third time.
  await leave(damaged.file, null);
  let looks = 0;
  const restore = replaced(t, fileSystem, 'readFile', reading => (path, ...rest) => { if (path === damaged.pages) looks++; return reading(path, ...rest); });
  try { assert.deepEqual(await store.handed(damaged), damaged); } finally { restore(); }
  assert.deepEqual([looks, await readFile(damaged.file, 'utf8')], [2, 'z'.repeat(9000)]);
  // A sound object is read as it is: no pages are looked at or written for it.
  await leave(damaged.pages, null);
  await leave(earlierPages(damaged), null);
  assert.equal(await store.read(damaged), 'z'.repeat(9000));
  await assert.rejects(readFile(damaged.pages), { code: 'ENOENT' });
  await assert.rejects(readFile(earlierPages(damaged)), { code: 'ENOENT' });
  await whole(damaged, 'z'.repeat(9000));
  await rm(earlierPages(damaged), { force: true });
  // Pages are what this version writes by their bytes, like an object: a file that only decodes to those rows
  // (a byte that is no character where the text has U+FFFD) is not them, and is written again.
  const marked = await store.put(`a replacement character \uFFFD in the text ${'u'.repeat(3000)}`);
  const rightRows = await readFile(marked.pages), at = rightRows.indexOf(Buffer.from('\uFFFD'));
  assert.ok(at > 0);
  await leave(marked.pages, Buffer.concat([rightRows.subarray(0, at), Buffer.from([0xff]), rightRows.subarray(at + 3)]));
  assert.equal(await readFile(marked.pages, 'utf8'), rightRows.toString('utf8'), 'Decoded, the damaged pages read like the right ones.');
  assert.equal(await store.holds(marked), true);
  assert.deepEqual(await readFile(marked.pages), rightRows);
  // An object is what its name says by its bytes: a write that was cut off inside its last character decodes to
  // the same text, and is not the object.
  const ending = await store.put(`${'e'.repeat(3000)}�`);
  const bytes = await readFile(ending.file);
  await writeFile(ending.file, bytes.subarray(0, bytes.length - 1));
  assert.equal(await readFile(ending.file, 'utf8'), `${'e'.repeat(3000)}�`, 'Decoded, the cut object reads like the whole one.');
  assert.equal(await store.holds(ending), true);
  assert.deepEqual(await readFile(ending.file), bytes, 'It was told apart by its bytes, and written again from its pages.');
  // Object and pages both cut: the value cannot be made ready, with pages of this version or of an earlier one.
  // It is not handed out, nothing of it is changed, and the store goes on with its other values.
  for (const [rows, old] of [[fresh.slice(0, 3000), null], [null, earlierRows('z'.repeat(9000)).slice(0, 7000)], [fresh.slice(0, 3000), earlierRows('z'.repeat(9000)).slice(0, 7000)]]) {
    await leave(damaged.file, 'z'.repeat(4000));
    await leave(damaged.pages, rows);
    await leave(earlierPages(damaged), old);
    await lost(damaged, 'both cut');
    assert.equal(await readFile(damaged.file, 'utf8'), 'z'.repeat(4000), 'What is there is left.');
    if (rows !== null) assert.equal(await readFile(damaged.pages, 'utf8'), rows, 'What is there is left.');
    await whole(sound, 'x'.repeat(5000));
  }
  await rm(earlierPages(damaged), { force: true });
  // The pages of a sound object cannot be written (a directory stands where they belong): the value is not
  // handed to a model, which could not read its pages, while the value itself can still be read. Once the
  // obstacle is gone it is ready again: another look finds it so.
  await leave(damaged.file, 'z'.repeat(9000));
  await leave(damaged.pages, null);
  await mkdir(damaged.pages);
  await writeFile(join(damaged.pages, 'in the way'), '');
  assert.deepEqual([await store.handed(damaged), await store.holds(damaged), await store.read(damaged)], [undefined, false, 'z'.repeat(9000)]);
  await rm(damaged.pages, { recursive: true });
  await whole(damaged, 'z'.repeat(9000));
  assert.deepEqual((await readdir(join(first.directory, 'objects'))).filter(name => name.endsWith('.tmp')), [], 'No working file is left.');
  // Only a reference to this store's own values is looked at: another store's, a path of someone's choosing, a
  // name that is no digest and pages of another name are not. One that names an earlier version's pages is.
  const elsewhere = await (await createCommentData({ root: directory })).put('x'.repeat(5000));
  for (const reference of [elsewhere, { ...sound, file: join(directory, 'somewhere', 'else.txt') }, { ...sound, sha256: '../x', file: join(first.directory, 'objects', '../x.txt') }, { ...sound, pages: join(directory, 'other.jsonl') },
    { ...sound, pages: `${sound.file}.other.jsonl` }, null]) {
    assert.deepEqual([await store.handed(reference), await store.holds(reference)], [undefined, false]);
    await assert.rejects(store.read(reference), /Unknown private comment data reference\./);
  }
  assert.deepEqual([await store.handed(savedEarlier(sound)), await store.handed({ ...sound, pages: undefined })], [sound, sound]);
});

test('a value is stored as the text a file can hold; a saved review\'s observations are listed as they are handed out, a few values at a time; and a run puts a value once', linked, async t => {
  const { directory, store } = await privateStore(t);
  // A lone surrogate cannot be written as UTF-8: the object would hold U+FFFD in its place and the pages the
  // surrogate itself. The value is the text the object holds, in both.
  const given = `tool output with half a pair \uD83D and more ${'m'.repeat(2500)}`, kept = given.replace('\uD83D', '�');
  const reference = await store.put(given);
  // The files as the put left them.
  assert.deepEqual([await readFile(reference.pages, 'utf8'), await readFile(reference.file, 'utf8'), await store.read(reference), reference.characters], [writtenPages(kept), kept, kept, kept.length]);
  assert.deepEqual(await store.put(kept), reference, 'Both texts are one value.');
  const reopened = await createCommentData({ directory: store.directory });
  // What the planner is listed as evidence it may read: the observations of the review whose saved references
  // the store can hand out when the list is made, each as it is handed out, with the pages of this version. One
  // that 0.5.0 saved names that version's pages and is listed with these; one whose object and pages were cut
  // since, one whose files are gone and one of another store are left out; one whose object is gone and whose
  // pages are complete is written again and listed.
  const output = index => `observed text ${index} ${'o'.repeat(3000)}`;
  const observations = await Promise.all([0, 1, 2, 3, 4].map(index => captureObservation(reopened, 'azpr_read_file', { path: `/src/file-${index}.ts`, version: 'head' }, output(index))));
  const elsewhere = await captureObservation(await createCommentData({ root: directory }), 'azpr_read_file', { path: '/src/elsewhere.ts', version: 'head' }, output(9));
  await leave(observations[1].outputRef.file, 'cut');
  await leave(observations[1].outputRef.pages, (await readFile(observations[1].outputRef.pages, 'utf8')).slice(0, 900));
  await leave(earlierPages(observations[1].outputRef), earlierRows(output(1)).slice(0, 900));
  for (const gone of [observations[2].outputRef.file, observations[2].outputRef.pages, earlierPages(observations[2].outputRef)]) await rm(gone);
  await rm(observations[3].outputRef.file);
  const current = observations[4].outputRef;
  await rm(current.pages);
  await leave(earlierPages(current), earlierRows(output(4)));
  observations[4] = { ...observations[4], outputRef: savedEarlier(current) };
  const listed = async () => (await reopened.read(await observationIndex(reopened, [...observations, elsewhere]))).trim().split('\n').map(row => JSON.parse(row));
  const rows = await listed();
  assert.deepEqual(rows.map(row => row.arguments.path), ['/src/file-0.ts', '/src/file-3.ts', '/src/file-4.ts']);
  assert.deepEqual(rows.map(row => row.output), [observations[0].outputRef, observations[3].outputRef, current], 'Each names the pages of this version.');
  assert.deepEqual([await readFile(observations[3].outputRef.file, 'utf8'), await readFile(current.pages, 'utf8'), await readFile(earlierPages(current), 'utf8')], [output(3), writtenPages(output(4)), earlierRows(output(4))]);
  // And one that another writer has made right since is listed the next time.
  await leave(observations[1].outputRef.file, output(1));
  assert.deepEqual((await listed()).map(row => row.arguments.path), ['/src/file-0.ts', '/src/file-1.ts', '/src/file-3.ts', '/src/file-4.ts']);
  assert.equal(observations[0].key, observationKey('azpr_read_file', { path: '/src/file-0.ts', version: 'head' }, output(0)), 'An observation is known by its key before it is saved.');
  // The values of a list are looked at a few at a time, each value once however many observations name it, and
  // in their order: a large review has thousands of observations, and each is read whole to be made ready.
  const text = index => `source of file ${index}\n${'s'.repeat(400)}`;
  const sources = await Promise.all(Array.from({ length: 20 }, (_, index) => captureObservation(reopened, 'azpr_read_file', { path: `/src/anchor-${index}.ts`, version: 'c'.repeat(40) }, text(index))));
  const diffs = await Promise.all(sources.map((source, index) => captureObservation(reopened, 'azpr_read_diff', { path: `/src/anchor-${index}.ts`, version: 'c'.repeat(40) }, text(index))));
  for (const gone of [sources[5].outputRef.file, sources[5].outputRef.pages, earlierPages(sources[5].outputRef)]) await rm(gone);
  let running = 0, most = 0, wanted = true;
  const asked = [];
  const counted = method => async reference => { asked.push(reference.sha256); most = Math.max(most, ++running); try { return await reopened[method](reference); } finally { running--; } };
  const counting = { ...reopened, handed: counted('handed'), read: counted('read') };
  const both = [...sources, ...diffs], without = both.filter(item => item.input.path !== '/src/anchor-5.ts');
  const index = (await reopened.read(await observationIndex(counting, both))).trim().split('\n').map(row => JSON.parse(row));
  assert.deepEqual(index.map(row => [row.tool, row.arguments.path]), without.map(item => [item.tool, item.input.path]), 'In their order, without the ones whose value is gone.');
  assert.deepEqual([asked.length, new Set(asked).size, most], [20, 20, 8], 'Twenty values for forty observations, eight at a time.');
  // The observations a planner's comments are checked against are read the same way, and one that cannot be read
  // is left out.
  asked.length = 0; running = 0; most = 0;
  const anchored = await anchorObservations(counting, [...both, ...observations], sources.map((_, at) => ({ path: `/src/anchor-${at}.ts` })), 'c'.repeat(40));
  assert.deepEqual([asked.length, new Set(asked).size, most], [20, 20, 8]);
  assert.deepEqual(anchored.map(item => [item.tool, item.input.path, item.output === text(Number(/\d+/.exec(item.input.path)[0]))]), without.map(item => [item.tool, item.input.path, true]));
  // Where the answers are no longer wanted (the run was stopped, a planning page has failed), no further value is
  // looked at: those of the batch that is under way are, no other. An index that no page will use is neither
  // packed nor written, also where the run is stopped while its rows are made.
  const objects = async () => (await readdir(join(reopened.directory, 'objects'))).length;
  const before = await objects();
  const stopping = { ...counting, async handed(reference) { const held = await counting.handed(reference); wanted = false; return held; }, async read(reference) { const value = await counting.read(reference); wanted = false; return value; } };
  asked.length = 0;
  assert.deepEqual([await observationIndex(stopping, both, () => wanted), asked.length], [undefined, 8]);
  asked.length = 0; wanted = true;
  assert.deepEqual([(await anchorObservations(stopping, both, sources.map((_, at) => ({ path: `/src/anchor-${at}.ts` })), 'c'.repeat(40), () => wanted)).length, asked.length], [14, 8], 'The first eight values, of which one is gone: seven files, read and as a diff.');
  asked.length = 0; wanted = true;
  assert.deepEqual([await observationIndex(counting, both, () => false), asked], [undefined, []]);
  const large = { path: '/src/packed.ts', note: 'p'.repeat(3000) };
  let packs = 0;
  const packing = { ...reopened, async pack(value, size) { packs++; wanted = false; return reopened.pack(value, size); } };
  assert.equal(await observationIndex(packing, [{ ...sources[0], input: large }], () => wanted), undefined, 'Stopped while a row\'s arguments were packed.');
  assert.equal(await objects(), before + 3, 'No index was written; only the arguments that were being packed: an object and its pages, under both names.');
  // The rows are made a few at a time as well: of twenty observations whose arguments must be packed, a stop
  // while the first are packed leaves the others unpacked and unwritten.
  packs = 0; wanted = true;
  const many = without.slice(0, 20).map((item, at) => ({ ...item, input: { path: `/src/packed-${at}.ts`, note: 'p'.repeat(3000) } }));
  assert.deepEqual([await observationIndex(packing, many, () => wanted), packs, await objects()], [undefined, 8, before + 3 + 8 * 3]);
  // Where no observation can be listed the index is an empty value, not a line of nothing.
  const none = await observationIndex(reopened, [elsewhere]);
  assert.deepEqual([none.characters, await reopened.read(none), await readFile(none.pages, 'utf8')], [0, '', '']);
  // An observation whose arguments cannot be stored is left out, like one whose output cannot be handed out,
  // and the others are listed.
  const unpacked = { ...reopened, async pack(value, size) { if (value.path === '/src/packed-3.ts') throw new Error('The arguments cannot be written.'); return reopened.pack(value, size); } };
  const some = (await reopened.read(await observationIndex(unpacked, many.slice(0, 5)))).trim().split('\n').map(row => JSON.parse(row));
  assert.deepEqual(await Promise.all(some.map(async row => JSON.parse(await reopened.read(row.arguments.azprData)).path)), [0, 1, 2, 4].map(at => `/src/packed-${at}.ts`));
  // Within one run a value that the run has put is what that put made it: a second put of it is the first one's
  // reference and reads no file again, also for a value that is packed; a put that failed is tried again.
  const right = async (handed, expected) => assert.deepEqual([await readFile(handed.file, 'utf8'), await readFile(handed.pages, 'utf8')], [expected, writtenPages(expected)]);
  const run = putOnce(reopened), value = `put once in a run ${'r'.repeat(5000)}`;
  assert.equal(putOnce(run), run, 'A run\'s store is that already.');
  const firstPut = await run.put(value);
  await leave(firstPut.pages, 'not looked at again in this run\n');
  assert.deepEqual([await run.put(value), await readFile(firstPut.pages, 'utf8')], [firstPut, 'not looked at again in this run\n']);
  const packed = await run.pack({ list: value }, 100);
  await leave(packed.azprData.pages, 'nor this\n');
  assert.deepEqual([await run.pack({ list: value }, 100), await readFile(packed.azprData.pages, 'utf8')], [packed, 'nor this\n']);
  // One text is one value, whatever it is said to be: the reference says the format that was asked for, and no
  // file is read again.
  assert.deepEqual([await run.put(value, 'jsonl'), await run.put(value), await readFile(firstPut.pages, 'utf8')], [{ ...firstPut, format: 'jsonl' }, firstPut, 'not looked at again in this run\n']);
  // Another run puts it anew, and so does the store itself.
  await leave(firstPut.pages, 'damaged between two runs\n');
  assert.deepEqual(await putOnce(reopened).put(value), firstPut);
  await right(firstPut, value);
  let failing = true;
  const flaky = putOnce({ ...reopened, put: (text, format) => failing ? Promise.reject(new Error('disk full')) : reopened.put(text, format) });
  await assert.rejects(flaky.put(value), /disk full/);
  failing = false;
  assert.deepEqual(await flaky.put(value), firstPut);
});

// ------------------------------------------------------------ a review made with --since: the comments its records show on the PR
/**
 * The same review as one made with `--since` on review 1234abcd: version 2 of the method, with the rows of comments
 * it was given (`rows`) and the findings it took over (`carried`).
 */
function builtOn(review, rows, carried = []) {
  const from = { review: '1234abcd', commit: 'c'.repeat(40) };
  for (const entry of review.final.dispositions) if (carried.includes(entry.id)) entry.carried = from;
  review.method = { ...review.method, version: 2, since: { ...from, iteration: 1, files: { reviewed: 1, carried: 1 },
    findings: { carried: carried.length, retired: 0, new: review.final.dispositions.length - carried.length }, lastId: 20, retired: [], models: ['fixture/reviewer'], comments: rows } };
  return review;
}
// The marker of the n-th comment for one place that quotes line two of a file, as `groupwise` plans a finding's comment.
const lineTwo = (review, file, ordinal = 0) => inlineMarker(review.target, { path: `/src/${file}.java`, anchor: 'line two' }, ordinal);
// The skip the runtime records for a finding whose comment a row shows on the PR.
const onPr = (id, thread) => ({ findingId: id, cause: 'existing-thread', threadId: thread,
  reason: `AZPR's comment for this finding is on the PR (thread ${thread}, by the publication record); it is not planned again and remains in the summary index.` });
const noGroups = payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [] }) : groupwise(payload);
// What a planner session is assigned: the kind of its work, its page, whether it continues one, and its findings.
const assignments = payloads => payloads.map(p => [p.commentWork.kind, p.commentWork.page ?? 0, Boolean(p.continuation), p.findings.map(f => f.id)]);

test('a saved text stands for a file only at the reviewed commit and only where it is what was saved', async t => {
  const { store } = await privateStore(t);
  const observed = (path, version, text) => captureObservation(store, 'azpr_read_file', { path, version }, text);
  const gone = await observed('/src/gone.ts', head, 'gone\n');
  for (const file of [gone.outputRef.file, gone.outputRef.pages, earlierPages(gone.outputRef)]) await rm(file);
  const read = savedSource(store, [await observed('/src/a.ts', head, 'at HEAD\n'), await observed('/src/a.ts', 'a'.repeat(40), 'at BASE\n'), await observed('/src/base.ts', 'a'.repeat(40), 'at BASE\n'),
    await observed('/src/empty.ts', head, ''), gone, { ...gone, input: { path: '/src/foreign.ts', version: head }, outputRef: { ...gone.outputRef, file: '/elsewhere.txt' } }, { tool: 'other' }], head);
  assert.deepEqual(await Promise.all(['a', 'base', 'empty', 'gone', 'foreign', 'unread'].map(name => read(`/src/${name}.ts`))), ['at HEAD\n', undefined, '', undefined, undefined, undefined]);
});

test('a finding whose comment a --since review knows on the PR is skipped by the runtime and assigned to no planner session', async t => {
  const findings = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((file, index) => placed(`F-${index + 1}`, file));
  const { review, store } = await placedSetup(t, findings);
  builtOn(review, [{ marker: lineTwo(review, 'B'), thread: 12, findings: ['F-2'] }, { marker: lineTwo(review, 'E'), thread: 15, findings: ['F-5'] },
    { marker: lineTwo(review, 'G'), thread: 17, findings: ['F-7'] }], ['F-2', 'F-5', 'F-7']);
  // The PR shows the comments of F-2 and F-5 where the rows say; that of F-7 is gone from it.
  const present = new Map([[lineTwo(review, 'B'), 12], [lineTwo(review, 'E'), 15]]);
  const cover = postedCover(review, present);
  assert.equal(plansWithoutModel(review, cover), false);
  const corrections = [], notes = [];
  const { invoke, payloads } = stages(async (payload, turn, evaluation) => {
    if (payload.commentWork.kind === 'group') return JSON.stringify({ status: 'READY', groups: [] });
    if (turn) corrections.push(evaluation.issues);
    if (payload.commentWork.page !== 1 || payload.continuation) return groupwise(payload);
    // The first page first accounts for nothing; corrected, it plans its first finding and asks to go on.
    return turn ? JSON.stringify({ status: 'CONTINUE', comments: JSON.parse(groupwise(payload)).comments.slice(0, 1), skipped: [], continuation: 'The others are still to check.' })
      : JSON.stringify({ status: 'READY', comments: [], skipped: [] });
  });
  const plan = await prepareComments(review, store, invoke, { fetchSource: sourceOf, posted: present, cover, parallel: 1, progress: message => notes.push(message) });
  // What is assigned to the grouping pass, to each page and to a page's continuation, and what a correction names
  // as missing: never F-2 or F-5.
  assert.deepEqual(assignments(payloads), [['group', 0, false, ['F-1', 'F-3', 'F-4', 'F-6', 'F-7']], ['plan', 1, false, ['F-1', 'F-3', 'F-4', 'F-6']],
    ['plan', 1, true, ['F-3', 'F-4', 'F-6']], ['plan', 2, false, ['F-7']]]);
  assert.deepEqual(corrections, [['Every assigned finding needs a comment or a skipped entry; missing: F-1, F-3, F-4, F-6.']]);
  for (const payload of payloads) assert.deepEqual((payload.repeatCandidates ?? []).flat().filter(id => ['F-2', 'F-5'].includes(id)), []);
  // The plan records the two as skipped for the thread their row names, before what the sessions planned.
  assert.deepEqual(plan.skipped, [onPr('F-2', 12), onPr('F-5', 15)]);
  assert.deepEqual(plan.comments.map(c => c.findingId), ['F-1', 'F-3', 'F-4', 'F-6', 'F-7']);
  assert.ok(notes.includes('Planning comments: 2 finding(s) have their comment on the PR and are not planned again.'), notes.join('\n'));
  // F-7's comment is gone from the PR, so its row says nothing: planned as always, under the marker it always had.
  assert.equal(plan.comments.at(-1).marker, lineTwo(review, 'G'));
  // The summary lists every finding the review holds, the skipped ones among them.
  for (const { id } of findings) assert.ok(plan.summary.content.includes(id), id);
  // A planner that comments on such a finding all the same: that comment is not its page's, and is dropped.
  const stray = stages(async payload => {
    if (payload.commentWork.kind === 'group') return JSON.stringify({ status: 'READY', groups: [] });
    const answer = JSON.parse(groupwise(payload));
    return JSON.stringify({ ...answer, comments: [...answer.comments, { ...comment('F-2'), path: '/src/B.java', startLine: 2, endLine: 2, anchor: 'line two' }] });
  });
  const again = await prepareComments(review, store, stray.invoke, { fetchSource: sourceOf, posted: present, cover, parallel: 1 });
  assert.deepEqual([again.comments.map(c => c.findingId), again.skipped], [['F-1', 'F-3', 'F-4', 'F-6', 'F-7'], [onPr('F-2', 12), onPr('F-5', 15)]]);
  // What a session skips itself stands after what the runtime skipped.
  const unsure = { findingId: 'F-7', cause: 'cannot-anchor', reason: 'No source.' };
  const skipping = stages(async payload => {
    if (payload.commentWork.kind === 'group') return JSON.stringify({ status: 'READY', groups: [] });
    const answer = JSON.parse(groupwise(payload));
    return JSON.stringify({ ...answer, comments: answer.comments.filter(c => c.findingId !== 'F-7'), skipped: payload.findings.some(f => f.id === 'F-7') ? [unsure] : [] });
  });
  const partly = await prepareComments(review, store, skipping.invoke, { fetchSource: sourceOf, posted: present, cover, parallel: 1 });
  assert.deepEqual([partly.comments.map(c => c.findingId), partly.skipped.map(skip => [skip.findingId, skip.cause])], [['F-1', 'F-3', 'F-4', 'F-6'], [['F-2', 'existing-thread'], ['F-5', 'existing-thread'], ['F-7', 'cannot-anchor']]]);
  // Without rows that count (the PR's threads show none of the markers) the review is planned like any other:
  // every finding is assigned, and each comment has the marker it has in any plan.
  const plain = stages(async payload => noGroups(payload)), quiet = [];
  const whole = await prepareComments(review, store, plain.invoke, { fetchSource: sourceOf, posted: new Map(), cover: postedCover(review, new Map()), parallel: 1, progress: message => quiet.push(message) });
  assert.deepEqual(assignments(plain.payloads).filter(([kind]) => kind === 'plan').flatMap(([, , , ids]) => ids), findings.map(f => f.id));
  assert.deepEqual([whole.skipped, whole.comments.map(c => c.marker)], [[], ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(file => lineTwo(review, file))]);
  assert.ok(!quiet.some(message => /on the PR and are not planned again/.test(message)));
  // The same plan as without any word of a cover, and as the same record plans as a review made without --since.
  const bare = stages(async payload => noGroups(payload));
  assert.deepEqual(await prepareComments(review, store, bare.invoke, { fetchSource: sourceOf, posted: new Map(), parallel: 1 }), whole);
});

test('where the PR shows the comment of every finding of a --since review, no planner session runs: the plan is those skips and a summary without a note', async t => {
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C', 'low')];
  const { review, store } = await placedSetup(t, findings);
  builtOn(review, [{ marker: lineTwo(review, 'A'), thread: 11, findings: ['F-1'] }, { marker: lineTwo(review, 'B'), thread: 12, findings: ['F-2', 'F-3'] }], ['F-1', 'F-2', 'F-3']);
  const present = new Map([[lineTwo(review, 'A'), 11], [lineTwo(review, 'B'), 12]]);
  const cover = postedCover(review, present);
  assert.equal(plansWithoutModel(review, cover), true);
  const { invoke, payloads } = stages(async () => { throw new Error('No session is asked.'); });
  const notes = [];
  const plan = await prepareComments(review, store, invoke, { fetchSource: async () => { throw new Error('No file is read.'); }, posted: present, cover, progress: message => notes.push(message) });
  assert.equal(payloads.length, 0);
  assert.deepEqual([plan.comments, plan.skipped], [[], [onPr('F-1', 11), onPr('F-2', 12), onPr('F-3', 12)]]);
  assert.deepEqual(notes, ['Planning comments: 3 finding(s) have their comment on the PR and are not planned again; nothing is left to plan.']);
  assert.doesNotMatch(plan.summary.content, /Review notes/);
  assert.equal(plan.summary.marker, summaryMarker(review.target, head, []));
  for (const { id } of findings) assert.ok(plan.summary.content.includes(id), id);
  // Whether a model is needed: only where there are findings to plan and the PR shows the comment of each.
  assert.equal(plansWithoutModel(review, postedCover(review, new Map([[lineTwo(review, 'A'), 11]]))), false, 'One finding is left to plan.');
  assert.equal(plansWithoutModel({ ...review, adjustments: { excluded: ['F-2', 'F-3'], severity: {} } }, postedCover(review, new Map([[lineTwo(review, 'A'), 11]]))), true, 'A person excluded the others.');
  for (const none of [null, undefined, {}, { threads: new Map(), markers: new Set() }, postedCover(review, null)]) assert.equal(plansWithoutModel(review, none), false);
  const empty = await placedSetup(t, []);
  builtOn(empty.review, review.method.since.comments);
  assert.equal(plansWithoutModel(empty.review, postedCover(empty.review, present)), false, 'A review without findings plans a summary with a note.');
  // The same record as a review made without --since is given no rows: every finding goes to the planner.
  const plain = { ...review, plan: null, method: { ...review.method, version: 1 } };
  assert.equal(plansWithoutModel(plain, postedCover(plain, present)), false);
});

test('R is posted; N, made with --since on it, plans around R\'s comments, posts once what is new, and is the same plan when it is planned again', async t => {
  const azure = fakeAzure();
  const { api, run, attempts } = publisher(azure);
  async function placedOn(findings, id) {
    const prepared = await setup(t, findings, azure, { source: () => PLACED_SOURCE });
    prepared.review.snapshot.files = [...new Set(findings.map(f => parseLocation(f.location).path))];
    prepared.review.id = id;
    return prepared;
  }
  // Planned as the runtime plans: the PR's threads are read, and a review made with --since is planned around the
  // rows it was given whose marker the PR has in the row's thread.
  async function planned({ review, store }) {
    const threads = await api.threads(run, review.snapshot), present = markersInThreads(threads);
    // The planner writes a comment of its own for every finding, at line two of the finding's file.
    const { invoke, payloads } = stages(async payload => noGroups({ ...payload, repeatCandidates: [] }));
    const plan = await prepareComments(review, store, invoke, { fetchSource: sourceOf, discussions: discussionDigest(threads), posted: present, cover: postedCover(review, present), parallel: 1 });
    return { plan, assigned: payloads.filter(p => p.commentWork.kind === 'plan').flatMap(p => p.findings.map(f => f.id)) };
  }
  const publish = review => publishPlan({ run, review, azure: api, attempts });
  const creates = () => azure.callsTo('createThread').length;
  const live = () => azure.state.threads.filter(thread => !thread.isDeleted);
  const holding = marker => live().filter(thread => thread.comments.some(c => c.content.includes(marker))).map(thread => thread.id);

  // R reported F-1 at line two of A and F-2 at line two of B, and its preview is posted: two comments and its summary.
  const r = await placedOn([placed('F-1', 'A'), placed('F-2', 'B')], '1234abcd');
  r.review.plan = (await planned(r)).plan;
  assert.deepEqual([(await publish(r.review)).status, creates()], ['POSTED', 3]);
  const a0 = lineTwo(r.review, 'A'), a1 = lineTwo(r.review, 'A', 1), a2 = lineTwo(r.review, 'A', 2), b0 = lineTwo(r.review, 'B'), c0 = lineTwo(r.review, 'C');
  const [threadA] = holding(a0), [threadB] = holding(b0);
  assert.deepEqual(byMarker(postedRows(r.review)), byMarker([{ marker: a0, thread: threadA, findings: ['F-1'] }, { marker: b0, thread: threadB, findings: ['F-2'] }]));

  // N carries F-1 and F-2 and reports two findings new: F-3 on the very line F-1's comment quotes, F-4 in another file.
  const n = await placedOn([placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'A'), placed('F-4', 'C')], '5678abcd');
  builtOn(n.review, postedRows(r.review), ['F-1', 'F-2']);
  const first = await planned(n);
  assert.deepEqual(first.assigned, ['F-3', 'F-4']);
  assert.deepEqual(first.plan.skipped, [onPr('F-1', threadA), onPr('F-2', threadB)]);
  // F-3 would take the marker of F-1's comment (the first on that line): it takes the next one. Occupied: 0 by the row.
  assert.deepEqual(first.plan.comments.map(c => [c.findingId, c.marker]), [['F-3', a1], ['F-4', c0]]);
  n.review.plan = first.plan;
  const before = new Set(azure.state.threads.map(thread => thread.id));
  assert.deepEqual([(await publish(n.review)).status, creates()], ['POSTED', 6]);
  // Each carried finding that R posted still has exactly one thread, the one R's ledger names; each new comment
  // opened a thread that was not there before, with the text of N's item, and N's ledger names that thread.
  assert.deepEqual([holding(a0), holding(b0)], [[threadA], [threadB]]);
  for (const item of n.review.plan.comments) {
    const row = n.review.publication.get(item.marker), [thread] = holding(item.marker);
    assert.deepEqual([row.state, row.findingId, row.threadId, before.has(thread)], ['VERIFIED', item.findingId, thread, false]);
    assert.equal(azure.state.threads.find(entry => entry.id === thread).comments[0].content, item.content);
  }
  // One summary per review: N's is another thread than R's, and names the commit of the review it builds on.
  const summaries = live().filter(thread => !thread.threadContext).map(thread => thread.comments[0].content);
  assert.deepEqual(summaries.map(text => /Reported new since the review of `cccccccccccc`: F-3, F-4/.test(text)), [false, true]);

  // N's own ledger is not asked when N is planned again: the runtime skips what it skipped, the planner is given
  // what it was given, and the same answers make the same plan. So nothing is sent, and the PR gets no second summary.
  const second = await planned(n);
  assert.deepEqual([second.assigned, second.plan], [['F-3', 'F-4'], first.plan]);
  n.review.plan = second.plan;
  const repeated = await publish(n.review);
  assert.deepEqual([repeated.status, repeated.counts, creates()], ['POSTED', { ALREADY_PRESENT: 3 }, 6]);

  // A review that builds on N is given R's rows and N's: one thread per finding all along the chain.
  assert.deepEqual(byMarker(postedRows(n.review)), byMarker([{ marker: a0, thread: threadA, findings: ['F-1'] }, { marker: b0, thread: threadB, findings: ['F-2'] },
    { marker: a1, thread: holding(a1)[0], findings: ['F-3'] }, { marker: c0, thread: holding(c0)[0], findings: ['F-4'] }]));
  const n2 = await placedOn([placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'A'), placed('F-4', 'C'), placed('F-5', 'A')], '9abcdef0');
  builtOn(n2.review, postedRows(n.review), ['F-1', 'F-2', 'F-3', 'F-4']);
  const third = await planned(n2);
  assert.deepEqual(third.assigned, ['F-5']);
  assert.deepEqual(third.plan.skipped.map(skip => [skip.findingId, skip.threadId]), [['F-1', threadA], ['F-2', threadB], ['F-3', holding(a1)[0]], ['F-4', holding(c0)[0]]]);
  // Occupied on that line: 0 and 1 by the rows.
  assert.deepEqual(third.plan.comments.map(c => [c.findingId, c.marker]), [['F-5', a2]]);

  // A person deletes F-1's comment on the PR. Its row says nothing any more: N planned again gives F-1 to the
  // planner, and its comment takes the marker it has in any plan, under which the attempt record says that it
  // was created once. It is not sent again, and the record says that it was deleted.
  deleteOnPr(azure.state.threads.find(thread => thread.id === threadA));
  const fourth = await planned(n);
  assert.deepEqual(fourth.assigned, ['F-1', 'F-3', 'F-4']);
  assert.deepEqual(fourth.plan.skipped, [onPr('F-2', threadB)]);
  assert.deepEqual(fourth.plan.comments.map(c => [c.findingId, c.marker]), [['F-1', a0], ['F-3', a1], ['F-4', c0]]);
  n.review.plan = fourth.plan;
  await publish(n.review);
  assert.deepEqual([n.review.publication.get(a0).state, n.review.publication.get(a1).state, holding(a0), holding(a1).length], ['DELETED', 'ALREADY_PRESENT', [], 1]);
  // What was sent is the summary of a plan with other comments, as for any review whose plan changed: no comment.
  assert.deepEqual(azure.callsTo('createThread').slice(6).map(call => Boolean(call.body.threadContext)), [false]);
});

test('what is said beside a packed value names its pages and the native read tool', async t => {
  const { store } = await privateStore(t);
  const packed = await store.pack({ list: 'p'.repeat(5000) }, 100);
  assert.equal(await store.read(packed.azprData), JSON.stringify({ list: 'p'.repeat(5000) }, null, 2));
  assert.match(packed.instruction, /\bpages with the native read tool\b/, 'A model is sent to the pages, and to no other tool.');
});

test('the index of a review\'s saved observations has rows that the host\'s read returns whole, however long its own lines are', async t => {
  const { store } = await privateStore(t);
  // Arguments just short enough to stand in the index as they are, so that its own lines are longer than a row may be.
  const observations = await Promise.all([0, 1, 2].map(index => captureObservation(store, 'azpr_read_file', { path: `/src/file-${index}.ts`, note: 'n'.repeat(1900) }, `output ${index}`)));
  const index = await observationIndex(store, observations), text = await store.read(index), pages = await readFile(index.pages, 'utf8');
  assert.ok(text.trimEnd().split('\n').every(line => line.length > ROW_CHARACTERS), 'Every line of the index itself is too long for a row.');
  assert.ok(pages.split('\n').every(row => row.length <= ROW_CHARACTERS), 'A row of the index is longer than a row may be.');
  assert.equal(pages, writtenPages(text));
});

test('one text has one layout of pages, whatever format it is put as', async t => {
  const { store } = await privateStore(t);
  const lines = name => Array.from({ length: 80 }, (_, i) => JSON.stringify({ name, line: i, text: 'one JSON value per line' })).join('\n') + '\n';
  for (const formats of [['text', 'jsonl', 'json'], ['jsonl', 'json', 'text']]) {
    const text = lines(formats.join()), first = await store.put(text, formats[0]), file = await inode(first.pages);
    for (const format of formats) {
      assert.deepEqual(await store.put(text, format), { ...first, format });
      assert.equal(await readFile(first.pages, 'utf8'), writtenPages(text), `${format} after ${formats[0]}: the one layout`);
      assert.equal(await inode(first.pages), file, `${format} after ${formats[0]}: the pages are not written again`);
    }
  }
});

test('the first put of a value writes its pages, under both names, before its object', linked, async t => {
  const { store } = await privateStore(t);
  const value = `put for the first time ${'f'.repeat(5000)}`, file = join(store.directory, 'objects', `${createHash('sha256').update(value).digest('hex')}.txt`);
  const there = path => readFile(path, 'utf8').catch(error => error.code), found = [];
  const restore = replaced(t, fileSystem, 'writeFile', writing => async (path, ...rest) => {
    if (path === file) found.push([await there(`${file}.rows.jsonl`), await there(`${file}.pages.jsonl`)]);
    return writing(path, ...rest);
  });
  try { await store.put(value); } finally { restore(); }
  assert.deepEqual(found, [[writtenPages(value), writtenPages(value)]], 'Both are there when the object is written.');
  assert.equal(await readFile(file, 'utf8'), value);
});

test('a sound object without a file of the earlier name gets one when its value is handed out', linked, async t => {
  const { store } = await privateStore(t);
  const value = `saved without the earlier name ${'e'.repeat(5000)}`, reference = await store.put(value);
  // Without either pages file, and with this version's alone.
  for (const pages of [null, writtenPages(value)]) {
    await leave(reference.pages, pages);
    await leave(earlierPages(reference), null);
    assert.deepEqual(await store.handed(reference), reference);
    assert.equal(await readFile(earlierPages(reference), 'utf8').catch(error => error.code), writtenPages(value), 'The rows are there under the earlier name.');
    assert.equal(await inode(earlierPages(reference)), await inode(reference.pages), 'As a link.');
  }
});

test('a value is ready whatever error says that no link can be made', async t => {
  const { store } = await privateStore(t);
  let code, refused = 0;
  replaced(t, fileSystem, 'link', () => async () => { refused++; throw Object.assign(new Error('no link'), { code }); });
  // EPERM is what Linux gives for a file system without hard links; the others are a file with too many links, no
  // support for the call, a refusal, and a full disk.
  for (code of ['EPERM', 'EMLINK', 'EOPNOTSUPP', 'ENOTSUP', 'ENOSYS', 'EACCES', 'ENOSPC']) {
    const value = `${code} ${'n'.repeat(5000)}`, before = refused;
    const reference = await store.put(value).catch(error => assert.fail(`${code}: the put failed: ${error.message}`));
    await rm(reference.pages);
    assert.deepEqual(await store.handed(reference), reference, `${code}: the value is handed out`);
    assert.deepEqual([await readFile(reference.file, 'utf8'), await readFile(reference.pages, 'utf8'), refused > before], [value, writtenPages(value), true], code);
  }
});

test('where a row ends is the layout of the pages\' name, for a line break at any place in a row', () => {
  const ends = (at, fill) => pageRows(`${fill.repeat(at)}\n${fill.repeat(ROW_CHARACTERS)}`).map(row => JSON.parse(row).end);
  // The first row of this text takes more than 1,800 characters where no line break ends it.
  assert.ok(ends(850, 'a')[0] > 1800, 'A line break before the middle of a row does not end it.');
  assert.equal(ends(1000, 'a')[0], 1001, 'One after the middle does.');
  const places = ['a', '"'].map(fill => Array.from({ length: ROW_CHARACTERS }, (_, at) => ends(at, fill)));
  assert.equal(createHash('sha256').update(JSON.stringify(places)).digest('hex'), '7d3c32aa8a41a457347575e989fa1f1095b3605caf4d8d40572f87dd1618a0b8',
    'The rows of a `.rows.jsonl` file no longer end where this version ends them: give the pages of another layout another name.');
});

test('how a character is written in a row is the layout of the pages\' name, for every character', () => {
  // As they are, where JSON leaves the choice.
  assert.equal(pageRows('\u2028\u2029\u007f\ufffd/é').join('\n'), '{"start":0,"end":6,"text":"\u2028\u2029\u007f\ufffd/é"}');
  // Every UTF-16 unit but the surrogates, which a value holds in pairs only, and one pair.
  const units = Array.from({ length: 0x10000 }, (_, unit) => unit).filter(unit => unit < 0xd800 || unit > 0xdfff);
  const every = `${units.map(unit => String.fromCharCode(unit)).join('')}🙂`;
  assert.equal(createHash('sha256').update(writtenPages(every)).digest('hex'), '0e144d93d5a6bb198809d0c3b79ffe11eb8eee2e1bbfb7ac790b3ebcf628d53d',
    'The rows of a `.rows.jsonl` file no longer write a character as this version does: give the pages of another layout another name.');
});

// A review of one finding with twenty-one saved observations of its file, the last of which holds the line its
// comment quotes, and the store that a stopped run is planned with: `stop` is called at the first look of `method`.
async function stoppedAtFirstLook(t, method, stop) {
  const { review, store } = await setup(t, [finding('F-1')]);
  review.toolText.unshift(...await Promise.all(Array.from({ length: 20 }, (_, i) => captureObservation(store, 'azpr_read_diff', { path: '/src/Main.java', version: head, context: i }, `diff window ${i}\n`))));
  const looked = [], put = [];
  return { review, looked, put, store: { ...store,
    async [method](reference) { looked.push(reference.sha256); stop(); return store[method](reference); },
    put(text, format) { put.push(format); return store.put(text, format); } } };
}
const readyPlanner = () => stages(async payload => JSON.stringify({ status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [] })).invoke;

test('a run that is stopped while a page\'s comments are checked reads no further saved observation', async t => {
  let running = true;
  const { review, store, looked } = await stoppedAtFirstLook(t, 'read', () => { running = false; });
  await prepareComments(review, store, readyPlanner(), { active: () => running });
  assert.equal(looked.length, 8, 'The batch that was under way, of twenty-one values.');
});

test('a run that is stopped while the planner\'s index of saved observations is made looks at no further one and writes no index', async t => {
  let running = true;
  const { review, store, looked, put } = await stoppedAtFirstLook(t, 'handed', () => { running = false; });
  await prepareComments(review, store, readyPlanner(), { active: () => running });
  assert.equal(looked.length, 8, 'The batch that was under way, of twenty-one values.');
  assert.deepEqual(put.filter(format => format === 'jsonl'), [], 'No index was written.');
  // The same review in a run that goes on: every value, and the index.
  running = true;
  const whole = await stoppedAtFirstLook(t, 'handed', () => {});
  await prepareComments(whole.review, whole.store, readyPlanner(), { active: () => running });
  assert.deepEqual([whole.looked.length, whole.put.filter(format => format === 'jsonl').length], [21, 1]);
});

test('what a planning page\'s sessions read is handed to its continuation without being looked at again', async t => {
  const { review, store } = await setup(t, [finding('F-1'), finding('F-2')]);
  const files = new Set(), looked = [];
  const { invoke, payloads } = stages(async payload => {
    if (payload.continuation) return JSON.stringify({ status: 'READY', comments: [comment('F-2')], skipped: [] });
    // As the runtime keeps what a planner session read: each result is a value that this run has put.
    review.commentEvidence = await Promise.all([1, 2, 3].map(async offset => ({ sessionID: 'ses_1', page: 1, tool: 'azpr_read_file', input: { path: '/src/Main.java', offset }, result: await store.object({ output: `offset ${offset}` }) })));
    for (const { result } of review.commentEvidence) for (const path of [result.file, result.pages, earlierPages(result)]) files.add(path);
    return JSON.stringify({ status: 'CONTINUE', comments: [comment('F-1')], skipped: [], continuation: 'F-2 is still to check.' });
  });
  // Whatever looks at a value reads its files.
  const restore = replaced(t, fileSystem, 'readFile', reading => (path, ...rest) => { if (files.has(path)) looked.push(path); return reading(path, ...rest); });
  try { await prepareComments(review, store, invoke); } finally { restore(); }
  assert.equal(payloads.length, 2);
  assert.deepEqual((await store.read(payloads[1].workEvidence)).trim().split('\n').map(row => JSON.parse(row)), review.commentEvidence, 'Each is listed.');
  assert.deepEqual(looked, [], 'None of their files was read again.');
});

test('a lone surrogate in the pages of an earlier version is replaced when a value is taken from them', async t => {
  const { store } = await privateStore(t);
  // 0.5.0 wrote the pages from the text as it was given: they can hold what the object cannot.
  const given = `half a pair \uD83D in a saved output ${'h'.repeat(5000)}`, kept = given.replace('\uD83D', '\uFFFD');
  const reference = await store.put(given);
  await rm(reference.file);
  await rm(reference.pages);
  await leave(earlierPages(reference), earlierRows(given));
  assert.ok(!JSON.parse((await readFile(earlierPages(reference), 'utf8')).split('\n')[0]).text.isWellFormed(), 'The earlier pages hold the surrogate.');
  assert.equal(await store.read(savedEarlier(reference)), kept, 'The value is the text a file can hold.');
  assert.deepEqual([await readFile(reference.file, 'utf8'), await readFile(reference.pages, 'utf8')], [kept, writtenPages(kept)], 'Object and pages are one value.');
});

/** A person's publication of a review whose PR moved: `after` is the file's text at the new head, `change` alters the plan or the fake first. */
async function publishedOnMovedPr(t, after, change) {
  const f = await movedReview(t, after);
  change?.(f.review.plan, f.azure);
  const result = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  return { ...f, result, rows: ['F-1', 'F-2'].map(id => [id, row(f.review, id).state, row(f.review, id).reason ?? '']), sent: created(f.azure).map(([, , id]) => id) };
}
const listedPlaceChanged = place => `a place it lists (\`${place}\`) changed or moved since the reviewed commit`;

test('a private file that is damaged is replaced in one step: what is written gets its name by one rename, and the name is never removed or written over', async t => {
  const { store } = await privateStore(t);
  const text = 'z'.repeat(9000), value = await store.put(text);
  /** What `act` does to the file at `path`, which holds `damaged` before it. */
  const steps = async (path, damaged, act) => {
    await writeFile(path, damaged);
    const right = path === value.file ? text : writtenPages(text), seen = [];
    const restores = [
      // A write that only makes a new file (`wx`) leaves one that is there as it is.
      replaced(t, fileSystem, 'writeFile', original => (to, content, options) => { if (to === path && options?.flag !== 'wx') seen.push('written over'); return original(to, content, options); }),
      replaced(t, fileSystem, 'rm', original => (gone, options) => { if (gone === path) seen.push('removed'); return original(gone, options); }),
      replaced(t, fileSystem, 'rename', original => async (from, to) => {
        if (to === path) seen.push(await readFile(from, 'utf8') === right && await readFile(path, 'utf8') === damaged ? 'renamed whole' : 'renamed in part');
        return original(from, to);
      }),
    ];
    try { await act(); } finally { for (const restore of restores.reverse()) restore(); }
    assert.equal(await readFile(path, 'utf8'), right);
    return seen;
  };
  assert.deepEqual(await steps(value.pages, 'cut', () => store.handed(value)), ['renamed whole'], 'the pages of a value');
  assert.deepEqual({ put: await steps(value.file, 'cut', () => store.put(text)), read: await steps(value.file, 'cut', () => store.read(value)) },
    { put: ['renamed whole'], read: ['renamed whole'] }, 'an object, by a put and by a read that has it from its pages');
});

test('a store that holds a value which cannot be made ready is opened all the same, and hands out its other values', async t => {
  const { store: first } = await privateStore(t);
  const sound = await first.put('x'.repeat(5000)), damaged = await first.put('z'.repeat(9000));
  await leave(damaged.file, 'z'.repeat(4000));
  await leave(damaged.pages, null);
  await leave(earlierPages(damaged), null);
  let store;
  await assert.doesNotReject(async () => { store = await createCommentData({ directory: first.directory }); }, 'Opening a store never fails for one value.');
  assert.deepEqual([await store.handed(damaged), await store.handed(sound), await store.read(sound)], [undefined, sound, 'x'.repeat(5000)]);
});

test('on a moved PR a renamed file is not followed: its comments are CHANGED, and no other path is read', async t => {
  const f = await publishedOnMovedPr(t, undefined, (plan, azure) => {
    azure.state.files = ['/lib/Main.java'];
    azure.state.missing.add(`${H2}:/src/Main.java`);
    azure.state.sources[`${H2}:/lib/Main.java`] = reviewedText;
  });
  const gone = 'its file is not at this path at the commit the publication read';
  assert.deepEqual([f.rows, f.sent], [[['F-1', 'CHANGED', gone], ['F-2', 'CHANGED', gone]], ['summary']]);
  assert.deepEqual([...new Set(f.azure.callsTo('items').map(call => call.query.path))], ['/src/Main.java']);
});

test('on a moved PR every place that a comment lists is checked, on all of its lines: one that was rewritten where it stands holds the comment back', async t => {
  const three = `${reviewedText}third line\n`;
  const listing = (...places) => (plan, azure) => {
    azure.state.sources[`${head}:/src/Main.java`] = three;
    plan.comments[0].otherPlaces = places.map((place, index) => ({ findingId: `F-${index + 2}`, place }));
  };
  const first = f => [f.rows[0], f.sent.includes('F-1')];
  // The listed place is on the same line, with other text.
  const rewritten = await publishedOnMovedPr(t, 'code for F-1\ncode for F-2, changed\nthird line\n', listing('/src/Main.java:2'));
  assert.deepEqual(first(rewritten), [['F-1', 'CHANGED', listedPlaceChanged('/src/Main.java:2')], false], 'a listed place that changed');
  // The first listed place is as it was; the second one moved.
  const second = await publishedOnMovedPr(t, `${reviewedText}added\nthird line\n`, listing('/src/Main.java:2', '/src/Main.java:3'));
  assert.deepEqual(first(second), [['F-1', 'CHANGED', listedPlaceChanged('/src/Main.java:3')], false], 'the second listed place');
  // The first line of the listed place is as it was; its last one changed.
  const last = await publishedOnMovedPr(t, `${reviewedText}third line, changed\n`, listing('/src/Main.java:2-3'));
  assert.deepEqual(first(last), [['F-1', 'CHANGED', listedPlaceChanged('/src/Main.java:2-3')], false], 'the last line of a listed place');
  // With nothing changed the same lists are posted.
  const kept = await publishedOnMovedPr(t, `${three}added below\n`, listing('/src/Main.java:2', '/src/Main.java:2-3'));
  assert.deepEqual(first(kept), [['F-1', 'VERIFIED', ''], true]);
});

test('on a moved PR an item of an earlier attempt that the thread list does not show is recorded as that attempt left it, and is not placed', async t => {
  // Azure DevOps answers the first publication's creates with a thread, or with an answer that names none, and lists
  // nothing yet; then the lines both comments quote change.
  const again = async answer => {
    const f = await movedReview(t, reviewedText), now = () => Date.parse('2026-01-01T00:00:00Z');
    let id = 50;
    f.azure.state.fail.createThread = () => ({ status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify(answer(++id)) });
    const publish = () => publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts, now });
    await publish();
    f.azure.state.head = 'e'.repeat(40);
    f.azure.state.sources[`${'e'.repeat(40)}:/src/Main.java`] = 'all\nnew\n';
    const before = ['items', 'createThread'].map(route => f.azure.callsTo(route).length);
    const result = await publish();
    return { rows: ['F-1', 'F-2'].map(name => [row(f.review, name).state, row(f.review, name).threadId]), changed: result.moved.changed,
      requests: ['items', 'createThread'].map((route, index) => f.azure.callsTo(route).length - before[index]) };
  };
  assert.deepEqual(await again(id => ({ id, comments: [] })), { rows: [['UNVERIFIED', 52], ['UNVERIFIED', 51]], changed: [], requests: [0, 0] }, 'an attempt that created a thread');
  assert.deepEqual(await again(() => ({ comments: [] })), { rows: [['UNCERTAIN', undefined], ['UNCERTAIN', undefined]], changed: [], requests: [0, 0] }, 'an attempt whose outcome is unknown');
});

test('on a moved PR a comment whose saved lines the reviewed file does not have is CHANGED, and nothing is sent or recorded as an attempt for it', async t => {
  const f = await publishedOnMovedPr(t, reviewedText, plan => { Object.assign(plan.comments[0], { startLine: 9, endLine: 9 }); });
  assert.deepEqual([f.rows, f.sent], [[['F-1', 'CHANGED', 'its saved lines are not lines of the reviewed file'], ['F-2', 'VERIFIED', '']], ['F-2', 'summary']]);
  assert.equal(Object.hasOwn(f.attempts.entries, f.review.plan.comments[0].marker), false);
});

test('on a moved PR the comments of a file that is missing at the reviewed commit are CHANGED, not failed, and nothing is sent or recorded as an attempt for them', async t => {
  const f = await publishedOnMovedPr(t, reviewedText, (plan, azure) => { azure.state.missing.add(`${head}:/src/Main.java`); });
  const unreadable = 'the reviewed version of its file can no longer be read';
  assert.deepEqual([f.rows, f.sent], [[['F-1', 'CHANGED', unreadable], ['F-2', 'CHANGED', unreadable]], ['summary']]);
  assert.deepEqual(Object.keys(f.attempts.entries), [f.review.plan.summary.marker]);
});

// A create that Azure DevOps answers without naming a thread: whether it landed is unknown.
const emptyAnswer = () => ({ status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS }, body: '{}' });

test('a later publication that meets an attempt whose outcome is still unknown says in its row where that attempt was sent', async t => {
  const f = await movedReview(t, 'added\n' + reviewedText);
  f.azure.state.fail.createThread = call => /F-1 loses/.test(call.body.comments[0].content) ? emptyAnswer() : undefined;
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  const later = row(f.review, 'F-1');
  assert.deepEqual([later.state, created(f.azure).length], ['UNCERTAIN', 3]);
  assert.match(later.error, /^An earlier attempt /, 'The row is the second publication\'s.');
  assert.deepEqual(later.sentAt, { head: H2, startLine: 2, endLine: 2 });
});

test('the attempt record of a comment on several lines names the whole range it was sent on', async t => {
  const f = await movedReview(t, 'added\n' + reviewedText);
  f.review.plan.comments[0].endLine = 2;
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  assert.deepEqual(created(f.azure).find(([, , id]) => id === 'F-1'), [2, 3, 'F-1']);
  assert.deepEqual(f.attempts.entries[f.review.plan.comments[0].marker].sentAt, { head: H2, startLine: 2, endLine: 3 });
  assert.deepEqual(row(f.review, 'F-1').sentAt, { head: H2, startLine: 2, endLine: 3 });
});

test('an attempt record that is brought up to date with another thread found on the PR takes over no placement', async t => {
  const f = await movedReview(t, reviewedText);
  const { marker } = f.review.plan.comments[0];
  f.attempts.entries[marker] = { state: 'CREATED', threadId: 1000, at: new Date().toISOString(), review: 'earlier', sentAt: { head: H2, startLine: 1, endLine: 1 } };
  f.azure.state.threads.push({ id: 1001, status: 'active', isDeleted: false, comments: [{ id: 1, parentCommentId: 0, content: `elsewhere\n\n${marker}`, commentType: 'text' }] });
  f.azure.state.nextThread = 2000;
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts });
  const record = f.attempts.entries[marker], found = row(f.review, 'F-1');
  assert.deepEqual([record.state, record.threadId, found.state, found.threadId], ['CREATED', 1001, 'ALREADY_PRESENT', 1001]);
  assert.equal(Object.hasOwn(record, 'sentAt'), false, 'The record says nothing of where the other thread was sent.');
  assert.equal(Object.hasOwn(found, 'sentAt'), false, 'Nor does the row.');
});

test('a publication of nothing but comments whose lines changed is NOTHING_TO_POST, not POSTED', async t => {
  const f = await movedReview(t, 'all\nnew\n');
  const result = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts, only: new Set(f.review.plan.comments.map(c => c.marker)) });
  assert.deepEqual([result.status, result.counts, created(f.azure)], ['NOTHING_TO_POST', { CHANGED: 2 }, []]);
  assert.equal(publicationStarted(f.review), false);
});

test('the save of what needs no request has ended before a publication reads a file or sends anything', async t => {
  const f = await movedReview(t, reviewedText);
  await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts, only: new Set([f.review.plan.summary.marker]) });
  f.review.publication = new Map();
  let saving = false, saves = 0;
  const requests = [], during = [];
  for (const route of ['items', 'createThread']) f.azure.state.fail[route] = () => { requests.push(route); if (saving) during.push(route); };
  // A save takes a turn of the event loop: whatever does not wait for it goes on meanwhile.
  const persist = async () => { saves++; saving = true; await new Promise(resolve => setImmediate(resolve)); saving = false; };
  const result = await publishPlan({ run: f.run, review: f.review, azure: f.api, attempts: f.attempts, persist });
  assert.deepEqual([result.counts, requests], [{ ALREADY_PRESENT: 1, VERIFIED: 2 }, ['items', 'items', 'createThread', 'createThread']]);
  assert.ok(saves > 0);
  assert.deepEqual(during, [], 'No request was made while a save was under way.');
});

test('what needs no request is recorded in the plan\'s order, not in the order of sending', async t => {
  const { review, azure } = await orderedReview(t);
  const { api, run, attempts } = publisher(azure);
  await publishPlan({ run, review, azure: api, attempts });
  review.publication = new Map();
  const items = publicationItems(review.plan);
  assert.notDeepEqual(sendingOrder(review, items), items, 'The two orders differ here.');
  assert.deepEqual((await publishPlan({ run, review, azure: api, attempts })).counts, { ALREADY_PRESENT: 7 });
  assert.deepEqual([...review.publication.keys()], items.map(item => item.marker));
});

test('a stop between two requests leaves the records of what needed no request as they are', async t => {
  const { review, azure } = await orderedReview(t);
  const { api, run, attempts } = publisher(azure);
  const { summary, comments } = review.plan, markerOf = id => comments.find(c => c.findingId === id).marker;
  // One item of each kind: the summary is on the PR, F-1's outcome is unknown, F-2 was created and is not listed.
  await publishPlan({ run, review, azure: api, attempts, only: new Set([summary.marker]) });
  await attempts.set(markerOf('F-1'), { state: 'SENDING', at: new Date().toISOString(), review: review.id });
  await attempts.set(markerOf('F-2'), { state: 'CREATED', threadId: 4242, at: new Date().toISOString(), review: review.id });
  review.publication = new Map();
  const persist = async () => { if (review.publication.get(markerOf('F-5'))?.state === 'POSTED') run.active = false; };
  await assert.rejects(publishPlan({ run, review, azure: api, attempts, persist }), /Publication stopped/);
  assert.deepEqual(sentIds(azure), ['summary', 'F-5'], 'The stop came after the first create.');
  assert.deepEqual([summary.marker, markerOf('F-1'), markerOf('F-2')].map(marker => review.publication.get(marker).state), ['ALREADY_PRESENT', 'UNCERTAIN', 'POSTED']);
});

test('the sending order is taken from the findings, never from the summary\'s Markdown or a comment\'s text', async t => {
  const { review } = await orderedReview(t);
  const order = plan => sendingOrder({ ...review, plan }, publicationItems(plan)).map(item => item.findingId ?? 'summary');
  const expected = ['F-5', 'F-8', 'F-7', 'F-6', 'F-2', 'F-1', 'summary'];
  assert.deepEqual(order(review.plan), expected);
  // A summary whose text holds rows of the index's form, in another order and with other levels.
  const rows = ['F-5', 'F-8', 'F-1', 'F-7', 'F-2', 'F-6'].map(id => `| ${id === 'F-5' ? '🔴 high' : '🔵 low'} | ${id} — Defect ${id} | /src/Main.java:1 |`).join('\n');
  assert.deepEqual(order({ ...review.plan, summary: { ...review.plan.summary, content: `${rows}\n\n${review.plan.summary.content}` } }), expected, 'The summary\'s Markdown decides nothing.');
  // Comments whose text names another level than their finding has: the medium one as high, the high ones as low.
  const comments = review.plan.comments.map(item => ({ ...item, content: `${item.findingId === 'F-5' ? '🔴 high' : '🔵 low'}: ${item.content}` }));
  assert.deepEqual(order({ ...review.plan, comments }), expected, 'A comment\'s text decides nothing.');
});

test('a planning page is handed the same input whichever page finishes first', async t => {
  // One store for all three plannings, so that a reference to the same text is the same reference.
  const { review, store } = await setup(t, Array.from({ length: PLANNING_FINDINGS_PER_PAGE * 2 }, (_, i) => finding(`F-${i + 1}`)));
  // Each page finishes one finding, goes on from its checkpoint and finishes the others.
  const answer = ({ findings: open, continuation, commentWork: { page } }) => JSON.stringify(continuation
    ? { status: 'READY', comments: open.map(f => comment(f.id)), skipped: [] }
    : { status: 'CONTINUE', comments: [comment(open[0].id)], skipped: [], continuation: `Page ${page} goes on.` });
  // What each page was handed, in its own order, with the pages one at a time or `last` held until the other is done.
  const handed = async last => {
    const otherDone = deferred();
    const { invoke, payloads } = stages(async payload => {
      if (payload.commentWork.page === last) await within(otherDone.promise);
      return answer(payload);
    });
    await prepareComments(review, store, async (payload, handler) => {
      const page = await invoke(payload, handler);
      if (payload.commentWork.page !== last && page.status === 'READY') otherDone.resolve();
      return page;
    }, { parallel: last ? 2 : 1 });
    return [1, 2].map(page => payloads.filter(p => p.commentWork.page === page));
  };
  const alone = await handed();
  assert.deepEqual(alone.map(page => page.length), [2, 2]);
  assert.deepEqual(await handed(1), alone, 'Page 2 finished first.');
  assert.deepEqual(await handed(2), alone, 'Page 1 finished first.');
});

test('two pages that go on side by side are each handed their own checkpoint', async t => {
  const { review, store } = await setup(t, Array.from({ length: PLANNING_FINDINGS_PER_PAGE * 2 }, (_, i) => finding(`F-${i + 1}`)));
  const { invoke, payloads } = stages(async payload => JSON.stringify(payload.continuation
    ? { status: 'READY', comments: payload.findings.map(f => comment(f.id)), skipped: [] }
    : { status: 'CONTINUE', comments: [comment(payload.findings[0].id)], skipped: [], continuation: `Checkpoint of page ${payload.commentWork.page}.` }));
  // Neither page goes on before both have written their checkpoints.
  const both = deferred();
  let written = 0;
  await prepareComments(review, store, async (payload, handler) => {
    const page = await invoke(payload, handler);
    if (page.status === 'CONTINUE') { if (++written === 2) both.resolve(); await within(both.promise); }
    return page;
  }, { parallel: 2 });
  const continued = payloads.filter(p => p.continuation).map(p => [p.commentWork.page, p.continuation]).sort(([a], [b]) => a - b);
  assert.deepEqual(continued, [[1, 'Checkpoint of page 1.'], [2, 'Checkpoint of page 2.']]);
});


test('a later plan is told which places a thread says it covers, and no comment at such a place is sent back for it', async t => {
  const first = await placedSetup(t, [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C')]);
  const shared = await prepareComments(first.review, first.store, stages(async payload => groupwise(payload)).invoke, { fetchSource: sourceOf });
  assert.deepEqual(shared.comments.map(c => c.findingIds), [['F-1', 'F-2', 'F-3']]);
  const threads = [{ id: 51, status: 'active', comments: [{ id: 1, parentCommentId: 0, content: shared.comments[0].content }], threadContext: { filePath: '/src/A.java', rightFileStart: { line: 2 } } }];
  // A later plan has findings at the two listed places alone, and its planner comments on each.
  const later = await placedSetup(t, [placed('F-1', 'B'), placed('F-2', 'C')]), sentBack = [];
  const { invoke, payloads } = stages(async (payload, turn, evaluation) => { if (turn) sentBack.push(...evaluation.issues); return groupwise({ ...payload, repeatCandidates: [] }); });
  const plan = await prepareComments(later.review, later.store, invoke, { fetchSource: sourceOf, discussions: discussionDigest(threads), posted: markersInThreads(threads) });
  assert.deepEqual(payloads.map(p => p.existingDiscussions.map(thread => [thread.threadId, thread.alsoAt])), [[[51, ['/src/B.java:2', '/src/C.java:2']]]], 'The page names the places the thread lists.');
  assert.deepEqual(sentBack, [], 'A listed place is no problem of a comment.');
  assert.deepEqual([plan.comments.map(c => [c.findingId, c.path]), plan.skipped], [[['F-1', '/src/B.java'], ['F-2', '/src/C.java']], []]);
});

test('a list of other places under a heading with other words in its brackets is not read back, in any language', () => {
  const marker = sign => `<!-- azpr-comment:${sign.repeat(32)} -->`, tail = `\n\n---\n${ATTRIBUTION}\n\n${marker('c')}\n\n${marker('e')}`;
  for (const [language, words] of [['en', 'the same defect'], ['zh-TW', '同一個問題'], ['zh-CN', '同一个问题']]) {
    const list = renderOtherPlaces([{ findingId: 'F-2', place: '/src/b.ts:30-34' }], language);
    assert.ok(list.split('\n')[0].includes(words), language);
    assert.deepEqual(listedPlaces(`Body.\n\n${list}${tail}`), ['/src/b.ts:30-34'], language);
    assert.deepEqual(listedPlaces(`Body.\n\n${list.replace(words, 'withdrawn')}${tail}`), [], `${language}: another heading.`);
  }
});

test('a grouping pass that stopped early is not continued in another session: the groups it named are used', async t => {
  const { review, store } = await placedSetup(t, ['A', 'B', 'C', 'D', 'E', 'F'].map((file, i) => placed(`F-${i + 1}`, file)));
  const { invoke, payloads } = stages(async payload => payload.commentWork.kind === 'group'
    ? JSON.stringify({ status: 'CONTINUE', continuation: 'F-3 to F-6 remain.', groups: [{ findingIds: ['F-1', 'F-2'], reason: 'The same call.' }] }) : groupwise(payload));
  const plan = await prepareComments(review, store, invoke, { fetchSource: sourceOf });
  assert.equal(payloads.filter(p => p.commentWork.kind === 'group').length, 1, 'The grouping pass has one session.');
  assert.deepEqual(plan.comments.map(c => c.findingIds ?? c.findingId), [['F-1', 'F-2'], 'F-3', 'F-4', 'F-5', 'F-6']);
});

test('the grouping pass has its findings inline with their evidence up to its own limit, which is above that of a page\'s inputs', async t => {
  const { review, store } = await placedSetup(t, Array.from({ length: 10 }, (_, i) => placed(`F-${i + 1}`, `F${i}`, 'high', { evidence: 'e'.repeat(4800) })));
  const { invoke, payloads } = stages(async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [] }) : groupwise(payload));
  await prepareComments(review, store, invoke, { fetchSource: sourceOf });
  const { findings } = payloads.find(p => p.commentWork.kind === 'group'), size = JSON.stringify(findings).length;
  assert.ok(Array.isArray(findings), 'The findings are inline, never a reference the pass would have to read.');
  assert.deepEqual([findings.length, findings.every(f => f.evidence.length === 4800), size > 40000 && size <= 60000], [10, true, true]);
});

test('the grouping pass is not asked about a finding whose only partner lies on lines the file does not have', async t => {
  const high = ['A', 'B', 'C', 'D'].map((file, i) => placed(`F-${i + 1}`, file));
  const passOf = async line => {
    const { review, store } = await placedSetup(t, [...high, placed('F-5', 'E', 'medium'), placed('F-6', 'F', 'medium', { location: `head:/src/F.java:${line}` })]);
    const { invoke, payloads } = stages(async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [] }) : groupwise(payload));
    await prepareComments(review, store, invoke, { fetchSource: sourceOf });
    return payloads.filter(p => p.commentWork.kind === 'group').map(p => p.findings.map(f => f.id));
  };
  assert.deepEqual(await passOf(2), [['F-1', 'F-2', 'F-3', 'F-4', 'F-5', 'F-6']]);
  assert.deepEqual(await passOf(99), [['F-1', 'F-2', 'F-3', 'F-4']], 'F-6 has no such line, so F-5 has no partner left.');
});

test('publication does not go by the list in a posted comment: another comment that lists the same places is posted', async t => {
  const findings = [placed('F-1', 'A'), placed('F-2', 'B'), placed('F-3', 'C')];
  for (const options of [{}, { compare: true }, { automatic: true }]) {
    const { review, store, azure } = await placedSetup(t, findings), { api, run, attempts } = publisher(azure);
    // The same three places in one comment, which quotes one line of the first place or two.
    const plan = async quoted => (await prepareComments(review, store, stages(async payload => {
      const answer = JSON.parse(groupwise(payload));
      return JSON.stringify({ ...answer, comments: answer.comments.map(item => ({ ...item, ...quoted })) });
    }).invoke, { fetchSource: sourceOf })).comments;
    const one = await plan({}), other = await plan({ endLine: 3, anchor: 'line two\nline three' });
    assert.deepEqual([one, other].map(comments => comments.map(item => listedPlaces(item.content))), [[['/src/B.java:2', '/src/C.java:2']], [['/src/B.java:2', '/src/C.java:2']]]);
    assert.notEqual(one[0].marker, other[0].marker);
    const publish = comments => publishPlan({ run, review: { ...review, publication: new Map(), plan: { summary: null, skipped: [], comments } }, azure: api, attempts, ...options });
    await publish(one);
    const result = await publish(other);
    assert.deepEqual([result.status, result.counts, azure.callsTo('createThread').length], ['POSTED', { VERIFIED: 1 }, 2], 'The places a posted comment lists skip nothing.');
  }
});


test('no planner session is given what changed after the reviewed commit: neither the grouping pass nor a page', async t => {
  const move = { reviewed: head, current: 'd'.repeat(40), reviewedIteration: 1, currentIteration: 2 };
  for (const list of [{ files: ['/src/A.java', '/src/ChangedLater.java'], complete: true, findings: ['F-1'] }, { listError: 'The list ended with HTTP 503.' }]) {
    const { review, store } = await placedSetup(t, ['A', 'B', 'C', 'D', 'E'].map((file, i) => placed(`F-${i + 1}`, file)));
    review.final.sourceMoved = { ...move, ...list };
    const { invoke, payloads } = stages(async payload => payload.commentWork.kind === 'group' ? JSON.stringify({ status: 'READY', groups: [] }) : groupwise(payload));
    await prepareComments(review, store, invoke, { fetchSource: sourceOf });
    const passes = payloads.filter(p => p.commentWork.kind === 'group');
    assert.deepEqual([passes.length, pagesOf(payloads).length], [1, 2]);
    assert.deepEqual(Object.keys(passes[0]).sort(), ['commentWork', 'findings', 'outputLanguage', 'reviewId'], 'The grouping pass was given more than the findings.');
    for (const payload of payloads) assert.doesNotMatch(JSON.stringify(payload), /ChangedLater|d{40}|HTTP 503|sourceMoved/, `Given to the ${payload.commentWork.kind} session.`);
  }
});

test('after a grouping pass that failed no group is proposed, also where the findings have the same text', async t => {
  const same = { summary: 'The result of the call is not checked.', evidence: 'The call can fail.', suggestion: 'Check the result.' };
  const { review, store } = await placedSetup(t, ['A', 'B', 'C', 'D', 'E'].map((file, i) => placed(`F-${i + 1}`, file, 'high', same)));
  const pages = stages(async payload => groupwise(payload));
  let asked = 0;
  const plan = await prepareComments(review, store, async (payload, handler) => {
    if (payload.commentWork.kind !== 'group') return pages.invoke(payload, handler);
    asked++;
    throw Object.assign(new Error('Provider unavailable.'), { failureClass: 'transient' });
  }, { fetchSource: sourceOf });
  assert.equal(asked, 1);
  assert.deepEqual(pagesOf(pages.payloads).map(p => [p.findings.map(f => f.id), p.repeatCandidates ?? null]), [[['F-1', 'F-2', 'F-3', 'F-4'], null], [['F-5'], null]], 'The runtime proposed a group by itself.');
  assert.deepEqual(plan.comments.map(c => c.findingIds ?? c.findingId), ['F-1', 'F-2', 'F-3', 'F-4', 'F-5']);
});

/** A review made with `--since` on several pages (so that a grouping pass runs), whose earlier finding F-1 is partly fixed. */
async function partlyFixedReview(t) {
  const first = { summary: 'open() and close() drop the guard.', evidence: 'Neither takes it.', suggestion: 'Take the guard in both.' };
  const { review, store } = await placedSetup(t, ['A', 'B', 'C', 'D', 'E'].map((file, i) => placed(`F-${i + 1}`, file, 'high', i ? {} : first)));
  builtOn(review, [], ['F-1']);
  review.final.dispositions[0].check = { state: 'partly', reason: 'open() takes it now.', remains: 'close() still drops the guard.' };
  const { invoke, payloads } = stages(async payload => noGroups(payload));
  await prepareComments(review, store, invoke, { fetchSource: sourceOf });
  return { review, first, payloads, pass: payloads.find(p => p.commentWork.kind === 'group'), pages: pagesOf(payloads) };
}
/** What the planner's sessions are handed for a review. */
async function handedToPlanners(review, store) {
  const { invoke, payloads } = stages(async payload => noGroups(payload));
  await prepareComments(review, store, invoke, { fetchSource: sourceOf, parallel: 1 });
  assert.deepEqual(payloads.map(p => p.commentWork.kind), ['group', 'plan', 'plan']);
  return payloads;
}
const fivePlaced = () => ['A', 'B', 'C', 'D', 'E'].map((file, i) => placed(`F-${i + 1}`, file));

test('a partly fixed finding is grouped and planned by what is left of it', async t => {
  const { pass, pages } = await partlyFixedReview(t);
  const left = { summary: 'close() still drops the guard.', evidence: 'open() takes it now.', suggestion: '' };
  assert.deepEqual(pass.findings[0], { id: 'F-1', severity: 'high', location: 'head:/src/A.java:2', ...left }, 'The grouping pass was given another text than what is left.');
  const { summary, evidence, suggestion } = pages[0].findings[0];
  assert.deepEqual({ summary, evidence, suggestion }, left, 'The page was given another text than what is left.');
});

test('the planner is not given the first text of a partly fixed finding beside what is left', async t => {
  const { review, first, payloads, pages } = await partlyFixedReview(t);
  assert.deepEqual(pages[0].findings[0], publishableFindings(review)[0], 'The planner was given more of the finding than what comments are planned from.');
  for (const payload of payloads) for (const text of Object.values(first)) assert.ok(!JSON.stringify(payload).includes(text), `Given to the ${payload.commentWork.kind} session: ${text}`);
});

test('the findings of a --since review are planned as for any review: the planner is given nothing more', async t => {
  const { review, store } = await placedSetup(t, fivePlaced());
  builtOn(review, [], ['F-1', 'F-3']);
  const since = await handedToPlanners(review, store);
  const plain = structuredClone(review.final.dispositions).map(({ carried: _carried, ...entry }) => entry);
  const { since: _since, ...method } = review.method;
  assert.deepEqual(since, await handedToPlanners({ ...review, method: { ...method, version: 1 }, final: { ...review.final, dispositions: plain } }, store),
    'The planner was told something of the review it builds on.');
});

test('the planner is given no fact of the wrap-up, under any name', async t => {
  const { review, store } = await placedSetup(t, fivePlaced());
  builtOn(review, [], ['F-1']);
  const bare = await handedToPlanners(review, store);
  for (const openComments of [{ threads: [{ thread: 41, findings: ['F-8'] }] }, { error: 'The threads ended with HTTP 503.' }]) for (const listWhole of [true, false]) {
    const final = { ...review.final, listWhole, openComments, dispositions: review.final.dispositions.map(entry => ({ ...entry, unchangedCode: head })) };
    assert.deepEqual(JSON.parse(JSON.stringify(await handedToPlanners({ ...review, final }, store))), JSON.parse(JSON.stringify(bare)), 'The planner was given a fact of the wrap-up.');
  }
});

test('the comment planner of a review made without --since is given these fields and no other', async t => {
  const { review, store } = await placedSetup(t, fivePlaced());
  const [, ...pages] = await handedToPlanners(review, store);
  const fields = value => Object.keys(value).filter(key => value[key] !== undefined).sort();
  for (const payload of pages) {
    assert.deepEqual(fields(payload), ['commentWork', 'discussionsRead', 'dispositions', 'findings', 'outputLanguage', 'report', 'reviewId', 'reviewWarnings', 'snapshot', 'sourceExcerpts'],
      'The planner was given another field.');
    assert.deepEqual(fields(payload.snapshot), ['base', 'description', 'files', 'head', 'prId', 'projectId', 'repositoryId']);
    assert.deepEqual(fields(payload.findings[0]), ['counterevidence', 'evidence', 'id', 'location', 'severity', 'shard', 'suggestion', 'summary']);
  }
});

test('the planner is told no state of an earlier finding, neither in the findings nor beside them', async t => {
  const { review, store } = await placedSetup(t, fivePlaced());
  builtOn(review, [], ['F-1', 'F-2', 'F-3']);
  // The same record with what its check said of the earlier findings, each check under its finding's ID.
  const checkedAs = checks => ({ ...review, final: { ...review.final, dispositions: review.final.dispositions.map(entry => checks[entry.id] ? { ...entry, check: checks[entry.id] } : entry) } });
  const unchecked = await handedToPlanners(review, store);
  const open = { state: 'open', reason: 'The line is as it was.', evidence: ['head:/src/A.java:2'] }, unclear = { state: 'unclear', reason: 'The helper is not readable.' };
  assert.deepEqual(await handedToPlanners(checkedAs({ 'F-1': open, 'F-2': unclear }), store), unchecked, 'The planner was told the state of an earlier finding.');
  // Of a partly fixed one it is given what is left, as the finding's text; the rows beside the findings stay the same.
  const partly = await handedToPlanners(checkedAs({ 'F-3': { state: 'partly', reason: 'open() takes it now.', remains: 'close() still drops the guard.' } }), store);
  assert.equal(pagesOf(partly)[0].findings[2].summary, 'close() still drops the guard.');
  assert.deepEqual(pagesOf(partly).map(p => p.dispositions), pagesOf(unchecked).map(p => p.dispositions), 'The rows beside the findings say that one is partly fixed.');
});
