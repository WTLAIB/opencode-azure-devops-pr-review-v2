// The runtime's tests, in parts (tests/runtime-*.test.mjs). This part: the record of a run, a run whose process ended first, and what a receipt says was not saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import fsPromises, { chmod, mkdir, readFile, readdir, stat, utimes, writeFile, rm } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { ROLES } from '../src/config.mjs';
import { createReviewStore, processIdentity, processState } from '../src/store.mjs';
import {
  COMPLETE, GONE, LOOKUPS, RECEIPT, UNSETTLED_ABORT_MS, deferred, eventually, findingPerFile, fixture, garbled,
  interruptedReceipts, leave, leftRun, reportSession, reviewId, runFiles, savedReview, sessionRecords,
  sleep, slowStages, within, gate, unansweredDeletion
} from './runtime-fixture.mjs';
import { replaced } from './replaced.mjs';
import { setupAzurePrReview } from '../src/runtime.mjs';
const saved = (id, at, extra = {}) => ({ id, origin: 'ordinary', completedAt: at, usedAt: at, reportSessions: new Set([`ses_report_${id}`]), publication: new Map(), final: { dispositions: [] }, profile: 'review', verification: 'none', method: { kind: 'reviewers' }, ...extra });

test('metrics for a cancellation or a manual preview are written after session cleanup', async t => {
  const { entered, release, pause } = gate(t);
  const f = await fixture(t, {
    settings(s) {
      s.performanceMetrics = true;
      s.models.review = { reviewers: ['fixture/review-a'], rater: false };
      delete s.debug;
    },
    async during({ role }) {
      if (ROLES[role].format !== 'initial') return;
      await pause();
    },
    interrupting() { release.resolve(); },
  });
  const observed = [];
  const restore = replaced(t, fsPromises, 'writeFile', write => async (path, data, options) => {
    if (String(path).startsWith(join(f.stateDirectory, 'metrics', '.azpr-'))) {
      observed.push([JSON.parse(data).status, [...f.sessions.keys()]]);
    }
    return write(path, data, options);
  });
  try {
    const stopped = f.command();
    await entered.promise;
    assert.match(await f.command('pr-stop', ''), /cancellation requested/);
    assert.match(await stopped, /\] CANCELLED/);
    const receipt = await f.command();
    const report = reportSession(receipt);
    assert.match(await f.command('pr-comment', reviewId(receipt)), /\] PREVIEW/);
    assert.deepEqual(observed, [['CANCELLED', []], ['COMPLETE', [report]], ['PREVIEW', [report]]]);
  } finally {
    restore();
  }
});

test('a stalled metrics write stops holding the receipt after one second and cannot prevent cleanup', { timeout: 5000 }, async t => {
  const f = await fixture(t, { settings(s) { s.performanceMetrics = true; delete s.debug; } });
  const entered = deferred(), release = deferred();
  let signal;
  const restore = replaced(t, fsPromises, 'writeFile', write => async (path, data, options) => {
    if (!String(path).startsWith(join(f.stateDirectory, 'metrics', '.azpr-'))) return write(path, data, options);
    signal = options?.signal;
    entered.resolve();
    await release.promise;
    throw new Error('Late refusal');
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const result = f.command();
    await entered.promise;
    assert.equal(f.sessionsFor('azpr-review-reviewer').length, 0);
    assert.equal(f.sessionsFor('azpr-review-reviewerb').length, 0);
    t.mock.timers.tick(999);
    assert.equal(signal?.aborted, false);
    t.mock.timers.tick(1);
    assert.equal(signal.aborted, true);
    t.mock.timers.reset();
    const receipt = await result;
    assert.match(receipt, COMPLETE);
    assert.deepEqual([...f.sessions.keys()], [reportSession(receipt)]);
  } finally {
    release.resolve();
    restore();
  }
});

test('a run is on record before its STARTED notice and every session before its prompt, and the record goes right before its receipt', async t => {
  const at = [];
  let f, form, created = 0;
  const look = async what => at.push([what, (await runFiles(f)).filter(name => name.endsWith('.json'))]);
  f = await fixture(t, { files: ['/src/Main.java'], runRecordHook(kind) { if (kind === 'create') created++; },
    async syntheticDelay(input) {
      if (/^\[AZPR [a-f0-9]{8}\] STARTED /.test(input.text)) {
        await look('started');
        form ??= JSON.parse(await readFile(join(f.stateDirectory, 'runs', `${/^\[AZPR ([a-f0-9]{8})\]/.exec(input.text)[1]}.json`), 'utf8'));
      } else if (RECEIPT.test(input.text)) await look('receipt');
    },
    async admitting({ session }) {
      const record = JSON.parse(await readFile(join(f.stateDirectory, 'runs', (await runFiles(f)).find(name => /^[a-f0-9]{8}\.json$/.test(name))), 'utf8'));
      at.push(['prompt', record.stages.some(stage => stage.sessionID === session.id && stage.role === session.agent && stage.status === 'RUNNING')]);
    } });
  const receipt = await f.command();
  assert.match(receipt, COMPLETE);
  const run = reviewId(receipt);
  assert.deepEqual(at.filter(([what]) => what === 'started'), [['started', [`${run}.json`]]]);
  const prompts = at.filter(([what]) => what === 'prompt');
  assert.ok(prompts.length >= 4 && prompts.every(([, named]) => named === true), JSON.stringify(at));
  assert.deepEqual(at.filter(([what]) => what === 'receipt'), [['receipt', []]], 'Gone before the receipt.');
  // What the record holds: no PR content and no setting.
  assert.deepEqual(Object.keys(form).sort(), ['conversation', 'format', 'mode', 'place', 'process', 'receiptSession', 'run', 'stages', 'startedAt']);
  assert.deepEqual([form.format, form.run, form.mode, form.conversation, form.receiptSession, form.place, form.stages], [1, run, 'review', 'ordinary', 'ordinary', { directory: f.directory, workspaceID: null }, []]);
  assert.deepEqual(form.process, processIdentity());
  // A check and a comment run alike; a command that answers at once has no record.
  at.length = 0;
  assert.match(await f.command('pr-check'), /\] READY\n/);
  assert.deepEqual(at.map(([what, names]) => [what, names.length]), [['started', 1], ['receipt', 0]]);
  at.length = 0;
  assert.match(await f.command('pr-comment', run), /\] PREVIEW; source review=/);
  assert.equal(at.filter(([what]) => what === 'started')[0][1].length, 1);
  assert.deepEqual(at.filter(([what]) => what === 'receipt'), [['receipt', []]]);
  const before = created;
  assert.match(await f.command('pr-comment', '--list'), /Reviews saved for this conversation/);
  assert.equal(created, before, 'A command that answers at once makes no record, not even one that goes again.');
  assert.deepEqual(await runFiles(f), []);
});

test('a run stopped while its record is being written sends no prompt, and a record that cannot be written leaves the run as it was, said in its receipt', async t => {
  const held = deferred();
  let holding = false;
  const f = await fixture(t, { files: ['/src/Main.java'], async runRecordHook(kind) { if (kind === 'write' && !holding) { holding = true; await held.promise; } } });
  const pending = f.command();
  try {
    await eventually(() => holding, 'The first session\'s write is held.');
    await sleep(50);
    assert.deepEqual(f.prompts(), [], 'No prompt is sent while its session\'s write is under way.');
    assert.match(await f.command('pr-stop', ''), /Authorization revoked and cancellation requested/);
  } finally { held.resolve(); }
  const cancelled = await pending;
  assert.match(cancelled, /^\[AZPR [a-f0-9]{8}\] CANCELLED/);
  assert.doesNotMatch(cancelled, /Record notice/, 'No prompt went out uncovered.');
  assert.deepEqual(f.prompts(), [], 'No session received a prompt.');
  assert.deepEqual(await runFiles(f), []);
  // The state directory refuses the record: the run goes on, and its receipt says what that means.
  const g = await fixture(t, { files: ['/src/Main.java'] });
  const runs = join(g.stateDirectory, 'runs');
  await chmod(runs, 0o500);
  try {
    const receipt = await g.command();
    assert.match(receipt, COMPLETE);
    assert.match(receipt, /\nRecord notice: this run could not be kept on record \([^)\n]+\), so had OpenCode ended while it ran, its sessions would not have been dealt with after the restart\.\n/);
  } finally { await chmod(runs, 0o700); }
  assert.doesNotMatch(await g.command(), /Record notice/);
  // STARTED waits for the record's first write, whether it succeeds or not.
  const created = deferred();
  let creating = false;
  const h = await fixture(t, { files: ['/src/Main.java'], async runRecordHook(kind) { if (kind === 'create') { creating = true; await created.promise; } } });
  const started = h.command();
  try {
    await eventually(() => creating, 'The record\'s first write is held.');
    await sleep(20);
    assert.equal(h.notices.length, 0, 'Nothing says that the run started before its record is there.');
  } finally { created.resolve(); }
  assert.match(await started, COMPLETE);
  assert.match(h.notices[0].text, /^\[AZPR [a-f0-9]{8}\] STARTED /);
  // A write that fails after the run was stopped: no prompt went out, so none went out uncovered.
  const refused = deferred();
  let refusing = false;
  const k = await fixture(t, { files: ['/src/Main.java'], async runRecordHook(kind) { if (kind === 'write' && !refusing) { refusing = true; await refused.promise; throw new Error('Fixture write refused'); } } });
  const stopping = k.command();
  try {
    await eventually(() => refusing, 'The first session\'s write is held.');
    assert.match(await k.command('pr-stop', ''), /Authorization revoked and cancellation requested/);
  } finally { refused.resolve(); }
  const stopped = await stopping;
  assert.match(stopped, /^\[AZPR [a-f0-9]{8}\] CANCELLED/);
  assert.doesNotMatch(stopped, /Record notice/, stopped);
  assert.deepEqual(k.prompts(), []);
});

test('the writes of a run\'s record go one after another, and none follows the record\'s retirement, also where a stage ends after its run', async t => {
  // 1. The write for one pass's session is held until the other pass's session is there and asks for its own write.
  const both = deferred(), log = [];
  let created = 0, begun = 0, landed = 0, overlapped = 0;
  const f = await fixture(t, { files: ['/src/Main.java'], created() { if (++created === 2) both.resolve(); },
    async runRecordHook(kind) {
      log.push(kind);
      if (kind === 'create') return;
      if (begun !== landed) overlapped++;
      if (kind !== 'write') return;
      if (++begun > 1) return;
      await within(both.promise);
      // The turns in which the other session's write is asked for.
      for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setImmediate(resolve));
    } });
  const restore = replaced(t, fsPromises, 'rename', rename => async (from, to) => {
    await rename(from, to);
    if (String(to).startsWith(join(f.stateDirectory, 'runs'))) landed++;
  });
  let receipt;
  try { receipt = await f.command(); } finally { restore(); }
  assert.match(receipt, COMPLETE);
  assert.ok(created >= 2 && begun >= 2, 'Several writes were asked for.');
  assert.equal(overlapped, 0, 'A write of a run\'s record, and its retirement, begins only once the write before it has ended.');
  assert.deepEqual([log.indexOf('create'), log.indexOf('retire')], [0, log.length - 1], `A run's record is retired once, and nothing is written of it afterwards: ${log.join()}`);
  // 2. One duplicate check failed and OpenCode is slow to answer its interrupt when a person stops the run: that stage
  //    ends, and asks for a write of its status, after the run's record has gone.
  const interrupted = gate(t), other = gate(t), files = ['/src/A.java', '/src/B.java'], late = [];
  let failing;
  const g = await fixture(t, { files, runRecordHook(kind) { late.push(kind); },
    async during({ role, session }) {
      if (ROLES[role].format !== 'dedupe') return;
      if (!failing) { failing = session.id; await within(other.entered.promise); } else await other.pause();
    },
    answer: input => (input.session.id === failing ? { $provider: 401 } : findingPerFile(files)(input)),
    async interrupting(id) { if (id === failing) await interrupted.pause(); else other.release.resolve(); } });
  const pending = g.command();
  await within(interrupted.entered.promise);
  assert.match(await g.command('pr-stop', ''), /cancellation requested/);
  const stopped = await pending;
  assert.match(stopped, /\] CANCELLED/);
  assert.deepEqual(await runFiles(g), []);
  const debug = /Private debug directory: ([^\n]+)/.exec(stopped)[1];
  const ended = async () => (await readdir(debug)).filter(name => /-dedupe\.result\.json$/.test(name)).length;
  assert.equal(await ended(), 1, 'One stage has not ended although its run has.');
  interrupted.release.resolve();
  await eventually(async () => await ended() === 2, 'The late stage ended.');
  assert.deepEqual([late.filter(kind => kind === 'retire').length, late.at(-1)], [1, 'retire'], `Nothing is written of a run's record after it was retired: ${late.join()}`);
  assert.deepEqual(await runFiles(g), [], 'A stage that ends late does not bring the record of its run back.');
});

test('an unfinished review names all of its sessions in one write before it records apart which are to be deleted', async t => {
  const f = await fixture(t, { settings: s => { s.debug.enabled = false; s.models.review.reviewers = ['fixture/review-a', 'fixture/review-b', 'fixture/review-a']; }, answer: garbled });
  const written = [];
  const restore = replaced(t, fsPromises, 'rename', rename => async (from, to) => {
    if (String(to).startsWith(join(f.stateDirectory, 'sessions'))) written.push([/-retry[^-]*\.json$/.test(String(to)) ? 'to delete' : 'kept', JSON.parse(await readFile(from, 'utf8')).sort(), f.calls.filter(call => call.kind === 'remove').length]);
    return rename(from, to);
  });
  let receipt;
  try { receipt = await f.command(); } finally { restore(); }
  assert.match(receipt, /\] PARTIAL/);
  const draft = reportSession(receipt), removed = f.calls.filter(call => call.kind === 'remove').map(call => call.sessionID).sort();
  assert.equal(removed.length, 2);
  assert.deepEqual(written[0], ['kept', [draft, ...removed].sort(), 0], 'The first write names every session of the run, before any is deleted.');
  assert.deepEqual(written.slice(1), [['to delete', removed, 0], ['kept', [draft], 0]], 'Then those to delete go on a record of their own, and the run\'s record keeps the rest.');
});

test('the next load at a run\'s place deals with a run whose process ended: its sessions go, and its conversation gets INTERRUPTED', async t => {
  const { first } = await leave(t, directory => [leftRun(directory, 'aaaa0001'),
    leftRun(directory, 'aaaa0002', { stages: [{ sessionID: 'ses_one', role: 'azpr-review-reviewer', label: 'shard 1/2', status: 'COMPLETE' }, { sessionID: 'ses_two', role: 'azpr-review-reviewer', label: 'shard 2/2', status: 'RUNNING' }] })]);
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; } });
  await g.waitFor(() => interruptedReceipts(g).length === 2);
  const [one, two] = ['aaaa0001', 'aaaa0002'].map(run => interruptedReceipts(g).find(notice => notice.text.startsWith(`[AZPR ${run}]`)));
  assert.equal(one.sessionID, 'ordinary');
  assert.equal(one.text, '[AZPR aaaa0001] INTERRUPTED\nReason: AZPR\'s record of this /pr-review says that it was still under way when its OpenCode process ended. Where a receipt of this run arrived before this one, that receipt stands.\n'
    + '- azpr-review-reviewer: INTERRUPTED; session=ses_left_aaaa0001\n\nWhere you still need a review of the PR, run /pr-review again.\n'
    + '\nSession notice: 1 reviewer session(s) of this run are gone (deleted now, or before OpenCode ended).\n'
    + '\nThis command has ended and all reviewer grants have been revoked. outputLanguage=en.');
  assert.ok(two.text.includes('\n- azpr-review-reviewer [shard 1/2]: COMPLETE; session=ses_one\n- azpr-review-reviewer [shard 2/2]: INTERRUPTED; session=ses_two\n'), two.text);
  assert.deepEqual(g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID).sort(), ['ses_left_aaaa0001', 'ses_one', 'ses_two']);
  assert.deepEqual(await runFiles(g), []);
  assert.deepEqual(await sessionRecords(g), { kept: [], retried: [], names: [] });
  // Nothing of it is offered or current: the conversation's commands go on as before.
  assert.equal(one.metadata?.azpr?.next, undefined);
  await g.cleanup();
  const h = await fixture(t, { directory: first.directory, azure: first.azure });
  await h.cleanup();
  assert.equal(interruptedReceipts(h).length, 0, 'A run is dealt with once.');
});

test('a run\'s sessions are kept on record while debugging, or left where sessions are not deleted; a review or check typed there is refused', async t => {
  const { first } = await leave(t, directory => [leftRun(directory, 'aaaa0003')]);
  const g = await fixture(t, { directory: first.directory, azure: first.azure });
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  assert.ok(interruptedReceipts(g)[0].text.includes('\nSession notice: 1 reviewer session(s) of this run are kept on record while debug.enabled is on, like those of a review that did not complete.\n'));
  assert.equal(g.calls.filter(call => call.kind === 'remove').length, 0);
  assert.deepEqual((await sessionRecords(g)).kept, [['ses_left_aaaa0003']]);
  assert.ok((await sessionRecords(g)).names[0].endsWith('-aaaa0003i.json'), 'A record of its own, apart from any its cleanup wrote.');
  await assert.rejects(g.commands.get('pr-check').execute({ sessionID: 'ses_left_aaaa0003', prompt: { text: g.azure.prUrl() }, delivery: 'steer' }), /Start a new review from your ordinary development session, not a reviewer session/);
  await g.cleanup();
  // A later load still knows it, by the kept record.
  const h = await fixture(t, { directory: first.directory, azure: first.azure });
  await assert.rejects(h.commands.get('pr-review').execute({ sessionID: 'ses_left_aaaa0003', prompt: { text: h.azure.prUrl() }, delivery: 'steer' }), /not a reviewer session/);
  await h.cleanup();
  const store = await createReviewStore({ root: first.stateDirectory });
  await store.runs.create(leftRun(first.directory, 'aaaa0004'));
  const i = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.deletePrivateSessions = false; } });
  await i.waitFor(() => interruptedReceipts(i).length === 1);
  assert.ok(interruptedReceipts(i)[0].text.includes('\nSession notice: the reviewer sessions of this run that are still there stay: AZPR deletes no private session here (deletePrivateSessions, or an OpenCode that cannot delete sessions).\n'));
  assert.deepEqual((await sessionRecords(i)).kept, [['ses_left_aaaa0003']], 'Nothing more is recorded.');
  assert.deepEqual(await runFiles(i), []);
});

test('a recovery removes its claim before it delivers INTERRUPTED', async t => {
  const review = 'aaaa0005', runs = ['aaaa0006', 'aaaa0007'];
  const { first } = await leave(t, directory => [leftRun(directory, runs[0]), leftRun(directory, runs[1], { mode: 'comment', review, publishes: false, stages: [] })]);
  const there = new Map();
  let g;
  g = await fixture(t, { directory: first.directory, azure: first.azure, async syntheticDelay({ text }) {
    const run = /^\[AZPR ([a-f0-9]{8})\] INTERRUPTED/.exec(text)?.[1];
    if (run) there.set(run, (await readdir(join(first.stateDirectory, 'runs'))).filter(name => name.startsWith(run)));
  } });
  await g.waitFor(() => interruptedReceipts(g).length === 2);
  assert.deepEqual([...there].sort(), runs.map(run => [run, []]), 'Neither the record nor the claim of a run is there when its INTERRUPTED goes out.');
});

test('a record names nothing where one of its stages is its conversation, or the session its receipt goes to', async t => {
  // Only a comment run's receipt can go to another session than its conversation.
  const comment = sessionID => ({ mode: 'comment', review: 'eeee1000', publishes: false, conversation: 'ordinary', receiptSession: 'ses_typed',
    stages: [{ sessionID, role: 'azpr-review-comment-plan', label: 'page 1/1', status: 'RUNNING' }] });
  const { first } = await leave(t, directory => [leftRun(directory, 'eeee1001', comment('ordinary')), leftRun(directory, 'eeee1002', comment('ses_typed')), leftRun(directory, 'eeee1003', comment('ses_page'))]);
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; } });
  await g.cleanup();
  const receipts = interruptedReceipts(g).map(notice => [notice.text.slice(6, 14), notice.sessionID]);
  assert.equal(receipts.some(([run]) => run === 'eeee1001'), false, 'No run is taken from a record whose stage is its conversation.');
  assert.equal(receipts.some(([run]) => run === 'eeee1002'), false, 'No run is taken from a record whose stage is the session its receipt goes to.');
  assert.deepEqual(receipts, [['eeee1003', 'ses_typed']]);
  assert.deepEqual(g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID), ['ses_page'], 'Neither session is deleted.');
  assert.deepEqual(await runFiles(g), ['eeee1001.json', 'eeee1002.json']);
});

test('a run is left alone where its process may still be there, or is not of this place and machine; one whose pid another process took is dealt with', async t => {
  const own = processIdentity();
  const unknown = 777777;
  const { first, store } = await leave(t, directory => [
    leftRun(directory, 'bbbb0001', { process: own }),
    leftRun(directory, 'bbbb0002', { process: { ...own, pid: GONE, host: `${own.host}-other` } }),
    leftRun(directory, 'bbbb0003', { place: { directory: `${directory}-other`, workspaceID: null } }),
    leftRun(directory, 'bbbb0004', { place: { directory, workspaceID: 'wrk_other' } }),
    leftRun(directory, 'bbbb0005', { process: { pid: process.pid, host: own.host } }),
    leftRun(directory, 'bbbb0006', { process: { pid: unknown, host: own.host } }),
    ...(own.start ? [leftRun(directory, 'bbbb0007', { process: { ...own, start: String(Number(own.start) + 1) } })] : []),
    ...(own.boot ? [leftRun(directory, 'bbbb0008', { process: { ...own, boot: '00000000-0000-0000-0000-000000000000' } })] : []),
    leftRun(directory, 'bbbb0009'),
  ]);
  // One that a loader claimed and that ended before it was done; one of another machine that a loader of this one
  // claimed (no loader does: it is claimed only where it is of this machine); one whose record is not of this version.
  const claim = await store.runs.claim('bbbb0009.json', { pid: GONE, host: own.host });
  await store.runs.create(leftRun(first.directory, 'bbbb000b', { process: { pid: GONE, host: `${own.host}-other` } }));
  const foreign = await store.runs.claim('bbbb000b.json', { pid: GONE, host: own.host });
  await writeFile(join(first.stateDirectory, 'runs', 'bbbb000a.json'), JSON.stringify({ ...leftRun(first.directory, 'bbbb000a'), format: 2 }));
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; },
    processState: (identity, current) => (identity.pid === unknown ? 'unknown' : processState(identity, current)) });
  await g.cleanup();
  const handled = ['bbbb0009', ...(own.start ? ['bbbb0007'] : []), ...(own.boot ? ['bbbb0008'] : [])].sort();
  assert.deepEqual(interruptedReceipts(g).map(notice => notice.text.slice(6, 14)).sort(), handled);
  assert.deepEqual(g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID).sort(), handled.map(run => `ses_left_${run}`));
  assert.deepEqual(await runFiles(g), ['bbbb0001.json', 'bbbb0002.json', 'bbbb0003.json', 'bbbb0004.json', 'bbbb0005.json', 'bbbb0006.json', 'bbbb000a.json', foreign].sort());
  assert.equal(claim.startsWith('bbbb0009.claim.'), true);
  // Their sessions are AZPR's all the same: no review starts in one.
  await assert.rejects(g.commands.get('pr-check').execute({ sessionID: 'ses_left_bbbb0001', prompt: { text: g.azure.prUrl() }, delivery: 'steer' }), /not a reviewer session/);
  // Records that say what the writer never writes decide nothing: an identity whose boot or start time is no value
  // of `processIdentity`, a comment run that does not say whether it publishes, an end that is not `true`.
  const odd = await leave(t, directory => [
    leftRun(directory, 'bbbb0011', { process: { ...own, boot: '' } }),
    leftRun(directory, 'bbbb0016', { process: { ...own, boot: 'deadbeef' } }),
    leftRun(directory, 'bbbb0012', { process: { ...own, start: 'later' } }),
    leftRun(directory, 'bbbb0013', { mode: 'comment', review: 'bbbb0001', stages: [] }),
    leftRun(directory, 'bbbb0014', { ended: 'false' }),
  ]);
  const m = await fixture(t, { directory: odd.first.directory, azure: odd.first.azure, settings: s => { s.debug.enabled = false; } });
  await m.cleanup();
  assert.deepEqual([interruptedReceipts(m).length, m.calls.filter(call => call.kind === 'remove').length], [0, 0]);
});

test('one loader deals with a run, also where two load at once; a load that cannot read what owns sessions deals with none', async t => {
  const { first } = await leave(t, directory => [leftRun(directory, 'cccc0001')]);
  const sessions = join(first.stateDirectory, 'sessions');
  await chmod(sessions, 0o000);
  let blind;
  try {
    blind = await fixture(t, { directory: first.directory, azure: first.azure });
    await blind.cleanup();
  } finally { await chmod(sessions, 0o700); }
  assert.deepEqual([interruptedReceipts(blind).length, await runFiles(blind)], [0, ['cccc0001.json']]);
  // Two loads at once: the first has decided that the run's process ended, and claims it only after the second did.
  const decided = deferred(), go = deferred();
  const g = await fixture(t, { directory: first.directory, azure: first.azure, async processState(identity, current) { decided.resolve(); await go.promise; return processState(identity, current); } });
  try {
    await decided.promise;
    const h = await fixture(t, { directory: first.directory, azure: first.azure });
    await h.cleanup();
    assert.equal(interruptedReceipts(h).length, 1);
  } finally { go.resolve(); }
  await g.cleanup();
  assert.equal(interruptedReceipts(g).length, 0, 'The second loader delivers none.');
  assert.deepEqual(await runFiles(g), []);
});

test('an interrupted run says what its record knows: a saved review, a comment run, a run that had its receipt, sessions that other records own', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; } });
  const receipt = await f.command();
  const review = reviewId(receipt), report = reportSession(receipt);
  await f.cleanup();
  const store = await createReviewStore({ root: f.stateDirectory });
  // As if the process had ended after the review was saved and before its receipt; and during a comment run of it.
  await store.runs.create(leftRun(f.directory, review, { stages: [{ sessionID: report, role: 'azpr-review-rating', status: 'COMPLETE' }, { sessionID: 'ses_extra', role: 'azpr-review-reviewer', status: 'COMPLETE' }] }));
  await store.runs.create(leftRun(f.directory, 'dddd0001', { mode: 'comment', review, publishes: true, stages: [{ sessionID: 'ses_page', role: 'azpr-review-comment-plan', label: 'page 1/1', status: 'RUNNING' }] }));
  await store.runs.create(leftRun(f.directory, 'dddd0002', { mode: 'comment', review, publishes: false, stages: [] }));
  // One that had delivered its receipt, whose cleanup could not record a session; one whose session a kept record
  // owns; a check, which has no session; and records that contradict what a run is: a stage that is the conversation
  // itself, a check with a session, a stage of a role that is none of AZPR's.
  await store.runs.create(leftRun(f.directory, 'dddd0003', { ended: true }));
  await store.keepSessions('eeee0001', ['ses_left_dddd0004']);
  await store.runs.create(leftRun(f.directory, 'dddd0004'));
  await store.runs.create(leftRun(f.directory, 'dddd0005', { mode: 'check', stages: [] }));
  await store.runs.create(leftRun(f.directory, 'dddd0006', { stages: [{ sessionID: 'ordinary', role: 'azpr-review-reviewer', status: 'RUNNING' }] }));
  await store.runs.create(leftRun(f.directory, 'dddd0007', { mode: 'check' }));
  await store.runs.create(leftRun(f.directory, 'dddd0008', { stages: [{ sessionID: 'ses_build', role: 'build', status: 'RUNNING' }] }));
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.debug.enabled = false; } });
  await g.cleanup();
  const text = run => interruptedReceipts(g).find(notice => notice.text.startsWith(`[AZPR ${run}]`))?.text;
  assert.ok(text(review).includes(`\nReview ${review} was saved before OpenCode ended: /pr-comment ${review} --show shows its saved preview, or says how to plan one.\n`), text(review));
  assert.ok(text('dddd0001').startsWith(`[AZPR dddd0001] INTERRUPTED; source review=${review}\nReason: AZPR's record of this /pr-comment says that it was still under way when its OpenCode process ended. Where a receipt of this run arrived before this one, that receipt stands.\n- azpr-review-comment-plan [page 1/1]: INTERRUPTED; session=ses_page\nActed on review ${review} (/pr-review) of PR #123 in proj/repo.\n\nComments it posted before OpenCode ended stay on the PR. Read the preview with /pr-comment ${review} --show before you publish again: publication skips the comments whose markers it finds on the PR, and an automatic one may have held items for a person.\n`), text('dddd0001'));
  assert.ok(text('dddd0002').includes(`\nIt posted nothing (a preview). /pr-comment ${review} --show shows the review's saved preview if there is one, and /pr-comment ${review} plans one.\n`), text('dddd0002'));
  assert.equal(text('dddd0003'), undefined, 'A run that had its receipt gets none.');
  assert.ok(text('dddd0004').includes('\nWhere you still need a review of the PR, run /pr-review again.\n') && !text('dddd0004').includes('Session notice'), text('dddd0004'));
  assert.ok(text('dddd0005').includes('\nWhere you still need its answer, run /pr-check again.\n'), text('dddd0005'));
  for (const run of ['dddd0006', 'dddd0007', 'dddd0008']) assert.equal(text(run), undefined, run);
  const removed = g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID);
  assert.deepEqual(removed.filter(id => [report, 'ses_left_dddd0004', 'ordinary', 'ses_left_dddd0007', 'ses_build'].includes(id)), [], 'What another record owns, or a record that is no run\'s names, is left alone.');
  // A record that contradicts what a run is names no private session: the conversation takes its commands.
  assert.match(await (async () => { const h = await fixture(t, { directory: f.directory, azure: f.azure }); try { return await h.command('pr-check'); } finally { await h.cleanup(); } })(), /\] READY\n/);
  for (const id of ['ses_extra', 'ses_page', 'ses_left_dddd0003']) assert.ok(removed.includes(id), id);
  assert.deepEqual(await runFiles(g), ['dddd0006.json', 'dddd0007.json', 'dddd0008.json']);
  // The review's own session works as before.
  const h = await fixture(t, { directory: f.directory, azure: f.azure });
  assert.match(await h.command('pr-comment', '--list', report), /Reviews saved for this conversation \(1\)/);
});

test('a review or a check is refused in one of AZPR\'s sessions that no record names, known by its stored agent; other commands work there', async t => {
  let g;
  g = await fixture(t, { conversation: sessionID => {
    if (sessionID === 'ses_unreadable') throw new Error('Fixture lookup failed');
    return { id: sessionID, location: { directory: g.directory }, ...(sessionID === 'ses_orphan' ? { agent: 'azpr-review-reviewerb' } : {}) };
  } });
  for (const name of ['pr-review', 'pr-deep', 'pr-check']) {
    await assert.rejects(g.commands.get(name).execute({ sessionID: 'ses_orphan', prompt: { text: g.azure.prUrl() }, delivery: 'steer' }), /^Error: \[AZPR\] Start a new review from your ordinary development session, not a reviewer session\.$/, name);
  }
  assert.equal(g.notices.filter(notice => notice.sessionID === 'ses_orphan').length, 0, 'A refused command leaves no notice.');
  assert.match(await g.command('pr-review', '--help', 'ses_orphan'), /^\[AZPR\] \/pr-review <Azure DevOps PR URL>/);
  assert.match(await g.command('pr-comment', '--list', 'ses_orphan'), /^\[AZPR\] /);
  // Where the session cannot be read, the command goes on as before.
  assert.match(await g.command('pr-check', g.azure.prUrl(), 'ses_unreadable'), /\] READY\n/);
});

test('a session whose deletion was never answered is tried again at every pass from its run\'s record, whatever the review\'s record says, without writing the review', async t => {
  const f = await unansweredDeletion(t);
  // The pass after the run tries the session again in this process too, and writes its record once OpenCode has not
  // answered: the later process starts after that write, so that the two do not race over the record.
  const passWrote = deferred();
  let writes = 0;
  const restore = replaced(t, fsPromises, 'rename', original => async (from, to, ...rest) => {
    const done = await original(from, to, ...rest);
    if (/-retry[0-9a-f]{8}u\.json$/.test(String(to)) && ++writes === 2) passWrote.resolve();
    return done;
  });
  const review = reviewId(await f.command());
  assert.equal(await within(passWrote.promise.then(() => 'written')), 'written', 'The pass after the run wrote the record again.');
  restore();
  await f.cleanup();
  // Another process saves the review from a copy it read before the cleanup ended, which does not list the session.
  const file = join(f.stateDirectory, 'reviews', `${review}.json`), other = await createReviewStore({ root: f.stateDirectory });
  const [saved] = (await other.load()).filter(item => item.id === review);
  assert.deepEqual([...saved.closingSessions], [f.unanswered]);
  await other.save({ ...saved, closingSessions: undefined, usedAt: '2030-01-01T00:00:00.000Z' });
  const newer = await readFile(file, 'utf8');
  // A later process: OpenCode refuses the deletion at first (the session is still there), later carries it out.
  let refuse = true;
  const tried = [];
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.debug.enabled = false; },
    remove(sessionID) { tried.push(sessionID); if (refuse && sessionID === f.unanswered) throw new Error('Fixture deletion refused'); } });
  await eventually(() => tried.includes(f.unanswered), 'Tried again at the pass after the load.');
  const typed = () => g.commands.get('pr-comment').execute({ sessionID: f.unanswered, prompt: { text: '--list' }, delivery: 'steer' });
  await assert.rejects(typed(), /This reviewer session is being deleted/);
  refuse = false;
  assert.match(await g.command('pr-check'), /\] READY\n/);
  await eventually(() => tried.filter(id => id === f.unanswered).length === 2, 'And again at the pass after a run.');
  await eventually(async () => !(await sessionRecords(g)).retried.length, 'Once OpenCode deleted it, its record goes.');
  assert.match(await g.command('pr-check'), /\] READY\n/);
  await g.cleanup();
  assert.equal(tried.filter(id => id === f.unanswered).length, 2, 'It is not tried again.');
  assert.equal(await readFile(file, 'utf8'), newer, 'The review\'s record is not written for this.');
});
test('a run whose cleanup could not put a session that is still there on a record keeps its own record, marked as ended', async t => {
  // The session that keeps the draft stays, and no record of sessions can be written (the state directory refuses it).
  const f = await fixture(t, { settings: s => { s.debug.enabled = false; }, answer: garbled });
  await chmod(join(f.stateDirectory, 'sessions'), 0o500);
  let receipt;
  try { receipt = await f.command(); } finally { await chmod(join(f.stateDirectory, 'sessions'), 0o700); }
  assert.match(receipt, /\] PARTIAL/);
  const run = reviewId(receipt);
  assert.deepEqual(await runFiles(f), [`${run}.json`]);
  const record = JSON.parse(await readFile(join(f.stateDirectory, 'runs', `${run}.json`), 'utf8'));
  assert.equal(record.ended, true);
  assert.ok(record.stages.every(stage => stage.status !== 'RUNNING'), 'Every stage had ended.');
  // Where the records can be written, nothing stays.
  const g = await fixture(t, { settings: s => { s.debug.enabled = false; }, answer: garbled });
  assert.match(await g.command(), /\] PARTIAL/);
  assert.deepEqual(await runFiles(g), []);
});

test('a receipt names what the run could not save, as it stands when the receipt goes out', async t => {
  const reviews = f => join(f.stateDirectory, 'reviews');
  const fresh = async f => { const h = await fixture(t, { directory: f.directory, azure: f.azure }); const list = await h.command('pr-comment', '--list'); await h.cleanup(); return list; };
  // 1. No save of a new review succeeds: it is kept in this process only, and a later process does not find it.
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; } });
  await chmod(reviews(f), 0o500);
  let lost;
  try { lost = await f.command(); } finally { await chmod(reviews(f), 0o700); }
  assert.match(lost, COMPLETE);
  assert.ok(lost.includes(`\nSave notice: review ${reviewId(lost)} could not be saved, so it is kept in this OpenCode process only: after a restart, /pr-comment does not find it.\n`), lost);
  assert.doesNotMatch(lost, /after an OpenCode restart, name the review ID/);
  // The session that holds its report may be deleted after a restart, so the receipt encloses the report as well.
  assert.ok(lost.includes(`\nReport delivery: report queued to session=${reportSession(lost)}.\nThe review could not be saved, so that session may be deleted after an OpenCode restart: the report is enclosed below as well.\n`), lost);
  assert.match(lost, /\nReport data:\n<azpr_report_data>\n/);
  // Neither the enclosed report nor the receipt says that this review survives a restart.
  assert.doesNotMatch(lost, /survive an OpenCode restart/);
  assert.equal(lost.split('This review could not be saved, so it is kept in this OpenCode process only: after a restart, `/pr-comment` does not find it.').length - 1, 2, lost);
  // Its sessions are on no record that a later process would find: the run's own record stays, marked as ended, so
  // that a later load deletes them and sends no second receipt.
  assert.deepEqual([(await runFiles(f)), JSON.parse(await readFile(join(f.stateDirectory, 'runs', `${reviewId(lost)}.json`), 'utf8')).ended], [[`${reviewId(lost)}.json`], true]);
  await f.cleanup();
  assert.doesNotMatch(await fresh(f), new RegExp(reviewId(lost)));
  // 2. The first save fails and the one with the choice succeeds: nothing to say. 3. The other way round: only the choice.
  for (const [first, second] of [[0o500, 0o700], [0o700, 0o500]]) {
    let g;
    g = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, async remove() { await chmod(reviews(g), second); } });
    await chmod(reviews(g), first);
    let receipt;
    try { receipt = await g.command(); } finally { await chmod(reviews(g), 0o700); }
    assert.match(receipt, COMPLETE);
    assert.doesNotMatch(receipt, /Save notice/);
    assert.equal(receipt.includes('\nThis review is the current one for now, but that choice could not be saved: after an OpenCode restart, name the review ID.\n'), second === 0o500, receipt);
    await g.cleanup();
    assert.match(await fresh(g), new RegExp(reviewId(receipt)));
  }
  // 3b. Another review is used here while this one's cleanup runs, and this one's choice cannot be saved: after a
  //     restart, a command without an ID acts on the other review, as the notice warns.
  let k, earlier, usedEarlier = false;
  k = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, async remove() {
    if (earlier && !usedEarlier) { usedEarlier = true; await k.command('pr-comment', `${earlier} --show`); await chmod(reviews(k), 0o500); }
  } });
  earlier = reviewId(await k.command());
  let later;
  try { later = await k.command(); } finally { await chmod(reviews(k), 0o700); }
  assert.ok(usedEarlier && later.includes('\nThis review is the current one for now, but that choice could not be saved: after an OpenCode restart, name the review ID.\n'), later);
  await k.cleanup();
  const reloaded = await fixture(t, { directory: k.directory, azure: k.azure });
  const shown = await reloaded.command('pr-comment', '--show');
  await reloaded.cleanup();
  assert.ok(shown.includes(earlier) && !shown.includes(reviewId(later)), shown);
  // 4. A comment run whose saves fail: the preview and the choice.
  const h = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await h.command());
  await chmod(reviews(h), 0o500);
  let preview;
  try { preview = await h.command('pr-comment', review); } finally { await chmod(reviews(h), 0o700); }
  assert.match(preview, /\] PREVIEW; source review=/);
  const notes = `\nSave notice: this preview could not be saved: after an OpenCode restart, /pr-comment ${review} plans it again.\n`;
  assert.ok(preview.includes(`\nThis review is the current one for now, but that choice could not be saved: after an OpenCode restart, name the review ID.\n${notes}\n<azpr_comment_data>\n`), preview);
  await h.cleanup();
  const i = await fixture(t, { directory: h.directory, azure: h.azure });
  assert.match(await i.command('pr-comment', `${review} --show`), /has no saved preview/);
  await i.cleanup();
  // 5. A comment run whose last save fails while the save of the choice after the run succeeds: nothing to say.
  let armed = false, usedAtArm, lastUsed, failed = 0;
  let j;
  j = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; },
    // The planner's session is deleted in the run's cleanup: the save after that with another choice is the run's own.
    remove() { if (!armed) { armed = true; usedAtArm = lastUsed; } } });
  const other = reviewId(await j.command());
  const restore = replaced(t, fsPromises, 'writeFile', original => async (file, data, ...rest) => {
    if (String(file).startsWith(join(j.stateDirectory, 'reviews', `${other}.json.`))) {
      const used = (() => { try { return JSON.parse(JSON.parse(data).body).usedAt; } catch { return undefined; } })();
      if (armed && failed === 0 && used !== usedAtArm) { failed++; throw Object.assign(new Error('Fixture disk error'), { code: 'EIO' }); }
      lastUsed = used;
    }
    return original(file, data, ...rest);
  });
  let comment;
  try { armed = false; comment = await j.command('pr-comment', other); } finally { restore(); }
  assert.equal(failed, 1, 'The save with the run\'s own choice failed.');
  assert.match(comment, /\] PREVIEW; source review=/);
  assert.doesNotMatch(comment, /Save notice|choice could not be saved/, comment);
});

test('a comment run retires its record before it chooses its review, so that the receipt that arrives last names the review commands act on', async t => {
  let hold = false;
  const held = deferred(), entered = deferred();
  const f = await fixture(t, { files: ['/src/Main.java'], async runRecordHook(kind) { if (kind === 'retire' && hold) { hold = false; entered.resolve(); await held.promise; } } });
  const first = reviewId(await f.command());
  const second = reviewId(await f.command('pr-review', f.azure.prUrl(), 'ordinary'));
  hold = true;
  const preview = f.command('pr-comment', first);
  try {
    await entered.promise;
    // Meanwhile a person shows the other review's preview: that review is the current one for now.
    assert.match(await f.command('pr-comment', `${second} --show`), new RegExp(`^\\[AZPR\\] (?:Saved preview of review ${second}|Review ${second} has no saved preview)`));
  } finally { held.resolve(); }
  assert.match(await preview, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] PREVIEW; source review=${first}\\n`));
  // The receipt that arrived last is the first review's, and that is the review a command without an ID acts on.
  assert.match(await f.command('pr-comment', '--show'), new RegExp(`^\\[AZPR\\] Saved preview of review ${first}\\b`));
});

test('a run saves its counters, retires its record and only then chooses the current review', async t => {
  let log = [], bad = false, f;
  f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.performanceMetrics = true; s.debug.enabled = false; },
    answer: input => (bad ? garbled(input) : undefined), runRecordHook(kind) { if (kind === 'retire') log.push(kind); },
    syntheticDelay({ text }) { if (RECEIPT.test(text)) log.push('receipt'); } });
  // Each save of a review by the use it carries.
  const restore = replaced(t, fsPromises, 'rename', rename => async (from, to) => {
    if (String(to).startsWith(join(f.stateDirectory, 'reviews'))) log.push({ used: JSON.parse(JSON.parse(await readFile(from, 'utf8')).body).usedAt });
    await rename(from, to);
    if (String(to).startsWith(join(f.stateDirectory, 'metrics'))) log.push('counters');
  });
  const steps = () => log.filter(entry => typeof entry === 'string');
  const chosen = what => {
    const at = log.indexOf('retire'), uses = entries => new Set(entries.filter(entry => typeof entry === 'object').map(entry => entry.used));
    const before = uses(log.slice(0, at)), after = [...uses(log.slice(at))];
    assert.ok(before.size > 0 && after.length === 1 && after[0] !== undefined && !before.has(after[0]), `${what} chooses itself only once its record is retired: ${JSON.stringify(log)}`);
  };
  try {
    const receipt = await f.command();
    assert.match(receipt, COMPLETE);
    assert.deepEqual(steps(), ['counters', 'retire', 'receipt'], 'A review saves its counters before its record goes.');
    chosen('A review');
    log = [];
    assert.match(await f.command('pr-comment', reviewId(receipt)), /\] PREVIEW; source review=/);
    assert.deepEqual(steps(), ['counters', 'retire', 'receipt'], 'A comment run saves its counters before its record goes.');
    chosen('The review of a comment run');
    log = [];
    bad = true;
    assert.match(await f.command(), /\] PARTIAL/);
    assert.deepEqual(steps(), ['counters', 'retire', 'receipt'], 'An unfinished review saves its counters before its record goes.');
  } finally { restore(); }
});

test('where sessions are not deleted, a run\'s record goes whatever could be saved of its review', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; s.deletePrivateSessions = false; } });
  const reviews = join(f.stateDirectory, 'reviews');
  for (const mode of [0o700, 0o500]) {
    await chmod(reviews, mode);
    try {
      const receipt = await f.command();
      assert.match(receipt, COMPLETE);
      assert.equal(/Save notice: review /.test(receipt), mode === 0o500);
      assert.deepEqual(await runFiles(f), [], 'The record of a review goes.');
      assert.match(await f.command('pr-comment', reviewId(receipt)), /\] PREVIEW; source review=/);
      assert.deepEqual(await runFiles(f), [], 'The record of a comment run goes.');
    } finally { await chmod(reviews, 0o700); }
  }
  assert.equal(f.calls.filter(call => call.kind === 'remove').length, 0);
});

test('a save of a review that was evicted does not bring its record back, whether it was under way or still waiting', async t => {
  const { first, store } = await leave(t, () => [], { files: ['/src/Main.java'] });
  for (let n = 0; n < 20; n++) await store.save(saved(`dddd10${String(n).padStart(2, '0')}`, `2026-11-29T00:01:${String(n).padStart(2, '0')}.000Z`));
  const evicted = 'dddd1000', { entered, release, pause } = gate(t);
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; } });
  let saves = 0;
  const restore = replaced(t, fsPromises, 'writeFile', write => async (path, ...rest) => {
    if (String(path).startsWith(join(first.stateDirectory, 'reviews', `${evicted}.json`)) && ++saves === 1) await pause();
    return write(path, ...rest);
  });
  try {
    // A person shows the oldest review twice: the first choice is being saved, and the save of the second one waits.
    const shown = [g.command('pr-comment', `${evicted} --show`)];
    await within(entered.promise);
    shown.push(g.command('pr-comment', `${evicted} --show`));
    // A review completes elsewhere: the oldest one is no longer kept.
    const newer = g.command('pr-review', g.azure.prUrl(), 'elsewhere');
    await eventually(async () => !(await g.command('pr-comment', '--list')).includes(evicted), 'The oldest review is evicted.');
    // Other commands run from start to end while the save is still under way.
    for (let n = 0; n < 2; n++) assert.match(await g.command('pr-check', g.azure.prUrl(), 'another'), /\] READY\n/);
    release.resolve();
    await Promise.all(shown);
    assert.match(await newer, COMPLETE);
  } finally { restore(); }
  await g.cleanup();
  assert.equal(saves, 1, 'A save that waited is refused once its review was evicted.');
  const left = await readdir(join(first.stateDirectory, 'reviews'));
  assert.deepEqual([left.length, left.some(name => name.startsWith(evicted))], [20, false], 'The record of the evicted review is gone.');
});

test('a recovery acts on the record it claimed, as it is then, and on what owns sessions as the disk says then', async t => {
  const { first, store } = await leave(t, directory => [leftRun(directory, 'ffff0001'), leftRun(directory, 'ffff0002', { stages: [{ sessionID: 'ses_report', role: 'azpr-review-rating', status: 'COMPLETE' }] })]);
  const paused = deferred(), go = deferred();
  let asked = 0;
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; },
    async processState(identity, current) { if (asked++ === 0) { paused.resolve(); await go.promise; } return processState(identity, current); } });
  try {
    await paused.promise;
    // After this load read the records, their process wrote them once more before it ended: one now names a second
    // session, and the other saved its review, whose report session it is.
    await store.runs.write(leftRun(first.directory, 'ffff0001', { stages: [{ sessionID: 'ses_left_ffff0001', role: 'azpr-review-reviewer', status: 'COMPLETE' }, { sessionID: 'ses_later', role: 'azpr-review-reviewerb', status: 'RUNNING' }] }));
    await store.save({ id: 'ffff0002', origin: 'ordinary', completedAt: '2026-11-29T00:00:00.000Z', reportSessions: new Set(['ses_report']), publication: new Map(), final: { dispositions: [] }, profile: 'review', verification: 'none', method: { kind: 'reviewers' } });
  } finally { go.resolve(); }
  await g.waitFor(() => interruptedReceipts(g).length === 2);
  // The review that the receipt names can be shown here, although this load read the reviews before it was saved.
  assert.match(await g.command('pr-comment', 'ffff0002 --show'), /^\[AZPR\] Review ffff0002 has no saved preview\b/);
  await g.cleanup();
  const removed = g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID).sort();
  assert.deepEqual(removed, ['ses_later', 'ses_left_ffff0001']);
  const text = run => interruptedReceipts(g).find(notice => notice.text.startsWith(`[AZPR ${run}]`))?.text ?? '';
  assert.ok(text('ffff0001').includes('\n- azpr-review-reviewer: COMPLETE; session=ses_left_ffff0001\n- azpr-review-reviewerb: INTERRUPTED; session=ses_later\n'), text('ffff0001'));
  assert.ok(text('ffff0002').includes('\nReview ffff0002 was saved before OpenCode ended'), text('ffff0002'));
  // A review whose file cannot be read decides nothing: the run is given back under its own name for a later load.
  await store.runs.create(leftRun(first.directory, 'ffff0003'));
  await store.save({ id: 'ffff0003', origin: 'ordinary', completedAt: '2026-11-29T00:00:01.000Z', reportSessions: new Set(['ses_other']), publication: new Map(), final: { dispositions: [] } });
  const file = join(first.stateDirectory, 'reviews', 'ffff0003.json');
  await chmod(file, 0o000);
  let h;
  try { h = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; } }); await h.cleanup(); }
  finally { await chmod(file, 0o600); }
  assert.deepEqual([interruptedReceipts(h).length, h.calls.filter(call => call.kind === 'remove' && call.sessionID === 'ses_left_ffff0003').length], [0, 0]);
  assert.deepEqual(await runFiles(h), ['ffff0003.json']);
  await rm(join(first.stateDirectory, 'runs', 'ffff0003.json'));
  // The record found after the claim is of another process than the one found ended (a run of the same ID): given back.
  await store.runs.create(leftRun(first.directory, 'ffff0004'));
  const held = deferred(), resume = deferred();
  let looks = 0;
  const i = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; },
    async processState(identity, current) { if (looks++ === 0) { held.resolve(); await resume.promise; } return processState(identity, current); } });
  try {
    await held.promise;
    await store.runs.write(leftRun(first.directory, 'ffff0004', { process: { pid: GONE - 1, host: hostname() } }));
  } finally { resume.resolve(); }
  await i.cleanup();
  assert.deepEqual([interruptedReceipts(i).length, i.calls.filter(call => call.kind === 'remove').length], [0, 0]);
  assert.deepEqual(await runFiles(i), ['ffff0004.json']);
  await rm(join(first.stateDirectory, 'runs', 'ffff0004.json'));
  // A session that only the record found after the claim names is a private session here, also where it is kept.
  await store.runs.create(leftRun(first.directory, 'ffff0005'));
  const wait = deferred(), on = deferred();
  let seen = 0;
  const j = await fixture(t, { directory: first.directory, azure: first.azure,
    async processState(identity, current) { if (seen++ === 0) { wait.resolve(); await on.promise; } return processState(identity, current); } });
  try {
    await wait.promise;
    await store.runs.write(leftRun(first.directory, 'ffff0005', { stages: [{ sessionID: 'ses_found', role: 'azpr-review-reviewer', status: 'RUNNING' }] }));
  } finally { on.resolve(); }
  await j.waitFor(() => interruptedReceipts(j).length === 1);
  await assert.rejects(j.commands.get('pr-check').execute({ sessionID: 'ses_found', prompt: { text: j.azure.prUrl() }, delivery: 'steer' }), /not a reviewer session/);
});

test('a recovery that ended before it was done is taken up with what it had left, by the next loader alone', async t => {
  const own = processIdentity();
  const { first, store } = await leave(t, directory => [leftRun(directory, 'ffff0004', { stages: [{ sessionID: 'ses_a', role: 'azpr-review-reviewer', status: 'RUNNING' }, { sessionID: 'ses_b', role: 'azpr-review-reviewerb', status: 'RUNNING' }] })]);
  // The loader before deleted ses_b, could not delete ses_a, recorded that, and ended with its claim in place.
  await store.retrySessions('ffff0004i', ['ses_a']);
  await store.runs.claim('ffff0004.json', { pid: GONE, host: own.host });
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; },
    remove(sessionID) { if (sessionID === 'ses_a') throw new Error('Fixture deletion refused'); } });
  await g.cleanup();
  assert.equal(interruptedReceipts(g).length, 1);
  assert.deepEqual((await sessionRecords(g)).retried, [['ses_a']], 'What could not be deleted is still on record.');
  assert.ok(interruptedReceipts(g)[0].text.includes(' 1 could not be deleted yet: they take no commands, and AZPR tries again after every run.'), interruptedReceipts(g)[0].text);
  assert.deepEqual(await runFiles(g), []);
  // While debugging, what that earlier recovery recorded as still to be deleted is deleted all the same; the rest is kept.
  const later = await leave(t, directory => [leftRun(directory, 'ffff0006', { stages: [{ sessionID: 'ses_c', role: 'azpr-review-reviewer', status: 'RUNNING' }, { sessionID: 'ses_d', role: 'azpr-review-reviewerb', status: 'RUNNING' }] })]);
  await later.store.retrySessions('ffff0006i', ['ses_c']);
  await later.store.runs.claim('ffff0006.json', { pid: GONE, host: own.host });
  const h = await fixture(t, { directory: later.first.directory, azure: later.first.azure });
  await h.cleanup();
  assert.deepEqual(h.calls.filter(call => call.kind === 'remove').map(call => call.sessionID), ['ses_c']);
  assert.deepEqual((await sessionRecords(h)).kept, [['ses_d']]);
  // Where the record of what is still to be deleted cannot be written, a session that was closed already stays closed.
  const third = await leave(t, directory => [leftRun(directory, 'ffff0007', { stages: [{ sessionID: 'ses_e', role: 'azpr-review-reviewer', status: 'RUNNING' }] })]);
  await third.store.retrySessions('ffff0007i', ['ses_e']);
  await third.store.runs.claim('ffff0007.json', { pid: GONE, host: own.host });
  const sessions = join(third.first.stateDirectory, 'sessions');
  await chmod(sessions, 0o500);
  let k;
  try {
    k = await fixture(t, { directory: third.first.directory, azure: third.first.azure, settings: s => { s.debug.enabled = false; } });
    await eventually(async () => (await runFiles(k)).includes('ffff0007.json'), 'The recovery gave its claim back.');
    await assert.rejects(k.commands.get('pr-comment').execute({ sessionID: 'ses_e', prompt: { text: '--list' }, delivery: 'steer' }), /This reviewer session is being deleted/, 'It stays closed in the process whose write failed.');
    await k.cleanup();
  } finally { await chmod(sessions, 0o700); }
  const l = await fixture(t, { directory: third.first.directory, azure: third.first.azure, settings: s => { s.debug.enabled = false; }, remove() { throw new Error('Fixture deletion refused'); } });
  await assert.rejects(l.commands.get('pr-comment').execute({ sessionID: 'ses_e', prompt: { text: '--list' }, delivery: 'steer' }), /This reviewer session is being deleted/);
  assert.equal(interruptedReceipts(k).length, 0, 'Nothing was decided while its record could not be written.');
});

test('a recovery takes up a saved review that this process does not hold, within the limit, and leaves one it holds as it is', async t => {
  const paused = (go, wait) => async (identity, current) => { wait.resolve(); await go.promise; return processState(identity, current); };
  // 1. This process holds the run's review; another process saves it with a later use while the recovery waits. The
  //    review this process holds stays, and so does the conversation's current review.
  const held = await leave(t, () => []);
  await held.store.save(saved('aaaa1001', '2026-11-29T00:00:01.000Z'));
  await held.store.save(saved('aaaa1002', '2026-11-29T00:00:02.000Z'));
  await held.store.runs.create(leftRun(held.first.directory, 'aaaa1001', { stages: [{ sessionID: 'ses_report_aaaa1001', role: 'azpr-review-rating', status: 'COMPLETE' }] }));
  const go = deferred(), waiting = deferred();
  const g = await fixture(t, { directory: held.first.directory, azure: held.first.azure, processState: paused(go, waiting) });
  try {
    await waiting.promise;
    await held.store.save(saved('aaaa1001', '2026-11-29T00:00:01.000Z', { usedAt: '2026-11-29T00:00:03.000Z' }));
  } finally { go.resolve(); }
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  assert.match(await g.command('pr-comment', '--show'), /^\[AZPR\] Review aaaa1002 has no saved preview\b/);
  await g.cleanup();
  // 2. Twenty saved reviews, and the run saved its review after this load read them: it is taken up, and the oldest
  //    one goes, as when a review completes here.
  const full = await leave(t, () => []);
  for (let n = 1; n <= 20; n++) await full.store.save(saved(`aaaa20${String(n).padStart(2, '0')}`, `2026-11-29T00:01:${String(n).padStart(2, '0')}.000Z`));
  await full.store.runs.create(leftRun(full.first.directory, 'aaaa2021', { stages: [{ sessionID: 'ses_report_aaaa2021', role: 'azpr-review-rating', status: 'COMPLETE' }] }));
  const on = deferred(), held2 = deferred();
  const h = await fixture(t, { directory: full.first.directory, azure: full.first.azure, processState: paused(on, held2) });
  try {
    await held2.promise;
    await full.store.save(saved('aaaa2021', '2026-11-29T00:02:00.000Z'));
  } finally { on.resolve(); }
  await h.waitFor(() => interruptedReceipts(h).length === 1);
  assert.match(await h.command('pr-comment', '--list'), /Reviews saved for this conversation \(20\)/);
  assert.match(await h.command('pr-comment', 'aaaa2021 --show'), /^\[AZPR\] Review aaaa2021 has no saved preview\b/);
  await h.cleanup();
  // 3. The review that the run saved is older than all twenty: it goes at once, and the receipt does not name it as
  //    saved.
  const older = await leave(t, () => []);
  for (let n = 1; n <= 20; n++) await older.store.save(saved(`aaaa30${String(n).padStart(2, '0')}`, `2026-11-29T00:03:${String(n).padStart(2, '0')}.000Z`));
  await older.store.runs.create(leftRun(older.first.directory, 'aaaa3021', { stages: [{ sessionID: 'ses_report_aaaa3021', role: 'azpr-review-rating', status: 'COMPLETE' }] }));
  const resume = deferred(), held3 = deferred();
  const k = await fixture(t, { directory: older.first.directory, azure: older.first.azure, processState: paused(resume, held3) });
  try {
    await held3.promise;
    await older.store.save(saved('aaaa3021', '2026-11-29T00:00:00.000Z'));
  } finally { resume.resolve(); }
  await k.waitFor(() => interruptedReceipts(k).length === 1);
  assert.ok(interruptedReceipts(k)[0].text.includes('\nWhere you still need a review of the PR, run /pr-review again.\n'), interruptedReceipts(k)[0].text);
  assert.match(await k.command('pr-comment', '--list'), /Reviews saved for this conversation \(20\)/);
  await k.cleanup();
});

test('a recovery takes a saved review of the run\'s ID for the run\'s only where it is of the run\'s conversation', async t => {
  const { first, store } = await leave(t, () => []);
  // The run's review was evicted, and a review of another conversation has its ID now.
  await store.save({ id: 'eeee0001', origin: 'ses_someone_else', completedAt: '2026-11-29T00:00:00.000Z', reportSessions: new Set(['ses_report_other']), publication: new Map(), final: { dispositions: [] }, profile: 'review', verification: 'none', method: { kind: 'reviewers' } });
  await store.runs.create(leftRun(first.directory, 'eeee0002', { mode: 'comment', review: 'eeee0001', publishes: false, stages: [{ sessionID: 'ses_page', role: 'azpr-review-comment-plan', label: 'page 1/1', status: 'RUNNING' }] }));
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; } });
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  const text = interruptedReceipts(g)[0].text;
  assert.ok(text.includes('\nReview eeee0001 is not saved, so nothing more can be done with it: where you still need its comments, run the review again.\n') && !text.includes('Acted on'), text);
  await g.cleanup();
  assert.deepEqual(g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID), ['ses_page']);
});

test('a closing session that an earlier version left on a saved review is tried at that review\'s eviction, not by a pass', async t => {
  const { first, store } = await leave(t, () => [], { files: ['/src/Main.java'] });
  await store.save(saved('cccc0000', '2026-11-29T00:00:00.000Z', { closingSessions: new Set(['ses_legacy']) }));
  for (let n = 1; n <= 19; n++) await store.save(saved(`cccc00${String(n).padStart(2, '0')}`, `2026-11-29T00:01:${String(n).padStart(2, '0')}.000Z`));
  await store.retrySessions('abcd0004', ['ses_due']);
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; } });
  const removed = () => g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID);
  await eventually(() => removed().includes('ses_due'), 'The pass after the load ran.');
  assert.equal(removed().includes('ses_legacy'), false);
  await assert.rejects(g.commands.get('pr-comment').execute({ sessionID: 'ses_legacy', prompt: { text: '--list' }, delivery: 'steer' }), /This reviewer session is being deleted/);
  // A review completes here: the oldest saved review goes, and its sessions with it.
  assert.match(await g.command(), COMPLETE);
  await eventually(() => removed().includes('ses_legacy'), 'Tried with its review.');
  assert.ok(removed().includes('ses_report_cccc0000'));
  await g.cleanup();
});

test('a recovery hands on what an earlier one kept, and a claim whose run\'s process is still there is left alone', async t => {
  const own = processIdentity();
  // An earlier recovery kept the sessions while debugging and ended before its claim went; this load does not debug.
  const { first, store } = await leave(t, directory => [leftRun(directory, 'ffff0009', { stages: [{ sessionID: 'ses_g', role: 'azpr-review-reviewer', status: 'RUNNING' }] })]);
  await store.keepSessions('ffff0009i', ['ses_g', 'ses_h']);
  await store.runs.claim('ffff0009.json', { pid: GONE, host: own.host });
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; } });
  await g.cleanup();
  assert.deepEqual(g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID).sort(), ['ses_g', 'ses_h']);
  assert.deepEqual(await sessionRecords(g), { kept: [], retried: [], names: [] }, 'Nothing is kept of them any more.');
  // A loader that ended left its claim on a record whose process is still there (a run of the same ID, say).
  const live = await leave(t, directory => [leftRun(directory, 'ffff000a', { process: own })]);
  const abandoned = await live.store.runs.claim('ffff000a.json', { pid: GONE, host: own.host });
  const h = await fixture(t, { directory: live.first.directory, azure: live.first.azure, settings: s => { s.debug.enabled = false; } });
  await h.cleanup();
  assert.deepEqual([interruptedReceipts(h).length, h.calls.filter(call => call.kind === 'remove').length], [0, 0]);
  assert.deepEqual(await runFiles(h), [abandoned]);
});

test('a review command whose session is still being looked up is stopped there by /pr-stop, and another command waits its turn', async t => {
  // The lookup of the conversation is held where a test opens a gate: `asked` resolves once it is held. Each gate
  // opens when the test ends, and a command that a failed assertion leaves behind ends without an unhandled rejection.
  let gate = null, g, looked = 0;
  const hold = () => { const held = gate = { asked: deferred(), go: deferred() }; t.after(() => held.go.resolve()); return held; };
  const quiet = promise => { promise.catch(() => {}); return promise; };
  g = await fixture(t, { files: ['/src/Main.java'], async conversation(sessionID) {
    looked++;
    const held = gate;
    if (held) { gate = null; held.asked.resolve(); await held.go.promise; }
    return { id: sessionID, location: { directory: g.directory } };
  } });
  const first = hold();
  const review = quiet(g.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: `${g.azure.prUrl()} --publish` }, delivery: 'steer' }));
  await within(first.asked.promise);
  const lookedBefore = looked;
  await assert.rejects(g.commands.get('pr-check').execute({ sessionID: 'ordinary', prompt: { text: g.azure.prUrl() }, delivery: 'steer' }), /already running for this conversation/);
  assert.equal(looked, lookedBefore, 'Refused before its session is looked up.');
  assert.match(await g.command('pr-stop', ''), /stopped before it started; nothing ran/);
  first.go.resolve();
  await assert.rejects(review, /Stopped before it started/);
  assert.deepEqual([g.notices.filter(notice => /\] STARTED /.test(notice.text)).length, g.azure.callsTo('createThread').length, (await runFiles(g)).length], [0, 0, 0]);
  // Without a stop, the next command starts as before.
  const saved = reviewId(await g.command());
  // While a review is being admitted, a comment run of the conversation waits its turn too.
  const second = hold();
  const admitted = quiet(g.command());
  await within(second.asked.promise);
  await assert.rejects(g.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: saved }, delivery: 'steer' }), /already running for this conversation/);
  second.go.resolve();
  assert.match(await admitted, COMPLETE);
  // A review that /pr-stop stopped while it was being admitted gives its place up at once: the comment run is admitted
  // while that review's lookup is still held.
  const third = hold();
  const stopped = quiet(g.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: g.azure.prUrl() }, delivery: 'steer' }));
  await within(third.asked.promise);
  assert.match(await g.command('pr-stop', ''), /stopped before it started; nothing ran/);
  assert.match(await g.command('pr-comment', saved), /\] PREVIEW; source review=/);
  third.go.resolve();
  await assert.rejects(stopped, /Stopped before it started/);
  // A review admitted after a stop is still being admitted when the stopped one's lookup ends: it keeps its place.
  const fourth = hold();
  let settled = false;
  const late = g.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: g.azure.prUrl() }, delivery: 'steer' });
  late.then(() => { settled = true; }, () => { settled = true; });
  await within(fourth.asked.promise);
  assert.match(await g.command('pr-stop', ''), /stopped before it started; nothing ran/);
  const fifth = hold();
  const next = quiet(g.command());
  await within(fifth.asked.promise);
  assert.equal(settled, false, 'The stopped review is still being looked up when the next one takes the place.');
  fourth.go.resolve();
  await assert.rejects(late, /Stopped before it started/);
  await assert.rejects(g.commands.get('pr-check').execute({ sessionID: 'ordinary', prompt: { text: g.azure.prUrl() }, delivery: 'steer' }), /already running for this conversation/);
  fifth.go.resolve();
  assert.match(await next, COMPLETE);
  // While a review runs, another one is refused at once, before any lookup of its session.
  const answer = deferred(), started = deferred();
  t.after(() => answer.resolve());
  let lookups = 0;
  const busy = await fixture(t, { files: ['/src/Main.java'], async answer() { started.resolve(); await answer.promise; return undefined; },
    conversation(sessionID) { lookups++; return { id: sessionID, location: { directory: busy.directory } }; } });
  const running = quiet(busy.command());
  await within(started.promise);
  const before = lookups;
  await assert.rejects(busy.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: `${busy.azure.prUrl()} --publish` }, delivery: 'steer' }), /already running for this conversation/);
  assert.equal(lookups, before, 'Refused before its session is looked up.');
  answer.resolve();
  assert.match(await running, COMPLETE);
});
test('a refreshed preview that is stopped and cannot be saved says that an earlier saved preview may come back', async t => {
  let hold = false, f;
  const asked = deferred(), never = deferred();
  t.after(() => never.resolve());
  f = await fixture(t, { abortTimeoutMs: UNSETTLED_ABORT_MS, files: ['/src/Main.java'], async answer({ role }) {
    if (hold && ROLES[role].format === 'comment-plan') { asked.resolve(); await never.promise; }
    return undefined;
  } });
  const review = reviewId(await f.command());
  assert.match(await f.command('pr-comment', review), /\] PREVIEW; source review=/);
  // The refresh: its planner is held, the review's record cannot be written, and the person stops the run.
  hold = true;
  const restore = replaced(t, fsPromises, 'writeFile', original => async (file, data, ...rest) => {
    if (String(file).startsWith(join(f.stateDirectory, 'reviews'))) throw Object.assign(new Error('Fixture disk error'), { code: 'EIO' });
    return original(file, data, ...rest);
  });
  const refreshing = f.command('pr-comment', review);
  await within(asked.promise);
  await f.command('pr-stop', '');
  const receipt = await refreshing;
  restore();
  assert.match(receipt, /\] CANCELLED; source review=/);
  assert.ok(receipt.includes(`\nSave notice: that this run dropped the earlier preview of review ${review} could not be saved: after an OpenCode restart, an earlier saved preview may come back. Read /pr-comment ${review} --show before you publish.\n`), receipt);
});

test('a recovery while debugging keeps no session that OpenCode says is gone', async t => {
  // More sessions that are gone than are looked up at a time: an answer that a session is gone stops no lookup.
  const gone = Array.from({ length: 9 }, (_, index) => `ses_gone_${index}`);
  const { first } = await leave(t, directory => [leftRun(directory, 'ffff000c', { stages: [...gone, 'ses_there'].map(sessionID => ({ sessionID, role: 'azpr-review-reviewer', status: 'RUNNING' })) })]);
  let g;
  g = await fixture(t, { directory: first.directory, azure: first.azure, conversation(sessionID) {
    // By either name of that error: OpenCode's through 2.5.1, and its later one.
    const tag = gone.indexOf(sessionID) % 2 ? 'Session.NotFoundError' : 'SessionNotFoundError';
    if (gone.includes(sessionID)) throw Object.assign(new Error(''), { _tag: tag, name: tag, sessionID });
    return { id: sessionID, location: { directory: g.directory } };
  } });
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  await g.cleanup();
  assert.deepEqual((await sessionRecords(g)).kept, [['ses_there']]);
  assert.ok(interruptedReceipts(g)[0].text.includes('\nSession notice: 9 reviewer session(s) of this run are gone (deleted now, or before OpenCode ended). 1 are kept on record while debug.enabled is on, like those of a review that did not complete.\n'), interruptedReceipts(g)[0].text);
});

test('on a clock of the test, a reply before the first deadline of a recovery lets its place look up another session, and one after it does not', async t => {
  const ids = Array.from({ length: 4 * LOOKUPS }, (_, index) => `ses_clock_${String(index).padStart(2, '0')}`);
  const { first } = await leave(t, directory => [leftRun(directory, 'ffff0010', { stages: slowStages(ids) })]);
  // The recovery is held before it claims the run, so that its timers are the test's from its first lookup on; every
  // lookup waits for its own reply.
  const decided = deferred(), go = deferred(), replies = new Map(), asked = [];
  const reply = id => { if (!replies.has(id)) replies.set(id, deferred()); return replies.get(id); };
  t.after(() => { go.resolve(); for (const id of ids) reply(id).resolve(); });
  let wake = () => {};
  const looked = count => new Promise(resolve => { wake = () => { if (asked.length >= count) resolve(); }; wake(); });
  const turns = async () => { for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve)); };
  let g;
  g = await fixture(t, { directory: first.directory, azure: first.azure, removeTimeoutMs: 20,
    async processState(identity, current) { decided.resolve(); await go.promise; return processState(identity, current); },
    async conversation(sessionID) {
      if (ids.includes(sessionID)) { asked.push(sessionID); wake(); await reply(sessionID).promise; }
      return { id: sessionID, location: { directory: g.directory } };
    } });
  await decided.promise;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  go.resolve();
  await looked(LOOKUPS);
  assert.deepEqual(asked, ids.slice(0, LOOKUPS));
  // Before the first deadline, a reply lets its place look up the next session.
  t.mock.timers.tick(10);
  reply(ids[1]).resolve();
  await looked(LOOKUPS + 1);
  assert.deepEqual(asked, ids.slice(0, LOOKUPS + 1));
  // The first deadline: the lookups made at the start are given up. A reply after it, to the lookup that was made
  // before it, lets no place look up another session.
  t.mock.timers.tick(10);
  await turns();
  reply(ids[LOOKUPS]).resolve();
  await turns();
  assert.deepEqual(asked, ids.slice(0, LOOKUPS + 1));
  t.mock.timers.reset();
  for (const id of ids) reply(id).resolve();
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  await g.cleanup();
  assert.deepEqual((await sessionRecords(g)).kept, [ids]);
});

test('once a lookup of a recovery goes unanswered, no later run of that recovery is looked up', async t => {
  const ids = run => Array.from({ length: LOOKUPS + 4 }, (_, index) => `ses_${run}_${String(index).padStart(2, '0')}`);
  const earlier = ids('e'), later = ids('f');
  const { first } = await leave(t, directory => [leftRun(directory, 'ffff000e', { stages: slowStages(earlier) }), leftRun(directory, 'ffff000f', { stages: slowStages(later) })]);
  const never = deferred(), asked = [];
  t.after(() => never.resolve());
  let g;
  g = await fixture(t, { directory: first.directory, azure: first.azure, removeTimeoutMs: 20, async conversation(sessionID) {
    if (/^ses_[ef]_/.test(sessionID)) { asked.push(sessionID); await never.promise; }
    return { id: sessionID, location: { directory: g.directory } };
  } });
  await g.waitFor(() => interruptedReceipts(g).length === 2);
  await g.cleanup();
  // The runs are dealt with in the order of their names.
  assert.deepEqual(asked, earlier.slice(0, LOOKUPS));
  assert.deepEqual((await sessionRecords(g)).kept, [earlier, later]);
  for (const receipt of interruptedReceipts(g)) assert.ok(receipt.text.includes(`\nSession notice: ${LOOKUPS + 4} reviewer session(s) of this run are kept on record while debug.enabled is on, like those of a review that did not complete.\n`), receipt.text);
});

test('once a read of a recovery goes unanswered, a deletion that OpenCode refuses reads nothing more', async t => {
  const { first } = await leave(t, directory => [leftRun(directory, 'ffff000e', { stages: slowStages(['ses_e_1']) }), leftRun(directory, 'ffff000f', { stages: slowStages(['ses_f_1']) })]);
  const never = deferred(), asked = [];
  t.after(() => never.resolve());
  let g;
  g = await fixture(t, { directory: first.directory, azure: first.azure, removeTimeoutMs: 20, settings: s => { s.debug.enabled = false; },
    remove(sessionID) { if (/^ses_[ef]_/.test(sessionID)) throw new Error('Fixture refusal'); },
    async conversation(sessionID) {
      if (/^ses_[ef]_/.test(sessionID)) { asked.push(sessionID); await never.promise; }
      return { id: sessionID, location: { directory: g.directory } };
    } });
  await g.waitFor(() => interruptedReceipts(g).length === 2);
  await g.cleanup();
  // Both deletions are asked for; the first refused one is read once, unanswered, and the second is not read.
  assert.deepEqual(g.calls.filter(call => call.kind === 'remove' && /^ses_[ef]_/.test(call.sessionID)).map(call => call.sessionID), ['ses_e_1', 'ses_f_1']);
  assert.deepEqual(asked, ['ses_e_1']);
  assert.deepEqual((await sessionRecords(g)).retried, [['ses_e_1'], ['ses_f_1']]);
  for (const receipt of interruptedReceipts(g)) assert.ok(receipt.text.includes(' 1 could not be deleted yet: they take no commands, and AZPR tries again after every run.'), receipt.text);
});

test('a pass leaves alone the records of a recovery that a live process has claimed', async t => {
  const own = processIdentity();
  const { first, store } = await leave(t, directory => [leftRun(directory, 'ffff0008', { stages: [{ sessionID: 'ses_f', role: 'azpr-review-reviewer', status: 'RUNNING' }] })]);
  // A process that is still there claimed the run and recorded its session as still to be deleted: its recovery is
  // under way.
  await store.retrySessions('ffff0008i', ['ses_f', 'ses_g']);
  await store.runs.claim('ffff0008.json', own);
  await store.retrySessions('abcd0002', ['ses_due']);
  const tried = [];
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; }, remove(sessionID) { tried.push(sessionID); } });
  await eventually(() => tried.includes('ses_due'), 'The pass after the load ran.');
  await store.retrySessions('abcd0003', ['ses_due_2']);
  assert.match(await g.command('pr-check'), /\] READY\n/);
  await eventually(() => tried.includes('ses_due_2'), 'The pass after a run ran.');
  await g.cleanup();
  assert.equal(tried.includes('ses_f') || tried.includes('ses_g'), false);
  assert.equal((await runFiles(g)).filter(name => name.startsWith('ffff0008.claim.')).length, 1, 'The claim stays.');
});

test('a pass deletes no session that a saved review lists as closing: what is still to be deleted is what the records of sessions name', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; } });
  const review = reviewId(await f.command());
  await f.cleanup();
  // Another process saved the review from a copy that lists as closing a session that a cleanup gave back since.
  const store = await createReviewStore({ root: f.stateDirectory });
  const [saved] = (await store.load()).filter(item => item.id === review);
  await store.save({ ...saved, closingSessions: new Set(['ses_given_back']) });
  await store.retrySessions('abcd0001', ['ses_due']);
  const tried = [];
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.debug.enabled = false; }, remove(sessionID) { tried.push(sessionID); } });
  await eventually(() => tried.includes('ses_due'), 'The pass after the load ran.');
  await store.retrySessions('abcd0002', ['ses_due_2']);
  assert.match(await g.command('pr-check'), /\] READY\n/);
  await eventually(() => tried.includes('ses_due_2'), 'The pass after a run ran.');
  await g.cleanup();
  assert.equal(tried.includes('ses_given_back'), false, 'Neither at load nor after a run.');
});

test('a recovery deletes what an interrupted run chose to delete, which its review lists as closing, also while debugging; what the review keeps, or another run chose, stays', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; } });
  const receipt = await f.command();
  const review = reviewId(receipt), report = reportSession(receipt);
  await f.cleanup();
  const store = await createReviewStore({ root: f.stateDirectory });
  const [saved] = (await store.load()).filter(item => item.id === review);
  // A comment run of the review whose process ended during its cleanup: the review's record lists two of its planning
  // sessions as closing, beside one that an earlier run could not delete; it had not dealt with the third one yet.
  await store.save({ ...saved, closingSessions: new Set(['ses_page_1', 'ses_page_2', 'ses_earlier']) });
  const page = n => ({ sessionID: `ses_page_${n}`, role: 'azpr-review-comment-plan', label: `page ${n}/3`, status: 'COMPLETE' });
  await store.runs.create(leftRun(f.directory, 'cccc0001', { mode: 'comment', review, publishes: false, stages: [page(1), page(2), page(3)] }));
  // This load keeps the sessions of unfinished runs (debug is on).
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  await g.cleanup();
  assert.deepEqual(g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID).sort(), ['ses_page_1', 'ses_page_2']);
  assert.deepEqual((await sessionRecords(g)).kept, [['ses_page_3']], 'What the run had not chosen is kept, by this load\'s settings.');
  assert.ok(interruptedReceipts(g)[0].text.includes('\nSession notice: 2 reviewer session(s) of this run are gone (deleted now, or before OpenCode ended). 1 are kept on record while debug.enabled is on, like those of a review that did not complete.\n'), interruptedReceipts(g)[0].text);
  assert.deepEqual(await runFiles(g), []);
  // The review's record is not written for this: it names them until the review goes; its report session stays.
  assert.deepEqual((await savedReview(g, review)).closingSessions.sort(), ['ses_earlier', 'ses_page_1', 'ses_page_2']);
  assert.deepEqual((await savedReview(g, review)).reportSessions, [report]);
});

test('a run whose own record of sessions still to be deleted cannot be written keeps its record, and the next load deletes them', async t => {
  const f = await unansweredDeletion(t);
  const sessions = join(f.stateDirectory, 'sessions');
  await chmod(sessions, 0o500);
  let receipt;
  try { receipt = await f.command(); } finally { await chmod(sessions, 0o700); }
  assert.match(receipt, COMPLETE);
  const review = reviewId(receipt);
  assert.deepEqual((await sessionRecords(f)).retried, []);
  assert.deepEqual(await runFiles(f), [`${review}.json`]);
  assert.equal(JSON.parse(await readFile(join(f.stateDirectory, 'runs', `${review}.json`), 'utf8')).ended, true);
  await f.cleanup();
  // The process ends; the next load deletes what the run chose to delete (with the sessions it deleted itself, which
  // its record does not tell apart), leaves the review's own, and sends no second receipt.
  const g = await fixture(t, { directory: f.directory, azure: f.azure, processState: async () => 'ended', settings: s => { s.debug.enabled = false; } });
  await g.cleanup();
  const removed = g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID);
  assert.ok(removed.includes(f.unanswered) && !removed.includes(reportSession(receipt)), removed.join());
  assert.deepEqual([interruptedReceipts(g).length, await runFiles(g)], [0, []]);
  // So does a comment run, whose planning session is the one whose deletion OpenCode does not answer.
  const planned = deferred();
  t.after(() => planned.resolve());
  let planner;
  const h = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 30,
    async remove(sessionID) { if (h.sessions.get(sessionID)?.agent === 'azpr-review-comment-plan') { planner = sessionID; await planned.promise; } } });
  const source = reviewId(await h.command());
  await chmod(join(h.stateDirectory, 'sessions'), 0o500);
  let preview;
  try { preview = await h.command('pr-comment', source); } finally { await chmod(join(h.stateDirectory, 'sessions'), 0o700); }
  assert.match(preview, /\] PREVIEW; source review=/);
  const commentRun = reviewId(preview);
  assert.deepEqual(await runFiles(h), [`${commentRun}.json`]);
  await h.cleanup();
  const k = await fixture(t, { directory: h.directory, azure: h.azure, processState: async () => 'ended', settings: s => { s.debug.enabled = false; } });
  await k.cleanup();
  assert.deepEqual(k.calls.filter(call => call.kind === 'remove').map(call => call.sessionID), [planner]);
  assert.deepEqual([interruptedReceipts(k).length, await runFiles(k)], [0, []]);
});
test('what a receipt says was not saved is what no save of the whole review carried, whichever command made the save', async t => {
  // 1. Every save of the comment run fails, and the save of the choice that follows it succeeds: it carries the
  //    preview too, and nothing is lost.
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const reviewFile = file => String(file).startsWith(join(f.stateDirectory, 'reviews', `${review}.json.`));
  let counting = 0;
  let restore = replaced(t, fsPromises, 'writeFile', original => async (file, data, ...rest) => { if (reviewFile(file)) counting++; return original(file, data, ...rest); });
  try { assert.match(await f.command('pr-comment', review), /\] PREVIEW; source review=/); } finally { restore(); }
  const firstPlan = (await savedReview(f, review)).planCreatedAt;
  let failing = counting, failed = 0;
  restore = replaced(t, fsPromises, 'writeFile', original => async (file, data, ...rest) => {
    if (reviewFile(file) && failing > 0) { failing--; failed++; throw Object.assign(new Error('Fixture disk error'), { code: 'EIO' }); }
    return original(file, data, ...rest);
  });
  let preview;
  try { preview = await f.command('pr-comment', review); } finally { restore(); }
  assert.equal(failed, counting, 'Every save that the run made failed.');
  assert.match(preview, /\] PREVIEW; source review=/);
  assert.doesNotMatch(preview, /Save notice|choice could not be saved/, preview);
  await f.cleanup();
  assert.notEqual((await savedReview(f, review)).planCreatedAt, firstPlan, 'The preview on disk is the second one.');
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  assert.match(await g.command('pr-comment', `${review} --show`), new RegExp(`^\\[AZPR\\] Saved preview of review ${review}\\b`));
  await g.cleanup();
  // 2. A review that was never saved: a comment run on it says that, not that only the choice is lost.
  const h = await fixture(t, { files: ['/src/Main.java'] });
  const reviews = join(h.stateDirectory, 'reviews');
  await chmod(reviews, 0o500);
  try {
    const lost = reviewId(await h.command());
    const comment = await h.command('pr-comment', lost);
    assert.ok(comment.includes(`\nSave notice: review ${lost} could not be saved, so it is kept in this OpenCode process only: after a restart, /pr-comment does not find it.\n\nSave notice: this preview could not be saved either.\n`), comment);
    assert.doesNotMatch(comment, /name the review ID|plans it again/);
  } finally { await chmod(reviews, 0o700); }
});

test('a receipt names the record of what its run posted where that could not be saved', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; } });
  const notice = '\nSave notice: the record of what this run posted could not be saved: when publication runs again, it finds the comments already on the PR by their markers.\n';
  const publish = async refused => {
    const review = reviewId(await f.command());
    assert.match(await f.command('pr-comment', review), /\] PREVIEW; source review=/);
    const reviews = join(f.stateDirectory, 'reviews');
    if (refused) await chmod(reviews, 0o500);
    try { return await f.command('pr-comment', `${review} --publish`); } finally { await chmod(reviews, 0o700); }
  };
  const lost = await publish(true);
  assert.ok(f.azure.callsTo('createThread').length > 0, 'Comments were posted.');
  assert.ok(lost.includes(notice), `The receipt says that the publication record was not saved: ${lost}`);
  assert.equal((await publish(false)).includes('Save notice'), false, 'Nothing is said of a record that was saved.');
});

test('a run\'s receipt says it was not kept on record only where a session was prompted while no write named it', async t => {
  // The writes of a stage's status after every stage ended fail: every session was named before its prompt.
  let failed = 0;
  const f = await fixture(t, { files: ['/src/Main.java'], async runRecordHook(kind, run, snapshot) {
    if (kind === 'write' && snapshot.stages.every(stage => stage.status !== 'RUNNING')) { failed++; throw new Error('Fixture status write failed'); }
  } });
  assert.doesNotMatch(await f.command(), /Record notice/);
  assert.ok(failed > 0, 'A status write failed.');
  // The first session's write fails: that session was prompted while no write named it, and the receipt says that
  // much, not that the run had no record.
  // One pass, so that no other stage's write can name that session before its prompt.
  let first = true;
  const g = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.models.review.reviewers = ['fixture/review-a']; },
    async runRecordHook(kind) { if (kind === 'write' && first) { first = false; throw new Error('Fixture session write failed'); } } });
  const uncovered = await g.command();
  assert.match(uncovered, /\nRecord notice: a session of this run was prompted before a write of the run's record named it \(Fixture session write failed\), so had OpenCode ended then, that session would not have been dealt with after the restart\.\n/);
  assert.doesNotMatch(uncovered, /this run could not be kept on record/);
});

test('a run keeps its record after its receipt only where a session it created is still there and on no other record', async t => {
  // Posting a saved preview creates no session: whatever the saves of the review do, no record stays.
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; } });
  const review = reviewId(await f.command());
  assert.match(await f.command('pr-comment', review), /\] PREVIEW; source review=/);
  const reviews = join(f.stateDirectory, 'reviews');
  await chmod(reviews, 0o500);
  try { assert.match(await f.command('pr-comment', `${review} --publish`), /\] (?:POSTED|VERIFIED|PARTIALLY_POSTED|INCOMPLETE); source review=/); }
  finally { await chmod(reviews, 0o700); }
  assert.deepEqual(await runFiles(f), []);
});

test('a recovery that keeps sessions while debugging is followed by a pass that keeps the newest unfinished runs only', async t => {
  const { first, store } = await leave(t, directory => [leftRun(directory, 'ffff0005')]);
  for (let n = 0; n < 20; n++) await store.keepSessions(`0000${String(n).padStart(4, '0')}`, [`ses_kept_${n}`]);
  const g = await fixture(t, { directory: first.directory, azure: first.azure });
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  await eventually(() => g.calls.some(call => call.kind === 'remove' && call.sessionID === 'ses_kept_0'), 'The oldest kept run goes once the recovered one counts.');
  await g.cleanup();
  assert.equal(g.calls.filter(call => call.kind === 'remove' && /^ses_kept_/.test(call.sessionID)).length, 1);
});

test('a session that only a session record or the record of a run names makes no request and runs no tool, under an ordinary agent either', async t => {
  // The run is one of a process that is still there, so its record stays as it is.
  const { first, store } = await leave(t, directory => [leftRun(directory, 'aaaa0010', { process: processIdentity() })]);
  await store.keepSessions('aaaa0011', ['ses_wc10_kept']);
  await store.retrySessions('aaaa0012', ['ses_wc10_due']);
  const g = await fixture(t, { directory: first.directory, azure: first.azure });
  const model = { providerID: 'fixture', id: 'review-a' };
  // What each hook says to a session that runs under the agent `build`.
  const answers = async sessionID => {
    const said = {};
    for (const [domain, name, event] of [
      ['session', 'context', { model, tools: { read: {} }, system: [] }],
      ['session', 'model.request', { model, kind: 'primary' }],
      ['tool', 'execute.before', { messageID: 'msg_tool', id: 'call_recorded', tool: 'read', input: {} }],
    ]) said[name] = await g.emit(domain, name, { sessionID, agent: 'build', ...event }).then(() => 'admitted', error => error.message);
    return said;
  };
  const refused = { context: '[AZPR] No active command-scoped reviewer authorization.', 'model.request': '[AZPR] No active command-scoped reviewer authorization.', 'execute.before': '[AZPR] Review tool authorization expired.' };
  const named = { 'a kept session record': 'ses_wc10_kept', 'a record of sessions to delete': 'ses_wc10_due', 'the record of a run': 'ses_left_aaaa0010' };
  const said = {};
  for (const [record, sessionID] of Object.entries(named)) said[record] = await answers(sessionID);
  assert.deepEqual(said, Object.fromEntries(Object.keys(named).map(record => [record, refused])), 'The hooks refuse every session that a record names.');
  assert.deepEqual(await answers('ordinary'), { context: 'admitted', 'model.request': 'admitted', 'execute.before': 'admitted' }, 'A session that no record names runs as it always did.');
});

// `/pr-comment --list` typed in a session, as a promise.
const listTypedIn = (f, sessionID) => f.commands.get('pr-comment').execute({ sessionID, prompt: { text: '--list' }, delivery: 'steer' });
const removedSessions = f => f.calls.filter(call => call.kind === 'remove').map(call => call.sessionID);

test('a comment run\'s receipt says too that a session of it was prompted while no write named it', async t => {
  let refusing = false;
  const f = await fixture(t, { files: ['/src/Main.java'], async runRecordHook(kind) {
    if (kind === 'write' && refusing) { refusing = false; throw new Error('Fixture planner write failed'); }
  } });
  const review = reviewId(await f.command());
  refusing = true;
  const preview = await f.command('pr-comment', review);
  assert.equal(refusing, false, 'A write of the comment run failed.');
  assert.match(preview, /\] PREVIEW; source review=/);
  assert.match(preview, /\nRecord notice: a session of this run was prompted before a write of the run's record named it \(Fixture planner write failed\), so had OpenCode ended then, that session would not have been dealt with after the restart\.\n/, 'The receipt of a comment run left its record notice out.');
});

test('the claim of a run carries the identity of the loader that made it, so that another loader leaves the run to it', async t => {
  const { first } = await leave(t, directory => [leftRun(directory, 'eeee0a01')]);
  const { entered, release, pause } = gate(t);
  const settings = s => { s.debug.enabled = false; };
  // The first loader has claimed the run and is held while it deletes the run's session.
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings, remove: pause });
  assert.notEqual(await within(entered.promise.then(() => 'held')), undefined, 'The first loader deletes the session of the run.');
  const [claim, ...others] = await runFiles(g);
  assert.deepEqual(others, []);
  const claimant = JSON.parse(Buffer.from(/^eeee0a01\.claim\.([A-Za-z0-9_-]+)\.json$/.exec(claim)[1], 'base64url').toString('utf8'));
  assert.deepEqual(claimant, processIdentity(), 'The claim names another process than the loader that made it.');
  const h = await fixture(t, { directory: first.directory, azure: first.azure, settings });
  await h.cleanup();
  assert.deepEqual([interruptedReceipts(h).length, removedSessions(h), await runFiles(h)], [0, [], [claim]], 'The second loader took the run from the first.');
  release.resolve();
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  await g.cleanup();
  assert.deepEqual(await runFiles(g), []);
});

test('a session that a recovery deletes takes no command from before its deletion is asked for, and none after OpenCode refused it', async t => {
  const { first } = await leave(t, directory => [leftRun(directory, 'eeee0a02')]);
  const { entered, release, pause } = gate(t);
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; },
    async remove() { await pause(); throw new Error('Fixture deletion refused'); } });
  assert.notEqual(await within(entered.promise.then(() => 'held')), undefined, 'The recovery deletes the session of the run.');
  await assert.rejects(listTypedIn(g, 'ses_left_eeee0a02'), /This reviewer session is being deleted/, 'A session whose deletion is under way took a command.');
  release.resolve();
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  await assert.rejects(listTypedIn(g, 'ses_left_eeee0a02'), /This reviewer session is being deleted/, 'A session whose deletion failed took a command.');
});

test('what a recovery could not delete is tried again by a pass once no loader holds the run\'s claim', async t => {
  const { first, store } = await leave(t, () => []);
  await store.retrySessions('eeee0a03i', ['ses_wc14_left']);
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; } });
  await eventually(() => removedSessions(g).includes('ses_wc14_left'), 'No pass took on the sessions that a recovery left on its record.');
  await eventually(async () => !(await sessionRecords(g)).retried.length, 'Once OpenCode deleted it, its record goes.');
});

test('a session whose deletion OpenCode never answered takes no command after its run\'s receipt, also where no record of sessions names it', async t => {
  const f = await unansweredDeletion(t);
  const sessions = join(f.stateDirectory, 'sessions');
  await chmod(sessions, 0o500);
  try {
    assert.match(await f.command(), COMPLETE);
    assert.ok(f.unanswered, 'A deletion went unanswered.');
    // No pass knows of the session, so what closes it is the cleanup of its run alone.
    assert.deepEqual((await sessionRecords(f)).names, []);
    await assert.rejects(listTypedIn(f, f.unanswered), /This reviewer session is being deleted/, 'The cleanup opened a session whose deletion may still be carried out.');
  } finally { await chmod(sessions, 0o700); }
});

test('a later run of a review deletes its own sessions, and none that the review\'s record lists as closing', async t => {
  const settings = s => { s.debug.enabled = false; };
  const f = await fixture(t, { files: ['/src/Main.java'], settings });
  const review = reviewId(await f.command());
  await f.cleanup();
  // The record on disk is an older copy: it lists a session that a cleanup gave back since.
  const store = await createReviewStore({ root: f.stateDirectory });
  const [record] = (await store.load()).filter(item => item.id === review);
  await store.save({ ...record, closingSessions: new Set(['ses_wc14_given_back']) });
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings });
  assert.match(await g.command('pr-comment', review), /\] PREVIEW; source review=/);
  const planners = g.calls.filter(call => call.kind === 'prompt' && call.role === 'azpr-review-comment-plan').map(call => call.sessionID);
  assert.ok(planners.length > 0, 'The comment run had a session of its own.');
  assert.deepEqual(removedSessions(g).sort(), [...new Set(planners)].sort(), 'The cleanup of a comment run went by what the review\'s record lists as closing.');
});

// What a run's record file holds right before the record is retired: everything the run wrote of itself.
const recordAtRetirement = () => {
  const last = { root: '', records: [], async hook(kind, run) {
    if (kind === 'retire') last.records.push(JSON.parse(await readFile(join(last.root, 'runs', `${run}.json`), 'utf8')));
  } };
  return last;
};

test('a session left by an earlier version, whose role no longer exists, starts no review or check either', async t => {
  const agents = { ses_functional: 'azpr-review-functional', ses_verified: 'azpr-deep-comment-plan-verified' };
  let g;
  g = await fixture(t, { conversation: sessionID => ({ id: sessionID, location: { directory: g.directory }, ...(agents[sessionID] ? { agent: agents[sessionID] } : {}) }) });
  for (const [sessionID, agent] of Object.entries(agents)) {
    assert.equal(Object.hasOwn(ROLES, agent), false, `${agent} is no role of this version.`);
    for (const name of ['pr-review', 'pr-check']) {
      const answer = await g.commands.get(name).execute({ sessionID, prompt: { text: g.azure.prUrl() }, delivery: 'steer' }).then(() => 'started', error => error.message);
      assert.equal(answer, '[AZPR] Start a new review from your ordinary development session, not a reviewer session.', `/${name} in a session of ${agent}`);
    }
  }
});

test('a claim whose name carries an identity that processIdentity does not make is left alone', async t => {
  const { first, store } = await leave(t, directory => [leftRun(directory, 'abcd0001'), leftRun(directory, 'abcd0002')]);
  const ended = { pid: GONE, host: hostname() };
  const odd = await store.runs.claim('abcd0001.json', { ...ended, boot: 'deadbeef' });
  await store.runs.claim('abcd0002.json', ended);
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; } });
  await g.cleanup();
  assert.deepEqual(interruptedReceipts(g).map(notice => notice.text.slice(6, 14)), ['abcd0002'], 'Only the run whose claimant is an identity is dealt with.');
  assert.deepEqual(g.calls.filter(call => call.kind === 'remove').map(call => call.sessionID), ['ses_left_abcd0002']);
  assert.deepEqual(await runFiles(g), [odd], 'The other claim stays as it was.');
});

test('the record of a comment run typed in a review\'s own session names that session for the receipt, beside the conversation', async t => {
  const last = recordAtRetirement();
  const f = await fixture(t, { files: ['/src/Main.java'], runRecordHook: last.hook });
  last.root = f.stateDirectory;
  const receipt = await f.command(), report = reportSession(receipt);
  assert.match(await f.command('pr-comment', reviewId(receipt), report), /\] PREVIEW; source review=/);
  assert.deepEqual(last.records.map(record => [record.mode, record.conversation, record.receiptSession]),
    [['review', 'ordinary', 'ordinary'], ['comment', 'ordinary', report]]);
});

test('a run\'s record names the workspace of its place', async t => {
  const last = recordAtRetirement();
  const f = await fixture(t);
  last.root = f.stateDirectory;
  // The fixture's host serves a directory without a workspace: the plugin is loaded again where there is one.
  await f.cleanup();
  f.commands.clear();
  for (const role of Object.keys(ROLES)) f.agents.delete(role);
  f.context.location.workspaceID = 'wrk_fixture';
  t.after(await setupAzurePrReview(f.context, f.directory, { stateDirectory: f.stateDirectory, fetch: f.azure.fetch, runRecordHook: last.hook }));
  assert.match(await f.command('pr-check'), /\] READY\n/);
  assert.deepEqual(last.records.map(record => record.place), [{ directory: f.directory, workspaceID: 'wrk_fixture' }]);
});

test('a run\'s record holds each session\'s label, and the attempt of a stage that was tried again', async t => {
  const last = recordAtRetirement();
  let failed = false;
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'], runRecordHook: last.hook,
    settings: s => { s.workflow.shardFiles = 1; s.workflow.parallelSessions = 1; s.models.review = { reviewers: ['fixture/review-a'], rater: false }; },
    answer({ packet }) { if (failed || packet.assignment.files[0] !== '/src/A.java') return undefined; failed = true; return { $provider: 503 }; } });
  last.root = f.stateDirectory;
  assert.match(await f.command(), /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete;/);
  const stages = last.records[0].stages, of = path => stages.filter(stage => f.sessions.get(stage.sessionID).packet.assignment.files[0] === path);
  assert.deepEqual([of('/src/A.java'), of('/src/B.java')].map(list => list.map(stage => stage.label)), [['part 1 of 2', 'part 1 of 2'], ['part 2 of 2']], 'Each session\'s label is on record.');
  assert.deepEqual([of('/src/A.java'), of('/src/B.java')].map(list => list.map(stage => stage.attempt)), [[undefined, 2], [undefined]], 'The second attempt says so, and a first one says nothing.');
});


test('a recovery reads every record of sessions at that moment: a session that one names since the load is not deleted', async t => {
  const stage = (sessionID, role) => ({ sessionID, role, status: 'RUNNING' });
  const { first, store } = await leave(t, directory => [leftRun(directory, 'ffff0101', { stages: [stage('ses_kept_since', 'azpr-review-reviewer'), stage('ses_left_since', 'azpr-review-reviewerb')] })]);
  const paused = deferred(), go = deferred();
  const g = await fixture(t, { directory: first.directory, azure: first.azure, settings: s => { s.debug.enabled = false; },
    async processState(identity, current) { paused.resolve(); await go.promise; return processState(identity, current); } });
  try {
    await paused.promise;
    // This load has read what there was; another process puts one of the run's sessions on a record of its own now.
    await store.keepSessions('eeee0009', ['ses_kept_since']);
  } finally { go.resolve(); }
  await g.waitFor(() => interruptedReceipts(g).length === 1);
  await g.cleanup();
  assert.deepEqual(removedSessions(g), ['ses_left_since'], 'The recovery went by the records of sessions as they were when it was loaded.');
  assert.deepEqual((await sessionRecords(g)).kept, [['ses_kept_since']]);
});

test('a recovery that cannot put the sessions it keeps on record gives its claim back and says nothing', async t => {
  const { first } = await leave(t, directory => [leftRun(directory, 'ffff0102')]);
  const sessions = join(first.stateDirectory, 'sessions');
  await chmod(sessions, 0o500);
  let g;
  // Debug is on: the run's session is kept, and only its record would name it.
  try { g = await fixture(t, { directory: first.directory, azure: first.azure }); await g.cleanup(); } finally { await chmod(sessions, 0o700); }
  assert.deepEqual(await runFiles(g), ['ffff0102.json'], 'The run\'s record, the only one that names its session, is gone.');
  assert.deepEqual([interruptedReceipts(g).length, removedSessions(g)], [0, []]);
  // A later load, which can write the record, deals with the run.
  const h = await fixture(t, { directory: first.directory, azure: first.azure });
  await h.cleanup();
  assert.deepEqual([interruptedReceipts(h).length, (await sessionRecords(h)).kept, await runFiles(h)], [1, [['ses_left_ffff0102']], []]);
});

test('a load reads its saved reviews once: the sweep of stale data takes what they name from the load', async t => {
  const { first, store } = await leave(t, () => []);
  const named = join(store.dirs.data, 'azpr-old'), old = new Date(Date.now() - 48 * 3600 * 1000);
  await mkdir(named);
  await utimes(named, old, old);
  await store.save(saved('aaaa0001', '2026-01-01T00:00:00.000Z', { dataDirectory: named }));
  let opened = 0, again = 0, swept = false;
  const ofReviews = path => String(path).startsWith(store.dirs.reviews);
  replaced(t, fsPromises, 'open', original => (path, ...rest) => { if (ofReviews(path)) opened++; return original(path, ...rest); });
  replaced(t, fsPromises, 'readFile', original => (path, ...rest) => { if (ofReviews(path)) again++; return original(path, ...rest); });
  replaced(t, fsPromises, 'readdir', original => (path, ...rest) => { if (path === store.dirs.data) swept = true; return original(path, ...rest); });
  await fixture(t, { directory: first.directory, azure: first.azure });
  await eventually(() => swept, 'The load did not sweep.');
  // The sweep would read the reviews right after it looked at the data.
  await sleep(100);
  assert.deepEqual([opened, again], [1, 0]);
  await stat(named);
});
