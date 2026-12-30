// The runtime's tests, in parts (tests/runtime-*.test.mjs). This part: the name of a conversation, and what the terminal panel reads of a run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROLES } from '../src/config.mjs';
import { buildPanel, opensPanel } from '../src/tui-model.mjs';
import {
  commentData, commentStep, defaultAnswer, fixture, namesWritten, namingClosed, panelSource,
  renames, reportSession, reviewId, sleep, until, noFindings
} from './runtime-fixture.mjs';
import { azureError } from './fake-azure.mjs';

const settled = async () => { for (let turn = 0; turn < 50; turn++) await new Promise(resolve => setImmediate(resolve)); };
const pause = sleep, written = namesWritten, closed = namingClosed;
const renamed = (f, sessionID, title, titles) => { titles?.set(sessionID, title); f.publish({ type: 'session.renamed', data: { sessionID, title } }); };
const own = 'AZPR: PR #123 (repo)';

test('a conversation nobody named is named after the PR when a check or a review starts; a name that is there stays', async t => {
  const updates = f => f.calls.filter(call => call.kind === 'update');
  const titles = new Map();
  const f = await fixture(t, { titles });
  assert.match(await f.command('pr-check'), /\] READY/);
  await settled();
  assert.deepEqual(updates(f), [{ kind: 'update', sessionID: 'ordinary', title: 'AZPR: PR #123 (repo)' }], 'From the URL the person typed: the PR and its repository, not its title or organization.');
  // It has a name now: the review that follows leaves it, and so does a comment command.
  await f.command();
  await f.command('pr-comment', '');
  await settled();
  assert.equal(updates(f).length, 1);
  // Another conversation, by a review; one that a person or the host's model named keeps its name.
  await f.command('pr-review', f.azure.prUrl(), 'second');
  await settled();
  assert.deepEqual(updates(f).map(call => [call.sessionID, call.title]), [['ordinary', 'AZPR: PR #123 (repo)'], ['second', 'AZPR: PR #123 (repo)']]);
  titles.set('third', 'Fix the parser');
  await f.command('pr-check', f.azure.prUrl(), 'third');
  await settled();
  assert.equal(titles.get('third'), 'Fix the parser');
  assert.equal(updates(f).length, 2);
  // A command that is refused names nothing.
  await assert.rejects(f.commands.get('pr-review').execute({ sessionID: 'fourth', prompt: { text: 'https://dev.azure.com/other/proj/_git/repo/pullrequest/1' }, delivery: 'steer' }), /belongs to organization/);
  await settled();
  assert.equal(titles.has('fourth'), false);
});

test('naming a conversation never holds a command up: a host that cannot, fails or does not answer changes nothing', async t => {
  // No session.update on this host: nothing is asked of it.
  const plain = await fixture(t);
  assert.match(await plain.command('pr-check'), /\] READY/);
  assert.equal(plain.calls.some(call => call.kind === 'update'), false);
  // The update fails, or does not answer while the command runs: the command has its receipt all the same.
  let answer;
  for (const updating of [async () => { throw new Error('fixture update failed'); }, () => new Promise(resolve => { answer = resolve; })]) {
    const f = await fixture(t, { titles: new Map(), updating });
    assert.match(await f.command('pr-check'), /\] READY/);
    await settled();
    assert.equal(f.calls.filter(call => call.kind === 'update').length, 1);
    assert.doesNotMatch(JSON.stringify(f.notices), /fixture update failed/);
  }
  answer();
  // A session of another session (a child), or one the host cannot find, is left alone.
  for (const conversation of [id => ({ id, parentID: 'ses_parent', location: { directory: '/x' } }), async () => { throw new Error('fixture get failed'); }]) {
    const f = await fixture(t, { titles: new Map(), conversation });
    await f.command('pr-check').catch(() => {});
    await settled();
    assert.equal(f.calls.some(call => call.kind === 'update'), false);
  }
});

test('a name that anyone else gives a conversation around that moment stands: one given first stops the naming, one it may have replaced is written back', async t => {
  // The record is written when the naming has ended, which nothing waits for: it is read once it is there.
  const outcome = async receipt => {
    const file = join(/Private debug directory: ([^\n]+)/.exec(receipt)[1], 'conversation-name.json');
    for (let attempt = 0; ; attempt++) {
      try { return JSON.parse(await readFile(file, 'utf8')); }
      catch (error) { if (attempt >= 500) throw error; await pause(20); }
    }
  };
  // The watch stays open for a while after the host answered a write (`namingMs`), since an earlier name can be
  // reported after AZPR's own: WATCH where it is to close by itself, LONG where a case goes on reporting (it
  // ends by unloading then). Before a name is written back the watch waits a moment for what else the host
  // reports (50 ms); QUIET is longer than that, for what must not be written.
  const WATCH = 60, LONG = 60000, QUIET = 250;
  // Named, and the host reported it. The watch asked for renames alone, is still open in the turn in which the
  // host answered, and then closes by itself.
  {
    const titles = new Map(), host = renames();
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated });
    const check = f.command('pr-check');
    await host.answered(1);
    assert.deepEqual([written(f), titles.get('ordinary'), f.subscriptions, f.feeds.size], [[own], own, [{ types: ['session.renamed'] }], 1]);
    // A name given afterwards stands by itself: nothing is written again.
    renamed(f, 'ordinary', 'Renamed later', titles);
    await closed(f);
    assert.deepEqual([written(f), titles.get('ordinary'), await outcome(await check), f.feeds.size], [[own], 'Renamed later', { outcome: 'named', title: own }, 0]);
  }
  // A person names it between AZPR's read and AZPR's write. The host reports that name before AZPR's, which
  // therefore replaced it: it is written back, and the record does not hold it.
  {
    const titles = new Map(), host = renames();
    let named = false;
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated, updating: async input => { if (!named) { named = true; renamed(f, input.sessionID, 'Parser work', titles); } } });
    const check = f.command('pr-check');
    await host.answered(2);
    await closed(f);
    assert.deepEqual([written(f), titles.get('ordinary'), await outcome(await check), f.feeds.size], [[own, 'Parser work'], 'Parser work', { outcome: 'restored' }, 0]);
  }
  // Named again while it was written back: the name given last is the one that stays.
  {
    const titles = new Map(), host = renames();
    const given = ['First name', 'Second name'];
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated, updating: async input => { if (given.length) renamed(f, input.sessionID, given.shift(), titles); } });
    await f.command('pr-check');
    await host.answered(3);
    await closed(f);
    assert.deepEqual([written(f), titles.get('ordinary'), f.feeds.size], [[own, 'First name', 'Second name'], 'Second name', 0]);
  }
  // Nothing ties a rename that the host reports to the call that made it. While AZPR's write is under way,
  // someone gives the conversation AZPR's very words and then another name; AZPR's write lands last. The first
  // report with AZPR's words is not taken for AZPR's write: the other name is written back.
  {
    const titles = new Map(), host = renames();
    let first = true;
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated, updating: async input => {
      if (!first) return;
      first = false;
      renamed(f, input.sessionID, own, titles);
      renamed(f, input.sessionID, 'Chosen after all', titles);
    } });
    const check = f.command('pr-check');
    await host.answered(2);
    await closed(f);
    assert.deepEqual([written(f), titles.get('ordinary'), await outcome(await check), f.feeds.size], [[own, 'Chosen after all'], 'Chosen after all', { outcome: 'restored' }, 0]);
  }
  // The same when the host reports all of it a little later, after it answered AZPR's write: the watch has not
  // closed on the first report with AZPR's words.
  {
    const titles = new Map(), host = renames();
    const f = await fixture(t, { titles, namingMs: LONG, renames: false, updated: host.updated });
    await f.command('pr-check');
    await host.answered(1);
    assert.deepEqual(written(f), [own]);
    f.publish({ type: 'session.renamed', data: { sessionID: 'ordinary', title: own } });
    await pause(10);
    f.publish({ type: 'session.renamed', data: { sessionID: 'ordinary', title: 'Reported a little later' } });
    await pause(10);
    f.publish({ type: 'session.renamed', data: { sessionID: 'ordinary', title: own } });
    await host.answered(2);
    await f.cleanup();
    assert.deepEqual([written(f), titles.get('ordinary'), f.feeds.size], [[own, 'Reported a little later'], 'Reported a little later', 0]);
  }
  // AZPR's own words are never written back as someone's name. While AZPR's first write is under way, someone
  // gives a name, then AZPR's very words, then another name; AZPR's write lands last. The name given last is
  // written back, in one write when the host has reported all of it by then.
  {
    const titles = new Map(), host = renames();
    let first = true;
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated, updating: async input => {
      if (!first) return;
      first = false;
      for (const title of ['Name A', own, 'Name B']) renamed(f, input.sessionID, title, titles);
    } });
    const check = f.command('pr-check');
    await host.answered(2);
    await closed(f);
    assert.deepEqual([written(f), titles.get('ordinary'), await outcome(await check), f.feeds.size], [[own, 'Name B'], 'Name B', { outcome: 'restored' }, 0]);
  }
  // The same when the host reports them one by one, so that AZPR writes the first name back before it hears of
  // the second: the report of AZPR's first write, which comes after, is not taken for someone's name.
  {
    const titles = new Map(), host = renames();
    const f = await fixture(t, { titles, namingMs: LONG, renames: false, updated: host.updated });
    const report = title => f.publish({ type: 'session.renamed', data: { sessionID: 'ordinary', title } });
    await f.command('pr-check');
    await host.answered(1);
    report('Name A');
    report(own);
    await host.answered(2);
    assert.deepEqual(written(f), [own, 'Name A'], 'AZPR\'s words after a name: the name is written back.');
    report('Name B');
    report(own);
    await pause(QUIET);
    assert.deepEqual(written(f), [own, 'Name A'], 'AZPR\'s first write, reported late: nothing is written for it.');
    report('Name A');
    await host.answered(3);
    assert.deepEqual(written(f), [own, 'Name A', 'Name B'], 'The write of the first name landed after the second one, which is written back.');
    report('Name B');
    await f.cleanup();
    assert.deepEqual([written(f), titles.get('ordinary'), f.feeds.size], [[own, 'Name A', 'Name B'], 'Name B', 0]);
  }
  // Once the host has reported the name that AZPR wrote back, AZPR's first words can only be someone's own
  // choice: it stands.
  {
    const titles = new Map(), host = renames();
    let first = true;
    const f = await fixture(t, { titles, namingMs: LONG, updated: host.updated, updating: async input => { if (first) { first = false; renamed(f, input.sessionID, 'A name first', titles); } } });
    await f.command('pr-check');
    await host.answered(2);
    assert.deepEqual([written(f), titles.get('ordinary')], [[own, 'A name first'], 'A name first']);
    renamed(f, 'ordinary', own, titles);
    await pause(QUIET);
    await f.cleanup();
    assert.deepEqual([written(f), titles.get('ordinary'), f.feeds.size], [[own, 'A name first'], own, 0]);
  }
  // In doubt the name that is not AZPR's stays. Someone gives a name and then AZPR's very words, after AZPR's
  // write: that cannot be told from AZPR's write replacing the name, so the name is written back.
  {
    const titles = new Map(), host = renames();
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated });
    // The check is not waited for before the names are given: the watch stays open for WATCH only.
    const check = f.command('pr-check');
    await host.answered(1);
    renamed(f, 'ordinary', 'A name', titles);
    renamed(f, 'ordinary', own, titles);
    await host.answered(2);
    await closed(f);
    await check;
    assert.deepEqual([written(f), titles.get('ordinary')], [[own, 'A name'], 'A name']);
  }
  // Someone who goes on renaming in step with AZPR does not make it write without end.
  {
    const titles = new Map(), host = renames();
    let count = 0;
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated, updating: async input => { renamed(f, input.sessionID, `Name ${++count}`, titles); } });
    await f.command('pr-check');
    await host.answered(4);
    await closed(f);
    assert.deepEqual([written(f), f.feeds.size], [[own, 'Name 1', 'Name 2', 'Name 3'], 0], 'Its own name and three written back: no more.');
  }
  // The host reports a name while the conversation is read: it is named already, and nothing is written.
  {
    const titles = new Map();
    const f = await fixture(t, { titles, namingMs: WATCH, conversation: id => { renamed(f, id, 'Named meanwhile'); return { id, location: { directory: f.directory } }; } });
    const receipt = await f.command('pr-check');
    await closed(f);
    assert.deepEqual([written(f), await outcome(receipt), f.feeds.size], [[], { outcome: 'kept' }, 0]);
  }
  // The same when the host reported another conversation's name before it: everything it has reported by then
  // is looked at, not only what came first.
  {
    const titles = new Map();
    const f = await fixture(t, { titles, namingMs: WATCH, conversation: id => {
      renamed(f, 'ses_another', 'Not this one');
      renamed(f, 'ses_a_third', 'Nor this one');
      renamed(f, id, 'Named meanwhile');
      return { id, location: { directory: f.directory } };
    } });
    const receipt = await f.command('pr-check');
    await closed(f);
    assert.deepEqual([written(f), await outcome(receipt), f.feeds.size], [[], { outcome: 'kept' }, 0]);
  }
  // Another conversation's name is nothing to this one.
  {
    const titles = new Map(), host = renames();
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated, conversation: id => { renamed(f, 'ses_another', 'Not this one'); return { id, location: { directory: f.directory } }; } });
    await f.command('pr-check');
    await host.answered(1);
    await closed(f);
    assert.deepEqual([written(f), titles.get('ordinary')], [[own], own]);
  }
  // Nor does it put a write-back off: the moment AZPR waits before one is a moment without a name of this
  // conversation, however often the host reports names of others meanwhile.
  {
    const titles = new Map(), host = renames();
    const f = await fixture(t, { titles, namingMs: LONG, renames: false, updated: host.updated });
    await f.command('pr-check');
    await host.answered(1);
    f.publish({ type: 'session.renamed', data: { sessionID: 'ordinary', title: 'A name' } });
    f.publish({ type: 'session.renamed', data: { sessionID: 'ordinary', title: own } });
    const others = setInterval(() => f.publish({ type: 'session.renamed', data: { sessionID: 'ses_another', title: 'Not this one' } }), 10);
    try { await host.answered(2); } finally { clearInterval(others); }
    assert.deepEqual(written(f), [own, 'A name']);
    await f.cleanup();
  }
  // A host that reports no renames could have a name replaced unseen: no conversation is named there.
  {
    const f = await fixture(t, { titles: new Map(), events: false });
    assert.match(await f.command('pr-check'), /\] READY/);
    await settled();
    assert.deepEqual(written(f), []);
  }
  // A host that does not report AZPR's own rename: the watch ends by itself, and the record says that it cannot tell.
  {
    const host = renames();
    const f = await fixture(t, { titles: new Map(), renames: false, namingMs: WATCH, updated: host.updated });
    const receipt = await f.command('pr-check');
    await host.answered(1);
    await closed(f);
    assert.deepEqual([written(f), await outcome(receipt), f.feeds.size], [[own], { outcome: 'unconfirmed' }, 0]);
  }
  // The host refuses the write and reports nothing: the record says so.
  {
    const f = await fixture(t, { titles: new Map(), namingMs: WATCH, updating: async () => { throw new Error('fixture update failed'); } });
    const receipt = await f.command('pr-check');
    await closed(f);
    assert.deepEqual([written(f), await outcome(receipt), f.feeds.size], [[own], { outcome: 'failed' }, 0]);
  }
  // A feed that fails while the conversation is still being read: no rejection is left without a handler, which
  // would end a process that treats one as fatal, and nothing is written, since nothing could be seen.
  {
    const unhandled = [];
    const note = reason => unhandled.push(String(reason));
    process.on('unhandledRejection', note);
    t.after(() => process.off('unhandledRejection', note));
    let answer;
    // The held read also holds the lookup with which the command itself asks whose session it was typed in; the
    // short limit ends that one, which otherwise waits five seconds for an answer that comes only after it.
    const f = await fixture(t, { titles: new Map(), feedFailure: true, removeTimeoutMs: 30, conversation: id => new Promise(resolve => { answer = () => resolve({ id, location: { directory: f.directory } }); }) });
    await f.commands.get('pr-check').execute({ sessionID: 'ordinary', prompt: { text: f.azure.prUrl() }, delivery: 'steer' });
    await settled();
    await pause(30);
    answer?.();
    await settled();
    await pause(30);
    assert.deepEqual([unhandled, written(f)], [[], []]);
  }
  // One conversation is named by one watch at a time. A check ends while its rename is still under way; the next
  // command would otherwise watch as well, and one watch would take the other's write for someone's choice.
  {
    const titles = new Map(), host = renames();
    let release;
    const slow = new Promise(resolve => { release = resolve; });
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated, updating: () => slow });
    await f.command('pr-check');
    await until(() => written(f).length > 0, 'The first rename began');
    assert.deepEqual([written(f), f.subscriptions.length], [[own], 1], 'The first rename is under way.');
    await f.command('pr-check');
    await settled();
    assert.deepEqual([written(f), f.subscriptions.length], [[own], 1], 'The second check starts no watch of its own.');
    release();
    await host.answered(1);
    renamed(f, 'ordinary', 'A person\'s name', titles);
    await closed(f);
    assert.deepEqual([written(f), titles.get('ordinary'), f.feeds.size], [[own], 'A person\'s name', 0]);
    // Once that watch has ended, a later command may name a conversation that still has no name.
    titles.delete('ordinary');
    await f.command('pr-check');
    await host.answered(2);
    await closed(f);
    assert.deepEqual([written(f), titles.get('ordinary')], [[own, own], own]);
  }
  // A write that the host answers long after the watch would have closed: a person names the conversation while
  // it is under way, and it lands afterwards. The watch is not closed during a write of its own, so the name it
  // replaced is still written back.
  {
    const titles = new Map(), host = renames();
    let first = true;
    const f = await fixture(t, { titles, namingMs: WATCH, updated: host.updated, updating: async input => {
      if (!first) return;
      first = false;
      await pause(20);
      renamed(f, input.sessionID, 'Named while AZPR wrote', titles);
      await pause(WATCH * 3);
    } });
    const check = f.command('pr-check');
    await host.answered(2);
    await closed(f);
    assert.deepEqual([written(f), titles.get('ordinary'), await outcome(await check), f.feeds.size], [[own, 'Named while AZPR wrote'], 'Named while AZPR wrote', { outcome: 'restored' }, 0]);
  }
});

test('unloading the plugin ends a naming that is under way: its write is waited for, and a name it replaced is written back', async t => {
  // The command has ended; its rename is still under way when a person names the conversation, and then the
  // plugin is unloaded. Unloading waits for the write, which lands over the person's name, and writes it back.
  {
    const titles = new Map();
    let release, first = true;
    const slow = new Promise(resolve => { release = resolve; });
    const f = await fixture(t, { titles, namingUnloadMs: 60000, updating: async () => { if (first) { first = false; await slow; } } });
    await f.command('pr-check');
    await until(() => written(f).length > 0, 'The rename began');
    assert.deepEqual(written(f), [own]);
    renamed(f, 'ordinary', 'Mine', titles);
    const unloaded = f.cleanup();
    await settled();
    assert.equal(f.feeds.size, 1, 'The watch is still open: its write has not been answered.');
    release();
    await unloaded;
    assert.deepEqual([written(f), titles.get('ordinary'), f.feeds.size], [[own, 'Mine'], 'Mine', 0]);
  }
  // A watch that only waits for the host's reports ends within a moment, and no command names anything afterwards.
  {
    const titles = new Map(), host = renames();
    const f = await fixture(t, { titles, namingMs: 60000, updated: host.updated });
    await f.command('pr-check');
    await host.answered(1);
    assert.equal(f.feeds.size, 1);
    const before = Date.now();
    await f.cleanup();
    assert.ok(Date.now() - before < 30000, 'Unloading does not wait out the whole watch.');
    assert.deepEqual([written(f), titles.get('ordinary'), f.feeds.size], [[own], own, 0]);
  }
  // A host that never answers the write is not waited for without end; nothing more can be done there.
  {
    const f = await fixture(t, { titles: new Map(), namingUnloadMs: 300, updating: () => new Promise(() => {}) });
    await f.command('pr-check');
    await until(() => written(f).length > 0, 'The rename began');
    const before = Date.now();
    await f.cleanup();
    const waited = Date.now() - before;
    assert.ok(waited >= 250 && waited < 10000, `Unloading waited ${waited} ms.`);
    assert.equal(f.feeds.size, 0);
  }
});

test('the terminal panel keeps a review\'s result when the run says afterwards that no preview follows', async t => {
  // The default path of a review without findings: the receipt, then one more notice of the same run.
  const f = await fixture(t, { answer: noFindings, settings: s => { s.afterReview = { review: 'preview' }; } });
  const receipt = await f.command();
  const step = await commentStep(f, receipt);
  assert.match(step.skipped, /^\[AZPR [a-f0-9]{8}\] Automatic preview skipped: /);
  assert.equal(f.notices.filter(n => n.sessionID === 'ordinary').at(-1).text, step.skipped, 'The note is the run\'s last word in the conversation.');
  assert.equal(opensPanel(step.skipped), false);
  const panel = buildPanel(panelSource(f), 'ordinary');
  // Without findings nothing follows the passes: the report waits in the session of the last one.
  const report = f.sessionsFor('azpr-review-reviewerb')[0].id;
  assert.equal(reportSession(receipt), report);
  assert.deepEqual([panel.run, panel.status], [reviewId(receipt), 'COMPLETE'], 'The receipt still says how the run ended.');
  assert.deepEqual(panel.rows.filter(row => row.report).map(row => [row.id, row.state]), [[report, 'complete']]);
  assert.deepEqual(panel.rows.map(row => row.id).sort(), [...f.sessions.keys()].sort(), 'Both passes are listed.');
  assert.match(panel.markdown, new RegExp(`^# AZPR ${panel.run} — COMPLETE\\n`));
});

test('the terminal panel in a review\'s own session shows the comment run typed there; an enclosed report names no session', async t => {
  const f = await fixture(t, { files: ['/src/Main.java', '/src/Util.java'], settings: s => { s.returnReport = 'full'; } });
  const receipt = await f.command();
  // The session that holds the report: the last one of the review, the severity rating's.
  const report = f.sessionsFor('azpr-review-rating')[0].id;
  assert.equal(reportSession(receipt), report);
  // returnReport: full: the receipt encloses the report. Its stage lines are the runtime's; the report's text is not.
  assert.match(receipt, /<azpr_report_data>/);
  const review = buildPanel(panelSource(f), 'ordinary');
  const stageSessions = [...receipt.split('<azpr_report_data>')[0].matchAll(/^- azpr-[^\n]*session=(ses_[A-Za-z0-9]+)/gm)].map(match => match[1]);
  assert.deepEqual(review.rows.map(row => row.id).sort(), [...stageSessions].sort());
  // /pr-comment typed in the session that holds the report: the runtime answers there, not in the conversation.
  const before = f.notices.filter(n => n.sessionID === 'ordinary').length;
  const preview = await f.command('pr-comment', '', report);
  assert.match(preview, /\] PREVIEW/);
  assert.equal(f.notices.filter(n => n.sessionID === 'ordinary').length, before, 'Nothing more was told to the conversation.');
  const inReport = buildPanel(panelSource(f), report);
  assert.deepEqual([inReport.run, inReport.status], [reviewId(preview), 'PREVIEW']);
  assert.match(inReport.markdown, /PR Review Summary/);
  assert.doesNotMatch(inReport.markdown, /^# AZPR /, 'The preview took the report\'s place.');
  assert.match(inReport.documentHead, new RegExp(`^\\[AZPR ${inReport.run}\\] PREVIEW; source review=${reviewId(receipt)}$`));
  assert.ok(inReport.rows.some(row => row.id === report && row.report));
  // The conversation was told about the review only, and shows that.
  const inConversation = buildPanel(panelSource(f), 'ordinary');
  assert.deepEqual([inConversation.run, inConversation.status], [reviewId(receipt), 'COMPLETE']);
  // --show typed there as well.
  const shown = await f.command('pr-comment', '--show', report);
  assert.match(shown, /^\[AZPR\] Saved preview of review /);
  const again = buildPanel(panelSource(f), report);
  assert.match(again.documentHead, /^\[AZPR\] Saved preview of review /);
  assert.ok(again.markdown.length > 100 && inReport.markdown.startsWith(again.markdown));
});

test('the terminal panel keeps the review\'s report in view when a comment run fails before it has a preview', async t => {
  let failPlanning = true;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; },
    answer: ({ role }) => failPlanning && ROLES[role].format === 'comment-plan' ? { $provider: 401 } : undefined });
  const receipt = await f.command();
  const report = reportSession(receipt);
  const failed = await f.command('pr-comment', '');
  assert.match(failed, /\] INCOMPLETE; source review=/);
  assert.match(failed, /<azpr_comment_data>\n\n<\/azpr_comment_data>/, 'The receipt has the block for a preview, and nothing in it.');
  assert.equal(opensPanel(failed), false);
  for (const sessionID of ['ordinary', report]) {
    const panel = buildPanel(panelSource(f), sessionID);
    assert.deepEqual([panel.run, panel.status], [reviewId(failed), 'INCOMPLETE'], sessionID);
    assert.match(panel.markdown, new RegExp(`^# AZPR ${reviewId(receipt)} — COMPLETE\\n`), 'The report of the review the run acted on is still shown.');
    assert.ok(panel.rows.some(row => row.id === report && row.report));
  }
  // The cause fixed, the next run's preview takes the report's place.
  failPlanning = false;
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /\] PREVIEW; source review=/);
  assert.match(buildPanel(panelSource(f), 'ordinary').markdown, /PR Review Summary/);
});

test('a comment that quotes the closing tag of AZPR\'s own notice is shown in the panel as it is posted', async t => {
  // A review of code that writes such notices: the planned comment quotes the tag and the form it is written in.
  const quote = "The writer appends the tag itself:\n\n```js\nbody += '\\n</azpr_comment_data>\\n'; // inside a block: &lt;/azpr_comment_data&gt;\n```\n\nEscape `</azpr_comment_data>` before enclosing the preview.";
  const f = await fixture(t, { files: ['/src/Main.java'], answer: input => {
    if (ROLES[input.role].format !== 'comment-plan') return undefined;
    const plan = defaultAnswer(input);
    return { ...plan, comments: plan.comments.map(comment => ({ ...comment, body: `${comment.body}\n\n${quote}` })) };
  } });
  const review = reviewId(await f.command());
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /\] PREVIEW; source review=/);
  // The notice ends its block once, where the runtime put the tag; the conversation's model reads the quote escaped.
  assert.equal(preview.split('</azpr_comment_data>').length, 2);
  assert.ok(commentData(preview).includes("body += '\\n&lt;/azpr_comment_data&gt;\\n'; // inside a block: &amp;lt;/azpr_comment_data&amp;gt;"));
  const planned = buildPanel(panelSource(f), 'ordinary');
  assert.deepEqual([planned.run, planned.status], [reviewId(preview), 'PREVIEW']);
  assert.ok(planned.markdown.includes(quote), 'The panel shows the comment as it was planned.');
  // --show: the saved preview, enclosed the same way.
  const shown = await f.command('pr-comment', '--show');
  assert.match(shown, new RegExp(`^\\[AZPR\\] Saved preview of review ${review}\\b`));
  assert.equal(shown.split('</azpr_comment_data>').length, 2);
  assert.ok(buildPanel(panelSource(f), 'ordinary').markdown.includes(quote));
  // Publication posts that text.
  assert.match(await f.command('pr-comment', '--publish'), /\] POSTED/);
  const posted = f.azure.state.threads.flatMap(thread => thread.comments.map(comment => comment.content)).filter(content => content.includes('azpr_comment_data'));
  assert.ok(posted.length >= 1 && posted.every(content => content.includes(quote)), 'What was posted is what the panel showed.');
});

// The terminal panel (src/tui-model.mjs) reads these notices as text: their form is part of what a run tells the user.
test('the terminal panel reads what a review, its report and its preview tell the conversation', async t => {
  const f = await fixture(t, { files: ['/src/Main.java', '/src/Util.java'] });
  const receipt = await f.command();
  const texts = f.notices.filter(n => n.sessionID === 'ordinary').map(n => n.text);
  assert.equal(opensPanel(texts[0]), true, 'The STARTED notice of a review opens the panel.');
  const progressNotices = texts.filter(text => /\] PROGRESS — /.test(text));
  assert.ok(progressNotices.length >= 2 && progressNotices.every(text => !opensPanel(text)), 'Progress notices leave the panel as it is.');
  assert.equal(opensPanel(receipt), true, 'The receipt names the session that holds the report.');
  const review = buildPanel(panelSource(f), 'ordinary');
  assert.deepEqual([review.run, review.status, review.progress], [reviewId(receipt), 'COMPLETE', undefined]);
  const stageSessions = [...receipt.matchAll(/^- azpr-[^\n]*session=(ses_[A-Za-z0-9]+)/gm)].map(match => match[1]);
  assert.equal(stageSessions.length, 4, 'Two passes, the duplicate check and the severity rating.');
  assert.deepEqual(review.rows.map(row => row.id).sort(), [...stageSessions].sort(), 'Every stage the receipt names is a row.');
  const report = f.sessionsFor('azpr-review-rating')[0].id;
  assert.deepEqual(review.rows.filter(row => row.report).map(row => row.id), [report], 'The last session of the review, the rating\'s, holds the report.');
  assert.deepEqual(review.rows.map(row => row.label).sort(), ['Duplicate check', 'Review (reviewer 1 of 2)', 'Review (reviewer 2 of 2)', 'Severity rating']);
  assert.ok(review.rows.every(row => row.state === 'complete' && !/^azpr-/.test(row.label)), 'Rows carry the sessions\' titles and the stages\' results.');
  assert.match(review.markdown, new RegExp(`^# AZPR ${review.run} — COMPLETE\\n\\n[\\s\\S]*REVIEW_REPORT`), 'The report queued to that session is the document.');
  assert.deepEqual([review.needs, review.inbox, review.deleted], [[], undefined, 0]);
  const inReport = buildPanel(panelSource(f), report);
  assert.deepEqual([inReport.run, inReport.markdown], [review.run, review.markdown], 'In the report session the panel shows the same run.');
  // A preview: its STARTED notice opens the panel, and its receipt encloses the document.
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /\] PREVIEW/);
  assert.equal(opensPanel(f.notices.find(n => /\] STARTED \/pr-comment/.test(n.text)).text), true);
  assert.equal(opensPanel(preview), true);
  const planned = buildPanel(panelSource(f), 'ordinary');
  assert.deepEqual([planned.run, planned.status], [reviewId(preview), 'PREVIEW']);
  // While the comments were planned, the STARTED notice already named the review: its report and sessions stayed in view.
  const upTo = f.notices.findIndex(n => /\] STARTED \/pr-comment/.test(n.text));
  const planning = buildPanel({ ...panelSource(f), pending: id => panelSource(f).pending(id).filter(entry => Number(entry.id.slice(4)) <= upTo) }, 'ordinary');
  assert.deepEqual([planning.run, planning.status, planning.markdown], [reviewId(preview), 'RUNNING', review.markdown]);
  assert.ok(planning.rows.some(row => row.id === report && row.report));
  assert.match(planned.markdown, /PR Review Summary/);
  assert.doesNotMatch(planned.markdown, /azpr_comment_data|<!-- azpr-comment:/, 'The enclosing tags and the comment markers are not part of what is shown.');
  assert.match(planned.documentHead, new RegExp(`^\\[AZPR ${planned.run}\\] PREVIEW; source review=${review.run}$`));
  assert.ok(planned.rows.some(row => row.id === report && row.report), 'The review\'s report session stays listed next to the comment run.');
  // --show answers at once with the saved preview; a check has nothing for the panel.
  const shown = await f.command('pr-comment', '--show');
  assert.match(shown, /^\[AZPR\] Saved preview of review /);
  assert.equal(opensPanel(shown), true);
  const again = buildPanel(panelSource(f), 'ordinary');
  assert.ok(again.markdown.length > 100 && planned.markdown.startsWith(again.markdown), 'The saved preview shown again is the same document, without the line about posting it.');
  assert.match(again.documentHead, /^\[AZPR\] Saved preview of review /);
  // A check starts no session; its receipt encloses the table of checks, and the review before it is not its business.
  const before = f.notices.length;
  const check = await f.command('pr-check');
  assert.match(check, /\] READY/);
  assert.deepEqual(f.notices.slice(before).map(n => opensPanel(n.text)), [false, true], 'The STARTED notice of a check leaves the panel alone; its receipt opens it.');
  const checked = buildPanel(panelSource(f), 'ordinary');
  assert.deepEqual([checked.run, checked.status, checked.rows], [reviewId(check), 'READY', []]);
  assert.match(checked.markdown, /^## Source readiness\n[\s\S]*\n\| Check \| Result \| Detail \|\n/, 'The check\'s table is the document.');
});


// Goes on once `met()` holds, without a clock: the tests below hold the clock still.
const untilMet = async (met, what) => { for (let turn = 0; !met(); turn++) { assert.ok(turn < 100000, what); await new Promise(resolve => setImmediate(resolve)); } };
const renamedTo = (f, ...names) => { for (const title of names) f.publish({ type: 'session.renamed', data: { sessionID: 'ordinary', title } }); };
/**
 * A check whose conversation AZPR has named, on a clock that moves only by `pass(ms)`. The host reports nothing by
 * itself. `slow` is how long it takes to answer AZPR's first write; the clock stands where that answer came.
 */
const namedCheck = async (t, { slow = 0, ...options } = {}) => {
  let answer, answers = 0;
  const first = new Promise(resolve => { answer = resolve; });
  // Before the fixture's own clean-up, which waits on real timers.
  t.after(() => t.mock.timers.reset());
  const f = await fixture(t, { titles: new Map(), renames: false, updating: () => first, updated: () => { answers++; }, ...options });
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const pass = async ms => { t.mock.timers.tick(ms); await settled(); };
  await f.command('pr-check');
  await untilMet(() => written(f).length === 1, 'AZPR writes its name.');
  await pass(slow);
  answer();
  await untilMet(() => answers === 1, 'The host answers the write.');
  await settled();
  return { f, pass };
};
/** The fixture's feed as `change(feed)` makes it, for whoever subscribes from now on. */
const withFeed = (f, change) => {
  const { subscribe } = f.context.event;
  f.context.event.subscribe = options => ({ [Symbol.asyncIterator]: () => change(() => subscribe(options)[Symbol.asyncIterator]()) });
};

test('a check names its conversation when it starts, before Azure DevOps has answered, and also where it fails', async t => {
  const f = await fixture(t, { titles: new Map() });
  let early;
  f.azure.state.fail.pr = async () => {
    // The PR is not answered before the conversation has its name, or a time in which it would have been given.
    for (const end = Date.now() + 2000; !written(f).length && Date.now() < end;) await pause(5);
    early ??= written(f);
    return azureError(403, 'AccessDeniedException', 'TF401027: You need the permission to read.');
  };
  assert.match(await f.command('pr-check'), /\] NOT_READY/);
  assert.deepEqual(early, [own], 'The name is given while the check still waits for the PR.');
  await settled();
  assert.deepEqual(written(f), [own]);
});

test('AZPR listens for renames before it reads the conversation, also where the feed listens only from its first read', async t => {
  let f;
  f = await fixture(t, { titles: new Map(), namingMs: 60, conversation: id => { renamed(f, id, 'Named meanwhile'); return { id, location: { directory: f.directory } }; } });
  // The feed is opened by the first read: what the host reported before that is lost.
  withFeed(f, open => { let feed; return { next: () => (feed ??= open()).next(), return: async () => feed?.return() }; });
  await f.command('pr-check');
  await closed(f);
  assert.deepEqual(written(f), [], 'The name given during the read was heard, and nothing is written over it.');
});

test('the moment before a name is written back begins again with each further name of that conversation', async t => {
  const { f, pass } = await namedCheck(t, { namingMs: 60000 });
  // Longer than the moment (50 ms) in all, never between two names.
  for (const name of ['Name 1', 'Name 2', 'Name 3']) {
    renamedTo(f, name, own);
    await settled();
    await pass(40);
    assert.deepEqual(written(f), [own], `Nothing is written back while the host goes on reporting names (${name}).`);
  }
  await pass(10);
  assert.deepEqual(written(f), [own, 'Name 3'], 'The last name, once the moment has passed without another.');
});

test('the watch stays open for its while after the host answered a write, however long the answer took', async t => {
  const { f, pass } = await namedCheck(t, { namingMs: 100, slow: 1000 });
  await pass(40);
  assert.equal(f.feeds.size, 1, 'The while begins with the answer, not with the write.');
  renamedTo(f, 'A name', own);
  await settled();
  await pass(50);
  assert.deepEqual(written(f), [own, 'A name']);
});

test('without a setting of its own the watch stays open for a real while after AZPR named the conversation', async t => {
  const { f, pass } = await namedCheck(t);
  await pass(1000);
  assert.equal(f.feeds.size, 1, 'A second after the answer the watch is still open.');
  renamedTo(f, 'A name', own);
  await settled();
  await pass(50);
  assert.deepEqual(written(f), [own, 'A name']);
});

test('the watch is not closed while a name is due to be written back', async t => {
  const { f, pass } = await namedCheck(t, { namingMs: 100 });
  await pass(90);
  renamedTo(f, 'A name', own);
  await settled();
  // The watch's while ends within the moment that AZPR waits before the write.
  await pass(20);
  assert.equal(f.feeds.size, 1, 'The watch is open while the write is due.');
  await pass(30);
  assert.deepEqual(written(f), [own, 'A name']);
});

test('no read of the feed is left without a handler, also one that fails as the watch ends at once', async t => {
  const unhandled = [], note = reason => unhandled.push(String(reason));
  process.on('unhandledRejection', note);
  t.after(() => process.off('unhandledRejection', note));
  let f, rejected = 0;
  f = await fixture(t, { titles: new Map(), namingMs: 60, conversation: id => { renamed(f, id, 'Named meanwhile'); return { id, location: { directory: f.directory } }; } });
  // Closing this feed fails the reads that still wait.
  withFeed(f, open => {
    const feed = open();
    return { next: () => feed.next().then(result => { if (!result.done) return result; rejected++; throw new Error('A read of the feed was left without a handler'); }), return: () => feed.return() };
  });
  await f.command('pr-check');
  await closed(f);
  await settled();
  assert.deepEqual([rejected, unhandled, written(f)], [1, [], []], 'The read that waited failed, and AZPR handled it.');
});

test('a feed that fails has ended: a conversation is not named where AZPR can no longer see a rename', async t => {
  // The conversation is read at once, so nothing but the failed feed keeps AZPR from naming it.
  const f = await fixture(t, { titles: new Map(), feedFailure: true, namingMs: 60 });
  await f.command('pr-check');
  await closed(f);
  assert.deepEqual(written(f), []);
});

test('a name that could not be written back, or whose write the host did not report, is not on the run\'s record', async t => {
  // The host reports a person's name and then AZPR's own, so the name is written back; that second write is
  // refused, or taken without a report. The fixture's own reports are off: both cases say what the host reports.
  const records = [];
  for (const [ending, second] of [['failed', () => { throw new Error('fixture update failed'); }], ['unconfirmed', () => {}]]) {
    let writes = 0;
    const f = await fixture(t, { titles: new Map(), namingMs: 60, renames: false, updating: async ({ sessionID }) => {
      if (++writes > 1) return second();
      renamed(f, sessionID, 'Parser work');
      renamed(f, sessionID, own);
    } });
    const receipt = await f.command('pr-check');
    await closed(f);
    assert.deepEqual(written(f), [own, 'Parser work'], ending);
    const file = join(/Private debug directory: ([^\n]+)/.exec(receipt)[1], 'conversation-name.json');
    let record;
    // Nothing waits for the record: it is read once it is there.
    for (let attempt = 0; !record; attempt++) {
      try { record = JSON.parse(await readFile(file, 'utf8')); }
      catch (error) { if (attempt >= 500) throw error; await pause(20); }
    }
    records.push(record);
  }
  assert.deepEqual(records, [{ outcome: 'failed' }, { outcome: 'unconfirmed' }], 'Each record says how it ended and holds no name.');
});

test('the preview on screen holds the summary and every comment whole, as they are posted, however long a comment is', async t => {
  const long = Array.from({ length: 55 }, (_, i) => `Step ${i + 1} of the failure, which the comment tells in full.`).join('\n');
  const f = await fixture(t, { files: ['/src/Main.java'], answer: input => {
    if (ROLES[input.role].format !== 'comment-plan') return undefined;
    const plan = defaultAnswer(input);
    return { ...plan, comments: plan.comments.map(comment => ({ ...comment, body: `${comment.body}\n\n${long}` })) };
  } });
  await f.command();
  const onScreen = [];
  for (const flag of ['', '--show']) {
    await f.command('pr-comment', flag);
    onScreen.push(buildPanel(panelSource(f), 'ordinary').markdown);
  }
  assert.match(await f.command('pr-comment', '--publish'), /\] POSTED/);
  const posted = f.azure.state.threads.map(thread => thread.comments[0].content);
  // Each one without its marker, which is no text for a person; the panel leaves out blank lines at most.
  const lines = text => text.replace(/\n*<!-- azpr-comment:[a-f0-9]{32} -->\s*$/, '').split('\n').filter(line => line.trim()).join('\n');
  const inline = posted.filter(content => content.includes(long));
  assert.ok(inline.length >= 1 && inline.every(content => content.length > 3000) && posted.length > inline.length, 'A summary and at least one long comment were posted.');
  for (const [index, markdown] of onScreen.entries()) {
    for (const content of posted) assert.ok(lines(markdown).includes(lines(content)), `${['The preview', 'The saved preview (--show)'][index]} shows only part of a comment that was posted: ${content.slice(0, 80)}`);
  }
});
