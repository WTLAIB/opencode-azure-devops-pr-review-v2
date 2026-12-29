// The runtime's tests, in parts (tests/runtime-*.test.mjs). This part: /pr-quick, follow-up turns, reviews saved by 0.4.x, comments for several places, automatic publication and the steps a receipt offers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fsPromises, { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROLES } from '../src/config.mjs';
import { createReviewStore } from '../src/store.mjs';
import { againOf, buildPanel, nextOf, opensPanel } from '../src/tui-model.mjs';
import { actionRows, adjustCommand, planCommand, publishCommand, savedAdjustments, stopCommand } from '../src/tui-actions.mjs';
import { azureError } from './fake-azure.mjs';
import {
  COMPLETE, RECEIPT, UNSETTLED_ABORT_MS, commentStep, completeAnswer, defaultAnswer, defect,
  deferred, duplicateFixture, finding, findingPerFile, fixture, holdOnce, noCommentStep, ownFinding, panelOf, panelSource,
  partialAnswer, previewIds, quickSettings, ratingSession, reviewId, savedBy04, savedReview,
  savedReviews, sleep, stageRecords, twoPullRequests, within, gate, unplacedAnswer, noFindings, garbled, commentData,
  offersNothing
} from './runtime-fixture.mjs';
import { replaced } from './replaced.mjs';

test('/pr-quick is the same review with its own models: one pass per shard, the rating, and comments in the same format', async t => {
  const f = await fixture(t, { files: ['/src/Main.java', '/src/Util.java'], settings: s => { quickSettings(s); s.workflow.shardFiles = 1; } });
  const receipt = await f.command('pr-quick');
  // One pass: coverage is one statement, without the number of files that every pass reviewed.
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  assert.match(f.notices[0].text, /\] STARTED \/pr-quick \(1 pass: fixture\/quick-reviewer\)\. /);
  assert.ok(f.notices.some(n => /PROGRESS — Review: 2 session\(s\), one reviewer for each of 2 parts of the changed files; no separate verification follows\./.test(n.text)));
  assert.ok(f.notices.some(n => /PROGRESS — Review finished: 2 reported finding\(s\), 0 need more information; 2\/2 file\(s\) reviewed\./.test(n.text)));
  assert.match(receipt, /Status: COMPLETE means at least one review session produced a usable result\. /);
  assert.doesNotMatch(receipt, /Verification hint/);
  assert.match(receipt, /\/pr-comment [a-f0-9]{8} --publish/);
  // One session per shard, then the rating by the reviewer's model; each file has one session's findings, so nothing is compared.
  assert.deepEqual([...f.sessions.values()].map(session => session.agent), ['azpr-quick-reviewer', 'azpr-quick-reviewer', 'azpr-quick-rating']);
  assert.match(receipt, /\n- azpr-quick-reviewer \[part 1 of 2\]: COMPLETE; [^\n]*\n- azpr-quick-reviewer \[part 2 of 2\]: COMPLETE; [^\n]*\n- azpr-quick-rating: COMPLETE; session=ses_\d+; model=fixture\/quick-reviewer\n/);
  const [saved] = await savedReviews(f);
  assert.equal(saved.profile, 'quick');
  assert.equal(saved.verification, 'none');
  assert.deepEqual([saved.method.kind, saved.method.version, saved.method.requested], ['reviewers', 1, ['fixture/quick-reviewer']]);
  assert.deepEqual(saved.final.dispositions.map(d => `${d.id}:${d.status}:${d.shard}`), ['F-1:REPORTED:1/2', 'F-2:REPORTED:2/2']);
  assert.deepEqual(saved.final.coverageSummary, { complete: true, unreviewedFiles: 0, filesComplete: true, reasons: [], files: 2, passes: 1, reviewedOnce: 2, reviewedByAll: 2, failedSessions: 0 });
  const report = f.notices.find(n => /^# AZPR [a-f0-9]{8} — COMPLETE/.test(n.text)).text;
  assert.match(report, /^# AZPR [a-f0-9]{8} — COMPLETE\n\n\*\*Round 1\*\* · reviewed up to `b{12}`\n\n\*\*Cannot be wrapped up yet\*\*: 2 high \(F-1, F-2\)\.\n\nFix what is in the way, push, then run `\/pr-quick --since`\. [^\n]+\n\n[^\n]+ it is no approval\.\n\n\*\*Each reported finding was checked against the source only by the reviewer that reported it\.\*\*\n\n\*\*Coverage:\*\* complete — 2\/2 changed file\(s\) reviewed\n\n/);
  assert.match(report, /One reviewer session per shard was asked to review the changed files\. /);
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /\] PREVIEW; source review=/);
  assert.equal(f.sessionsFor('azpr-quick-comment-plan').length, 1, 'The quick reviewer model plans the comments.');
  assert.match(preview, /🤖 AI-generated review; not human review or approval\. Review method: findings checked by their reviewer against the source, no separate verification\. Models: `fixture\/quick-reviewer`\n/);
  assert.deepEqual(f.sessionsFor('azpr-quick-comment-plan')[0].packet.findings.map(x => x.id), ['F-1', 'F-2']);
  assert.match(await f.command('pr-comment', '--publish'), /\] POSTED/);
  const contents = f.azure.state.threads.map(thread => thread.comments[0].content);
  assert.equal(contents.length, 3);
  const inline = contents.filter(content => content.startsWith('🔴 high:'));
  assert.equal(inline.length, 2);
  for (const content of inline) assert.match(content, /^🔴 high: F-[12] loses state\n\nTrigger, impact and correction\.\n\n---\nAI-generated review; not human review or approval\. Review method: findings checked by their reviewer against the source, no separate verification\. Models: `fixture\/quick-reviewer`\n\n<!-- azpr-comment:[a-f0-9]{32} -->$/);
});

test('/pr-quick needs its models, and an unavailable quick model blocks only /pr-quick', async t => {
  const f = await fixture(t);
  await assert.rejects(f.commands.get('pr-quick').execute({ sessionID: 'ordinary', prompt: { text: f.azure.prUrl() } }),
    /\[AZPR\] \/pr-quick is off: models\.quick\.reviewers names no model\. Name at least one with \/pr-setup or in the settings file, then restart the OpenCode service \(opencode service restart\)\. No fallback to the models of another mode\.$/);
  assert.equal(f.notices.length, 0);
  const g = await fixture(t, { settings: quickSettings });
  const list = g.context.model.list;
  g.context.model.list = async () => ({ data: (await list()).data.filter(model => model.id !== 'quick-reviewer') });
  assert.match(await g.command('pr-quick'), /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\nReason \(workflow\): \[AZPR\] The selected quick\.reviewers\[0\] model \(fixture\/quick-reviewer\) is unavailable in the host catalog/);
  assert.match(await g.command('pr-review'), COMPLETE);
  const check = await g.command('pr-check');
  assert.match(check, /\] READY/);
  assert.match(check, /\| Quick model \| WARNING \| The selected quick\.reviewers\[0\] model \(fixture\/quick-reviewer\) is unavailable in the host catalog\. \/pr-quick is unavailable until it is fixed/);
  assert.match(check, /\| Quick models \| ok \| 1 pass: fixture\/quick-reviewer; severity rating by fixture\/quick-reviewer \(the first reviewer model\)\. \|/);
  assert.match(check, /Also checked for \/pr-quick: reviewers\[0\] \(profile quick\)\./);
});

test('a changed quick agent blocks only /pr-quick', async t => {
  const f = await fixture(t, { settings: quickSettings });
  f.agents.get('azpr-quick-reviewer').system += '\nforeign instructions';
  assert.match(await f.command('pr-quick'), /\] INCOMPLETE[\s\S]*Host configuration changed private agent azpr-quick-reviewer/);
  assert.match(await f.command('pr-review'), COMPLETE);
});

test('a finding in a file that only another session read is NEEDS_INFO, in every mode', async t => {
  // One reviewer role reports, from its B shard, a defect in A, which only its A session read.
  for (const [command, reporter, header, session] of [
    ['pr-quick', 'azpr-quick-reviewer', /\] COMPLETE; coverage complete; verification none\n/, '2/2'],
    ['pr-review', 'azpr-review-reviewerb', /\] COMPLETE; coverage complete, 2\/2 file\(s\) in every pass; verification none\n/, '2/2 pass 2']]) {
    const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'], settings: s => { quickSettings(s); s.workflow.shardFiles = 1; }, answer({ role, packet }) {
      if (ROLES[role].format !== 'initial') return undefined;
      const files = packet.assignment.files;
      return { status: 'COMPLETE', coverage: { files, gaps: [] }, additionalFiles: [], report: 'r', findings: role === reporter && files[0] === '/src/B.java' ? [finding('F-1', '/src/A.java')] : [] };
    } });
    assert.match(await f.command(command), header, command);
    const [saved] = await savedReviews(f);
    assert.deepEqual(saved.final.dispositions.map(d => `${d.id}:${d.status}:${d.shard}`), [`F-1:NEEDS_INFO:${session}`], command);
    assert.match(saved.final.dispositions[0].reason, /this session did not read \/src\/A\.java at HEAD/);
    assert.equal(saved.final.dispositions[0].partialFinding.summary, 'Fixture defect F-1', 'What the reviewer wrote is kept, apart from the findings.');
    assert.equal(f.sessionsFor(reporter).find(session => session.packet.assignment.files[0] === '/src/B.java').turns, 3, 'Both correction turns were used.');
    // Nothing is reported, so nothing is rated, and nothing can be commented on.
    assert.ok(![...f.sessions.values()].some(session => ['dedupe', 'rating'].includes(ROLES[session.agent].format)), command);
    assert.match(await f.command('pr-comment', ''), /Inline comments prepared: 0\n/, command);
  }
});

test('a reviewer that answers PARTIAL with unfinished work continues once in the same session', async t => {
  const f = await fixture(t, { settings: quickSettings, answer({ role, packet, turn }) {
    if (role !== 'azpr-quick-reviewer') return undefined;
    const path = packet.assignment.files[0], first = finding(packet.assignment.firstFindingId, path);
    return turn === 0 ? partialAnswer(packet, [first]) : completeAnswer(packet, [first, { ...finding('F-2', path, 'medium'), summary: 'Found after reading the callers' }]);
  } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  assert.match(receipt, /azpr-quick-reviewer: COMPLETE; session=[^;\n]+; model=fixture\/quick-reviewer;[^\n]*follow-up=completed/);
  assert.match(receipt, /Follow-up notice: a session answered PARTIAL and named unfinished work/);
  const sessions = f.sessionsFor('azpr-quick-reviewer');
  assert.equal(sessions.length, 1, 'The follow-up stays in the same session.');
  const prompts = f.prompts().filter(call => call.sessionID === sessions[0].id);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1].text, /^AZPR runtime: your answer is PARTIAL and names work that is not finished\.\n- Callers of the changed method were not read\./);
  assert.ok(f.notices.some(n => /PROGRESS — Review reported unfinished work; asking the same session once to continue\./.test(n.text)));
  // In the session of a second attempt, the notice names that attempt.
  let refused = false;
  const retried = await fixture(t, { settings: quickSettings, answer({ role, packet, turn }) {
    if (role !== 'azpr-quick-reviewer') return undefined;
    if (!refused) { refused = true; return { $provider: 503 }; }
    const path = packet.assignment.files[0], first = finding(packet.assignment.firstFindingId, path);
    return turn === 0 ? partialAnswer(packet, [first]) : completeAnswer(packet, [first]);
  } });
  assert.match(await retried.command('pr-quick'), /^\[AZPR [a-f0-9]{8}\] COMPLETE;/);
  assert.ok(retried.notices.some(n => /PROGRESS — Review, attempt 2 reported unfinished work; asking the same session once to continue\./.test(n.text)), retried.notices.map(n => n.text).join('\n'));
  const [saved] = await savedReviews(f);
  assert.deepEqual(saved.final.dispositions.map(d => `${d.id}:${d.status}:${d.localId}`), ['F-1:REPORTED:F-1001', 'F-2:REPORTED:F-2'], 'The answer numbered its first finding in its range.');
  assert.equal(saved.final.coverageSummary.complete, true);
  // The record of the passes' files is of the answer that stands: the follow-up finished, so no gap is on record.
  assert.deepEqual(saved.final.fileCoverage, { passes: [{ pass: 1, files: ['/src/Main.java'] }], gaps: [] });
  const [stage] = await stageRecords(receipt);
  assert.deepEqual(stage.followUp, { turn: 1, gaps: ['Callers of the changed method were not read.'], uncoveredFiles: 0, outcome: 'completed' });
});

test('a second PARTIAL stands; complete answers and a zero turn budget get no follow-up; every pass of every mode follows up alike', async t => {
  const stop = input => ROLES[input.role].format === 'initial' ? partialAnswer(input.packet, [ownFinding(input, input.packet.assignment.files[0])]) : undefined;
  const f = await fixture(t, { settings: quickSettings, answer: stop });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage incomplete; verification none\n/);
  assert.match(receipt, /follow-up=still-partial/);
  assert.equal(f.sessionsFor('azpr-quick-reviewer')[0].turns, 2, 'One follow-up, then the reported limit stands.');
  const [saved] = await savedReviews(f);
  assert.deepEqual(saved.final.coverageSummary.reasons, ['reviewer-gaps']);
  assert.deepEqual(saved.final.dispositions.map(d => `${d.id}:${d.status}`), ['F-1:REPORTED']);
  // The work that stayed unfinished is on record with the answer that named it and that answer's files.
  assert.deepEqual(saved.final.fileCoverage, { passes: [{ pass: 1, files: ['/src/Main.java'] }],
    gaps: [{ pass: 1, session: '1/1', files: ['/src/Main.java'], gaps: ['Callers of the changed method were not read.'] }] });
  // /pr-review is the same review: each of its passes gets its one follow-up, and its limit stands too. Every
  // pass listed the file as reviewed; the unfinished checks make the coverage incomplete.
  const review = await f.command('pr-review');
  assert.match(review, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage incomplete, 1\/1 file\(s\) in every pass; verification none\n/);
  assert.deepEqual([f.sessionsFor('azpr-review-reviewer')[0].turns, f.sessionsFor('azpr-review-reviewerb')[0].turns], [2, 2]);
  assert.equal(review.match(/follow-up=still-partial/g).length, 2);
  assert.ok(f.notices.some(n => /PROGRESS — Review \(reviewer 2 of 2\) reported unfinished work; asking the same session once to continue\./.test(n.text)));

  const none = await fixture(t, { settings: s => { quickSettings(s); s.workflow.repairAttempts = 0; }, answer: stop });
  assert.doesNotMatch(await none.command('pr-quick'), /follow-up=/);
  assert.equal(none.sessionsFor('azpr-quick-reviewer')[0].turns, 1);
  const done = await fixture(t, { settings: quickSettings });
  assert.doesNotMatch(await done.command('pr-quick'), /follow-up=/);
  assert.equal(done.sessionsFor('azpr-quick-reviewer')[0].turns, 1);
});

test('a follow-up without a usable answer keeps the answer it followed', async t => {
  const f = await fixture(t, { settings: quickSettings, answer({ role, packet, turn }) {
    if (role !== 'azpr-quick-reviewer') return undefined;
    return turn === 0 ? partialAnswer(packet, [finding(packet.assignment.firstFindingId, packet.assignment.files[0])]) : 'Still reading the callers.';
  } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /\] COMPLETE; coverage incomplete/);
  assert.match(receipt, /azpr-quick-reviewer: PARTIAL;[^\n]*follow-up=unusable; repair=failed:unusable\n/);
  assert.equal(f.sessionsFor('azpr-quick-reviewer')[0].turns, 3, 'The follow-up, then one correction turn for its unusable answer.');
  const [saved] = await savedReviews(f);
  assert.deepEqual(saved.final.dispositions.map(d => `${d.id}:${d.status}`), ['F-1:REPORTED']);
  assert.deepEqual(saved.final.coverageSummary.reasons, ['reviewer-gaps']);
  assert.deepEqual(saved.final.fileCoverage, { passes: [{ pass: 1, files: ['/src/Main.java'] }],
    gaps: [{ pass: 1, session: '1/1', files: ['/src/Main.java'], gaps: ['Callers of the changed method were not read.'] }] }, 'The record is of the answer the follow-up followed.');
  const [stage] = await stageRecords(receipt);
  assert.equal(stage.result.report, 'Stopped early.', 'The stage result is the answer the follow-up followed.');
  assert.equal(stage.unresolvedIssues, undefined);
});

test('a failed follow-up keeps the earlier answer; an overflow still splits the shard', async t => {
  const f = await fixture(t, { settings: quickSettings, answer({ role, packet, turn }) {
    if (role !== 'azpr-quick-reviewer') return undefined;
    return turn === 0 ? partialAnswer(packet, [finding(packet.assignment.firstFindingId, packet.assignment.files[0])]) : { $provider: 503 };
  } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /\] COMPLETE; coverage incomplete/);
  assert.match(receipt, /azpr-quick-reviewer: PARTIAL;[^\n]*follow-up=failed:transient/);
  const sessions = f.sessionsFor('azpr-quick-reviewer');
  assert.equal(sessions.length, 1, 'No retry in a new session: the earlier answer stands.');
  assert.ok(f.calls.some(call => call.kind === 'interrupt' && call.sessionID === sessions[0].id), 'The failed follow-up is interrupted.');
  const [saved] = await savedReviews(f);
  assert.deepEqual(saved.final.dispositions.map(d => `${d.id}:${d.status}`), ['F-1:REPORTED']);
  const [stage] = await stageRecords(receipt);
  assert.deepEqual([stage.followUp.outcome, stage.followUp.failureClass], ['failed', 'transient']);

  // The follow-up's stream stops: the watchdog stops it and the earlier answer still stands.
  const idle = await fixture(t, { stageIdleMs: 400, settings: quickSettings, async during({ session, role, turn }) {
    if (role === 'azpr-quick-reviewer' && turn === 1) await new Promise(resolve => { session.onInterrupt = resolve; });
  }, answer({ role, packet, turn }) {
    return role === 'azpr-quick-reviewer' && turn === 0 ? partialAnswer(packet, [finding(packet.assignment.firstFindingId, packet.assignment.files[0])]) : undefined;
  } });
  const stopped = await idle.command('pr-quick');
  assert.match(stopped, /\] COMPLETE; coverage incomplete/);
  assert.match(stopped, /azpr-quick-reviewer: PARTIAL;[^\n]*follow-up=failed:idle/);
  assert.equal(idle.sessionsFor('azpr-quick-reviewer').length, 1);
  assert.deepEqual((await savedReviews(idle))[0].final.dispositions.map(d => `${d.id}:${d.status}`), ['F-1:REPORTED']);
  assert.match((await stageRecords(stopped))[0].followUp.error, /Stage inactivity watchdog stopped this stage/);

  const g = await fixture(t, { files: ['/a.ts', '/b.ts'], settings: quickSettings, async during({ role, turn, compact }) {
    if (role === 'azpr-quick-reviewer' && turn === 1) await compact();
  }, answer({ role, packet, turn }) {
    return role === 'azpr-quick-reviewer' && turn === 0 && packet.assignment.files.length > 1 ? partialAnswer(packet, []) : undefined;
  } });
  const split = await g.command('pr-quick');
  assert.match(split, /failure=overflow/);
  assert.deepEqual(g.sessionsFor('azpr-quick-reviewer').map(s => s.packet.assignment.files.length), [2, 1, 1]);

  // A refused background summary during the follow-up is no overflow: the follow-up's own failure decides and the earlier answer stands.
  const kept = await fixture(t, { files: ['/a.ts', '/b.ts'], settings: quickSettings, async during({ role, turn, compact }) {
    if (role === 'azpr-quick-reviewer' && turn === 1) await compact({ background: true });
  }, answer({ role, packet, turn }) {
    if (role !== 'azpr-quick-reviewer') return undefined;
    return turn === 0 ? partialAnswer(packet, [finding(packet.assignment.firstFindingId, packet.assignment.files[0])]) : { $provider: 401, $providerType: 'provider.auth' };
  } });
  const permanent = await kept.command('pr-quick');
  assert.match(permanent, /azpr-quick-reviewer: PARTIAL;[^\n]*follow-up=failed:permanent/);
  assert.equal(kept.sessionsFor('azpr-quick-reviewer').length, 1, 'No split: the earlier answer stands.');
  assert.deepEqual((await savedReviews(kept))[0].final.dispositions.map(d => `${d.id}:${d.status}`), ['F-1:REPORTED']);

  // A follow-up that met a used-up limit: the record holds the beginning of that failure, the time to wait for with it.
  const limited = await fixture(t, { settings: quickSettings, answer({ role, packet, turn }) {
    if (role !== 'azpr-quick-reviewer') return undefined;
    return turn === 0 ? partialAnswer(packet, []) : { $provider: 429, $providerType: 'provider.chatgpt-workspace-limit', $retryAfterMs: 18000000 };
  } });
  const waiting = await limited.command('pr-quick');
  assert.match(waiting, /azpr-quick-reviewer: PARTIAL;[^\n]*follow-up=failed:permanent/);
  assert.match((await stageRecords(waiting))[0].followUp.error, / and asks to try again after about \d{4}-\d{2}-\d{2} \d{2}:\d{2} \(UTC[+-]\d{2}:\d{2}\), so /);
});

test('reviews of the same head: a comment whose marker is on the PR is not posted again, whichever review or mode planned it', async t => {
  // The duplicate check merges the second pass's finding into the first pass's: /pr-review has one finding then.
  const merging = ({ role, packet }) => ROLES[role].format !== 'dedupe' ? undefined
    : { status: 'COMPLETE', merged: [{ id: packet.assignment.findingIds[1], mergedInto: packet.assignment.findingIds[0], reason: 'Same defect.' }], report: '' };
  // 1. /pr-quick, then /pr-review with one finding on the same anchor and so the same set of comments: nothing new is posted.
  const f = await fixture(t, { settings: quickSettings, answer: merging });
  await f.command('pr-quick');
  assert.match(await f.command('pr-comment', '--publish'), /\] POSTED/);
  assert.equal(f.azure.state.threads.length, 2);
  await f.command('pr-review');
  const same = await f.command('pr-comment', '--publish');
  assert.match(same, /PR summary: ALREADY_PRESENT/);
  assert.match(same, /F-1 \(`\/src\/Main\.java:1`\): ALREADY_PRESENT/);
  assert.equal(f.azure.state.threads.length, 2, 'The quick comments stay; nothing is reposted or relabelled.');
  // 2. Another defect on the same anchor has ordinal 1: a new inline comment and a new summary.
  const g = await fixture(t, { settings: quickSettings });
  await g.command('pr-quick');
  await g.command('pr-comment', '--publish');
  await g.command('pr-review');
  const more = await g.command('pr-comment', '--publish');
  assert.match(more, /F-1 \(`\/src\/Main\.java:1`\): ALREADY_PRESENT/);
  assert.match(more, /F-2 \(`\/src\/Main\.java:1`\): VERIFIED/);
  assert.match(more, /PR summary: VERIFIED/);
  assert.equal(g.azure.state.threads.length, 4);
});

test('a correction turn that fails leaves the answer before it standing where it was usable; so does a follow-up that overflows on a one-file shard', async t => {
  // One pass over one file: its answer has one finding that passes and one without a location. The correction turn fails.
  const f = await fixture(t, { settings: quickSettings, answer(input) {
    if (input.role !== 'azpr-quick-reviewer') return undefined;
    if (input.turn) return { $provider: 401 };
    return unplacedAnswer(input);
  } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  assert.match(receipt, /\n- azpr-quick-reviewer: COMPLETE; session=[^;\n]+; model=fixture\/quick-reviewer; repair-turns=1;[^\n]*repair=failed:permanent\n/);
  assert.equal(f.sessionsFor('azpr-quick-reviewer').length, 1, 'No new session: the answer before the failed turn is the review.');
  const saved = await savedReview(f, reviewId(receipt));
  assert.deepEqual(saved.final.dispositions.map(row => [row.id, row.status]), [['F-1', 'REPORTED'], ['F-2', 'NEEDS_INFO']]);
  assert.match(saved.final.dispositions[1].reason, /^The finding is missing location after the correction turns\./);
  const [stage] = await stageRecords(receipt);
  assert.deepEqual([stage.repairFailure.turn, stage.repairFailure.failureClass], [1, 'permanent']);
  // An answer that was not usable is not kept: the review has no result, as before.
  const g = await fixture(t, { settings: quickSettings, answer: input => input.role !== 'azpr-quick-reviewer' ? undefined : input.turn ? { $provider: 401 } : 'Prose only.' });
  assert.match(await g.command('pr-quick'), /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\n/);
  // A follow-up whose context overflows on a shard of one file: the shard cannot be split, so the answer it followed stands.
  const h = await fixture(t, { settings: quickSettings,
    async during({ role, turn, compact }) { if (role === 'azpr-quick-reviewer' && turn === 1) await compact(); },
    answer: input => input.role === 'azpr-quick-reviewer' ? partialAnswer(input.packet, [ownFinding(input, input.packet.assignment.files[0])]) : undefined });
  const partial = await h.command('pr-quick');
  assert.match(partial, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage incomplete; verification none\n/);
  assert.match(partial, /\n- azpr-quick-reviewer: PARTIAL; [^\n]*follow-up=failed:overflow\n/);
  assert.equal(h.sessionsFor('azpr-quick-reviewer').length, 1, 'No split and no new session.');
  assert.deepEqual((await savedReview(h, reviewId(partial))).final.dispositions.map(row => [row.id, row.status]), [['F-1', 'REPORTED']]);
});

test('the latest usable answer stands: a correction after a follow-up keeps the follow-up\'s, and a correction that is not usable keeps the one it corrected', async t => {
  // The first answer reviewed /a.ts and named unfinished work. Its follow-up reviewed both files, with a finding in
  // each and one without a place; the correction turn for that one fails. The follow-up's answer stands, and the
  // receipt names the correction turn as the one that failed, not the follow-up.
  const f = await fixture(t, { files: ['/a.ts', '/b.ts'], settings: quickSettings, answer(input) {
    if (input.role !== 'azpr-quick-reviewer') return undefined;
    if (input.turn === 0) return { ...partialAnswer(input.packet, [ownFinding(input, '/a.ts')], ['/b.ts was not read yet.']), coverage: { files: ['/a.ts'], gaps: ['/b.ts was not read yet.'] } };
    if (input.turn > 1) return { $provider: 401 };
    const { location: _missing, ...unplaced } = ownFinding(input, '/a.ts', 'medium', 3);
    return completeAnswer(input.packet, [ownFinding(input, '/a.ts'), ownFinding(input, '/b.ts', 'high', 2), { ...unplaced, summary: 'A defect without a place' }]);
  } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  assert.match(receipt, /\n- azpr-quick-reviewer: COMPLETE; [^\n]*repair-turns=1;[^\n]*follow-up=completed; repair=failed:permanent\n/);
  assert.deepEqual([f.sessionsFor('azpr-quick-reviewer').length, f.sessionsFor('azpr-quick-reviewer')[0].turns], [1, 3]);
  const saved = await savedReview(f, reviewId(receipt));
  assert.deepEqual(saved.final.dispositions.map(row => [row.id, row.status, (row.finding ?? row.partialFinding).location ?? '']),
    [['F-1', 'REPORTED', 'head:/a.ts:1'], ['F-2', 'REPORTED', 'head:/b.ts:1'], ['F-3', 'NEEDS_INFO', '']]);
  const [stage] = await stageRecords(receipt);
  assert.deepEqual([stage.followUp.outcome, stage.repairFailure.turn, stage.repairFailure.failureClass], ['completed', 2, 'permanent']);

  // Prose in both correction turns of a usable answer: the answer they corrected stands, its unrepaired item degraded.
  const g = await fixture(t, { settings: quickSettings, answer(input) {
    if (input.role !== 'azpr-quick-reviewer') return undefined;
    if (input.turn) return 'I fixed the location.';
    return unplacedAnswer(input);
  } });
  const prose = await g.command('pr-quick');
  assert.match(prose, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  assert.match(prose, /\n- azpr-quick-reviewer: COMPLETE; [^\n]*repair-turns=2;[^\n]*repair=failed:unusable\n/);
  assert.deepEqual((await savedReview(g, reviewId(prose))).final.dispositions.map(row => [row.id, row.status]), [['F-1', 'REPORTED'], ['F-2', 'NEEDS_INFO']]);
  const [corrected] = await stageRecords(prose);
  assert.deepEqual([corrected.repairFailure.turn, corrected.repairFailure.failureClass, corrected.result.report], [2, 'unusable', 'REVIEW_REPORT']);

  // A follow-up that answered prose, and whose correction turn then failed: the answer it followed stands, and the
  // receipt says what became of each, the follow-up's answer and the correction turn.
  const h = await fixture(t, { settings: quickSettings, answer(input) {
    if (input.role !== 'azpr-quick-reviewer') return undefined;
    return input.turn === 0 ? partialAnswer(input.packet, [ownFinding(input, input.packet.assignment.files[0])]) : input.turn === 1 ? 'Still reading the callers.' : { $provider: 401 };
  } });
  const both = await h.command('pr-quick');
  assert.match(both, /\n- azpr-quick-reviewer: PARTIAL; [^\n]*repair-turns=1;[^\n]*follow-up=unusable; repair=failed:permanent\n/);
  const [followed] = await stageRecords(both);
  assert.deepEqual([followed.followUp.outcome, followed.repairFailure.turn, followed.repairFailure.failureClass, followed.result.report], ['unusable', 2, 'permanent', 'Stopped early.']);
});

test('every stage keeps its usable items when a correction turn fails: ratings, merges and planned comments', async t => {
  // The rating rates F-1 low and gives F-2 no level it knows; its correction turn fails. F-1's rating stands, and F-2
  // keeps its reviewer's level.
  const f = await fixture(t, { files: ['/a.ts', '/b.ts'], settings: quickSettings, answer(input) {
    if (ROLES[input.role].format === 'rating') return input.turn ? { $provider: 401 }
      : { status: 'COMPLETE', report: '', ratings: [{ id: 'F-1', severity: 'low', reason: 'Minor.' }, { id: 'F-2', severity: 'critical', reason: 'Bad.' }] };
    return findingPerFile(['/a.ts', '/b.ts'])(input);
  } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /\n- azpr-quick-rating: COMPLETE; [^\n]*repair-turns=1;[^\n]*repair=failed:permanent\n/);
  const rated = (await savedReview(f, reviewId(receipt))).final.dispositions;
  assert.deepEqual(rated.map(row => [row.id, row.finding.severity, row.reviewerSeverity]), [['F-1', 'low', 'high'], ['F-2', 'high', 'high']]);

  // The duplicate check merges F-2 into F-1 and names a finding it was not given; its correction turn fails. The
  // valid merge stands.
  const g = await fixture(t, { answer(input) {
    if (ROLES[input.role].format !== 'dedupe') return undefined;
    const [first, second] = input.packet.assignment.findingIds;
    return input.turn ? { $provider: 401 } : { status: 'COMPLETE', report: '', merged: [{ id: second, mergedInto: first, reason: 'Same defect.' }, { id: 'X-9', mergedInto: first, reason: 'Unknown.' }] };
  } });
  const merged = await g.command('pr-review');
  assert.match(merged, /\n- azpr-review-dedupe[^\n]*: COMPLETE; [^\n]*repair-turns=1;[^\n]*repair=failed:permanent\n/);
  const kept = (await savedReview(g, reviewId(merged))).final;
  assert.deepEqual([kept.dispositions.map(row => `${row.id}:${row.status}${row.mergedInto ? `>${row.mergedInto}` : ''}`), kept.method.duplicateCheck],
    [['F-1:REPORTED', 'F-2:MERGED>F-1'], { groups: 1, failed: 0, merged: 1, refused: 0 }]);

  // A planning page with one comment whose anchor is not in the file: its correction turn fails, and the page's
  // valid comment is planned.
  const h = await fixture(t, { files: ['/a.ts', '/b.ts'], settings: quickSettings, answer(input) {
    if (input.role !== 'azpr-quick-comment-plan') return findingPerFile(['/a.ts', '/b.ts'])(input);
    if (input.turn) return { $provider: 401 };
    const page = defaultAnswer(input);
    return { ...page, comments: page.comments.map((comment, index) => index ? { ...comment, anchor: 'text that is nowhere in the file' } : comment) };
  } });
  await h.command('pr-quick');
  const plan = await h.command('pr-comment', '');
  const [planner] = (await stageRecords(plan)).filter(stage => stage.role === 'azpr-quick-comment-plan');
  assert.deepEqual([planner.repairs.length, planner.repairFailure.failureClass], [1, 'permanent']);
  assert.match(plan, /^\[AZPR [a-f0-9]{8}\] PREVIEW; source review=/);
  assert.match(plan, /\nInline comments prepared: 1\n\n### F-1 — `\/a\.ts:1-1`\n/);
  assert.match(plan, /\n- F-2: No inline comment: the anchor text was not found in the HEAD source;/);
});

test('sessions an earlier process created, and sessions of the roles of 0.4.x, run nothing without a grant', async t => {
  const f = await fixture(t);
  const id = reviewId(await f.command());
  await f.cleanup();
  const store = await createReviewStore({ root: join(f.directory, 'state') });
  const saved = (await store.load()).find(review => review.id === id);
  const [kept] = [...saved.reportSessions];
  await store.save(savedBy04(saved, 'aaaa0011', 'verified'));
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  const model = { providerID: 'fixture', id: 'review-a' };
  // The session a saved review keeps, whatever role it ran, and any session of a retired role.
  for (const [sessionID, agent] of [[kept, 'azpr-review-rating'], [kept, 'azpr-review-verifier'], ['ses_elsewhere', 'azpr-review-verifier'], ['ses_elsewhere', 'azpr-deep-functional']]) {
    await assert.rejects(g.emit('session', 'context', { sessionID, agent, model, tools: { azpr_read_file: {} }, system: [] }), /No active command-scoped reviewer authorization/, `${sessionID} ${agent}`);
    for (const kind of ['primary', 'title', 'compaction']) {
      await assert.rejects(g.emit('session', 'model.request', { sessionID, agent, model, kind }), /No active command-scoped reviewer authorization/, `${sessionID} ${agent} ${kind}`);
    }
  }
  await assert.rejects(g.emit('session', 'prompt', { sessionID: kept, prompt: { text: 'Explain this finding.' } }), /Only the exact plugin-started reviewer input is authorized/);
  // A tool call in such a session, whatever agent the host names, runs nothing either: not even a native tool.
  for (const [sessionID, agent] of [[kept, 'build'], ['ses_elsewhere', 'azpr-review-verifier']]) {
    await assert.rejects(g.emit('tool', 'execute.before', { sessionID, agent, messageID: 'msg_tool', id: 'call_restored', tool: 'read', input: {} }), /Review tool authorization expired/, `${sessionID} ${agent}`);
  }
  await g.emit('tool', 'execute.before', { sessionID: 'ordinary', agent: 'build', messageID: 'msg_tool', id: 'call_ordinary', tool: 'read', input: {} });
  // An ordinary session runs as it always did; AZPR only takes its own tools out of it.
  const ordinary = await g.emit('session', 'context', { sessionID: 'ordinary', agent: 'build', model, tools: { azpr_read_file: {}, read: {} }, system: [] });
  assert.deepEqual(Object.keys(ordinary.tools), ['read']);
  await g.emit('session', 'model.request', { sessionID: 'ordinary', agent: 'build', model, kind: 'title' });
  await g.emit('session', 'prompt', { sessionID: 'ordinary', prompt: { text: 'Hello.' } });
});

test('a saved preview of a review whose method this version does not know is shown, never offered for posting', async t => {
  const f = await fixture(t, { files: ['/src/B.java', '/src/A.java', '/src/C.java'] });
  const id = reviewId(await f.command());
  assert.match(await f.command('pr-comment', id), /\] PREVIEW; source review=/);
  await f.cleanup();
  const store = await createReviewStore({ root: join(f.directory, 'state') });
  const saved = (await store.load()).find(review => review.id === id);
  assert.ok(saved.plan, 'The review has a saved preview.');
  // Its tool observations were saved in the order of their content, not of the moment each read finished.
  const keys = saved.toolText.map(observation => observation.key);
  assert.ok(keys.length > 1 && keys.every((key, index) => index === 0 || keys[index - 1] < key), 'Observations are in content order.');
  await store.save({ ...saved, id: 'aaaa0012', completedAt: new Date().toISOString(), method: { ...saved.method, kind: 'voting' } });
  const g = await fixture(t, { directory: f.directory, azure: f.azure, files: ['/src/B.java', '/src/A.java', '/src/C.java'] });
  const shown = await g.command('pr-comment', 'aaaa0012 --show');
  assert.match(shown, /^\[AZPR\] Saved preview of review aaaa0012[^\n]*\nThis review does not say how its findings were produced in a way this version knows, so it cannot be posted; run a new review\.\n/);
  assert.doesNotMatch(shown, /--publish/);
  assert.equal(g.notices.findLast(notice => notice.text === shown).metadata?.azpr?.next, undefined, 'No step is offered.');
  await assert.rejects(g.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: 'aaaa0012 --publish' } }), /does not say how its findings were produced in a way this version knows/);
  // Without a saved preview it names no command that would refuse it: it says that only a new review helps.
  await store.save({ ...saved, id: 'aaaa0013', completedAt: new Date().toISOString(), plan: null, method: { ...saved.method, kind: 'voting' } });
  const h = await fixture(t, { directory: f.directory, azure: f.azure, files: ['/src/B.java', '/src/A.java', '/src/C.java'] });
  const empty = await h.command('pr-comment', 'aaaa0013 --show');
  assert.equal(empty, '[AZPR] Review aaaa0013 has no saved preview, and it does not say how its findings were produced in a way this version knows, so it cannot be planned or posted; run a new review.');
  assert.equal(h.notices.findLast(notice => notice.text === empty).metadata?.azpr?.next, undefined, 'No step is offered.');
});

test('a review whose mode has no models any more offers neither planning nor adjusting; its saved preview can still be posted', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], settings: quickSettings });
  const planned = reviewId(await f.command('pr-quick'));
  assert.match(await f.command('pr-comment', planned), /\] PREVIEW; source review=/);
  const bare = reviewId(await f.command('pr-quick'));
  await f.cleanup();
  // After a restart /pr-quick has no model: nothing can plan the comments of a /pr-quick review.
  const g = await fixture(t, { directory: f.directory, azure: f.azure, files: ['/src/Main.java'] });
  const empty = await g.command('pr-comment', `${bare} --show`);
  assert.equal(empty, `[AZPR] Review ${bare} has no saved preview, and models.quick.reviewers names no model to plan its comments with. Name one there (its first entry plans the comments) and restart the OpenCode service; /pr-comment ${bare} then plans one.`);
  assert.equal(g.notices.findLast(notice => notice.text === empty).metadata?.azpr?.next, undefined);
  const shown = await g.command('pr-comment', `${planned} --show`);
  assert.match(shown, new RegExp(`^\\[AZPR\\] Saved preview of review ${planned}[^\\n]*\\nNothing was posted\\. To post this exact preview: /pr-comment ${planned} --publish\\n`));
  const next = g.notices.findLast(notice => notice.text === shown).metadata?.azpr?.next;
  assert.deepEqual([next.plan, next.adjust, next.publish], [false, false, true], 'Posting is offered; what needs a model is not.');
  for (const text of [planned, `${planned} --exclude F-1`]) await assert.rejects(g.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text } }),
    new RegExp(`Review ${planned} is a /pr-quick review, and models\\.quick\\.reviewers names no model to plan its comments with\\. Name one there \\(its first entry plans the comments\\) and restart the OpenCode service, or post the saved preview with /pr-comment ${planned} --publish\\.$`));
  assert.match(await g.command('pr-comment', `${planned} --publish`), new RegExp(`\\] POSTED; source review=${planned}\\n`));
  assert.equal(g.prompts().length, 0, 'No model was asked.');
});

test('saved reviews after a restart: a review of this version is commented on, and the reviews that 0.4.x saved are listed and shown but of no known kind', async t => {
  const f = await fixture(t, { settings: quickSettings });
  const quick = reviewId(await f.command('pr-quick'));
  const current = reviewId(await f.command('pr-review'));
  const deep = reviewId(await f.command('pr-deep'));
  assert.match(await f.command('pr-comment', current), /\] PREVIEW; source review=/);
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: quickSettings });
  const preview = await g.command('pr-comment', quick);
  assert.match(preview, /\] PREVIEW; source review=/);
  assert.match(preview, /Review method: findings checked by their reviewer against the source, no separate verification\. Models: `fixture\/quick-reviewer`\n/);
  await g.cleanup();
  // Records as 0.4.x saved them (a verified review with the `verification` field 0.4.6 wrote, one older than that
  // field, a quick review), one of them with a saved preview, and one that names a method this version does not know.
  const store = await createReviewStore({ root: join(f.directory, 'state') });
  const loaded = await store.load();
  const saved = id => loaded.find(review => review.id === id);
  // What a review recorded of its passes' files is read back as it was saved: every pass of each mode, and no gap.
  assert.deepEqual([quick, current, deep].map(id => saved(id).final.fileCoverage), [
    { passes: [{ pass: 1, files: ['/src/Main.java'] }], gaps: [] },
    { passes: [{ pass: 1, files: ['/src/Main.java'] }, { pass: 2, files: ['/src/Main.java'] }], gaps: [] },
    { passes: [{ pass: 1, files: ['/src/Main.java'] }, { pass: 2, files: ['/src/Main.java'] }], gaps: [] }]);
  const withoutVerification = ({ verification: _field, ...rest }) => rest;
  await store.save(savedBy04(saved(current), 'aaaa0001', 'verified'));
  await store.save(savedBy04(saved(quick), 'aaaa0002', 'quick'));
  await store.save(withoutVerification(savedBy04(saved(current), 'aaaa0003', 'verified')));
  await store.save({ ...saved(current), id: 'aaaa0005', completedAt: new Date().toISOString(), method: { ...saved(current).method, version: 2 } });
  await store.save({ ...savedBy04(saved(deep), 'aaaa0006', 'verified'), plan: saved(current).plan });
  // What 0.5.0 to 0.6.1 could save with such a review: a person's adjustments without a preview planned since,
  // and adjustments with a preview whose publication had started.
  await store.save({ ...savedBy04(saved(quick), 'aaaa0007', 'quick'), adjustments: { excluded: [], severity: { 'Q-1': 'low' } } });
  await store.save({ ...savedBy04(saved(deep), 'aaaa0008', 'verified'), plan: saved(current).plan, adjustments: { excluded: ['R-9'], severity: { 'F-1': 'low' } },
    publication: new Map([['m1', { state: 'POSTED' }]]) });
  const legacy = ['aaaa0001', 'aaaa0002', 'aaaa0003', 'aaaa0006', 'aaaa0007', 'aaaa0008'];
  assert.deepEqual((await store.load()).filter(review => legacy.includes(review.id)).map(review => [review.id, Object.hasOwn(review, 'method'), review.verification ?? null]).sort(),
    [['aaaa0001', false, 'independent'], ['aaaa0002', false, 'none'], ['aaaa0003', false, null], ['aaaa0006', false, 'independent'], ['aaaa0007', false, 'none'], ['aaaa0008', false, 'independent']]);
  const h = await fixture(t, { directory: f.directory, azure: f.azure, settings: quickSettings });
  const planners = () => h.calls.filter(call => call.kind === 'create').map(call => call.agent);
  const refuse = (text, pattern) => assert.rejects(h.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text } }), pattern);

  // The reviews of 0.4.x are listed like any other, with their mode and without a word that is not there.
  const listed = await h.command('pr-comment', '--list');
  for (const [id, mode, state] of [['aaaa0001', 'pr-review', 'no preview yet'], ['aaaa0002', 'pr-quick', 'no preview yet'], ['aaaa0003', 'pr-review', 'no preview yet'],
    ['aaaa0005', 'pr-review', 'preview saved'], ['aaaa0006', 'pr-deep', 'preview saved']]) {
    assert.match(listed, new RegExp(`\\n- review ${id} \\(/${mode}\\) of PR #123 in proj/repo; [^\\n]*${state}`), id);
  }
  assert.doesNotMatch(listed, /undefined|null|NaN/);
  // --show shows what there is and says that only a new review helps; it offers no step.
  for (const id of ['aaaa0001', 'aaaa0002', 'aaaa0003']) {
    const shown = await h.command('pr-comment', `${id} --show`);
    assert.equal(shown, `[AZPR] Review ${id} has no saved preview, and it does not say how its findings were produced in a way this version knows, so it cannot be planned or posted; run a new review.`);
    assert.equal(h.notices.findLast(notice => notice.text === shown).metadata?.azpr?.next, undefined, id);
  }
  const shown = await h.command('pr-comment', 'aaaa0006 --show');
  assert.match(shown, /^\[AZPR\] Saved preview of review aaaa0006[^\n]*\nThis review does not say how its findings were produced in a way this version knows, so it cannot be posted; run a new review\.\n/);
  assert.doesNotMatch(shown, /undefined|--publish/);
  assert.equal(h.notices.findLast(notice => notice.text === shown).metadata?.azpr?.next, undefined);
  // A saved preview that a person adjusted says what they set, without a level before it that this version
  // cannot name; and it offers no step either.
  const adjusted = await h.command('pr-comment', 'aaaa0008 --show');
  assert.match(adjusted, /\nAdjusted by a person after the preview \(not stated on the PR\):\n- Excluded from publication: R-9\n- F-1: severity set to low\n/);
  assert.doesNotMatch(adjusted, /undefined|--publish/);
  assert.equal(h.notices.findLast(notice => notice.text === adjusted).metadata?.azpr?.next, undefined);
  // Planning, adjusting and posting are refused with that wording, which does not send a person to plan again:
  // also where the review was adjusted and has no preview since, or its publication had started, which would
  // otherwise word the answer and advise a step that is refused in turn. No model is asked and nothing is written to
  // Azure DevOps (the review a person named still becomes the conversation's current one, which is saved).
  for (const id of [...legacy, 'aaaa0005']) {
    for (const text of [id, `${id} --exclude F-1`, `${id} --severity F-1=low`, `${id} --publish`]) {
      await refuse(text, new RegExp(`^Error: \\[AZPR\\] Review ${id} does not say how its findings were produced in a way this version knows; run a new review before commenting\\.$`));
    }
  }
  assert.deepEqual([planners(), h.prompts().length, h.azure.callsTo('createThread').length], [[], 0, 0]);

  // A review of this version: the ordinary planner, and the line that names its method.
  const fresh = await h.command('pr-comment', current);
  assert.match(fresh, /\n🤖 AI-generated review; not human review or approval\. Review method: findings checked by their reviewer against the source, no separate verification\. Models: `fixture\/review-a`, `fixture\/review-b`\n/);
  assert.deepEqual(planners(), ['azpr-review-comment-plan']);
  assert.match(h.agents.get('azpr-review-comment-plan').system, /come from this review's reviewers/);
  assert.equal(h.agents.has('azpr-review-comment-plan-verified'), false, 'No planner for a review of 0.4.x is registered.');
});

test('a comment run that only posts a saved preview checks no model; one that plans checks the first reviewer model alone', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const list = f.context.model.list;
  const readiness = async receipt => JSON.parse(await readFile(join(/Private debug directory: ([^\n]+)/.exec(receipt)[1], 'readiness.json'), 'utf8'));
  // The host no longer offers the second pass's model: a review needs it, comment planning does not.
  f.context.model.list = async () => ({ data: (await list()).data.filter(model => model.id !== 'review-b') });
  assert.match(await f.command(), /\] INCOMPLETE; verification none\nReason \(workflow\): \[AZPR\] The selected review\.reviewers\[1\] model \(fixture\/review-b\) is unavailable in the host catalog\. No fallback was selected\./);
  const preview = await f.command('pr-comment', review);
  assert.match(preview, /\] PREVIEW; source review=/);
  assert.deepEqual((await readiness(preview)).checkedModelSlots, ['reviewers[0]']);
  // The host offers no model at all: the saved preview is posted all the same, and no model was looked up for it.
  f.context.model.list = async () => ({ data: [] });
  const prompts = f.prompts().length;
  const posted = await f.command('pr-comment', `${review} --publish`);
  assert.match(posted, /\] POSTED; source review=/);
  assert.equal(f.prompts().length, prompts);
  assert.deepEqual([(await readiness(posted)).checkedModelSlots, (await readiness(posted)).modelProblems], [[], []]);
  assert.equal(f.azure.state.threads.length, 3);
  // Planning again needs the planner's model, and its failure leaves the saved preview as it was.
  const refused = await f.command('pr-comment', review);
  assert.match(refused, /\] INCOMPLETE; source review=[^\n]*\n[\s\S]*Reason: \[AZPR\] The selected review\.reviewers\[0\] model \(fixture\/review-a\) is unavailable in the host catalog\. No fallback was selected\./);
  assert.match(await f.command('pr-comment', `${review} --show`), /^\[AZPR\] Saved preview of review /);
  // Its next step is the command that was typed, never the one that posts: that would be the earlier preview.
  assert.ok(refused.includes(`\nThe review is kept. Fix the cause, then run /pr-comment ${review} again; comments that already exist are skipped.\n`), refused);
  assert.doesNotMatch(refused, /--publish/);
  // After a restart, with a catalog that cannot be read at all: posting the saved preview again looks up neither the
  // catalog nor the private agents, since it starts no private session, and finds every comment on the PR.
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure: f.azure, files: ['/src/Main.java'] });
  let catalog = 0, agentLookups = 0;
  g.context.model.list = async () => { catalog++; throw new Error('catalog unavailable'); };
  const get = g.context.agent.get;
  g.context.agent.get = async input => { agentLookups++; return get(input); };
  const again = await g.command('pr-comment', `${review} --publish`);
  assert.match(again, new RegExp(`\\] POSTED; source review=${review}\\n`));
  assert.match(again, /\nPublication \(ALREADY_PRESENT=3\):\n/);
  assert.deepEqual([catalog, agentLookups, g.prompts().length], [0, 0, 0]);
  assert.deepEqual([(await readiness(again)).checkedModelSlots, (await readiness(again)).modelProblems], [[], []]);
});

test('one defect that two shards reported is one finding once the duplicate check merged it; what the check keeps apart, the planner is not asked to combine', async t => {
  const f = await duplicateFixture(t, { dedupe: ({ packet }) => ({ status: 'COMPLETE', merged: [{ id: packet.assignment.findingIds[1], mergedInto: packet.assignment.findingIds[0], reason: 'Same root cause and correction.' }], report: '' }) });
  assert.match(await f.command('pr-quick'), /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  // With one pass the two sessions are the two shards: their findings in one file go to the duplicate check.
  const [checker] = f.sessionsFor('azpr-quick-dedupe');
  assert.deepEqual(checker.packet.assignment.findings.map(item => [item.id, item.session]), [['F-1', '1/2'], ['F-2', '2/2']]);
  const [saved] = await savedReviews(f);
  assert.deepEqual(saved.final.dispositions.map(d => `${d.id}:${d.status}:${d.shard}`), ['F-1:REPORTED:1/2', 'F-2:MERGED:2/2']);
  assert.deepEqual([saved.final.dispositions[0].sessions, saved.final.dispositions[1].mergedInto], [['1/2', '2/2'], 'F-1']);
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /Inline comments prepared: 1\n/);
  assert.match(preview, /high: 1 · medium: 0 · low: 0/);
  assert.match(await f.command('pr-comment', '--publish'), /F-1 \(`\/src\/A\.java:1`\): VERIFIED/);
  assert.equal(f.azure.state.threads.length, 2, 'One summary and one inline comment.');

  // The check found no duplicate: the two findings stay two, each with its comment, and the planner of a review of
  // this version gets no candidates for a combination.
  const g = await duplicateFixture(t);
  assert.match(await g.command('pr-quick'), /\] COMPLETE; coverage complete/);
  assert.deepEqual((await savedReviews(g))[0].final.dispositions.map(d => `${d.id}:${d.status}:${d.shard}`), ['F-1:REPORTED:1/2', 'F-2:REPORTED:2/2'], 'Both findings stay in the review.');
  const apart = await g.command('pr-comment', '');
  assert.equal(Object.hasOwn(g.sessionsFor('azpr-quick-comment-plan')[0].packet, 'mergeCandidates'), false);
  assert.match(apart, /Inline comments prepared: 2\n/);
  assert.match(apart, /high: 2 · medium: 0 · low: 0/);
});

test('--preview after the PR URL previews the comments of a COMPLETE review in a run of its own; nothing is posted', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const receipt = await f.command('pr-review', `${f.azure.prUrl()} --preview focus on state`);
  const review = reviewId(receipt);
  assert.match(f.notices.find(n => n.text.startsWith(`[AZPR ${review}] STARTED`)).text,
    /STARTED \/pr-review \(2 passes: fixture\/review-a, fixture\/review-b\)\. Work continues [^\n]*conversation\. After a COMPLETE review it previews the comments automatically \(--preview\); nothing is posted\. Stop with/);
  assert.match(receipt, COMPLETE);
  assert.match(receipt, /## PR comments\n\n\*\*Automatic preview\*\* \(`--preview`\): AZPR now plans a comment preview/);
  assert.equal(f.sessionsFor('azpr-review-reviewer')[0].packet.userContext, 'focus on state', 'The flag is not part of the context.');
  const step = await commentStep(f, receipt);
  assert.notEqual(step.run, review, 'The comment step is a run of its own.');
  assert.match(step.started, new RegExp(`STARTED /pr-comment \\(automatic preview after review ${review} completed; --preview\\)\\. Work continues .* Stop with /pr-stop ${step.run}\\.$`));
  assert.match(step.receipt, new RegExp(`^\\[AZPR ${step.run}\\] PREVIEW; source review=${review}\\nActed on [^\\n]+\\nStarted automatically after review ${review} completed \\(--preview\\)\\.\\n`));
  assert.match(step.receipt, /Inline comments prepared: 2/);
  assert.doesNotMatch(step.receipt, /held back/);
  assert.equal(f.azure.callsTo('createThread').length, 0, 'Nothing was posted.');
  const result = JSON.parse(await readFile(join(/Private debug directory: ([^\n]+)/.exec(step.receipt)[1], 'result.json'), 'utf8'));
  assert.deepEqual(result.automatic, { mode: 'preview', source: '--preview', sourceReview: review, heldBack: [] });
  // /pr-comment --publish posts exactly that preview without planning again.
  const before = f.prompts().length;
  assert.match(await f.command('pr-comment', `${review} --publish`), /\] POSTED/);
  assert.equal(f.prompts().length, before);
  assert.equal(f.azure.state.threads.length, 3);
});

test('by default a COMPLETE review is followed by a comment preview, which posts nothing; --no-comment reviews only', async t => {
  // Settings that do not name afterReview, as /pr-setup writes them.
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { delete s.afterReview; } });
  assert.match(await f.command('pr-check'), /\| Automatic comments \| ok \| afterReview: review preview, deep preview, quick preview\. A flag right after the PR URL/);
  const receipt = await f.command();
  const review = reviewId(receipt);
  assert.match(f.notices.find(n => n.text.startsWith(`[AZPR ${review}] STARTED`)).text, /After a COMPLETE review it previews the comments automatically \(afterReview\.review: preview\); nothing is posted\./);
  assert.match(receipt, /## PR comments\n\n\*\*Automatic preview\*\* \(`afterReview\.review: preview`\)/);
  const step = await commentStep(f, receipt);
  assert.match(step.receipt, new RegExp(`\\] PREVIEW; source review=${review}\\nActed on [^\\n]+\\nStarted automatically after review ${review} completed \\(afterReview\\.review: preview\\)\\.\\n`));
  assert.match(step.receipt, /\nNext \(no review ID is needed while/);
  assert.equal(f.azure.callsTo('createThread').length, 0, 'A preview posts nothing.');
  // The preview is the saved one: publishing it needs neither an ID nor another planning run.
  const prompts = f.prompts().length;
  assert.match(await f.command('pr-comment', '--publish'), new RegExp(`\\] POSTED; source review=${review}\\n`));
  assert.equal(f.prompts().length, prompts);
  // --no-comment keeps a review a review.
  const g = await fixture(t, { files: ['/src/Main.java'], settings: s => { delete s.afterReview; } });
  assert.match(await g.command('pr-review', `${g.azure.prUrl()} --no-comment`), /Automatic comments are off for this review \(`--no-comment`\)/);
  await noCommentStep(g);
});

test('afterReview publish posts after a COMPLETE review and reads the comments back; a flag overrides the setting for one run', async t => {
  const f = await fixture(t, { settings: s => { s.afterReview = { review: 'publish' }; } });
  const receipt = await f.command();
  const review = reviewId(receipt);
  assert.match(f.notices.find(n => n.text.startsWith(`[AZPR ${review}] STARTED`)).text,
    /After a COMPLETE review it plans the comments and posts them automatically as the PAT owner \(afterReview\.review: publish\); a comment that a safeguard holds back waits for a person\./);
  assert.match(receipt, /\*\*Automatic publication\*\* \(`afterReview\.review: publish`\)/);
  const step = await commentStep(f, receipt);
  assert.match(step.started, /STARTED \/pr-comment \(automatic publication after review [a-f0-9]{8} completed; afterReview\.review: publish\)/);
  assert.match(step.receipt, /\] POSTED; source review=[a-f0-9]{8}\nActed on [^\n]+\nStarted automatically after review [a-f0-9]{8} completed \(afterReview\.review: publish\)\.\n/);
  assert.match(step.receipt, /Publication \(VERIFIED=3\)/);
  assert.equal(f.azure.state.threads.length, 3);
  assert.match(await f.command('pr-comment', `${review} --publish`), /ALREADY_PRESENT/, 'Publishing again is safe.');
  assert.equal(f.azure.state.threads.length, 3);
  // A flag decides for its run only.
  const off = await f.command('pr-review', `${f.azure.prUrl()} --no-comment`, 'other');
  assert.match(off, /Automatic comments are off for this review \(`--no-comment`\)\./);
  await noCommentStep(f, 'other');
  const g = await fixture(t, { settings: s => { s.afterReview = { review: 'publish' }; } });
  const preview = await commentStep(g, await g.command('pr-review', `${g.azure.prUrl()} --preview`));
  assert.match(preview.receipt, /\] PREVIEW; source review=[a-f0-9]{8}\nActed on [^\n]+\nStarted automatically after review [a-f0-9]{8} completed \(--preview\)\.\n/);
  assert.equal(g.azure.callsTo('createThread').length, 0);
  // A setting of none gives the receipt no automatic line and nothing follows.
  const h = await fixture(t);
  assert.doesNotMatch(await h.command(), /Automatic/);
  await noCommentStep(h);
});

test('a review whose PR moved hands on, and automatic publication posts nothing then: one command posts the preview, with no model', async t => {
  const moved = await fixture(t, { settings: s => { s.afterReview = { review: 'publish' }; } });
  moved.azure.state.afterVersions = { head: 'c'.repeat(40) };
  const receipt = await moved.command();
  assert.match(receipt, COMPLETE);
  const step = await commentStep(moved, receipt);
  assert.match(step.receipt, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] PREVIEW; source review=${reviewId(receipt)}\\nActed on [^\\n]+\\nStarted automatically [^\\n]+\\nAutomatic publication posted nothing: the PR's source is not the reviewed commit \\(bbbbbbbbbbbb → cccccccccccc\\)\\. After reading the preview, post it with /pr-comment ${reviewId(receipt)} --publish\\n`));
  // Why nothing was posted opens the document, before the preview that can still be posted.
  assert.match(step.receipt, /<azpr_comment_data>\nNothing was posted: the PR's source is not the reviewed commit \(the review describes bbbbbbbbbbbb; the PR is at cccccccccccc\), and automatic publication posts nothing then\. /);
  assert.equal(moved.azure.callsTo('createThread').length, 0, 'Not even the summary.');
  // The preview that can be posted follows it in the same document, as `--show` shows it.
  const shown = await moved.command('pr-comment', `${reviewId(receipt)} --show`);
  const previewOf = text => /<azpr_comment_data>\n([\s\S]*?)\n<\/azpr_comment_data>/.exec(text)[1];
  assert.ok(previewOf(step.receipt).endsWith(`\n\n${previewOf(shown)}`), 'The hold is followed by the saved preview.');
  // The saved preview is posted by the command the receipt names, without a model: each inline comment where the
  // lines it quotes are now.
  const prompts = moved.prompts().length;
  const posted = await moved.command('pr-comment', `${reviewId(receipt)} --publish`);
  assert.match(posted, /\] POSTED; source review=/);
  assert.match(posted, /<azpr_comment_data>\nThe PR's source is not the reviewed commit: the review describes bbbbbbbbbbbb, and this publication read cccccccccccc\./);
  assert.equal(moved.prompts().length, prompts, 'No model request.');
  assert.equal(moved.azure.callsTo('createThread').length, 3);
});

test('only a COMPLETE review hands on: cancelled reviews make no comments', async t => {
  const { entered, release, pause } = gate(t);
  const f = await fixture(t, { abortTimeoutMs: UNSETTLED_ABORT_MS, async during({ role }) { if (ROLES[role].format === 'initial') { await pause(); } } });
  const running = f.command('pr-review', `${f.azure.prUrl()} --publish`);
  await entered.promise;
  assert.match(await f.command('pr-stop', ''), /cancellation requested/);
  release.resolve();
  assert.match(await running, /\] CANCELLED/);
  await noCommentStep(f);
});

test('an unloading plugin starts nothing after a review: no comment step and no word of one, where the unload comes while the receipt is delivered', async t => {
  // With findings the comment step would follow the receipt; without any, the notice that says it was skipped.
  for (const [name, answer] of [['with findings'], ['without findings', noFindings]]) {
    const hold = holdOnce(input => COMPLETE.test(input.text));
    t.after(() => hold.release());
    const f = await fixture(t, { answer, syntheticDelay: hold.hook });
    hold.armed = true;
    await f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: `${f.azure.prUrl()} --publish` }, delivery: 'steer' });
    assert.equal(await within(hold.waiting.then(() => true)), true, 'The receipt of the COMPLETE review is on its way.');
    const before = [f.sessions.size, f.prompts().length, f.azure.state.calls.length], notices = f.notices.length;
    const unloaded = f.cleanup();
    hold.release();
    // The unload waits for the command, and so for whatever the command starts after its receipt.
    await unloaded;
    const said = f.notices.slice(notices).map(notice => notice.text);
    assert.match(said[0], COMPLETE, name);
    assert.deepEqual(said.slice(1), [], `Nothing follows the receipt of a review ${name} once the plugin unloads.`);
    assert.deepEqual([f.sessions.size, f.prompts().length, f.azure.state.calls.length], before, `No session, model request or Azure DevOps request follows a review ${name} once the plugin unloads.`);
  }
});

test('a review without findings to comment on gets one notice and no planning, model or publication', async t => {
  const f = await fixture(t, { answer: noFindings, settings: s => { quickSettings(s); s.afterReview = { review: 'preview' }; } });
  const receipt = await f.command();
  const prompts = f.prompts().length;
  const step = await commentStep(f, receipt);
  assert.equal(step.skipped, `[AZPR ${reviewId(receipt)}] Automatic preview skipped: the review has no findings to comment on, so nothing was planned or posted and no model was used. /pr-comment ${reviewId(receipt)} still previews a summary-only comment.`);
  assert.equal(f.prompts().length, prompts, 'No model request after the review.');
  const quick = await f.command('pr-quick', `${f.azure.prUrl()} --publish`, 'quick');
  assert.match((await commentStep(f, quick, 'quick')).skipped, /^\[AZPR [a-f0-9]{8}\] Automatic publication skipped: the review has no findings to comment on/);
  await sleep(50);
  assert.ok(![...f.sessions.values()].some(session => /comment-plan$/.test(session.agent)));
  assert.equal(f.azure.callsTo('createThread').length, 0);
  // A manual preview is still possible and shows the summary only.
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW[\s\S]*Inline comments prepared: 0/);
});

test('automatic publication of a review posts its findings with the disclosure of its method, also high-severity ones and with incomplete coverage', async t => {
  const f = await fixture(t, { settings: quickSettings });
  const receipt = await f.command('pr-quick', `${f.azure.prUrl()} --publish`);
  // The receipt says what the findings are and gives no advice to run another mode first: no mode verifies.
  assert.match(receipt, /A REPORTED finding was checked by its reviewer against the source and by the runtime for form and source only; nothing verified it separately/);
  assert.doesNotMatch(receipt, /Verification hint|consider \/pr-review/);
  const step = await commentStep(f, receipt);
  assert.match(step.receipt, new RegExp(`\\] POSTED; source review=${reviewId(receipt)}\\n`));
  assert.doesNotMatch(step.receipt, /held back/);
  const contents = f.azure.state.threads.map(thread => thread.comments[0].content);
  assert.equal(contents.length, 2, 'The summary and the high-severity inline comment are posted.');
  assert.ok(contents.every(content => /AI-generated review; not human review or approval\. Review method: findings checked by their reviewer against the source, no separate verification\. Models: `fixture\/quick-reviewer`/.test(content)), 'Every posted comment names the method.');
  // Incomplete coverage is posted too, and the summary says so; the rating keeps the finding at medium.
  const gap = input => input.role === 'azpr-quick-reviewer' ? partialAnswer(input.packet, [finding('F-1', input.packet.assignment.files[0], 'medium')])
    : ROLES[input.role].format === 'rating' ? { status: 'COMPLETE', ratings: input.packet.assignment.findingIds.map(id => ({ id, severity: 'medium', reason: 'Fixture rating.' })), report: '' } : undefined;
  const h = await fixture(t, { settings: quickSettings, answer: gap });
  const partial = await h.command('pr-quick', `${h.azure.prUrl()} --publish`);
  assert.match(partial, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage incomplete; verification none\n/);
  assert.match((await commentStep(h, partial)).receipt, /\] POSTED; /);
  assert.match(h.azure.state.threads.find(thread => !thread.threadContext).comments[0].content,
    /^🤖 AI-generated review; not human review or approval\. Review method: findings checked by their reviewer against the source, no separate verification; coverage incomplete \(the reviewer reported unfinished checks\)\. Models: `fixture\/quick-reviewer`\n/);
  const inline = h.azure.state.threads.find(thread => thread.threadContext).comments[0].content;
  assert.match(inline, /^🟡 medium: /);
  assert.doesNotMatch(inline, /coverage incomplete/, 'Coverage is the summary\'s statement.');
});

test('automatic publication posts ordinary links and holds back only the comments with a mention, an image, embedded content or a script link', async t => {
  const body = (text, only) => ({ role, packet }) => {
    const plan = defaultAnswer({ role, packet });
    if (ROLES[role].format !== 'comment-plan') return plan;
    return { ...plan, ...(only ? {} : { summary: `${plan.summary} ${text}` }),
      comments: plan.comments.map(c => !only || c.findingId === only ? { ...c, body: `${c.body}\n\n${text}` } : c) };
  };
  // Ordinary links and markup that neither loads content nor runs a script are posted.
  const linked = await fixture(t, { answer: body('See https://learn.microsoft.com/dotnet/api, [ref](//docs.example/a) and `<input name="id">`.') });
  const plain = await commentStep(linked, await linked.command('pr-review', `${linked.azure.prUrl()} --publish`));
  assert.match(plain.receipt, /\] POSTED; /);
  assert.doesNotMatch(plain.receipt, /held back/);
  assert.equal(linked.azure.state.threads.length, 3);
  // One comment with an image waits; the summary and the other comment are posted.
  for (const [text, kind] of [['![trace](https://outside.example/t.png)', 'an image'], ['Ask @<6D6A2A6A-0000-0000-0000-000000000000>.', 'an @mention'],
    ['<img src=x onerror=alert(1)>', 'HTML that embeds content or runs a script'], ['[x](java&#115;cript:alert(1))', 'a script, data or local-file link']]) {
    const f = await fixture(t, { answer: body(text, 'F-1') });
    const receipt = await f.command('pr-review', `${f.azure.prUrl()} --publish`);
    const step = await commentStep(f, receipt);
    assert.match(step.receipt, new RegExp(`\\] POSTED; source review=${reviewId(receipt)}\\nActed on [^\\n]+\\nStarted automatically [^\\n]+\\nAutomatic publication held back 1 item\\(s\\) for a person: the comment for F-1 \\(/src/Main\\.java:1\\) contains ${kind}\\. They are not published; after reading the preview, post them with /pr-comment ${reviewId(receipt)} --publish\\n`), text);
    assert.equal(f.azure.state.threads.length, 2, `${text}: the summary and F-2 are posted, F-1 waits.`);
    const result = JSON.parse(await readFile(join(/Private debug directory: ([^\n]+)/.exec(step.receipt)[1], 'result.json'), 'utf8'));
    assert.equal(result.automatic.heldBack.length, 1);
    // The person posts the held comment; the posted ones are already present.
    const manual = await f.command('pr-comment', `${reviewId(receipt)} --publish`);
    assert.match(manual, /\] POSTED/);
    assert.equal((manual.match(/ALREADY_PRESENT/g) ?? []).length >= 2, true, manual);
    assert.equal(f.azure.state.threads.length, 3, text);
  }
  // When every item is held, nothing is posted.
  const g = await fixture(t, { answer: body('![x](y.png)') });
  const all = await g.command('pr-review', `${g.azure.prUrl()} --publish`);
  assert.match((await commentStep(g, all)).receipt, new RegExp(`\\] PREVIEW; source review=${reviewId(all)}\\nActed on [^\\n]+\\nStarted automatically [^\\n]+\\nAutomatic publication held back every item: the PR summary contains an image; the comment for F-1 \\(/src/Main\\.java:1\\) contains an image; the comment for F-2 \\(/src/Main\\.java:1\\) contains an image\\. Nothing was posted; after reading the preview, post it with /pr-comment ${reviewId(all)} --publish\\n`));
  assert.equal(g.azure.callsTo('createThread').length, 0);
});

test('a repeated automatic publication says that its plan is saved only where a save carried it', async t => {
  let discussed = null, failing = false;
  const f = await fixture(t, { answer({ role, packet }) {
    if (ROLES[role].format !== 'comment-plan' || discussed === null) return undefined;
    // From this answer on, the review's record cannot be written.
    failing = true;
    return { status: 'READY', comments: [], skipped: packet.findings.map(item => ({ findingId: item.id, cause: 'existing-thread', threadId: discussed, reason: `Thread ${discussed} already discusses it.` })) };
  } });
  const restore = replaced(t, fsPromises, 'writeFile', original => async (file, data, ...rest) => {
    if (failing && String(file).startsWith(join(f.stateDirectory, 'reviews'))) throw Object.assign(new Error('Fixture disk error'), { code: 'EIO' });
    return original(file, data, ...rest);
  });
  assert.match((await commentStep(f, await f.command('pr-review', `${f.azure.prUrl()} --publish`))).receipt, /\] POSTED; /);
  discussed = f.azure.state.threads.find(thread => thread.threadContext).id;
  const receipt = await f.command('pr-review', `${f.azure.prUrl()} --publish`);
  const again = (await commentStep(f, receipt)).receipt;
  restore();
  assert.match(again, /\] NOTHING_TO_POST; source review=/);
  assert.doesNotMatch(again, /The plan is saved/);
  assert.match(again, new RegExp(`\\nSave notice: this preview could not be saved: after an OpenCode restart, /pr-comment ${reviewId(receipt)} plans it again\\.\\n`), again);
});

test('automatic publication that finds the PR moved after planning posts nothing, says what it would have held, and offers the preview', async t => {
  let f;
  f = await fixture(t, { answer: ({ role, packet }) => {
    const plan = defaultAnswer({ role, packet });
    if (ROLES[role].format !== 'comment-plan') return plan;
    f.azure.state.head = 'e'.repeat(40);
    return { ...plan, comments: plan.comments.map(c => c.findingId === 'F-1' ? { ...c, body: `${c.body}\n\n![x](y.png)` } : c) };
  } });
  const receipt = await f.command('pr-review', `${f.azure.prUrl()} --publish`);
  const step = await commentStep(f, receipt);
  assert.match(step.receipt, new RegExp(`\\] PREVIEW; source review=${reviewId(receipt)}\\nActed on [^\\n]+\\nStarted automatically [^\\n]+\\nAutomatic publication posted nothing: the PR's source is not the reviewed commit \\(bbbbbbbbbbbb → eeeeeeeeeeee\\)\\. It would have held back 1 item\\(s\\) for a person in any case: the comment for F-1 \\(/src/Main\\.java:1\\) contains an image\\. After reading the preview, post it with /pr-comment ${reviewId(receipt)} --publish\\n`));
  assert.doesNotMatch(step.receipt, /Reason: /);
  assert.equal(f.azure.callsTo('createThread').length, 0);
  // A preview is what the panel offers next: its steps are on the notice.
  const notice = f.notices.find(n => n.text === step.receipt);
  assert.ok(notice.metadata?.azpr?.next, JSON.stringify(notice.metadata));
});

test('a repeated automatic publication of an unchanged PR has nothing new to post; a typed --publish still can', async t => {
  let discussed = null;
  const f = await fixture(t, { answer({ role, packet }) {
    if (ROLES[role].format !== 'comment-plan' || discussed === null) return undefined;
    return { status: 'READY', comments: [], skipped: packet.findings.map(item => ({ findingId: item.id, cause: 'existing-thread', threadId: discussed, reason: `Thread ${discussed} already discusses it.` })) };
  } });
  const first = await commentStep(f, await f.command('pr-review', `${f.azure.prUrl()} --publish`));
  assert.match(first.receipt, /\] POSTED; /);
  assert.equal(f.azure.state.threads.length, 3);
  discussed = f.azure.state.threads.find(thread => thread.threadContext).id;
  const receipt = await f.command('pr-review', `${f.azure.prUrl()} --publish`);
  const again = await commentStep(f, receipt);
  assert.match(again.receipt, new RegExp(`\\] NOTHING_TO_POST; source review=${reviewId(receipt)}\\nActed on [^\\n]+\\nStarted automatically [^\\n]+\\nAutomatic publication found nothing new to post: every finding is already discussed on the PR \\(thread ${discussed}\\)\\. The plan is saved\\.\\n`));
  assert.doesNotMatch(again.receipt, /post it with \/pr-comment/, 'Nothing new needs a follow-up command.');
  assert.equal(f.azure.state.threads.length, 3, 'No second summary was posted.');
  // The person who reads the preview decides: a typed --publish posts the summary.
  assert.match(await f.command('pr-comment', `${reviewId(receipt)} --publish`), /\] POSTED/);
  assert.equal(f.azure.state.threads.length, 4);
});

test('a stop while the review report is delivered keeps the COMPLETE review but starts no comment step, and its receipt names no command for a file left out', async t => {
  const { entered, release } = gate(t);
  const files = ['/a.ts', '/b.ts'], short = input => (input.role === 'azpr-review-reviewer' ? { ...defaultAnswer(input), coverage: { files: ['/a.ts'], gaps: [] } } : undefined);
  const f = await fixture(t, { files, answer: short, async syntheticDelay(input) {
    if (/^# AZPR [a-f0-9]{8} — COMPLETE/.test(input.text)) { entered.resolve(); await within(release.promise, 10000); }
  } });
  const running = f.command('pr-review', `${f.azure.prUrl()} --publish`);
  await entered.promise;
  assert.match(await f.command('pr-stop', ''), /Authorization revoked and cancellation requested/);
  release.resolve();
  const receipt = await running;
  assert.match(receipt, /\] COMPLETE; coverage complete, 1\/2 file\(s\) in every pass; /, 'The finished review stays COMPLETE.');
  assert.match(receipt, /Automatic comments are off for this review \(`stopped: User requested \/pr-stop\.`\)\./);
  assert.doesNotMatch(receipt, /\*\*Automatic publication\*\*/);
  // The report names the file; what the person stopped is not offered again beside it. Whether the PR can be wrapped up
  // is said all the same, and a file that one pass reviewed is not in the way.
  assert.ok(receipt.includes('\n- Reviewed, but not in every pass (1): `/b.ts`\n'), receipt);
  assert.doesNotMatch(receipt, /Coverage notice/);
  assert.match(receipt, /\nWrap-up notice: cannot be wrapped up yet; round 1; commit b{12}\. In the way: 2 high \(F-1, F-2\)\. Not in the way: nothing\. Fix what is in the way and push, then run \/pr-review --since --publish in this conversation\. /);
  await noCommentStep(f);
  assert.equal(f.azure.callsTo('createThread').length, 0, 'Nothing is posted after /pr-stop.');
  // The review is kept: a person can still comment on it.
  assert.match(await f.command('pr-comment', reviewId(receipt)), /\] PREVIEW; source review=/);
});

test('a busy PR or conversation skips the automatic step and names the command to run', async t => {
  const { entered, release, pause } = gate(t);
  let hold = false;
  const f = await fixture(t, { async during({ role }) { if (hold && role === 'azpr-review-comment-plan') { hold = false; await pause(); } } });
  await f.command('pr-review', f.azure.prUrl(), 'origin-b');
  hold = true;
  const manual = f.command('pr-comment', '', 'origin-b');
  await entered.promise;
  // Another conversation reviews the same PR while origin-b's comment command holds the PR.
  const receipt = await f.command('pr-review', `${f.azure.prUrl()} --publish`, 'origin-a');
  const review = reviewId(receipt);
  assert.equal((await commentStep(f, receipt, 'origin-a')).skipped,
    `[AZPR ${review}] Automatic publication skipped: another AZPR command is running in this conversation or on this PR. When it has finished, run /pr-comment ${review}, then /pr-comment ${review} --publish yourself.`);
  release.resolve();
  assert.match(await manual, /\] PREVIEW/);
  assert.equal(f.azure.callsTo('createThread').length, 0);
});

test('/pr-stop cancels an automatic comment step like any run; no preview is kept', async t => {
  const { entered, release } = gate(t);
  const f = await fixture(t, { abortTimeoutMs: UNSETTLED_ABORT_MS, async during({ role }) { if (role === 'azpr-review-comment-plan') { entered.resolve(); await within(release.promise, 10000); } } });
  const receipt = await f.command('pr-review', `${f.azure.prUrl()} --publish`);
  await entered.promise;
  const started = f.notices.find(n => /\] STARTED \/pr-comment /.test(n.text)).text;
  assert.match(await f.command('pr-stop', ''), new RegExp(`\\[AZPR ${reviewId(started)}\\] Authorization revoked and cancellation requested`));
  const step = await commentStep(f, receipt);
  assert.match(step.receipt, /\] CANCELLED; source review=/);
  assert.deepEqual(panelOf(f), [reviewId(started), 'CANCELLED', ['Preview comments', 'Adjust findings…']], 'The panel offers to plan again.');
  release.resolve();
  const saved = JSON.parse(JSON.parse(await readFile(join(f.stateDirectory, 'reviews', `${reviewId(receipt)}.json`), 'utf8')).body);
  assert.equal(saved.plan, null);
  assert.equal(f.azure.callsTo('createThread').length, 0);
});

test('flags belong to the review commands: /pr-check refuses them and unknown options start nothing', async t => {
  const f = await fixture(t, { settings: s => { s.afterReview = { quick: 'preview', review: 'publish' }; } });
  const check = await f.command('pr-check');
  assert.match(check, /\| Automatic comments \| ok \| afterReview: review publish, deep preview, quick preview\. After a COMPLETE \/pr-review, AZPR posts its comments as the PAT owner; a comment a safeguard holds back waits for a person\. A flag right after the PR URL \(--preview, --publish, --no-comment\) sets it for one run\. \|/);
  assert.match(check, /\] READY/);
  const g = await fixture(t);
  assert.match(await g.command('pr-check'), /\| Automatic comments \| ok \| afterReview: review none, deep none, quick none \(no automatic comments\)\. A flag right after the PR URL/);
  const calls = g.azure.state.calls.length;
  await assert.rejects(g.commands.get('pr-check').execute({ sessionID: 'ordinary', prompt: { text: `${g.azure.prUrl()} --preview` } }), /makes no comments and takes no option/);
  for (const text of [`${g.azure.prUrl()} --no-coment`, `${g.azure.prUrl()} --preview --publish`, `--publish ${g.azure.prUrl()}`]) {
    await assert.rejects(g.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text } }), /\[AZPR\] (Unknown option|Use at most one|Put the PR URL first)/, text);
  }
  await assert.rejects(g.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: '' } }), /Usage: \/pr-review <Azure PR URL> \[--since\] \[--preview\|--publish\|--no-comment\] \[your context\]/);
  assert.equal(g.prompts().length, 0);
  assert.equal(g.azure.state.calls.length, calls, 'A refused command makes no Azure DevOps call.');
});

test('terminalPanel: manual travels with every notice, for the terminal panel; the default sends notices as before', async t => {
  // The panel runs in the TUI's process and reads no settings file: the runtime marks its notices instead.
  const f = await fixture(t, { settings: s => { s.terminalPanel = 'manual'; } });
  const receipt = await f.command();
  assert.match(receipt, COMPLETE);
  await f.command('pr-comment', '');
  await f.command('pr-comment', '--show');
  await f.command('pr-check');
  const kinds = ['STARTED /pr-review', 'PROGRESS', 'COMPLETE', '# AZPR', 'STARTED /pr-comment', 'PREVIEW', '[AZPR] Saved preview', 'READY'];
  for (const kind of kinds) assert.ok(f.notices.some(n => n.text.includes(kind)), kind);
  assert.ok(f.notices.length >= kinds.length);
  // A notice that offers a next step also carries it, under the same key: a run's STARTED notice (the run can be
  // stopped), the receipt of a review that no preview follows by itself (afterReview is none in this fixture), a
  // preview, and the saved preview shown again. Every other notice carries only the mark.
  const offers = n => /^\[AZPR [a-f0-9]{8}\] (?:STARTED \/pr-|PREVIEW;|COMPLETE; coverage [^\n]*; verification none\n)|^\[AZPR\] Saved preview /.test(n.text);
  for (const n of f.notices) {
    assert.equal(n.metadata?.azpr?.panel, 'manual', n.text.slice(0, 60));
    assert.deepEqual(Object.keys(n.metadata.azpr).sort(), offers(n) ? ['next', 'panel'] : ['panel'], n.text.slice(0, 60));
  }
  assert.equal(f.notices.filter(offers).length, 6, 'Three runs started (a review, a preview, a check), and three notices offer what follows a review or a preview.');
  // Nothing of it opens the panel; the same texts without the mark do.
  for (const n of f.notices) assert.equal(opensPanel(n.text, n.metadata), false);
  assert.equal(f.notices.filter(n => opensPanel(n.text)).length, 6, 'Two STARTED notices, the receipt of the review, the preview, the saved preview shown again and the table of checks.');
  // The default: no mark, and no metadata at all on a notice that offers nothing, so those requests to the host
  // are the ones earlier versions made.
  const g = await fixture(t);
  await g.command();
  await g.command('pr-comment', '');
  assert.ok(g.notices.length >= 5 && g.notices.every(n => !Object.hasOwn(n, 'metadata') || offers(n)));
  assert.deepEqual(g.notices.filter(n => Object.hasOwn(n, 'metadata')).map(n => [/^\[AZPR [a-f0-9]{8}\] ([A-Z]+)/.exec(n.text)[1], Object.keys(n.metadata.azpr)]),
    [['STARTED', ['next']], ['COMPLETE', ['next']], ['STARTED', ['next']], ['PREVIEW', ['next']]], 'Only the notices that offer a next step carry metadata, and only that.');
  const plain = g.notices.find(n => /\] PROGRESS /.test(n.text));
  assert.deepEqual(Object.keys(plain).sort(), ['delivery', 'description', 'resume', 'sessionID', 'text']);
  assert.equal(g.notices.filter(n => opensPanel(n.text, n.metadata)).length, 4);
});

test('a run says with its STARTED notice that it can be stopped, and the step the terminal panel makes of it stops that run', async t => {
  const { entered, release, pause } = gate(t);
  const f = await fixture(t, { abortTimeoutMs: UNSETTLED_ABORT_MS, async during({ role }) { if (ROLES[role].format === 'initial') { await pause(); } } });
  const running = f.command();
  await entered.promise;
  // What the notice's last sentence says is there as data as well: the ID of the very run it starts.
  const started = f.notices.find(n => /\] STARTED \/pr-review/.test(n.text));
  const run = reviewId(started.text);
  assert.match(started.text, new RegExp(`Stop with /pr-stop ${run}\\.$`));
  assert.deepEqual(started.metadata, { azpr: { next: { stop: run } } });
  // Its progress carries nothing: those notices are sent as before.
  const reported = f.notices.filter(n => /\] PROGRESS /.test(n.text));
  assert.ok(reported.length >= 1 && reported.every(n => !Object.hasOwn(n, 'metadata')));
  // The panel offers one step while the run is under way, whatever progress followed the notice.
  const panel = buildPanel(panelSource(f), 'ordinary');
  assert.deepEqual([panel.status, panel.next.stop, panel.next.command], ['RUNNING', run, 'pr-review']);
  assert.match(panel.next.offer, /^msg_/);
  assert.deepEqual(actionRows(panel.next).map(row => [row.id, row.key, row.label]), [['stop', 's', 'Stop this run…']]);
  const command = stopCommand(panel.next);
  assert.deepEqual(command, { name: 'pr-stop', text: run });
  // From another conversation that command stops nothing: the runtime takes it like a typed one.
  assert.match(await f.command(command.name, command.text, 'another'), /No active review in this conversation/);
  assert.equal(buildPanel(panelSource(f), 'ordinary').status, 'RUNNING');
  // Sent to the conversation, it stops the run. Until the receipt arrives the run is still under way in the panel.
  assert.match(await f.command(command.name, command.text), new RegExp(`^\\[AZPR ${run}\\] Authorization revoked and cancellation requested`));
  assert.deepEqual([buildPanel(panelSource(f), 'ordinary').status, buildPanel(panelSource(f), 'ordinary').next.stop], ['RUNNING', run]);
  release.resolve();
  const receipt = await running;
  assert.match(receipt, new RegExp(`^\\[AZPR ${run}\\] CANCELLED`));
  assert.equal(Object.hasOwn(f.notices.find(n => n.text === receipt), 'metadata'), false, 'A stopped review offers nothing.');
  const after = buildPanel(panelSource(f), 'ordinary');
  assert.deepEqual([after.run, after.status, Object.hasOwn(after, 'next')], [run, 'CANCELLED', false]);
  // A step that reaches the runtime after its run has ended stops nothing, and no other run.
  const next = f.command();
  const second = await f.waitFor(notices => notices.findLast(n => /\] STARTED \/pr-review/.test(n.text) && !n.text.includes(run)));
  await f.command(command.name, command.text);
  assert.equal(f.notices.filter(n => n.sessionID === 'ordinary' && /^\[AZPR\] No active review in this conversation matches that request\./.test(n.text)).length, 1);
  assert.match(await next, new RegExp(`^\\[AZPR ${reviewId(second.text)}\\] COMPLETE`), 'The run that started since went on.');
});

test('a review that is stopped or fails before it has anything leaves the terminal panel with the review before it and its steps, which do what they did', async t => {
  let gate;
  const f = await fixture(t, { abortTimeoutMs: UNSETTLED_ABORT_MS, async during({ role }) { if (gate && ROLES[role].format === 'initial') { gate.entered.resolve(); await gate.release.promise; } } });
  t.after(() => gate?.release.resolve());
  const review = reviewId(await f.command()), shown = () => buildPanel(panelSource(f), 'ordinary'), before = shown();
  assert.deepEqual([before.run, before.status, actionRows(before.next).map(row => row.id)], [review, 'COMPLETE', ['plan', 'adjust', 'again']]);
  // Stopped while its reviewers were at work: until its receipt the panel is about that run alone, then about what was
  // there before it, by the same notice (`offer`), with the run that ended named beside it.
  gate = { entered: deferred(), release: deferred() };
  const running = f.command();
  await gate.entered.promise;
  const under = shown();
  assert.notEqual(under.run, review);
  assert.deepEqual([under.status, under.markdown, under.next.stop], ['RUNNING', '', under.run]);
  await f.command('pr-stop', under.run);
  gate.release.resolve();
  assert.match(await running, new RegExp(`^\\[AZPR ${under.run}\\] CANCELLED; verification none\\n`));
  // The stopped run's sessions are still there (debug is on here), and are not listed under the review before it.
  assert.ok([...f.sessions.values()].some(session => session.metadata.azpr.run === under.run));
  assert.deepEqual(shown(), { ...before, passedOver: { run: under.run, status: 'CANCELLED' } });
  // Failed before it had anything: Azure DevOps refused the first read.
  gate = undefined;
  f.azure.state.fail.pr = () => azureError(403, 'AccessDeniedException', 'TF401027: You need the permission to read.');
  const failed = await f.command();
  assert.match(failed, /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\nReason \([a-z ]+\): /);
  assert.deepEqual(shown(), { ...before, passedOver: { run: reviewId(failed), status: 'INCOMPLETE' } });
  delete f.azure.state.fail.pr;
  // The step does what it did before those runs: the preview of the review that is still there.
  const command = planCommand(shown().next);
  assert.deepEqual(command, planCommand(before.next));
  assert.match(await f.command(command.name, command.text), new RegExp(`^\\[AZPR [a-f0-9]{8}\\] PREVIEW; source review=${review}\\n`));
  assert.deepEqual([shown().status, Object.hasOwn(shown(), 'passedOver')], ['PREVIEW', false]);
});

test('a preview carries what it offers next for the terminal panel, as the review is at that moment', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const noticeOf = text => f.notices.findLast(notice => notice.text === text);
  // No preview follows this review by itself (afterReview: none here), so its receipt offers one, and the findings
  // to adjust before it; nothing can be posted before a preview was planned.
  const reviewed = f.notices.find(notice => COMPLETE.test(notice.text)).metadata.azpr.next;
  assert.deepEqual([reviewed.review, reviewed.plan, reviewed.publish, reviewed.posts, reviewed.adjust, reviewed.findings.length], [review, true, false, 0, true, 2]);
  assert.deepEqual(actionRows(buildPanel(panelSource(f), 'ordinary').next).map(row => row.id), ['plan', 'adjust', 'again']);
  // The next round goes along with the rest: the whole command, with the PR and with what becomes of its comments, which
  // is what the setting says where nothing was typed.
  const again = `/pr-review ${f.azure.prUrl()} --since --no-comment`;
  assert.equal(reviewed.again, again);
  assert.deepEqual(planCommand(buildPanel(panelSource(f), 'ordinary').next), { name: 'pr-comment', text: `${review} --seen ${reviewed.state}` });
  const preview = await f.command('pr-comment', '');
  const [first, second] = previewIds(preview);
  const offered = noticeOf(preview).metadata.azpr.next;
  assert.match(offered.state, /^[a-f0-9]{12}$/);
  assert.notEqual(offered.state, reviewed.state, 'A preview was planned: the review\'s comments are something else now.');
  assert.deepEqual({ ...offered, findings: offered.findings.map(finding => finding.id) }, { review, state: offered.state, target: `review ${review} (/pr-review) of PR #123 in proj/repo`, plan: false, publish: true, posts: 3, adjust: true, again, findings: [first, second] });
  assert.deepEqual(offered.findings, [{ id: first, severity: 'high', summary: defect(1) }, { id: second, severity: 'high', summary: defect(2) }]);
  // The panel shows it for this review, names the notice that offers it, and lists the steps the receipt names.
  const offerOf = ({ offer, ...rest }) => rest;
  const panel = buildPanel(panelSource(f), 'ordinary');
  assert.deepEqual(offerOf(panel.next), { ...nextOf(noticeOf(preview).metadata, review), again: againOf(noticeOf(preview).metadata, review) });
  assert.match(panel.next.offer, /^msg_/);
  assert.deepEqual(actionRows(panel.next).map(row => [row.id, row.label]), [['publish', 'Post 3 comments…'], ['adjust', 'Adjust findings…'], ['again', 'Review new commits…']]);
  for (const command of ['/pr-comment --publish', '/pr-comment --exclude ', '/pr-comment --severity ', '/pr-review --since']) assert.ok(preview.includes(`\n  ${command}`), command);
  // What a row sends is a command like a typed one: it adjusts the review, and the new preview says so.
  const command = adjustCommand(panel.next, { excluded: new Set([second]), levels: new Map([[first, 'low']]) });
  assert.equal(command.text, `${review} --exclude ${second} --severity ${first}=low --seen ${offered.state}`);
  const adjusted = await f.command(command.name, command.text);
  assert.match(adjusted, /\] PREVIEW; source review=/);
  const next = buildPanel(panelSource(f), 'ordinary').next;
  assert.notEqual(next.offer, panel.next.offer, 'Another notice offers now.');
  assert.deepEqual(next.findings.map(({ id, severity, original, excluded }) => [id, severity, original, excluded]), [[first, 'low', 'high', false], [second, 'high', undefined, true]]);
  assert.deepEqual(actionRows(next).map(row => [row.id, row.label]), [['publish', 'Post 1 comment…'], ['adjust', 'Adjust findings…'], ['reset', 'Reset adjustments…'], ['again', 'Review new commits…']]);
  assert.equal(adjustCommand(next, savedAdjustments(next)), undefined, 'What the panel starts from is what is saved.');
  // The saved preview shown again offers the same, without a model.
  const prompts = f.prompts().length;
  const shown = await f.command('pr-comment', '--show');
  assert.deepEqual(noticeOf(shown).metadata.azpr.next, noticeOf(adjusted).metadata.azpr.next);
  assert.deepEqual(offerOf(buildPanel(panelSource(f), 'ordinary').next), offerOf(next));
  assert.equal(f.prompts().length, prompts);
  // Posted with the command of its row: the receipt of a publication offers the next round alone, and names it.
  const posted = await f.command(publishCommand(next).name, publishCommand(next).text);
  assert.match(posted, /\] POSTED; /);
  assert.deepEqual(noticeOf(posted).metadata.azpr.next, { review, target: offered.target, again });
  assert.deepEqual(actionRows(buildPanel(panelSource(f), 'ordinary').next).map(row => row.id), ['again']);
  assert.match(posted, /\nThe next round, while review [a-f0-9]{8} is this conversation's current one: \/pr-review --since \(after a push, in the conversation: check which findings are fixed and review what changed\)\.\n/);
  // Shown again after that, the preview can be posted again (what is there is skipped) but is adjusted no more.
  const after = noticeOf(await f.command('pr-comment', '--show')).metadata.azpr.next;
  assert.deepEqual([after.publish, after.adjust], [true, false]);
  assert.deepEqual(actionRows(nextOf({ azpr: { next: after } }, review)).map(row => row.id), ['publish']);
  assert.equal(after.again, again);
  assert.equal(after.state, next.state, 'Posting does not make it another preview: what was shown can be posted again.');
});

test('a step picked for a preview that was planned or adjusted since, in another session or by another client, is refused', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const [first, second] = previewIds(await f.command('pr-comment', ''));
  // What the conversation's panel shows, and the commands of its steps.
  const shown = buildPanel(panelSource(f), 'ordinary').next;
  const refused = { message: `[AZPR] Review ${review} is no longer as it was shown: its preview was planned again or its findings were adjusted since, in another session or by another command. Nothing was done. /pr-comment ${review} --show shows the saved preview.` };
  const run = command => f.commands.get(command.name).execute({ sessionID: 'ordinary', prompt: { text: command.text }, delivery: 'steer' });
  // A command typed in the review's own session adjusts the review and plans again. It is answered there, so the
  // conversation is told nothing, and its panel goes on offering the first preview.
  const own = ratingSession(f, review);
  assert.match(await f.command('pr-comment', `--exclude ${second}`, own), /\] PREVIEW; source review=/);
  assert.deepEqual(buildPanel(panelSource(f), 'ordinary').next, shown, 'The conversation\'s panel shows what it showed.');
  // Its steps are refused, each of them, before anything runs: nothing is posted, adjusted or planned.
  const before = [f.notices.length, f.prompts().length, f.azure.state.threads.length];
  for (const command of [publishCommand(shown), adjustCommand(shown, { excluded: new Set([first]), levels: new Map() }), planCommand({ ...shown, plan: true })]) {
    await assert.rejects(run(command), refused, command.text);
  }
  assert.deepEqual([f.notices.length, f.prompts().length, f.azure.state.threads.length], before);
  // The saved preview shown again in the conversation is the one that would be posted: its steps are taken.
  const again = await f.command('pr-comment', '--show');
  const current = buildPanel(panelSource(f), 'ordinary').next;
  assert.notEqual(current.state, shown.state);
  assert.match(again, new RegExp(`Excluded from publication: ${second}`));
  const posted = await f.command(publishCommand(current).name, publishCommand(current).text);
  assert.match(posted, /\] POSTED; source review=/);
  // A typed command names no preview and acts on the review as it is, as before; the word itself is checked.
  await assert.rejects(run({ name: 'pr-comment', text: `${review} --publish --seen nothex` }), /--seen takes the one word/);
  assert.match(await f.command('pr-comment', `${review} --publish`), /\] POSTED; source review=/);
});

test('a review that a preview follows by itself offers nothing of its own; one without findings offers a preview', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.afterReview.review = 'preview'; } });
  const receipt = await f.command();
  const preview = await f.waitFor(notices => notices.find(notice => /\] PREVIEW; source review=/.test(notice.text)));
  assert.equal(Object.hasOwn(f.notices.find(notice => notice.text === receipt), 'metadata'), false, 'The preview that follows is what happens next.');
  assert.deepEqual([preview.metadata.azpr.next.plan, preview.metadata.azpr.next.publish], [false, true]);
  // Without findings the automatic preview is skipped, and says so after the receipt: the panel offers the preview
  // of a summary alone, as that notice names it.
  const none = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.afterReview.review = 'preview'; },
    answer: ({ role }) => ROLES[role].format === 'initial' ? { status: 'COMPLETE', coverage: { files: ['/src/Main.java'], gaps: [] }, additionalFiles: [], report: 'Nothing found.', findings: [] } : undefined });
  const clean = await none.command();
  await none.waitFor(notices => notices.find(notice => /Automatic preview skipped: the review has no findings/.test(notice.text)));
  const offered = none.notices.find(notice => notice.text === clean).metadata.azpr.next;
  assert.deepEqual([offered.plan, offered.publish, offered.findings], [true, false, []]);
  assert.deepEqual(actionRows(buildPanel(panelSource(none), 'ordinary').next).map(row => row.id), ['plan', 'again']);
});

test('a preview that another command replaced or posted while its run ended is neither enclosed nor offered', async t => {
  // The last case: a publication had begun before the preview was planned again, so "posting has begun" is no
  // news; that the preview was posted since is.
  for (const [name, second, expected, publishedBefore] of [['adjusted and planned again', ids => `--exclude ${ids[1]}`, /\] PREVIEW; source review=/],
    ['posted', () => '--publish', /\] POSTED; source review=/], ['posted, after an earlier publication', () => '--publish', /\] POSTED; source review=/, true]]) {
    // The deletion of one session waits for OpenCode: the run's command locks are released by then.
    const hold = holdOnce();
    const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, remove: hold.hook });
    const review = reviewId(await f.command());
    const ids = f.notices.find(notice => COMPLETE.test(notice.text)).metadata.azpr.next.findings.map(finding => finding.id);
    if (publishedBefore) assert.match(await f.command('pr-comment', '--publish'), /\] POSTED; source review=/, name);
    hold.armed = true;
    const before = f.notices.length;
    await f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: '' }, delivery: 'steer' });
    await hold.waiting;
    const first = /\[AZPR ([a-f0-9]{8})\] STARTED/.exec(f.notices.slice(before).find(notice => /\] STARTED /.test(notice.text)).text)[1];
    // Another command acts on the same review meanwhile, and has its receipt.
    assert.match(await f.command('pr-comment', second(ids)), expected, name);
    const shown = buildPanel(panelSource(f), 'ordinary');
    // The first run ends now. What it planned is not what would be posted or adjusted any more: its receipt has
    // a status of its own, encloses nothing and offers nothing.
    hold.release();
    const late = await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${first}] `) && !/^\[AZPR [a-f0-9]{8}\] (?:STARTED|PROGRESS)\b/.test(notice.text)));
    assert.ok(late.text.startsWith(`[AZPR ${first}] REPLACED; source review=${review}\nActed on review ${review} (/pr-review) of PR #123 in proj/repo.\nThis run's preview was replaced before its receipt: while the run ended, another /pr-comment command changed or posted the preview of this review, so what this run planned is not shown. The receipt of that command says what can be done next, and /pr-comment ${review} --show shows the saved preview.\n`), late.text);
    assert.match(late.text, /All grants are revoked\.$/);
    assert.match(late.text, RECEIPT, 'It ends its run as a receipt does.');
    assert.doesNotMatch(late.text, /<azpr_comment_data>|--publish|Next \(no review ID/);
    assert.equal(Object.hasOwn(late, 'metadata'), false, name);
    // Its cleanup is on record all the same: the sessions it deleted are not named as still to go.
    assert.equal((await savedReview(f, review)).closingSessions, undefined, name);
    // The panel goes on showing what the other command said, with what that one offers.
    assert.deepEqual(buildPanel(panelSource(f), 'ordinary'), shown, name);
  }
});

test('a run whose preview was replaced does not make its review the current one, and ends in a panel that showed it running', async t => {
  // Review A's preview run ends while the deletion of its session waits; its preview is planned again from A's
  // own session, which is answered there; then another review of the conversation is used. When A's first run
  // ends, its receipt says REPLACED and changes nothing a person acts on.
  const hold = holdOnce();
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, remove: hold.hook });
  const other = reviewId(await f.command());
  await f.command('pr-comment', '');
  const review = reviewId(await f.command());
  hold.armed = true;
  const before = f.notices.length;
  await f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: '' }, delivery: 'steer' });
  await hold.waiting;
  const first = /\[AZPR ([a-f0-9]{8})\] STARTED/.exec(f.notices.slice(before).find(notice => /\] STARTED /.test(notice.text)).text)[1];
  // The conversation's panel shows that run as running.
  assert.deepEqual([buildPanel(panelSource(f), 'ordinary').run, buildPanel(panelSource(f), 'ordinary').status], [first, 'RUNNING']);
  // Planned again from the review's own session: the conversation hears nothing of it.
  const own = ratingSession(f, review);
  assert.match(await f.command('pr-comment', '', own), /\] PREVIEW; source review=/);
  assert.equal(buildPanel(panelSource(f), 'ordinary').status, 'RUNNING');
  // Another review is used in the conversation: it is the current one, and its saved preview is what the panel shows.
  assert.match(await f.command('pr-comment', `${other} --show`), new RegExp(`^\\[AZPR\\] Saved preview of review ${other}`));
  hold.release();
  await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${first}] REPLACED; source review=${review}\n`)));
  const panel = buildPanel(panelSource(f), 'ordinary');
  assert.deepEqual([panel.run, panel.next.review], [other, other], 'The panel shows what happened last: the other review\'s preview.');
  // A command without a review ID acts on that one, not on the review of the run that ended last.
  const posted = await f.command('pr-comment', '--publish');
  assert.match(posted, new RegExp(`\\] POSTED; source review=${other}\\n`));
  // Without anything else in the conversation, the run that was replaced has simply ended: the panel no longer
  // shows it running, and shows the review's report, not a preview.
  const alone = { ...panelSource(f), pending: id => panelSource(f).pending(id).filter(entry => entry.payload.text.includes(first) || entry.payload.text.startsWith(`[AZPR ${review}]`)) };
  const ended = buildPanel(alone, 'ordinary');
  assert.deepEqual([ended.run, ended.status, Object.hasOwn(ended, 'next'), ended.progress], [first, 'REPLACED', false, undefined]);
});

test('a preview\'s receipt offers the preview it shows, also when that preview is planned again while the record is saved after it', async t => {
  const entered = deferred(), gate = deferred();
  t.after(() => gate.resolve());
  let watching = false, cleaned = false, held = false, planned = 0;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; },
    remove: () => { if (watching) cleaned = true; },
    async during({ role }) { if (ROLES[role].format === 'comment-plan') planned++; } });
  const review = reviewId(await f.command());
  // The save of the review's record with the choice of the current review stalls: it is the last thing that run
  // waits for before its receipt is delivered, after the text and the offer were made (the saves of its cleanup
  // carry the earlier choice).
  let usedAtCleanup;
  const restore = replaced(t, fsPromises, 'writeFile', original => async (file, data, ...rest) => {
    const used = String(file).includes(`${review}.json`) ? (() => { try { return JSON.parse(JSON.parse(data).body).usedAt; } catch { return undefined; } })() : undefined;
    if (used !== undefined && !cleaned) usedAtCleanup = used;
    else if (used !== undefined && !held && used !== usedAtCleanup) { held = true; entered.resolve(); await gate.promise; }
    return original(file, data, ...rest);
  });
  watching = true;
  const first = f.command('pr-comment', '');
  assert.equal(await within(entered.promise.then(() => true), 5000), true, 'The save after the cleanup was reached.');
  watching = false;
  // Meanwhile the preview is planned again from the review's own session, up to its own save of the record,
  // which waits behind that one with the new preview already in place.
  const own = ratingSession(f, review);
  const before = planned;
  const second = f.command('pr-comment', '', own);
  for (let turn = 0; planned === before && turn < 500; turn++) await sleep(10);
  assert.ok(planned > before, 'The second preview was planned while the first run\'s save waited.');
  await sleep(200);
  restore();
  gate.resolve();
  const [shown, again] = await Promise.all([first, second]);
  assert.match(shown, /\] PREVIEW; source review=/);
  assert.match(again, /\] PREVIEW; source review=/);
  // The first receipt encloses the first preview, and what it offers is that preview: the word it carries is not
  // the word of the preview planned since. Its steps are therefore refused, and nothing is posted unseen.
  const offerOf = text => f.notices.find(notice => notice.text === text).metadata.azpr.next;
  assert.notEqual(offerOf(shown).state, offerOf(again).state, 'The receipt of the first preview does not offer the second.');
  const threads = f.azure.state.threads.length;
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: publishCommand(offerOf(shown)).text }, delivery: 'steer' }), /is no longer as it was shown/);
  assert.equal(f.azure.state.threads.length, threads);
  // The receipt of the second preview offers what is saved, and its step is taken.
  assert.match(await f.command('pr-comment', publishCommand(offerOf(again)).text, own), /\] POSTED; source review=/);
});

test('a preview shown again offers the preview it shows, also when that preview is planned again while the choice of the review is saved', async t => {
  const saving = holdOnce(), planning = holdOnce();
  t.after(() => { saving.release(); planning.release(); });
  const f = await fixture(t, { files: ['/src/Main.java'], during: ({ role }) => ROLES[role].format === 'comment-plan' ? planning.hook() : undefined });
  const review = reviewId(await f.command());
  const offerOf = text => f.notices.findLast(notice => notice.text === text).metadata?.azpr?.next;
  const first = offerOf(await f.command('pr-comment', ''));
  const { planCreatedAt } = await savedReview(f, review);
  // --show makes the review the current one, and the save of that choice stalls.
  replaced(t, fsPromises, 'writeFile', original => async (file, ...rest) => {
    if (String(file).includes(`${review}.json`)) await saving.hook();
    return original(file, ...rest);
  });
  saving.armed = true;
  const showing = f.command('pr-comment', '--show');
  assert.equal(await within(saving.waiting.then(() => true)), true, 'The save of the choice was reached.');
  // Meanwhile the preview is planned again from the review's own session: once the planner is asked, the first
  // preview is no longer the review's.
  planning.armed = true;
  const own = ratingSession(f, review), replanned = f.command('pr-comment', '', own);
  assert.equal(await within(planning.waiting.then(() => true)), true, 'The second preview is being planned.');
  saving.release();
  const shown = await showing;
  assert.ok(shown.startsWith(`[AZPR] Saved preview of review ${review}, planned ${planCreatedAt};`), 'The text shows the first preview.');
  assert.deepEqual(offerOf(shown), first, 'What is offered under a preview shown again is that preview, as its own receipt offered it.');
  planning.release();
  assert.match(await replanned, /\] PREVIEW; source review=/);
  // The step picked under it is refused, and nothing is posted unseen.
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: publishCommand(offerOf(shown)).text }, delivery: 'steer' }), /is no longer as it was shown/);
  assert.equal(f.azure.state.threads.length, 0);
});

test('a step of the panel that is refused for its word changes nothing: the current review stays as it is, also on disk', async t => {
  const { azure, url, posted } = twoPullRequests();
  const f = await fixture(t, { azure });
  const other = reviewId(await f.command('pr-review', url(456)));
  await f.command('pr-comment', '');
  const review = reviewId(await f.command('pr-review', url(123)));
  await f.command('pr-comment', '');
  // What the conversation's panel shows: the preview of the review that was used there last.
  const shown = buildPanel(panelSource(f), 'ordinary').next;
  assert.equal(shown.review, review);
  const sessionOf = id => ratingSession(f, id);
  // That preview is planned again from the review's own session, and then the other review is looked at from its
  // own. Both are answered there: the conversation's panel goes on offering the first preview.
  assert.match(await f.command('pr-comment', '', sessionOf(review)), /\] PREVIEW; source review=/);
  assert.match(await f.command('pr-comment', '--show', sessionOf(other)), new RegExp(`^\\[AZPR\\] Saved preview of review ${other}`));
  assert.deepEqual(buildPanel(panelSource(f), 'ordinary').next, shown);
  const used = (await savedReview(f, review)).usedAt;
  // Its step is refused, and nothing was done: the review does not become the current one by it, in this process
  // or on disk, so a command without an ID still acts on the review that was used last, and on its PR.
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: publishCommand(shown).text }, delivery: 'steer' }), /is no longer as it was shown/);
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`- review ${other} \\(/pr-review\\) of PR #456 [^\\n]*; current\\n`));
  const publication = await f.command('pr-comment', '--publish');
  assert.match(publication, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] POSTED; source review=${other}\\n`));
  assert.ok(posted().length > 0 && posted().every(pr => pr === 456), `Comments went to PR ${[...new Set(posted())].join(', ')}.`);
  assert.equal((await savedReview(f, review)).usedAt, used, 'The refused step saved nothing.');
});

test('a review\'s receipt offers a preview only of a review that nothing has acted on since', async t => {
  const hold = holdOnce();
  hold.armed = true;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, remove: hold.hook });
  await f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: f.azure.prUrl() }, delivery: 'steer' });
  await hold.waiting;
  // The review is kept already and its STARTED notice names it: a preview is planned before its receipt arrives.
  const review = /\[AZPR ([a-f0-9]{8})\] STARTED \/pr-review/.exec(f.notices.find(notice => /\] STARTED \/pr-review/.test(notice.text)).text)[1];
  assert.match(await f.command('pr-comment', review), /\] PREVIEW; source review=/);
  hold.release();
  const receipt = await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${review}] COMPLETE`)));
  assert.equal(Object.hasOwn(receipt, 'metadata'), false, 'It encloses the report, and a preview exists by now: nothing is offered under it.');
  assert.equal(Object.hasOwn(buildPanel(panelSource(f), 'ordinary'), 'next'), false);
});

test('a preview that is held, or has nothing left to post, offers no publication', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const [first, second] = previewIds(await f.command('pr-comment', ''));
  const nothing = await f.command('pr-comment', `--exclude ${first},${second}`);
  assert.match(nothing, /\] NOTHING_TO_POST/);
  assert.deepEqual(Object.keys(f.notices.findLast(notice => notice.text === nothing).metadata.azpr.next), ['review', 'target', 'again'], 'Only a preview offers steps for its comments.');
  const again = await f.command('pr-comment', '--show');
  const offered = f.notices.findLast(notice => notice.text === again).metadata.azpr.next;
  assert.deepEqual([offered.review, offered.publish, offered.adjust, offered.findings.map(finding => finding.excluded)], [review, false, true, [true, true]]);
  assert.deepEqual(actionRows(nextOf({ azpr: { next: offered } }, review)).map(row => row.id), ['adjust', 'reset']);
  assert.deepEqual(actionRows(buildPanel(panelSource(f), 'ordinary').next).map(row => row.id), ['adjust', 'reset', 'again']);
});

// What each admission hook says to a session that the host names an ordinary agent for.
async function admissionAnswers(f, sessionID) {
  const model = { providerID: 'fixture', id: 'review-a' }, said = {};
  for (const [domain, name, event] of [
    ['session', 'context', { model, tools: { read: {} }, system: [] }],
    ['session', 'model.request', { model, kind: 'primary' }],
    ['tool', 'execute.before', { messageID: 'msg_tool', id: 'call_ended', tool: 'read', input: {} }],
  ]) said[name] = await f.emit(domain, name, { sessionID, agent: 'build', ...event }).then(() => 'admitted', error => error.message);
  return said;
}
const EVERY_HOOK_REFUSED = { context: '[AZPR] No active command-scoped reviewer authorization.', 'model.request': '[AZPR] No active command-scoped reviewer authorization.', 'execute.before': '[AZPR] Review tool authorization expired.' };

test('a session this process created stays private once its run has ended, whatever agent the host names', async t => {
  const f = await fixture(t);
  await f.command();
  const created = [...f.sessions.keys()];
  assert.ok(created.length > 1, 'The run left its sessions.');
  for (const sessionID of created) assert.deepEqual(await admissionAnswers(f, sessionID), EVERY_HOOK_REFUSED, `${sessionID} was created by this process`);
  assert.deepEqual(await admissionAnswers(f, 'ordinary'), { context: 'admitted', 'model.request': 'admitted', 'execute.before': 'admitted' });
});

test('the request hooks know a private session by its ID, not by the agent the host names', async t => {
  const f = await fixture(t);
  const id = reviewId(await f.command());
  await f.cleanup();
  const [kept] = (await savedReviews(f)).find(review => review.id === id).reportSessions;
  // A new process, which knows the session from the saved review alone.
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  const said = await admissionAnswers(g, kept);
  assert.equal(said.context, EVERY_HOOK_REFUSED.context, 'The context hook went by the agent.');
  assert.equal(said['model.request'], EVERY_HOOK_REFUSED['model.request'], 'The model.request hook went by the agent.');
});

test('/pr-quick runs a pass for every entry of its list of reviewers, each with its own model', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.models.quick.reviewers = ['fixture/quick-a', 'fixture/quick-b', 'fixture/quick-a']; } });
  assert.match(await f.command('pr-quick'), /\] COMPLETE;/);
  const passes = [...f.sessions.values()].filter(session => ROLES[session.agent].format === 'initial').map(session => [session.agent, session.model.id]);
  assert.deepEqual(passes.sort(), [['azpr-quick-reviewer', 'quick-a'], ['azpr-quick-reviewerb', 'quick-b'], ['azpr-quick-reviewerc', 'quick-a']], '/pr-quick left a reviewer pass out.');
});

test('a PARTIAL review hands nothing on: no comment step and no word of one follows its receipt, also with --publish', async t => {
  const f = await fixture(t, { answer: garbled });
  assert.match(await f.command('pr-review', `${f.azure.prUrl()} --publish`), /^\[AZPR [a-f0-9]{8}\] PARTIAL;/);
  await noCommentStep(f);
  assert.equal(f.azure.callsTo('createThread').length, 0);
});

test('a review that ends INCOMPLETE hands nothing on: no comment step and no word of one follows its receipt, also with --publish', async t => {
  const f = await fixture(t);
  f.context.model.list = async () => ({ data: [] });
  assert.match(await f.command('pr-review', `${f.azure.prUrl()} --publish`), /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\nReason \(workflow\): [^\n]+ is unavailable in the host catalog/);
  await noCommentStep(f);
  assert.equal(f.azure.callsTo('createThread').length, 0);
});

test('automatic publication of a COMPLETE review whose findings all need more information posts nothing, not even a summary', async t => {
  const f = await fixture(t, { settings: quickSettings, answer: ({ role, packet }) => ROLES[role].format === 'initial' ? completeAnswer(packet, [finding('F-1', '/never/read.java')]) : undefined });
  const receipt = await f.command('pr-quick', `${f.azure.prUrl()} --publish`);
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  const [saved] = await savedReviews(f);
  assert.deepEqual(saved.final.dispositions.map(row => row.status), ['NEEDS_INFO']);
  const step = await commentStep(f, receipt);
  assert.equal(f.azure.callsTo('createThread').length, 0, 'A review without a finding to comment on was published.');
  assert.match(step.skipped, /\] Automatic publication skipped: the review has no findings to comment on/);
  assert.ok(![...f.sessions.values()].some(session => /comment-plan$/.test(session.agent)), 'No comments were planned.');
});

test('a typed --publish that plans the preview itself posts the summary also where every finding is already discussed on the PR', async t => {
  let discussed = null;
  const f = await fixture(t, { answer({ role, packet }) {
    if (ROLES[role].format !== 'comment-plan' || discussed === null) return undefined;
    return { status: 'READY', comments: [], skipped: packet.findings.map(item => ({ findingId: item.id, cause: 'existing-thread', threadId: discussed, reason: `Thread ${discussed} already discusses it.` })) };
  } });
  await f.command('pr-review', f.azure.prUrl());
  assert.match(await f.command('pr-comment', '--publish'), /\] POSTED/);
  assert.equal(f.azure.state.threads.length, 3);
  discussed = f.azure.state.threads.find(thread => thread.threadContext).id;
  const review = reviewId(await f.command('pr-review', f.azure.prUrl()));
  const planned = f.sessionsFor('azpr-review-comment-plan').length;
  const receipt = await f.command('pr-comment', `${review} --publish`);
  assert.ok(f.sessionsFor('azpr-review-comment-plan').length > planned, 'No preview was saved: the command planned one itself.');
  assert.match(receipt, new RegExp(`\\] POSTED; source review=${review}\\n`), 'A typed --publish was ended like the automatic one.');
  assert.equal(f.azure.state.threads.length, 4, 'The repeated summary was not posted.');
  assert.equal(f.azure.state.threads.at(-1).threadContext ?? null, null, 'What was posted is the summary.');
});

// A review whose first session deletion is held, so that a command can act on it before its receipt arrives.
async function earlyReview(t, options) {
  const hold = holdOnce();
  hold.armed = true;
  t.after(() => hold.release());
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, remove: hold.hook, ...options });
  await f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: f.azure.prUrl() }, delivery: 'steer' });
  await hold.waiting;
  const review = reviewId(f.notices.find(notice => /\] STARTED \/pr-review/.test(notice.text)).text);
  return { f, review, receipt: () => { hold.release(); return f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${review}] COMPLETE`))); } };
}

test('a review\'s receipt offers nothing once a command adjusted the review before it, also where the planning failed and left no preview', async t => {
  const { f, review, receipt } = await earlyReview(t, { answer: ({ role }) => ROLES[role].format === 'comment-plan' ? { $provider: 401 } : undefined });
  assert.match(await f.command('pr-comment', `${review} --severity F-1=low`), /\] INCOMPLETE; source review=/);
  const saved = await savedReview(f, review);
  assert.deepEqual([saved.plan, saved.adjustments.severity], [null, { 'F-1': 'low' }], 'The adjustment stands, without a preview.');
  assert.equal(Object.hasOwn(await receipt(), 'metadata'), false, 'The report shows the findings unadjusted: nothing is offered under it.');
  assert.equal(Object.hasOwn(buildPanel(panelSource(f), 'ordinary'), 'next'), false);
});

test('a review\'s receipt offers nothing under its report where a finding was excluded since and the planning was stopped before it left a preview', async t => {
  const planning = gate(t);
  const { f, review, receipt } = await earlyReview(t, { abortTimeoutMs: UNSETTLED_ABORT_MS, during: ({ role }) => ROLES[role].format === 'comment-plan' ? planning.pause() : undefined });
  const adjusting = f.command('pr-comment', `${review} --exclude F-1`);
  await planning.entered.promise;
  await f.command('pr-stop', '');
  assert.match(await adjusting, /\] CANCELLED; source review=/);
  const saved = await savedReview(f, review);
  assert.deepEqual([saved.plan, saved.adjustments.excluded], [null, ['F-1']], 'The exclusion stands, without a preview.');
  assert.equal(Object.hasOwn(await receipt(), 'metadata'), false, 'The offer would be of findings that the report does not show so.');
});

test('a command of the terminal panel is refused for a review of another conversation, like a typed one', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const preview = await f.command('pr-comment', '');
  // The word is the review's current one, so that only the conversation is wrong.
  const { state } = f.notices.findLast(notice => notice.text === preview).metadata.azpr.next;
  for (const text of [`${review} --publish`, `${review} --publish --seen ${state}`]) {
    await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'another', prompt: { text }, delivery: 'steer' }), /^Error: \[AZPR\] No completed review is available for this conversation\./, text);
  }
  assert.equal(f.azure.state.threads.length, 0);
  assert.match(await f.command('pr-comment', `${review} --publish --seen ${state}`), /\] POSTED; source review=/, 'In its own conversation the same command is taken.');
});

test('a command of the terminal panel sends the notices of a typed one', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const noticesOf = async text => {
    const from = f.notices.length, receipt = await f.command('pr-comment', text), run = reviewId(receipt);
    const sent = f.notices.slice(from).filter(notice => /^\[AZPR [a-f0-9]{8}\] (?:STARTED|PROGRESS)\b/.test(notice.text));
    return { receipt, sent: JSON.parse(JSON.stringify(sent).replaceAll(run, 'RUN')) };
  };
  const typed = await noticesOf(review);
  const { state } = f.notices.findLast(notice => notice.text === typed.receipt).metadata.azpr.next;
  const picked = await noticesOf(`${review} --seen ${state}`);
  assert.match(typed.sent[0].text, new RegExp(`^\\[AZPR RUN\\] STARTED /pr-comment\\b.* It acts on review ${review} `));
  assert.deepEqual(picked.sent, typed.sent, 'Only the run ID differs.');
});

test('a preview planned again while the first run\'s record is retired replaces that run\'s preview: the run looks at the review after that wait', async t => {
  const hold = holdOnce(kind => kind === 'retire');
  t.after(() => hold.release());
  const f = await fixture(t, { files: ['/src/Main.java'], runRecordHook: hold.hook });
  const review = reviewId(await f.command());
  hold.armed = true;
  const first = f.command('pr-comment', '');
  assert.equal(await within(hold.waiting.then(() => true)), true, 'The first run retires its record.');
  assert.match(await f.command('pr-comment', '', ratingSession(f, review)), /\] PREVIEW; source review=/);
  hold.release();
  const late = await first;
  assert.match(late, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] REPLACED; source review=${review}\\n`), 'The look at the review comes after the last wait.');
  assert.ok(offersNothing(f, late));
});

test('a planning that is stopped while an earlier preview is still saved encloses none and offers nothing', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], abortTimeoutMs: UNSETTLED_ABORT_MS });
  const review = reviewId(await f.command());
  await f.command('pr-comment', '');
  const { plan } = await savedReview(f, review);
  // Stopped during its preflight, while the host's list of models is awaited: the saved preview is not cleared yet.
  const lookup = gate(t), list = f.context.model.list;
  f.context.model.list = async () => { await lookup.pause(); return list(); };
  const planning = f.command('pr-comment', '');
  await lookup.entered.promise;
  await f.command('pr-stop', '');
  const receipt = await planning;
  assert.match(receipt, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] CANCELLED; source review=${review}\\n`));
  assert.equal(commentData(receipt), '', 'It encloses no preview.');
  assert.ok(offersNothing(f, receipt), 'The earlier preview is not shown, so no step of it is offered.');
  assert.ok(plan.comments.length > 0);
  assert.deepEqual((await savedReview(f, review)).plan, plan, 'The earlier preview is still saved.');
});

test('a review that is stopped or runs out of time leaves the saved preview of the review before it', async t => {
  // The limit of a whole run is reached when the test says so: its timer is the first one of that length a run sets.
  const limit = 7200;
  let expire, held;
  replaced(t, globalThis, 'setTimeout', original => (callback, ms, ...rest) => {
    if (ms === limit * 1000) expire ??= callback;
    return original(callback, ms, ...rest);
  });
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.runTimeoutSeconds = limit; }, abortTimeoutMs: UNSETTLED_ABORT_MS,
    during: ({ role }) => held && ROLES[role].format === 'initial' ? held.pause() : undefined });
  const review = reviewId(await f.command());
  await f.command('pr-comment', '');
  const shown = await f.command('pr-comment', '--show');
  assert.ok(shown.startsWith(`[AZPR] Saved preview of review ${review}`));
  for (const [status, end] of [['CANCELLED', () => f.command('pr-stop', '')], ['TIMED_OUT', () => expire()]]) {
    held = gate(t);
    expire = undefined;
    const running = f.command();
    await held.entered.promise;
    await end();
    held.release.resolve();
    assert.match(await running, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] ${status}; verification none\\n`));
    assert.equal(await f.command('pr-comment', '--show'), shown, `${status}: the preview is still there, as it was.`);
  }
});
