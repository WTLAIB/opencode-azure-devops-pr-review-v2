// The runtime's tests, in parts (tests/runtime-*.test.mjs). This part: which sessions a cleanup, a pass or a recovery may delete, and that no receipt waits for a pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import fsPromises, { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROLES } from '../src/config.mjs';
import { createReviewStore } from '../src/store.mjs';
import {
  COMPLETE, UNSETTLED_ABORT_MS, deferred, eventually, fixture, gate, interruptedReceipts, leave, leftRun,
  reportSession, reviewId, runFiles, savedReview, sessionRecords, temporary, within
} from './runtime-fixture.mjs';
import { replaced } from './replaced.mjs';

const deleting = s => { s.debug.enabled = false; };
const removals = f => f.calls.filter(call => call.kind === 'remove').map(call => call.sessionID);
const UNCONFIRMED = /\nCancellation warning: OpenCode did not confirm session settlement\./;

test('after an abort that OpenCode did not confirm no session of the run is deleted, neither by its cleanup nor by a later pass', async t => {
  // 1. A review stopped while both passes run; the host never ends their sessions.
  const { release, pause } = gate(t);
  let waiting = 0;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: deleting, abortTimeoutMs: UNSETTLED_ABORT_MS,
    async during({ role }) { if (ROLES[role].format === 'initial') { waiting++; await pause(); } } });
  const reviewing = f.command();
  await eventually(() => waiting === 2, 'Both passes run.');
  const sessions = [...f.sessions.keys()].sort();
  assert.match(await f.command('pr-stop', ''), /cancellation requested/);
  const stopped = await reviewing;
  assert.match(stopped, /\] CANCELLED/);
  assert.match(stopped, UNCONFIRMED);
  assert.deepEqual(removals(f), [], 'The cleanup of a review whose abort is unconfirmed must delete none of its sessions.');
  assert.deepEqual((await sessionRecords(f)).kept.map(ids => ids.sort()), [sessions], 'All of them stay on the run\'s record.');
  // A later pass deletes what is due, and nothing of that run.
  const store = await createReviewStore({ root: f.stateDirectory });
  await store.retrySessions('dddd0001', ['ses_due']);
  assert.match(await f.command('pr-check', f.azure.prUrl(), 'elsewhere'), /\] READY\n/);
  await eventually(async () => !(await sessionRecords(f)).retried.length, 'The pass after the check deletes what is due.');
  assert.deepEqual(removals(f), ['ses_due'], 'A later pass must leave the sessions of a run whose abort is unconfirmed.');
  release.resolve();

  // 2. A comment run, which otherwise keeps none of its sessions.
  const planning = gate(t);
  const g = await fixture(t, { files: ['/src/Main.java'], settings: deleting, abortTimeoutMs: UNSETTLED_ABORT_MS,
    async during({ role }) { if (ROLES[role].format === 'comment-plan') await planning.pause(); } });
  const receipt = await g.command();
  assert.match(receipt, COMPLETE);
  const previewing = g.command('pr-comment', '');
  await within(planning.entered.promise);
  const planner = g.sessionsFor('azpr-review-comment-plan')[0].id;
  assert.match(await g.command('pr-stop', ''), /cancellation requested/);
  const cancelled = await previewing;
  assert.match(cancelled, /\] CANCELLED/);
  assert.match(cancelled, UNCONFIRMED);
  assert.equal(removals(g).includes(planner), false, 'The cleanup of a comment run whose abort is unconfirmed must not delete its planning session.');
  assert.deepEqual((await savedReview(g, reviewId(receipt))).reportSessions.sort(), [reportSession(receipt), planner].sort(), 'It is on record with the review.');
});

test('no receipt waits for a pass that OpenCode holds up, and only one pass runs at a time', async t => {
  const directory = await temporary(t);
  const store = await createReviewStore({ root: join(directory, 'state') });
  await store.retrySessions('dddd0002', ['ses_due']);
  // OpenCode does not answer the first deletion of that session until it is let go, and refuses it then.
  const { entered, release, pause } = gate(t);
  let running = 0, most = 0, asked = 0;
  const f = await fixture(t, { directory, files: ['/src/Main.java'], settings: deleting, removeTimeoutMs: 60000,
    async remove(sessionID) {
      if (sessionID !== 'ses_due') return;
      most = Math.max(most, ++running);
      try { if (++asked === 1) { await pause(); throw new Error('Fixture deletion refused'); } } finally { running--; }
    } });
  await within(entered.promise);
  assert.equal(asked, 1, 'The pass at load asked for the deletion and waits for OpenCode.');
  // Each kind of run asks for a pass when it ends: a check, a review that completes, a comment run.
  assert.match(await within(f.command('pr-check', f.azure.prUrl(), 'elsewhere')) ?? 'no receipt', /\] READY\n/, 'The receipt of a run that saves no review must not wait for a pass.');
  const receipt = await within(f.command()) ?? 'no receipt';
  assert.match(receipt, COMPLETE, 'The receipt of a completed review must not wait for a pass.');
  assert.match(await within(f.command('pr-comment', '')) ?? 'no receipt', /\] PREVIEW; source review=/, 'The receipt of a comment run must not wait for a pass.');
  assert.equal(asked, 1, 'One pass at a time: no other pass may start while one waits for OpenCode.');
  // The passes those runs asked for were not lost: what the first one could not delete is tried again after it.
  release.resolve();
  await eventually(async () => asked === 2 && !(await sessionRecords(f)).retried.length, 'The pass that waited did not run after the first one.');
  assert.equal(most, 1, 'Two passes never ran at once.');
});

test('a pass leaves the conversation and the stages\' sessions of an active run alone, whatever a record names', async t => {
  // Puts sessions on record as due, lets a check in another conversation start a pass, and returns what that pass left.
  const passOver = async (f, sessionIDs) => {
    const store = await createReviewStore({ root: f.stateDirectory });
    await store.retrySessions('dddd0003', [...sessionIDs, 'ses_due']);
    assert.match(await f.command('pr-check', f.azure.prUrl(), 'elsewhere'), /\] READY\n/);
    await eventually(async () => removals(f).includes('ses_due') && !(await sessionRecords(f)).retried.flat().includes('ses_due'), 'The pass after the check did not finish.');
    const { retried } = await sessionRecords(f);
    // The record was the test's own: what follows the run finds none.
    await store.retrySessions('dddd0003', []);
    return retried;
  };
  // 1. A review in its last stage: the sessions of the stages that ended are needed as well as the running one's.
  const rating = gate(t);
  const f = await fixture(t, { files: ['/src/Main.java'], settings: deleting, async during({ role }) { if (role === 'azpr-review-rating') await rating.pause(); } });
  const reviewing = f.command();
  await within(rating.entered.promise);
  const stages = [...f.sessions.keys()];
  assert.equal(stages.length, 4, 'Two passes, the duplicate check and the rating.');
  const leftOfReview = await passOver(f, stages);
  assert.deepEqual(removals(f), ['ses_due'], 'A pass must delete no session of an active review\'s stages.');
  assert.deepEqual(leftOfReview, [stages], 'What was spared stays on record.');
  rating.release.resolve();
  assert.match(await reviewing, COMPLETE);

  // 2. A comment run whose command was typed in the review's report session: the review's conversation is not the
  //    session the command answers in, and is needed all the same.
  const planning = gate(t);
  const g = await fixture(t, { files: ['/src/Main.java'], settings: deleting, async during({ role }) { if (ROLES[role].format === 'comment-plan') await planning.pause(); } });
  const report = reportSession(await g.command());
  const previewing = g.command('pr-comment', '', report);
  await within(planning.entered.promise);
  const needed = ['ordinary', report, g.sessionsFor('azpr-review-comment-plan')[0].id], before = removals(g).length;
  const leftOfComments = await passOver(g, needed);
  assert.deepEqual(removals(g).slice(before), ['ses_due'], 'A pass must delete neither the conversation of an active comment run nor its planning session.');
  assert.deepEqual(leftOfComments, [needed], 'What was spared stays on record.');
  planning.release.resolve();
  assert.match(await previewing, /\] PREVIEW; source review=/);
});

test('the record of an unfinished run\'s kept sessions goes only after what is left of them was recorded as still to be deleted', async t => {
  const directory = await temporary(t);
  const store = await createReviewStore({ root: join(directory, 'state') });
  // One record beyond the limit of twenty: the oldest is due, and OpenCode refuses to delete its session.
  for (let n = 0; n <= 20; n++) await store.keepSessions(`0000${String(n).padStart(4, '0')}`, [`ses_kept_${n}`]);
  const sessions = join(directory, 'state', 'sessions');
  // Whether the kept record was there at each write of what is left; the first of them fails.
  const keptAtWrite = [], failed = deferred();
  replaced(t, fsPromises, 'writeFile', write => async (path, ...rest) => {
    if (!String(path).startsWith(sessions) || !String(path).includes('-retry00000000.json')) return write(path, ...rest);
    keptAtWrite.push((await readdir(sessions)).some(name => name.endsWith('-00000000.json')));
    if (keptAtWrite.length === 1) { failed.resolve(); throw new Error('Fixture disk full'); }
    return write(path, ...rest);
  });
  const f = await fixture(t, { directory, settings: deleting, remove(sessionID) { if (sessionID === 'ses_kept_0') throw new Error('Fixture deletion refused'); } });
  await within(failed.promise);
  // The pass at load could not record it. The next one starts after that pass ended, and finds the kept record.
  assert.match(await f.command('pr-check'), /\] READY\n/);
  await eventually(() => keptAtWrite.length === 2, 'The kept record must stay where what is left of its sessions could not be recorded: the next pass did not find it.');
  await eventually(async () => (await sessionRecords(f)).kept.length === 20, 'Once that is recorded, the kept record goes.');
  assert.deepEqual(keptAtWrite, [true, true], 'The kept record must still be there while what is left is being recorded.');
  assert.deepEqual((await sessionRecords(f)).retried, [['ses_kept_0']]);
});

test('with deletePrivateSessions off a recovery deletes neither what the run chose to delete nor what was recorded as due, and leaves the records as they are', async t => {
  for (const debug of [true, false]) {
    const { first, store } = await leave(t, () => []);
    // The run chose ses_chosen (its review lists it as closing), an earlier recovery recorded ses_due, and nothing
    // was decided about ses_open.
    await store.save({ id: 'eeee0001', origin: 'ordinary', completedAt: '2026-11-29T00:00:01.000Z', usedAt: '2026-11-29T00:00:01.000Z', reportSessions: new Set(['ses_report']),
      closingSessions: new Set(['ses_chosen']), publication: new Map(), final: { dispositions: [] }, profile: 'review', verification: 'none', method: { kind: 'reviewers' } });
    await store.runs.create(leftRun(first.directory, 'eeee0001', { stages: ['ses_chosen', 'ses_due', 'ses_open'].map(sessionID => ({ sessionID, role: 'azpr-review-reviewer', status: 'COMPLETE' })) }));
    await store.retrySessions('eeee0001i', ['ses_due']);
    const before = await sessionRecords(first);
    const f = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = debug; s.deletePrivateSessions = false; } });
    await f.cleanup();
    assert.equal(interruptedReceipts(f).length, 1, 'The recovery ran.');
    assert.deepEqual(await runFiles(f), [], 'The recovery was done.');
    assert.deepEqual(removals(f), [], `With deletePrivateSessions off a recovery must delete nothing (debug ${debug ? 'on' : 'off'}).`);
    assert.deepEqual(await sessionRecords(f), before, 'The records of sessions must stay as they are.');
  }
});
