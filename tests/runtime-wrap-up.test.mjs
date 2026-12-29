// The runtime's tests, in parts (tests/runtime-*.test.mjs). This part: whether a PR can be wrapped up, as the report,
// the receipt and a preview say it, and the next round, as a text names it and the terminal panel offers it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLES } from '../src/config.mjs';
import { wrapUp, wrapUpLine } from '../src/wrap-up.mjs';
import { deserializeReview } from '../src/store.mjs';
import { createActions } from '../src/tui-actions.mjs';
import { AZURE_HEADERS, fakeAzure, azureError } from './fake-azure.mjs';
import {
  COMPLETE, SINCE_HEAD, commentStep, completeAnswer, finding, fixture, leave, nextIn, nextRound, offersNothing, offersRound, panelAt, panelOf,
  partialAnswer, pathOf, receiptParts, reportSession, reviewId, roundSent, savedReview
} from './runtime-fixture.mjs';

const FILES = ['/src/A.java', '/src/B.java'], LATER = 'f'.repeat(40);
const text = path => Array.from({ length: 40 }, (_, index) => `line ${index + 1} of ${path}`).join('\n') + '\n';
const lineOf = location => Number(/:(\d+)/.exec(location)[1]);
/** A finding on one line of a file; its level is the one the rating gives it (`level`). */
const at = (path, line, level, summary = `Defect on line ${line}`) => ({ ...finding(`F-${line}`, path, level, `${summary} (${level})`), location: `head:${path}:${line}` });
const NO_MERGE_BASE = { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...AZURE_HEADERS }, body: JSON.stringify({ value: [{ id: 1, sourceRefCommit: { commitId: 'b'.repeat(40) }, targetRefCommit: { commitId: 'c'.repeat(40) } }] }) };
const ICONS = { high: '🔴', medium: '🟡', low: '🔵' };

/**
 * A fixture whose reviewers report what a test scripts: `state.first` and `state.second` are the findings of the two
 * passes (those in the files a session was given), `state.checks` what the check says of earlier findings, by ID;
 * without a word there, a finding is still there on the lines it had. `state.meanwhile` happens once, while a
 * reviewer works. Each file has forty lines.
 */
async function rounds(t, { files = FILES, target, ...options } = {}) {
  const state = { first: [], second: [], checks: {} };
  const azure = fakeAzure({ files, sources: Object.fromEntries(files.map(path => [path, text(path)])), ...target });
  const f = await fixture(t, { azure, files, answer({ role, packet }) {
    const { format, slot } = ROLES[role];
    if (format === 'initial') {
      const happens = state.meanwhile;
      delete state.meanwhile;
      happens?.();
      const own = (slot ? state.second : state.first).filter(item => packet.assignment.files.includes(pathOf(item.location)));
      // `state.omitted` is a file that the second pass leaves out, `state.unread` one that both leave out.
      const answer = state.gaps ? partialAnswer(packet, own, state.gaps) : completeAnswer(packet, own);
      const without = state.unread ?? (slot ? state.omitted : undefined);
      return without ? { ...answer, coverage: { ...answer.coverage, files: packet.assignment.files.filter(path => path !== without) } } : answer;
    }
    // The level a finding is given stands in its summary, which is all the rating reads of it.
    if (format === 'rating') return { status: 'COMPLETE', report: '', ratings: packet.assignment.findings.map(({ id, summary }) => ({ id, severity: /\((high|medium|low)\)/.exec(summary)[1], reason: 'Fixture rating.' })) };
    if (format === 'fix-check') return { checks: packet.assignment.findings.map(({ id, location }) => ({ id, state: 'open', reason: `${id} still stands.`, location: location.replace(/^base:/, 'head:'), ...state.checks[id] })) };
    if (format !== 'comment-plan' || packet.commentWork.kind === 'group') return undefined;
    const planned = packet.findings.filter(item => item.severity !== 'low');
    return { status: 'READY', ...(packet.commentWork.allowSummary ? { summary: 'Fixture purpose.' } : {}),
      comments: planned.map(item => ({ findingId: item.id, severity: item.severity, path: pathOf(item.location), startLine: lineOf(item.location), endLine: lineOf(item.location), anchor: azure.state.sources[pathOf(item.location)].split('\n')[lineOf(item.location) - 1],
        body: `${ICONS[item.severity]} ${item.severity}: ${item.id} loses state\n\nTrigger, impact and correction.` })),
      skipped: packet.findings.filter(item => item.severity === 'low').map(item => ({ findingId: item.id, cause: 'low-severity', reason: 'Low severity.' })) };
  }, ...options });
  /** A push that puts other texts on lines of a file. */
  const push = (head, path, ...lines) => {
    const rows = azure.state.sources[path].split('\n');
    for (const line of lines) rows[line - 1] = `${rows[line - 1]}, changed by ${head.slice(0, 1)}`;
    return azure.push({ head, sources: { [path]: rows.join('\n') } });
  };
  return { f, state, azure, push, url: azure.prUrl() };
}
const reportOf = (f, receipt) => f.notices.findLast(notice => notice.sessionID === reportSession(receipt) && notice.text.startsWith(`# AZPR ${reviewId(receipt)} — `)).text;
const noticeOf = receipt => /\nWrap-up notice: ([^\n]+)\n/.exec(receipt)?.[1];
// Every form in which one of these texts could reach a place it does not belong: the PR, or a model.
const WORDS = /wrap(?:ped|ping)?[- ]up|in the way|\bround (?:\d|before)|unchanged code|next round|結案|结案|第 \d+ [輪轮]|阻擋|阻塞|本次[已未][變变]更/i;

test('the report opens with what is in the way, the receipt and the preview say it in one line, and nothing of it reaches a model or the PR, in any language', async t => {
  for (const [language, title, ready] of [['en', '**Cannot be wrapped up yet**: ', '**Can be wrapped up**: '], ['zh-TW', '**未達結案條件**：', '**已達結案條件**：'], ['zh-CN', '**未达结案条件**：', '**已达结案条件**：']]) {
    const { f, state, azure, push, url } = await rounds(t, { settings: s => { s.outputLanguage = language; } });
    const written = () => azure.state.calls.filter(call => call.method !== 'GET').map(call => (typeof call.body === 'string' ? call.body : JSON.stringify(call.body)));
    state.first = [at('/src/A.java', 5, 'high'), at('/src/A.java', 30, 'medium')];
    state.second = [at('/src/B.java', 9, 'low')];

    // Without --since: the first round.
    const first = await f.command('pr-review', url), R = reviewId(first);
    assert.match(first, COMPLETE);
    assert.equal(noticeOf(first), 'cannot be wrapped up yet; round 1; commit bbbbbbbbbbbb. In the way: 1 high (F-1); 1 medium (F-2). Not in the way: 1 low (F-3). Fix what is in the way and push, then run /pr-review --since in this conversation. '
      + 'A finding you will not fix can be left out, as long as the comments are not posted: Adjust findings… in the terminal panel, or the comment commands below.');
    const report = reportOf(f, first), opening = report.slice(0, report.indexOf('\n\n**', report.indexOf(title) + title.length));
    assert.ok(report.indexOf(title) > 0 && report.indexOf(title) < 400, report.slice(0, 600));
    assert.match(opening, WORDS);
    // The preview says the same line, and what is posted from it does not.
    let parts = receiptParts(await f.command('pr-comment', R));
    const line = 'cannot be wrapped up yet; round 1; commit bbbbbbbbbbbb. In the way: 1 high (F-1); 1 medium (F-2). Not in the way: 1 low (F-3).';
    assert.equal(parts.note, line);
    const posted = await f.command('pr-comment', `${R} --publish`);
    assert.match(posted, /\] POSTED; /);
    assert.deepEqual([receiptParts(posted).note, receiptParts(posted).round], [line, nextRound('/pr-review --since')]);
    assert.equal(azure.state.threads.length, 3);

    // The second round: F-1 is fixed, and the first pass finds one more on the line that changed and one that was there before.
    push(SINCE_HEAD, '/src/A.java', 5);
    state.first = [at('/src/A.java', 6, 'medium', 'Beside the change'), at('/src/A.java', 20, 'medium', 'There before')]; state.second = [];
    state.checks = { 'F-1': { state: 'fixed', reason: 'The line was corrected.', location: undefined, evidence: ['head:/src/A.java:5'] } };
    const second = await f.command('pr-review', `${url} --since --publish`), N = reviewId(second);
    assert.match(second, COMPLETE);
    const step = await commentStep(f, second);
    assert.match(step.receipt, /\] POSTED; /);
    const later = 'cannot be wrapped up yet; round 2; commit eeeeeeeeeeee. In the way: 2 medium (F-2, F-4). Not in the way: 1 medium on unchanged code (F-5); 1 low (F-3).';
    assert.ok(noticeOf(second).startsWith(`${later} Fix what is in the way and push, then run /pr-review --since --publish in this conversation once the automatic comment step that follows has ended. `), noticeOf(second));
    // The comment about F-1 is still open on the PR: the report links it, the receipt counts it.
    const thread = azure.state.threads.find(item => item.comments[0].content.includes('F-1 loses state')).id;
    assert.ok(noticeOf(second).endsWith(' 1 comment(s) on the PR are still open although every finding they are about was judged fixed: the report links them.'), noticeOf(second));
    const again = reportOf(f, second);
    assert.ok(again.includes(`${{ en: '- F-1: ', 'zh-TW': '- F-1：', 'zh-CN': '- F-1：' }[language]}<https://dev.azure.com/org/proj/_git/repo/pullrequest/123?_a=files&path=/src/A.java&discussionId=${thread}>\n`), again.slice(0, 1800));
    assert.ok(!second.includes('discussionId') && !step.receipt.includes('discussionId'), 'The report holds the link; a receipt whose report was delivered apart does not.');
    assert.equal(receiptParts(step.receipt).note, later);

    // The third: the rest is fixed. What is left is no hindrance.
    push(LATER, '/src/A.java', 6, 30);
    state.first = [];
    state.checks = { 'F-2': { state: 'fixed', reason: 'Corrected.', location: undefined, evidence: ['head:/src/A.java:30'] }, 'F-4': { state: 'fixed', reason: 'Corrected.', location: undefined, evidence: ['head:/src/A.java:6'] } };
    const third = await f.command('pr-review', `${url} --since --preview`);
    assert.ok(noticeOf(third).startsWith('can be wrapped up; round 3; commit ffffffffffff. In the way: nothing. Not in the way: 1 medium on unchanged code (F-5); 1 low (F-3). After another push, run /pr-review --since --preview in this conversation once '), noticeOf(third));
    assert.ok(reportOf(f, third).includes(ready), reportOf(f, third).slice(0, 1200));
    assert.match(receiptParts((await commentStep(f, third)).receipt).note, /^can be wrapped up; round 3; /);

    // Nothing of it was written to the PR, is in what would be written, or was sent to a model.
    assert.equal(written().length, 6, 'Two comments and a summary in each of the first two rounds.');
    for (const body of written()) assert.doesNotMatch(body, WORDS);
    for (const id of [R, N, reviewId(third)]) {
      const { plan } = await savedReview(f, id);
      for (const content of [plan.summary.content, ...plan.comments.map(comment => comment.content)]) assert.doesNotMatch(content, WORDS);
    }
    for (const call of f.prompts()) for (const word of ['listWhole', 'openComments', 'unchangedCode', '"round', 'wrap', '結案', '结案', 'discussionId']) assert.ok(!call.text.includes(word), `${call.role} is not sent ${word}`);
  }
});

test('the report links a comment whose file the PR no longer changes on the overview, by the second it was posted in where no other comment has it', async t => {
  for (const [second, sign] of [['58', '#1798258798'], ['59', '']]) {
    const { f, state, azure, url } = await rounds(t);
    state.first = [at('/src/A.java', 5, 'high'), at('/src/B.java', 9, 'high')];
    assert.match((await commentStep(f, await f.command('pr-review', `${url} --publish`))).receipt, /\] POSTED; /);
    // Azure DevOps dates each comment, which this stand-in does not: the two on lines, then the summary.
    const [onA, onB, summary] = ['/src/A.java', '/src/B.java', undefined].map(path => azure.state.threads.find(thread => thread.threadContext?.filePath === path));
    [[onA, '57'], [onB, '58'], [summary, second === '58' ? '59' : '58']].forEach(([thread, at]) => { thread.comments[0].publishedDate = `2026-12-26T04:19:${at}.447Z`; });
    // The push corrects A.java and takes the whole change of B.java back.
    const corrected = (path, line) => azure.state.sources[path].replace(`line ${line} of`, `line ${line}, corrected, of`);
    azure.push({ head: SINCE_HEAD, files: ['/src/A.java'], sources: { '/src/A.java': corrected('/src/A.java', 5), '/src/B.java': corrected('/src/B.java', 9) } });
    state.first = [];
    state.checks = { 'F-1': { state: 'fixed', reason: 'Corrected.', location: undefined, evidence: ['head:/src/A.java:5'] }, 'F-2': { state: 'fixed', reason: 'The change is gone.', location: undefined, evidence: ['head:/src/B.java:9'] } };
    const receipt = await f.command('pr-review', `${url} --since --no-comment`), report = reportOf(f, receipt), page = 'https://dev.azure.com/org/proj/_git/repo/pullrequest/123';
    assert.match(receipt, COMPLETE);
    assert.ok(report.includes(`\n\n- F-2: <${page}?discussionId=${onB.id}${sign}>\n- F-1: <${page}?_a=files&path=/src/A.java&discussionId=${onA.id}>\n\n`), report.slice(0, 2200));
  }
});

test('a person\'s adjustments change what is in the way: the preview says so with each of them, the report stays what it was', async t => {
  const { f, state, azure, push, url } = await rounds(t);
  state.first = [at('/src/A.java', 5, 'high')];
  await f.command('pr-review', url);
  push(SINCE_HEAD, '/src/B.java', 10);
  state.first = []; state.second = [at('/src/B.java', 10, 'medium', 'On the change'), at('/src/B.java', 30, 'medium', 'There before')];
  const receipt = await f.command('pr-review', `${url} --since`), N = reviewId(receipt), report = reportOf(f, receipt);
  assert.match(noticeOf(receipt), /^cannot be wrapped up yet; round 2; commit eeeeeeeeeeee\. In the way: 1 high \(F-1\); 1 medium \(F-2\)\. Not in the way: 1 medium on unchanged code \(F-3\)\. /);
  // Each command replaces what it names and keeps the rest; its receipt encloses the new preview.
  const note = async options => receiptParts(await f.command('pr-comment', `${options}`.trim() || N)).note;
  for (const [options, said] of [
    ['', 'cannot be wrapped up yet; round 2; commit eeeeeeeeeeee. In the way: 1 high (F-1); 1 medium (F-2). Not in the way: 1 medium on unchanged code (F-3).'],
    ['--exclude F-1', 'cannot be wrapped up yet; round 2; commit eeeeeeeeeeee. In the way: 1 medium (F-2). Not in the way: 1 medium on unchanged code (F-3); 1 left out by a person (F-1).'],
    ['--severity F-2=low', 'can be wrapped up; round 2; commit eeeeeeeeeeee. In the way: nothing. Not in the way: 1 medium on unchanged code (F-3); 1 low (F-2); 1 left out by a person (F-1).'],
    // The mark goes with the finding: on unchanged code only a high one is in the way, and a person makes it one.
    ['--severity F-2=low,F-3=high', 'cannot be wrapped up yet; round 2; commit eeeeeeeeeeee. In the way: 1 high (F-3). Not in the way: 1 low (F-2); 1 left out by a person (F-1).'],
    ['--exclude F-1,F-3', 'can be wrapped up; round 2; commit eeeeeeeeeeee. In the way: nothing. Not in the way: 1 low (F-2); 2 left out by a person (F-1, F-3).'],
    ['--reset', 'cannot be wrapped up yet; round 2; commit eeeeeeeeeeee. In the way: 1 high (F-1); 1 medium (F-2). Not in the way: 1 medium on unchanged code (F-3).']]) {
    assert.equal(await note(options), said, options);
    // The saved preview shown again says it as the review is now.
    assert.equal(/\nWrap-up note: ([^\n]+)\n/.exec(await f.command('pr-comment', '--show'))[1], said, options);
    assert.equal(wrapUpLine(wrapUp(deserializeReview(await savedReview(f, N)))), said, 'It is counted from the record alone.');
  }
  assert.equal(reportOf(f, receipt), report);
  assert.equal(azure.callsTo('createThread').length, 0);
  // Adjusted by a person, and the next round takes the adjustments over: they count there at once.
  await f.command('pr-comment', '--exclude F-1 --severity F-2=low');
  push(LATER, '/src/A.java', 25);
  state.second = [];
  const next = await f.command('pr-review', `${url} --since`);
  assert.match(noticeOf(next), /^can be wrapped up; round 3; commit ffffffffffff\. In the way: nothing\. Not in the way: 1 medium on unchanged code \(F-3\); 1 low \(F-2\); 1 left out by a person \(F-1\)\. /);
  // Where a level is not the review's own, the opening says so: the finding's own section below has the review's.
  assert.ok(reportOf(f, next).includes('- Still there (3): F-1 (high, left out), F-2 (low, set by a person), F-3 (medium)\n'), reportOf(f, next).slice(0, 900));
  assert.match(reportOf(f, next), /\n- \*\*F-2\*\* \(medium, `/);
});

test('what nobody reviewed, a PR that moved and one that could not be looked at again are in the way, each with what to do about it', async t => {
  // A pass that did not finish what it was given leaves its gap; the PR moved while the review ran.
  const { f, state, azure, push, url } = await rounds(t);
  state.gaps = ['The callers were not read.'];
  state.meanwhile = () => push(SINCE_HEAD, '/src/A.java', 3);
  const moved = await f.command('pr-review', url);
  assert.match(noticeOf(moved), /^cannot be wrapped up yet; round 1; commit bbbbbbbbbbbb\. In the way: newer commits that this review did not see \(the PR was at eeeeeeeeeeee when it ended\)\. Not in the way: checks that a reviewer named as not finished\. Run \/pr-review --since in this conversation; nothing has to be pushed first\.$/);
  assert.equal(moved.includes('It says so when there is nothing newer.'), false);
  assert.match(reportOf(f, moved), /^# AZPR [a-f0-9]{8} — COMPLETE\n\n\*\*The PR source moved [^\n]+\n(?:[^]*?)\n\*\*Round 1\*\* · reviewed up to `bbbbbbbbbbbb`\n\n\*\*Cannot be wrapped up yet\*\*: newer commits /);
  // That round reviews it, and the last look at the PR fails: whether there is a newer commit is not known.
  state.gaps = undefined;
  state.meanwhile = () => { azure.state.fail.pr = () => azureError(403, 'AccessDenied', 'No access to the PR.'); };
  const unknown = await f.command('pr-review', `${url} --since`);
  delete azure.state.fail.pr;
  assert.match(unknown, /\] COMPLETE; coverage incomplete/);
  assert.match(noticeOf(unknown), /^cannot be wrapped up yet; round 2; commit eeeeeeeeeeee\. In the way: whether there are newer commits is not known: the last look at the PR failed\. Not in the way: [^;]+\. Run \/pr-review --since in this conversation; nothing has to be pushed first\. It says so when there is nothing newer\.$/);
  // A file that neither pass reviewed.
  const other = await rounds(t);
  other.state.unread = '/src/B.java';
  const unread = await other.f.command('pr-review', other.url);
  assert.match(unread, /\] COMPLETE; coverage incomplete/);
  assert.equal(noticeOf(unread), 'cannot be wrapped up yet; round 1; commit bbbbbbbbbbbb. In the way: 1 changed file(s) that no pass reviewed. Not in the way: nothing. Run /pr-review --since in this conversation; nothing has to be pushed first.');
});

test('the next round is named as a person types it and offered as a whole command: with the flag that was typed for the review, else with the one its setting stands for', async t => {
  const SETTINGS = { none: '--no-comment', preview: '--preview', publish: '--publish' };
  await Promise.all(['review', 'deep', 'quick'].flatMap(mode => [['none', ''], ['preview', ''], ['publish', ''], ['publish', '--preview'], ['preview', '--no-comment'], ['none', '--publish']].map(async ([setting, flag]) => {
    const name = `/pr-${mode} ${flag} (${setting})`;
    const { f, state, url } = await rounds(t, { settings: s => { s.models.quick.reviewers = ['fixture/quick']; s.afterReview[mode] = setting; } });
    state.first = [at('/src/A.java', 5, 'high')];
    const receipt = await f.command(`pr-${mode}`, `${url} ${flag}`.trim());
    const typed = `/pr-${mode} --since${flag ? ` ${flag}` : ''}`, sent = roundSent(flag || SETTINGS[setting], { command: `/pr-${mode}` });
    const follows = !sent.endsWith('--no-comment');
    assert.ok(noticeOf(receipt).includes(` push, then run ${typed} in this conversation${follows ? ' once the automatic comment step that follows has ended' : ''}. A finding `), `${name}: ${noticeOf(receipt)}`);
    assert.ok(reportOf(f, receipt).includes(`push, then run \`${typed}\`. A finding you will not fix `), name);
    // Where a comment step follows, the round is offered by that step's receipt, and by the review's own otherwise.
    const last = follows ? (await commentStep(f, receipt)).receipt : receipt;
    if (follows) {
      assert.ok(offersNothing(f, receipt), name);
      const { round, tail } = receiptParts(last);
      if (sent.endsWith('--publish')) assert.equal(round, nextRound(typed), name);
      else assert.match(tail, new RegExp(`\n  ${typed} +after a push, in the conversation: check which findings are fixed and review what changed\n`), name);
    }
    assert.equal(nextIn(f, last).again, sent, name);
    assert.deepEqual(panelAt(f).next.again, { name: `pr-${mode}`, text: sent.slice(`/pr-${mode} `.length), pr: '123', comments: sent.split(' ').at(-1) }, name);
  })));
});

test('the panel\'s step runs that round: the command it sends reviews what was pushed, with the comment option it named, whatever is reviewed or asked meanwhile', async t => {
  for (const [flag, created] of [['--preview', 0], ['--no-comment', 0], ['--publish', 2]]) {
    const { f, state, azure, push, url } = await rounds(t);
    state.first = [at('/src/A.java', 5, 'high')];
    const first = await f.command('pr-review', `${url} ${flag}`), R = reviewId(first);
    if (flag !== '--no-comment') await commentStep(f, first);
    push(SINCE_HEAD, '/src/A.java', 5);
    state.first = []; state.checks = { 'F-1': { state: 'fixed', reason: 'Corrected.', location: undefined, evidence: ['head:/src/A.java:5'] } };
    // As the terminal part sends it: what the panel shows, the question answered with yes, and the command's receipt.
    let receipt;
    const asked = [], posts = azure.callsTo('createThread').length;
    const actions = createActions({ toast: said => assert.fail(said.message), dialog: { select: async options => { const [, yes] = options.options; asked.push(options.title, `${yes.title} ${yes.description}`); return yes.value; } },
      send: async (sessionID, { name, text }) => { receipt = await f.command(name, text, sessionID); } });
    await actions.run('again', panelAt(f).next, 'ordinary');
    assert.deepEqual(asked, ['Review what was pushed to PR #123?', { '--preview': 'Yes, review it Comments are previewed, not posted', '--no-comment': 'Yes, review it No comments are prepared or posted', '--publish': 'Yes, review it and POST its comments without asking' }[flag]]);
    const saved = await savedReview(f, reviewId(receipt));
    assert.deepEqual([saved.method.since.review, saved.method.since.round, saved.snapshot.head, saved.request], [R, 2, SINCE_HEAD, `${url} --since ${flag}`]);
    assert.match(noticeOf(receipt), /^can be wrapped up; round 2; commit eeeeeeeeeeee\. In the way: nothing\. /);
    // What becomes of the comments is what was said: none are planned, they are previewed, or they are posted.
    if (flag === '--no-comment') assert.equal(nextIn(f, receipt).again, roundSent(flag));
    else {
      const step = await commentStep(f, receipt);
      assert.ok(step.skipped?.startsWith(`[AZPR ${reviewId(receipt)}] Automatic ${flag === '--preview' ? 'preview' : 'publication'} skipped: the review has no findings to comment on`), JSON.stringify(step));
    }
    assert.equal(posts, created, 'The first round posted its comment and its summary, or nothing.');
    assert.equal(azure.callsTo('createThread').length, posts);

    // The same command with nothing pushed says so, asks no model, and leaves the panel with nothing to offer; from
    // another conversation it takes the PR's latest review all the same.
    const prompts = f.prompts().length;
    const nothing = await f.command('pr-review', roundSent(flag).slice('/pr-review '.length), 'forked');
    assert.ok(nothing.includes(`\nReason (review): --since reviewed nothing: nothing changed since review ${reviewId(receipt)} (the PR is still at eeeeeeeeeeee), and that review reviewed every file in every pass. `), nothing.slice(0, 500));
    assert.deepEqual([f.prompts().length, offersNothing(f, nothing)], [prompts, true]);
  }
});

test('AZPR does not look for new commits by itself: after a review, and after a restart, only a command asks Azure DevOps', async t => {
  // The clock is the test's from before the review starts, so that a timer set at any moment of it is seen. What was
  // under way (the delivery of the receipt, which has a time limit) ends before the clock moves, and what a timer
  // starts gets its turns after each ten minutes.
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const turns = async () => { for (let turn = 0; turn < 10; turn++) await new Promise(resolve => setImmediate(resolve)); };
  const day = async () => {
    await turns();
    for (let step = 0; step < 6 * 24; step++) { t.mock.timers.tick(10 * 60 * 1000); await turns(); }
  };
  const { f, state, azure, push, url } = await rounds(t);
  state.first = [at('/src/A.java', 5, 'high')];
  const receipt = await f.command('pr-review', url);
  assert.match(receipt, COMPLETE);
  const requests = azure.state.calls.length, notices = f.notices.length, prompts = f.prompts().length;
  push(SINCE_HEAD, '/src/A.java', 5);
  await day();
  // The conversation goes on without a command of AZPR's.
  await f.emit('session', 'prompt', { sessionID: 'ordinary', prompt: { text: 'I pushed the correction.' } });
  await day();
  assert.deepEqual(azure.state.calls.slice(requests).map(call => call.route), [], 'No request goes to Azure DevOps after the review ended, whatever was pushed since.');
  assert.deepEqual([f.notices.slice(notices).map(notice => notice.text), f.prompts().length], [[], prompts], 'Nothing is said and no model is asked.');

  // A process that finds the review saved, with a newer commit on the PR, does not look for it either.
  const later = await rounds(t, { directory: f.directory, target: { head: SINCE_HEAD } });
  await day();
  assert.deepEqual([later.azure.state.calls.map(call => call.route), later.f.notices.map(notice => notice.text)], [[], []], 'Nothing is asked or said after a restart.');

  // There was something to find: the command finds it.
  assert.match(await f.command('pr-review', `${url} --since`), COMPLETE);
  assert.ok(azure.state.calls.length > requests, 'The command asks Azure DevOps.');
});

test('where --since cannot build on a review no text names it and nothing offers it: the review of the whole PR is what goes on', async t => {
  // Azure DevOps gives no merge base for the PR.
  const { f, state, azure, url } = await rounds(t);
  azure.state.fail.iterations = () => NO_MERGE_BASE;
  state.first = [at('/src/A.java', 5, 'high')];
  const receipt = await f.command('pr-review', url), why = 'Azure DevOps reported no merge base for it, so it compared the PR with the tip of the target branch';
  assert.ok(noticeOf(receipt).includes(` Fix what is in the way and push, then run the same command again, for the whole PR: --since cannot build on this review (${why}). A finding `), noticeOf(receipt));
  assert.ok(!receipt.includes('/pr-review --since') && !reportOf(f, receipt).includes('/pr-review --since'));
  assert.equal(Object.hasOwn(nextIn(f, receipt), 'again'), false);
  const preview = await f.command('pr-comment', '');
  assert.deepEqual([preview.includes('--since'), Object.hasOwn(nextIn(f, preview), 'again'), panelOf(f)[2]], [false, false, ['Post 2 comments…', 'Adjust findings…']]);
  const posted = await f.command('pr-comment', '--publish');
  assert.deepEqual([receiptParts(posted).round, offersNothing(f, posted), panelOf(f)[2]], ['', true, []]);
});

test('where the list of the changed files is not shown to be whole, every text names the review of the whole PR and nothing offers the next round', async t => {
  // The list's page names a further one and not where it begins: the review has every entry it was given, and nothing shows that these are all.
  const { f, state, azure, url } = await rounds(t);
  azure.state.fail.changes = () => ({ status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...AZURE_HEADERS }, body: JSON.stringify({ changeEntries: FILES.map((path, index) => ({ changeTrackingId: index + 1, item: { path }, changeType: 'edit' })), nextTop: 0 }) });
  state.first = [at('/src/A.java', 5, 'high')];
  const receipt = await f.command('pr-review', url), report = reportOf(f, receipt);
  assert.match(receipt, /\] COMPLETE; coverage complete, 2\/2 file\(s\) in every pass/);
  assert.match(noticeOf(receipt), / In the way: 1 high \(F-1\); Azure DevOps' list of the changed files is not shown to be complete\. .* then run the same command again, for the whole PR\. A finding /);
  assert.ok(report.includes('\n\nFix what is in the way, push, then run the same command again for the whole PR. A finding '), report.slice(0, 900));
  // Further down the report does not say the opposite.
  assert.ok(report.includes('\n- changed files (not shown to be the whole list): '), /\n- changed files[^\n]*/.exec(report)?.[0]);
  for (const answer of [receipt, await f.command('pr-comment', ''), await f.command('pr-comment', '--show'), await f.command('pr-comment', '--publish')]) {
    assert.deepEqual([/--since/.test(answer), nextIn(f, answer)?.again], [false, undefined], answer.slice(0, 200));
  }
  assert.deepEqual(panelOf(f)[2], []);
  assert.doesNotMatch(report, /--since/);
  // A file that a pass left out changes nothing of it: what the receipt says of such files names the same command.
  state.omitted = '/src/B.java';
  const less = await f.command('pr-review', url);
  assert.match(less, /\] COMPLETE; coverage complete, 1\/2 file\(s\) in every pass; /);
  assert.match(less, /\nCoverage notice: [^\n]* To have those files reviewed, run the same command again, for the whole PR\.\n/);
  assert.doesNotMatch(less, /--since/);
});

test('the next round is offered where its command would go on, by the review that --since builds on and the organization of the settings; what is under way is not asked', async t => {
  let hold, entered;
  const { f, state, azure, url } = await rounds(t, { settings: s => { s.models.quick.reviewers = ['fixture/quick']; }, async during({ role }) { if (role === 'azpr-quick-reviewer' && hold) { entered(); await hold; } } });
  state.first = [at('/src/A.java', 5, 'high')];
  const R = reviewId(await f.command('pr-review', url)), offered = roundSent('--no-comment');
  await f.command('pr-comment', '');
  const shown = async (other = f, id = R) => { const answer = await other.command('pr-comment', `${id} --show`); assert.ok(answer.startsWith('[AZPR] Saved preview of review '), answer.slice(0, 200)); return [answer.includes('\nThe next round, while review '), nextIn(other, answer)?.again]; };
  assert.deepEqual(await shown(), [true, offered]);

  // Another conversation reviewed the PR later, when Azure DevOps gave no merge base for it: `--since` takes that review, and cannot build on it.
  azure.state.fail.iterations = () => NO_MERGE_BASE;
  const barred = reviewId(await f.command('pr-review', url, 'elsewhere'));
  delete azure.state.fail.iterations;
  assert.deepEqual(await shown(), [false, undefined]);
  assert.match(await f.command('pr-review', offered.slice('/pr-review '.length)), new RegExp(`\\] INCOMPLETE[^]*--since[^\\n]*${barred}`));
  // One more there, and the command goes on from that one.
  const last = reviewId(await f.command('pr-review', url, 'elsewhere'));
  assert.deepEqual(await shown(), [true, offered]);

  // While a run is under way here it is offered like the preview's own steps, and the command is refused and says so.
  let release;
  hold = new Promise(resolve => { release = resolve; });
  const under = new Promise(resolve => { entered = resolve; }), quick = f.command('pr-quick', url);
  await under;
  assert.deepEqual(await shown(), [true, offered]);
  await assert.rejects(f.command('pr-review', offered.slice('/pr-review '.length)), /A review\/comment command is already running for this conversation/);
  release();
  await quick;
  hold = undefined;
  assert.deepEqual(await shown(), [true, offered]);
  const next = await f.command('pr-review', offered.slice('/pr-review '.length));
  assert.ok(next.includes(`nothing changed since review ${last} `), next.slice(0, 600));

  // With the settings for another organization, a command about this PR is refused.
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure, settings: s => { s.models.quick.reviewers = ['fixture/quick']; s.azure.organization = 'another'; } });
  assert.deepEqual(await shown(g), [false, undefined]);
  await assert.rejects(g.command('pr-review', offered.slice('/pr-review '.length)), /The PR belongs to /);
});

test('a review whose mode is off, or was set to other models since, is shown without a next round; a record of 0.8.0 or earlier has one and no word on wrapping up', async t => {
  const { f, state, azure, url } = await rounds(t, { settings: s => { s.models.quick.reviewers = ['fixture/quick']; } });
  state.first = [at('/src/A.java', 5, 'high')];
  const R = reviewId(await f.command('pr-quick', url));
  await f.command('pr-comment', R);
  const shown = async (settings, id = R) => {
    const other = await fixture(t, { directory: f.directory, azure, settings });
    const answer = await other.command('pr-comment', `${id} --show`);
    return [/\nThe next round, while review [a-f0-9]{8} is this conversation's current one: ([^\n]+)\n?/.exec(answer)?.[1] ?? '', nextIn(other, answer)?.again, /\nWrap-up note: ([^\n]+)\n/.exec(answer)?.[1]?.split(';')[0]];
  };
  await f.cleanup();
  const quick = models => s => { s.models.quick.reviewers = models; };
  assert.deepEqual(await shown(quick(['fixture/quick'])), [nextRound('/pr-quick --since'), roundSent('--no-comment', { command: '/pr-quick' }), 'cannot be wrapped up yet']);
  for (const models of [[], ['fixture/another'], ['fixture/quick', 'fixture/quick']]) assert.deepEqual(await shown(quick(models)), ['', undefined, 'cannot be wrapped up yet'], models.join());
  // Another output language than the review's: `--since` would not build on it.
  assert.deepEqual(await shown(s => { quick(['fixture/quick'])(s); s.outputLanguage = 'zh-TW'; }), ['', undefined, 'cannot be wrapped up yet']);
  // A mode that this version does not have, in a review that another one saved.
  const another = await leave(t, () => []), foreign = { ...await savedReview(f, R), id: 'abcd0001', profile: 'audit' };
  await another.store.save(deserializeReview(foreign));
  const h = await fixture(t, { directory: another.first.directory }), kept = await h.command('pr-comment', 'abcd0001 --show');
  assert.deepEqual([kept.includes('The next round'), nextIn(h, kept)?.again, kept.includes('Wrap-up')], [false, undefined, false], kept);

  // Two reviews as 0.8.0 saved them, which said neither whether the list of the changed files was whole nor which round
  // it was: a preview of either has the next round and nothing on wrapping up.
  const { first, store } = await leave(t, () => [], { files: FILES });
  const own = await rounds(t, { directory: first.directory });
  own.state.first = [at('/src/A.java', 5, 'high')];
  const ids = [reviewId(await own.f.command('pr-review', own.url))];
  own.push(SINCE_HEAD, '/src/B.java', 5);
  ids.push(reviewId(await own.f.command('pr-review', `${own.url} --since`)));
  await own.f.cleanup();
  for (const id of ids) {
    const record = await savedReview(own.f, id);
    delete record.final.listWhole;
    delete record.method.since?.round;
    await store.save(deserializeReview(record));
  }
  const g = await rounds(t, { directory: first.directory, target: { head: SINCE_HEAD } });
  for (const id of ids) {
    const preview = await g.f.command('pr-comment', id), answer = await g.f.command('pr-comment', `${id} --show`);
    assert.match(preview, /\] PREVIEW; /);
    assert.deepEqual([preview.includes('Wrap-up'), answer.includes('Wrap-up'), nextIn(g.f, preview).again, nextIn(g.f, answer).again], [false, false, roundSent('--no-comment'), roundSent('--no-comment')]);
  }
});

test('the next round is offered also where the findings are too many to list in the panel, and by the PR\'s own page however its address was typed', async t => {
  const { f, state, url } = await rounds(t);
  state.first = Array.from({ length: 201 }, (_, index) => at('/src/A.java', index % 40 + 1, 'low', `Defect number ${index}`));
  const receipt = await f.command('pr-review', url);
  assert.equal(offersRound(f, receipt), roundSent('--no-comment'));
  assert.deepEqual(panelOf(f), [reviewId(receipt), 'COMPLETE', ['Review new commits…']]);
  assert.match(noticeOf(receipt), /^can be wrapped up; round 1; .* Not in the way: 201 low \(F-1, F-2, /);

  // The names of the PR's address, whatever they hold and in whichever form of address they were typed.
  const target = { org: 'org', project: "Project (1) *", repo: "Repo's %20 #1" };
  const page = 'https://dev.azure.com/org/Project%20%281%29%20%2A/_git/Repo%27s%20%2520%20%231/pullrequest/123';
  for (const typed of [page, `${page}?_a=files&path=/a`, `https://org.visualstudio.com/DefaultCollection/Project%20(1)%20*/_git/Repo's%20%2520%20%231/pullrequest/123#1`]) {
    const { f: g, state: own, push } = await rounds(t, { target });
    own.first = [at('/src/A.java', 5, 'high')];
    const first = await g.command('pr-review', typed);
    assert.equal(nextIn(g, first).again, `/pr-review ${page} --since --no-comment`, typed);
    const { name, text } = panelAt(g).next.again;
    push(SINCE_HEAD, '/src/A.java', 5);
    const next = await g.command(name, text);
    assert.deepEqual([(await savedReview(g, reviewId(next))).method.since.review, nextIn(g, next).again], [reviewId(first), `/pr-review ${page} --since --no-comment`]);
  }
});

test('whether a PR can be wrapped up is the same answer for the same record, however long ago the review was', async t => {
  const { f, state, url } = await rounds(t);
  const records = [];
  for (const [first, ready] of [[[at('/src/A.java', 5, 'low')], true], [[at('/src/A.java', 5, 'high')], false]]) {
    state.first = first;
    const record = await savedReview(f, reviewId(await f.command('pr-review', url)));
    records.push([record, wrapUp(deserializeReview(record))]);
    assert.equal(records.at(-1)[1].ready, ready);
  }
  await f.cleanup();
  const now = Date.now(), day = 24 * 60 * 60 * 1000;
  t.mock.timers.enable({ apis: ['Date'], now });
  for (const days of [2, 365, 3650]) {
    t.mock.timers.setTime(now + days * day);
    for (const [record, answer] of records) assert.deepEqual(wrapUp(deserializeReview(record)), answer, `${days} days later`);
  }
  t.mock.timers.reset();
});

test('a review that --since cannot build on is shown without a next round, also when a later review of the PR can be built on', async t => {
  const { f, state, azure, url } = await rounds(t);
  state.first = [at('/src/A.java', 5, 'high')];
  azure.state.fail.iterations = () => NO_MERGE_BASE;
  const barred = reviewId(await f.command('pr-review', url));
  delete azure.state.fail.iterations;
  const later = reviewId(await f.command('pr-review', url, 'elsewhere'));
  const offers = answer => [answer.includes('--since'), nextIn(f, answer)?.again];
  // The later one is what the command would go on from, and it offers the round itself.
  assert.deepEqual(offers(await f.command('pr-comment', later, 'elsewhere')), [true, roundSent('--no-comment')]);
  for (const options of ['', ' --show', ' --publish']) {
    const answer = await f.command('pr-comment', `${barred}${options}`);
    assert.match(answer, options === ' --show' ? /^\[AZPR\] Saved preview of review / : options ? /\] POSTED; / : /\] PREVIEW; /);
    assert.deepEqual(offers(answer), [false, undefined], `/pr-comment${options}`);
  }
});

test('a review whose mode has another rating model now, or whose rating was switched on or off since, is shown without a next round', async t => {
  const RATERS = ['', false, 'fixture/rater'];
  await Promise.all(RATERS.map(async rater => {
    const rated = value => s => { s.models.quick.reviewers = ['fixture/quick']; s.models.quick.rater = value; };
    const { f, state, azure, url } = await rounds(t, { settings: rated(rater) });
    state.first = [at('/src/A.java', 5, 'high')];
    const R = reviewId(await f.command('pr-quick', url));
    await f.command('pr-comment', R);
    await f.cleanup();
    for (const now of [...RATERS, 'fixture/another-rater']) {
      const g = await fixture(t, { directory: f.directory, azure, settings: rated(now) }), answer = await g.command('pr-comment', `${R} --show`);
      assert.ok(answer.startsWith('[AZPR] Saved preview of review '), answer.slice(0, 200));
      assert.deepEqual([answer.includes('\nThe next round, while review '), nextIn(g, answer)?.again], now === rater ? [true, roundSent('--no-comment', { command: '/pr-quick' })] : [false, undefined], `rated by ${JSON.stringify(rater)}, now ${JSON.stringify(now)}`);
      await g.cleanup();
    }
  }));
});

test('the next round is offered while another conversation reviews the same PR', async t => {
  let hold, entered;
  const { f, state, url } = await rounds(t, { async during({ role }) { if (role === 'azpr-review-reviewer' && hold) { entered(); await hold; } } });
  state.first = [at('/src/A.java', 5, 'high')];
  const R = reviewId(await f.command('pr-review', url));
  await f.command('pr-comment', '');
  let release;
  hold = new Promise(resolve => { release = resolve; });
  const under = new Promise(resolve => { entered = resolve; }), other = f.command('pr-review', url, 'elsewhere');
  try {
    await under;
    const answer = await f.command('pr-comment', `${R} --show`);
    assert.deepEqual([answer.includes('\nThe next round, while review '), nextIn(f, answer)?.again], [true, roundSent('--no-comment')]);
  } finally { release(); }
  assert.match(await other, COMPLETE);
});
