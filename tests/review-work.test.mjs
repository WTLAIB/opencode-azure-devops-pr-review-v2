import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runReview, shardFiles, runPool, duplicateGroups, checkLocation, evaluateReview, usableAnswer, renameReferences, REPORTED_REASON } from '../src/review-work.mjs';
import { locationPath, FINDING_FIELDS } from '../src/output.mjs';
import { createCommentData } from '../src/comment-data.mjs';
import { runReviewTool } from '../src/review-tools.mjs';
import { createAzureClient, parsePullRequestUrl, listingOf } from '../src/azure.mjs';
import { createToolQueue } from '../src/tool-queue.mjs';
import { ROLES, reviewerRoles, validateSettings } from '../src/config.mjs';
import { fakeAzure, azureError, AZURE_HEADERS, FAKE_PAT } from './fake-azure.mjs';
import { movedLimitation, renderFinalReport } from '../src/attribution.mjs';
import { earlierCopy, SinceRefusal } from '../src/since.mjs';

test('shard helpers keep directories together', () => {
  assert.deepEqual(shardFiles(['/b/2', '/a/1', '/b/1', '/a/2', '/c'], 2), [['/a/1', '/a/2'], ['/b/1', '/b/2'], ['/c']]);
  assert.deepEqual(shardFiles([], 5), [[]]);
  assert.equal(locationPath('head:/src/a.ts:12-14'), '/src/a.ts');
  assert.equal(locationPath('nonsense'), '');
});

test('runPool keeps order and bounds parallelism', async () => {
  let active = 0, peak = 0;
  // The first task takes longest, so the tasks do not end in their order.
  const results = await runPool([1, 2, 3, 4, 5], 2, async value => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, value === 1 ? 40 : 5)); active--; return value * 2; });
  assert.deepEqual(results, [2, 4, 6, 8, 10]);
  assert.equal(peak, 2);
});

// ------------------------------------------------------------------ harness

const ratings = (payload, severity = 'medium') => JSON.stringify({ status: 'COMPLETE', report: '',
  ratings: payload.assignment.findingIds.map(id => ({ id, severity, reason: 'Fixture rating.' })) });
const noDuplicates = async () => JSON.stringify({ status: 'COMPLETE', merged: [], report: '' });
/**
 * A session that checks earlier findings: it reads each finding's file at both commits and says of each what
 * `say(finding, payload)` gives; what that leaves out is a finding that is still there, on the lines it had.
 */
const checking = (say = () => ({})) => async ({ payload, read }) => {
  const { findings } = payload.assignment;
  for (const { location } of findings) for (const side of ['base', 'head']) read(locationPath(location), side);
  return JSON.stringify({ checks: findings.map(item => ({ id: item.id, state: 'open', reason: 'As it was.', location: item.location.replace(/^base:/, 'head:'), ...say(item, payload) })) });
};

/**
 * One review with scripted sessions. `behave({ role, pass, payload, turn, repair, read, calls })` answers a
 * reviewer's turn and calls `read(path, side)` for what that session's own tools showed; `dedupe` answers the
 * duplicate check (none merged unless a test says so), `rate` the severity rating (every finding stays medium, as
 * the fixtures file it) and `check` the check of earlier findings (each is still there). `models` is the mode's
 * entry of settings.models; one reviewer by default.
 */
async function context(t, { files, workflow = {}, mode = 'review', models = { reviewers: ['p/a'] }, changes, missing, binary, sources, behave, dedupe = noDuplicates, rate = async ({ payload }) => ratings(payload), check = checking() }) {
  const directory = await mkdtemp(join(tmpdir(), 'azpr-review-work-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const azure = fakeAzure({ files, changes, missing, binary, sources });
  const client = createAzureClient({ organization: 'org', pat: FAKE_PAT, queue: createToolQueue({ concurrency: 3, timeoutMs: 1000 }), fetch: azure.fetch, retryDelayMs: 1 });
  const settings = validateSettings({ version: 3, models: { review: { reviewers: ['p/review'] }, [mode]: models }, workflow, azure: { organization: 'org', pat: FAKE_PAT } });
  const store = await createCommentData({ root: directory });
  const calls = [], notices = [];
  const run = { id: 'run12345', profile: mode, active: true, controller: new AbortController(), stages: [] };
  const answers = { review: behave, dedupe, rating: rate, 'fix-check': check };
  const runStage = async (stageRun, role, payload, handler, options) => {
    const call = { role, payload, label: options.label, reads: new Set(), repairs: [] };
    calls.push(call);
    // As the runtime credits a session's reads: at the commits its stage compares.
    const read = (path, side = 'head') => call.reads.add(`${(handler.snapshot ?? azure.state)[side]}\n${path}`);
    let evaluation;
    for (let turn = 0; ; turn++) {
      const text = await answers[ROLES[role].kind]({ role, pass: reviewerRoles(settings, mode).indexOf(role), payload, turn, repair: evaluation?.repairPrompt, read, calls });
      evaluation = await handler.evaluate(text, evaluation?.result, { reads: call.reads });
      if (!evaluation.issues?.length || turn >= settings.workflow.repairAttempts) break;
      call.repairs.push(evaluation.repairPrompt);
    }
    return evaluation.result;
  };
  const ctx = { azure: client, runStage, progress: (_run, message) => notices.push(message), settings, dataFor: async () => store };
  const of = kind => calls.filter(call => ROLES[call.role].kind === kind);
  return { ctx, run, azure, calls, of, notices, request: { prUrl: azure.prUrl(), userContext: '', target: parsePullRequestUrl(azure.prUrl()) } };
}
// Every session is started, and each hands its outcome to the review only once the session after it in the
// tasks' order has handed over its own: the sessions finish in the reverse of the order they were started in.
const reverse = sessions => f => {
  const handed = new Map(sessions.map(session => { let release; return [session, { over: new Promise(resolve => { release = resolve; }), release }]; }));
  const started = [], finished = [], stage = f.ctx.runStage;
  f.ctx.runStage = async (stageRun, role, payload, handler, options) => {
    if (!handed.has(options.label)) return stage(stageRun, role, payload, handler, options);
    const next = sessions[sessions.indexOf(options.label) + 1];
    started.push(options.label);
    try { return await stage(stageRun, role, payload, handler, options); }
    finally {
      if (next) await handed.get(next).over;
      finished.push(options.label);
      handed.get(options.label).release();
    }
  };
  return { started, finished };
};
const answer = (payload, findings, extra = {}) => JSON.stringify({ status: 'COMPLETE', coverage: { files: payload.assignment.files, gaps: [] }, additionalFiles: [], findings, report: `Checked ${payload.assignment.shard}`, ...extra });
const finding = (id, location, summary = `Defect ${id}`, extra = {}) => ({ id, summary, location, evidence: 'HEAD `x` drops the guard; BASE kept it.', counterevidence: 'No caller re-checks.', severity: 'medium', suggestion: 'Restore the guard; add a regression case.', ...extra });
/** A reviewer that reads its files and files what `find(payload, pass)` returns. */
const reviewer = find => async ({ payload, pass, read }) => {
  for (const path of payload.assignment.files) read(path);
  return answer(payload, find(payload, pass));
};
const rows = final => final.dispositions.map(d => `${d.id}:${d.status}${d.mergedInto ? `>${d.mergedInto}` : ''}`);
const lines = count => Array.from({ length: count }, (_, index) => `line ${index + 1}`).join('\n') + '\n';

// ------------------------------------------------------------------ passes, sessions and IDs

test('one pass: one reviewer session per shard, findings reported as their reviewer checked them, nothing verified', async t => {
  const f = await context(t, { mode: 'quick', models: { reviewers: ['p/q'] }, files: ['/a/1.ts', '/a/2.ts', '/b/1.ts'], workflow: { shardFiles: 2 },
    behave: reviewer(payload => [finding('F-1', `head:${payload.assignment.files[0]}:1`)]) });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(f.calls.map(call => [call.role, call.label]), [['azpr-quick-reviewer', 'part 1 of 2'], ['azpr-quick-reviewer', 'part 2 of 2'], ['azpr-quick-rating', '']]);
  // Every session numbers its own findings in its shard's range; the review's IDs are the runtime's.
  assert.deepEqual(f.of('review').map(call => [call.payload.assignment.shard, call.payload.assignment.firstFindingId]), [['1/2', 'F-1001'], ['2/2', 'F-2001']]);
  assert.equal(final.status, 'COMPLETE');
  assert.equal(final.verification, 'none');
  assert.deepEqual(final.dispositions.map(d => `${d.id}:${d.status}:${d.inline}:${d.shard}:${d.pass}:${d.localId}`), ['F-1:REPORTED:true:1/2:1:F-1', 'F-2:REPORTED:true:2/2:1:F-1']);
  assert.deepEqual(final.dispositions.map(d => d.sessions), [['1/2'], ['2/2']]);
  assert.ok(final.dispositions.every(d => !d.verifiedFinding && d.finding.location && !Object.hasOwn(d.finding, 'id') && d.reason === REPORTED_REASON && d.reviewerSeverity === 'medium'));
  assert.match(REPORTED_REASON, /^Reported by its reviewer, which checked it against the source it read; .* No separate verification ran\.$/);
  assert.deepEqual(final.findings.map(x => [x.id, x.origin, x.location]), [['F-1', 'azpr-quick-reviewer', 'head:/a/1.ts:1'], ['F-2', 'azpr-quick-reviewer', 'head:/b/1.ts:1']]);
  assert.deepEqual(final.newFindings, []);
  assert.deepEqual(final.coverageSummary, { complete: true, unreviewedFiles: 0, filesComplete: true, reasons: [], files: 3, passes: 1, reviewedOnce: 3, reviewedByAll: 3, failedSessions: 0 });
  assert.deepEqual(final.coverage, { 'azpr-quick-reviewer': { assigned: 3, covered: 3, failedFiles: [], gaps: [] } });
  assert.match(final.report, /^### Part 1 of 2\n\nChecked 1\/2\n\n### Part 2 of 2\n\nChecked 2\/2$/);
  // Each file's findings come from one session: nothing to compare, so no duplicate check. The rating runs.
  assert.deepEqual(final.shards, { initial: 2, passes: 1, duplicateChecks: 0, ratings: 1 });
  assert.deepEqual(final.method, { kind: 'reviewers', version: 1, requested: ['p/q'], passes: [{ pass: 1, model: 'p/q', sessions: 2, failed: 0 }],
    duplicateCheck: { groups: 0, failed: 0, merged: 0, refused: 0 }, rating: { state: 'first', model: 'p/q', basis: 'source', sessions: 1, failed: 0, rated: 2, kept: 0 } });
  assert.deepEqual(f.notices.filter(message => /^Review/.test(message)), ['Review: 2 session(s), one reviewer for each of 2 parts of the changed files; no separate verification follows.',
    'Review finished: 2 reported finding(s), 0 need more information; 3/3 file(s) reviewed.']);
  assert.deepEqual(final.reviewWarnings, []);
  assert.deepEqual(final.initialObservations, [], 'A complete review needs no draft of unchecked observations.');
});

test('several passes: every pass reviews every shard in a session of its own, with the model of its position', async t => {
  const files = ['/a/1.ts', '/a/2.ts', '/b/1.ts', '/b/2.ts', '/c.ts'];
  const f = await context(t, { files, workflow: { shardFiles: 2 }, models: { reviewers: ['p/a', 'q/b#high'] },
    behave: reviewer((payload, pass) => [finding('F-1', `head:${payload.assignment.files[0]}:1`, `Pass ${pass + 1} on ${payload.assignment.files[0]}`)]) });
  const final = await runReview(f.ctx, f.run, f.request);
  const sessions = f.of('review');
  assert.deepEqual(sessions.map(call => [call.role, call.label]), [
    ['azpr-review-reviewer', 'reviewer 1 of 2, part 1 of 3'], ['azpr-review-reviewer', 'reviewer 1 of 2, part 2 of 3'], ['azpr-review-reviewer', 'reviewer 1 of 2, part 3 of 3'],
    ['azpr-review-reviewerb', 'reviewer 2 of 2, part 1 of 3'], ['azpr-review-reviewerb', 'reviewer 2 of 2, part 2 of 3'], ['azpr-review-reviewerb', 'reviewer 2 of 2, part 3 of 3']]);
  for (const role of ['azpr-review-reviewer', 'azpr-review-reviewerb']) {
    assert.deepEqual(sessions.filter(call => call.role === role).map(call => call.payload.assignment.files), [['/a/1.ts', '/a/2.ts'], ['/b/1.ts', '/b/2.ts'], ['/c.ts']], role);
  }
  // A pass receives the same input as any other: nothing says which pass it is or what another one found.
  assert.deepEqual(sessions[3].payload, sessions[0].payload);
  assert.deepEqual(Object.keys(sessions[0].payload.assignment).sort(), ['changes', 'discoverFiles', 'files', 'firstFindingId', 'shard']);
  // The findings are numbered by place, then by pass: both passes' findings on a file are neighbours.
  assert.deepEqual(final.dispositions.map(d => `${d.id}:${d.status}:${d.finding.location}:${d.shard}:${d.pass}`), [
    'F-1:REPORTED:head:/a/1.ts:1:1/3 pass 1:1', 'F-2:REPORTED:head:/a/1.ts:1:1/3 pass 2:2', 'F-3:REPORTED:head:/b/1.ts:1:2/3 pass 1:1',
    'F-4:REPORTED:head:/b/1.ts:1:2/3 pass 2:2', 'F-5:REPORTED:head:/c.ts:1:3/3 pass 1:1', 'F-6:REPORTED:head:/c.ts:1:3/3 pass 2:2']);
  assert.deepEqual(final.findings.map(x => x.origin), ['azpr-review-reviewer', 'azpr-review-reviewerb', 'azpr-review-reviewer', 'azpr-review-reviewerb', 'azpr-review-reviewer', 'azpr-review-reviewerb']);
  assert.equal(final.status, 'COMPLETE');
  assert.equal(final.verification, 'none');
  assert.deepEqual(final.coverage, { 'azpr-review-reviewer': { assigned: 5, covered: 5, failedFiles: [], gaps: [] }, 'azpr-review-reviewerb': { assigned: 5, covered: 5, failedFiles: [], gaps: [] } });
  assert.deepEqual(final.coverageSummary, { complete: true, unreviewedFiles: 0, filesComplete: true, reasons: [], files: 5, passes: 2, reviewedOnce: 5, reviewedByAll: 5, failedSessions: 0 });
  // Three files hold findings of two sessions each: one duplicate check per file, by the first reviewer's model.
  assert.deepEqual(f.of('dedupe').map(call => [call.role, call.label, call.payload.assignment.file]), [['azpr-review-dedupe', 'group 1 of 3', '/a/1.ts'], ['azpr-review-dedupe', 'group 2 of 3', '/b/1.ts'], ['azpr-review-dedupe', 'group 3 of 3', '/c.ts']]);
  assert.deepEqual(final.shards, { initial: 3, passes: 2, duplicateChecks: 3, ratings: 1 });
  assert.deepEqual(final.method, { kind: 'reviewers', version: 1, requested: ['p/a', 'q/b#high'],
    passes: [{ pass: 1, model: 'p/a', sessions: 3, failed: 0 }, { pass: 2, model: 'q/b#high', sessions: 3, failed: 0 }],
    duplicateCheck: { groups: 3, failed: 0, merged: 0, refused: 0 }, rating: { state: 'first', model: 'p/a', basis: 'source', sessions: 1, failed: 0, rated: 6, kept: 0 } });
  assert.match(final.report, /^### Reviewer 1 of 2, part 1 of 3\n\nChecked 1\/3\n\n[\s\S]*### Reviewer 2 of 2, part 3 of 3\n\nChecked 3\/3$/);
  assert.deepEqual(f.notices.filter(message => /^Review/.test(message)), ['Review: 6 session(s), 2 independent reviewers for each of 3 parts of the changed files; no separate verification follows.',
    'Review finished: 6 reported finding(s), 0 need more information; 5/5 file(s) reviewed, 5/5 by every reviewer.']);
});

test('a pass that starts after another one ended is given what that one was given, and nothing of what it found', async t => {
  const given = [], ended = [];
  const f = await context(t, { files: ['/a.ts', '/b.ts'], workflow: { shardFiles: 1, parallelSessions: 1 }, models: { reviewers: ['p/a', 'p/a', 'p/b'] },
    behave: async ({ payload, pass, read }) => {
      const { shard, files } = payload.assignment;
      // As it is when the session starts: what a later change made of the same object would not show afterwards.
      given.push({ shard, pass, input: JSON.stringify(payload), after: ended.filter(entry => entry.shard === shard).length });
      read(files[0]);
      ended.push({ shard, pass });
      return answer(payload, [finding('F-1', `head:${files[0]}:1`, `Defect that pass ${pass + 1} found`)], { report: `Report of pass ${pass + 1}` });
    } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.equal(final.dispositions.filter(row => row.status === 'REPORTED').length, 6);
  for (const shard of ['1/2', '2/2']) {
    const sessions = given.filter(entry => entry.shard === shard);
    assert.deepEqual(sessions.map(entry => [entry.pass, entry.after]), [[0, 0], [1, 1], [2, 2]], 'Each pass starts once the one before it has ended with a finding.');
    for (const later of sessions.slice(1)) assert.equal(later.input, sessions[0].input, `Pass ${later.pass + 1} of part ${shard} must be given the input of pass 1, whatever pass 1 found.`);
  }
});

test('the session limit holds for the whole review, not per pass; four passes of one model are four independent sessions per shard', async t => {
  let active = 0, peak = 0;
  const f = await context(t, { files: ['/a.ts', '/b.ts', '/c.ts'], workflow: { shardFiles: 1, parallelSessions: 2 }, models: { reviewers: ['p/a', 'p/a', 'p/a', 'p/a'], rater: false },
    behave: async ({ payload, read }) => {
      active++; peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 3));
      active--;
      read(payload.assignment.files[0]);
      return answer(payload, []);
    } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.equal(f.of('review').length, 12);
  assert.equal(peak, 2, 'workflow.parallelSessions bounds the sessions of all passes together.');
  assert.deepEqual(f.of('review').map(call => call.role).filter((role, index, all) => all.indexOf(role) === index), ['azpr-review-reviewer', 'azpr-review-reviewerb', 'azpr-review-reviewerc', 'azpr-review-reviewerd']);
  assert.deepEqual(final.method.passes.map(pass => [pass.pass, pass.model, pass.sessions]), [[1, 'p/a', 3], [2, 'p/a', 3], [3, 'p/a', 3], [4, 'p/a', 3]]);
  assert.deepEqual(final.method.requested, ['p/a', 'p/a', 'p/a', 'p/a']);
  assert.deepEqual([final.status, final.dispositions, final.coverageSummary.reviewedByAll], ['COMPLETE', [], 3]);
});

test('finding IDs follow place and source: neither the order sessions finish in nor the IDs a model wrote changes them', async t => {
  const files = ['/src/a.ts', '/src/b.ts', '/src/gone.ts'];
  const options = delays => ({ files, workflow: { shardFiles: 2 }, models: { reviewers: ['p/a', 'p/b'] }, changes: { '/src/gone.ts': { changeType: 'delete' } },
    missing: [`${'b'.repeat(40)}:/src/gone.ts`], sources: { '/src/a.ts': lines(20), '/src/b.ts': lines(20) },
    behave: async ({ payload, pass, read }) => {
      for (const path of payload.assignment.files) read(path, path === '/src/gone.ts' ? 'base' : 'head');
      await new Promise(resolve => setTimeout(resolve, delays[`${pass}:${payload.assignment.shard}`]));
      // What the models call their findings is theirs: repeated, foreign and missing IDs.
      const found = payload.assignment.shard === '2/2' ? [finding('F-1', 'base:/src/gone.ts:1', `Removed guard, pass ${pass + 1}`)]
        : pass === 0 ? [finding('F-7', 'head:/src/b.ts:4', 'b4 pass 1'), finding('F-7', 'head:/src/a.ts:9-12', 'a9-12 pass 1'), finding(undefined, 'head:/src/a.ts:9', 'a9 pass 1, second in its answer'), finding('X-1', 'head:/src/a.ts:9', 'a9 pass 1, first in its answer... listed third')]
          : [finding('Q-1001', 'head:/src/a.ts:9', 'a9 pass 2'), finding('F-2', 'head:/src/a.ts:2-30', 'a2-30 pass 2: out of range'), finding('F-3', 'head:/src/b.ts:4', 'b4 pass 2'), finding('F-4', 'somewhere in the service', 'no location pass 2')];
      return answer(payload, found);
    } });
  const expected = [
    // HEAD before BASE; within a side by path, first line, last line, pass, shard, then the place in the answer.
    ['F-1', 'head:/src/a.ts:2-30', 'a2-30 pass 2: out of range', 'NEEDS_INFO'],
    ['F-2', 'head:/src/a.ts:9', 'a9 pass 1, second in its answer', 'REPORTED'],
    ['F-3', 'head:/src/a.ts:9', 'a9 pass 1, first in its answer... listed third', 'REPORTED'],
    ['F-4', 'head:/src/a.ts:9', 'a9 pass 2', 'REPORTED'],
    ['F-5', 'head:/src/a.ts:9-12', 'a9-12 pass 1', 'REPORTED'],
    ['F-6', 'head:/src/b.ts:4', 'b4 pass 1', 'REPORTED'],
    ['F-7', 'head:/src/b.ts:4', 'b4 pass 2', 'REPORTED'],
    ['F-8', 'base:/src/gone.ts:1', 'Removed guard, pass 1', 'REPORTED'],
    ['F-9', 'base:/src/gone.ts:1', 'Removed guard, pass 2', 'REPORTED'],
    // A finding whose location cannot be read as one comes last.
    ['F-10', 'somewhere in the service', 'no location pass 2', 'NEEDS_INFO'],
  ];
  const results = [];
  for (const delays of [{ '0:1/2': 1, '0:2/2': 9, '1:1/2': 18, '1:2/2': 27 }, { '0:1/2': 27, '0:2/2': 18, '1:1/2': 9, '1:2/2': 1 }, { '0:1/2': 9, '0:2/2': 1, '1:1/2': 1, '1:2/2': 18 }]) {
    const f = await context(t, options(delays));
    const final = await runReview(f.ctx, f.run, f.request);
    assert.deepEqual(final.dispositions.map(d => [d.id, (d.finding ?? d.partialFinding).location, (d.finding ?? d.partialFinding).summary, d.status]), expected);
    assert.deepEqual(final.findings.map(x => x.id), expected.map(([id]) => id));
    results.push({ dispositions: final.dispositions, findings: final.findings, method: final.method, coverageSummary: final.coverageSummary,
      dedupe: f.of('dedupe').map(call => call.payload.assignment), rating: f.of('rating').map(call => call.payload.assignment) });
  }
  assert.deepEqual(results[1], results[0], 'The same answers give the same review, whatever order they arrive in.');
  assert.deepEqual(results[2], results[0]);
  // The duplicate checks and the rating receive the review's IDs in that order as well.
  assert.deepEqual(results[0].dedupe.map(assignment => [assignment.side, assignment.file, assignment.findingIds]), [['base', '/src/gone.ts', ['F-8', 'F-9']], ['head', '/src/a.ts', ['F-2', 'F-3', 'F-4', 'F-5']], ['head', '/src/b.ts', ['F-6', 'F-7']]]);
  assert.deepEqual(results[0].rating.map(assignment => assignment.findingIds), [['F-2', 'F-3', 'F-4', 'F-5', 'F-6', 'F-7', 'F-8', 'F-9']]);
  // The IDs the answers used stay on record, as each answer's own (a repeated, foreign or missing one was renumbered within its answer).
  assert.deepEqual(results[0].dispositions.map(d => d.localId), ['F-2', 'F-2', 'F-3', 'F-1', 'F-1', 'F-7', 'F-3', 'F-1', 'F-1', 'F-4']);
});

test('nested splits use spare lanes, keep the global limit, and have the same findings and coverage as serial work', { timeout: 5000 }, async t => {
  const files = ['/a.ts', '/b.ts', '/c.ts', '/d.ts'];
  async function review(limit) {
    const both = Promise.withResolvers();
    let active = 0, peak = 0;
    const f = await context(t, { files, workflow: { parallelSessions: limit }, models: { reviewers: ['p/a', 'p/b'] },
      behave: async ({ payload, read, pass }) => {
        const { files: assigned, shard } = payload.assignment;
        active++;
        peak = Math.max(peak, active);
        try {
          if (!pass && assigned.length > 1) throw Object.assign(new Error('split'), { failureClass: assigned.length === 4 ? 'overflow' : 'output-limit' });
          // Only pass 1 splits. Its two leftmost leaves must run together
          // even after the other pass has drained its lane.
          if (limit > 1 && !pass && shard === '1/1aa') await both.promise;
          if (shard === '1/1ab') both.resolve();
          for (const path of assigned) read(path);
          return answer(payload, assigned.map((path, index) => finding(`F-${index + 1}`, `head:${path}:1`, `Pass ${pass} at ${path}`)));
        } finally { active--; }
      } });
    const final = await runReview(f.ctx, f.run, f.request);
    assert.equal(peak, limit);
    assert.equal(final.coverageSummary.reviewedByAll, 4);
    assert.equal(final.dispositions.length, 8);
    return { ...final, freshness: { ...final.freshness, checkedAt: undefined } };
  }
  assert.deepEqual(await review(2), await review(1));
});

test('a split leaves waiting shards ahead of its children while another slot is busy', async t => {
  const last = Promise.withResolvers();
  const f = await context(t, { files: ['/a', '/b', '/c', '/d', '/e'], workflow: { shardFiles: 2, parallelSessions: 2 },
    behave: async ({ payload, read }) => {
      const { files, shard } = payload.assignment;
      if (shard === '1/3') throw Object.assign(new Error('split'), { failureClass: 'overflow' });
      if (shard === '2/3') await last.promise;
      if (shard === '3/3') last.resolve();
      for (const file of files) read(file);
      return answer(payload, []);
    } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(f.of('review').map(call => call.payload.assignment.shard), ['1/3', '2/3', '3/3', '1/3a', '1/3b']);
});

test('stopping a split review drains the active child and starts no queued child', async t => {
  const files = ['/a.ts', '/b.ts', '/c.ts', '/d.ts'];
  const f = await context(t, { files, workflow: { parallelSessions: 1 }, behave: async ({ payload }) => {
    if (payload.assignment.files.length === 4) throw Object.assign(new Error('split'), { failureClass: 'overflow' });
    f.run.active = false;
    f.run.reason = 'cancelled in child';
    return answer(payload, []);
  } });
  await assert.rejects(runReview(f.ctx, f.run, f.request), /cancelled in child/);
  assert.deepEqual(f.of('review').map(row => row.payload.assignment.shard), ['1/1', '1/1a']);
});

test('cancelling a parallel split waits for the other child before rejecting', { timeout: 5000 }, async t => {
  const waiting = Promise.withResolvers(), stopped = Promise.withResolvers(), release = Promise.withResolvers();
  const f = await context(t, { files: ['/a', '/b'], workflow: { parallelSessions: 2 }, behave: async ({ payload }) => {
    const shard = payload.assignment.shard;
    if (shard === '1/1') throw Object.assign(new Error('split'), { failureClass: 'output-limit' });
    if (shard === '1/1a') {
      waiting.resolve();
      await release.promise;
      return answer(payload, []);
    }
    await waiting.promise;
    f.run.active = false;
    stopped.resolve();
    throw new Error('stopped in child b');
  } });
  let settled = false;
  const result = assert.rejects(runReview(f.ctx, f.run, f.request).finally(() => { settled = true; }), /stopped in child b/);
  await stopped.promise;
  await new Promise(resolve => setImmediate(resolve));
  try { assert.equal(settled, false); } finally { release.resolve(); }
  await result;
  assert.equal(f.calls.length, 3);
});

test('a shard that overflows its context is split in half, and both halves stay parts of their pass', async t => {
  const files = ['/a.ts', '/b.ts', '/c.ts', '/d.ts'];
  const f = await context(t, { files, workflow: { shardFiles: 4 }, models: { reviewers: ['p/a', 'p/b'], rater: false }, behave: async ({ role, payload, pass, read }) => {
    if (role === 'azpr-review-reviewer' && payload.assignment.files.length > 2) throw Object.assign(new Error('compaction refused'), { failureClass: 'overflow' });
    for (const path of payload.assignment.files) read(path);
    return answer(payload, [finding('F-1', `head:${payload.assignment.files.at(-1)}:1`, `Pass ${pass + 1} ${payload.assignment.shard}`)]);
  } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(f.calls.filter(call => call.role === 'azpr-review-reviewer').map(call => [call.label, call.payload.assignment.shard, call.payload.assignment.files.length]),
    [['reviewer 1 of 2', '1/1', 4], ['reviewer 1 of 2, part 1a of 1', '1/1a', 2], ['reviewer 1 of 2, part 1b of 1', '1/1b', 2]]);
  assert.deepEqual(f.calls.filter(call => call.role === 'azpr-review-reviewerb').map(call => [call.label, call.payload.assignment.files.length]), [['reviewer 2 of 2', 4]]);
  assert.deepEqual(final.coverage['azpr-review-reviewer'], { assigned: 4, covered: 4, failedFiles: [], gaps: [] });
  assert.deepEqual(final.coverageSummary, { complete: true, unreviewedFiles: 0, filesComplete: true, reasons: [], files: 4, passes: 2, reviewedOnce: 4, reviewedByAll: 4, failedSessions: 0 });
  assert.deepEqual(final.method.passes, [{ pass: 1, model: 'p/a', sessions: 2, failed: 0 }, { pass: 2, model: 'p/b', sessions: 1, failed: 0 }]);
  assert.deepEqual(final.dispositions.map(d => `${d.id}:${d.finding.location}:${d.shard}`), ['F-1:head:/b.ts:1:1/1a pass 1', 'F-2:head:/d.ts:1:1/1b pass 1', 'F-3:head:/d.ts:1:1/1 pass 2']);
  assert.ok(f.notices.includes('Review (reviewer 1 of 2) reached its context limit on 4 files; splitting that part in two.'), JSON.stringify(f.notices));
});

test('a run remembers for its receipt whose context a single file filled, in the order of the passes, and whether a session failed otherwise', async t => {
  const files = ['/a.ts', '/b.ts'];
  const failure = (extra = {}, failureClass = 'overflow') => Object.assign(new Error('failed'), { failureClass, execution: { ...extra } });
  // `fails(pass, files)` gives the error of a session or nothing; `delays` lets a later pass end first.
  const outcome = async (reviewers, fails, { paths = files, delays = [], rejects = false } = {}) => {
    const f = await context(t, { files: paths, models: { reviewers, rater: false }, behave: async ({ payload, pass, read }) => {
      if (delays[pass]) await new Promise(resolve => setTimeout(resolve, delays[pass]));
      const error = fails(pass, payload.assignment.files);
      if (error) throw error;
      for (const path of payload.assignment.files) read(path);
      return answer(payload, []);
    } });
    if (rejects) await assert.rejects(runReview(f.ctx, f.run, f.request), /Every review session failed/);
    else await runReview(f.ctx, f.run, f.request);
    return f.run.reviewerFailures;
  };
  const full = failure({ compaction: 'failed' }), three = ['p/a#high', 'p/b', 'p/c'];
  const holds = (paths, path) => paths.includes(path);
  // The file fits neither the first nor the third pass. The third ends first; the models stand in the passes' order,
  // as a person names them in opencode.json (without the variant), and the split session of two files is no such one.
  assert.deepEqual(await outcome(three, (pass, paths) => (pass !== 1 && holds(paths, '/b.ts') ? full : null), { delays: [40, 0, 0] }), { full: ['p/a', 'p/c'], other: false });
  // The same model in two passes is named once.
  assert.deepEqual(await outcome(['p/a', 'p/a#high'], (_pass, paths) => (holds(paths, '/b.ts') ? full : null)), { full: ['p/a'], other: false });
  // Every session of a one-file PR: the run ends without a review, and its receipt still says it.
  assert.deepEqual(await outcome(['p/a', 'p/b'], () => full, { paths: ['/a.ts'], rejects: true }), { full: ['p/a', 'p/b'], other: false });
  // Another failure beside it, or alone: a request that a provider refused for its size (no compaction), a response
  // that reached the output limit, a provider that refused access.
  assert.deepEqual(await outcome(['p/a', 'p/b'], (pass, paths) => (pass === 0 ? (holds(paths, '/b.ts') ? full : null) : failure({ provider: { status: 401 } }, 'permanent'))), { full: ['p/a'], other: true });
  for (const [execution, failureClass] of [[{ provider: { status: 413 } }, 'overflow'], [{ outputLimit: true }, 'output-limit'], [{ provider: { status: 401 } }, 'permanent']]) {
    assert.deepEqual(await outcome(['p/a', 'p/b'], (pass, paths) => (pass === 0 && holds(paths, '/b.ts') ? failure(execution, failureClass) : null)), { full: [], other: true }, JSON.stringify(execution));
  }
  // An incomplete list that names no file gives a session no file: raising a limit has no file to review then.
  const none = await context(t, { files, models: { reviewers: ['p/a', 'p/b'], rater: false }, behave: async ({ payload, pass }) => {
    if (pass === 0) throw full;
    return answer(payload, []);
  } }), snapshot = none.ctx.azure.snapshot;
  none.ctx.azure = { ...none.ctx.azure, snapshot: async (...args) => ({ ...(await snapshot(...args)), files: [], changes: [], filesComplete: false }) };
  await runReview(none.ctx, none.run, none.request);
  assert.deepEqual([none.calls.filter(call => call.role === 'azpr-review-reviewer').map(call => call.payload.assignment.files), none.run.reviewerFailures], [[[]], { full: [], other: true }]);
  // Nothing failed for good: no session at all, or only one whose two halves did the work.
  assert.equal(await outcome(['p/a', 'p/b'], () => null), undefined);
  assert.equal(await outcome(['p/a', 'p/b'], (_pass, paths) => (paths.length > 1 ? full : null)), undefined);
});

test('a moved source changes no status: the review stays one of the reviewed commit and records what it saw; a moved base is a warning', async t => {
  // A finding's file is told from its location in every form: a line, a range, and one in BASE.
  const found = reviewer(() => [finding('F-1', 'head:/src/a.ts:1'), finding('F-2', 'head:/src/b.ts:1-2'), finding('F-3', 'base:/src/b.ts:2')]);
  const behave = async input => { input.read('/src/b.ts', 'base'); return found(input); };
  const moved = await context(t, { files: ['/src/a.ts', '/src/b.ts'], behave });
  moved.azure.state.afterVersions = { base: 'd'.repeat(40) };
  const drift = await runReview(moved.ctx, moved.run, moved.request);
  assert.equal(drift.status, 'COMPLETE');
  assert.ok(drift.reviewWarnings.some(message => /PR base moved during the review/.test(message)));
  assert.equal(Object.hasOwn(drift, 'sourceMoved'), false, 'A moved base is no moved source.');
  assert.equal(moved.azure.state.calls.filter(call => call.query.$compareTo).length, 0, 'Nothing is compared where the source did not move.');
  // A push during the review: the review is COMPLETE as its answers earn, of the snapshot's commit, with the move on record.
  const changed = await context(t, { files: ['/src/a.ts', '/src/b.ts'], behave });
  changed.azure.state.delta = ['/src/b.ts', '/docs/notes.md'];
  changed.azure.state.afterVersions = { head: 'c'.repeat(40) };
  const final = await runReview(changed.ctx, changed.run, changed.request);
  assert.equal(final.status, 'COMPLETE');
  assert.equal(final.snapshot.head, 'b'.repeat(40), 'The review stays one of the reviewed commit.');
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']);
  assert.deepEqual(final.initialObservations, [], 'A COMPLETE review keeps no reference observations.');
  assert.deepEqual(final.sourceMoved, { reviewed: 'b'.repeat(40), current: 'c'.repeat(40), reviewedIteration: 1, currentIteration: 2, checkedAt: final.freshness.checkedAt,
    files: ['/src/b.ts', '/docs/notes.md'], complete: true, findings: ['F-2', 'F-3'] });
  // On record only: the review's warnings are what comment planning is given, and nobody reviewed what changed.
  assert.ok(!final.reviewWarnings.some(message => /moved|\/docs\/notes\.md/.test(message)), JSON.stringify(final.reviewWarnings));
  assert.equal(movedLimitation(final.sourceMoved), 'The PR source moved during the review (bbbbbbbbbbbb → cccccccccccc). This review describes bbbbbbbbbbbb; changes after it were not reviewed. Azure DevOps lists 2 changed path(s) between the two: `/src/b.ts`, `/docs/notes.md`. Reported findings in them: F-2, F-3. Publication posts an inline comment only where the lines it quotes did not change.');
  // The comparison is between the two iterations, named on its request.
  assert.deepEqual(changed.azure.state.calls.filter(call => call.query.$compareTo).map(call => [call.path.split('/').slice(-2).join('/'), call.query.$compareTo]), [['2/changes', '1']]);
  // A finding on a file that was renamed meanwhile is among those named, whichever of two entries of the new path says so.
  for (const delta of [[{ path: '/src/new.ts', originalPath: '/src/a.ts', changeType: 'rename' }, '/src/new.ts'], ['/src/new.ts', { path: '/src/new.ts', originalPath: '/src/a.ts', changeType: 'rename' }]]) {
    const renamed = await context(t, { files: ['/src/a.ts', '/src/b.ts'], behave });
    renamed.azure.state.delta = delta;
    renamed.azure.state.afterVersions = { head: 'c'.repeat(40) };
    const { sourceMoved } = await runReview(renamed.ctx, renamed.run, renamed.request);
    assert.deepEqual([sourceMoved.files, sourceMoved.findings], [['/src/new.ts'], ['F-1']]);
  }
  // A list that cannot be read is said so, and the move stays on record; the status does not change.
  const unlisted = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [finding('F-1', 'head:/src/a.ts:1')]) });
  unlisted.azure.state.fail.changes = call => call.query.$compareTo ? azureError(503, 'ServiceUnavailableException', 'Busy.') : undefined;
  unlisted.azure.state.afterVersions = { head: 'c'.repeat(40) };
  const notListed = await runReview(unlisted.ctx, unlisted.run, unlisted.request);
  assert.equal(notListed.status, 'COMPLETE');
  assert.deepEqual([notListed.sourceMoved.reviewed, notListed.sourceMoved.current, notListed.sourceMoved.files], ['b'.repeat(40), 'c'.repeat(40), undefined]);
  assert.match(notListed.sourceMoved.listError, /HTTP 503/);
  assert.match(movedLimitation(notListed.sourceMoved), /What changed after the reviewed commit could not be listed \(.*HTTP 503.*\)\. Publication posts/);
  // Without a later iteration to compare with (the PR's head moved without one), nothing is asked and that is said.
  const sameIteration = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => []) });
  sameIteration.azure.state.afterVersions = { head: 'c'.repeat(40), iteration: 1 };
  const without = await runReview(sameIteration.ctx, sameIteration.run, sameIteration.request);
  assert.equal(without.status, 'COMPLETE');
  assert.match(without.sourceMoved.listError, /no two iterations to compare/);
  assert.equal(sameIteration.azure.state.calls.filter(call => call.query.$compareTo).length, 0);
  // A review without a usable answer stays PARTIAL, with the move on record all the same.
  const garbled = await context(t, { files: ['/src/a.ts'], behave: async () => 'not json' });
  garbled.azure.state.afterVersions = { head: 'c'.repeat(40) };
  const partial = await runReview(garbled.ctx, garbled.run, garbled.request);
  assert.equal(partial.status, 'PARTIAL');
  assert.equal(partial.sourceMoved.current, 'c'.repeat(40));
});

test('what changed after the reviewed commit is listed with every page asking for the same comparison, and a cut list is said to be cut', async t => {
  const f = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [finding('F-1', 'head:/src/a.ts:1')]) });
  // More paths than one page holds; the reported finding's file is on the second page, past the 20 the warning names.
  f.azure.state.delta = [...Array.from({ length: 2000 }, (_, index) => `/gen/file${index}.ts`), '/src/a.ts'];
  f.azure.state.afterVersions = { head: 'c'.repeat(40) };
  const final = await runReview(f.ctx, f.run, f.request);
  const pages = f.azure.state.calls.filter(call => call.route === 'changes' && call.query.$compareTo);
  assert.deepEqual(pages.map(call => [call.query.$compareTo, call.query.$skip ?? '0']), [['1', '0'], ['1', '2000']]);
  assert.equal(final.sourceMoved.files.length, 2001);
  assert.deepEqual(final.sourceMoved.findings, ['F-1'], 'A finding is matched against every listed path, not only those shown.');
  assert.match(movedLimitation(final.sourceMoved), /Azure DevOps lists 2001 changed path\(s\) between the two: `\/gen\/file0\.ts`, .*`\/gen\/file19\.ts`, … \(1981 more\)\. Reported findings in them: F-1\./);
  // The comparison is between the reviewed iteration and the one the recheck saw, also where several pushes came
  // between them: the list is of all of them, not of the last push alone.
  const pushes = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [finding('F-1', 'head:/src/a.ts:1')]) });
  pushes.azure.state.iteration = 4;
  pushes.azure.state.delta = ['/src/a.ts'];
  pushes.azure.state.afterVersions = { head: 'c'.repeat(40), iteration: 7 };
  const across = await runReview(pushes.ctx, pushes.run, pushes.request);
  assert.deepEqual([across.sourceMoved.reviewedIteration, across.sourceMoved.currentIteration, across.sourceMoved.findings], [4, 7, ['F-1']]);
  assert.deepEqual(pushes.azure.state.calls.filter(call => call.query.$compareTo).map(call => [call.path.split('/').slice(-2).join('/'), call.query.$compareTo]), [['7/changes', '4']]);
  // A list that Azure DevOps leaves continued at the page limit is incomplete, and is said to be.
  const cut = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [finding('F-1', 'head:/src/a.ts:1')]) });
  cut.azure.state.delta = Array.from({ length: 100 * 2000 + 1 }, (_, index) => `/gen/f${index}.ts`);
  cut.azure.state.afterVersions = { head: 'c'.repeat(40) };
  const incomplete = await runReview(cut.ctx, cut.run, cut.request);
  assert.deepEqual([incomplete.sourceMoved.complete, incomplete.sourceMoved.files.length, incomplete.sourceMoved.findings], [false, 200000, []]);
  assert.match(movedLimitation(incomplete.sourceMoved), /lists at least 200000 changed path\(s\) between the two \(the list is incomplete\)/);
  // A page after the first that fails: the move stays on record, and no list is called complete.
  const later = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [finding('F-1', 'head:/src/a.ts:1')]) });
  later.azure.state.delta = Array.from({ length: 2001 }, (_, index) => `/gen/f${index}.ts`);
  later.azure.state.fail.changes = call => call.query.$compareTo && call.query.$skip === '2000' ? azureError(503, 'ServiceUnavailableException', 'Busy.') : undefined;
  later.azure.state.afterVersions = { head: 'c'.repeat(40) };
  const failedLater = await runReview(later.ctx, later.run, later.request);
  assert.equal(failedLater.status, 'COMPLETE');
  assert.deepEqual([failedLater.sourceMoved.current, failedLater.sourceMoved.files, failedLater.sourceMoved.complete], ['c'.repeat(40), undefined, undefined]);
  assert.match(failedLater.sourceMoved.listError, /HTTP 503/);
});

test('a session that fails costs its files in its pass only; a review whose every session fails has no result', async t => {
  const files = ['/a.ts', '/b.ts'];
  const f = await context(t, { files, workflow: { shardFiles: 1 }, models: { reviewers: ['p/a', 'p/b'] }, behave: async ({ payload, pass, read }) => {
    if (pass === 1 && payload.assignment.files[0] === '/b.ts') throw new Error('provider 401');
    read(payload.assignment.files[0]);
    return answer(payload, pass === 0 ? [finding('F-1', `head:${payload.assignment.files[0]}:1`)] : []);
  } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.equal(final.status, 'COMPLETE');
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:REPORTED'], 'The other sessions\' work is kept.');
  assert.deepEqual(final.coverage['azpr-review-reviewerb'], { assigned: 2, covered: 1, failedFiles: ['/b.ts'], gaps: [] });
  assert.deepEqual(final.reviewWarnings, ['The review session (reviewer 2 of 2, part 2 of 2) failed (provider 401); its 1 file(s) were not reviewed in this pass.']);
  // /b.ts was reviewed once: no file is unreviewed, and the numbers say that one pass missed it.
  assert.deepEqual(final.coverageSummary, { complete: true, unreviewedFiles: 0, filesComplete: true, reasons: [], files: 2, passes: 2, reviewedOnce: 2, reviewedByAll: 1, failedSessions: 1 });
  assert.deepEqual(final.method.passes, [{ pass: 1, model: 'p/a', sessions: 2, failed: 0 }, { pass: 2, model: 'p/b', sessions: 2, failed: 1 }]);
  assert.ok(f.notices.includes('Review finished: 2 reported finding(s), 0 need more information; 2/2 file(s) reviewed, 1/2 by every reviewer.'));
  // Every session of one pass fails: the review is the other pass's.
  const lost = await context(t, { files, models: { reviewers: ['p/a', 'p/b'], rater: false }, behave: async ({ payload, pass, read }) => {
    if (pass === 0) throw new Error('model unavailable');
    for (const path of payload.assignment.files) read(path);
    return answer(payload, [finding('F-1', 'head:/a.ts:2')]);
  } });
  const half = await runReview(lost.ctx, lost.run, lost.request);
  assert.deepEqual([half.status, rows(half), half.coverageSummary.complete, half.coverageSummary.reviewedOnce, half.coverageSummary.reviewedByAll], ['COMPLETE', ['F-1:REPORTED'], true, 2, 0]);
  assert.deepEqual(half.method.passes, [{ pass: 1, model: 'p/a', sessions: 1, failed: 1 }, { pass: 2, model: 'p/b', sessions: 1, failed: 0 }]);
  assert.deepEqual(half.reviewWarnings, ['The review session (reviewer 1 of 2) failed (model unavailable); its 2 file(s) were not reviewed in this pass.']);
  const broken = await context(t, { files: ['/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, behave: async () => { throw new Error('all down'); } });
  await assert.rejects(runReview(broken.ctx, broken.run, broken.request), /^Error: Every review session failed: all down$/);
  assert.deepEqual(broken.of('dedupe').length + broken.of('rating').length, 0);
});

// ------------------------------------------------------------------ duplicates

// Pass 1 files two findings in /src/a.ts (lines 1 and 2); pass 2 files one on line 1 in other words.
const twice = (extra = {}) => ({ files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, ...extra,
  behave: reviewer((payload, pass) => pass === 0
    ? [finding('F-1', 'head:/src/a.ts:1', 'The guard is dropped'), finding('F-2', 'head:/src/a.ts:2', 'The retry runs twice', { severity: 'low' })]
    : [finding('F-1', 'head:/src/a.ts:1', 'Missing guard before the call', { severity: 'high' })]) });

test('findings that different sessions reported in one file get a duplicate check, which only merges', async t => {
  const f = await context(t, twice({ dedupe: async ({ payload, role }) => {
    assert.equal(role, 'azpr-review-dedupe');
    assert.deepEqual({ ...payload.assignment, findings: undefined }, { kind: 'duplicates', file: '/src/a.ts', side: 'head', findingIds: ['F-1', 'F-2', 'F-3'], findings: undefined });
    // Each finding as its reviewer wrote it, with the review's ID and the session that reported it.
    assert.deepEqual(payload.assignment.findings.map(x => [x.id, x.session, x.summary, x.location]), [['F-1', '1/1 pass 1', 'The guard is dropped', 'head:/src/a.ts:1'],
      ['F-2', '1/1 pass 2', 'Missing guard before the call', 'head:/src/a.ts:1'], ['F-3', '1/1 pass 1', 'The retry runs twice', 'head:/src/a.ts:2']]);
    assert.deepEqual(Object.keys(payload).sort(), ['assignment', 'outputLanguage', 'prUrl', 'snapshot', 'userContext']);
    return JSON.stringify({ status: 'COMPLETE', merged: [{ id: 'F-2', mergedInto: 'F-1', reason: 'Same cause and fix.' }], report: 'F-2 repeats F-1.' });
  } }));
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-3:REPORTED']);
  const [kept, merged, other] = final.dispositions;
  assert.equal(merged.reason, 'Same cause and fix. [Runtime: merged by the duplicate check of independent reviewer sessions.]');
  assert.equal(merged.mergedFinding.summary, 'Missing guard before the call');
  assert.deepEqual([Object.hasOwn(merged, 'finding'), Object.hasOwn(merged, 'inline')], [false, false]);
  // The finding that stays keeps its own text and says what it stands for: the other report, its session and the level it had.
  assert.equal(kept.finding.summary, 'The guard is dropped');
  assert.deepEqual(kept.sessions, ['1/1 pass 1', '1/1 pass 2']);
  assert.deepEqual(kept.alsoReported, [{ id: 'F-2', sessions: ['1/1 pass 2'], severity: 'high' }]);
  assert.deepEqual([other.sessions, other.alsoReported], [['1/1 pass 1'], undefined]);
  assert.deepEqual(f.of('dedupe').map(call => [call.role, call.label, call.repairs.length]), [['azpr-review-dedupe', '', 0]]);
  assert.match(final.report, /### Duplicate check: \/src\/a\.ts\n\nF-2 repeats F-1\./);
  assert.deepEqual(final.method.duplicateCheck, { groups: 1, failed: 0, merged: 1, refused: 0 });
  assert.equal(final.shards.duplicateChecks, 1);
  assert.deepEqual(f.notices.filter(message => /^Duplicate check/.test(message)), ['Duplicate check: 1 group(s) of findings from more than one reviewer session, in 1 file(s).',
    'Duplicate check finished: 1 finding(s) merged into another session\'s finding.']);
  // Only what is still reported is rated: the merged finding is not.
  assert.deepEqual(f.of('rating')[0].payload.assignment.findingIds, ['F-1', 'F-3']);
  assert.deepEqual(final.reviewWarnings, []);
  assert.equal(final.status, 'COMPLETE');
});

test('a reviewer, a duplicate check and a rating whose JSON breaks off are asked for the same content again, not for a corrected answer', async t => {
  const cut = stage => async call => call.turn ? stage(call) : '{"status":"COMPLETE","report":"';
  const whole = twice();
  const f = await context(t, { ...whole, behave: cut(whole.behave), dedupe: cut(noDuplicates), rate: cut(async ({ payload }) => ratings(payload)) });
  await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(f.calls.map(call => call.repairs.length), [1, 1, 1, 1]);
  for (const { role, repairs: [prompt] } of f.calls) assert.match(prompt, /^AZPR runtime: your previous answer was not valid JSON\.[\s\S]*identical content/, role);
});

test('the duplicate check never puts two findings of one session into one finding; what it gets wrong is left unmerged', async t => {
  // F-1 and F-3 are pass 1's two findings. The check insists on merging them, in every correction turn.
  const direct = await context(t, twice({ dedupe: async () => JSON.stringify({ status: 'COMPLETE', merged: [{ id: 'F-3', mergedInto: 'F-1', reason: 'Both are about the call.' }], report: '' }) }));
  const kept = await runReview(direct.ctx, direct.run, direct.request);
  assert.deepEqual(rows(kept), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']);
  const [check] = direct.of('dedupe');
  assert.equal(check.repairs.length, 2, 'The refused merge got both correction turns.');
  assert.match(check.repairs[0], /^AZPR runtime: your duplicate check needs correction\.\n- F-3 into F-1: F-3 and F-1 were both reported by the session "1\/1 pass 1", which filed them as separate findings/);
  assert.deepEqual(kept.method.duplicateCheck, { groups: 1, failed: 0, merged: 0, refused: 1 });
  assert.deepEqual(kept.reviewWarnings, ['Duplicate check of /src/a.ts: Some duplicate-check merges were invalid and were not applied (1 would have joined two findings of one reviewer session); those findings stay reported.']);
  // Through a third finding: pass 2's finding joins F-1, so pass 1's other finding may not join it afterwards.
  const through = await context(t, twice({ dedupe: async () => JSON.stringify({ status: 'COMPLETE', report: '',
    merged: [{ id: 'F-1', mergedInto: 'F-2', reason: 'Same guard.' }, { id: 'F-3', mergedInto: 'F-2', reason: 'Same call.' }] }) }));
  const partly = await runReview(through.ctx, through.run, through.request);
  assert.deepEqual(rows(partly), ['F-1:MERGED>F-2', 'F-2:REPORTED', 'F-3:REPORTED'], 'The merge that is allowed is applied; the other finding stays.');
  assert.deepEqual(partly.dispositions[1].alsoReported, [{ id: 'F-1', sessions: ['1/1 pass 1'], severity: 'medium' }]);
  assert.deepEqual(partly.method.duplicateCheck, { groups: 1, failed: 0, merged: 1, refused: 1 });
  // A correction turn that drops the refused merge leaves no warning.
  const corrected = await context(t, twice({ dedupe: async ({ turn }) => JSON.stringify({ status: 'COMPLETE', report: '',
    merged: turn ? [{ id: 'F-2', mergedInto: 'F-1', reason: 'Same guard.' }] : [{ id: 'F-2', mergedInto: 'F-1', reason: 'Same guard.' }, { id: 'F-3', mergedInto: 'F-1', reason: 'Same call.' }] }) }));
  const clean = await runReview(corrected.ctx, corrected.run, corrected.request);
  assert.deepEqual([rows(clean), clean.reviewWarnings, clean.method.duplicateCheck], [['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-3:REPORTED'], [], { groups: 1, failed: 0, merged: 1, refused: 0 }]);
});

test('the duplicate checks of the two sides of one file are told apart in the progress, the warnings and the method', async t => {
  // Both passes file a finding on line 1 of /src/a.ts in HEAD and one on line 1 of what the PR removed from it.
  const behave = async ({ payload, pass, read }) => {
    for (const path of payload.assignment.files) { read(path); read(path, 'base'); }
    return answer(payload, [finding('F-1', 'head:/src/a.ts:1', `Head defect, pass ${pass + 1}`), finding('F-2', 'base:/src/a.ts:1', `Removed guard, pass ${pass + 1}`)]);
  };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, dedupe: async () => { throw new Error('dedupe crashed'); }, behave });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(f.of('dedupe').map(call => [call.label, call.payload.assignment.side, call.payload.assignment.file]), [['group 1 of 2', 'base', '/src/a.ts'], ['group 2 of 2', 'head', '/src/a.ts']]);
  assert.deepEqual(f.notices.filter(message => /^Duplicate check:/.test(message)), ['Duplicate check: 2 group(s) of findings from more than one reviewer session, in 1 file(s).']);
  assert.deepEqual(final.method.duplicateCheck, { groups: 2, failed: 2, merged: 0, refused: 0 });
  assert.deepEqual(final.reviewWarnings, ['The duplicate check of base:/src/a.ts failed (dedupe crashed); its 2 findings stay reported and may include duplicates.',
    'The duplicate check of /src/a.ts failed (dedupe crashed); its 2 findings stay reported and may include duplicates.']);
  // A check that completes names its side too: its notes in the report, and what it warns of.
  const g = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] },
    dedupe: async ({ payload }) => payload.assignment.side === 'base'
      ? JSON.stringify({ status: 'COMPLETE', merged: [{ id: 'F-99', mergedInto: payload.assignment.findingIds[0], reason: 'Not one of the findings.' }], report: 'The removed guard is reported twice.' })
      : JSON.stringify({ status: 'COMPLETE', merged: [], report: 'Nothing repeats in HEAD.' }), behave });
  const checked = await runReview(g.ctx, g.run, g.request);
  assert.match(checked.report, /### Duplicate check: base:\/src\/a\.ts\n\nThe removed guard is reported twice\./);
  assert.match(checked.report, /### Duplicate check: \/src\/a\.ts\n\nNothing repeats in HEAD\./);
  assert.deepEqual(checked.reviewWarnings, ['Duplicate check of base:/src/a.ts: Some duplicate-check merges were invalid and were not applied; those findings stay reported.']);
});

test('a failed duplicate check keeps every finding; findings of one session alone are not checked', async t => {
  const failed = await context(t, twice({ dedupe: async () => { throw new Error('dedupe crashed'); } }));
  const kept = await runReview(failed.ctx, failed.run, failed.request);
  assert.deepEqual(rows(kept), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']);
  assert.deepEqual(kept.reviewWarnings, ['The duplicate check of /src/a.ts failed (dedupe crashed); its 3 findings stay reported and may include duplicates.']);
  assert.deepEqual(kept.method.duplicateCheck, { groups: 1, failed: 1, merged: 0, refused: 0 });
  assert.equal(kept.status, 'COMPLETE');
  assert.equal(failed.of('rating').length, 1, 'The rating still runs.');
  // Prose instead of JSON, also after the correction turns: nothing is merged, and the report says so.
  const prose = await context(t, twice({ dedupe: async () => 'F-2 repeats F-1.' }));
  const unmerged = await runReview(prose.ctx, prose.run, prose.request);
  assert.deepEqual(rows(unmerged), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']);
  assert.deepEqual(unmerged.reviewWarnings, ['Duplicate check of /src/a.ts: The duplicate check gave no usable answer; no finding was merged.']);
  assert.deepEqual(unmerged.method.duplicateCheck, { groups: 1, failed: 1, merged: 0, refused: 0 }, 'An answer without usable JSON compared nothing: the check failed.');
  // JSON without a list of merges, also after the correction turns, decided nothing either: an empty list would
  // have said that nothing repeats, a missing one says nothing.
  const silent = await context(t, twice({ dedupe: async () => JSON.stringify({ status: 'COMPLETE' }) }));
  const undecided = await runReview(silent.ctx, silent.run, silent.request);
  assert.deepEqual([rows(undecided), undecided.method.duplicateCheck, silent.of('dedupe').length, silent.of('dedupe')[0].repairs.length],
    [['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED'], { groups: 1, failed: 1, merged: 0, refused: 0 }, 1, 2]);
  assert.match(silent.of('dedupe')[0].repairs[0], /"merged" must be an array/);
  // A check whose input cannot be prepared (its private data write fails) fails alone: every finding stays and the rating runs.
  const unwritable = await context(t, twice({ dedupe: async () => { throw new Error('must not run'); } }));
  const store = await unwritable.ctx.dataFor();
  unwritable.ctx.dataFor = async () => ({ ...store, pack: async (value, size) => { if (size === 40000) throw new Error('disk full'); return store.pack(value, size); } });
  const prepared = await runReview(unwritable.ctx, unwritable.run, unwritable.request);
  assert.deepEqual([rows(prepared), prepared.method.duplicateCheck, unwritable.of('dedupe').length, unwritable.of('rating').length],
    [['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED'], { groups: 1, failed: 1, merged: 0, refused: 0 }, 0, 1]);
  assert.deepEqual(prepared.reviewWarnings, ['The duplicate check of /src/a.ts failed (disk full); its 3 findings stay reported and may include duplicates.']);
  // One session's two findings in a file are that reviewer's two findings: no check, whatever the number of passes.
  const alone = await context(t, { files: ['/src/a.ts', '/src/b.ts'], models: { reviewers: ['p/a', 'p/b'] }, dedupe: async () => { throw new Error('must not run'); },
    behave: reviewer((payload, pass) => pass === 0 ? [finding('F-1', 'head:/src/a.ts:1'), finding('F-2', 'head:/src/a.ts:1', 'Another defect on that line')] : [finding('F-1', 'head:/src/b.ts:1')]) });
  const same = await runReview(alone.ctx, alone.run, alone.request);
  assert.equal(alone.of('dedupe').length, 0);
  assert.deepEqual([same.shards.duplicateChecks, same.method.duplicateCheck, rows(same)], [0, { groups: 0, failed: 0, merged: 0, refused: 0 }, ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']]);
  assert.equal(alone.notices.some(message => /Duplicate check/.test(message)), false);
});

test('a record merged as an exact duplicate into a finding the duplicate check merged in turn names the finding that stays', async t => {
  // Passes 1 and 2 file the very same record; pass 3 files the defect in other words. The runtime keeps one of the
  // identical records, and the duplicate check merges it into pass 3's.
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/a', 'p/b'] },
    behave: reviewer((payload, pass) => [finding('F-1', 'head:/src/a.ts:1', pass < 2 ? 'The guard is dropped' : 'Missing guard before the call')]),
    dedupe: async ({ payload }) => {
      assert.deepEqual(payload.assignment.findings.map(x => [x.id, x.session]), [['F-1', '1/1 pass 1 + 1/1 pass 2'], ['F-3', '1/1 pass 3']]);
      return JSON.stringify({ status: 'COMPLETE', merged: [{ id: 'F-1', mergedInto: 'F-3', reason: 'Same guard.' }], report: '' });
    } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(final), ['F-1:MERGED>F-3', 'F-2:MERGED>F-3', 'F-3:REPORTED']);
  assert.equal(final.dispositions[1].reason, 'Identical in every field to F-1. [Runtime: exact duplicate.]', 'The reason still says what the record was identical to.');
  assert.deepEqual(final.dispositions[2].sessions, ['1/1 pass 3', '1/1 pass 1', '1/1 pass 2']);
});

test('duplicateGroups: reported findings on one side of one file, where two could be merged at all', () => {
  const row = (id, location, sessions, status = 'REPORTED') => ({ id, status, ...(status === 'REPORTED' ? { finding: { location } } : status === 'MERGED' ? { mergedFinding: { location } } : { partialFinding: { location } }), sessions });
  const groups = duplicateGroups([
    row('F-1', 'head:/src/b.ts:4', ['1/1 pass 1']), row('F-2', 'head:/src/b.ts:90-95', ['1/1 pass 2']),
    // BASE and HEAD of a path are different texts: their findings are never compared.
    row('F-3', 'base:/src/b.ts:4', ['1/1 pass 1']), row('F-4', 'head:/src/a.ts:1', ['1/1 pass 1']), row('F-5', 'base:/src/a.ts:1', ['1/1 pass 1']), row('F-6', 'base:/src/a.ts:7', ['1/1 pass 2']),
    // One session's findings alone, and findings that are not reported, make no group.
    row('F-7', 'head:/src/c.ts:1', ['1/1 pass 1']), row('F-8', 'head:/src/c.ts:2', ['1/1 pass 1']),
    row('F-9', 'head:/src/d.ts:1', ['1/1 pass 1']), row('F-10', 'head:/src/d.ts:1', ['1/1 pass 2'], 'NEEDS_INFO'), row('F-11', 'head:/src/d.ts:1', ['1/1 pass 2'], 'MERGED'),
    // A location without a side is HEAD's.
    row('F-12', '/src/e.ts:3', ['1/2']), row('F-13', 'head:/src/e.ts:8', ['2/2']),
  ]);
  assert.deepEqual(groups.map(group => [group.side, group.path, group.items.map(item => item.id)]), [['base', '/src/a.ts', ['F-5', 'F-6']], ['head', '/src/b.ts', ['F-1', 'F-2']], ['head', '/src/e.ts', ['F-12', 'F-13']]]);
  // A finding that stands for identical reports of two sessions shares each of them.
  const stands = row('F-1', 'head:/src/a.ts:1', ['1/1 pass 1', '1/1 pass 2']);
  assert.deepEqual(duplicateGroups([stands, row('F-2', 'head:/src/a.ts:2', ['1/1 pass 2'])]), [], 'Nothing here could be merged: no check.');
  assert.deepEqual(duplicateGroups([stands, row('F-2', 'head:/src/a.ts:2', ['1/1 pass 2']), row('F-3', 'head:/src/a.ts:3', ['1/1 pass 3'])]).map(group => group.items.map(item => item.id)), [['F-1', 'F-2', 'F-3']]);
  assert.deepEqual(duplicateGroups([]), []);
  assert.deepEqual(duplicateGroups([row('F-1', 'no place', ['1/1 pass 1']), row('F-2', 'no place', ['1/1 pass 2'])]), []);
});

test('where an answer names one of its own findings, it names that finding\'s review ID afterwards; code stays as written', async t => {
  // Two passes over one file; each pass's first finding names its second by the ID the answer gave it, in its text and
  // in quoted source, and its notes and gaps name both.
  const f = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': lines(20) }, models: { reviewers: ['p/a', 'p/b'] }, behave: async ({ payload, pass, read }) => {
    read('/src/a.ts');
    const [first, second] = [payload.assignment.firstFindingId, `F-${Number(payload.assignment.firstFindingId.slice(2)) + 1}`];
    assert.equal(first, 'F-1001', 'Every pass of the shard gets its range.');
    return answer(payload, [finding(first, `head:/src/a.ts:${pass ? 9 : 3}`, `Pass ${pass + 1}: the cause of ${second}`,
      { evidence: `See ${second}; the source has \`case "F-1001":\`, and the table has "F-1002" as a key.\n\n\`\`\`ts\nconst next = F-1002;\n\`\`\`` }),
    finding(second, `head:/src/a.ts:${pass ? 12 : 6}`, `Pass ${pass + 1}: the effect`)], { report: `${first} and ${second} are one chain.`, status: 'PARTIAL', coverage: { files: payload.assignment.files, gaps: [`The callers of ${second} were not read.`] } });
  } });
  const final = await runReview(f.ctx, f.run, f.request);
  // By place: pass 1's findings on lines 3 and 6 are F-1 and F-2, pass 2's on lines 9 and 12 are F-3 and F-4. Each
  // answer's references name its own findings' review IDs; a code span, a fenced block and an ID between quotes stay
  // as written, and the answer's own IDs stay on record beside the review's.
  const quoted = '; the source has `case "F-1001":`, and the table has "F-1002" as a key.\n\n```ts\nconst next = F-1002;\n```';
  assert.deepEqual(final.dispositions.map(d => [d.id, d.localId, d.finding.summary, d.finding.evidence]), [
    ['F-1', 'F-1001', 'Pass 1: the cause of F-2', `See F-2${quoted}`],
    ['F-2', 'F-1002', 'Pass 1: the effect', 'HEAD `x` drops the guard; BASE kept it.'],
    ['F-3', 'F-1001', 'Pass 2: the cause of F-4', `See F-4${quoted}`],
    ['F-4', 'F-1002', 'Pass 2: the effect', 'HEAD `x` drops the guard; BASE kept it.']]);
  assert.deepEqual(final.findings.map(row => row.summary), ['Pass 1: the cause of F-2', 'Pass 1: the effect', 'Pass 2: the cause of F-4', 'Pass 2: the effect']);
  assert.match(final.report, /### Reviewer 1 of 2\n\nF-1 and F-2 are one chain\.\n\n### Reviewer 2 of 2\n\nF-3 and F-4 are one chain\./);
  assert.deepEqual(Object.values(final.coverage).map(entry => entry.gaps), [['The callers of F-2 were not read.'], ['The callers of F-4 were not read.']]);
  // What the later stages are given names the review's IDs too.
  assert.deepEqual(f.of('rating')[0].payload.assignment.findings.map(row => row.summary), ['Pass 1: the cause of F-2', 'Pass 1: the effect', 'Pass 2: the cause of F-4', 'Pass 2: the effect']);
  // An answer that left its range and numbered from F-1 names its own findings by IDs that others have in the review:
  // they are its own, so they become its findings' review IDs.
  const left = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': lines(20) }, models: { reviewers: ['p/a', 'p/b'] }, behave: async ({ payload, pass, read }) => {
    read('/src/a.ts');
    return pass ? answer(payload, [finding('F-1', 'head:/src/a.ts:9', 'Pass 2 numbered from F-1'), finding('F-2', 'head:/src/a.ts:12', 'Caused by F-1')], { report: 'F-1 is the one that matters.' })
      : answer(payload, [finding(payload.assignment.firstFindingId, 'head:/src/a.ts:3', 'Pass 1 kept its range')], { report: 'Nothing else stood out.' });
  } });
  const outside = await runReview(left.ctx, left.run, left.request);
  assert.deepEqual(outside.dispositions.map(d => [d.id, d.localId, d.finding.summary]), [['F-1', 'F-1001', 'Pass 1 kept its range'], ['F-2', 'F-1', 'Pass 2 numbered from F-2'], ['F-3', 'F-2', 'Caused by F-2']]);
  assert.match(outside.report, /### Reviewer 1 of 2\n\nNothing else stood out\.\n\n### Reviewer 2 of 2\n\nF-2 is the one that matters\./);
});

test('renameReferences: an answer\'s own IDs outside code become the review\'s; code, quoted IDs and other IDs stay', () => {
  const ids = new Map([['F-1001', 'F-1'], ['F-1002', 'F-2'], ['F-1', 'F-3']]);
  for (const [text, renamed] of [
    ['See F-1002; the source has `case "F-1001":`.', 'See F-2; the source has `case "F-1001":`.'],
    ['case "F-1001": and \'F-1002\' are literals; F-1002 and F-1001 are references.', 'case "F-1001": and \'F-1002\' are literals; F-2 and F-1 are references.'],
    ['```js\nconst id = F-1001;\n```\nAfter the block F-1001 and F-1.', '```js\nconst id = F-1001;\n```\nAfter the block F-1 and F-3.'],
    ['~~~\nF-1002 in a fence of tildes\n~~~\nthen F-1002', '~~~\nF-1002 in a fence of tildes\n~~~\nthen F-2'],
    ['A span of two: ``code `F-1001` inside`` then F-1001', 'A span of two: ``code `F-1001` inside`` then F-1'],
    ['An unclosed ` takes the rest as code: F-1001', 'An unclosed ` takes the rest as code: F-1001'],
    ['F-1001s F-10010 XF-1001 F-1001-x (F-1002), F-1002. F-1002\'s F-12', 'F-1001s F-10010 XF-1001 F-1001-x (F-2), F-2. F-2\'s F-12'],
    // Emphasis is no name: _F-1001_ is the ID, foo_F-1001 and F-1001_bar are names.
    ['Compare _F-1001_ and __F-1002__, not foo_F-1001 or F-1001_bar.', 'Compare _F-1_ and __F-2__, not foo_F-1001 or F-1001_bar.'],
    // A fence ends at a line of its own character, as long as its opening or longer, and nothing else.
    ['```js\nconst s = "```"; // F-1001\n```\nThen F-1001.', '```js\nconst s = "```"; // F-1001\n```\nThen F-1.'],
    ['```\ncode F-1002\n````\nAfter the block F-1002.', '```\ncode F-1002\n````\nAfter the block F-2.'],
    // An unclosed span is code to the end of its paragraph only; a text written next to the ID is no name.
    ['Inline `F-1001` and F-1002; unclosed ` F-1001\n\nNext paragraph F-1001.', 'Inline `F-1001` and F-2; unclosed ` F-1001\n\nNext paragraph F-1.'],
    ['見F-1002的說明。', '見F-2的說明。'],
    // Text with CRLF line ends keeps its fences; an escaped backtick opens no span; a hyphen next to an underscore
    // run makes the ID part of a name.
    ['~~~\r\nF-1002 in code\r\n~~~\r\nafter F-1002', '~~~\r\nF-1002 in code\r\n~~~\r\nafter F-2'],
    ['An escaped \\` then See F-1001.', 'An escaped \\` then See F-1.'],
    ['topic-_F-1001 and x-_F-1001_-y, but _F-1001_.', 'topic-_F-1001 and x-_F-1001_-y, but _F-1_.'],
  ]) assert.equal(renameReferences(text, ids), renamed, text);
  assert.deepEqual([renameReferences('F-1001', new Map()), renameReferences('F-1001', undefined), renameReferences(undefined, ids)], ['F-1001', 'F-1001', undefined]);
});

test('findings on the same line stay separate; only records identical in every field are removed, also across passes', async t => {
  const f = await context(t, { files: ['/src/pay.ts'], behave: reviewer(() => {
    const authz = finding('F-1', 'head:/src/pay.ts:1', 'The permission check runs after the charge');
    return [authz, finding('F-2', 'head:/src/pay.ts:1', 'A retry charges the card twice'), { ...authz, id: 'F-3' }];
  }) });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:MERGED>F-1']);
  assert.equal(final.dispositions[2].reason, 'Identical in every field to F-1. [Runtime: exact duplicate.]');
  assert.equal(final.dispositions[2].mergedFinding.summary, 'The permission check runs after the charge');
  assert.deepEqual(final.reviewWarnings, ['Removed 1 exact duplicate finding(s); findings that differ in any field are kept.']);
  assert.equal(f.of('dedupe').length, 0);
  // Two passes that file the very same record: the runtime removes the copy itself, and the finding that stays
  // stands for both sessions. No model is asked, since nothing is left to compare.
  const two = await context(t, { files: ['/src/pay.ts'], models: { reviewers: ['p/a', 'p/a'] }, dedupe: async () => { throw new Error('must not run'); },
    behave: reviewer(() => [finding('F-1', 'head:/src/pay.ts:1', 'The   permission check\nruns after the charge')]) });
  const merged = await runReview(two.ctx, two.run, two.request);
  assert.deepEqual(rows(merged), ['F-1:REPORTED', 'F-2:MERGED>F-1']);
  assert.deepEqual(merged.dispositions[0].sessions, ['1/1 pass 1', '1/1 pass 2']);
  assert.equal(merged.dispositions[0].alsoReported, undefined);
  assert.deepEqual(two.of('rating')[0].payload.assignment.findingIds, ['F-1']);
  // A location is compared as it is: two files whose names differ only in their spaces are two places.
  const spaced = await context(t, { files: ['/src/a b.ts', '/src/a  b.ts'], models: { reviewers: ['p/a', 'p/a'] },
    behave: reviewer((payload, pass) => [finding('F-1', `head:${pass ? '/src/a  b.ts' : '/src/a b.ts'}:1`, 'The same text in both files')]) });
  const apart = await runReview(spaced.ctx, spaced.run, spaced.request);
  assert.deepEqual(apart.dispositions.map(d => `${d.id}:${d.status}:${d.finding?.location}`), ['F-1:REPORTED:head:/src/a  b.ts:1', 'F-2:REPORTED:head:/src/a b.ts:1']);
  // A difference in any field keeps both, and they go to the duplicate check.
  const near = await context(t, { files: ['/src/pay.ts'], models: { reviewers: ['p/a', 'p/a'] },
    behave: reviewer((payload, pass) => [finding('F-1', 'head:/src/pay.ts:1', 'The permission check runs after the charge', { severity: pass ? 'high' : 'medium' })]) });
  const both = await runReview(near.ctx, near.run, near.request);
  assert.deepEqual([rows(both), near.of('dedupe').length], [['F-1:REPORTED', 'F-2:REPORTED'], 1]);
  // Text is compared character for character: whitespace inside quoted code can name two different keys.
  const keys = await context(t, { files: ['/src/pay.ts'], behave: reviewer(() => [
    finding('F-1', 'head:/src/pay.ts:1', 'A key the table lacks', { evidence: 'The table has no entry for `"a b"`.' }),
    finding('F-2', 'head:/src/pay.ts:1', 'A key the table lacks', { evidence: 'The table has no entry for `"a  b"`.' })]) });
  assert.deepEqual(rows(await runReview(keys.ctx, keys.run, keys.request)), ['F-1:REPORTED', 'F-2:REPORTED']);
  // Two passes that file the same records, each naming its own other finding: each names a finding of its own pass,
  // so the two texts name different findings, are no copies, and go to the duplicate check. Once the merges are
  // settled, a text that names a merged finding names the one that stays.
  const chain = await context(t, { files: ['/src/pay.ts'], models: { reviewers: ['p/a', 'p/a'] },
    behave: reviewer(payload => [finding(payload.assignment.firstFindingId, 'head:/src/pay.ts:1', 'The charge runs twice', { suggestion: 'Fix it with F-1002.' }),
      finding('F-1002', 'head:/src/pay.ts:2', 'The retry has no key')]) });
  const copies = await runReview(chain.ctx, chain.run, chain.request);
  assert.deepEqual(rows(copies), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED', 'F-4:MERGED>F-3']);
  assert.deepEqual([copies.dispositions[0].finding.suggestion, copies.dispositions[1].finding.suggestion, copies.dispositions[3].mergedFinding.suggestion], ['Fix it with F-3.', 'Fix it with F-3.', 'Restore the guard; add a regression case.']);
  assert.equal(chain.of('dedupe').length, 1);
  // A finding that names itself names itself in each copy: such copies are removed.
  const selfish = await context(t, { files: ['/src/pay.ts'], models: { reviewers: ['p/a', 'p/a'] }, dedupe: async () => { throw new Error('must not run'); },
    behave: reviewer(payload => [finding(payload.assignment.firstFindingId, 'head:/src/pay.ts:1', `${payload.assignment.firstFindingId}: the charge runs twice`)]) });
  const itself = await runReview(selfish.ctx, selfish.run, selfish.request);
  assert.deepEqual([rows(itself), itself.dispositions[0].finding.summary, itself.dispositions[1].mergedFinding.summary], [['F-1:REPORTED', 'F-2:MERGED>F-1'], 'F-1: the charge runs twice', 'F-1: the charge runs twice']);
});

test('a text that names a finding merged into another names the finding that stays, whichever merge it was', async t => {
  // Pass 1 files the cause on line 1; pass 2 files the cause there too and, on line 2, an effect that names it. The
  // review gives them F-1, F-2 (pass 2's cause) and F-3, and F-2 is merged into F-1: as an exact copy, or by the
  // duplicate check. F-3 then names F-1, which a person can see and exclude.
  const cause = (text = 'The guard is dropped') => finding('F-1001', 'head:/src/a.ts:1', text);
  for (const [name, second, dedupe] of [
    ['an exact copy', cause(), noDuplicates],
    ['the duplicate check', cause('The same guard is missing'), async () => JSON.stringify({ status: 'COMPLETE', report: '',
      merged: [{ id: 'F-2', mergedInto: 'F-1', reason: 'Same root cause and correction.' }] })],
  ]) {
    const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, dedupe,
      behave: reviewer((payload, pass) => pass === 0 ? [cause()] : [second, finding('F-1002', 'head:/src/a.ts:2', 'The retry runs twice', { evidence: 'See F-1001 for the cause.' })]) });
    const final = await runReview(f.ctx, f.run, f.request);
    assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-3:REPORTED'], name);
    assert.equal(final.dispositions[2].finding.evidence, 'See F-1 for the cause.', name);
    assert.equal(final.findings[2].evidence, 'See F-1 for the cause.', name);
  }
  // An ID the parser had to give a finding is none the answer's text can mean: "F-1" below names another review.
  // The finding without an ID stands second, so the review gives its generated F-1 the ID F-2: a capture would show.
  const g = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [finding('F-1001', 'head:/src/a.ts:1', 'Compare the earlier review\'s F-1'),
    { ...finding('F-1001', 'head:/src/a.ts:2', 'A finding without an ID'), id: undefined }]) });
  const generated = await runReview(g.ctx, g.run, g.request);
  assert.deepEqual(generated.dispositions.map(d => [d.id, d.localId, d.finding.summary]), [['F-1', 'F-1001', 'Compare the earlier review\'s F-1'], ['F-2', 'F-1', 'A finding without an ID']]);
  // A text that only looks like a reference is no copy of one that is: the key tells them apart.
  const looks = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': lines(20) }, models: { reviewers: ['p/a', 'p/b'] }, behave: reviewer((payload, pass) => pass === 0
    ? [finding('F-1001', 'head:/src/a.ts:1', 'The cause'), finding('F-1002', 'head:/src/a.ts:3', 'The effect', { evidence: 'See F-1001.' })]
    : [finding('F-1001', 'head:/src/a.ts:3', 'The effect', { evidence: 'See F-1.' })]) });
  const apart = await runReview(looks.ctx, looks.run, looks.request);
  assert.deepEqual(rows(apart), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']);
});

// ------------------------------------------------------------------ severity rating

// Two passes file their findings at levels of their own: pass 1 low, pass 2 high.
const rated = (rate, extra = {}) => ({ files: ['/src/a.ts', '/src/b.ts'], models: { reviewers: ['p/a', 'p/b'] }, rate, ...extra,
  behave: reviewer((payload, pass) => pass === 0 ? [finding('F-1', 'head:/src/a.ts:1', 'A core path fails', { severity: 'low' }), finding('F-2', 'head:/src/b.ts:1', 'A label is misspelled', { severity: 'low' })]
    : [finding('F-1', 'head:/src/b.ts:2', 'Stored data is lost', { severity: 'high' })]) });

/** The rows that hold the rating's reason, and what it says. */
const reasons = final => final.dispositions.filter(row => Object.hasOwn(row, 'ratingReason')).map(row => `${row.id}: ${row.ratingReason}`);

test('rater false: no rating session runs and every finding keeps the level its reviewer gave it', async t => {
  const f = await context(t, rated(async () => { throw new Error('must not run'); }, { models: { reviewers: ['p/a', 'p/b'], rater: false } }));
  const final = await runReview(f.ctx, f.run, f.request);
  assert.equal(f.of('rating').length, 0);
  assert.deepEqual(final.dispositions.map(d => `${d.id}:${d.finding.severity}:${d.reviewerSeverity}:${d.ratedSeverity}`), ['F-1:low:low:undefined', 'F-2:low:low:undefined', 'F-3:high:high:undefined']);
  assert.deepEqual(reasons(final), []);
  assert.deepEqual(final.method.rating, { state: 'off', sessions: 0, failed: 0, rated: 0, kept: 0 });
  assert.equal(final.shards.ratings, 0);
  assert.equal(final.status, 'COMPLETE');
  assert.equal(f.notices.some(message => /Severity rating/.test(message)), false);
  assert.deepEqual(final.reviewWarnings.filter(warning => /rating/i.test(warning)), []);
});

test('severity rating: a session that reads the code and is told no earlier level sets the final one', async t => {
  const answerRating = async () => JSON.stringify({ status: 'COMPLETE', report: '', ratings: [
    { id: 'F-1', severity: 'high', reason: 'A core path fails.' }, { id: 'F-2', severity: 'low', reason: 'Cosmetic.' }, { id: 'F-3', severity: 'medium', reason: 'Recoverable.' }] });
  const f = await context(t, rated(answerRating));
  const final = await runReview(f.ctx, f.run, f.request);
  const raters = f.of('rating');
  assert.deepEqual(raters.map(call => [call.role, call.label]), [['azpr-review-rating', '']]);
  const { payload } = raters[0];
  // The rater gets the finding text, what the change is for and which files it changes: no PR identity, commit or tool data.
  assert.deepEqual(Object.keys(payload).sort(), ['assignment', 'change', 'outputLanguage']);
  assert.deepEqual(payload.change, { title: 'Fixture PR', description: 'Fixture description' });
  assert.deepEqual(Object.keys(payload.assignment).sort(), ['changedFiles', 'changedFilesComplete', 'findingIds', 'findings', 'kind']);
  assert.equal(payload.assignment.kind, 'rating');
  assert.deepEqual(payload.assignment.findingIds, ['F-1', 'F-2', 'F-3']);
  assert.deepEqual([payload.assignment.changedFiles, payload.assignment.changedFilesComplete], [[{ path: '/src/a.ts', changeType: ['edit'] }, { path: '/src/b.ts', changeType: ['edit'] }], true]);
  // Of a finding: its text and its place. No level, and nothing about which pass, model or session reported it or how often.
  for (const x of payload.assignment.findings) {
    assert.deepEqual(Object.keys(x).sort(), ['counterevidence', 'evidence', 'id', 'location', 'suggestion', 'summary'], x.id);
    assert.ok(x.summary && x.evidence && x.counterevidence && x.suggestion && x.location, x.id);
  }
  assert.doesNotMatch(JSON.stringify(payload), /"severity"|"low"|"high"|pass|session|p\/a|p\/b|alsoReported|reviewer/);
  for (const known of [f.request.prUrl, f.azure.state.head, f.azure.state.base, f.azure.state.head.slice(0, 7)]) assert.equal(JSON.stringify(payload).includes(known), false, known);
  // The rating is the final level; the reviewer's own stays on record beside it.
  assert.deepEqual(final.dispositions.map(d => `${d.id}:${d.status}:${d.finding.severity}:${d.reviewerSeverity}:${d.ratedSeverity}`),
    ['F-1:REPORTED:high:low:high', 'F-2:REPORTED:low:low:low', 'F-3:REPORTED:medium:high:medium']);
  // Why, where the level is another than the reviewer's: on the finding's row, and in no field of the finding.
  assert.deepEqual(reasons(final), ['F-1: A core path fails.', 'F-3: Recoverable.']);
  assert.ok(final.dispositions.every(row => !Object.hasOwn(row.finding, 'ratingReason')));
  // Without a named rater, the first reviewer's model rates.
  assert.deepEqual(final.method.rating, { state: 'first', model: 'p/a', basis: 'source', sessions: 1, failed: 0, rated: 3, kept: 0 });
  assert.equal(final.shards.ratings, 1);
  assert.equal(final.status, 'COMPLETE');
  assert.ok(f.notices.includes('Severity rating: 3 finding(s) in 1 session(s).'));
  assert.deepEqual(final.reviewWarnings.filter(warning => /rating/i.test(warning)), []);
  // A named rater is recorded as such.
  const named = await context(t, rated(answerRating, { models: { reviewers: ['p/a', 'p/b'], rater: 'p/x#high' } }));
  assert.deepEqual((await runReview(named.ctx, named.run, named.request)).method.rating, { state: 'named', model: 'p/x#high', basis: 'source', sessions: 1, failed: 0, rated: 3, kept: 0 });
  // A level that came with no reason, or with none that is a text, is the level all the same.
  for (const reason of [undefined, '', '  \n', null]) {
    const silent = await context(t, rated(async () => JSON.stringify({ status: 'COMPLETE', report: '', ratings: [{ id: 'F-1', severity: 'high', reason }, { id: 'F-2', severity: 'low', reason }, { id: 'F-3', severity: 'medium', reason: ' Recoverable. ' }] })));
    const unsaid = await runReview(silent.ctx, silent.run, silent.request);
    assert.deepEqual([unsaid.dispositions.map(d => d.finding.severity), reasons(unsaid)], [['high', 'low', 'medium'], ['F-3: Recoverable.']], String(reason));
  }
  // A long description is cut; the title is not part of what a model may be told to do.
  const long = await context(t, rated(answerRating));
  const snapshot = long.ctx.azure.snapshot;
  long.ctx.azure = { ...long.ctx.azure, snapshot: async (...args) => ({ ...(await snapshot(...args)), description: 'd'.repeat(5000) }) };
  await runReview(long.ctx, long.run, long.request);
  assert.equal(long.of('rating')[0].payload.change.description, `${'d'.repeat(4000)} […]`);
  // Where Azure DevOps names no merge base, BASE is the target branch as it is: the rating, which reads BASE too, is
  // told so, as a reviewer is by its snapshot. Without it, what only that branch has reads as removed by the PR.
  const tip = await context(t, rated(answerRating));
  tip.azure.state.base = null;
  await runReview(tip.ctx, tip.run, tip.request);
  assert.equal(tip.of('review')[0].payload.snapshot.baseKind, 'target');
  assert.deepEqual(tip.of('rating')[0].payload.change, { title: 'Fixture PR', description: 'Fixture description',
    base: 'Azure DevOps reported no merge base, so BASE is the tip of the target branch: besides what this pull request changes, BASE and HEAD can differ in what that branch changed since.' });
});

test('severity rating: what it is given is the same whatever levels the reviewers gave and however many of them reported a finding', async t => {
  // The second pass reports nothing, or once more the finding in the file named by `repeated`, in other words.
  const given = async (levels, repeated) => {
    const f = await context(t, { files: ['/src/a.ts', '/src/b.ts'], models: { reviewers: ['p/a', 'p/b'] },
      dedupe: async ({ payload: { assignment: { findingIds: [kept, again] } } }) => JSON.stringify({ status: 'COMPLETE', report: '', merged: [{ id: again, mergedInto: kept, reason: 'The same defect.' }] }),
      behave: reviewer((payload, pass) => pass === 0 ? [finding('F-1', 'head:/src/a.ts:1', 'A core path fails', { severity: levels[0] }), finding('F-2', 'head:/src/b.ts:1', 'A label is misspelled', { severity: levels[1] })]
        : repeated ? [finding('F-1', `head:${repeated}:1`, 'The same in other words', { severity: 'low' })] : []) });
    const final = await runReview(f.ctx, f.run, f.request);
    return { input: JSON.stringify(f.of('rating').map(call => call.payload)), record: final.dispositions.map(d => `${d.id}:${d.status}:${d.reviewerSeverity}:${d.alsoReported?.length ?? 0}`) };
  };
  const low = await given(['low', 'low']), high = await given(['high', 'medium']), last = await given(['low', 'low'], '/src/b.ts'), first = await given(['low', 'low'], '/src/a.ts');
  assert.deepEqual([low.record, high.record, last.record, first.record], [['F-1:REPORTED:low:0', 'F-2:REPORTED:low:0'], ['F-1:REPORTED:high:0', 'F-2:REPORTED:medium:0'],
    ['F-1:REPORTED:low:0', 'F-2:REPORTED:low:1', 'F-3:MERGED:low:0'], ['F-1:REPORTED:low:1', 'F-2:MERGED:low:0', 'F-3:REPORTED:low:0']]);
  assert.equal(high.input, low.input);
  assert.equal(last.input, low.input);
  // The IDs are the review's, given before the merges: a report merged ahead of a finding moves that finding's
  // number, as any finding there does. Nothing else differs.
  assert.equal(first.input, low.input.replaceAll('"F-2"', '"F-3"'));
  assert.notEqual(first.input, low.input);
});

test('severity rating degrades per finding: an unrated finding and a failed session keep their reviewer\'s severity', async t => {
  // F-2 and F-3 are left out, also after the correction turns of the same session.
  const partial = await context(t, rated(async () => JSON.stringify({ status: 'COMPLETE', report: '', ratings: [{ id: 'F-1', severity: 'high', reason: 'A core path fails.' }, { id: 'F-9', severity: 'low', reason: 'Not assigned.' }] })));
  const kept = await runReview(partial.ctx, partial.run, partial.request);
  assert.deepEqual(kept.dispositions.map(d => `${d.id}:${d.finding.severity}:${d.ratedSeverity}`), ['F-1:high:high', 'F-2:low:undefined', 'F-3:high:undefined']);
  assert.deepEqual(reasons(kept), ['F-1: A core path fails.']);
  assert.deepEqual(kept.reviewWarnings, ['Severity rating: 2 finding(s) got no usable rating and keep their reviewer\'s severity.']);
  assert.deepEqual(partial.of('rating').map(call => call.repairs.length), [2], 'Corrections stay in the rating session.');
  assert.deepEqual(kept.method.rating, { state: 'first', model: 'p/a', basis: 'source', sessions: 1, failed: 0, rated: 1, kept: 2 });
  assert.equal(kept.status, 'COMPLETE');
  // A rating session that fails changes nothing and is named.
  const failed = await context(t, rated(async () => { throw new Error('rater down'); }));
  const same = await runReview(failed.ctx, failed.run, failed.request);
  assert.deepEqual(same.dispositions.map(d => d.finding.severity), ['low', 'low', 'high']);
  assert.deepEqual(same.reviewWarnings, ['The severity rating failed (rater down); its 3 finding(s) keep their reviewer\'s severity.']);
  assert.deepEqual(same.method.rating, { state: 'first', model: 'p/a', basis: 'source', sessions: 1, failed: 1, rated: 0, kept: 3 });
  assert.equal(same.status, 'COMPLETE');
  // An answer that is not JSON at all: the same outcome, with the reason.
  const prose = await context(t, rated(async () => 'All of them are medium.'));
  const unrated = await runReview(prose.ctx, prose.run, prose.request);
  assert.deepEqual(unrated.dispositions.map(d => d.finding.severity), ['low', 'low', 'high']);
  assert.deepEqual(unrated.reviewWarnings, ['Severity rating: The severity rating gave no usable answer; its 3 finding(s) keep their reviewer\'s severity.']);
  assert.deepEqual(unrated.method.rating, { state: 'first', model: 'p/a', basis: 'source', sessions: 1, failed: 0, rated: 0, kept: 3 });
  assert.deepEqual([reasons(same), reasons(unrated)], [[], []]);
  // Nothing reported, nothing to rate.
  const none = await context(t, { files: ['/a.ts'], rate: async () => { throw new Error('must not run'); }, behave: reviewer(() => []) });
  const empty = await runReview(none.ctx, none.run, none.request);
  assert.equal(none.of('rating').length, 0);
  assert.deepEqual([empty.shards.ratings, empty.method.rating], [0, { state: 'first', model: 'p/a', basis: 'source', sessions: 0, failed: 0, rated: 0, kept: 0 }]);
});

test('severity rating: whatever else a rating says of a finding, only the level changes: every other field stays as its reviewer wrote it', async t => {
  const texts = { summary: 'Rewritten summary', location: 'head:/src/b.ts:9', evidence: 'Rewritten evidence', counterevidence: 'Rewritten counterevidence', suggestion: 'Rewritten suggestion' };
  const f = await context(t, rated(async ({ payload }) => JSON.stringify({ status: 'COMPLETE', report: '',
    ratings: payload.assignment.findingIds.map(id => ({ id, severity: 'medium', reason: 'Another reading of it.', ...texts, finding: texts })) })));
  const final = await runReview(f.ctx, f.run, f.request);
  const { id: _id, ...first } = finding('F-1', 'head:/src/a.ts:1', 'A core path fails'), { id: _second, ...second } = finding('F-2', 'head:/src/b.ts:1', 'A label is misspelled'), { id: _third, ...third } = finding('F-1', 'head:/src/b.ts:2', 'Stored data is lost');
  assert.deepEqual(final.dispositions.map(row => [row.id, row.status, row.ratedSeverity, row.finding]), [['F-1', 'REPORTED', 'medium', first], ['F-2', 'REPORTED', 'medium', second], ['F-3', 'REPORTED', 'medium', third]],
    'The rating must change no field of a finding but its severity.');
  // The answers' findings on record are the reviewers' own, their level included.
  assert.deepEqual(final.findings.map(({ id, origin: _origin, ...filed }) => [id, filed]), [['F-1', { ...first, severity: 'low' }], ['F-2', { ...second, severity: 'low' }], ['F-3', { ...third, severity: 'high' }]]);
});

// One reviewer that files `count` findings on lines of their own of one file.
const many = (count, extra) => ({ files: ['/src/a.ts'], sources: { '/src/a.ts': lines(60) },
  behave: reviewer(() => Array.from({ length: count }, (_, i) => finding(`F-${i + 1}`, `head:/src/a.ts:${i + 1}`, `Defect ${i + 1}`))), ...extra });
const levels = final => final.dispositions.map(d => d.finding.severity);

test('severity rating: a session rates at most eight findings, in the review\'s order, and each answers for its own', async t => {
  const f = await context(t, many(20, { rate: async ({ payload }) => ratings(payload, payload.assignment.findingIds.length === 8 ? 'high' : 'low') }));
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(f.of('rating').map(call => [call.label, call.payload.assignment.findingIds.map(id => Number(id.slice(2)))]),
    [['batch 1 of 3', [1, 2, 3, 4, 5, 6, 7, 8]], ['batch 2 of 3', [9, 10, 11, 12, 13, 14, 15, 16]], ['batch 3 of 3', [17, 18, 19, 20]]]);
  assert.deepEqual(levels(final), [...Array(16).fill('high'), ...Array(4).fill('low')]);
  assert.equal(final.shards.ratings, 3);
  assert.deepEqual(final.method.rating, { state: 'first', model: 'p/a', basis: 'source', sessions: 3, failed: 0, rated: 20, kept: 0 });
  assert.ok(f.notices.includes('Severity rating: 20 finding(s) in 3 session(s).'));
  // One of the sessions fails: its findings keep their level, the others are rated.
  const some = await context(t, many(20, { rate: async ({ payload }) => { if (payload.assignment.findingIds.length === 4) throw new Error('rater down'); return ratings(payload, 'high'); } }));
  const mixed = await runReview(some.ctx, some.run, some.request);
  assert.deepEqual(levels(mixed), [...Array(16).fill('high'), ...Array(4).fill('medium')]);
  assert.deepEqual(mixed.method.rating, { state: 'first', model: 'p/a', basis: 'source', sessions: 3, failed: 1, rated: 16, kept: 4 });
  assert.deepEqual(mixed.reviewWarnings.filter(w => /severity rating/i.test(w)), ['The severity rating (batch 3 of 3) failed (rater down); its 4 finding(s) keep their reviewer\'s severity.']);
  // Two batches that fail alike are two warnings, in their order also where the later one ends first: each says which
  // batch it is, so neither hides the other.
  const second = Promise.withResolvers();
  const both = await context(t, many(16, { rate: async ({ payload }) => {
    if (payload.assignment.findingIds[0] === 'F-1') { await second.promise; await new Promise(setImmediate); } else second.resolve();
    throw new Error('rater down');
  } }));
  const failed = await runReview(both.ctx, both.run, both.request);
  assert.deepEqual(failed.reviewWarnings.filter(w => /severity rating/i.test(w)), [1, 2].map(n => `The severity rating (batch ${n} of 2) failed (rater down); its 8 finding(s) keep their reviewer's severity.`));
  // So do two batches that each leave a finding unrated.
  const gaps = await context(t, many(16, { rate: async ({ payload }) => JSON.stringify({ status: 'COMPLETE', report: '', ratings: payload.assignment.findingIds.slice(1).map(id => ({ id, severity: 'low', reason: 'Fixture rating.' })) }) }));
  const unrated = await runReview(gaps.ctx, gaps.run, gaps.request);
  assert.deepEqual(unrated.reviewWarnings.filter(w => /severity rating/i.test(w)), [1, 2].map(n => `Severity rating (batch ${n} of 2): 1 finding(s) got no usable rating and keep their reviewer's severity.`));
  // And two that answer in prose: each warning says how many findings of its batch keep their level.
  const prose = await context(t, many(10, { rate: async () => 'All of them are medium.' }));
  const unread = await runReview(prose.ctx, prose.run, prose.request);
  assert.deepEqual(unread.reviewWarnings.filter(w => /severity rating/i.test(w)), [8, 2].map((count, i) => `Severity rating (batch ${i + 1} of 2): The severity rating gave no usable answer; its ${count} finding(s) keep their reviewer's severity.`));
  assert.deepEqual([unread.method.rating.rated, unread.method.rating.kept], [0, 10]);
});

test('severity rating: a session that fills its context or reaches the output limit is split in two, down to one finding; none is lost', async t => {
  const full = (failureClass = 'overflow') => Object.assign(new Error('The context is full.'), { failureClass });
  // Of ten findings, the first batch of eight fills its context, and so does its second half; its parts are rated.
  const f = await context(t, many(10, { rate: async ({ payload }) => {
    const { findingIds } = payload.assignment;
    if (findingIds.length === 8) throw full();
    if (findingIds.join() === 'F-5,F-6,F-7,F-8') throw full('output-limit');
    return ratings(payload, findingIds.includes('F-7') ? 'high' : 'low');
  } }));
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(f.of('rating').map(call => [call.label, call.payload.assignment.findingIds.join(' ')]).sort(), [
    ['batch 1 of 2', 'F-1 F-2 F-3 F-4 F-5 F-6 F-7 F-8'], ['batch 1a of 2', 'F-1 F-2 F-3 F-4'], ['batch 1b of 2', 'F-5 F-6 F-7 F-8'],
    ['batch 1ba of 2', 'F-5 F-6'], ['batch 1bb of 2', 'F-7 F-8'], ['batch 2 of 2', 'F-9 F-10']]);
  assert.deepEqual(levels(final), ['low', 'low', 'low', 'low', 'low', 'low', 'high', 'high', 'low', 'low']);
  // The sessions that count are those whose outcome does: three parts of the first batch, and the second.
  assert.deepEqual([final.method.rating, final.shards.ratings], [{ state: 'first', model: 'p/a', basis: 'source', sessions: 4, failed: 0, rated: 10, kept: 0 }, 4]);
  assert.deepEqual(f.notices.filter(message => /^Severity rating \(/.test(message)), ['Severity rating (batch 1 of 2) reached its context limit on 8 findings; splitting them in two.',
    'Severity rating (batch 1b of 2) reached the model\'s output limit in its answer on 4 findings; splitting them in two.']);
  assert.deepEqual(final.reviewWarnings.filter(w => /severity rating/i.test(w)), []);
  // One finding alone has nothing to split: it keeps its reviewer's level and is named, and the other half counts.
  const alone = await context(t, many(2, { rate: async ({ payload }) => { if (payload.assignment.findingIds.includes('F-2')) throw full(); return ratings(payload, 'high'); } }));
  const rest = await runReview(alone.ctx, alone.run, alone.request);
  assert.deepEqual([levels(rest), rest.dispositions.map(d => d.ratedSeverity)], [['high', 'medium'], ['high', undefined]]);
  assert.deepEqual(rest.method.rating, { state: 'first', model: 'p/a', basis: 'source', sessions: 2, failed: 1, rated: 1, kept: 1 });
  assert.deepEqual(rest.reviewWarnings.filter(w => /severity rating/i.test(w)), ['The severity rating (batch 1b of 1) failed (The context is full.); its 1 finding(s) keep their reviewer\'s severity.']);
  // The parts of one batch, each with an end of its own: one half is split again and one of its findings fails alone,
  // the other half rates one of its two. The counts add up to the four findings, and each warning names its part.
  const parts = await context(t, many(4, { rate: async ({ payload }) => {
    const ids = payload.assignment.findingIds;
    if (ids.length === 4 || ids.includes('F-1')) throw full();
    return JSON.stringify({ status: 'COMPLETE', report: '', ratings: ids.filter(id => id !== 'F-4').map(id => ({ id, severity: 'high', reason: 'Fixture rating.' })) });
  } }));
  const mixed = await runReview(parts.ctx, parts.run, parts.request);
  assert.deepEqual(parts.of('rating').map(call => [call.label, call.payload.assignment.findingIds.join(' ')]).sort(),
    [['', 'F-1 F-2 F-3 F-4'], ['batch 1a of 1', 'F-1 F-2'], ['batch 1aa of 1', 'F-1'], ['batch 1ab of 1', 'F-2'], ['batch 1b of 1', 'F-3 F-4']]);
  assert.deepEqual(mixed.dispositions.map(d => `${d.id}:${d.status}:${d.finding.severity}:${d.ratedSeverity}`), ['F-1:REPORTED:medium:undefined', 'F-2:REPORTED:high:high', 'F-3:REPORTED:high:high', 'F-4:REPORTED:medium:undefined']);
  assert.deepEqual(mixed.method.rating, { state: 'first', model: 'p/a', basis: 'source', sessions: 3, failed: 1, rated: 2, kept: 2 });
  assert.deepEqual(mixed.reviewWarnings.filter(w => /severity rating/i.test(w)), ['The severity rating (batch 1aa of 1) failed (The context is full.); its 1 finding(s) keep their reviewer\'s severity.',
    'Severity rating (batch 1b of 1): 1 finding(s) got no usable rating and keep their reviewer\'s severity.']);
  // Any other failure splits nothing.
  const down = await context(t, many(8, { rate: async () => { throw Object.assign(new Error('refused'), { failureClass: 'permanent' }); } }));
  assert.deepEqual([(await runReview(down.ctx, down.run, down.request)).method.rating.sessions, down.of('rating').length], [1, 1]);
  // A run that is stopped while the halves wait starts neither of them.
  const stopped = await context(t, many(8, { rate: async () => { stopped.run.active = false; stopped.run.reason = 'Stopped by a person.'; throw full(); } }));
  await assert.rejects(runReview(stopped.ctx, stopped.run, stopped.request), /The context is full\.|Stopped by a person\./);
  assert.equal(stopped.of('rating').length, 1);
  // Nor does it start the second half where the first one ran when it was stopped.
  const queued = await context(t, many(8, { workflow: { parallelSessions: 1 }, rate: async ({ payload }) => {
    if (payload.assignment.findingIds.length === 8) throw full();
    Object.assign(queued.run, { active: false, reason: 'Stopped by a person.' });
    return ratings(payload, 'high');
  } }));
  await assert.rejects(runReview(queued.ctx, queued.run, queued.request), /Stopped by a person\./);
  assert.deepEqual(queued.of('rating').map(call => call.payload.assignment.findingIds.length), [8, 4]);
});

test('severity rating: a long list of changed files is cut and says how many it leaves out; it is never a reference to a private file', async t => {
  const files = Array.from({ length: 400 }, (_, i) => `/src/a-folder-with-a-longer-name/module-${String(i).padStart(3, '0')}.ts`);
  const f = await context(t, { files, workflow: { shardFiles: 400 }, behave: reviewer(() => [finding('F-1', `head:${files[0]}:1`)]) });
  await runReview(f.ctx, f.run, f.request);
  const [{ payload }] = f.of('rating'), { changedFiles, changedFilesComplete, changedFilesLeftOut } = payload.assignment;
  assert.deepEqual(changedFiles, files.slice(0, changedFiles.length).map(path => ({ path, changeType: ['edit'] })), 'The first files of the list, as Azure DevOps gives them.');
  assert.equal(changedFiles.length + changedFilesLeftOut, 400);
  assert.equal(changedFilesComplete, false);
  const size = JSON.stringify(changedFiles).length;
  assert.ok(size <= 12001 && size > 11800, `${size}`);
  assert.doesNotMatch(JSON.stringify(payload), /azprData/);
  // The reviewers of the same review are given the whole list, as a reference where it is long.
  assert.match(JSON.stringify(f.of('review')[0].payload.snapshot.files), /azprData/);
  // A list that Azure DevOps cut is no whole one either, though nothing of it is left out here.
  const partial = await context(t, { files: ['/a.ts'], behave: reviewer(() => [finding('F-1', 'head:/a.ts:1')]) });
  const snapshot = partial.ctx.azure.snapshot;
  partial.ctx.azure = { ...partial.ctx.azure, snapshot: async (...args) => ({ ...(await snapshot(...args)), filesComplete: false }) };
  await runReview(partial.ctx, partial.run, partial.request);
  const { assignment } = partial.of('rating')[0].payload;
  assert.deepEqual([assignment.changedFiles, assignment.changedFilesComplete, Object.hasOwn(assignment, 'changedFilesLeftOut')], [[{ path: '/a.ts', changeType: ['edit'] }], false, false]);
  // A file that moved stands with the name it had, and one that is gone with what became of it: both are read at BASE.
  const moved = await context(t, { files: ['/new.ts', '/gone.ts'], changes: { '/new.ts': { changeType: 'rename, edit', originalPath: '/old.ts' }, '/gone.ts': { changeType: 'delete' } }, behave: reviewer(() => [finding('F-1', 'head:/new.ts:1')]) });
  await runReview(moved.ctx, moved.run, moved.request);
  const listed = moved.of('rating')[0].payload.assignment;
  assert.deepEqual([listed.changedFiles, listed.changedFilesComplete], [[{ path: '/new.ts', changeType: ['rename', 'edit'], originalPath: '/old.ts' }, { path: '/gone.ts', changeType: ['delete'] }], true]);
});

// ------------------------------------------------------------------ coverage and usable answers

test('an incomplete Azure file list asks reviewers to discover paths and records them', async t => {
  const f = await context(t, { files: ['/a.ts'], behave: async ({ payload, read }) => {
    assert.equal(payload.assignment.discoverFiles, true);
    read('/a.ts');
    return answer(payload, [], { additionalFiles: ['/hidden.ts'] });
  } });
  // The REST inventory is complete unless it exceeds the paging bound; simulate that.
  const snapshot = f.ctx.azure.snapshot;
  f.ctx.azure = { ...f.ctx.azure, snapshot: async (...args) => ({ ...(await snapshot(...args)), filesComplete: false }) };
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(final.discoveredFiles, ['/hidden.ts']);
  assert.ok(final.reviewWarnings.some(message => /incomplete changed-file list/.test(message)));
  assert.ok(final.reviewWarnings.includes('Reviewers reported 1 changed path(s) missing from Azure\'s list: /hidden.ts'));
  assert.deepEqual(final.coverageSummary, { complete: false, unreviewedFiles: 0, filesComplete: false, reasons: ['partial-file-list'], files: 1, passes: 1, reviewedOnce: 1, reviewedByAll: 1, failedSessions: 0 });
});

test('a parsed answer is not automatically usable: bad items degrade and a review without a usable answer is PARTIAL', async t => {
  const f = await context(t, { files: ['/src/a.ts'], behave: async ({ payload, read }) => {
    read('/src/a.ts');
    const { location: _missing, ...noLocation } = finding('F-2', '');
    return answer(payload, [finding('F-1', 'head:/src/a.ts:2'), noLocation]);
  } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.equal(f.calls[0].repairs.length, 2, 'The missing location got both correction turns.');
  assert.match(f.calls[0].repairs[0], /findings\[1\] \(F-2\): missing location/);
  assert.equal(final.status, 'COMPLETE');
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:NEEDS_INFO']);
  assert.equal(final.dispositions[1].reason, 'The finding is missing location after the correction turns. [Runtime: not eligible for comments.]');
  assert.deepEqual([Object.hasOwn(final.dispositions[1], 'finding'), final.dispositions[1].partialFinding.summary], [false, 'Defect F-2']);
  // A field that is not text is no text, however it would read once turned into one: the correction turn names it,
  // and a finding that keeps it is NEEDS_INFO. An answer whose only finding is such, and that reviewed no file, is
  // no usable review.
  const typed = await context(t, { files: ['/src/a.ts'], behave: async ({ read }) => {
    read('/src/a.ts');
    return JSON.stringify({ status: 'COMPLETE', coverage: { files: [], gaps: [] }, additionalFiles: [], report: '',
      findings: [{ ...finding('F-1001', 'head:/src/a.ts:2'), summary: false, evidence: [], counterevidence: {}, suggestion: false }] });
  } });
  const untyped = await runReview(typed.ctx, typed.run, typed.request);
  assert.match(typed.calls[0].repairs[0], /findings\[0\] \(F-1001\): missing summary, evidence, counterevidence, suggestion/);
  assert.deepEqual([untyped.status, rows(untyped)], ['PARTIAL', ['F-1:NEEDS_INFO']]);
  assert.equal(untyped.dispositions[0].reason, 'The finding comes from a reviewer answer that was not usable. [Runtime: not eligible for comments.]');
  // JSON that parses but carries no usable review never becomes a commentable COMPLETE.
  const g = await context(t, { files: ['/src/a.ts'], behave: async () => JSON.stringify({ status: 'COMPLETE', findings: { summary: 'not a list' }, coverage: 'everything', report: 'Looked around.' }) });
  const partial = await runReview(g.ctx, g.run, g.request);
  assert.equal(partial.status, 'PARTIAL');
  assert.ok(partial.dispositions.length > 0 && partial.dispositions.every(d => d.status === 'NEEDS_INFO' && /reviewer answer that was not usable/.test(d.reason)));
  assert.deepEqual(partial.coverageSummary, { complete: false, unreviewedFiles: 1, filesComplete: true, reasons: ['shard-failed'], files: 1, passes: 1, reviewedOnce: 0, reviewedByAll: 0, failedSessions: 1 });
  assert.deepEqual(partial.unstructuredInitials, ['Looked around.']);
  assert.deepEqual(partial.method.passes, [{ pass: 1, model: 'p/a', sessions: 1, failed: 1 }]);
  assert.ok(partial.reviewWarnings.includes('The review session returned no usable review (no reviewed file or usable finding); its 1 file(s) count as not reviewed.'));
  assert.equal(g.of('rating').length + g.of('dedupe').length, 0, 'Nothing reported: nothing to compare or rate.');
  assert.equal(partial.initialObservations.length, partial.findings.length);
  // The role that reported an observation is the runtime's own mark on it: the record has it, and the report does not
  // print it as a field that a model wrote.
  assert.ok(untyped.initialObservations.length && untyped.initialObservations.every(row => row.origin === typed.calls[0].role), JSON.stringify(untyped.initialObservations));
  const shown = renderFinalReport(untyped, 'en');
  assert.match(shown, /\n## Review observations \(reference only, not final conclusions\)\n\n### F-1 — /);
  assert.doesNotMatch(shown, /```json|"origin"/);
  // With two passes, one usable answer is enough for a review; the other pass's text is kept as it is.
  const mixed = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, behave: async ({ payload, pass, read }) => {
    if (pass === 1) return 'I looked at the change and it seems fine.';
    read('/src/a.ts');
    return answer(payload, [finding('F-1', 'head:/src/a.ts:1')]);
  } });
  const usable = await runReview(mixed.ctx, mixed.run, mixed.request);
  assert.deepEqual([usable.status, rows(usable), usable.coverageSummary.complete, usable.coverageSummary.reviewedByAll, usable.coverageSummary.failedSessions], ['COMPLETE', ['F-1:REPORTED'], true, 0, 1]);
  assert.deepEqual(usable.unstructuredInitials, ['### Reviewer 2 of 2\n\nI looked at the change and it seems fine.']);
  assert.ok(usable.reviewWarnings.includes('The review session (reviewer 2 of 2) returned no usable review (no structured answer); its 1 file(s) count as not reviewed in this pass.'));
});

test('zero findings never hide incomplete coverage', async t => {
  // A failed shard: the number of unreviewed files is known.
  const failed = await context(t, { mode: 'quick', models: { reviewers: ['p/q'] }, files: ['/a.ts', '/b.ts', '/c.ts'], workflow: { shardFiles: 2 }, behave: async ({ payload, read }) => {
    if (payload.assignment.files.includes('/c.ts')) throw new Error('provider unavailable');
    for (const path of payload.assignment.files) read(path);
    return answer(payload, []);
  } });
  const one = await runReview(failed.ctx, failed.run, failed.request);
  assert.equal(one.status, 'COMPLETE');
  assert.deepEqual(one.coverageSummary, { complete: false, unreviewedFiles: 1, filesComplete: true, reasons: ['shard-failed'], files: 3, passes: 1, reviewedOnce: 2, reviewedByAll: 2, failedSessions: 1 });
  assert.deepEqual(one.coverage['azpr-quick-reviewer'].failedFiles, ['/c.ts']);
  assert.deepEqual(one.reviewWarnings, ['The review session (part 2 of 2) failed (provider unavailable); its 1 file(s) were not reviewed.']);
  // Every file reviewed, but the reviewer could not finish a check.
  const gaps = await context(t, { files: ['/a.ts'], behave: async ({ payload, read }) => {
    read('/a.ts');
    return answer(payload, [], { status: 'PARTIAL', coverage: { files: ['/a.ts'], gaps: ['The caller in /lib/x.ts could not be read.'] } });
  } });
  const two = await runReview(gaps.ctx, gaps.run, gaps.request);
  assert.deepEqual(two.coverageSummary, { complete: false, unreviewedFiles: 0, filesComplete: true, reasons: ['reviewer-gaps'], files: 1, passes: 1, reviewedOnce: 1, reviewedByAll: 1, failedSessions: 0 });
  // Azure returned part of the change list: the total is not known.
  const partialList = await context(t, { files: ['/a.ts'], behave: reviewer(() => []) });
  const snapshot = partialList.ctx.azure.snapshot;
  partialList.ctx.azure = { ...partialList.ctx.azure, snapshot: async (...args) => ({ ...(await snapshot(...args)), filesComplete: false }) };
  const three = await runReview(partialList.ctx, partialList.run, partialList.request);
  assert.deepEqual(three.coverageSummary, { complete: false, unreviewedFiles: 0, filesComplete: false, reasons: ['partial-file-list'], files: 1, passes: 1, reviewedOnce: 1, reviewedByAll: 1, failedSessions: 0 });
  // Two passes: a file that neither pass reviewed is unreviewed; a file one pass left out is reviewed once, and the
  // second number shows it. A path that a pass names twice (a split shard, a repeated entry) counts once.
  const uneven = await context(t, { files: ['/a.ts', '/b.ts', '/c.ts'], models: { reviewers: ['p/a', 'p/b'] }, behave: async ({ payload, pass, read }) => {
    for (const path of payload.assignment.files) read(path);
    return answer(payload, [], { status: 'PARTIAL', coverage: { files: pass === 0 ? ['/a.ts', '/a.ts', '/b.ts', '/not-assigned.ts'] : ['/a.ts'], gaps: [] } });
  } });
  const four = await runReview(uneven.ctx, uneven.run, uneven.request);
  assert.equal(four.status, 'COMPLETE');
  assert.deepEqual(four.coverageSummary, { complete: false, unreviewedFiles: 1, filesComplete: true, reasons: [], files: 3, passes: 2, reviewedOnce: 2, reviewedByAll: 1, failedSessions: 0 });
  assert.deepEqual(Object.values(four.coverage).map(entry => [entry.assigned, entry.covered]), [[3, 2], [3, 1]]);
});

test('the record names the files each pass reviewed, and for every answer that stands and names unfinished work its files and that work', async t => {
  const files = ['/a/1.ts', '/a/2.ts', '/b/1.ts', '/b/2.ts', '/c.ts'];
  // Pass 1: every part answers; the second lists one of its two files and names two unfinished checks, one of them
  // by a finding of its own. Pass 2: the first part reviewed its files and names a gap, the second fails, and the
  // third answers with a text that is no review.
  const behave = async ({ payload, pass, read }) => {
    const { shard, files: assigned, firstFindingId } = payload.assignment;
    for (const path of assigned) read(path);
    if (pass === 0) return shard !== '2/3' ? answer(payload, [])
      : answer(payload, [finding(firstFindingId, 'head:/b/2.ts:1')], { status: 'PARTIAL', coverage: { files: ['/b/2.ts'], gaps: ['The callers of /b/1.ts were not read.', `${firstFindingId} was not compared with BASE.`] } });
    if (shard === '1/3') return answer(payload, [], { status: 'PARTIAL', coverage: { files: assigned.toReversed(), gaps: ['Generated code was skipped.'] } });
    if (shard === '2/3') throw new Error('provider 401');
    return 'I looked at the change and it seems fine.';
  };
  const f = await context(t, { files, workflow: { shardFiles: 2 }, models: { reviewers: ['p/a', 'p/b'], rater: false }, behave });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual([final.status, rows(final)], ['COMPLETE', ['F-1:REPORTED']]);
  // The files of a pass are those a usable answer of that pass listed, in the order of the changed files; a gap is
  // on record with the answer that named it: its pass, its session and the files that session was given, also the
  // one it did not list. Where a gap names a finding of its answer, it names it by the review's ID, as the report does.
  assert.deepEqual(final.fileCoverage, {
    passes: [{ pass: 1, files: ['/a/1.ts', '/a/2.ts', '/b/2.ts', '/c.ts'] }, { pass: 2, files: ['/a/1.ts', '/a/2.ts'] }],
    gaps: [{ pass: 1, session: '2/3 pass 1', files: ['/b/1.ts', '/b/2.ts'], gaps: ['The callers of /b/1.ts were not read.', 'F-1 was not compared with BASE.'] },
      { pass: 2, session: '1/3 pass 2', files: ['/a/1.ts', '/a/2.ts'], gaps: ['Generated code was skipped.'] }] });
  // What the review said of its coverage before is what it says now.
  assert.deepEqual(final.coverage, {
    'azpr-review-reviewer': { assigned: 5, covered: 4, failedFiles: [], gaps: ['The callers of /b/1.ts were not read.', 'F-1 was not compared with BASE.'] },
    'azpr-review-reviewerb': { assigned: 5, covered: 2, failedFiles: ['/b/1.ts', '/b/2.ts', '/c.ts'], gaps: ['Generated code was skipped.'] } });
  assert.deepEqual(final.coverageSummary, { complete: false, unreviewedFiles: 1, filesComplete: true, reasons: ['shard-failed', 'reviewer-gaps'], files: 5, passes: 2, reviewedOnce: 4, reviewedByAll: 2, failedSessions: 2 });
  // The lists are the record's own: changing them changes nothing the review was given.
  final.fileCoverage.gaps[0].files.push('/x.ts');
  assert.deepEqual(f.of('review')[1].payload.assignment.files, ['/b/1.ts', '/b/2.ts']);

  // The record does not depend on which session finished first: every session is started, and each hands its
  // outcome to the review (its result after the correction turns, or its failure) only once the session after it
  // in the tasks' order has handed over its own. No clock decides the order.
  const reversed = await context(t, { files, workflow: { shardFiles: 2, parallelSessions: 6 }, models: { reviewers: ['p/a', 'p/b'], rater: false }, behave });
  const sessions = [1, 2].flatMap(pass => [1, 2, 3].map(part => `reviewer ${pass} of 2, part ${part} of 3`)), order = reverse(sessions)(reversed);
  const late = await runReview(reversed.ctx, reversed.run, reversed.request);
  assert.deepEqual([order.started, order.finished], [sessions, sessions.toReversed()]);
  final.fileCoverage.gaps[0].files.pop();
  assert.deepEqual(late.fileCoverage, final.fileCoverage);

  // One pass, every file reviewed and nothing left unfinished: one list of every changed file, and no gap. The
  // order is the one Azure DevOps lists the changed files in (the snapshot's), not the one the parts are made in.
  const whole = await context(t, { mode: 'quick', models: { reviewers: ['p/q'] }, files: ['/b.ts', '/a.ts'], behave: reviewer(() => []) });
  const all = await runReview(whole.ctx, whole.run, whole.request);
  assert.deepEqual([whole.of('review')[0].payload.assignment.files, all.snapshot.files], [['/a.ts', '/b.ts'], ['/b.ts', '/a.ts']]);
  assert.deepEqual(all.fileCoverage, { passes: [{ pass: 1, files: ['/b.ts', '/a.ts'] }], gaps: [] });
});

test('the parts of a split shard, a path named twice and a path that was not assigned: a pass lists each of its files once', async t => {
  const files = ['/a.ts', '/b.ts', '/c.ts', '/d.ts'];
  // Pass 1 overflows on four files and answers in two halves. The first half lists one of its two files. The
  // second lists one of its own, twice, the file the first half left out, which it was not given, and a file that
  // did not change, and names a gap. Pass 2 answers for all four in one session.
  const f = await context(t, { files, workflow: { shardFiles: 4 }, models: { reviewers: ['p/a', 'p/b'], rater: false }, behave: async ({ role, payload, read }) => {
    const { shard, files: assigned } = payload.assignment;
    if (role === 'azpr-review-reviewer' && assigned.length > 2) throw Object.assign(new Error('compaction refused'), { failureClass: 'overflow' });
    for (const path of assigned) read(path);
    if (shard === '1/1a') return answer(payload, [], { status: 'PARTIAL', coverage: { files: ['/a.ts'], gaps: [] } });
    return shard === '1/1b' ? answer(payload, [], { status: 'PARTIAL', coverage: { files: ['/d.ts', '/d.ts', '/b.ts', '/not-changed.ts'], gaps: ['/c.ts was not opened.'] } }) : answer(payload, []);
  } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(['azpr-review-reviewer', 'azpr-review-reviewerb'].map(role => f.calls.filter(call => call.role === role).map(call => call.payload.assignment.shard)), [['1/1', '1/1a', '1/1b'], ['1/1']]);
  // A file counts for a pass where the session that was given it lists it: /b.ts, which only the other half
  // named, was not reviewed in pass 1.
  assert.deepEqual(final.fileCoverage, {
    passes: [{ pass: 1, files: ['/a.ts', '/d.ts'] }, { pass: 2, files }],
    gaps: [{ pass: 1, session: '1/1b pass 1', files: ['/c.ts', '/d.ts'], gaps: ['/c.ts was not opened.'] }] });
  assert.deepEqual([final.coverageSummary.reviewedOnce, final.coverageSummary.reviewedByAll, final.coverage['azpr-review-reviewer'].covered], [4, 2, 2]);

  // A session that failed for good and a pass without any usable answer leave that pass an empty list, which is on
  // record like any other: the pass ran.
  const lost = await context(t, { files, models: { reviewers: ['p/a', 'p/b'], rater: false }, behave: async ({ payload, pass, read }) => {
    if (pass === 0) throw new Error('model unavailable');
    for (const path of payload.assignment.files) read(path);
    return answer(payload, []);
  } });
  assert.deepEqual((await runReview(lost.ctx, lost.run, lost.request)).fileCoverage, { passes: [{ pass: 1, files: [] }, { pass: 2, files }], gaps: [] });

  // An answer that is no usable review gives its pass no file and no gap, whatever it lists: an answer that names
  // gaps and reviewed no file, with a finding the runtime could not accept.
  const unusable = await context(t, { files: ['/a.ts'], models: { reviewers: ['p/a', 'p/b'], rater: false }, behave: async ({ payload, pass, read }) => {
    read('/a.ts');
    return pass === 0 ? answer(payload, [])
      : answer(payload, [finding('F-1', 'head:/a.ts:999')], { status: 'PARTIAL', coverage: { files: [], gaps: ['Nothing could be read.'] } });
  } });
  const mixed = await runReview(unusable.ctx, unusable.run, unusable.request);
  assert.deepEqual(mixed.fileCoverage, { passes: [{ pass: 1, files: ['/a.ts'] }, { pass: 2, files: [] }], gaps: [] });
  assert.deepEqual(mixed.coverage['azpr-review-reviewerb'], { assigned: 1, covered: 0, failedFiles: ['/a.ts'], gaps: [] });

  // So does an answer that lists its file as reviewed and names a gap, in a coverage object of the right form, and
  // has no list of findings, also after the correction turns: it is no usable review, and what it lists counts for
  // nothing.
  const claims = [];
  const formless = await context(t, { files: ['/a.ts'], models: { reviewers: ['p/a', 'p/b'], rater: false }, behave: async ({ payload, pass, read }) => {
    read('/a.ts');
    if (pass === 0) return answer(payload, []);
    claims.push(payload.assignment.shard);
    return JSON.stringify({ status: 'PARTIAL', coverage: { files: ['/a.ts'], gaps: ['The tests were not read.'] }, additionalFiles: [], findings: 'none', report: 'Checked /a.ts.' });
  } });
  const claimed = await runReview(formless.ctx, formless.run, formless.request);
  assert.equal(claims.length, 1 + formless.ctx.settings.workflow.repairAttempts, 'the answer stays as it is through every correction turn');
  assert.deepEqual(formless.of('review')[1].repairs.map(prompt => /"findings" must be an array/.test(prompt)), claims.slice(1).map(() => true));
  assert.deepEqual(claimed.fileCoverage, { passes: [{ pass: 1, files: ['/a.ts'] }, { pass: 2, files: [] }], gaps: [] });
  assert.deepEqual(claimed.coverage['azpr-review-reviewerb'], { assigned: 1, covered: 0, failedFiles: ['/a.ts'], gaps: [] });
  assert.deepEqual([claimed.coverageSummary.reviewedOnce, claimed.coverageSummary.reviewedByAll, claimed.coverageSummary.failedSessions], [1, 0, 1]);
});

test('locations: deleted, renamed, unchanged and binary files, line ranges and the session\'s own reads', async t => {
  const head = 'b'.repeat(40), base = 'a'.repeat(40);
  const f = await context(t, {
    files: ['/src/edit.ts', '/src/gone.ts', '/src/new-name.ts', '/assets/logo.png'],
    changes: { '/src/gone.ts': { changeType: 'delete' }, '/src/new-name.ts': { changeType: 'rename', originalPath: '/src/old-name.ts' } },
    missing: [`${head}:/src/gone.ts`], binary: ['/assets/logo.png'],
    sources: { [`${base}:/src/old-name.ts`]: 'old line 1\nold line 2\n', '/src/util.ts': 'export const util = 1;\n' },
    behave: async ({ payload, turn, repair, read }) => {
      read('/src/edit.ts'); read('/src/gone.ts', 'base'); read('/src/new-name.ts');
      if (turn === 0) {
        return answer(payload, [
          finding('F-1', 'head:/src/edit.ts:1'), finding('F-2', 'head:/src/gone.ts:1'), finding('F-3', 'head:/src/old-name.ts:1'),
          finding('F-4', 'head:/assets/logo.png:1'), finding('F-5', 'head:/src/edit.ts:99'), finding('F-6', 'head:/src/util.ts:1')]);
      }
      if (turn === 1) {
        assert.match(repair, /F-2: \/src\/gone\.ts does not exist at HEAD\. It is deleted in this PR: use base:\/src\/gone\.ts:<line>/);
        assert.match(repair, /F-3: \/src\/old-name\.ts does not exist at HEAD\. It was renamed to \/src\/new-name\.ts in HEAD/);
        assert.match(repair, /F-4: \/assets\/logo\.png is a binary file at HEAD, so its lines cannot be read/);
        assert.match(repair, /F-5: lines 99 are outside \/src\/edit\.ts at HEAD, which has 2 line\(s\)/);
        assert.match(repair, /F-6: this session did not read \/src\/util\.ts at HEAD/);
      }
      if (turn >= 1) read('/src/util.ts');
      return answer(payload, [
        finding('F-1', 'head:/src/edit.ts:1'), finding('F-2', 'base:/src/gone.ts:1'), finding('F-3', 'head:/src/new-name.ts:1'),
        finding('F-4', 'head:/assets/logo.png'), finding('F-5', 'head:/src/edit.ts:2'), finding('F-6', 'head:/src/util.ts:1')]);
    },
  });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.equal(f.calls[0].repairs.length, 2);
  // By the IDs the answer used; the review numbers them by place (HEAD before BASE, then path and line).
  const byLocal = Object.fromEntries(final.dispositions.map(d => [d.localId, `${d.id}:${d.status}${d.status === 'REPORTED' ? `:${d.inline}` : ''}`]));
  assert.deepEqual(byLocal, { 'F-4': 'F-1:NEEDS_INFO', 'F-1': 'F-2:REPORTED:true', 'F-5': 'F-3:REPORTED:true', 'F-3': 'F-4:REPORTED:true', 'F-6': 'F-5:REPORTED:false', 'F-2': 'F-6:REPORTED:false' });
  // Only the unreadable message was received for the binary file: it is not evidence.
  assert.match(final.dispositions[0].reason, /^The location check failed: \/assets\/logo\.png is a binary file at HEAD, so its lines cannot be read/);
});

test('reads of another session do not count, and a location the runtime cannot check is not repaired', async t => {
  const f = await context(t, { files: ['/a.ts', '/b.ts'], workflow: { shardFiles: 1 }, behave: async ({ payload, read }) => {
    read(payload.assignment.files[0]);
    // The second shard reports a defect in the first shard's file without reading it.
    return answer(payload, payload.assignment.files[0] === '/b.ts' ? [finding('F-1', 'head:/a.ts:1')] : []);
  } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(final.dispositions.map(d => `${d.id}:${d.status}:${d.shard}`), ['F-1:NEEDS_INFO:2/2']);
  assert.match(final.dispositions[0].reason, /this session did not read \/a\.ts at HEAD/);
  const failing = { readFile: async () => { throw Object.assign(new Error('timeout'), { kind: 'timeout' }); } };
  const check = await checkLocation({ location: 'head:/a.ts:1' }, { snapshot: { head: 'h', base: 'b', changes: [] }, azure: failing, run: { active: true }, reads: new Set(['h\n/a.ts']) });
  assert.deepEqual(check, { problem: 'the runtime could not check /a.ts at HEAD (timeout).', repairable: false });
  // A session that read another shard's file may report there: with one pass, that file then holds findings of two sessions.
  const crossing = await context(t, { files: ['/a.ts', '/b.ts'], workflow: { shardFiles: 1 }, behave: async ({ payload, read }) => {
    read('/a.ts'); read(payload.assignment.files[0]);
    return answer(payload, [finding('F-1', 'head:/a.ts:1', `Seen from ${payload.assignment.files[0]}`)]);
  } });
  const crossed = await runReview(crossing.ctx, crossing.run, crossing.request);
  assert.deepEqual(crossed.dispositions.map(d => `${d.id}:${d.status}:${d.shard}`), ['F-1:REPORTED:1/2', 'F-2:REPORTED:2/2']);
  assert.deepEqual(crossing.of('dedupe').map(call => [call.payload.assignment.file, call.payload.assignment.findings.map(x => x.session)]), [['/a.ts', ['1/2', '2/2']]]);
});

test('a finding needs a read that showed that version of the file', async t => {
  const path = '/src/a.ts', head = 'b'.repeat(40), base = 'a'.repeat(40), current = 'export const enabled = true;\n';
  const outcomes = {};
  for (const [name, tool, args, before = 'export const enabled = false;\n'] of [
    ['past-end-line', 'azpr_read_file', { path, startLine: 99 }], ['past-end-hunk', 'azpr_read_diff', { path, fromHunk: 99 }],
    // Only the removed BASE line is shown; HEAD line 1 was never seen.
    ['removed-row-only', 'azpr_read_diff', { path, context: 0 }, `removed();\n${current}`],
    ['shown', 'azpr_read_file', { path }]]) {
    const f = await context(t, { files: [path], sources: { [`${base}:${path}`]: before, [`${head}:${path}`]: current },
      behave: async ({ payload, read }) => {
        // The session's own tool call decides what it read, as executeReviewTool does.
        const outcome = await runReviewTool(tool, args, { azure: f.ctx.azure, run: f.run, snapshot: f.run.snapshot });
        for (const shown of outcome.reads) read(shown.path, shown.version === base ? 'base' : 'head');
        return answer(payload, [finding('F-1', `head:${path}:1`)]);
      } });
    const final = await runReview(f.ctx, f.run, f.request);
    outcomes[name] = `${final.dispositions[0].status}:${f.calls[0].repairs.length}`;
  }
  assert.deepEqual(outcomes, { 'past-end-line': 'NEEDS_INFO:2', 'past-end-hunk': 'NEEDS_INFO:2', 'removed-row-only': 'NEEDS_INFO:2', shown: 'REPORTED:0' });
});

test('only a usable PARTIAL answer that names unfinished work asks for one follow-up', async () => {
  const snapshot = { head: 'h', base: 'b', files: ['/a.ts', '/b.ts'], filesComplete: true, changes: [{ path: '/a.ts', changeType: ['edit'] }, { path: '/b.ts', changeType: ['edit'] }] };
  const azure = { readFile: async (_run, _snapshot, path, version) => ({ path, version, text: 'const a = 1;\n', size: 13 }) };
  const session = { task: { files: ['/a.ts', '/b.ts'] }, snapshot, azure, run: { active: true }, reads: new Set(['h\n/a.ts']) };
  const reply = (status, { files = ['/a.ts', '/b.ts'], gaps = [], findings = [] } = {}) => JSON.stringify({ status, coverage: { files, gaps }, additionalFiles: [], findings, report: 'r' });
  const valid = finding('F-1', 'head:/a.ts:1');

  const gap = await evaluateReview(reply('PARTIAL', { gaps: ['Callers were not read.'], findings: [valid] }), session);
  assert.equal(gap.usable, true);
  assert.deepEqual([gap.issues, gap.followUp.gaps, gap.followUp.uncovered], [[], ['Callers were not read.'], []]);
  assert.match(gap.followUp.prompt, /^AZPR runtime: your answer is PARTIAL and names work that is not finished\.\n- Callers were not read\.\n\nWhere a check you need is unfinished and the source it needs is readable/);
  assert.match(gap.followUp.prompt, /Keep a gap only for a limit you cannot close/);
  assert.deepEqual(gap.result.checks, { 'F-1': { ok: true, inline: true } });

  // Assigned files missing from coverage are unfinished work too.
  const missing = await evaluateReview(reply('PARTIAL', { files: ['/a.ts'] }), session);
  assert.deepEqual(missing.followUp.uncovered, ['/b.ts']);
  assert.match(missing.followUp.prompt, /- Assigned files not listed as reviewed: \/b\.ts/);

  // COMPLETE (also with zero findings), something to repair first, or no usable answer: no follow-up.
  assert.equal((await evaluateReview(reply('COMPLETE'), session)).followUp, undefined);
  const repair = await evaluateReview(reply('PARTIAL', { gaps: ['g'], findings: [{ ...valid, location: undefined }] }), session);
  assert.ok(repair.issues.length && !repair.followUp, 'A correction turn comes first.');
  assert.match(repair.repairPrompt, /^AZPR runtime: your previous answer needs correction before it can be used\.\n- findings\[0\] \(F-1\): missing location\./);
  const plain = await evaluateReview('I could not finish.', session);
  assert.deepEqual([plain.usable, plain.followUp], [false, undefined]);
  const noFiles = await evaluateReview(reply('PARTIAL', { files: [], gaps: ['Nothing was read.'] }), session);
  assert.deepEqual([noFiles.usable, noFiles.followUp], [false, undefined], 'No reviewed file and no accepted finding is not a usable answer.');
  assert.equal(usableAnswer({ structured: true, envelope: { findings: false, coverage: true }, coverage: { files: ['/a.ts'], gaps: [] }, findings: [] }, ['/a.ts']), false);
  // An answer numbers its own findings from F-1, whatever the review will call them.
  const numbered = await evaluateReview(reply('COMPLETE', { findings: [{ ...valid, id: 'Q-7' }, { ...valid, id: undefined, summary: 'Another one' }] }), session);
  assert.deepEqual(numbered.result.findings.map(row => row.id), ['F-1', 'F-2']);
});

test('a review whose content search was refused lists that among its limitations', async t => {
  // The reviewer's own search call is refused, as for a repository over azure.archiveMegabytes.
  const refuse = run => runReviewTool('azpr_search_code', { query: 'caller' }, { azure: { archive: async () => ({ tooLarge: true, size: 104857601 }) }, run, snapshot: run.snapshot });
  const expected = /^Content search \(azpr_search_code\) was unavailable: the repository archive is larger than the azure\.archiveMegabytes setting allows\. Sessions could find and read files but not search file contents, so callers and other uses of the changed code may not have been checked\. azure\.archiveMegabytes is 100; it accepts up to 1024\.$/;
  const f = await context(t, { mode: 'quick', models: { reviewers: ['p/q'] }, files: ['/src/a.ts'], behave: async ({ payload, read }) => {
    assert.match((await refuse(f.run)).text, /^Content search is unavailable for this repository/);
    read('/src/a.ts');
    return answer(payload, [finding('F-1', 'head:/src/a.ts:1')]);
  } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.equal(final.status, 'COMPLETE', 'A missing search limits the review; it does not fail it.');
  assert.equal(final.reviewWarnings.filter(message => expected.test(message)).length, 1, JSON.stringify(final.reviewWarnings));
});

// ------------------------------------------------------------------ a review of what changed since an earlier one

/** The earlier review as a run copies it: a run's result, saved as the runtime saves a review. Its ID is part of none of the fixture's commits. */
const savedAs = (final, { id = '1234abcd', adjustments = null, models = ['p/a', 'p/b'], comments = [] } = {}) => earlierCopy({ id, profile: 'review', status: final.status, completedAt: '2026-12-01T00:00:00.000Z',
  snapshot: final.snapshot, method: final.method, final, adjustments, provenance: { stages: models.map(model => ({ model })) } }, comments);
/** A further run of a context that builds on an earlier review: a run of its own, and --since in the request. */
const sinceRun = (f, earlier, more = {}) => runReview({ ...f.ctx, earlier: () => earlier }, { id: 'run67890', profile: f.run.profile, active: true, controller: new AbortController(), stages: [] }, { ...f.request, since: true, ...more });
const NEXT = 'e'.repeat(40);
/** What the record of a review made with --since counts, unless a test names another number. */
const became = counts => ({ open: 0, partly: 0, unclear: 0, fixed: 0, new: 0, ...counts });

test('--since reviews the files that changed, checks every earlier finding, keeps it with its ID and level, numbers new findings after the chain\'s highest and rates only those', async t => {
  const files = ['/src/a.ts', '/src/b.ts', '/src/c.ts'];
  const script = { find: (payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:3', 'Defect in a'), finding('F-2', '/src/b.ts:5', 'Defect in b')] : [finding('F-1', '/src/c.ts:7', 'Defect in c')]) };
  const f = await context(t, { files, models: { reviewers: ['p/a', 'p/b'] }, sources: Object.fromEntries(files.map(path => [path, lines(20)])), behave: reviewer((payload, pass) => script.find(payload, pass)),
    rate: async ({ payload }) => ratings(payload, 'high') });
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(first), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']);
  assert.equal(first.method.version, 1);
  assert.equal(first.method.since, undefined);
  const X = f.azure.state.head, earlier = savedAs(first, { adjustments: { excluded: ['F-3'], severity: { 'F-2': 'low' } } });

  // A push: a line comes in above the finding in b.ts, and a line below it changes; a.ts and c.ts stay as they were.
  f.azure.push({ head: NEXT, sources: { '/src/b.ts': `added\n${lines(20).replace('line 15\n', 'line 15 changed\n')}` } });
  script.find = (payload, pass) => (pass === 0 ? [finding('F-1', '/src/b.ts:16', 'New defect below')] : [finding('F-1', '/src/b.ts:2', 'New defect above')]);
  const before = f.calls.length;
  const final = await sinceRun(f, earlier);
  const calls = f.calls.slice(before), kind = name => calls.filter(call => ROLES[call.role].kind === name);

  // Every pass reviews the changed file alone, as a full review would review a shard of it.
  assert.deepEqual(kind('review').map(call => [call.payload.assignment.files, call.payload.assignment.shard]), [[['/src/b.ts'], '1/1'], [['/src/b.ts'], '1/1']]);
  assert.equal(final.status, 'COMPLETE');
  assert.ok(f.notices.includes(`Since review 1234abcd of ${X.slice(0, 10)}: 1 file(s) are reviewed now and 2 are carried. 3 earlier finding(s) are checked in 1 session(s), to say which are fixed.`), f.notices.join('\n'));
  // The notices say what the sessions are given and what the review is made of; a review that was built has no warning of one that was not.
  assert.ok(f.notices.includes('Review: 2 session(s), 2 independent reviewers for the files reviewed now; no separate verification follows.'), f.notices.join('\n'));
  assert.ok(f.notices.includes('Earlier findings: 3 still there, 0 partly fixed, 0 cannot tell, 0 fixed.'), f.notices.join('\n'));
  assert.ok(f.notices.includes('Review finished: 5 reported finding(s), 3 of them from the earlier review, 0 need more information; 3/3 file(s) reviewed, 3/3 by every reviewer.'), f.notices.join('\n'));
  assert.deepEqual(final.reviewWarnings, []);
  // Every row of the earlier review is there once, with its ID; the new findings follow the highest number, by place.
  const byId = Object.fromEntries(final.dispositions.map(row => [row.id, row]));
  assert.deepEqual(Object.keys(byId).sort(), ['F-1', 'F-2', 'F-3', 'F-4', 'F-5']);
  assert.equal(final.dispositions.length, 5);
  assert.deepEqual(['F-1', 'F-2', 'F-3', 'F-4', 'F-5'].map(id => [byId[id].status, byId[id].finding.location, byId[id].finding.summary]), [
    ['REPORTED', '/src/a.ts:3', 'Defect in a'], ['REPORTED', '/src/b.ts:6', 'Defect in b'], ['REPORTED', '/src/c.ts:7', 'Defect in c'],
    ['REPORTED', '/src/b.ts:2', 'New defect above'], ['REPORTED', '/src/b.ts:16', 'New defect below']]);
  // An earlier finding is its row with where it came from, where it was first reported and what became of it: its
  // text, its level and its reviewer's level are untouched.
  const was = Object.fromEntries(first.dispositions.map(row => [row.id, row])), origin = id => ({ review: '1234abcd', commit: X, location: was[id].finding.location });
  const check = { state: 'open', reason: 'As it was.' };
  assert.deepEqual(byId['F-1'], { ...was['F-1'], carried: { review: '1234abcd', commit: X }, origin: origin('F-1'), check });
  assert.deepEqual(byId['F-2'], { ...was['F-2'], finding: { ...was['F-2'].finding, location: '/src/b.ts:6' }, carried: { review: '1234abcd', commit: X, location: '/src/b.ts:5' }, origin: origin('F-2'), check });
  assert.deepEqual(['carried', 'origin', 'check'].filter(key => key in byId['F-4']), []);
  // Only the new findings are rated: a carried finding keeps the level the earlier review gave it.
  assert.deepEqual(kind('rating').map(call => call.payload.assignment.findingIds), [['F-4', 'F-5']]);
  assert.deepEqual(['F-1', 'F-4'].map(id => [byId[id].finding.severity, byId[id].reviewerSeverity]), [[was['F-1'].finding.severity, was['F-1'].reviewerSeverity], ['high', 'medium']]);
  // With its level and its text it keeps the reason the earlier review's rating gave for that level.
  assert.deepEqual([reasons(first).length, reasons(final)], [3, ['F-1', 'F-2', 'F-3', 'F-4', 'F-5'].map(id => `${id}: Fixture rating.`)]);
  // The record: version 3, what it builds on, what became of the earlier findings, and the person's adjustments of them.
  assert.equal(final.method.version, 3);
  assert.deepEqual(final.method.since, { review: '1234abcd', commit: X, iteration: 1, round: 2, files: { reviewed: 1, carried: 2 }, findings: became({ open: 3, new: 2 }), check: { findings: 3, sessions: 1, failed: 0, undecided: 0 }, lastId: 5, retired: [], models: ['p/a', 'p/b'], comments: [] });
  assert.deepEqual(final.carriedAdjustments, { excluded: ['F-3'], severity: { 'F-2': 'low' }, carried: '1234abcd' });
  assert.equal(final.verification, 'none');
  assert.deepEqual([final.snapshot.head, final.snapshot.iteration, final.snapshot.files], [NEXT, 2, files]);
  // What a snapshot was built from (the files' fingerprints, the iterations' records) is kept only for a run made
  // with --since: a review without the flag builds and keeps none of it, as before there was the flag.
  assert.deepEqual([listingOf(first.snapshot), listingOf(final.snapshot)?.files.size], [null, 3]);
  // Coverage is of the PR's files now: a carried file counts for every pass, a file reviewed now for the passes that reviewed it.
  assert.deepEqual([final.coverageSummary.complete, final.coverageSummary.files, final.coverageSummary.reviewedOnce, final.coverageSummary.reviewedByAll], [true, 3, 3, 3]);
  assert.deepEqual(final.fileCoverage, { passes: [{ pass: 1, files }, { pass: 2, files }], gaps: [] });
  // No reviewer, duplicate check or rating is told: no payload of theirs holds the earlier review's ID, its commit, a
  // carried mark, a state or the record of what the review builds on.
  for (const call of calls.filter(call => ROLES[call.role].kind !== 'fix-check')) {
    const sent = JSON.stringify(call.payload);
    for (const word of ['1234abcd', X, '"carried"', '"since"', 'lastId', '"origin"', '"check"', 'As it was.']) assert.ok(!sent.includes(word), `${call.role} is not sent ${word}`);
  }
  // The check is sent the earlier findings' texts, the two commits and what changed between them. It is told nothing of
  // the pull request's texts, of the earlier review, its levels and exclusions, or of what this run reports.
  const [checked] = kind('fix-check');
  assert.deepEqual([kind('fix-check').length, checked.label, checked.payload.snapshot], [1, '', { head: NEXT, base: X }]);
  assert.deepEqual(Object.keys(checked.payload).sort(), ['assignment', 'outputLanguage', 'snapshot']);
  assert.deepEqual(Object.keys(checked.payload.assignment).sort(), ['changedFiles', 'changedFilesComplete', 'findingIds', 'findings', 'kind']);
  assert.deepEqual(checked.payload.assignment.findings, ['F-1', 'F-2', 'F-3'].map(id => { const { severity, location, ...texts } = was[id].finding; return { id, location: `base:${location}`, ...texts }; }));
  assert.deepEqual([checked.payload.assignment.changedFiles, checked.payload.assignment.changedFilesComplete], [[{ path: '/src/b.ts', changeType: ['edit'] }], true]);
  for (const word of ['1234abcd', 'severity', 'excluded', 'New defect', f.azure.prUrl(), 'title', 'description', 'userContext', 'reviewer']) assert.ok(!JSON.stringify(checked.payload).includes(word), `The check is not sent ${word}`);
});

test('--since at a later commit that changed no file of the PR runs no reviewer, only the check, and is COMPLETE whatever became of that; a refusal is thrown before any session', async t => {
  const files = ['/src/a.ts', '/src/b.ts'], script = { check: checking() };
  const f = await context(t, { files, models: { reviewers: ['p/a', 'p/b'] }, behave: reviewer((payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:1')] : [])), check: input => script.check(input) });
  const first = await runReview(f.ctx, f.run, f.request);
  const X = f.azure.state.head, earlier = savedAs(first);
  // The same commit, every file covered in every pass: nothing is reviewed, and the reason names the command for the whole PR.
  let before = f.calls.length;
  await assert.rejects(sinceRun(f, earlier, { flag: '--preview' }), error => error instanceof SinceRefusal && error.since === 'nothing' && error.message.endsWith(`To review the whole PR: /pr-review ${f.request.prUrl} --preview`));
  await assert.rejects(sinceRun(f, null), error => error instanceof SinceRefusal && error.since === 'no-review');
  assert.equal(f.calls.length, before, 'No session runs for a review that is not made.');
  // A push that changed no file's content (a merge of the target, say).
  f.azure.push({ head: NEXT });
  const stages = from => f.calls.slice(from).map(call => ROLES[call.role].kind);
  before = f.calls.length;
  const final = await sinceRun(f, earlier);
  assert.deepEqual(stages(before), ['fix-check'], 'No reviewer, duplicate check or rating session.');
  assert.ok(f.notices.includes('Review: no file is reviewed now, so no reviewer runs; the review is made of what is carried.'), f.notices.join('\n'));
  assert.ok(f.notices.includes('Review finished: 1 reported finding(s), 1 of them from the earlier review, 0 need more information; 2/2 file(s) reviewed, 2/2 by every reviewer.'), f.notices.join('\n'));
  assert.equal(final.status, 'COMPLETE');
  assert.deepEqual(rows(final), ['F-1:REPORTED']);
  assert.deepEqual([final.dispositions[0].carried, final.dispositions[0].check], [{ review: '1234abcd', commit: X }, { state: 'open', reason: 'As it was.' }]);
  assert.deepEqual(final.method.since.files, { reviewed: 0, carried: 2 });
  assert.deepEqual([final.method.since.findings, final.method.since.check], [became({ open: 1 }), { findings: 1, sessions: 1, failed: 0, undecided: 0 }]);
  assert.equal(final.method.since.lastId, 1);
  const covered = review => [review.status, review.reviewWarnings, review.coverageSummary, review.fileCoverage, review.coverage];
  assert.deepEqual([final.coverageSummary.complete, final.coverageSummary.reviewedOnce, final.coverageSummary.reviewedByAll], [true, 2, 2]);
  assert.deepEqual(final.fileCoverage.passes.map(pass => pass.files), [files, files]);
  // A check that fails, or whose answer cannot be used, costs its finding's state and nothing else: neither the
  // status, the coverage nor a warning of the review says otherwise.
  for (const [check, code] of [[async () => { throw new Error('The session failed.'); }, 'failed'], [async () => 'It is fixed.', 'missing']]) {
    script.check = check;
    const other = await sinceRun(f, earlier);
    assert.deepEqual(other.dispositions[0].check, { state: 'unclear', code });
    assert.deepEqual([other.method.since.findings, other.method.since.check], [became({ unclear: 1 }), { findings: 1, sessions: 1, failed: 1, undecided: 1 }]);
    assert.deepEqual(covered(other), covered(final));
  }
  // Without a file to review and a finding to check, no session runs.
  before = f.calls.length;
  const none = await sinceRun(f, { ...earlier, final: { ...earlier.final, dispositions: [] } });
  assert.deepEqual([stages(before), none.status, rows(none), none.method.since.findings, none.method.since.check], [[], 'COMPLETE', [], became({}), { findings: 0, sessions: 0, failed: 0, undecided: 0 }]);
  assert.ok(f.notices.includes(`Since review 1234abcd of ${X.slice(0, 10)}: 0 file(s) are reviewed now and 2 are carried. No earlier finding has to be checked.`), f.notices.join('\n'));
  // A forced push replaced the reviewed commit, and Azure DevOps no longer has it.
  f.azure.push({ head: '9'.repeat(40), rewrite: true });
  f.azure.state.fail.compare = () => azureError(404, 'GitCommitDoesNotExistException', 'TF401175: The version descriptor could not be resolved.');
  await assert.rejects(sinceRun(f, earlier), error => error instanceof SinceRefusal && error.since === 'history');
});

test('--since: in the duplicate check the carried findings are one source; a carried finding stays whichever way a merge is written, and no merge joins two of them', async t => {
  const script = {
    find: (payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:3', 'Carried defect')] : [finding('F-1', '/src/a.ts:9', 'Second carried defect')]),
    dedupe: noDuplicates,
  };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, sources: { '/src/a.ts': lines(20) }, behave: reviewer((payload, pass) => script.find(payload, pass)), dedupe: input => script.dedupe(input) });
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(first), ['F-1:REPORTED', 'F-2:REPORTED']);
  const earlier = savedAs(first);
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': lines(20).replace('line 15\n', 'line 15 changed\n') } });
  // This run reports the first carried defect again in other words, the second one too, and a new one.
  script.find = (payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:3', 'The same defect in other words'), finding('F-2', '/src/a.ts:15', 'A new defect')] : [finding('F-1', '/src/a.ts:9', 'The second defect in other words', { severity: 'high' })]);
  const SOURCE = '1/1 pass 3'; // part 1 of the run's one part, of a pass one beyond its two passes
  const merging = async (merged, { failing = false, insisting = false } = {}) => {
    const seen = [];
    script.dedupe = async ({ payload, repair }) => {
      seen.push({ findings: payload.assignment.findings.map(x => [x.id, x.session]), repair });
      if (failing) throw new Error('The duplicate check failed.');
      // Asked to correct a merge, the model takes it back, or insists on it.
      return JSON.stringify({ status: 'COMPLETE', merged: repair && !insisting ? [] : merged, report: '' });
    };
    const final = await sinceRun(f, earlier);
    return { final, seen, byId: Object.fromEntries(final.dispositions.map(row => [row.id, row])) };
  };
  const everyLabel = final => final.dispositions.flatMap(row => [...(row.sessions ?? []), ...(row.alsoReported ?? []).flatMap(also => also.sessions ?? []), row.shard].filter(Boolean));

  // The check is given the carried findings as findings of one session whose label no session of this run has.
  let { final, seen, byId } = await merging([{ id: 'F-3', mergedInto: 'F-1', reason: 'Same cause and fix.' }]);
  // In the review's order: the carried findings, then this run's by place and source.
  assert.deepEqual(seen[0].findings, [['F-1', SOURCE], ['F-2', SOURCE], ['F-3', '1/1 pass 1'], ['F-4', '1/1 pass 2'], ['F-5', '1/1 pass 1']]);
  // A new report merged into a carried finding: the carried one stays as it was and says what it stands for.
  assert.deepEqual(rows(final).sort(), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:MERGED>F-1', 'F-4:REPORTED', 'F-5:REPORTED']);
  assert.equal(byId['F-1'].finding.summary, 'Carried defect');
  assert.deepEqual(byId['F-1'].alsoReported, [{ id: 'F-3', sessions: ['1/1 pass 1'], severity: 'medium' }]);
  assert.deepEqual(byId['F-1'].carried, { review: '1234abcd', commit: first.snapshot.head });
  assert.deepEqual(byId['F-1'].sessions, first.dispositions[0].sessions, 'Its sessions are those its own review recorded.');
  assert.ok(!everyLabel(final).includes(SOURCE), 'The label of the carried source is no session that ran.');
  assert.ok(!JSON.stringify(final.method).includes(SOURCE));
  assert.deepEqual(final.method.duplicateCheck, { groups: 1, failed: 0, merged: 1, refused: 0 });
  assert.deepEqual(final.method.since.findings, became({ open: 2, new: 2 }));

  // A carried finding merged into a new one, as the model wrote it: the carried one stays all the same.
  ({ final, byId } = await merging([{ id: 'F-2', mergedInto: 'F-4', reason: 'Same cause and fix.' }]));
  assert.deepEqual(rows(final).sort(), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED', 'F-4:MERGED>F-2', 'F-5:REPORTED']);
  assert.equal(byId['F-2'].finding.summary, 'Second carried defect');
  assert.deepEqual(byId['F-2'].alsoReported, [{ id: 'F-4', sessions: ['1/1 pass 2'], severity: 'high' }]);
  assert.equal(byId['F-2'].finding.severity, first.dispositions[1].finding.severity, 'Its level is the one the earlier review gave it.');
  assert.equal(byId['F-4'].reason, 'Same cause and fix. [Runtime: merged by the duplicate check of independent reviewer sessions.]');
  // What the model merged into the new finding with it goes into the carried one as well.
  ({ final, byId } = await merging([{ id: 'F-2', mergedInto: 'F-4', reason: 'Same cause and fix.' }, { id: 'F-5', mergedInto: 'F-4', reason: 'The same again.' }]));
  assert.deepEqual(rows(final).sort(), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED', 'F-4:MERGED>F-2', 'F-5:MERGED>F-2']);
  assert.deepEqual(byId['F-2'].alsoReported, [{ id: 'F-4', sessions: ['1/1 pass 2'], severity: 'high' }, { id: 'F-5', sessions: ['1/1 pass 1'], severity: 'medium' }]);
  assert.equal(final.method.duplicateCheck.merged, 2);
  // Its sessions stay those its own review recorded, although a session of another name reported one of the two.
  assert.deepEqual([byId['F-2'].sessions, byId['F-5'].sessions], [first.dispositions[1].sessions, ['1/1 pass 1']]);
  assert.notDeepEqual(first.dispositions[1].sessions, ['1/1 pass 1']);

  // Two carried findings in one merge, directly or through a third finding: refused, as two findings of one session are.
  ({ final, seen } = await merging([{ id: 'F-2', mergedInto: 'F-1', reason: 'Alike.' }], { insisting: true }));
  assert.deepEqual(rows(final).sort(), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED', 'F-4:REPORTED', 'F-5:REPORTED']);
  assert.equal(final.method.duplicateCheck.refused, 1);
  assert.ok(seen.some(turn => turn.repair?.includes(SOURCE)), 'The correction names the source by its label.');
  ({ final } = await merging([{ id: 'F-1', mergedInto: 'F-5', reason: 'Alike.' }, { id: 'F-2', mergedInto: 'F-5', reason: 'Alike.' }], { insisting: true }));
  assert.ok(['F-1', 'F-2'].every(id => rows(final).includes(`${id}:REPORTED`)), 'Neither carried finding goes.');
  assert.ok(final.method.duplicateCheck.refused >= 1);

  // A check that fails keeps every finding, carried and new, with the warning of any failed check.
  ({ final } = await merging([], { failing: true }));
  assert.deepEqual(rows(final).sort(), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED', 'F-4:REPORTED', 'F-5:REPORTED']);
  assert.equal(final.method.duplicateCheck.failed, 1);
  assert.ok(final.reviewWarnings.some(warning => /duplicate check/i.test(warning)), final.reviewWarnings.join('\n'));
});

test('--since: a new record that repeats a carried finding letter for letter is that finding once more, unless its text holds a finding ID where a reference could stand', async t => {
  const script = { find: () => [], dedupe: noDuplicates };
  // One file per text, named so that the review's order is the order written here.
  const texts = { a: 'The guard is dropped', b: 'The guard `F-9` is dropped', c: 'The guard is dropped. See F-9.' };
  const file = kind => `/src/${kind}.ts`, files = Object.keys(texts).map(file);
  const f = await context(t, { files, models: { reviewers: ['p/a'] }, sources: Object.fromEntries(files.map(path => [path, lines(20)])), behave: reviewer((payload, pass) => script.find(payload, pass)), dedupe: input => script.dedupe(input),
    rate: async ({ payload }) => ratings(payload, 'high') });
  script.find = payload => Object.entries(texts).filter(([kind]) => payload.assignment.files.includes(file(kind))).map(([kind, summary], index) => finding(`F-${index + 1}`, `${file(kind)}:3`, summary));
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(first.dispositions.map(row => [row.id, row.finding.summary, row.finding.severity, row.reviewerSeverity]), [['F-1', texts.a, 'high', 'medium'], ['F-2', texts.b, 'high', 'medium'], ['F-3', texts.c, 'high', 'medium']]);
  const earlier = savedAs(first, { models: ['p/a'] });
  // Every file changes below the findings, and the reviewer files the same three records again, at the level it gave them before.
  f.azure.push({ head: NEXT, sources: Object.fromEntries(files.map(path => [path, lines(20).replace('line 15\n', 'line 15 changed\n')])) });
  const checked = [];
  script.dedupe = async ({ payload }) => { checked.push(payload.assignment.findingIds); return JSON.stringify({ status: 'COMPLETE', merged: [], report: '' }); };
  const final = await sinceRun(f, earlier);
  // The plain text and the one whose ID stands in code are the carried findings once more; the one that names a finding is the duplicate check's.
  assert.deepEqual(rows(final).sort(), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED', 'F-4:MERGED>F-1', 'F-5:MERGED>F-2', 'F-6:REPORTED']);
  assert.deepEqual(checked, [['F-3', 'F-6']], 'Only the pair the runtime did not match is given to the check, and both stay where it merges none.');
  const byId = Object.fromEntries(final.dispositions.map(row => [row.id, row]));
  assert.equal(byId['F-1'].finding.severity, 'high', 'The carried finding keeps the level the earlier review gave it, which the new record never had.');
  assert.deepEqual(byId['F-1'].alsoReported, [{ id: 'F-4', sessions: ['1/1'], severity: 'medium' }], 'The carried finding lists the record that repeats it.');
  assert.ok(final.reviewWarnings.includes('Removed 2 exact duplicate finding(s); findings that differ in any field are kept.'), final.reviewWarnings.join('\n'));
  assert.deepEqual(f.of('rating').at(-1).payload.assignment.findingIds, ['F-6'], 'What was matched is not rated again.');
  assert.deepEqual(final.method.since.findings, became({ open: 3, new: 1 }));
  assert.equal(final.method.since.lastId, 6, 'A record that was matched used its number all the same.');
});

test('--since: such a repeat is known also where the finding has no lines now: at those it had last, in the earlier review or at its last report', async t => {
  const file = lines(20), script = { find: () => [finding('F-1', '/src/a.ts:3', 'The guard is dropped')], say: () => ({}) };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a'] }, sources: { '/src/a.ts': file }, behave: reviewer((payload, pass) => script.find(payload, pass)), dedupe: noDuplicates, check: checking(item => script.say(item)) });
  const first = await runReview(f.ctx, f.run, f.request), fixed = line => ({ state: 'fixed', reason: 'It is corrected.', evidence: [`head:/src/a.ts:${line}`] });
  const stateOf = final => { const { state, said, again } = final.dispositions[0].check; return [rows(final), state, said, again]; };
  // The cited line is only indented. The check takes that for the correction; the reviewer files the same record again.
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': file.replace('line 3\n', '  line 3\n') } });
  script.say = () => fixed(3);
  let final = await sinceRun(f, savedAs(first, { models: ['p/a'], adjustments: { excluded: ['F-1'], severity: {} } }));
  assert.deepEqual(stateOf(final), [['F-1:REPORTED', 'F-2:MERGED>F-1'], 'open', 'fixed', 'F-2']);
  assert.deepEqual([final.carriedAdjustments.excluded, final.method.since.findings], [['F-1'], became({ open: 1 })], 'A person excluded it, and it stays excluded.');

  // Two lines further down in the review that is built on, where it was found again on its own lines; then indented.
  const moved = `one\ntwo\n${file}`, asWritten = script.find;
  script.find = () => [];
  script.say = () => ({});
  f.azure.push({ head: '1'.repeat(40), sources: { '/src/a.ts': moved } });
  const second = await sinceRun(f, savedAs(first, { models: ['p/a'] }));
  assert.deepEqual([second.dispositions[0].finding.location, second.dispositions[0].origin.location], ['/src/a.ts:5', '/src/a.ts:3']);
  f.azure.push({ head: '2'.repeat(40), sources: { '/src/a.ts': moved.replace('line 3\n', '  line 3\n') } });
  script.find = () => [finding('F-1', '/src/a.ts:5', 'The guard is dropped')];
  script.say = () => fixed(5);
  final = await sinceRun(f, savedAs(second, { id: '5678abcd', models: ['p/a'] }));
  assert.deepEqual(stateOf(final), [['F-1:REPORTED', 'F-2:MERGED>F-1'], 'open', 'fixed', 'F-2']);
  // Without lines in the review that is built on, whose check could not tell: those it was last reported at.
  script.find = () => [];
  script.say = () => ({ state: 'unclear', location: '' });
  f.azure.push({ head: '3'.repeat(40), sources: { '/src/a.ts': file.replace('line 3\n', '  line 3\n') } });
  const third = await sinceRun(f, savedAs(first, { models: ['p/a'] }));
  assert.deepEqual([third.dispositions[0].finding.location, third.dispositions[0].origin.location], ['/src/a.ts', '/src/a.ts:3']);
  f.azure.push({ head: '4'.repeat(40), sources: { '/src/a.ts': file.replace('line 3\n', '\tline 3\n') } });
  script.find = asWritten;
  script.say = () => fixed(3);
  final = await sinceRun(f, savedAs(third, { id: '5678abcd', models: ['p/a'] }));
  assert.deepEqual(stateOf(final), [['F-1:REPORTED', 'F-2:MERGED>F-1'], 'open', 'fixed', 'F-2']);
  // With known lines the finding stands where they are: the same words elsewhere are another record, which the duplicate check compares.
  f.azure.push({ head: '5'.repeat(40), sources: { '/src/a.ts': moved } });
  script.say = () => ({});
  final = await sinceRun(f, savedAs(first, { models: ['p/a'] }));
  assert.deepEqual([rows(final), final.dispositions[0].finding.location], [['F-1:REPORTED', 'F-2:REPORTED'], '/src/a.ts:5']);
});

test('--since: a finding has one place at which the runtime knows it word for word; the same words elsewhere are a finding, which the duplicate check compares', async t => {
  const file = lines(20), at = line => finding('F-1', `/src/a.ts:${line}`, 'The guard is dropped'), script = { compared: [] };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, sources: { '/src/a.ts': file }, behave: reviewer((payload, pass) => script.find(pass)), check: checking(() => ({ state: 'partly', reason: 'One path is corrected.', evidence: ['head:/src/a.ts:3'], remains: 'The other path.', location: script.left })),
    // The check merges whatever it is given, and nothing where it is asked again because that would join two findings of one session.
    dedupe: async ({ payload, repair }) => {
      const { findingIds: [kept, ...others], findings } = payload.assignment;
      if (!repair) script.compared.push(findings.map(row => [row.id, row.session]));
      return JSON.stringify({ status: 'COMPLETE', merged: repair ? [] : others.map(id => ({ id, mergedInto: kept, reason: 'Alike.' })), report: '' });
    } });
  script.find = pass => (pass ? [] : [at(3)]);
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(first), ['F-1:REPORTED']);
  // Its line changes, and the check says where the rest of it stands now: that is its place.
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': file.replace('line 3\n', '  line 3\n') } });
  const again = async (left, find) => {
    Object.assign(script, { left, find, compared: [] });
    const { dispositions } = await sinceRun(f, savedAs(first));
    return { rows: rows({ dispositions }), places: dispositions.filter(row => row.status === 'REPORTED').map(row => row.finding.location), compared: script.compared };
  };
  // One session files the same words at both places, each of which needs its correction: one is the finding, the other stays one of its own.
  assert.deepEqual(await again('/src/a.ts:7', pass => (pass ? [] : [at(3), at(7)])), { rows: ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:MERGED>F-1'], places: ['/src/a.ts:7', '/src/a.ts:3'], compared: [] });
  // The same where the check spells its place in another way: neither record is written like the finding, and both stay.
  assert.deepEqual(await again('head:/src/a.ts:7', pass => (pass ? [] : [at(3), at(7)])), { rows: ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED'], places: ['head:/src/a.ts:7', '/src/a.ts:3', '/src/a.ts:7'],
    compared: [[['F-1', '1/1 pass 3'], ['F-2', '1/1 pass 1'], ['F-3', '1/1 pass 1']]] });
  // Two sessions file them, each at one: what stands at the other place is the duplicate check's to judge, which here calls it the same.
  assert.deepEqual(await again('/src/a.ts:7', pass => [at(pass ? 3 : 7)]), { rows: ['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-3:MERGED>F-1'], places: ['/src/a.ts:7'], compared: [[['F-1', '1/1 pass 3 + 1/1 pass 1'], ['F-2', '1/1 pass 2']]] });
  // Where it stood before, both sessions' records are one new finding, and that is the duplicate check's as well.
  assert.deepEqual(await again('/src/a.ts:7', () => [at(3)]), { rows: ['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-3:MERGED>F-1'], places: ['/src/a.ts:7'], compared: [[['F-1', '1/1 pass 3'], ['F-2', '1/1 pass 1 + 1/1 pass 2']]] });
});

test('--since: what a comparison left open is not settled by a check of the finding alone: it stays "cannot tell" until something is pushed', async t => {
  const file = lines(20), script = { find: () => [finding('F-1', '/src/a.ts:3', 'The guard is dropped')], check: checking(), dedupe: noDuplicates };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a'] }, sources: { '/src/a.ts': file }, behave: reviewer((payload, pass) => script.find(payload, pass)), dedupe: input => script.dedupe(input), check: input => script.check(input) });
  const first = await runReview(f.ctx, f.run, f.request), broken = async () => { throw new Error('The session failed.'); };
  const fixed = checking(() => ({ state: 'fixed', reason: 'It is corrected.', evidence: ['head:/src/a.ts:15'] }));
  const statesOf = final => [final.dispositions.map(row => [row.id, row.status, row.check?.state, row.check?.code]), final.method.since.retired.map(row => row.id)];
  // A reviewer reports it in other words, and neither the check of the finding nor the comparison gives an answer.
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': file.replace('line 15\n', 'line 15 changed\n') } });
  Object.assign(script, { find: () => [finding('F-1', '/src/a.ts:3', 'The guard is gone')], check: broken, dedupe: broken });
  const second = await sinceRun(f, savedAs(first, { models: ['p/a'] }));
  assert.deepEqual(statesOf(second), [[['F-1', 'REPORTED', 'unclear', 'failed'], ['F-2', 'REPORTED', undefined, undefined]], []]);
  // The same command again, without a push: the check calls it fixed, and nobody compares it with that report.
  Object.assign(script, { find: () => assert.fail('No reviewer runs.'), check: fixed, dedupe: () => assert.fail('No comparison runs.') });
  const again = await sinceRun(f, savedAs(second, { id: '5678abcd', models: ['p/a'] }));
  assert.deepEqual(statesOf(again), [[['F-1', 'REPORTED', 'unclear', 'compare'], ['F-2', 'REPORTED', 'open', 'same-commit']], []]);
  // Once more: that is what is known of it as long as nothing is pushed. The record counts what is left to be checked
  // again, which the receipt goes by: one finding after the check that failed, none now.
  assert.deepEqual([second, again].map(final => final.method.since.check), [{ findings: 1, sessions: 1, failed: 1, undecided: 1 }, { findings: 1, sessions: 1, failed: 0, undecided: 0 }]);
  await assert.rejects(sinceRun(f, savedAs(again, { id: '9abc1234', models: ['p/a'] })), /nothing changed since review 9abc1234/);
  // After a push the reviewers and the comparison run again, and the check decides.
  f.azure.push({ head: '1'.repeat(40), sources: { '/src/a.ts': file.replace('line 15\n', 'line 15 changed again\n') } });
  Object.assign(script, { find: () => [], dedupe: noDuplicates });
  assert.deepEqual(statesOf(await sinceRun(f, savedAs(again, { id: '9abc1234', models: ['p/a'] }))), [[], ['F-1', 'F-2']]);
});

test('--since: a check that failed leaves nothing to check again where a reviewer reported its finding again, whatever else is "cannot tell"', async t => {
  const file = lines(20), at = (line, words) => finding(`F-${line}`, `/src/a.ts:${line}`, words), script = { find: () => [at(3, 'The guard is dropped'), at(9, 'The lock is dropped')], dedupe: noDuplicates };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a'] }, sources: { '/src/a.ts': file }, behave: reviewer((payload, pass) => script.find(payload, pass)), dedupe: input => script.dedupe(input),
    // Each finding is checked in a session of its own: F-1's fails, and F-2's calls it fixed.
    check: async input => {
      const { findingIds } = input.payload.assignment;
      if (findingIds.length > 1) throw Object.assign(new Error('The context is full.'), { failureClass: 'overflow' });
      if (findingIds[0] === 'F-1') throw new Error('The session failed.');
      return checking(() => ({ state: 'fixed', evidence: ['head:/src/a.ts:15'] }))(input);
    } });
  const first = await runReview(f.ctx, f.run, f.request);
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': file.replace('line 15\n', 'line 15 changed\n') } });
  // The reviewer files the first in the same words and the second in others, and the comparison fails.
  Object.assign(script, { find: () => [at(3, 'The guard is dropped'), at(9, 'The lock is gone')], dedupe: async () => { throw new Error('The session failed.'); } });
  const second = await sinceRun(f, savedAs(first, { models: ['p/a'] }));
  assert.deepEqual(second.dispositions.filter(row => row.check).map(row => [row.id, row.check.state, row.check.code]), [['F-1', 'open', undefined], ['F-2', 'unclear', 'compare']]);
  assert.deepEqual([second.method.since.findings, second.method.since.check], [became({ open: 1, unclear: 1, new: 1 }), { findings: 2, sessions: 2, failed: 1, undecided: 0 }]);
  await assert.rejects(sinceRun(f, savedAs(second, { id: '5678abcd', models: ['p/a'] })), /nothing changed since review 5678abcd/);
});

test('--since: a run remembers for its receipt why its checks gave no answer, in the order of the batches, and no warning, saved record or other session is told', async t => {
  const file = lines(20), script = { find: () => [3, 5, 7, 9].map(line => finding(`F-${line}`, `/src/a.ts:${line}`, `The guard of line ${line} is dropped`)) };
  let last, ended = new Promise(resolve => { last = resolve; }), answering = [];
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a'] }, sources: { '/src/a.ts': file }, behave: reviewer((payload, pass) => script.find(payload, pass)),
    // Every finding ends up in a session of its own. F-1's is the last to fail, F-2's gives no usable answer, F-3's fails like
    // F-1's, and F-4's fails first, for another cause.
    check: async input => {
      const { findingIds } = input.payload.assignment;
      if (findingIds.length > 1) throw Object.assign(new Error('The context is full.'), { failureClass: 'overflow' });
      if (answering.includes(findingIds[0])) return checking()(input);
      if (findingIds[0] === 'F-2') return 'It is fixed.';
      if (findingIds[0] !== 'F-4') await ended;
      else setTimeout(last, 5);
      throw new Error(findingIds[0] === 'F-4' ? 'The provider is down.' : 'The session ended.');
    } });
  const first = await runReview(f.ctx, f.run, f.request);
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': file.replace('line 15\n', 'line 15 changed\n') } });
  script.find = () => [finding('F-1', '/src/a.ts:15', 'A new one')];
  const run = { id: 'run67890', profile: 'review', active: true, controller: new AbortController(), stages: [] }, calls = f.calls.length;
  const second = await runReview({ ...f.ctx, earlier: () => savedAs(first, { models: ['p/a'] }) }, run, { ...f.request, since: true });
  assert.deepEqual(run.checkFailures, ['The session ended.', 'no usable answer', 'The provider is down.']);
  assert.deepEqual(second.method.since.check, { findings: 4, sessions: 4, failed: 4, undecided: 4 });
  for (const told of [JSON.stringify(second), JSON.stringify(f.calls.slice(calls).filter(call => ROLES[call.role].format !== 'fix-check').map(call => call.payload))]) assert.doesNotMatch(told, /session ended|provider is down|no usable answer/);
  // A check that answered adds no cause. A run whose checks all answered remembers none, and neither does one without a check.
  for (const [ids, failed, causes] of [[['F-1', 'F-2', 'F-3'], 1, ['The provider is down.']], [['F-1', 'F-2', 'F-3', 'F-4'], 0, undefined]]) {
    answering = ids;
    const other = { id: 'run24680', profile: 'review', active: true, controller: new AbortController(), stages: [] };
    const { method } = await runReview({ ...f.ctx, earlier: () => savedAs(first, { models: ['p/a'] }) }, other, { ...f.request, since: true });
    assert.deepEqual([method.since.check.sessions, method.since.check.failed, other.checkFailures], [4, failed, causes]);
  }
  assert.equal(f.run.checkFailures, undefined);
});

test('--since: where a file was deleted and another renamed onto its path, the unchanged lines of that one correct nothing', async t => {
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a'] }, sources: { '/src/a.ts': lines(20), '/src/from.ts': 'one\ntwo\nthree\n' }, behave: reviewer(() => [finding('F-1', '/src/a.ts:3')]),
    check: checking(() => ({ state: 'fixed', reason: 'The file is another one.', evidence: ['head:/src/a.ts:1'] })) });
  const earlier = savedAs(await runReview(f.ctx, f.run, f.request), { models: ['p/a'] });
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': 'one\ntwo\nTHREE\n' } });
  // Azure DevOps lists the path twice: the file that was there, and the one that is.
  f.azure.state.fail.changes = call => (call.query.$compareTo ? { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...AZURE_HEADERS }, body: JSON.stringify({ changeEntries: [
    { item: { path: '/src/a.ts' }, changeType: 'delete' }, { item: { path: '/src/a.ts' }, originalPath: '/src/from.ts', changeType: 'rename, edit' }] }) } : undefined);
  const final = await sinceRun(f, earlier), [check] = f.of('fix-check');
  assert.deepEqual(final.dispositions[0].check, { state: 'unclear', code: 'unverified', said: 'fixed', reason: 'The file is another one.' });
  assert.match(check.repairs[0], /head:\/src\/a\.ts:1 holds no line that differs between base and head/);
  // Its session is given both entries.
  assert.deepEqual(check.payload.assignment.changedFiles, [{ path: '/src/a.ts', changeType: ['delete'] }, { path: '/src/a.ts', changeType: ['rename', 'edit'], originalPath: '/src/from.ts' }]);
  assert.equal(check.payload.assignment.changedFilesComplete, true);
});

test('--since: a reviewer is sent what a full review sends for a shard of the same files', async t => {
  const files = ['/src/a.ts', '/src/b.ts'];
  const f = await context(t, { files, workflow: { shardFiles: 1 }, models: { reviewers: ['p/a', 'p/b'] }, sources: Object.fromEntries(files.map(path => [path, lines(20)])),
    behave: reviewer((payload, pass) => (pass === 0 && payload.assignment.files.includes('/src/a.ts') ? [finding('F-1', '/src/a.ts:3')] : [])) });
  const earlier = savedAs(await runReview(f.ctx, f.run, f.request));
  f.azure.push({ head: NEXT, sources: { '/src/b.ts': lines(20).replace('line 15\n', 'line 15 changed\n') } });
  const sent = async start => { const before = f.calls.length; await start(); return f.calls.slice(before).filter(call => ROLES[call.role].kind === 'review').map(call => ({ role: call.role, label: call.label, payload: call.payload })); };
  const since = await sent(() => sinceRun(f, earlier));
  const full = await sent(() => runReview(f.ctx, { id: 'run67890', profile: 'review', active: true, controller: new AbortController(), stages: [] }, f.request));
  assert.deepEqual(since.map(call => call.payload.assignment.files), [['/src/b.ts'], ['/src/b.ts']]);
  assert.deepEqual(full.map(call => call.payload.assignment.files.join()).sort(), ['/src/a.ts', '/src/a.ts', '/src/b.ts', '/src/b.ts']);
  // The full review's sessions for the shard of the changed file, one per pass, by their roles.
  const same = since.map(call => full.find(other => other.role === call.role && other.payload.assignment.files.join() === '/src/b.ts'));
  assert.equal(new Set(since.map(call => call.role)).size, 2);
  // The same payload byte for byte, but for the shard's place among the run's shards, which its label and the range
  // of its finding IDs follow: the full review has two shards and this file is its second, this run has one.
  assert.deepEqual([since[0].payload.assignment.shard, since[0].payload.assignment.firstFindingId], ['1/1', 'F-1001']);
  assert.deepEqual([same[0].payload.assignment.shard, same[0].payload.assignment.firstFindingId], ['2/2', 'F-2001']);
  const text = call => JSON.stringify({ ...call.payload, assignment: { ...call.payload.assignment, shard: 'n/m', firstFindingId: 'F-n001' } });
  for (const pass of [0, 1]) {
    assert.equal(text(since[pass]), text(same[pass]), `pass ${pass + 1}`);
  }
  // The snapshot a reviewer is given lists every changed file of the PR, as in a full review.
  assert.deepEqual(since[0].payload.snapshot.files, files);
  // Where every file changed, the run's shards are the full review's, and every payload is the same byte for byte.
  f.azure.push({ head: '9'.repeat(40), sources: Object.fromEntries(files.map(path => [path, lines(20).replace('line 5\n', 'line 5 changed\n')])) });
  const all = await sent(() => sinceRun(f, earlier)), whole = await sent(() => runReview(f.ctx, { id: 'run24680', profile: 'review', active: true, controller: new AbortController(), stages: [] }, f.request));
  assert.equal(all.length, 4);
  assert.deepEqual(all.map(call => [call.role, call.label, JSON.stringify(call.payload)]), whole.map(call => [call.role, call.label, JSON.stringify(call.payload)]));
});

test('--since: a run without a usable answer builds nothing; a pass that failed leaves its files for the next --since', async t => {
  const files = ['/src/a.ts', '/src/b.ts'];
  const script = { behave: reviewer((payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:3')] : [])) };
  const f = await context(t, { files, models: { reviewers: ['p/a', 'p/b'] }, sources: Object.fromEntries(files.map(path => [path, lines(20)])), behave: input => script.behave(input) });
  const first = await runReview(f.ctx, f.run, f.request);
  const earlier = savedAs(first, { adjustments: { excluded: ['F-1'], severity: {} } });
  f.azure.push({ head: NEXT, sources: { '/src/b.ts': lines(20).replace('line 15\n', 'line 15 changed\n') } });

  // No session gives a usable review: the result is that of any such review, of version 1, and nothing is carried.
  script.behave = async ({ payload }) => JSON.stringify({ status: 'COMPLETE', coverage: { files: [], gaps: [] }, additionalFiles: [], findings: [], report: `Nothing checked in ${payload.assignment.shard}` });
  const none = await sinceRun(f, earlier);
  assert.equal(none.status, 'PARTIAL');
  assert.deepEqual([none.method.version, none.method.since, none.carriedAdjustments], [1, undefined, undefined]);
  assert.deepEqual(rows(none), []);
  assert.ok(none.reviewWarnings.includes('This run was to review what changed since review 1234abcd; no session of it gave a usable review, so nothing of that review was carried and it stays as it is.'), none.reviewWarnings.join('\n'));
  assert.deepEqual(none.fileCoverage, { passes: [{ pass: 1, files: [] }, { pass: 2, files: [] }], gaps: [] });

  // The second pass's session fails: the file reviewed now is covered by the first pass alone, the carried file by both.
  script.behave = async input => { if (input.pass === 1) throw Object.assign(new Error('The session failed.'), { failure: 'permanent' }); return reviewer(() => [finding('F-1', '/src/b.ts:15', 'New in b')])(input); };
  const second = await sinceRun(f, earlier);
  assert.equal(second.status, 'COMPLETE');
  assert.deepEqual(rows(second), ['F-1:REPORTED', 'F-2:REPORTED']);
  assert.deepEqual(second.fileCoverage.passes, [{ pass: 1, files }, { pass: 2, files: ['/src/a.ts'] }]);
  assert.deepEqual([second.coverageSummary.complete, second.coverageSummary.reviewedOnce, second.coverageSummary.reviewedByAll], [true, 2, 1]);
  // The next --since, at the same commit, reviews the file that one pass did not cover, and afterwards every pass covered every file.
  script.behave = reviewer(() => []);
  const before = f.calls.length;
  const third = await sinceRun(f, savedAs(second, { id: '5678abcd' }));
  assert.deepEqual(f.calls.slice(before).filter(call => ROLES[call.role].kind === 'review').map(call => call.payload.assignment.files), [['/src/b.ts'], ['/src/b.ts']]);
  assert.deepEqual(third.fileCoverage.passes, [{ pass: 1, files }, { pass: 2, files }]);
  assert.deepEqual([third.coverageSummary.reviewedOnce, third.coverageSummary.reviewedByAll], [2, 2]);
  // The chain's findings and numbers go on: both findings are carried, from the review that held them last, and the highest number stays.
  assert.deepEqual(third.dispositions.map(row => [row.id, row.carried.review]), [['F-1', '5678abcd'], ['F-2', '5678abcd']]);
  assert.deepEqual([third.method.since.review, third.method.since.lastId, third.method.since.findings], ['5678abcd', 2, became({ open: 2 })]);
  assert.deepEqual(third.method.since.models, ['p/a', 'p/b']);
});

test('--since: the record counts the files that a pass of this run reviewed, not the files the run was to review', async t => {
  const files = ['/src/a.ts', '/src/b.ts', '/src/c.ts'], changed = lines(20).replace('line 15\n', 'line 15 changed\n');
  const script = { behave: reviewer(() => []) };
  const f = await context(t, { files, models: { reviewers: ['p/a', 'p/b'] }, sources: Object.fromEntries(files.map(path => [path, lines(20)])), behave: input => script.behave(input) });
  const earlier = savedAs(await runReview(f.ctx, f.run, f.request));
  f.azure.push({ head: NEXT, sources: { '/src/b.ts': changed, '/src/c.ts': changed } });
  // A session that reviews one of its two files and says so, in every turn it is given.
  const only = of => async ({ payload, pass, read }) => {
    const path = of(pass);
    read(path);
    return answer(payload, [], { status: 'PARTIAL', coverage: { files: [path], gaps: ['The other file was not read.'] } });
  };
  const counts = final => [final.status, final.method.since.files, final.coverageSummary.files, final.coverageSummary.reviewedOnce, final.coverageSummary.reviewedByAll, final.coverageSummary.unreviewedFiles];

  // Both passes are given b.ts and c.ts, and both review b.ts alone: one file was reviewed now, and c.ts by nobody.
  script.behave = only(() => '/src/b.ts');
  const before = f.calls.length;
  const one = await sinceRun(f, earlier);
  assert.deepEqual(f.calls.slice(before).filter(call => ROLES[call.role].kind === 'review').map(call => call.payload.assignment.files), [['/src/b.ts', '/src/c.ts'], ['/src/b.ts', '/src/c.ts']]);
  assert.deepEqual(counts(one), ['COMPLETE', { reviewed: 1, carried: 1 }, 3, 2, 2, 1]);
  assert.deepEqual(one.fileCoverage.passes, [{ pass: 1, files: ['/src/a.ts', '/src/b.ts'] }, { pass: 2, files: ['/src/a.ts', '/src/b.ts'] }]);
  // A file that one pass alone reviewed was reviewed: each pass reviews another of the two.
  script.behave = only(pass => (pass === 0 ? '/src/b.ts' : '/src/c.ts'));
  const two = await sinceRun(f, earlier);
  assert.deepEqual(counts(two), ['COMPLETE', { reviewed: 2, carried: 1 }, 3, 3, 1, 0]);
});

/** A review as it comes back from disk: plain data that shares nothing with the run that made it. */
const reloaded = final => JSON.parse(JSON.stringify(final));
const LATER = 'f'.repeat(40), LAST = '9'.repeat(40);
const REVIEWERS = ['azpr-review-reviewer', 'azpr-review-reviewerb'];

test('--since: a gap of the earlier review stands with the files of its answer that are still carried, and is gone once each of them was assigned again', async t => {
  const files = ['/a/1.ts', '/a/2.ts', '/b/1.ts', '/b/2.ts'], changed = lines(20).replace('line 15\n', 'line 15 changed\n');
  const A = 'The callers in /a were not traced.', B = '/b/2.ts was not read.', C = 'The tests of /b/2.ts were not read.';
  const script = {};
  const f = await context(t, { files, workflow: { shardFiles: 2 }, models: { reviewers: ['p/a', 'p/b'], rater: false }, sources: Object.fromEntries(files.map(path => [path, lines(20)])),
    behave: async input => { for (const path of input.payload.assignment.files) input.read(path); return script.answer(input); } });
  const partial = (payload, listed, gaps) => answer(payload, [], { status: 'PARTIAL', coverage: { files: listed, gaps } });
  const assigned = from => f.calls.slice(from).filter(call => ROLES[call.role].kind === 'review').map(call => call.payload.assignment.files);
  const told = final => REVIEWERS.map(role => final.coverage[role].gaps);
  const summary = final => [final.coverageSummary.complete, final.coverageSummary.reasons, final.coverageSummary.reviewedOnce, final.coverageSummary.reviewedByAll];

  // The first review: the session of pass 1 that had /a names unfinished work, and the session of pass 2 that had
  // /b reviewed one of its two files.
  script.answer = ({ payload, pass }) => (pass === 0 && payload.assignment.shard === '1/2' ? partial(payload, payload.assignment.files, [A])
    : pass === 1 && payload.assignment.shard === '2/2' ? partial(payload, ['/b/1.ts'], [B]) : answer(payload, []));
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(first.fileCoverage, { passes: [{ pass: 1, files }, { pass: 2, files: ['/a/1.ts', '/a/2.ts', '/b/1.ts'] }],
    gaps: [{ pass: 1, session: '1/2 pass 1', files: ['/a/1.ts', '/a/2.ts'], gaps: [A] }, { pass: 2, session: '2/2 pass 2', files: ['/b/1.ts', '/b/2.ts'], gaps: [B] }] });
  assert.deepEqual(summary(first), [false, ['reviewer-gaps'], 4, 3]);

  // The same commit: the file that a pass did not cover is reviewed, and a gap by itself brings no file back. Each
  // entry stands with the files of its answer that are still carried, under the review that named it and before
  // the entries of this run; coverage is not complete while one stands, although every pass covered every file.
  script.answer = ({ payload, pass }) => (pass === 0 ? partial(payload, payload.assignment.files, [C]) : answer(payload, []));
  let before = f.calls.length;
  const second = await sinceRun(f, savedAs(reloaded(first), { id: '1111abcd' }));
  assert.deepEqual(assigned(before), [['/b/2.ts'], ['/b/2.ts']]);
  assert.deepEqual(second.fileCoverage, { passes: [{ pass: 1, files }, { pass: 2, files }],
    gaps: [{ pass: 1, session: '1/2 pass 1', files: ['/a/1.ts', '/a/2.ts'], gaps: [A], review: '1111abcd' }, { pass: 2, session: '2/2 pass 2', files: ['/b/1.ts'], gaps: [B], review: '1111abcd' },
      { pass: 1, session: '1/1 pass 1', files: ['/b/2.ts'], gaps: [C] }] });
  assert.deepEqual(summary(second), [false, ['reviewer-gaps'], 4, 4]);
  assert.deepEqual(told(second), [[A, C], [B]]);

  // A push changes one file of each directory: the gap whose last carried file is assigned again is gone, and the
  // others stand with what is left of their files, each under the review that named it.
  f.azure.push({ head: NEXT, sources: { '/a/1.ts': changed, '/b/1.ts': changed } });
  script.answer = ({ payload }) => answer(payload, []);
  before = f.calls.length;
  const third = await sinceRun(f, savedAs(reloaded(second), { id: '2222abcd' }));
  assert.deepEqual(assigned(before), [['/a/1.ts', '/b/1.ts'], ['/a/1.ts', '/b/1.ts']]);
  assert.deepEqual(third.fileCoverage, { passes: [{ pass: 1, files }, { pass: 2, files }],
    gaps: [{ pass: 1, session: '1/2 pass 1', files: ['/a/2.ts'], gaps: [A], review: '1111abcd' }, { pass: 1, session: '1/1 pass 1', files: ['/b/2.ts'], gaps: [C], review: '2222abcd' }] });
  assert.deepEqual(summary(third), [false, ['reviewer-gaps'], 4, 4]);
  assert.deepEqual(told(third), [[A, C], []]);

  // Once the other two files were assigned again no gap is left, and none comes back: the review is complete.
  f.azure.push({ head: LATER, sources: { '/a/2.ts': changed, '/b/2.ts': changed } });
  before = f.calls.length;
  const fourth = await sinceRun(f, savedAs(reloaded(third), { id: '3333abcd' }));
  assert.deepEqual(assigned(before), [['/a/2.ts', '/b/2.ts'], ['/a/2.ts', '/b/2.ts']]);
  assert.deepEqual(fourth.fileCoverage, { passes: [{ pass: 1, files }, { pass: 2, files }], gaps: [] });
  assert.deepEqual(summary(fourth), [true, [], 4, 4]);
  assert.deepEqual(told(fourth), [[], []]);
});

test('--since: the IDs, the record and what the later stages are given do not depend on which session finishes first', async t => {
  const files = ['/a/1.ts', '/a/2.ts', '/b/1.ts', '/b/2.ts', '/c.ts'], changed = lines(20).replace('line 15\n', 'line 15 changed\n');
  const old = { '/a/1.ts': [['/a/1.ts:3', 'Old in a1']], '/b/2.ts': [['/b/2.ts:5', 'Old in b2']], '/c.ts': [['/c.ts:2', 'Old in c']] };
  const now = [{ '/a/1.ts': [['/a/1.ts:15', 'New in a1, pass 1']], '/b/1.ts': [['/b/1.ts:4', 'New in b1, pass 1']], '/b/2.ts': [['/b/2.ts:15', 'New in b2, pass 1']] },
    { '/a/1.ts': [['/a/1.ts:15', 'New in a1, pass 2']], '/b/2.ts': [['/b/2.ts:9', 'New in b2, pass 2']] }];
  // An answer numbers its findings by itself: every answer of the run calls its first finding F-1.
  const filed = (payload, table) => payload.assignment.files.flatMap(path => table[path] ?? []).map(([location, summary], index) => finding(`F-${index + 1}`, location, summary));
  const of = (calls, kind) => calls.filter(call => ROLES[call.role].kind === kind);
  const run = async gate => {
    const script = { find: (payload, pass) => (pass === 0 ? filed(payload, old) : []) };
    const f = await context(t, { files, workflow: { shardFiles: 2, parallelSessions: 6 }, models: { reviewers: ['p/a', 'p/b'] }, sources: Object.fromEntries(files.map(path => [path, lines(20)])),
      behave: reviewer((payload, pass) => script.find(payload, pass)) });
    const first = await runReview(f.ctx, f.run, f.request);
    f.azure.push({ head: NEXT, sources: { '/a/1.ts': changed, '/b/1.ts': changed, '/b/2.ts': changed } });
    script.find = (payload, pass) => filed(payload, now[pass]);
    const before = f.calls.length, order = gate?.(f);
    const final = await sinceRun(f, savedAs(reloaded(first)));
    return { final, calls: f.calls.slice(before), order };
  };

  const natural = await run();
  const sessions = of(natural.calls, 'review').map(call => call.label);
  assert.deepEqual(sessions, ['reviewer 1 of 2, part 1 of 2', 'reviewer 1 of 2, part 2 of 2', 'reviewer 2 of 2, part 1 of 2', 'reviewer 2 of 2, part 2 of 2']);
  // The carried findings keep their IDs, in the earlier review's order; this run's follow by place and source.
  assert.deepEqual(natural.final.dispositions.map(row => [row.id, row.status, row.finding.location, row.finding.summary]), [
    ['F-1', 'REPORTED', '/a/1.ts:3', 'Old in a1'], ['F-2', 'REPORTED', '/b/2.ts:5', 'Old in b2'], ['F-3', 'REPORTED', '/c.ts:2', 'Old in c'],
    ['F-4', 'REPORTED', '/a/1.ts:15', 'New in a1, pass 1'], ['F-5', 'REPORTED', '/a/1.ts:15', 'New in a1, pass 2'], ['F-6', 'REPORTED', '/b/1.ts:4', 'New in b1, pass 1'],
    ['F-7', 'REPORTED', '/b/2.ts:9', 'New in b2, pass 2'], ['F-8', 'REPORTED', '/b/2.ts:15', 'New in b2, pass 1']]);
  assert.deepEqual(of(natural.calls, 'dedupe').map(call => [call.payload.assignment.side, call.payload.assignment.file, call.payload.assignment.findingIds]),
    [['head', '/a/1.ts', ['F-1', 'F-4', 'F-5']], ['head', '/b/2.ts', ['F-2', 'F-7', 'F-8']]]);
  assert.deepEqual(of(natural.calls, 'rating').map(call => call.payload.assignment.findingIds), [['F-4', 'F-5', 'F-6', 'F-7', 'F-8']]);
  // The carried findings are one source: part 1 of the run's two parts, of a pass one beyond its two passes.
  assert.deepEqual(of(natural.calls, 'dedupe')[0].payload.assignment.findings.map(x => [x.id, x.session]), [['F-1', '1/2 pass 3'], ['F-4', '1/2 pass 1'], ['F-5', '1/2 pass 2']]);

  const late = await run(reverse(sessions));
  assert.deepEqual([late.order.started, late.order.finished], [sessions, sessions.toReversed()]);
  const told = result => ({ dispositions: result.final.dispositions, findings: result.final.findings, method: result.final.method, coverage: result.final.coverage,
    coverageSummary: result.final.coverageSummary, fileCoverage: result.final.fileCoverage, report: result.final.report, warnings: result.final.reviewWarnings,
    dedupe: of(result.calls, 'dedupe').map(call => call.payload), rating: of(result.calls, 'rating').map(call => call.payload) });
  assert.deepEqual(told(late), told(natural), 'The same answers give the same review, whatever order they arrive in.');
});

test('--since: an ID names one finding along a chain of reviews, also where the finding of the highest number was fixed and a review added none; each is checked from the commit it was first reported at', async t => {
  const files = ['/src/a.ts', '/src/b.ts', '/src/c.ts'], text = Object.fromEntries(files.map(path => [path, lines(20)]));
  const script = {};
  const f = await context(t, { files, models: { reviewers: ['p/a', 'p/b'] }, sources: { ...text }, behave: reviewer((payload, pass) => (pass === 0 ? script.find(payload) : [])),
    check: checking(({ id }) => (script.fixed?.[id] ? { state: 'fixed', reason: `${id} is corrected.`, evidence: [script.fixed[id]] } : {})) });
  const push = (head, path, from, to) => { text[path] = text[path].replace(`${from}\n`, `${to}\n`); return f.azure.push({ head, sources: { [path]: text[path] } }); };
  const since = final => final.method.since, origins = final => Object.fromEntries(final.dispositions.filter(row => row.origin).map(row => [row.id, row.origin]));
  // What each session that checked findings was given: the commit it compared from, and the findings.
  const checksFrom = before => f.calls.slice(before).filter(call => ROLES[call.role].kind === 'fix-check').map(call => [call.payload.snapshot.base, call.payload.assignment.findingIds]);

  // A full review. Its third finding names the second one.
  script.find = () => [finding('F-1', '/src/a.ts:3', 'Defect one'), finding('F-2', '/src/a.ts:10', 'Defect two'), finding('F-3', '/src/b.ts:5', 'Defect three', { suggestion: 'Fix it together with F-2.' })];
  const first = await runReview(f.ctx, f.run, f.request);
  const H = f.azure.state.head;
  assert.deepEqual(rows(first), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']);
  assert.equal(first.dispositions[2].finding.suggestion, 'Fix it together with F-2.');

  // The line of the second finding changes and corrects it: it leaves the findings, and what this run reports there has a number of its own.
  push(NEXT, '/src/a.ts', 'line 10', 'line 10 changed');
  script.find = () => [finding('F-1', '/src/a.ts:10', 'New at ten')];
  script.fixed = { 'F-2': 'head:/src/a.ts:10' };
  let before = f.calls.length;
  const second = await sinceRun(f, savedAs(reloaded(first), { id: '1111abcd' }));
  const origin = (review, commit, location) => ({ review, commit, location });
  const gone = (id, review, summary, from) => ({ id, review, status: 'REPORTED', reason: 'fixed', severity: 'medium', location: '/src/a.ts:10', summary, origin: from, check: { reason: `${id} is corrected.`, evidence: ['head:/src/a.ts:10'] } });
  const gone2 = gone('F-2', '1111abcd', 'Defect two', origin('1111abcd', H, '/src/a.ts:10'));
  assert.deepEqual(rows(second), ['F-1:REPORTED', 'F-3:REPORTED', 'F-4:REPORTED']);
  assert.deepEqual(since(second), { review: '1111abcd', commit: H, iteration: 1, round: 2, files: { reviewed: 1, carried: 2 }, findings: became({ open: 2, fixed: 1, new: 1 }), check: { findings: 3, sessions: 1, failed: 0, undecided: 0 }, lastId: 4, retired: [gone2], models: ['p/a', 'p/b'], comments: [] });
  assert.deepEqual(checksFrom(before), [[H, ['F-1', 'F-2', 'F-3']]]);

  // The same line changes again: the finding of the chain's highest number is corrected, and this run reports none.
  push(LATER, '/src/a.ts', 'line 10 changed', 'line 10 changed again');
  script.find = () => [];
  script.fixed = { 'F-4': 'head:/src/a.ts:10' };
  before = f.calls.length;
  const third = await sinceRun(f, savedAs(reloaded(second), { id: '2222abcd' }));
  const gone4 = gone('F-4', '2222abcd', 'New at ten', origin('2222abcd', NEXT, '/src/a.ts:10'));
  assert.deepEqual(rows(third), ['F-1:REPORTED', 'F-3:REPORTED']);
  assert.ok(f.notices.includes(`Since review 2222abcd of ${NEXT.slice(0, 10)}: 1 file(s) are reviewed now and 2 are carried. 3 earlier finding(s) are checked in 2 session(s), to say which are fixed.`), f.notices.join('\n'));
  assert.ok(f.notices.includes('Earlier findings: 2 still there, 0 partly fixed, 0 cannot tell, 1 fixed.'), f.notices.join('\n'));
  assert.deepEqual(since(third), { review: '2222abcd', commit: NEXT, iteration: 2, round: 3, files: { reviewed: 1, carried: 2 }, findings: became({ open: 2, fixed: 1 }), check: { findings: 3, sessions: 2, failed: 0, undecided: 0 }, lastId: 4, retired: [gone2, gone4], models: ['p/a', 'p/b'], comments: [] });
  // The two older findings are compared from the first review's commit still, the newer one from the review that reported it.
  assert.deepEqual(checksFrom(before), [[H, ['F-1', 'F-3']], [NEXT, ['F-4']]]);
  assert.deepEqual(origins(third), { 'F-1': origin('1111abcd', H, '/src/a.ts:3'), 'F-3': origin('1111abcd', H, '/src/b.ts:5') });

  // Another file changes, and this run reports one finding: its number is the next after the highest the chain
  // has used, although no finding of the review it builds on has that number and that review added none.
  push(LAST, '/src/c.ts', 'line 7', 'line 7 changed');
  script.find = () => [finding('F-1', '/src/c.ts:7', 'New in c')];
  script.fixed = {};
  const fourth = await sinceRun(f, savedAs(reloaded(third), { id: '3333abcd' }));
  assert.deepEqual(rows(fourth), ['F-1:REPORTED', 'F-3:REPORTED', 'F-5:REPORTED']);
  // The notice counts what this run found fixed, not what the chain did.
  assert.ok(f.notices.includes('Earlier findings: 2 still there, 0 partly fixed, 0 cannot tell, 0 fixed.'), f.notices.join('\n'));
  assert.deepEqual(since(fourth), { review: '3333abcd', commit: LATER, iteration: 3, round: 4, files: { reviewed: 1, carried: 2 }, findings: became({ open: 2, new: 1 }), check: { findings: 2, sessions: 1, failed: 0, undecided: 0 }, lastId: 5, retired: [gone2, gone4], models: ['p/a', 'p/b'], comments: [] });
  assert.deepEqual(origins(fourth), origins(third));
  // The carried text still names the finding that was fixed two reviews earlier, and the record says what that was.
  const third3 = fourth.dispositions[1];
  assert.deepEqual([third3.id, third3.finding.suggestion, third3.carried], ['F-3', 'Fix it together with F-2.', { review: '3333abcd', commit: LATER }]);
  // Along the chain an ID names one finding: as a row, or as what left the findings.
  const named = new Map();
  for (const review of [first, second, third, fourth]) for (const [id, summary] of [...review.dispositions.map(row => [row.id, row.finding.summary]), ...(since(review)?.retired ?? []).map(row => [row.id, row.summary])]) {
    assert.equal(named.get(id) ?? summary, summary, `${id} names one finding`);
    named.set(id, summary);
  }
  assert.deepEqual([...named].sort(([a], [b]) => a.localeCompare(b)), [['F-1', 'Defect one'], ['F-2', 'Defect two'], ['F-3', 'Defect three'], ['F-4', 'New at ten'], ['F-5', 'New in c']]);

  // The highest number of the earlier review may belong to a row that is no finding of it: a record merged as an
  // exact duplicate, or one that needs information. The numbers go on after it all the same.
  for (const [extra, expected, retired] of [[[], ['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-3:REPORTED'], []],
    [[finding('F-2', 'somewhere in the service', 'No place')], ['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-4:REPORTED'], [{ id: 'F-3', review: '1234abcd', status: 'NEEDS_INFO', reason: 'needs-info' }]]]) {
    const other = {};
    const g = await context(t, { files, models: { reviewers: ['p/a', 'p/b'] }, sources: Object.fromEntries(files.map(path => [path, lines(20)])), behave: reviewer((payload, pass) => other.find(payload, pass)) });
    other.find = (_payload, pass) => [finding('F-1', '/src/a.ts:3', 'The same in both passes'), ...(pass === 1 ? extra : [])];
    const full = await runReview(g.ctx, g.run, g.request);
    assert.deepEqual(rows(full), ['F-1:REPORTED', 'F-2:MERGED>F-1', ...(extra.length ? ['F-3:NEEDS_INFO'] : [])]);
    g.azure.push({ head: NEXT, sources: { '/src/b.ts': lines(20).replace('line 15\n', 'line 15 changed\n') } });
    other.find = (_payload, pass) => (pass === 0 ? [finding('F-1', '/src/b.ts:15', 'New in b')] : []);
    const next = await sinceRun(g, savedAs(reloaded(full)));
    assert.deepEqual(rows(next), expected);
    assert.deepEqual([since(next).lastId, since(next).retired], [extra.length ? 4 : 3, retired]);
    // Only findings are checked and counted: not the record that stands for one, nor the one that needed information.
    assert.deepEqual([since(next).findings, since(next).check], [became({ open: 1, new: 1 }), { findings: 1, sessions: 1, failed: 0, undecided: 0 }]);
    assert.ok(g.notices.includes(`Since review 1234abcd of ${full.snapshot.head.slice(0, 10)}: 1 file(s) are reviewed now and 2 are carried. 1 earlier finding(s) are checked in 1 session(s), to say which are fixed.`), g.notices.join('\n'));
  }
});

test('--since: a finding that was fixed and is broken again comes back under a new ID, also where it is reported in the same words at the same place', async t => {
  const file = lines(20), broken = finding('F-1', '/src/a.ts:3', 'The guard is dropped'), script = { find: () => [broken] };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a'] }, sources: { '/src/a.ts': file }, behave: reviewer(() => script.find()),
    check: checking(() => ({ state: 'fixed', reason: 'It is corrected.', evidence: ['head:/src/a.ts:3'] })) });
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(first), ['F-1:REPORTED']);
  // The guard comes back: the finding is fixed.
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': file.replace('line 3\n', 'line 3 guarded\n') } });
  script.find = () => [];
  const second = await sinceRun(f, savedAs(reloaded(first), { id: '1111abcd', models: ['p/a'] }));
  assert.deepEqual([rows(second), second.method.since.retired.map(row => [row.id, row.reason])], [[], [['F-1', 'fixed']]]);
  // The file is as it was at first, and the reviewer files the record it filed then.
  f.azure.push({ head: LATER, sources: { '/src/a.ts': file } });
  script.find = () => [broken];
  const third = await sinceRun(f, savedAs(reloaded(second), { id: '2222abcd', models: ['p/a'] }));
  assert.deepEqual(rows(third), ['F-2:REPORTED'], 'A finding that is broken again must take the next number of the chain, not the ID of the fixed one.');
  assert.deepEqual([third.dispositions[0].finding.summary, third.dispositions[0].carried, third.dispositions[0].origin], [broken.summary, undefined, undefined], 'It is a finding of this review.');
  assert.deepEqual([third.method.since.retired, third.method.since.lastId, third.method.since.findings], [second.method.since.retired, 2, became({ new: 1 })], 'The fixed one must stay on record as it was.');
});

test('--since: a carried finding stands for the session whose record repeats it; a record that needs information is no report, and two carried findings alike as written match no record', async t => {
  const script = { behave: reviewer((_payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:3', 'The guard is dropped')] : [])), dedupe: noDuplicates };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, sources: { '/src/a.ts': lines(20) }, behave: input => script.behave(input), dedupe: input => script.dedupe(input) });
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(first), ['F-1:REPORTED']);
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': lines(20).replace('line 15\n', 'line 15 changed\n') } });
  const result = async earlier => {
    const seen = [], from = f.calls.length;
    const dedupe = script.dedupe;
    script.dedupe = async input => { seen.push({ findings: input.payload.assignment.findings.map(x => [x.id, x.session]), repair: input.repair }); return dedupe(input); };
    const final = await sinceRun(f, earlier);
    script.dedupe = dedupe;
    return { final, seen, byId: Object.fromEntries(final.dispositions.map(row => [row.id, row])), calls: f.calls.slice(from) };
  };

  // The first pass's session files the carried finding once more, letter for letter, and another finding; the
  // second pass's session files a third. The carried finding stands for the first session from then on: a merge
  // of that session's other finding into it would put two findings of one session into one, and is refused.
  script.behave = reviewer((_payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:3', 'The guard is dropped'), finding('F-2', '/src/a.ts:15', 'Another defect')] : [finding('F-1', '/src/a.ts:9', 'A third defect')]));
  script.dedupe = async () => JSON.stringify({ status: 'COMPLETE', merged: [{ id: 'F-4', mergedInto: 'F-1', reason: 'Alike.' }], report: '' });
  let { final, seen, byId } = await result(savedAs(reloaded(first)));
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-3:REPORTED', 'F-4:REPORTED']);
  assert.deepEqual(seen[0].findings, [['F-1', '1/1 pass 3 + 1/1 pass 1'], ['F-3', '1/1 pass 2'], ['F-4', '1/1 pass 1']]);
  assert.ok(seen.some(turn => turn.repair?.includes('F-4 into F-1') && turn.repair.includes('"1/1 pass 1"')), JSON.stringify(seen.map(turn => turn.repair)));
  assert.equal(final.method.duplicateCheck.refused, 1);
  assert.deepEqual(byId['F-1'].alsoReported, [{ id: 'F-2', sessions: ['1/1 pass 1'], severity: 'medium' }]);
  assert.deepEqual(byId['F-1'].sessions, first.dispositions[0].sessions);

  // The same record from a session that did not read the file needs information: it is the carried finding once
  // more all the same, but no report of it. The carried finding lists nothing and stands for no session of this run.
  script.behave = async ({ payload, pass, read }) => {
    if (pass === 1) read('/src/a.ts');
    return answer(payload, pass === 0 ? [finding('F-1', '/src/a.ts:3', 'The guard is dropped')] : [finding('F-1', '/src/a.ts:9', 'A third defect')]);
  };
  script.dedupe = noDuplicates;
  ({ final, seen, byId } = await result(savedAs(reloaded(first))));
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-3:REPORTED']);
  assert.equal(byId['F-2'].mergedFinding.summary, 'The guard is dropped');
  assert.equal(byId['F-1'].alsoReported, undefined);
  assert.deepEqual(seen[0].findings, [['F-1', '1/1 pass 3'], ['F-3', '1/1 pass 2']]);

  // A record that holds two findings alike as written (a repeat that neither the runtime nor the duplicate check
  // merged): a new record equal to both is neither of them by the runtime's word. All three are the duplicate check's.
  const twins = reloaded(first);
  twins.dispositions.push({ ...twins.dispositions[0], id: 'F-2' });
  script.behave = reviewer((_payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:3', 'The guard is dropped')] : []));
  ({ final, seen } = await result(savedAs(twins)));
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']);
  assert.deepEqual(seen[0].findings, [['F-1', '1/1 pass 3'], ['F-2', '1/1 pass 3'], ['F-3', '1/1 pass 1']]);
});

test('--since: a finding called fixed leaves the findings only where the comparison settled that no reviewer reported it again; one that was is still there, in the new words', async t => {
  const names = ['one', 'two', 'three', 'four'], place = index => `/src/a.ts:${3 * index + 3}`, file = lines(20);
  const script = { find: (_payload, pass) => (pass === 0 ? names.map((name, index) => finding(`F-${index + 1}`, place(index), `Defect ${name}`)) : []), dedupe: noDuplicates, say: () => ({}) };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, sources: { '/src/a.ts': file }, behave: input => reviewer((payload, pass) => script.find(payload, pass))({ ...input, ...(script.blind ? { read: () => {} } : {}) }),
    dedupe: input => script.dedupe(input), rate: async ({ payload }) => ratings(payload, 'high'), check: checking(item => script.say(item)) });
  const first = await runReview(f.ctx, f.run, f.request), X = f.azure.state.head, earlier = savedAs(first, { adjustments: { excluded: ['F-3', 'F-4'], severity: { 'F-1': 'low', 'F-4': 'low' } } });
  assert.deepEqual(rows(first), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED', 'F-4:REPORTED']);
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': file.replace('line 15\n', 'line 15 changed\n') } });
  const fixed = { state: 'fixed', reason: 'It is corrected.', evidence: ['head:/src/a.ts:15'] };
  script.say = () => fixed;
  // This run's reviewers report the first and the third defect in other words, the second as it was written, and a new one.
  script.find = (_payload, pass) => (pass === 0 ? [finding('F-1', place(0), 'One in other words'), finding('F-2', place(1), 'Defect two')] : [finding('F-1', place(2), 'Three in other words'), finding('F-2', '/src/a.ts:15', 'Something new')]);
  const run = async (merged, { insisting = false, failing = false } = {}) => {
    script.dedupe = async ({ repair }) => {
      if (failing) throw new Error('The duplicate check failed.');
      return JSON.stringify({ status: 'COMPLETE', merged: repair && !insisting ? [] : merged, report: '' });
    };
    const final = await sinceRun(f, earlier), byId = Object.fromEntries(final.dispositions.map(row => [row.id, row]));
    // Every finding of the earlier review is still a finding or on record as fixed, in every one of these runs.
    const left = final.method.since.retired.map(row => row.id);
    for (const id of ['F-1', 'F-2', 'F-3', 'F-4']) assert.equal((byId[id]?.status === 'REPORTED') !== left.includes(id), true, id);
    const states = Object.fromEntries(['F-1', 'F-2', 'F-3', 'F-4'].map(id => { const { state, code, said, again } = byId[id]?.check ?? { state: 'gone' }; return [id, [state, code ?? said, again].filter(Boolean).join(' ')]; }));
    return { final, byId, states, counts: final.method.since.findings };
  };

  // Merged as it should be, and the other way round: the finding is still there either way. The fourth is fixed.
  let { final, byId, states, counts } = await run([{ id: 'F-5', mergedInto: 'F-1', reason: 'The same.' }, { id: 'F-3', mergedInto: 'F-7', reason: 'The same.' }]);
  assert.deepEqual(states, { 'F-1': 'open fixed F-5', 'F-2': 'open fixed F-6', 'F-3': 'open fixed F-7', 'F-4': 'gone' });
  assert.deepEqual([rows(final), counts], [['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED', 'F-5:MERGED>F-1', 'F-6:MERGED>F-2', 'F-7:MERGED>F-3', 'F-8:REPORTED'], became({ open: 3, fixed: 1, new: 1 })]);
  assert.deepEqual(final.method.since.retired.map(row => [row.id, row.reason, row.location, row.check.evidence]), [['F-4', 'fixed', '/src/a.ts:12', ['head:/src/a.ts:15']]]);
  // It is the earlier finding with its ID and level, in the words of the new report and from this commit on.
  assert.deepEqual([byId['F-1'].finding, byId['F-1'].reviewerSeverity], [{ ...byId['F-5'].mergedFinding, severity: 'high' }, 'medium']);
  // The reason for that level was given for the words that are gone, and goes with them; the new finding has its own.
  assert.deepEqual([reasons(first), reasons(final)], [['F-1', 'F-2', 'F-3', 'F-4'].map(id => `${id}: Fixture rating.`), ['F-8: Fixture rating.']]);
  assert.equal(byId['F-1'].finding.summary, 'One in other words');
  assert.deepEqual([byId['F-1'].origin, byId['F-1'].carried], [{ review: 'run67890', commit: NEXT, location: place(0) }, { review: '1234abcd', commit: X }]);
  assert.deepEqual(f.of('rating').at(-1).payload.assignment.findingIds, ['F-8'], 'It is not rated again.');
  // A person's word stays with the findings that are still there, and goes with the one that is fixed.
  assert.deepEqual(final.carriedAdjustments, { excluded: ['F-3'], severity: { 'F-1': 'low' }, carried: '1234abcd' });

  // Two reports of one finding, whichever the check names first: the first in the review's order speaks.
  for (const merged of [['F-5', 'F-8'], ['F-8', 'F-5']]) {
    ({ byId, states } = await run(merged.map(id => ({ id, mergedInto: 'F-1', reason: 'The same.' }))));
    assert.deepEqual([states['F-1'], byId['F-1'].finding.summary, byId['F-1'].alsoReported.map(also => also.id).sort()], ['open fixed F-5', 'One in other words', ['F-5', 'F-8']]);
  }
  // Nothing is merged: the comparison is settled, and what the runtime itself knows to be a repeat is one.
  ({ states, counts } = await run([]));
  assert.deepEqual([states, counts], [{ 'F-1': 'gone', 'F-2': 'open fixed F-6', 'F-3': 'gone', 'F-4': 'gone' }, became({ open: 1, fixed: 3, new: 3 })]);
  // A merge that is not applied leaves open whether the findings it names were reported again, and says so of no other.
  ({ states, counts } = await run([{ id: 'F-4', mergedInto: 'F-1', reason: 'Alike.' }], { insisting: true }));
  assert.deepEqual([states, counts], [{ 'F-1': 'unclear compare', 'F-2': 'open fixed F-6', 'F-3': 'gone', 'F-4': 'unclear compare' }, became({ open: 1, unclear: 2, fixed: 1, new: 3 })]);
  // One that does not name two findings of the check leaves them all open: which it meant is not known.
  ({ states } = await run([{ id: 'F-5', mergedInto: ['F-1'], reason: 'The same.' }], { insisting: true }));
  assert.deepEqual(states, { 'F-1': 'unclear compare', 'F-2': 'open fixed F-6', 'F-3': 'unclear compare', 'F-4': 'unclear compare' });
  // A comparison that fails settles nothing: no finding it was about is called fixed.
  ({ states, counts, final } = await run([], { failing: true }));
  assert.deepEqual([states, counts, final.status], [{ 'F-1': 'unclear compare', 'F-2': 'open fixed F-6', 'F-3': 'unclear compare', 'F-4': 'unclear compare' }, became({ open: 1, unclear: 3, new: 3 }), 'COMPLETE']);
  // Nor does an answer without a list of merges.
  ({ states } = await run({}, { insisting: true }));
  assert.deepEqual(states, { 'F-1': 'unclear compare', 'F-2': 'open fixed F-6', 'F-3': 'unclear compare', 'F-4': 'unclear compare' });
  // A record this run could not use (its session never read the file) reports nothing again, though it repeats a fixed finding in every field: it stands for itself.
  const { find } = script;
  Object.assign(script, { blind: true, find: (_payload, pass) => (pass === 0 ? [finding('F-1', place(1), 'Defect two')] : []) });
  ({ final, states } = await run([]));
  assert.deepEqual([states, rows(final), final.method.since.retired.map(row => row.id)], [{ 'F-1': 'gone', 'F-2': 'gone', 'F-3': 'gone', 'F-4': 'gone' }, ['F-5:NEEDS_INFO'], ['F-1', 'F-2', 'F-3', 'F-4']]);
  Object.assign(script, { blind: false, find });

  // Partly fixed: a new report of it is about what is left. Its own text stands, and it is compared from where it was before.
  script.say = ({ id }) => (id === 'F-1' ? { ...fixed, state: 'partly', remains: 'One case is left.' } : fixed);
  ({ byId, states } = await run([{ id: 'F-5', mergedInto: 'F-1', reason: 'The same.' }]));
  assert.deepEqual([states['F-1'], byId['F-1'].check.remains, byId['F-1'].finding.summary, byId['F-1'].origin], ['partly F-5', 'One case is left.', 'Defect one', { review: '1234abcd', commit: X, location: place(0) }]);
});

test('--since: the check runs in the review\'s one pool, before the reviewers; what it costs or loses is no part of the coverage, and a review without a usable answer takes nothing of it', async t => {
  const file = lines(20), script = { behave: reviewer((_payload, pass) => (pass === 0 ? [3, 6, 9].map((line, index) => finding(`F-${index + 1}`, `/src/a.ts:${line}`)) : [])), check: checking() };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, workflow: { parallelSessions: 1 }, sources: { '/src/a.ts': file }, behave: input => script.behave(input), check: input => script.check(input) });
  const first = await runReview(f.ctx, f.run, f.request), earlier = savedAs(first);
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': file.replace('line 15\n', 'line 15 changed\n') } });
  script.behave = reviewer(() => []);
  const order = [];
  const run = async () => { const before = f.calls.length; order.length = 0; const final = await sinceRun(f, earlier); order.push(...f.calls.slice(before).map(call => `${ROLES[call.role].kind}${call.label ? ` ${call.label}` : ''}`)); return final; };
  const plain = await run();
  assert.deepEqual(order, ['fix-check', 'review reviewer 1 of 2', 'review reviewer 2 of 2']);

  // Its first session overflows: its findings are checked in two halves, behind the reviewers that wait.
  const overflow = () => Object.assign(new Error('The context is full.'), { failureClass: 'overflow' });
  script.check = async input => { if (input.payload.assignment.findingIds.length === 3) throw overflow(); return checking()(input); };
  const split = await run();
  assert.deepEqual(order, ['fix-check', 'review reviewer 1 of 2', 'review reviewer 2 of 2', 'fix-check batch 1a of 1', 'fix-check batch 1b of 1']);
  assert.ok(f.notices.includes('Fix check reached its context limit on 3 findings; splitting them in two.'), f.notices.join('\n'));
  assert.deepEqual(split.method.since.check, { findings: 3, sessions: 2, failed: 0, undecided: 0 });
  assert.deepEqual(split.dispositions, plain.dispositions);
  // One half fails: its findings alone are "cannot tell", and the passes' record and the coverage are what they were.
  script.check = async input => { if (input.payload.assignment.findingIds.length !== 1) throw overflow(); return checking()(input); };
  const half = await run();
  assert.deepEqual(half.dispositions.map(row => row.check.state), ['open', 'open', 'open']);
  script.check = async input => { if (input.payload.assignment.findingIds.includes('F-3')) throw overflow(); return checking()(input); };
  const lost = await run();
  assert.deepEqual([lost.dispositions.map(row => [row.id, row.check.state, row.check.code]), lost.method.since.check], [[['F-1', 'open', undefined], ['F-2', 'open', undefined], ['F-3', 'unclear', 'failed']], { findings: 3, sessions: 2, failed: 1, undecided: 1 }]);
  for (const final of [split, half, lost]) assert.deepEqual([final.status, final.coverageSummary, final.fileCoverage, final.method.passes, final.reviewWarnings], [plain.status, plain.coverageSummary, plain.fileCoverage, plain.method.passes, plain.reviewWarnings]);

  // Everything is called fixed, and no reviewer gives a usable review: nothing of the earlier review is taken, and
  // nothing is called fixed.
  script.check = checking(() => ({ state: 'fixed', evidence: ['head:/src/a.ts:15'] }));
  script.behave = async () => JSON.stringify({ status: 'COMPLETE', coverage: { files: [], gaps: [] }, additionalFiles: [], findings: [], report: 'Nothing checked.' });
  const none = await run();
  assert.deepEqual([none.status, none.method.version, none.method.since, rows(none)], ['PARTIAL', 1, undefined, []]);
  assert.ok(!f.notices.at(-1).includes('earlier review') && !JSON.stringify(none).includes('As it was.'));
  // Every reviewer session fails: so does the review, whatever the check answered.
  script.behave = async () => { throw new Error('The reviewer failed.'); };
  await assert.rejects(run(), /^Error: Every review session failed: The reviewer failed\.$/);
});

// ------------------------------------------------------------------ what a person can deal with (wrap-up.mjs reads it)

/** The marked findings of a review, by ID, with the commit their code was shown to be unchanged for. */
const marksIn = final => Object.fromEntries(final.dispositions.filter(row => Object.hasOwn(row, 'unchangedCode')).map(row => [row.id, row.unchangedCode]));

test('--since: a new finding on code that the push left as it was is marked, with every report merged into it; the mark goes on with the finding for as long as that code stays, and never comes back', async t => {
  const text = { '/src/a.ts': lines(40), '/src/b.ts': lines(40) }, script = { find: () => [] };
  const f = await context(t, { files: Object.keys(text), models: { reviewers: ['p/a', 'p/b'] }, sources: { ...text }, behave: reviewer((payload, pass) => script.find(payload, pass)), dedupe: input => (script.dedupe ?? noDuplicates)(input), check: input => (script.check ?? checking())(input) });
  const push = (head, path, from, to) => { text[path] = text[path].replace(`${from}\n`, `${to}\n`); return f.azure.push({ head, sources: { [path]: text[path] } }); };
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual([first.listWhole, first.openComments], [true, undefined]);

  // Line 5 of a.ts changes. The first pass reports there, on two places that stayed, and on one near the end; the
  // second one beside the change and near the end as well.
  push(NEXT, '/src/a.ts', 'line 5', 'line 5 changed');
  script.find = (payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:5', 'On the change'), finding('F-2', '/src/a.ts:20-21', 'There before'), finding('F-3', '/src/a.ts:30', 'Seen from two places'), finding('F-4', '/src/a.ts:36', 'Near the end')]
    : [finding('F-1', '/src/a.ts:8', 'Beside the change'), finding('F-2', '/src/a.ts:37', 'Near the end too')]);
  // F-2 (line 8) and F-4 (line 30) are one finding, and so are F-5 (line 36) and F-6 (line 37).
  script.dedupe = async () => JSON.stringify({ status: 'COMPLETE', report: '', merged: [{ id: 'F-2', mergedInto: 'F-4', reason: 'One cause.' }, { id: 'F-6', mergedInto: 'F-5', reason: 'One cause.' }] });
  const second = await sinceRun(f, savedAs(reloaded(first), { id: '1111abcd' }));
  assert.deepEqual(second.dispositions.map(row => [row.id, row.status, (row.finding ?? row.mergedFinding).location]), [['F-1', 'REPORTED', '/src/a.ts:5'], ['F-2', 'MERGED', '/src/a.ts:8'], ['F-3', 'REPORTED', '/src/a.ts:20-21'], ['F-4', 'REPORTED', '/src/a.ts:30'], ['F-5', 'REPORTED', '/src/a.ts:36'], ['F-6', 'MERGED', '/src/a.ts:37']]);
  // F-1 stands on the change. F-4 stands on code that stayed, but one of its reports is within three lines of the change.
  assert.deepEqual(marksIn(second), { 'F-3': NEXT, 'F-5': NEXT });

  // The other file changes: nothing is reported in it, and both marks go on, for the commit that is reviewed now.
  script.find = () => []; script.dedupe = undefined;
  push(LATER, '/src/b.ts', 'line 9', 'line 9 changed');
  const third = await sinceRun(f, savedAs(reloaded(second), { id: '2222abcd' }));
  assert.deepEqual([marksIn(third), third.method.since.round], [{ 'F-3': LATER, 'F-5': LATER }, 3]);
  // Line 20 changes, on which F-3 stands: its mark is gone, F-5 keeps its own.
  push(LAST, '/src/a.ts', 'line 20', 'line 20 changed');
  const fourth = await sinceRun(f, savedAs(reloaded(third), { id: '3333abcd' }));
  assert.deepEqual([marksIn(fourth), fourth.method.since.round], [{ 'F-5': LAST }, 4]);
  // The line is as it was once more, and F-5 is reported again beside a line that this push changed: the mark of F-3
  // does not come back, and F-5 loses its own.
  text['/src/a.ts'] = text['/src/a.ts'].replace('line 20 changed\n', 'line 20\n').replace('line 33\n', 'line 33 changed\n');
  f.azure.push({ head: '8'.repeat(40), sources: { '/src/a.ts': text['/src/a.ts'] } });
  script.find = (payload, pass) => (pass === 0 ? [finding('F-1', '/src/a.ts:35', 'Near the end, seen again')] : []);
  script.dedupe = async ({ payload }) => JSON.stringify({ status: 'COMPLETE', report: '', merged: [{ id: payload.assignment.findings.at(-1).id, mergedInto: 'F-5', reason: 'One cause.' }] });
  const fifth = await sinceRun(f, savedAs(reloaded(fourth), { id: '4444abcd' }));
  assert.equal(fifth.dispositions.find(row => row.id === 'F-5').status, 'REPORTED');
  assert.deepEqual([marksIn(fifth), rows(fifth).filter(row => row.includes('MERGED'))], [{}, ['F-2:MERGED>F-4', 'F-6:MERGED>F-5', 'F-7:MERGED>F-5']]);

  // Without a push the marks of a review stay with it, and what is reported then has none (a pass left a file out).
  const partial = reloaded(third);
  partial.fileCoverage.passes[1].files = ['/src/a.ts'];
  f.azure.state.head = LATER; f.azure.state.iteration = 3; f.azure.state.sources['/src/a.ts'] = lines(40).replace('line 5\n', 'line 5 changed\n');
  script.find = (payload, pass) => (pass === 0 ? [finding('F-1', '/src/b.ts:25', 'In the file that was left out')] : []);
  script.dedupe = undefined;
  const again = await sinceRun(f, savedAs(partial, { id: '5555abcd' }));
  assert.deepEqual([again.snapshot.head, again.method.since.round, again.method.since.files, marksIn(again)], [LATER, 3, { reviewed: 1, carried: 1 }, { 'F-3': LATER, 'F-5': LATER }]);
  assert.ok(again.dispositions.some(row => row.status === 'REPORTED' && row.finding.location === '/src/b.ts:25'));

  // The push changes the lines of a marked finding, and its check says that it is still there, on lines that nobody
  // changed: the finding goes to those lines, and its mark, which was for the ones that are gone, does not.
  f.azure.state.iteration = 4; f.azure.state.head = LAST; f.azure.state.sources['/src/a.ts'] = lines(40).replace('line 5\n', 'line 5 changed\n').replace('line 20\nline 21\n', 'other text\nmore of it\n');
  script.find = () => []; script.check = checking(({ id }) => (id === 'F-3' ? { state: 'open', reason: 'It moved.', location: 'head:/src/a.ts:12' } : {}));
  const moved = await sinceRun(f, savedAs(reloaded(third), { id: '7777abcd' })), at = id => moved.dispositions.find(row => row.id === id);
  assert.deepEqual([at('F-3').finding.location, at('F-3').check.state, at('F-5').finding.location, marksIn(moved)], ['head:/src/a.ts:12', 'open', '/src/a.ts:36', { 'F-5': LAST }]);
  script.check = undefined;

  // What AZPR 0.8.0 makes of such a chain: it copies the marks with the rows and names no round. The next review of this
  // version takes none of them over, and says that it is the third round or a later one.
  const old = reloaded(third);
  delete old.method.since.round;
  delete old.listWhole;
  f.azure.state.iteration = 4; f.azure.state.head = LAST; f.azure.state.sources['/src/a.ts'] = lines(40).replace('line 5\n', 'line 5 changed\n').replace('line 20\n', 'line 20 changed\n');
  script.find = () => [];
  const after = await sinceRun(f, savedAs(old, { id: '6666abcd' }));
  assert.deepEqual([marksIn(after), after.method.since.round, after.method.since.roundAtLeast, after.dispositions.length], [{}, 3, true, 6]);
});

test('--since: comments on the PR whose every finding is fixed and that are still open are on record by thread and by the file it stands on; the threads are read once and only for these, and failing to read them changes nothing else', async t => {
  const marker = sign => `<!-- azpr-comment:${sign.repeat(32)} -->`, script = { find: () => [finding('F-1', '/src/a.ts:3', 'Defect one'), finding('F-2', '/src/a.ts:10', 'Defect two'), finding('F-3', '/src/a.ts:17', 'Defect three')] };
  const f = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': lines(20) }, behave: reviewer((payload, pass) => script.find(payload, pass)),
    check: checking(({ id }) => (script.fixed?.[id] ? { state: 'fixed', reason: `${id} is corrected.`, evidence: [script.fixed[id]] } : {})) });
  const first = await runReview(f.ctx, f.run, f.request);
  // On the PR: a comment for each of two findings, one for two of them together, and a person's question.
  const thread = (id, sign, more = {}) => ({ id, status: 'active', isDeleted: false, threadContext: { filePath: '/src/a.ts' }, comments: [{ id: 1, parentCommentId: 0, content: sign ? `A comment. ${marker(sign)}` : 'A question.' }], ...more });
  f.azure.state.threads = [thread(11, 'a'), thread(12, 'b'), thread(13, 'c'), thread(14)];
  const comments = [{ marker: marker('a'), thread: 11, findings: ['F-1'] }, { marker: marker('b'), thread: 12, findings: ['F-2'] }, { marker: marker('c'), thread: 13, findings: ['F-1', 'F-3'] }];
  const reads = () => f.azure.callsTo('threads').length;

  // Nothing is fixed yet: no thread is read.
  script.find = () => [];
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': lines(20).replace('line 3\n', 'line 3 corrected\n') } });
  let before = reads();
  const none = await sinceRun(f, savedAs(reloaded(first), { id: '1111abcd', comments }));
  assert.deepEqual([none.openComments, reads() - before], [undefined, 0]);
  // F-1 is fixed: its own comment can be closed, the one that names F-3 as well can not.
  script.fixed = { 'F-1': 'head:/src/a.ts:3' };
  before = reads();
  const second = await sinceRun(f, savedAs(reloaded(first), { id: '1111abcd', comments }));
  assert.deepEqual([second.openComments, reads() - before], [{ threads: [{ thread: 11, findings: ['F-1'], path: '/src/a.ts' }] }, 1]);
  assert.deepEqual(second.method.since.retired.map(row => [row.id, row.reason]), [['F-1', 'fixed']]);

  // F-3 is fixed in the next round: what an earlier round found fixed counts, so the comment for both is listed too,
  // while a person has closed the first one meanwhile.
  f.azure.push({ head: LATER, sources: { '/src/a.ts': lines(20).replace('line 3\n', 'line 3 corrected\n').replace('line 17\n', 'line 17 corrected\n') } });
  script.fixed = { 'F-3': 'head:/src/a.ts:17' };
  f.azure.state.threads[0].status = 'closed';
  const next = () => sinceRun(f, savedAs(reloaded(second), { id: '2222abcd', comments }));
  assert.deepEqual((await next()).openComments, { threads: [{ thread: 13, findings: ['F-1', 'F-3'], path: '/src/a.ts' }] });
  // A thread that was deleted, one whose opening comment was, and one that holds another comment are not named.
  for (const change of [{ isDeleted: true }, { comments: [{ id: 1, isDeleted: true }, { id: 2, parentCommentId: 1, content: `> ${marker('c')}` }] }, { comments: [{ id: 1, content: marker('d') }] }]) {
    f.azure.state.threads[2] = thread(13, 'c', change);
    assert.equal((await next()).openComments, undefined, JSON.stringify(change));
  }

  // The threads cannot be read: that is on record, and the review is what it is otherwise.
  f.azure.state.threads[2] = thread(13, 'c');
  const whole = await next();
  f.azure.state.fail.threads = () => azureError(403, 'AccessDenied', 'No access to the threads.');
  const { openComments, ...unread } = await next(), { openComments: listed, ...rest } = whole;
  assert.deepEqual([Object.keys(openComments), typeof openComments.error, listed], [['error'], 'string', { threads: [{ thread: 13, findings: ['F-1', 'F-3'], path: '/src/a.ts' }] }]);
  // The checks are asked at another moment; everything else is the same.
  assert.deepEqual({ ...unread, freshness: null }, { ...rest, freshness: null });
  // Where the run was stopped, the read that fails ends it.
  const stopped = { id: 'run67890', profile: 'review', active: true, controller: new AbortController(), stages: [] };
  f.azure.state.fail.threads = () => { stopped.active = false; return azureError(403, 'AccessDenied', 'No access to the threads.'); };
  await assert.rejects(runReview({ ...f.ctx, earlier: () => savedAs(reloaded(second), { id: '2222abcd', comments }) }, stopped, { ...f.request, since: true }));
});

test('--since: a comment that can be closed on a file that is not among the PR\'s files any more, or that the PR deletes, is on record with the second it was posted in', async t => {
  const marker = sign => `<!-- azpr-comment:${sign.repeat(32)} -->`, files = ['/src/a.ts', '/src/b.ts', '/src/c.ts'];
  const f = await context(t, { files, sources: Object.fromEntries(files.map(path => [path, lines(20)])), behave: reviewer(payload => (f.later ? [] : payload.assignment.files.map((path, index) => finding(`F-${index + 1}`, `${path}:3`, `Defect in ${path}`)))),
    check: checking(() => ({ state: 'fixed', reason: 'It is gone.', evidence: ['head:/src/a.ts:3'] })) });
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(first), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED']);
  const thread = (id, sign, path, second) => ({ id, status: 'active', isDeleted: false, threadContext: { filePath: path }, comments: [{ id: 1, parentCommentId: 0, content: `A comment. ${marker(sign)}`, publishedDate: `2026-12-26T04:19:${second}.700Z` }] });
  f.azure.state.threads = [thread(11, 'a', '/src/a.ts', '01'), thread(12, 'b', '/src/b.ts', '02'), thread(13, 'c', '/src/c.ts', '03')];
  const comments = ['a', 'b', 'c'].map((sign, index) => ({ marker: marker(sign), thread: 11 + index, findings: [`F-${index + 1}`] })), second = value => Date.UTC(2026, 11, 26, 4, 19, value) / 1000;
  // The next push takes the change of b.ts back and deletes c.ts: the Files tab has a.ts alone with lines of the new side.
  f.later = true;
  f.azure.push({ head: NEXT, files: ['/src/a.ts', '/src/c.ts'], changes: { '/src/c.ts': { changeType: 'delete' } }, sources: { '/src/a.ts': lines(20).replace('line 3\n', 'line 3 corrected\n') } });
  const round = () => sinceRun(f, savedAs(reloaded(first), { id: '1111abcd', comments })), open = async () => (await round()).openComments;
  const apart = { threads: [{ thread: 11, findings: ['F-1'], path: '/src/a.ts' }, { thread: 12, findings: ['F-2'], posted: second(2) }, { thread: 13, findings: ['F-3'], posted: second(3) }] };
  const next = await round();
  assert.deepEqual(next.openComments, apart);
  // Posted in one second, neither is told from the other by it.
  f.azure.state.threads[2] = thread(13, 'c', '/src/c.ts', '02');
  assert.deepEqual(await open(), { threads: [{ thread: 11, findings: ['F-1'], path: '/src/a.ts' }, { thread: 12, findings: ['F-2'] }, { thread: 13, findings: ['F-3'] }] });
  // A push that leaves every file as it was: a.ts is carried, not reviewed, and is still the PR's, so its comment is reached at the file.
  f.azure.state.threads[2] = thread(13, 'c', '/src/c.ts', '03');
  f.azure.push({ head: LATER });
  const carried = await sinceRun(f, savedAs(reloaded(next), { id: '2222abcd', comments }));
  assert.deepEqual([carried.method.since.files, carried.openComments], [{ reviewed: 0, carried: 2 }, apart]);
});

test('every review records whether the list of the changed files is shown to be whole, and no model is told', async t => {
  const f = await context(t, { files: ['/src/a.ts', '/src/b.ts'], behave: reviewer(() => []) });
  const whole = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual([whole.listWhole, whole.coverageSummary.filesComplete], [true, true]);
  // The one page Azure DevOps answers names a further page that cannot be asked for: the list is what it always was.
  f.azure.state.fail.changes = () => ({ status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...AZURE_HEADERS }, body: JSON.stringify({ nextSkip: 'later', nextTop: 2000,
    changeEntries: ['/src/a.ts', '/src/b.ts'].map((path, index) => ({ changeTrackingId: index + 1, item: { path, objectId: String(index + 1).repeat(40), originalObjectId: String(index + 3).repeat(40) }, changeType: 'edit' })) }) });
  const before = f.calls.length, broken = await runReview(f.ctx, { ...f.run, stages: [] }, f.request);
  assert.deepEqual([broken.listWhole, broken.coverageSummary, broken.snapshot], [false, whole.coverageSummary, whole.snapshot]);
  assert.deepEqual(f.calls.slice(before).map(call => call.payload), f.calls.slice(0, before).map(call => call.payload));
});


test('every field of a finding that holds prose names the review\'s IDs, its counterevidence and suggestion too', async t => {
  const fields = ['summary', 'evidence', 'counterevidence', 'suggestion'];
  const f = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [
    finding('F-1001', 'head:/src/a.ts:1', 'Leads to F-1002', { evidence: 'As F-1002 shows.', counterevidence: 'F-1002 does not rule it out.', suggestion: 'Correct F-1002 first.' }), finding('F-1002', 'head:/src/a.ts:2')]) });
  const final = await runReview(f.ctx, f.run, f.request), renamed = ['Leads to F-2', 'As F-2 shows.', 'F-2 does not rule it out.', 'Correct F-2 first.'];
  assert.deepEqual(fields.map(field => final.dispositions[0].finding[field]), renamed);
  assert.deepEqual(fields.map(field => f.of('rating')[0].payload.assignment.findings[0][field]), renamed, 'What the rating is given.');
});

test('an ID that an answer did not give stays as it wrote it, also where another session\'s finding has it', async t => {
  const f = await context(t, { files: ['/src/a.ts', '/src/b.ts'], workflow: { shardFiles: 1 }, behave: async ({ payload, read }) => {
    const { files, firstFindingId } = payload.assignment;
    read(files[0]);
    return firstFindingId === 'F-1001'
      ? answer(payload, [finding('F-1001', 'head:/src/a.ts:1', 'Unlike F-2001')], { report: 'F-1001 is not F-2001.', status: 'PARTIAL', coverage: { files, gaps: ['F-2001 was not looked at.'] } })
      : answer(payload, [finding('F-2001', 'head:/src/b.ts:1', 'Filed as F-2001')], { report: 'F-2001 stands alone.' });
  } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(final.dispositions.map(d => [d.id, d.localId, d.finding.summary]), [['F-1', 'F-1001', 'Unlike F-2001'], ['F-2', 'F-2001', 'Filed as F-2']]);
  assert.match(final.report, /### Part 1 of 2\n\nF-1 is not F-2001\.\n\n### Part 2 of 2\n\nF-2 stands alone\./);
  assert.deepEqual(final.fileCoverage.gaps.map(entry => entry.gaps), [['F-2001 was not looked at.']]);
});

test('notes and gaps that name a finding merged into another name the finding that stays, whichever merge it was', async t => {
  const byCheck = async () => JSON.stringify({ status: 'COMPLETE', report: '', merged: [{ id: 'F-2', mergedInto: 'F-1', reason: 'Same root cause and correction.' }] });
  for (const [name, text, dedupe] of [['an exact copy', 'The guard is dropped', noDuplicates], ['the duplicate check', 'The same guard is missing', byCheck]]) {
    const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, dedupe, behave: async ({ payload, pass, read }) => {
      read('/src/a.ts');
      return pass === 0 ? answer(payload, [finding('F-1001', 'head:/src/a.ts:1', 'The guard is dropped')])
        : answer(payload, [finding('F-1001', 'head:/src/a.ts:1', text)], { report: 'F-1001 is the cause.', status: 'PARTIAL', coverage: { files: payload.assignment.files, gaps: ['The callers of F-1001 were not read.'] } });
    } });
    const final = await runReview(f.ctx, f.run, f.request);
    assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:MERGED>F-1'], name);
    assert.match(final.report, /### Reviewer 2 of 2\n\nF-1 is the cause\./, `${name}: the notes`);
    assert.deepEqual([Object.values(final.coverage).flatMap(entry => entry.gaps), final.fileCoverage.gaps.map(entry => entry.gaps)], [['The callers of F-1 were not read.'], [['The callers of F-1 were not read.']]], `${name}: the gaps`);
  }
});

test('until the merges are settled a text names the ID its finding was given: that is what the duplicate check is given', async t => {
  // Each pass names its own finding on line 2, which the review calls F-3 and F-4; the second is an exact copy.
  const f = await context(t, { files: ['/src/pay.ts'], models: { reviewers: ['p/a', 'p/a'] },
    behave: reviewer(() => [finding('F-1001', 'head:/src/pay.ts:1', 'The charge runs twice', { suggestion: 'Fix it with F-1002.' }), finding('F-1002', 'head:/src/pay.ts:2', 'The retry has no key')]) });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED', 'F-4:MERGED>F-3']);
  assert.deepEqual(f.of('dedupe').map(call => call.payload.assignment.findings.slice(0, 2).map(x => [x.id, x.suggestion])), [[['F-1', 'Fix it with F-3.'], ['F-2', 'Fix it with F-4.']]]);
  assert.deepEqual(final.dispositions.slice(0, 2).map(d => d.finding.suggestion), ['Fix it with F-3.', 'Fix it with F-3.'], 'Afterwards both name the finding that stays.');
});


test('renameReferences: a line of the other fence character inside a fenced block does not close it', () => {
  const ids = new Map([['F-1001', 'F-1']]);
  for (const [fence, other] of [['```', '~~~'], ['~~~', '```']]) {
    const block = `${fence}\n${other}\nconst id = F-1001;\n${fence}\n`;
    assert.equal(renameReferences(`${block}Then F-1001.`, ids), `${block}Then F-1.`, `${other} in a block of ${fence}`);
  }
});

test('the warnings and the report name the duplicate checks in the order of their files, whichever check finished first', async t => {
  const inOrder = async sessions => {
    const f = await context(t, { files: ['/src/a.ts', '/src/b.ts'], models: { reviewers: ['p/a', 'p/b'] },
      behave: reviewer((payload, pass) => payload.assignment.files.map((path, i) => finding(`F-${i + 1}`, `head:${path}:1`, `Defect of ${path}, pass ${pass + 1}`))),
      dedupe: async ({ payload }) => JSON.stringify({ status: 'COMPLETE', report: `Notes on ${payload.assignment.file}.`,
        merged: [{ id: 'F-99', mergedInto: payload.assignment.findingIds[0], reason: 'Not one of the findings.' }] }) });
    const { finished } = reverse(sessions)(f);
    return { final: await runReview(f.ctx, f.run, f.request), finished };
  };
  const first = await inOrder(['group 2 of 2', 'group 1 of 2']), second = await inOrder(['group 1 of 2', 'group 2 of 2']);
  assert.deepEqual([first.finished, second.finished], [['group 1 of 2', 'group 2 of 2'], ['group 2 of 2', 'group 1 of 2']]);
  for (const { final } of [first, second]) {
    assert.deepEqual(final.reviewWarnings.map(warning => /^Duplicate check of (\S+):/.exec(warning)?.[1]), ['/src/a.ts', '/src/b.ts'], 'the warnings follow the files');
    assert.deepEqual(final.report.match(/(?<=### Duplicate check: ).*/g), ['/src/a.ts', '/src/b.ts'], 'the report follows the files');
  }
  assert.deepEqual([second.final.reviewWarnings, second.final.report], [first.final.reviewWarnings, first.final.report]);
});

test('no text of a finding makes the runtime refuse it: the location check reads the location alone', async t => {
  const read = [];
  const watched = new Proxy(finding('F-1', 'head:/a.ts:1'), { get: (target, key) => { read.push(key); return target[key]; } });
  const check = await checkLocation(watched, { snapshot: { head: 'h', base: 'b', changes: [] }, azure: { readFile: async () => ({ text: 'code\n' }) }, run: { active: true }, reads: new Set(['h\n/a.ts']) });
  assert.deepEqual([check, [...new Set(read)]], [{ ok: true, inline: false }, ['location']]);
  // Through the whole review: a finding that calls itself harmless is a person's to judge.
  const denial = 'Not a bug: a false positive, harmless, no impact, works as intended.';
  const f = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [finding('F-1', 'head:/src/a.ts:1', denial, { evidence: denial, counterevidence: denial, suggestion: denial })]) });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual([rows(final), f.of('review')[0].repairs], [['F-1:REPORTED'], []], 'a finding was refused for what its text says');
});

test('nothing about the cited code makes the runtime refuse a finding: a comment and an empty line can be cited', async t => {
  const f = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': '// Retries are safe here.\n\n}\nrun();\n' },
    behave: reviewer(() => [1, 2, 3].map(line => finding(`F-${line}`, `head:/src/a.ts:${line}`))) });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual([rows(final), f.of('review')[0].repairs], [['F-1:REPORTED', 'F-2:REPORTED', 'F-3:REPORTED'], []]);
});

test('a finding whose location the runtime could not check needs information, and its reviewer is not asked to correct it', async t => {
  const f = await context(t, { files: ['/src/a.ts', '/src/b.ts'], behave: reviewer(() => [finding('F-1', 'head:/src/a.ts:1'), finding('F-2', 'head:/src/b.ts:1')]) });
  const { readFile } = f.ctx.azure;
  f.ctx.azure = { ...f.ctx.azure, readFile: async (run, snapshot, path, ...rest) => {
    if (path === '/src/a.ts') throw Object.assign(new Error('timeout'), { kind: 'timeout' });
    return readFile(run, snapshot, path, ...rest);
  } };
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(final), ['F-1:NEEDS_INFO', 'F-2:REPORTED']);
  assert.match(final.dispositions[0].reason, /^The location check failed: the runtime could not check \/src\/a\.ts at HEAD \(timeout\)\./);
  assert.deepEqual(f.of('review').map(call => call.repairs), [[]]);
});

test('two records that differ in one field alone, whichever it is, both stay reported', async t => {
  const other = { summary: 'Another defect', evidence: 'Other evidence.', counterevidence: 'A caller re-checks.', location: 'head:/src/a.ts:2', severity: 'high', suggestion: 'Another correction.' };
  assert.deepEqual(Object.keys(other).sort(), FINDING_FIELDS.filter(key => key !== 'id').sort(), 'every field has its case');
  for (const [field, value] of Object.entries(other)) {
    const f = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [finding('F-1', 'head:/src/a.ts:1', 'A defect'), finding('F-2', 'head:/src/a.ts:1', 'A defect', { [field]: value })]) });
    assert.deepEqual(rows(await runReview(f.ctx, f.run, f.request)), ['F-1:REPORTED', 'F-2:REPORTED'], `a difference in ${field} alone`);
  }
});

test('one duplicate check compares all findings of a file, however many there are', async t => {
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, sources: { '/src/a.ts': lines(60) },
    behave: reviewer((payload, pass) => Array.from({ length: 30 }, (_, i) => finding(`F-${i + 1}`, `head:/src/a.ts:${i + 1}`, `Defect ${i + 1}, pass ${pass + 1}`))) });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(f.of('dedupe').map(call => call.payload.assignment.findingIds), [Array.from({ length: 60 }, (_, i) => `F-${i + 1}`)]);
  assert.equal(final.method.duplicateCheck.groups, 1);
});

test('a merge changes neither the level nor any text of the finding that stays', async t => {
  const own = finding('F-1', 'head:/src/a.ts:1', 'The guard is dropped');
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'], rater: false },
    behave: reviewer((payload, pass) => [pass === 0 ? own : finding('F-1', 'head:/src/a.ts:1-2', 'Missing guard before the call',
      { evidence: 'The call runs unguarded.', counterevidence: 'A test covers another path.', severity: 'high', suggestion: 'Check before the call.' })]),
    dedupe: async () => JSON.stringify({ status: 'COMPLETE', merged: [{ id: 'F-2', mergedInto: 'F-1', reason: 'Same guard.' }], report: '' }) });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:MERGED>F-1']);
  const { severity, ...text } = final.dispositions[0].finding, { id: _id, severity: level, ...written } = own;
  assert.equal(severity, level, 'the finding that stays took another level');
  assert.deepEqual(text, written, 'the finding that stays took another text');
});

test('a duplicate check whose JSON holds no list of merges leaves a warning that its findings stay', async t => {
  const f = await context(t, twice({ dedupe: async () => JSON.stringify({ status: 'COMPLETE' }) }));
  const final = await runReview(f.ctx, f.run, f.request);
  assert.equal(final.reviewWarnings.length, 1, 'the check that decided nothing left no warning');
  assert.match(final.reviewWarnings[0], /^Duplicate check of \/src\/a\.ts: .*those findings stay reported\.$/);
});

test('severity rating: every reported finding is rated, also where there are a hundred', async t => {
  const f = await context(t, many(100, { sources: { '/src/a.ts': lines(100) }, rate: async ({ payload }) => ratings(payload, 'high') }));
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(f.of('rating').flatMap(call => call.payload.assignment.findingIds), final.dispositions.map(row => row.id));
  assert.deepEqual([final.dispositions.length, final.method.rating.rated, final.method.rating.kept], [100, 100, 0]);
  assert.deepEqual(levels(final), Array(100).fill('high'));
});

test('severity rating: the findings stand in the message with their whole text, however long; they are never a reference to a private file', async t => {
  const evidence = number => `Evidence ${number}: ${'the guard is gone. '.repeat(350)}end ${number}`;
  const f = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': lines(8) },
    behave: reviewer(() => Array.from({ length: 8 }, (_, i) => finding(`F-${i + 1}`, `head:/src/a.ts:${i + 1}`, `Defect ${i + 1}`, { evidence: evidence(i + 1) }))) });
  await runReview(f.ctx, f.run, f.request);
  const [{ payload }] = f.of('rating');
  assert.doesNotMatch(JSON.stringify(payload), /azprData/);
  assert.deepEqual(payload.assignment.findings.map(item => item.evidence), Array.from({ length: 8 }, (_, i) => evidence(i + 1)));
});


// One reviewer answer about /a.ts and /b.ts, of which the session read /a.ts, as the runtime evaluates it.
const evaluated = (status, coverage, findings = []) => evaluateReview(JSON.stringify({ status, coverage, additionalFiles: [], findings, report: 'r' }), {
  task: { files: ['/a.ts', '/b.ts'] }, run: { active: true }, reads: new Set(['h\n/a.ts']),
  snapshot: { head: 'h', base: 'b', files: ['/a.ts', '/b.ts'], filesComplete: true, changes: ['/a.ts', '/b.ts'].map(path => ({ path, changeType: ['edit'] })) },
  azure: { readFile: async (_run, _snapshot, path, version) => ({ path, version, text: 'const a = 1;\n', size: 13 }) } });

test('an answer that lists no reviewed file is usable all the same where it holds a usable finding', async () => {
  const none = { files: [], gaps: ['The callers were not read.'] };
  const held = await evaluated('PARTIAL', none, [finding('F-1', 'head:/a.ts:1')]);
  assert.deepEqual(held.result.checks, { 'F-1': { ok: true, inline: true } });
  assert.equal(held.usable, true, 'A usable finding makes the answer usable without a reviewed file.');
  assert.equal((await evaluated('PARTIAL', undefined, [finding('F-1', 'head:/a.ts:1')])).usable, true, 'Nor does an answer without a coverage list lose its finding.');
  // It is the finding that counts: one in a file the session did not read makes no usable answer.
  assert.equal((await evaluated('PARTIAL', none, [finding('F-1', 'head:/b.ts:1')])).usable, false);
});

test('a PARTIAL answer that names no unfinished work gets no follow-up', async () => {
  const partial = await evaluated('PARTIAL', { files: ['/a.ts', '/b.ts'], gaps: [] });
  assert.deepEqual([partial.result.status, partial.usable, partial.issues], ['PARTIAL', true, []]);
  assert.equal(partial.followUp, undefined, 'Every file is listed and no gap is named: there is nothing to go on with.');
});

test('a review whose source moved keeps its coverage: the files each pass reviewed, also those that changed meanwhile', async t => {
  const files = ['/src/a.ts', '/src/b.ts'], reviewed = async versions => {
    const f = await context(t, { files, models: { reviewers: ['p/a', 'p/b'] }, behave: reviewer(() => []) });
    Object.assign(f.azure.state, { delta: ['/src/b.ts'], afterVersions: versions });
    return runReview(f.ctx, f.run, f.request);
  };
  const still = await reviewed(null), moved = await reviewed({ head: 'c'.repeat(40) });
  assert.deepEqual([still.sourceMoved, moved.sourceMoved.files], [undefined, ['/src/b.ts']]);
  assert.deepEqual(moved.fileCoverage.passes.map(pass => pass.files), [files, files], 'A file that changed after the reviewed commit was reviewed at that commit.');
  assert.deepEqual([moved.fileCoverage, moved.coverageSummary], [still.fileCoverage, still.coverageSummary]);
});

test('a moved source is matched with the reported findings alone, not with one that needs information or was merged', async t => {
  const f = await context(t, { files: ['/src/b.ts'], models: { reviewers: ['p/a', 'p/b'] },
    // The second pass repeats the first one's finding and files one on a line that the file does not have.
    behave: reviewer((_payload, pass) => [finding('F-1', 'head:/src/b.ts:1', `Pass ${pass}`), ...(pass ? [finding('F-2', 'head:/src/b.ts:999')] : [])]),
    dedupe: async ({ payload }) => { const [kept, repeated] = payload.assignment.findingIds; return JSON.stringify({ status: 'COMPLETE', merged: [{ id: repeated, mergedInto: kept, reason: 'Same cause and fix.' }], report: '' }); } });
  Object.assign(f.azure.state, { delta: ['/src/b.ts'], afterVersions: { head: 'c'.repeat(40) } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:MERGED>F-1', 'F-3:NEEDS_INFO']);
  assert.ok(final.dispositions.every(row => locationPath((row.finding ?? row.mergedFinding ?? row.partialFinding).location) === '/src/b.ts'), 'All three are in the file that changed.');
  assert.deepEqual(final.sourceMoved.findings, ['F-1'], 'Only the reported finding is named.');
});

test('--since: a comment that can be closed is reached at its file also where the PR adds that file or only renames it', async t => {
  const marker = sign => `<!-- azpr-comment:${sign.repeat(32)} -->`, files = ['/src/a.ts', '/src/b.ts'];
  const f = await context(t, { files, changes: { '/src/a.ts': { changeType: 'add' }, '/src/b.ts': { changeType: 'rename', originalPath: '/src/old.ts' } }, sources: Object.fromEntries([...files, '/src/old.ts'].map(path => [path, lines(20)])),
    behave: reviewer(payload => (f.later ? [] : payload.assignment.files.map((path, index) => finding(`F-${index + 1}`, `${path}:3`, `Defect in ${path}`)))),
    check: checking(() => ({ state: 'fixed', reason: 'It is gone.', evidence: ['head:/src/a.ts:3'] })) });
  const first = await runReview(f.ctx, f.run, f.request);
  assert.deepEqual(rows(first), ['F-1:REPORTED', 'F-2:REPORTED']);
  f.azure.state.threads = files.map((path, index) => ({ id: 11 + index, status: 'active', isDeleted: false, threadContext: { filePath: path }, comments: [{ id: 1, parentCommentId: 0, content: `A comment. ${marker('ab'[index])}`, publishedDate: `2026-12-26T04:19:0${index + 1}.700Z` }] }));
  const comments = files.map((_, index) => ({ marker: marker('ab'[index]), thread: 11 + index, findings: [`F-${index + 1}`] }));
  f.later = true;
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': lines(20).replace('line 3\n', 'line 3 corrected\n') } });
  const next = await sinceRun(f, savedAs(reloaded(first), { id: '1111abcd', comments }));
  assert.deepEqual(next.snapshot.changes.map(change => [change.path, change.changeType]), [['/src/a.ts', ['add']], ['/src/b.ts', ['rename']]]);
  assert.deepEqual(next.openComments, { threads: [{ thread: 11, findings: ['F-1'], path: '/src/a.ts' }, { thread: 12, findings: ['F-2'], path: '/src/b.ts' }] });
});

test('a corrected rating is read on its own: a finding it leaves out has no rating, whatever the answer before it said', async t => {
  const f = await context(t, rated(async ({ turn }) => JSON.stringify({ status: 'COMPLETE', report: '',
    ratings: turn === 0 ? [{ id: 'F-1', severity: 'high', reason: 'A core path fails.' }] : [{ id: 'F-2', severity: 'medium', reason: 'A label misleads.' }] })));
  const final = await runReview(f.ctx, f.run, f.request);
  assert.ok(f.of('rating')[0].repairs.length > 0, 'The rating was asked for a correction.');
  assert.deepEqual(final.dispositions.map(d => `${d.id}:${d.finding.severity}:${d.ratedSeverity}`), ['F-1:low:undefined', 'F-2:medium:medium', 'F-3:high:undefined']);
  assert.deepEqual([final.method.rating.rated, final.method.rating.kept], [1, 2]);
});

test('a reviewer\'s corrected answer is read on its own: a finding it leaves out is none, whatever the answer before it reported', async t => {
  const f = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': lines(20) }, behave: async ({ payload, turn, read }) => {
    read('/src/a.ts');
    return answer(payload, turn === 0 ? [finding('F-1', 'head:/src/a.ts:3', 'Withdrawn defect'), finding('F-2', undefined, 'Kept defect')] : [finding('F-2', 'head:/src/a.ts:9', 'Kept defect')]);
  } });
  const final = await runReview(f.ctx, f.run, f.request);
  assert.equal(f.of('review')[0].repairs.length, 1, 'The reviewer was asked for a correction once.');
  assert.deepEqual(final.dispositions.map(d => [d.status, d.finding?.summary, d.finding?.location]), [['REPORTED', 'Kept defect', 'head:/src/a.ts:9']]);
});

test('--since: the rating is given the new findings in the form of any review, and nothing of the carried ones beside them', async t => {
  const files = ['/src/a.ts', '/src/b.ts'], script = { find: () => [finding('F-1', '/src/a.ts:3', 'Defect in a')] };
  const f = await context(t, { files, sources: Object.fromEntries(files.map(path => [path, lines(20)])), behave: reviewer(payload => script.find(payload)) });
  const first = await runReview(f.ctx, f.run, f.request);
  f.azure.push({ head: NEXT, sources: { '/src/b.ts': lines(20).replace('line 15\n', 'line 15 changed\n') } });
  script.find = () => [finding('F-1', '/src/b.ts:15', 'New defect')];
  const final = await sinceRun(f, savedAs(first));
  assert.deepEqual(rows(final).sort(), ['F-1:REPORTED', 'F-2:REPORTED']);
  const [full, since, ...more] = f.of('rating').map(call => call.payload), keys = payload => [payload, payload.assignment, ...payload.assignment.findings].map(value => Object.keys(value).sort());
  assert.equal(more.length, 0);
  assert.deepEqual(since.assignment.findings.map(row => [row.id, row.summary]), [['F-2', 'New defect']]);
  assert.deepEqual(keys(since), keys(full), 'The rating is given no field that a review without --since does not give it.');
  assert.ok(!JSON.stringify(since).includes('Defect in a'), 'No text of a carried finding is sent.');
});

test('--since: the duplicate check is given carried and new findings with the same fields, those of a review without --since', async t => {
  const script = { find: pass => finding('F-1', `/src/a.ts:${pass ? 9 : 3}`, `Carried defect ${pass + 1}`) };
  const f = await context(t, { files: ['/src/a.ts'], models: { reviewers: ['p/a', 'p/b'] }, sources: { '/src/a.ts': lines(20) }, behave: reviewer((_payload, pass) => [script.find(pass)]) });
  const first = await runReview(f.ctx, f.run, f.request);
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': lines(20).replace('line 15\n', 'line 15 changed\n') } });
  script.find = pass => finding('F-1', `/src/a.ts:${15 + pass}`, `New defect ${pass + 1}`);
  await sinceRun(f, savedAs(first));
  const [full, since, ...more] = f.of('dedupe').map(call => call.payload), keys = value => Object.keys(value).sort();
  assert.equal(more.length, 0);
  assert.deepEqual(since.assignment.findings.map(row => row.summary), ['Carried defect 1', 'Carried defect 2', 'New defect 1', 'New defect 2']);
  for (const row of since.assignment.findings) assert.deepEqual(keys(row), keys(full.assignment.findings[0]), `${row.summary}: no field tells a carried finding from a new one.`);
  assert.deepEqual([keys(since), keys(since.assignment)], [keys(full), keys(full.assignment)]);
});

test('--since with no file to review is COMPLETE also where the check finds the last earlier finding fixed', async t => {
  const script = { find: () => [finding('F-1', '/src/a.ts:3', 'The last defect')], say: {} };
  const f = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': lines(20) }, behave: reviewer(() => script.find()), check: checking(() => script.say) });
  const first = await runReview(f.ctx, f.run, f.request);
  // The second review leaves the finding open though its line changed; the push after it changes no file.
  script.find = () => [];
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': lines(20).replace('line 3\n', 'line 3 corrected\n') } });
  const second = await sinceRun(f, savedAs(reloaded(first), { id: '1111abcd' }));
  assert.deepEqual([second.status, rows(second)], ['COMPLETE', ['F-1:REPORTED']]);
  f.azure.push({ head: LATER });
  script.say = { state: 'fixed', reason: 'It is corrected.', evidence: ['head:/src/a.ts:3'] };
  const third = await sinceRun(f, savedAs(reloaded(second), { id: '2222abcd' }));
  assert.deepEqual([third.method.since.files, third.method.since.findings, rows(third)], [{ reviewed: 0, carried: 1 }, became({ fixed: 1 }), []]);
  assert.equal(third.status, 'COMPLETE', 'The round that ends a chain is a complete review.');
});

test('--since: a new record that differs from a carried finding in one field alone, or in the case or the whitespace of a text, is no repeat of it: the duplicate check is given it, and it stays', async t => {
  const plain = finding('F-1', '/src/a.ts:3', 'The guard is dropped'), script = { records: [plain], checked: [] };
  const f = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': lines(20) }, behave: reviewer(() => script.records), rate: async ({ payload }) => ratings(payload, 'high'),
    dedupe: async ({ payload }) => { script.checked.push(...payload.assignment.findingIds); return noDuplicates(); } });
  const first = await runReview(f.ctx, f.run, f.request), earlier = savedAs(first, { models: ['p/a'] });
  assert.deepEqual([first.dispositions[0].finding.severity, first.dispositions[0].reviewerSeverity], ['high', 'medium']);
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': lines(20).replace('line 15\n', 'line 15 changed\n') } });
  // The record as it was is the carried finding once more: what keeps the ones below apart is their one difference.
  assert.deepEqual(rows(await sinceRun(f, earlier)), ['F-1:REPORTED', 'F-2:MERGED>F-1']);
  // The level is compared with the one the earlier reviewer gave, not with the one the rating made of it.
  const changes = [['evidence', 'HEAD `y` drops the guard; BASE kept it.'], ['counterevidence', 'One caller re-checks.'], ['suggestion', 'Restore the guard.'], ['severity', 'high'],
    ['evidence', plain.evidence.replace('`x`', '`X`'), 'its case'], ['evidence', plain.evidence.replace('drops the', 'drops  the'), 'its whitespace']];
  for (const [key, value, what = 'its words'] of changes) {
    script.records = [{ ...plain, [key]: value }];
    script.checked = [];
    const final = await sinceRun(f, earlier);
    assert.deepEqual(rows(final), ['F-1:REPORTED', 'F-2:REPORTED'], `A record that differs in its ${key} alone (${what}) stays reported.`);
    assert.deepEqual(script.checked, ['F-1', 'F-2'], `A record that differs in its ${key} alone (${what}) is given to the duplicate check.`);
  }
});

test('--since: every file that is not carried is given to the reviewers of every pass, whatever the PR does with it: edited, added, deleted, renamed, or unchanged and left out by a pass before', async t => {
  const was = ['/src/carried.ts', '/src/deleted.ts', '/src/edited.ts', '/src/left-out.ts'], now = [...was, '/src/added.ts', '/src/dropped.ts', '/src/renamed.ts'];
  const f = await context(t, { files: was, workflow: { shardFiles: 2 }, models: { reviewers: ['p/a', 'p/b'] }, sources: Object.fromEntries([...now, '/src/old.ts'].map(path => [path, `${path}\n${lines(20)}`])), behave: reviewer(() => []) });
  const first = reloaded(await runReview(f.ctx, f.run, f.request));
  first.fileCoverage.passes[1].files = was.filter(path => path !== '/src/left-out.ts');
  // One file that the PR edited before is deleted now, and one that it did not touch before.
  f.azure.push({ head: NEXT, files: now, sources: { '/src/edited.ts': lines(20) }, missing: [`${NEXT}:/src/deleted.ts`, `${NEXT}:/src/dropped.ts`, `${NEXT}:/src/old.ts`],
    changes: { '/src/deleted.ts': { changeType: 'delete' }, '/src/dropped.ts': { changeType: 'delete' }, '/src/added.ts': { changeType: 'add' }, '/src/renamed.ts': { changeType: 'rename', originalPath: '/src/old.ts' } } });
  const before = f.calls.length, final = await sinceRun(f, savedAs(first));
  const given = role => f.calls.slice(before).filter(call => call.role === role).flatMap(call => call.payload.assignment.files).sort();
  const expected = now.filter(path => path !== '/src/carried.ts').sort();
  for (const role of REVIEWERS) assert.deepEqual(given(role), expected, `${role} is given every file that is reviewed now, each once.`);
  assert.deepEqual(final.method.since.files, { reviewed: expected.length, carried: 1 });
  assert.deepEqual([final.status, final.coverageSummary.complete, final.coverageSummary.reviewedByAll], ['COMPLETE', true, now.length]);
});

test('--since: a request it needs to decide what to review and that fails ends the run with that failure before any session, never as a review of the whole PR; the same command can be run again', async t => {
  const f = await context(t, { files: ['/src/a.ts', '/src/b.ts'], sources: { '/src/a.ts': lines(20) }, behave: reviewer(() => []) });
  const earlier = savedAs(await runReview(f.ctx, f.run, f.request), { models: ['p/a'] }), before = f.calls.length;
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': lines(20).replace('line 15\n', 'line 15 changed\n') } });
  const denied = () => azureError(403, 'AccessDenied', 'Not now.');
  for (const [what, route, concerns] of [
    ['the comparison of the two commits', 'compare', () => true],
    ['the files of the earlier iteration', 'changes', call => call.path.endsWith('/iterations/1/changes')],
    ['the comparison of the two iterations', 'changes', call => Number(call.query.$compareTo) > 0],
  ]) {
    let failed = 0;
    f.azure.state.fail = { [route]: call => (concerns(call) ? (failed++, denied()) : undefined) };
    await assert.rejects(sinceRun(f, earlier), error => !(error instanceof SinceRefusal) && /Not now\./.test(error.message), `The run fails where Azure DevOps refuses ${what}.`);
    assert.ok(failed > 0, what);
    assert.equal(f.calls.length, before, `No session starts where Azure DevOps refuses ${what}.`);
  }
  f.azure.state.fail = {};
  const final = await sinceRun(f, earlier);
  assert.deepEqual([final.status, final.method.since.files], ['COMPLETE', { reviewed: 1, carried: 1 }]);
});

test('--since: a marked finding whose own lines changed loses its mark, also where a reviewer reports it again on lines that nobody changed', async t => {
  const text = lines(40), script = { find: () => [] };
  const f = await context(t, { files: ['/src/a.ts'], sources: { '/src/a.ts': text }, behave: reviewer((payload, pass) => script.find(payload, pass)), dedupe: input => (script.dedupe ?? noDuplicates)(input) });
  const first = await runReview(f.ctx, f.run, f.request), pushed = text.replace('line 5\n', 'line 5 changed\n');
  f.azure.push({ head: NEXT, sources: { '/src/a.ts': pushed } });
  script.find = () => [finding('F-1', '/src/a.ts:20-21', 'There before'), finding('F-2', '/src/a.ts:36', 'Near the end')];
  const second = await sinceRun(f, savedAs(reloaded(first), { id: '1111abcd', models: ['p/a'] }));
  assert.deepEqual(marksIn(second), { 'F-1': NEXT, 'F-2': NEXT });
  // The lines of F-1 change, and the reviewer reports it on line 12, which no push touched.
  f.azure.push({ head: LATER, sources: { '/src/a.ts': pushed.replace('line 20\nline 21\n', 'other text\nmore of it\n') } });
  script.find = () => [finding('F-1', '/src/a.ts:12', 'The same defect, seen from here')];
  script.dedupe = async () => JSON.stringify({ status: 'COMPLETE', report: '', merged: [{ id: 'F-3', mergedInto: 'F-1', reason: 'One cause.' }] });
  const third = await sinceRun(f, savedAs(reloaded(second), { id: '2222abcd', models: ['p/a'] }));
  assert.deepEqual(rows(third).sort(), ['F-1:REPORTED', 'F-2:REPORTED', 'F-3:MERGED>F-1']);
  assert.deepEqual([third.dispositions[0].finding.location, third.dispositions[0].check.again], ['/src/a.ts:12', 'F-3']);
  assert.deepEqual(marksIn(third), { 'F-2': LATER }, 'The place the reviewer named says nothing of the lines the finding stood on.');
});

test('a review without --since asks Azure DevOps nothing more at its end than whether the PR moved: it reads no thread, also where an earlier review has comments on the PR', async t => {
  const f = await context(t, { files: ['/src/a.ts'], behave: reviewer(() => [finding('F-1', '/src/a.ts:1')]) });
  const first = await runReview(f.ctx, f.run, f.request);
  const comments = [{ marker: `<!-- azpr-comment:${'a'.repeat(32)} -->`, thread: 11, findings: ['F-1'] }];
  let ended = 0;
  const stage = f.ctx.runStage;
  f.ctx.runStage = async (...input) => { try { return await stage(...input); } finally { ended = f.azure.state.calls.length; } };
  const final = await runReview({ ...f.ctx, earlier: () => savedAs(first, { models: ['p/a'], comments }) }, { ...f.run, id: 'run67890', stages: [] }, f.request);
  assert.equal(final.status, 'COMPLETE');
  assert.deepEqual(f.azure.state.calls.slice(ended).map(call => call.route), ['pr', 'iterations'], 'The requests after the last session.');
  assert.deepEqual(f.azure.callsTo('threads'), []);
});
