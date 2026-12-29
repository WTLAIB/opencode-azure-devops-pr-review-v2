// The runtime's tests, in parts (tests/runtime-*.test.mjs). This part: reviews made with --since.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmod, readFile, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROLES } from '../src/config.mjs';
import { excludedReferences, retiredReferences, reviewMethod } from '../src/comments.mjs';
import { deserializeReview } from '../src/store.mjs';
import { planCommand, publishCommand } from '../src/tui-actions.mjs';
import { azureError } from './fake-azure.mjs';
import {
  AUTOMATIC_PUBLICATION, commandList, COMPLETE, CORRECTED, FIRST_LINE, GRANTS_REVOKED, NEXT_ROUND, RECEIPT, SECOND_LINE, SINCE_DISCLOSURE,
  SINCE_HEAD, byMarker, carriesAdjustments, checkedFindings, commentCommands, commentStep, defaultAnswer, defect, describedAs,
  finding, fixture, holding, holdOnce, laterReviewers, leave, lineOne, methodBefore060, methodBefore080, namingReviewers, nextIn, nextRound, nextSteps,
  notAttempted, offer, offersNothing, offersRound, panelAt, panelOf, plannedSince, receiptParts, reportSession,
  reviewFile, reviewId, roundSent, savedReview, shownPreview, sinceFixture, skippedOnPr, sleep, stageRecords, stepHead,
  stepStarted, stepsOf, threadText, twoPullRequests, within, quickSettings
} from './runtime-fixture.mjs';

// The review R and its comments, posted by a person: the markers of the two on the first line of A.java, and their threads.
const postedReview = async f => {
  const R = reviewId(await f.command());
  assert.match(await f.command('pr-comment', '--publish'), new RegExp(`\\] POSTED; source review=${R}\\n`));
  const earlier = await savedReview(f, R), [m0, m1] = [lineOne(earlier, 0), lineOne(earlier, 1)];
  return { R, earlier, m0, m1, t0: holding(f, m0)[0], t1: holding(f, m1)[0] };
};
// Reviewers whose rating gives each finding the level that `level` says for its ID.
const ratedAs = level => state => input => (ROLES[input.role].format !== 'rating' ? laterReviewers(state)(input)
  : { status: 'COMPLETE', ratings: input.packet.assignment.findingIds.map(id => ({ id, severity: level(id), reason: 'Fixture rating.' })), report: '' });

test('/pr-review <URL> --since says what it builds on when it starts, as it goes and in its receipt, and saves a review that says so of itself', async t => {
  const files = ['/src/A.java', '/src/B.java'];
  const f = await fixture(t, { files }), url = f.azure.prUrl();
  const first = await f.command();
  assert.match(first, COMPLETE);
  assert.doesNotMatch(first, /Since notice|made with --since/);
  const R = reviewId(first), X = f.azure.state.head, earlier = await reviewFile(f, R);
  // A push changes one of the two files.
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  const from = f.notices.length, prompts = f.prompts().length, creates = f.calls.filter(call => call.kind === 'create').length;
  const receipt = await f.command('pr-review', `${url} --since`);
  const N = reviewId(receipt), told = f.notices.slice(from).filter(n => n.sessionID === 'ordinary').map(n => n.text);

  // The start says what the run builds on and names the PR it took; the progress says what is reviewed and what is carried.
  assert.equal(told[0], `[AZPR ${N}] STARTED /pr-review (2 passes: fixture/review-a, fixture/review-b). Work continues in this OpenCode process; the result will return to this conversation. It reviews what changed since the latest saved review of PR #123 (repo) and checks which of that review's findings are fixed; where it cannot build on that review it reviews nothing and names the command that reviews the whole PR. Stop with /pr-stop ${N}.`);
  const word = `Since review ${R} of ${X.slice(0, 10)}: 1 file(s) are reviewed now and 1 are carried. 2 earlier finding(s) are checked in 1 session(s), to say which are fixed.`;
  assert.ok(told.includes(`[AZPR ${N}] PROGRESS — ${word}`), told.join('\n'));
  assert.ok(told.includes(`[AZPR ${N}] PROGRESS — Review: 2 session(s), 2 independent reviewers for the files reviewed now; no separate verification follows.`), told.join('\n'));
  assert.ok(told.includes(`[AZPR ${N}] PROGRESS — Earlier findings: 2 still there, 0 partly fixed, 0 cannot tell, 0 fixed.`), told.join('\n'));
  assert.ok(told.includes(`[AZPR ${N}] PROGRESS — Review finished: 4 reported finding(s), 2 of them from the earlier review, 0 need more information; 2/2 file(s) reviewed, 2/2 by every reviewer.`), told.join('\n'));
  // The sessions of the run: the check of the two earlier findings and, beside it, two reviewers for the changed file;
  // then one duplicate check of that file and one rating of the two new findings.
  const created = f.calls.filter(call => call.kind === 'create').slice(creates).map(call => ROLES[call.agent].format);
  assert.deepEqual([created.slice(0, 3).sort(), created.slice(3)], [['fix-check', 'initial', 'initial'], ['dedupe', 'rating']]);
  const sent = f.prompts().slice(prompts).map(call => ({ format: ROLES[call.role].format, packet: JSON.parse(call.text), text: call.text }));
  assert.deepEqual(sent.filter(call => call.format === 'initial').map(call => call.packet.assignment.files), [['/src/B.java'], ['/src/B.java']]);
  assert.deepEqual(sent.filter(call => call.format === 'rating').map(call => call.packet.assignment.findingIds), [['F-3', 'F-4']]);
  // The check alone is told of the earlier findings: their texts, the commit they were reported at and this one, and
  // what changed between the two. Nothing of the PR's texts or of the review they are from.
  const checked = sent.find(call => call.format === 'fix-check'), others = sent.filter(call => call !== checked);
  assert.deepEqual([checked.packet.snapshot, checked.packet.assignment.changedFiles, checked.packet.assignment.changedFilesComplete], [{ head: SINCE_HEAD, base: X }, [{ path: '/src/B.java', changeType: ['edit'] }], true]);
  assert.deepEqual(checked.packet.assignment.findings.map(item => [item.id, item.location, item.summary]), [['F-1', 'base:/src/A.java:1', defect()], ['F-2', 'base:/src/A.java:1', defect(2)]]);
  for (const word of [R, url, 'Fixture change', 'severity', 'carried', 'userContext', 'commits']) assert.ok(!checked.text.includes(word), `The check is not sent ${word}`);
  // No other model is told what the run builds on: no prompt holds the earlier review's ID, a carried mark, a word of
  // the check or the record of what the review builds on. The earlier commit is in a prompt only as one of the PR's
  // commits, which every review of this PR is given.
  for (const call of others) for (const word of [R, '"since"', '"carried"', 'lastId', 'retired', 'still stands', '"origin"']) assert.ok(!call.text.includes(word), `${call.format} is not sent ${word}`);
  for (const call of others.filter(item => item.format !== 'rating')) assert.deepEqual(call.packet.snapshot.commits, [{ id: X.slice(0, 12), message: 'Fixture change' }]);
  assert.ok(others.every(call => !call.text.replaceAll(JSON.stringify(X.slice(0, 12)), '').includes(X.slice(0, 10))));

  // The receipt: the status as for any review, one notice line with the two commits and the counts, and what COMPLETE means for such a review.
  assert.match(receipt, COMPLETE);
  assert.ok(receipt.includes(`\nSince notice: this review builds on review ${R} (${X.slice(0, 12)} → ${SINCE_HEAD.slice(0, 12)}): 1 file(s) reviewed now, 1 carried; earlier findings: 2 still there, 0 partly fixed, 0 cannot tell, 0 fixed; new findings: 2.\n`), receipt);
  assert.ok(receipt.includes(`\nThis review was made with --since: where no file had to be reviewed it is COMPLETE without a reviewer session, and a carried file counts as review ${R} covered it. `), receipt);
  // The next line says whether the PR can be wrapped up: which findings are in the way, and how to go on.
  assert.ok(receipt.includes(`; new findings: 2.\n\nWrap-up notice: cannot be wrapped up yet; round 2; commit ${SINCE_HEAD.slice(0, 12)}. In the way: 4 high (F-1, F-2, F-3, F-4). Not in the way: nothing. Fix what is in the way and push, then run /pr-review --since in this conversation. A finding you will not fix can be left out, as long as the comments are not posted: Adjust findings… in the terminal panel, or the comment commands below.\n`), receipt);
  // The report opens with the round, what it builds on, what became of the earlier findings, where the new ones stand
  // and what is in the way, before anything else.
  const report = f.notices.slice(from).find(n => n.sessionID === reportSession(receipt)).text;
  assert.ok(report.startsWith(`# AZPR ${N} — COMPLETE\n\n**Round 2** · reviewed up to \`${SINCE_HEAD.slice(0, 12)}\` (the round before: \`${X.slice(0, 12)}\`, review ${R}) · 1 file(s) reviewed now, 1 carried\n\n**Earlier findings: 2**\n\n- Still there (2): F-1 (high), F-2 (high)\n\n` +
    '**New findings: 2**\n\n- On code changed in this round, or not shown to be unchanged (2): F-3 (high), F-4 (high)\n\n**Cannot be wrapped up yet**: 4 high (F-1, F-2, F-3, F-4).\n\nFix what is in the way, push, then run `/pr-review --since`. A finding you will not fix can be left out, as long as the comments are not posted: "Adjust findings…" in the terminal panel, or the command under "PR comments" below.\n\n' +
    'Without a PR URL, the command takes the PR of this conversation\'s current review, which `/pr-comment --list` marks. This is counted from the review\'s record; it is no approval.\n\n**Each reported finding was checked against the source only by the reviewer'), report.slice(0, 1200));
  assert.ok(report.includes(`\n### Still there: 2\n\n- **F-1** (high, \`head:/src/A.java:1\`) — ${defect()}\n  - The check's reason: F-1 still stands.\n- **F-2** (high, \`head:/src/A.java:1\`) — ${defect(2)}\n  - The check's reason: F-2 still stands.\n\n## PR Review Summary\n`), report.slice(0, 1500));
  assert.equal(report.split(`**Earlier finding:** still there, reported in review ${R} of \`${X.slice(0, 12)}\`.`).length - 1, 2);

  // The terminal panel shows the run as it shows any review. Under way: the one step that stops it, and the run's
  // last word. Ended: a review's steps (no publication), the sessions of this run alone, and its report. The review
  // it builds on is not what the panel is about.
  const shown = text => panelAt(f, f.notices.findIndex(n => n.text === text) + 1);
  assert.deepEqual(stepsOf(shown(told[0])), [N, 'RUNNING', ['Stop this run…']]);
  const during = shown(`[AZPR ${N}] PROGRESS — ${word}`);
  assert.deepEqual([...stepsOf(during), during.progress, during.markdown], [N, 'RUNNING', ['Stop this run…'], word, '']);
  const panel = panelAt(f);
  assert.deepEqual(stepsOf(panel), [N, 'COMPLETE', ['Preview comments', 'Adjust findings…', 'Review new commits…']]);
  assert.deepEqual(panel.rows.map(row => [row.label, row.state, row.report, f.sessions.get(row.id).metadata.azpr.run]),
    [['Severity rating', 'complete', true, N], ['Fix check', 'complete', false, N], ['Review (reviewer 1 of 2)', 'complete', false, N], ['Review (reviewer 2 of 2)', 'complete', false, N], ['Duplicate check', 'complete', false, N]]);
  assert.equal(panel.markdown, report);

  // The saved review says what it is by itself, and the earlier review's record is as it was, byte for byte.
  const saved = await savedReview(f, N);
  assert.equal(saved.method.version, 3);
  assert.deepEqual(saved.method.since, { review: R, commit: X, iteration: 1, round: 2, files: { reviewed: 1, carried: 1 }, findings: { open: 2, partly: 0, unclear: 0, fixed: 0, new: 2 }, check: { findings: 2, sessions: 1, failed: 0, undecided: 0 }, lastId: 4, retired: [],
    models: ['fixture/review-a', 'fixture/review-b'], comments: [] });
  assert.deepEqual(saved.final.dispositions.map(row => [row.id, row.status, row.finding.location, row.carried ?? null]), [
    ['F-1', 'REPORTED', 'head:/src/A.java:1', { review: R, commit: X }], ['F-2', 'REPORTED', 'head:/src/A.java:1', { review: R, commit: X }],
    ['F-3', 'REPORTED', 'head:/src/B.java:1', null], ['F-4', 'REPORTED', 'head:/src/B.java:1', null]]);
  assert.equal(saved.snapshot.head, SINCE_HEAD);
  assert.equal(saved.adjustments, undefined);
  assert.equal(await reviewFile(f, R), earlier, 'The run reads the earlier review and never writes its record.');
  assert.equal((await savedReview(f, R)).method.version, 1);
  // What AZPR 0.5.0 to 0.5.11 make of the two records as they are on disk (`methodBefore060`, the rule those
  // versions have, word for word): the review made without the flag is a review of this pipeline for them, and the
  // one made with it is of no kind they know, so they plan, adjust and publish nothing of it. This version knows both.
  assert.deepEqual([methodBefore060(await savedReview(f, R)), methodBefore060(saved)], ['reviewers', null]);
  assert.deepEqual([reviewMethod(await savedReview(f, R)), reviewMethod(saved)], ['reviewers', 'reviewers']);
  // So it is for AZPR 0.6.0 to 0.7.2, which make reviews with --since themselves and know no check of the findings.
  assert.deepEqual([methodBefore080(await savedReview(f, R)), methodBefore080(saved)], ['reviewers', null]);
  // The record's own word decides it for them, and nothing else in it: the same record with their number is a review to them.
  assert.equal(methodBefore060({ ...saved, method: { ...saved.method, version: 1 } }), 'reviewers');
  assert.equal(methodBefore080({ ...saved, method: { ...saved.method, version: 2 } }), 'reviewers');
  // The list of saved reviews marks the one that builds on another; the new review is the current one.
  const list = await f.command('pr-comment', '--list');
  assert.match(list, new RegExp(`\\n- review ${N} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; builds on review ${R} \\(--since\\); no preview yet; current\\n- review ${R} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; no preview yet\\n`));
});

test('--since builds on a review that AZPR 0.7.2 saved, one made with --since as well: each finding is checked from the commit where that record says it was reported', async t => {
  // The records of the two reviews as 0.7.2 wrote them (`saved-by-0.7.2.json`: the runtime of that version, run on
  // this fixture on 2026-12-23): the first review of the PR, and one made with --since after a push to B.java.
  const { first, store } = await leave(t, () => [], { files: ['/src/A.java', '/src/B.java'] });
  const records = JSON.parse((await readFile(new URL('saved-by-0.7.2.json', import.meta.url), 'utf8')).replaceAll('STATE', first.stateDirectory));
  const [R, S] = [records.first, records.since], LAST = '9'.repeat(40);
  assert.deepEqual([R.method.version, S.method.version, S.method.since.review, R.snapshot.head, S.snapshot.head], [1, 2, R.id, 'b'.repeat(40), SINCE_HEAD]);
  for (const record of [R, S]) await store.save(deserializeReview(record));
  const state = { later: 'none', checks: { 'F-1': CORRECTED, 'F-3': CORRECTED } };
  const f = await fixture(t, { directory: first.directory, azure: first.azure, answer: laterReviewers(state) });
  const url = f.azure.prUrl();
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  // This version lists both as what they are, and builds on the later one.
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`\\n- review ${S.id} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; builds on review ${R.id} \\(--since\\); no preview yet[^\\n]*\\n- review ${R.id} \\(/pr-review\\) `));
  f.azure.push({ head: LAST, sources: { '/src/A.java': 'the guard is back\n' } });
  const prompts = f.prompts().length;
  const receipt = await f.command('pr-review', `${url} --since`), N = await savedReview(f, reviewId(receipt));
  assert.match(receipt, COMPLETE);
  // F-1 and F-2 are those the first review reported, by the word of the row that took them over; F-3 and F-4 are the
  // later review's own. The two commits make two sessions.
  const sent = f.prompts().slice(prompts).filter(call => ROLES[call.role].format === 'fix-check').map(call => call.text);
  const checks = sent.filter(text => text.startsWith('{')).map(text => JSON.parse(text));
  assert.deepEqual(checks.map(packet => [packet.snapshot.base, packet.assignment.findingIds, packet.assignment.changedFiles.map(file => file.path)]).sort(),
    [['b'.repeat(40), ['F-1', 'F-2'], ['/src/A.java', '/src/B.java']], [SINCE_HEAD, ['F-3', 'F-4'], ['/src/A.java']]]);
  // The line F-1 stands on changed. B.java did not since F-3 was reported there, so nothing in it can have corrected
  // that one: the session is told so and asked again, and the finding stays.
  assert.equal(sent.filter(text => text.includes('\n- F-3: state fixed needs lines that changed; head:/src/B.java:1 holds no line that differs between base and head.\n')).length, 2);
  assert.deepEqual(N.final.dispositions.map(row => [row.id, row.check.state, row.origin.review, row.origin.commit]),
    [['F-2', 'open', R.id, 'b'.repeat(40)], ['F-3', 'unclear', S.id, SINCE_HEAD], ['F-4', 'open', S.id, SINCE_HEAD]]);
  assert.deepEqual(N.method.since.retired.map(entry => [entry.id, entry.reason, entry.origin.commit]), [['F-1', 'fixed', 'b'.repeat(40)]]);
  assert.deepEqual([N.method.since.review, N.method.since.findings, N.method.since.lastId], [S.id, { open: 2, partly: 0, unclear: 1, fixed: 1, new: 0 }, 4]);
  // The records of 0.7.2 do not say how their ratings judged: from the texts alone. The next round has a finding of its
  // own, rated from the code: its report says that of this run's findings, and that the earlier ones keep their level.
  Object.assign(state, { later: 'one', checks: {} });
  f.azure.push({ head: '8'.repeat(40), sources: { '/src/A.java': 'one more change\n' } });
  const last = await savedReview(f, reviewId(await f.command('pr-review', `${url} --since`)));
  assert.deepEqual([R, S, last].map(record => record.method.rating.basis), [undefined, undefined, 'source']);
  assert.deepEqual([last.method.since.findings.new, last.method.rating.rated], [1, 1]);
  const report = f.notices.find(notice => notice.text.startsWith(`# AZPR ${last.id} — COMPLETE\n`)).text;
  assert.ok(report.includes(' A rating session with read access to the source set the severities of the findings this run reported, without being shown the reviewers\' levels; an earlier finding keeps the level it had. '), report);
});

test('--since that cannot build on a review reviews nothing: the run ends INCOMPLETE with the reason and the command for the whole PR, and saves nothing', async t => {
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'] });
  const url = f.azure.prUrl();
  const reviews = async () => (await readdir(join(f.stateDirectory, 'reviews')).catch(() => [])).sort();
  const quiet = async (text, origin = 'ordinary') => {
    const creates = f.calls.filter(call => call.kind === 'create').length, writes = f.azure.callsTo('createThread').length, before = panelAt(f);
    const receipt = await f.command('pr-review', text, origin);
    assert.equal(f.calls.filter(call => call.kind === 'create').length, creates, 'No session is created for a review that is not made.');
    assert.equal(f.azure.callsTo('createThread').length, writes);
    // The terminal panel shows what it showed before, with the same steps by the same notice, and names the run that
    // ended so. Where nothing was there before, it shows that run: no step, no session and no report.
    const panel = panelAt(f);
    if (before.run) assert.deepEqual(panel, { ...before, passedOver: { run: reviewId(receipt), status: 'INCOMPLETE' } });
    else assert.deepEqual([...stepsOf(panel), panel.rows, panel.markdown, panel.passedOver], [reviewId(receipt), 'INCOMPLETE', [], [], '', undefined]);
    return receipt;
  };
  // No saved review of the PR.
  const none = await quiet(`${url} --since`);
  assert.match(none, /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\n/);
  assert.ok(none.includes(`\nReason (review): --since reviewed nothing: this OpenCode process holds no saved /pr-review review of this PR that was made with the reviewer models, the rating and the output language the settings name now. To review the whole PR: /pr-review ${url}\n`), none);
  assert.doesNotMatch(none, /Since notice|made with --since|\/pr-comment/);
  assert.deepEqual(await reviews(), []);

  // A review, and nothing changed since: the earlier review stays what it was, on disk and as the conversation's current one.
  const R = reviewId(await f.command());
  const earlier = await reviewFile(f, R);
  const same = await quiet(`${url} --since --preview please look at retries`);
  assert.match(same, /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\n/);
  assert.ok(same.includes(`\nReason (review): --since reviewed nothing: nothing changed since review ${R} (the PR is still at ${f.azure.state.head.slice(0, 12)}), and that review reviewed every file in every pass. Review ${R} stays as it is. To review the whole PR: /pr-review ${url} --preview\n`), same);
  assert.deepEqual(stepsOf(panelAt(f)), [R, 'COMPLETE', ['Preview comments', 'Adjust findings…', 'Review new commits…']], 'The steps of the review that is still the current one.');
  assert.deepEqual(await reviews(), [`${R}.json`]);
  assert.equal(await reviewFile(f, R), earlier);
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`\\n- review ${R} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; no preview yet; current\\n`));
  // A review of another mode is none of this command's: /pr-deep has no review of the PR to build on.
  const other = await f.commands.get('pr-deep').execute({ sessionID: 'ordinary', prompt: { text: `${url} --since` }, delivery: 'steer' }).then(() => f.waitFor(notices => notices.find(n => /\] INCOMPLETE/.test(n.text) && n.text.includes('/pr-deep review of this PR'))));
  assert.ok(other.text.includes(`To review the whole PR: /pr-deep ${url}\n`), other.text);
  assert.doesNotMatch(other.text, /stays as it is/);

  // A file was renamed since: what is known of it stands at a path that the PR no longer has.
  f.azure.push({ head: SINCE_HEAD, files: ['/src/A.java', '/src/B2.java'], changes: { '/src/B2.java': { changeType: 'rename', originalPath: '/src/B.java' } } });
  const renamed = await quiet(`${url} --since`);
  assert.match(renamed, /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\n/);
  assert.ok(renamed.includes(`\nReason (review): --since reviewed nothing: 1 file that review ${R} lists or has a finding on was renamed since. Review ${R} stays as it is. To review the whole PR: /pr-review ${url}\n`), renamed);
  assert.equal(await reviewFile(f, R), earlier);
  assert.deepEqual(await reviews(), [`${R}.json`]);
  // The command for the whole PR does what it names.
  assert.match(await f.command('pr-review', url), COMPLETE);
});

test('a --since review goes on after a rebase and after a file left the PR, as after any push: then nothing is carried, and what became of the finding on that file is checked', async t => {
  const A = '/src/A.java', B = '/src/B.java', C = '/src/C.java', LATER = '9'.repeat(40), LAST = '7'.repeat(40);
  const state = { checks: {} };
  const f = await fixture(t, { files: [A, B, C], answer: input => {
    if (ROLES[input.role].format === 'fix-check') return checkedFindings(input, state.checks);
    if (ROLES[input.role].format !== 'initial') return undefined;
    const first = !state.later && input.role === 'azpr-review-reviewer';
    return { ...defaultAnswer(input), findings: first ? [finding('F-1', A, 'high', 'A is wrong'), finding('F-2', B, 'high', 'B is wrong')] : [] };
  } });
  const url = f.azure.prUrl(), R = reviewId(await f.command()), X = f.azure.state.head;
  state.later = true;
  const round = async push => {
    const before = f.azure.state.head, from = f.notices.length, prompts = f.prompts().length;
    f.azure.push(push);
    const receipt = await f.command('pr-review', `${url} --since`), sent = f.prompts().slice(prompts).filter(call => call.text.startsWith('{')).map(call => ({ format: ROLES[call.role].format, packet: JSON.parse(call.text), text: call.text }));
    const of = format => sent.filter(call => call.format === format);
    return { receipt, before, saved: await savedReview(f, reviewId(receipt)), told: f.notices.slice(from).filter(n => n.sessionID === 'ordinary').map(n => n.text), sent, reviewers: of('initial').map(call => call.packet.assignment.files), checked: of('fix-check').map(call => call.packet) };
  };

  // A rebase onto a target that moved on: the reviewed commit is in no history of the new one, and the merge base is another.
  const rebased = await round({ head: SINCE_HEAD, rewrite: true, base: 'd'.repeat(40), target: 'd'.repeat(40), sources: { [B]: 'a changed first line\n' } });
  assert.match(rebased.receipt, COMPLETE);
  assert.ok(rebased.receipt.includes(`\nSince notice: this review builds on review ${R} (${X.slice(0, 12)} → ${SINCE_HEAD.slice(0, 12)}): 1 file(s) reviewed now, 2 carried; earlier findings: 2 still there, 0 partly fixed, 0 cannot tell, 0 fixed; new findings: 0.\n`), rebased.receipt);
  assert.deepEqual([rebased.saved.method.since.round, rebased.reviewers], [2, [[B], [B]]]);
  assert.deepEqual([rebased.checked[0].snapshot, rebased.checked[0].assignment.changedFiles], [{ head: SINCE_HEAD, base: X }, [{ path: B, changeType: ['edit'] }]]);

  // The change of B is taken back, in another rewritten history: B is no file of the PR any more. A and C did not change,
  // and are reviewed again all the same; the reviewers are told nothing of it.
  state.checks = { 'F-2': CORRECTED };
  const N = rebased.saved.id, left = await round({ head: LATER, rewrite: true, files: [A, C], sources: { [`${LATER}:${B}`]: 'as it was before the PR\n' } });
  assert.match(left.receipt, COMPLETE);
  assert.ok(left.told.includes(`[AZPR ${left.saved.id}] PROGRESS — Since review ${N} of ${SINCE_HEAD.slice(0, 10)}: 2 file(s) are reviewed now and 0 are carried. 1 of that review's files left the PR, so every file is reviewed again. 2 earlier finding(s) are checked in 1 session(s), to say which are fixed.`), left.told.join('\n'));
  assert.ok(left.receipt.includes(`\nSince notice: this review builds on review ${N} (${SINCE_HEAD.slice(0, 12)} → ${LATER.slice(0, 12)}): 2 file(s) reviewed now, 0 carried; earlier findings: 1 still there, 0 partly fixed, 0 cannot tell, 1 fixed; new findings: 0.\n`), left.receipt);
  assert.deepEqual([left.saved.method.since.round, left.saved.method.since.files, left.reviewers], [3, { reviewed: 2, carried: 0 }, [[A, C], [A, C]]]);
  for (const call of left.sent.filter(item => item.format === 'initial')) for (const word of [N, B, 'left the PR', '"since"']) assert.ok(!call.text.includes(word), `A reviewer is not sent ${word}`);
  // Both findings are compared from the commit they were reported at, with what changed since: B's file among it, and
  // the finding there is told by its file alone, since its line changed.
  assert.deepEqual(left.checked.map(packet => [packet.snapshot, packet.assignment.changedFiles, packet.assignment.findings.map(item => [item.id, item.location])]),
    [[{ head: LATER, base: X }, [{ path: B, changeType: ['edit'] }], [['F-1', `base:${A}:1`], ['F-2', `base:${B}:1`]]]]);
  assert.deepEqual(left.saved.final.dispositions.map(row => [row.id, row.status, row.check.state]), [['F-1', 'REPORTED', 'open']]);
  assert.deepEqual(left.saved.method.since.retired.map(row => [row.id, row.reason]), [['F-2', 'fixed']]);
  assert.deepEqual(left.saved.final.coverageSummary, { complete: true, unreviewedFiles: 0, filesComplete: true, reasons: [], files: 2, passes: 2, reviewedOnce: 2, reviewedByAll: 2, failedSessions: 0 });
  const preview = await f.command('pr-comment', '');
  assert.match(preview, new RegExp(`\\] PREVIEW; source review=${left.saved.id}\\n[^]*\\nInline comments prepared: 1\\n\\n### F-1 — `));

  // The next round is one like any other again: nothing left the PR since, and what did not change is carried.
  const next = await round({ head: LAST, sources: { [C]: 'C has another first line\n' } });
  assert.deepEqual([next.saved.method.since.round, next.saved.method.since.files, next.reviewers], [4, { reviewed: 1, carried: 1 }, [[C], [C]]]);
  assert.ok(!next.told.some(text => text.includes('left the PR')), next.told.join('\n'));

  // A PR whose last changed file left has nothing to review, with `--since` as without it. The review before stays the
  // one to build on: once the PR changes a file again, the next round is of that file and checks what was open.
  const D = '/src/D.java', kept = next.saved.id;
  f.azure.push({ head: '6'.repeat(40), files: [] });
  assert.match(await f.command('pr-review', `${url} --since`), /\] INCOMPLETE; [^]*\nReason \(review\): PR #123 has no changed files in its latest iteration; there is nothing to review\.\n/);
  const again = await round({ head: '5'.repeat(40), files: [D] });
  assert.deepEqual([again.saved.method.since.review, again.saved.method.since.round, again.saved.method.since.files, again.reviewers], [kept, 5, { reviewed: 1, carried: 0 }, [[D], [D]]]);
  assert.deepEqual([again.checked.map(packet => packet.assignment.findings.map(item => item.id)), again.saved.final.dispositions.map(row => row.id)], [[['F-1']], ['F-1']]);
});

test('why every file is reviewed again after a file left the PR is said by the progress line alone: the record has no more to it than that of any other --since review', async t => {
  const [A, B, C] = ['/src/A.java', '/src/B.java', '/src/C.java'], state = {};
  const f = await fixture(t, { files: [A, B, C], answer: laterReviewers(state) }), url = f.azure.prUrl();
  await f.command();
  state.later = 'none';
  const round = async push => {
    const from = f.notices.length;
    f.azure.push(push);
    const receipt = await f.command('pr-review', `${url} --since`);
    assert.match(receipt, COMPLETE);
    return { saved: await savedReview(f, reviewId(receipt)), said: f.notices.slice(from).filter(notice => / of that review's files left the PR, so every file is reviewed again\./.test(notice.text)).length };
  };
  const any = await round({ head: SINCE_HEAD, sources: { [C]: 'a changed first line\n' } });
  const left = await round({ head: '9'.repeat(40), files: [A, C], sources: { [`${'9'.repeat(40)}:${B}`]: 'as it was before the PR\n' } });
  assert.deepEqual([any.said, left.said], [0, 1]);
  assert.deepEqual([any.saved.method.since.files, left.saved.method.since.files], [{ reviewed: 1, carried: 2 }, { reviewed: 2, carried: 0 }]);
  const named = ({ saved }) => Object.fromEntries(Object.entries({ review: saved, final: saved.final, method: saved.method, since: saved.method.since, coverage: saved.final.coverageSummary }).map(([part, value]) => [part, Object.keys(value).sort()]));
  assert.deepEqual(named(left), named(any), 'The record must not say why every file was reviewed again.');
  assert.deepEqual(left.saved.final.reviewWarnings, any.saved.final.reviewWarnings, 'Nor may a warning, which comment planning is given.');
});

test('--since after a push that changed no file of the PR runs only the check, whose session holds the report; where that failed the receipt encloses it, and the panel shows it with a review\'s steps; a source that moved while a --since review ran is said first, as for any review', async t => {
  const script = {};
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'], answer: ({ role }) => { if (script.failing && ROLES[role].format === 'fix-check') throw new Error('The check failed.'); } });
  const url = f.azure.prUrl();
  const R = reviewId(await f.command()), X = f.azure.state.head;
  const kept = [...f.sessions.keys()];
  // A push that changes no file of the PR: every file is listed as it was, and the comparison of the two iterations lists none.
  f.azure.push({ head: SINCE_HEAD });
  const since = async () => {
    const from = f.notices.length, creates = f.calls.filter(call => call.kind === 'create').length;
    const receipt = await f.command('pr-review', `${url} --since`), notices = f.notices.slice(from);
    return { receipt, N: reviewId(receipt), told: notices.filter(n => n.sessionID === 'ordinary').map(n => n.text), inSessions: notices.filter(n => n.sessionID !== 'ordinary'),
      created: f.calls.filter(call => call.kind === 'create').slice(creates).map(call => ROLES[call.agent].format), ended: f.notices.length };
  };
  // Both are the second round: the first after the push, the other without another one.
  const opening = (before, state, rest = '') => `**Round 2** · reviewed up to \`${SINCE_HEAD.slice(0, 12)}\`${before} · 0 file(s) reviewed now, 2 carried\n\n**Earlier findings: 2**\n\n- ${state} (2): F-1 (high), F-2 (high)\n\n**New findings: none**\n\n**Cannot be wrapped up yet**: 2 high (F-1, F-2).\n\n` +
    `Fix what is in the way, push, then run \`/pr-review --since\`. ${rest}A finding you will not fix can be left out, as long as the comments are not posted: "Adjust findings…" in the terminal panel, or the command under "PR comments" below.\n\nWithout a PR URL, the command takes the PR of this conversation's current review, which \`/pr-comment --list\` marks. This is counted from the review's record; it is no approval.\n\n`;
  const progress = (N, on, commit, became) => [`[AZPR ${N}] PROGRESS — PR #123 at ${SINCE_HEAD.slice(0, 10)}: 2 changed file(s).`,
    `[AZPR ${N}] PROGRESS — Since review ${on} of ${commit.slice(0, 10)}: 0 file(s) are reviewed now and 2 are carried. 2 earlier finding(s) are checked in 1 session(s), to say which are fixed.`,
    `[AZPR ${N}] PROGRESS — Review: no file is reviewed now, so no reviewer runs; the review is made of what is carried.`,
    `[AZPR ${N}] PROGRESS — Earlier findings: ${became}.`,
    `[AZPR ${N}] PROGRESS — Review finished: 2 reported finding(s), 2 of them from the earlier review, 0 need more information; 2/2 file(s) reviewed, 2/2 by every reviewer.`];
  const unsettled = '0 still there, 0 partly fixed, 2 cannot tell, 0 fixed', still = '2 still there, 0 partly fixed, 0 cannot tell, 0 fixed';

  // Only the check of the two findings runs. It fails, also the second time it is tried: no session of the run is left
  // to hold the report, so the receipt encloses it, as for any review whose report no session holds.
  script.failing = true;
  const { receipt, N, told, inSessions, created, ended } = await since();
  assert.deepEqual([created, inSessions], [['fix-check', 'fix-check'], []]);
  assert.deepEqual(told.slice(1, -1).filter(text => !text.includes('PROGRESS — Fix check')), progress(N, R, X, unsettled));
  // The receipt: the status of any review, the notice of what it builds on and of the check that failed, and the report.
  assert.ok(receipt.startsWith(`[AZPR ${N}] COMPLETE; coverage complete, 2/2 file(s) in every pass; verification none\n`), receipt.slice(0, 400));
  assert.ok(receipt.includes(`\nSince notice: this review builds on review ${R} (${X.slice(0, 12)} → ${SINCE_HEAD.slice(0, 12)}): 0 file(s) reviewed now, 2 carried; earlier findings: ${unsettled}; new findings: 0. 1 of the 1 session(s) that checked the earlier findings failed. To have 2 finding(s) checked again, run /pr-review --since in this conversation; nothing has to be pushed first.\n`), receipt.slice(0, 1200));
  const report = /\nReport data:\n<azpr_report_data>\n([^]*)\n<\/azpr_report_data>\n/.exec(receipt)[1];
  assert.ok(report.startsWith(opening(` (the round before: \`${X.slice(0, 12)}\`, review ${R})`, 'Cannot tell, which counts as not fixed', 'The check of F-1, F-2 settled nothing: the same command checks again, also with nothing pushed. ')), report.slice(0, 900));
  // Its provenance says what was and what was not done, and names the models of the review it builds on.
  assert.ok(report.includes(`\n\nThis review builds on review ${R} of commit ${X.slice(0, 12)}. No file had to be reviewed now, so no reviewer ran: 2 changed file(s) are carried from that review as it covered them. 2 finding(s) of that review were checked in 1 session(s) of their own, which were asked to compare the source at the commit each was reported at with the source at this one. The check ran no code, and nothing verified it: for a correction, the runtime confirmed only that lines it names changed. 1 of those sessions failed or gave no usable answer; their findings count as not fixed. An earlier finding keeps the level it had. No separate verification ran, and nothing was decided by voting.\n\n`), report);
  assert.ok(report.includes(`\n\nModels of the stages of the reviews this one builds on (review ${R} and those before it): \`fixture/review-a\`, \`fixture/review-b\`\n`), report);
  assert.ok(report.includes(`\n- **F-1, F-2 — REPORTED:** from review ${R}: each was checked by its reviewer in the review that reported it; its state now is under "Earlier findings". No separate verification ran.\n`), report);
  // It is a review of its own: saved, and the conversation's current one.
  const saved = await savedReview(f, N);
  assert.deepEqual([saved.status, saved.method.version, saved.method.since.files, saved.method.since.findings, saved.snapshot.head, saved.method.passes.map(pass => pass.sessions)],
    ['COMPLETE', 3, { reviewed: 0, carried: 2 }, { open: 0, partly: 0, unclear: 2, fixed: 0, new: 0 }, SINCE_HEAD, [0, 0]]);
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`\\n- review ${N} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; builds on review ${R} \\(--since\\); no preview yet; current\\n`));
  // The terminal panel shows that review with the steps of any review and its report from the receipt.
  const panel = panelAt(f, ended);
  assert.ok(kept.some(id => f.sessions.has(id)), 'The earlier review keeps its report session.');
  assert.deepEqual([...stepsOf(panel), panel.markdown, panel.documentHead], [N, 'COMPLETE', ['Preview comments', 'Adjust findings…', 'Review new commits…'], report, `[AZPR ${N}] COMPLETE; coverage complete, 2/2 file(s) in every pass; verification none`]);

  // Nothing is pushed, and the same command checks the two findings again. This time the check answers, and its
  // session holds the report.
  script.failing = false;
  const next = await since();
  assert.deepEqual(next.created, ['fix-check']);
  assert.deepEqual(next.told.slice(1, -1).filter(text => !text.includes('PROGRESS — Fix check')), progress(next.N, N, SINCE_HEAD, still));
  assert.ok(next.receipt.includes(`\nSince notice: this review builds on review ${N} (${SINCE_HEAD.slice(0, 12)} → ${SINCE_HEAD.slice(0, 12)}): 0 file(s) reviewed now, 2 carried; earlier findings: ${still}; new findings: 0.\n`), next.receipt.slice(0, 1200));
  assert.equal(f.sessions.get(reportSession(next.receipt)).metadata.azpr.role, 'azpr-review-fix-check');
  const held = next.inSessions.find(n => n.sessionID === reportSession(next.receipt)).text;
  assert.ok(held.startsWith(`# AZPR ${next.N} — COMPLETE\n\n${opening(`, as review ${N} was: nothing was pushed since`, 'Still there')}`), held.slice(0, 900));
  assert.ok(held.includes('\n| Fix check | `fixture/review-a` | 1 | — |\n'), held);
  assert.deepEqual([...stepsOf(panelAt(f)), panelAt(f).markdown], [next.N, 'COMPLETE', ['Preview comments', 'Adjust findings…', 'Review new commits…'], held]);
  // They are compared from the commit they were reported at, not from the one of the review in between.
  assert.deepEqual((await savedReview(f, next.N)).final.dispositions.map(row => [row.id, row.origin.review, row.origin.commit, row.check.state]), [['F-1', R, X, 'open'], ['F-2', R, X, 'open']]);
  // Its comments are planned as any review's.
  assert.match(await f.command('pr-comment', ''), new RegExp(`^\\[AZPR [a-f0-9]{8}\\] PREVIEW; source review=${next.N}\\n`));

  // A source that moved while a --since review ran. The fake service answers every comparison of two iterations
  // with the list a test gives it: here B changed between the two reviews, and again after this one began.
  const g = await fixture(t, { files: ['/src/A.java', '/src/B.java'] });
  const R2 = reviewId(await g.command()), Z = 'f'.repeat(40);
  g.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  g.azure.state.delta = ['/src/B.java'];
  g.azure.state.afterVersions = { head: Z };
  const begun = g.notices.length;
  const moved = await g.command('pr-review', `${g.azure.prUrl()} --since`), N2 = reviewId(moved);
  assert.match(moved, COMPLETE);
  assert.ok(moved.includes(`\nSource notice: the PR source moved during the review (${SINCE_HEAD.slice(0, 12)} → ${Z.slice(0, 12)}); the report describes ${SINCE_HEAD.slice(0, 12)}.\n\nSince notice: this review builds on review ${R2} (${X.slice(0, 12)} → ${SINCE_HEAD.slice(0, 12)}): 1 file(s) reviewed now, 1 carried; earlier findings: 2 still there, 0 partly fixed, 0 cannot tell, 0 fixed; new findings: 2.\n`), moved);
  // The report opens with the move, as any review's does, and then says what it builds on.
  const queued = g.notices.slice(begun).find(n => n.sessionID === reportSession(moved)).text;
  assert.ok(queued.startsWith(`# AZPR ${N2} — COMPLETE\n\n**The PR source moved during the review: this report describes \`${SINCE_HEAD.slice(0, 12)}\`; when the review ended the PR was at \`${Z.slice(0, 12)}\`. Changes after \`${SINCE_HEAD.slice(0, 12)}\` were not reviewed, and publication posts an inline comment only where the lines it quotes did not change. Azure DevOps lists 1 changed path(s) between the two (see Checks and limitations); reported findings in them: F-3, F-4.**\n\n**Round 2** · reviewed up to \`${SINCE_HEAD.slice(0, 12)}\` (the round before: \`${X.slice(0, 12)}\`, review ${R2}) · 1 file(s) reviewed now, 1 carried\n\n`), queued.slice(0, 900));
  // The commits it did not see are in the way of wrapping the PR up, in the report as in the receipt.
  const newer = `newer commits that this review did not see (the PR was at ${Z.slice(0, 12)} when it ended)`;
  assert.ok(queued.includes(`\n\n**Cannot be wrapped up yet**: 4 high (F-1, F-2, F-3, F-4); ${newer}.\n\n`), queued.slice(0, 1800));
  assert.ok(moved.includes(`\nWrap-up notice: cannot be wrapped up yet; round 2; commit ${SINCE_HEAD.slice(0, 12)}. In the way: 4 high (F-1, F-2, F-3, F-4); ${newer}. Not in the way: nothing. `), moved);
  // It is saved as a review of the commit it reviewed, with what the final recheck saw.
  const later = await savedReview(g, N2);
  assert.deepEqual([later.status, later.snapshot.head, later.final.sourceMoved.reviewed, later.final.sourceMoved.current, later.method.since.commit], ['COMPLETE', SINCE_HEAD, SINCE_HEAD, Z, X]);
  const after = panelAt(g);
  assert.deepEqual([...stepsOf(after), after.markdown], [N2, 'COMPLETE', ['Preview comments', 'Adjust findings…', 'Review new commits…'], queued]);
  assert.ok(after.rows.length === 5 && after.rows.every(row => g.sessions.get(row.id).metadata.azpr.run === N2));
});

test('a check whose session OpenCode did not make: the receipt says why, and the command it gives checks this PR\'s findings again, also where a person used a review of another PR meanwhile', async t => {
  const { azure, url } = twoPullRequests(['/src/A.java']);
  let refused = false, looking = '';
  const f = await fixture(t, { azure, creating(input) { if (refused && ROLES[input.agent]?.format === 'fix-check') throw new Error('OpenCode made no\nsession.'); },
    // The person looks at the other PR's review each time this one is about to be saved, also the last time, right before the receipt.
    async reviewSaveHook(id) { if (looking && id !== looking) await f.command('pr-comment', `${looking} --show`); } });
  const other = reviewId(await f.command('pr-review', url(123))), mine = reviewId(await f.command('pr-review', url(456)));
  azure.push({ head: SINCE_HEAD });
  [refused, looking] = [true, other];
  const receipt = await f.command('pr-review', '--since --no-comment'), N = reviewId(receipt), saved = await savedReview(f, N);
  [refused, looking] = [false, ''];
  // No session ran, so no line of the receipt says what failed: its notice does. No text a model is given holds it.
  assert.ok(receipt.startsWith(`[AZPR ${N}] COMPLETE; coverage complete, 1/1 file(s) in every pass; verification none\n\nSince notice: this review builds on review ${mine} (`), receipt.slice(0, 400));
  assert.ok(receipt.includes(`; new findings: 0. 1 of the 1 session(s) that checked the earlier findings failed (OpenCode made no session.). To have 2 finding(s) checked again, run /pr-review ${url(456)} --since --no-comment; nothing has to be pushed first.\n`), receipt.slice(0, 1200));
  assert.ok(!JSON.stringify(saved).includes('made no'), 'The review and its warnings say only that the check did not end.');
  // The report was written before that: its short command says by which review it goes, and not that this is the one.
  assert.match(receipt, /\n<azpr_report_data>\n[^]*, push, then run `\/pr-review --since --no-comment`\. The check of F-1, F-2 settled nothing: [^\n]+\n\nWithout a PR URL, the command takes the PR of this conversation's current review, which `\/pr-comment --list` marks\. /);
  assert.deepEqual([saved.method.since.review, saved.final.dispositions.map(row => [row.id, row.check.state, row.check.code])], [mine, [['F-1', 'unclear', 'failed'], ['F-2', 'unclear', 'failed']]]);
  // The command as it is written, in a conversation whose current review is the other PR's.
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`- review ${other} [^\\n]*; current\\n`));
  const [, command, options] = /, run \/(pr-review) (\S+ --since --no-comment); nothing/.exec(receipt), next = await f.command(command, options);
  assert.ok(next.includes(`\nSince notice: this review builds on review ${N} (`) && next.includes('; earlier findings: 2 still there, 0 partly fixed, 0 cannot tell, 0 fixed; new findings: 0.\n'), next.slice(0, 1200));
});

test('a corrected answer of the check is read on its own, and one of which nothing can be used leaves the last usable answer standing, as at every stage', async t => {
  const at = 'head:/src/A.java:1', fixed = { id: 'F-1', state: 'fixed', reason: 'The line was corrected.', evidence: [at] }, open = { id: 'F-2', state: 'open', reason: 'It still stands.', location: at };
  const unread = { ...open, state: 'solved' }, unshown = { ...fixed, evidence: ['head:/src/A.java:9'] };
  // What the check's session answers, one turn after the other; the reviewers of the later review find nothing.
  const since = async (...answers) => {
    let later = false;
    const f = await fixture(t, { files: ['/src/A.java'], answer: input => {
      if (ROLES[input.role].format === 'fix-check') return Array.isArray(answers[input.turn]) ? { checks: answers[input.turn] } : answers[input.turn];
      return later && ROLES[input.role].format === 'initial' ? { ...defaultAnswer(input), findings: [] } : undefined;
    } });
    await f.command();
    later = true;
    f.azure.push({ head: SINCE_HEAD, sources: { '/src/A.java': 'a changed first line\n' } });
    const receipt = await f.command('pr-review', `${f.azure.prUrl()} --since`), { final, method: { since: { retired } } } = await savedReview(f, reviewId(receipt));
    const { repairs = [], repairFailure } = (await stageRecords(receipt)).find(stage => ROLES[stage.role].format === 'fix-check');
    return [retired.map(row => row.id), final.dispositions.map(row => [row.id, row.check.state, row.check.code]), 1 + repairs.length, repairFailure?.failureClass];
  };
  // F-1's answer is good and F-2's has no state of the four. A corrected answer with both settles both.
  assert.deepEqual(await since([fixed, unread], [fixed, open]), [['F-1'], [['F-2', 'open', undefined]], 2, undefined]);
  // Two corrected answers of which nothing can be used, no JSON and entries that do not hold: the first answer stands.
  assert.deepEqual(await since([fixed, unread], 'Both are done.', [unshown, unread]), [['F-1'], [['F-2', 'unclear', 'missing']], 3, 'unusable']);
  // A corrected answer that names F-2 alone says nothing of F-1: it is asked for again, and is "cannot tell" where it stays away.
  assert.deepEqual(await since([fixed, unread], [open], [fixed, open]), [['F-1'], [['F-2', 'open', undefined]], 3, undefined]);
  assert.deepEqual(await since([fixed, unread], [open], [open]), [[], [['F-1', 'unclear', 'missing'], ['F-2', 'open', undefined]], 3, undefined]);
  // One that takes a state back with an entry that does not hold leaves nothing of it, where another of its entries holds.
  assert.deepEqual(await since([fixed, unread], [unshown, open], [unshown, open]), [[], [['F-1', 'unclear', 'unverified'], ['F-2', 'open', undefined]], 3, undefined]);
});

test('/pr-review --since without a URL reviews the PR of the conversation\'s current review; a URL after --since, or no current review, starts nothing', async t => {
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'] });
  const url = f.azure.prUrl();
  const refused = async (name, text, origin, pattern) => {
    const notices = f.notices.length, creates = f.calls.filter(call => call.kind === 'create').length;
    await assert.rejects(f.commands.get(name).execute({ sessionID: origin, prompt: { text }, delivery: 'steer' }), pattern);
    assert.equal(f.notices.length, notices, 'No run started.');
    assert.equal(f.calls.filter(call => call.kind === 'create').length, creates);
  };
  // No current review in the conversation.
  await refused('pr-review', '--since', 'ordinary', /^Error: \[AZPR\] --since without a PR URL reviews the PR of this conversation's current review, and this conversation has none\. Usage: \/pr-review <Azure PR URL> \[--since\] \[--preview\|--publish\|--no-comment\] \[your context\]$/);
  const R = reviewId(await f.command());
  await refused('pr-review', '--since', 'another conversation', /this conversation has none/);
  // An Azure DevOps URL after --since is refused, whatever it names, with both ways on; /pr-check takes no option.
  const both = /^Error: \[AZPR\] What follows --since must not begin with an Azure DevOps URL\. To review the PR that a URL names, put the URL first, then --since\. To give the URL as context, begin the context with a word, and put --preview, --publish or --no-comment before that word: "--since see <URL>" or "--since --no-comment see <URL>"\. --since without a URL before it reviews the PR of this conversation's current review\.$/;
  for (const text of [`--since ${url}`, `--since --preview ${url}`, '--since https://dev.azure.com/org/proj/_workitems/edit/7', '--since --no-comment https://org.visualstudio.com/proj/_workitems/edit/7 is what it is for']) await refused('pr-review', text, 'ordinary', both);
  await refused('pr-check', `${url} --since`, 'ordinary', /makes no comments and takes no option after the PR URL/);
  await refused('pr-check', '--since', 'ordinary', /Put the PR URL first\./);

  // With a current review: its PR is the one reviewed, the start names it, and the context stays the person's.
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  const from = f.notices.length, prompts = f.prompts().length;
  const receipt = await f.command('pr-review', '--since focus on the retry path');
  const N = reviewId(receipt);
  assert.match(receipt, COMPLETE);
  assert.ok(f.notices.slice(from)[0].text.includes('It reviews what changed since the latest saved review of PR #123 (repo) and checks which'), f.notices.slice(from)[0].text);
  assert.ok(receipt.includes(`\nSince notice: this review builds on review ${R} (`), receipt);
  const sent = f.prompts().slice(prompts).map(call => JSON.parse(call.text));
  // The reviewers and the duplicate check are given the PR and the context as for a typed URL; the rating is given
  // neither, as always, and nor is the check of the earlier findings.
  const given = sent.filter(packet => packet.assignment?.findingIds === undefined || packet.assignment.kind === 'duplicates');
  assert.ok(sent.filter(packet => !given.includes(packet)).every(packet => packet.prUrl === undefined && packet.userContext === undefined));
  assert.ok(given.length === 3 && given.every(packet => packet.userContext === 'focus on the retry path' && packet.prUrl === url), JSON.stringify(sent.map(packet => [packet.prUrl, packet.userContext])));
  const saved = await savedReview(f, N);
  assert.deepEqual([saved.prUrl, saved.request, saved.method.since.review], [url, '--since focus on the retry path', R]);
});

test('a review made with --since stands alone: with the review it builds on gone, a new process lists it and builds the next --since on it', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'];
  const f = await fixture(t, { files });
  const url = f.azure.prUrl();
  const R = reviewId(await f.command()), X = f.azure.state.head;
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  const N = reviewId(await f.command('pr-review', `${url} --since`));
  await f.cleanup();
  // The earlier review is gone, as after its eviction: its record and its data.
  const gone = await savedReview(f, R);
  assert.equal(typeof gone.dataDirectory, 'string');
  await rm(join(f.stateDirectory, 'reviews', `${R}.json`));
  await rm(gone.dataDirectory, { recursive: true, force: true });

  // A new process holds the one review, which says by itself what it is and what it builds on.
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  const list = await g.command('pr-comment', '--list');
  assert.match(list, new RegExp(`^\\[AZPR\\] Reviews saved for this conversation \\(1\\); no model or Azure DevOps request was made\\.\\n- review ${N} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; builds on review ${R} \\(--since\\); no preview yet; current\\n`));
  // At the same commit nothing is left to review, and the reason names the review that is there.
  const same = await g.command('pr-review', `${url} --since`);
  assert.ok(same.includes(`--since reviewed nothing: nothing changed since review ${N} (the PR is still at ${SINCE_HEAD.slice(0, 12)}), and that review reviewed every file in every pass. Review ${N} stays as it is.`), same);
  // After another push the next --since builds on it: the findings it carried and its own are carried from it, the
  // numbers go on, and the models of the whole chain are on record.
  const LAST = '9'.repeat(40);
  g.azure.push({ head: LAST, sources: { '/src/C.java': 'another changed line\n' } });
  const third = await g.command('pr-review', `${url} --since`);
  assert.match(third, COMPLETE);
  assert.ok(third.includes(`\nSince notice: this review builds on review ${N} (${SINCE_HEAD.slice(0, 12)} → ${LAST.slice(0, 12)}): 1 file(s) reviewed now, 2 carried; earlier findings: 4 still there, 0 partly fixed, 0 cannot tell, 0 fixed; new findings: 2.\n`), third);
  const saved = await savedReview(g, reviewId(third));
  assert.deepEqual(saved.final.dispositions.map(row => [row.id, row.finding.location, row.carried ?? null]), [
    ['F-1', 'head:/src/A.java:1', { review: N, commit: SINCE_HEAD }], ['F-2', 'head:/src/A.java:1', { review: N, commit: SINCE_HEAD }],
    ['F-3', 'head:/src/B.java:1', { review: N, commit: SINCE_HEAD }], ['F-4', 'head:/src/B.java:1', { review: N, commit: SINCE_HEAD }],
    ['F-5', 'head:/src/C.java:1', null], ['F-6', 'head:/src/C.java:1', null]]);
  assert.deepEqual(saved.method.since, { review: N, commit: SINCE_HEAD, iteration: 2, round: 3, files: { reviewed: 1, carried: 2 }, findings: { open: 4, partly: 0, unclear: 0, fixed: 0, new: 2 }, check: { findings: 4, sessions: 2, failed: 0, undecided: 0 }, lastId: 6, retired: [],
    models: ['fixture/review-a', 'fixture/review-b'], comments: [] });
  // A finding is compared from the commit it was first reported at, by the word of the review that holds it now.
  assert.deepEqual(saved.final.dispositions.map(row => [row.id, row.origin?.review, row.origin?.commit]), [['F-1', R, X], ['F-2', R, X], ['F-3', N, SINCE_HEAD], ['F-4', N, SINCE_HEAD], ['F-5', undefined, undefined], ['F-6', undefined, undefined]]);
  const checks = g.prompts().filter(call => ROLES[call.role].format === 'fix-check').map(call => JSON.parse(call.text));
  assert.deepEqual(checks.map(packet => [packet.snapshot.base, packet.assignment.findingIds, packet.assignment.changedFiles.map(file => file.path)]).sort(([a], [b]) => (a === X ? -1 : b === X ? 1 : 0)),
    [[X, ['F-1', 'F-2'], ['/src/B.java', '/src/C.java']], [SINCE_HEAD, ['F-3', 'F-4'], ['/src/C.java']]]);
  // The receipt names the review that is gone nowhere, and no prompt was sent the review it builds on.
  assert.ok(!third.includes(R) && !third.includes(X.slice(0, 12)));
  assert.ok(g.prompts().every(call => !call.text.includes(N) && !call.text.includes(R)));
});

test('--since builds on the latest saved review of the PR, whichever conversation made it; the form without a URL names no conversation', async t => {
  const settled = async () => { for (let turn = 0; turn < 50; turn++) await new Promise(resolve => setImmediate(resolve)); };
  // A host that cannot rename: the conversations stay without a name.
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'] });
  const url = f.azure.prUrl();
  const R = reviewId(await f.command());
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  // Typed in another conversation: the review it builds on is the PR's latest, and the new review is that conversation's.
  const second = await f.command('pr-review', `${url} --since`, 'second');
  const N = reviewId(second);
  assert.ok(second.includes(`\nSince notice: this review builds on review ${R} (`), second);
  assert.match(await f.command('pr-comment', '--list', 'second'), new RegExp(`Reviews saved for this conversation \\(1\\)[^]*\\n- review ${N} `));
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`Reviews saved for this conversation \\(1\\)[^]*\\n- review ${R} `));
  await f.cleanup();

  // A new process on a host that can rename. The form without a URL, in the first conversation: the PR is that of
  // its current review, the review it builds on is the PR's latest (the other conversation's), and the
  // conversation gets no name, since the command named no PR.
  const titles = new Map(), LAST = '9'.repeat(40);
  // Its reviewers report other findings than before, and its check finds the first of the four fixed.
  const g = await fixture(t, { directory: f.directory, azure: f.azure, titles, answer: laterReviewers({ later: true, checks: { 'F-1': CORRECTED } }) });
  g.azure.push({ head: LAST, sources: { '/src/A.java': 'another changed line\n' } });
  const from = g.notices.length;
  const third = await g.command('pr-review', '--since');
  assert.match(third, COMPLETE);
  assert.ok(third.includes(`\nSince notice: this review builds on review ${N} (${SINCE_HEAD.slice(0, 12)} → ${LAST.slice(0, 12)}): 1 file(s) reviewed now, 1 carried; earlier findings: 3 still there, 0 partly fixed, 0 cannot tell, 1 fixed; new findings: 2.\n`), third);
  await settled();
  assert.deepEqual(g.calls.filter(call => call.kind === 'update'), []);
  // The report lists what became of the earlier findings, the fixed one last, with the check's reason and its lines.
  const report = g.notices.slice(from).find(n => n.sessionID === reportSession(third)).text;
  assert.ok(report.includes('\n### Fixed: 1\n\n- **F-1** (high, `head:/src/A.java:1`) — Fixture defect (pass 1, shard 1/1)\n  - The check\'s reason: The line was corrected.\n  - Corrected at: `head:/src/A.java:1`\n\n## PR Review Summary\n'), report);
  assert.doesNotMatch(report, /Other findings this review does not hold/);
  assert.ok(report.includes(`\n- **F-2, F-3, F-4 — REPORTED:** from review ${N}: each was checked by its reviewer in the review that reported it; its state now is under "Earlier findings". No separate verification ran.\n`), report);
  assert.ok(report.includes('\n- **F-5, F-6 — REPORTED:** passed the runtime\'s format and source checks; no separate verification ran.\n'), report);
  // A typed URL names the conversation, as any review does: also a run that reviews nothing.
  const refused = await g.command('pr-review', `${url} --since`, 'second');
  assert.ok(refused.includes(`--since reviewed nothing: nothing changed since review ${reviewId(third)} `), refused);
  await settled();
  assert.deepEqual(g.calls.filter(call => call.kind === 'update').map(call => [call.sessionID, call.title]), [['second', 'AZPR: PR #123 (repo)']]);
});

test('--since takes over a person\'s adjustments of the earlier review for the findings that are still there, and says where they are from', async t => {
  const run = async (changed, checks, later = true) => {
    const state = { checks }, f = await fixture(t, { files: ['/src/A.java', '/src/B.java'], answer: laterReviewers(state) });
    const R = reviewId(await f.command());
    state.later = later;
    // The person leaves one finding of the review out and lowers the other; both stand in A.java.
    assert.match(await f.command('pr-comment', '--exclude F-1 --severity F-2=low'), /\] PREVIEW; source review=/);
    const earlier = await savedReview(f, R);
    f.azure.push({ head: SINCE_HEAD, sources: { [changed]: 'a changed first line\n' } });
    const receipt = await f.command('pr-review', `${f.azure.prUrl()} --since`);
    assert.match(receipt, COMPLETE);
    return { f, R, N: reviewId(receipt), receipt, earlier };
  };
  // Both findings are still there, and the adjustments with them. The new review has them from its start, with the
  // review they were made on, and no command has acted on it yet.
  let { f, R, N, receipt, earlier } = await run('/src/B.java');
  let saved = await savedReview(f, N);
  assert.deepEqual(saved.adjustments, { excluded: ['F-1'], severity: { 'F-2': 'low' }, carried: R, changes: [] });
  assert.equal(saved.plan, null);
  assert.equal(saved.final.carriedAdjustments, undefined);
  assert.deepEqual((await savedReview(f, R)).adjustments, earlier.adjustments, 'The earlier review keeps its own.');
  assert.ok(receipt.includes(`\n\nThis review carries a person's adjustments from review ${R} (the preview states them): preview its comments first, then post from that preview; \`/pr-comment --publish\` without a preview is refused. \`/pr-comment --reset\` lifts the adjustments.\n\n`), receipt);
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`\\n- review ${N} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; builds on review ${R} \\(--since\\); no preview yet, adjusted; current\\n`));
  // Posting needs a preview planned with them, as for any adjusted review; nothing is planned or posted by the refusal.
  const prompts = f.prompts().length;
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: '--publish' }, delivery: 'steer' }), new RegExp(`Review ${N} was adjusted and has no preview planned since`));
  assert.equal(f.prompts().length, prompts);
  assert.equal(f.azure.callsTo('createThread').length, 0);

  // The line of the two findings changed and corrects the one that was left out: what a person said of the other stays.
  ({ f, R, N, receipt } = await run('/src/A.java', { 'F-1': CORRECTED }));
  saved = await savedReview(f, N);
  assert.deepEqual(saved.adjustments, { excluded: [], severity: { 'F-2': 'low' }, carried: R, changes: [] });
  // Where the reviewers file the two records again, word for word, both findings are still there and stay as the person left them, whatever the check said.
  ({ f, R, N } = await run('/src/A.java', { 'F-1': CORRECTED }, false));
  saved = await savedReview(f, N);
  assert.deepEqual(saved.adjustments, { excluded: ['F-1'], severity: { 'F-2': 'low' }, carried: R, changes: [] });
  assert.deepEqual(saved.final.dispositions.map(row => [row.id, row.status, row.check?.state, row.check?.said]), [['F-1', 'REPORTED', 'open', 'fixed'], ['F-2', 'REPORTED', 'open', undefined], ['F-3', 'MERGED', undefined, undefined], ['F-4', 'MERGED', undefined, undefined]]);
  // It corrects both: no adjustment is left for a finding the review holds.
  ({ f, R, N, receipt } = await run('/src/A.java', { 'F-1': CORRECTED, 'F-2': CORRECTED }));
  saved = await savedReview(f, N);
  assert.deepEqual([saved.final.dispositions.map(row => row.id), saved.method.since.findings.fixed], [['F-3', 'F-4'], 2]);
  assert.equal(saved.adjustments, undefined);
  assert.doesNotMatch(receipt, /carries a person's adjustments/);
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`\\n- review ${N} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; builds on review ${R} \\(--since\\); no preview yet; current\\n`));
});

// A run with --since after a push to B.java, held at its first request after it chose the review it builds on. It is
// another conversation's, so that the conversation of the earlier review can use that review meanwhile.
const heldSince = async (t, f) => {
  const hold = holdOnce();
  hold.armed = true;
  t.after(() => hold.release());
  f.azure.state.fail.compare = () => hold.hook();
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  const running = f.command('pr-review', `${f.azure.prUrl()} --since`, 'second');
  assert.equal(await Promise.race([hold.waiting.then(() => 'held'), running]), 'held');
  return { ended: () => { hold.release(); return running; } };
};

test('a --since run takes the earlier review as it was when it was chosen: what a person adjusts or posts of it while the run is under way is not in the new review', async t => {
  for (const [typed, status] of [['--exclude F-1 --severity F-2=low', 'PREVIEW'], ['--publish', 'POSTED']]) {
    const { f, state } = await sinceFixture(t), R = reviewId(await f.command());
    state.later = 'none';
    const { ended } = await heldSince(t, f);
    assert.match(await f.command('pr-comment', typed), new RegExp(`\\] ${status}; source review=${R}\\n`));
    const receipt = await ended();
    assert.match(receipt, COMPLETE);
    const N = await savedReview(f, reviewId(receipt)), earlier = await savedReview(f, R);
    // The earlier review has what the person did, and the new one, which builds on it, was made without.
    assert.deepEqual([earlier.adjustments?.excluded ?? null, earlier.publication.length > 0], status === 'PREVIEW' ? [['F-1'], false] : [null, true]);
    assert.equal(N.method.since.review, R);
    assert.deepEqual([N.adjustments ?? null, N.method.since.comments], [null, []], `The run must work from the copy it took when it chose the review, before /pr-comment ${typed}.`);
  }
});

test('a --since run shares no object with the earlier review it builds on: a change inside that review\'s record does not reach the run, and the run writes nothing into it', async t => {
  const first = await sinceFixture(t), R = reviewId(await first.f.command());
  assert.match(await first.f.command('pr-comment', '--exclude F-1'), new RegExp(`\\] PREVIEW; source review=${R}\\n`));
  await first.f.cleanup();
  // A new process reads the review from the disk; the test holds the very objects it goes on with.
  const parse = JSON.parse, held = [], read = [];
  t.mock.method(JSON, 'parse', (...args) => {
    const value = parse(...args);
    if (value?.id === R && value.final && value.snapshot) { held.push(value); read.push(structuredClone(value)); }
    return value;
  });
  const f = await fixture(t, { directory: first.f.directory, azure: first.f.azure, answer: laterReviewers({ later: 'none' }) }), { ended } = await heldSince(t, f);
  assert.ok(held.length > 0, 'The process read the record of the earlier review.');
  assert.deepEqual(held, read, 'Choosing the earlier review must write nothing into it.');
  for (const review of held) {
    for (const row of review.final.dispositions) row.finding.summary = 'Changed meanwhile';
    for (const pass of review.final.fileCoverage.passes) pass.files.length = 0;
    review.final.coverageSummary.complete = false;
    review.adjustments.excluded.push('F-2');
    review.method.requested.push('fixture/later');
    review.snapshot.head = '7'.repeat(40);
    review.snapshot.files.length = review.snapshot.changes.length = 0;
  }
  const changed = structuredClone(held), receipt = await ended();
  assert.match(receipt, COMPLETE, 'The run must go on from its own copy of the earlier review.');
  const N = await savedReview(f, reviewId(receipt));
  assert.deepEqual([N.method.since.review, N.method.since.commit, N.method.since.files], [R, 'b'.repeat(40), { reviewed: 1, carried: 1 }], 'The run must go by its own copy of the commit, the files and the coverage.');
  assert.deepEqual(N.final.dispositions.map(row => [row.id, row.finding.summary]), [['F-1', defect()], ['F-2', defect(2)]], 'The run must carry its own copy of the findings.');
  assert.deepEqual(N.adjustments, { excluded: ['F-1'], severity: {}, carried: R, changes: [] }, 'The run must carry its own copy of the adjustments.');
  assert.deepEqual(held.slice(0, changed.length), changed, 'The run must write nothing into the earlier review.');
});

test('the comments of a --since review are planned around those the earlier review posted: such a finding goes to no planner, a new one on its line takes another marker, and only what is new is posted', async t => {
  const state = {};
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'], answer: laterReviewers(state) });
  // Both findings of R stand on the first line of A.java, and so do their comments: the first and the second there.
  const { R, earlier, m0, m1, t0, t1 } = await postedReview(f), X = f.azure.state.head;
  assert.equal(f.azure.state.threads.length, 3);
  assert.deepEqual(earlier.plan.comments.map(c => [c.findingId, c.marker]), [['F-1', m0], ['F-2', m1]]);
  // A push changes the second line of A.java: the file is reviewed again, and the line of the two findings is as it was.
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  state.later = true;
  const receipt = await f.command('pr-review', `${f.azure.prUrl()} --since`);
  assert.match(receipt, COMPLETE);
  const N = reviewId(receipt);
  let saved = await savedReview(f, N);
  assert.deepEqual(saved.final.dispositions.map(row => [row.id, row.finding.location, Boolean(row.carried)]), [['F-1', 'head:/src/A.java:1', true], ['F-2', 'head:/src/A.java:1', true],
    ['F-3', 'head:/src/A.java:1', false], ['F-4', 'head:/src/A.java:1', false]]);
  // The review was given the rows of R's publication record: each comment's marker, its thread and its finding.
  assert.deepEqual(byMarker(saved.method.since.comments), byMarker([{ marker: m0, thread: t0, findings: ['F-1'] }, { marker: m1, thread: t1, findings: ['F-2'] }]));

  // The preview: the runtime skips the two carried findings for the threads the rows name, and the planner is
  // given the two new ones alone.
  const prompts = f.prompts().length, from = f.notices.length;
  const preview = await f.command('pr-comment', '');
  const run = reviewId(preview);
  assert.match(preview, new RegExp(`^\\[AZPR ${run}\\] PREVIEW; source review=${N}\\n`));
  assert.deepEqual(plannedSince(f, prompts).map(packet => [packet.commentWork.kind, packet.findings.map(finding => finding.id)]), [['plan', ['F-3', 'F-4']]]);
  assert.ok(f.notices.slice(from).some(n => n.text === `[AZPR ${run}] PROGRESS — Planning comments: 2 finding(s) have their comment on the PR and are not planned again.`), f.notices.slice(from).map(n => n.text.slice(0, 160)).join('\n'));
  assert.match(preview, /\nInline comments prepared: 2\n/);
  assert.ok(preview.includes(`\nSkipped findings:\n${skippedOnPr('F-1', t0)}\n${skippedOnPr('F-2', t1)}\n`), preview);
  // The summary lists all four findings and says which were reported new since the commit R reviewed.
  assert.ok(preview.includes(`\n\nReviewed source commit: \`${SINCE_HEAD.slice(0, 12)}\`\n\nReported new since the review of \`${X.slice(0, 12)}\`: F-3, F-4\n\n`), preview);
  // The new findings stand on the line the two posted comments quote: their comments are the third and the fourth
  // there. Occupied: 0 and 1 by the rows, 2 and 3 by the plan.
  saved = await savedReview(f, N);
  const [m2, m3] = [lineOne(saved, 2), lineOne(saved, 3)];
  assert.deepEqual(saved.plan.comments.map(c => [c.findingId, c.marker]), [['F-3', m2], ['F-4', m3]]);
  assert.deepEqual(saved.plan.skipped.map(skip => [skip.findingId, skip.cause, skip.threadId]), [['F-1', 'existing-thread', t0], ['F-2', 'existing-thread', t1]]);

  // Posting: the two new comments and N's summary. What R posted has the one thread it had.
  const before = new Set(f.azure.state.threads.map(thread => thread.id));
  const posted = await f.command('pr-comment', '--publish');
  assert.match(posted, new RegExp(`\\] POSTED; source review=${N}\\n`));
  assert.equal(f.azure.state.threads.length, 6);
  assert.deepEqual([holding(f, m0), holding(f, m1)], [[t0], [t1]]);
  saved = await savedReview(f, N);
  const ledger = new Map(saved.publication);
  for (const item of saved.plan.comments) {
    const [thread] = holding(f, item.marker), row = ledger.get(item.marker);
    assert.deepEqual([row.state, row.findingId, row.threadId, before.has(thread)], ['VERIFIED', item.findingId, thread, false]);
    assert.equal(f.azure.state.threads.find(entry => entry.id === thread).comments[0].content, item.content);
  }
  const summary = f.azure.state.threads.find(thread => thread.id === ledger.get(saved.plan.summary.marker).threadId).comments[0].content;
  assert.equal(summary, saved.plan.summary.content);
  assert.ok(!before.has(ledger.get(saved.plan.summary.marker).threadId), 'One summary for each review: this one is new.');

  // Planned again, the review's own record of what it posted is not asked: the same findings are skipped, the
  // planner is given the same two, and the plan is the one before. Posting it sends nothing.
  const again = f.prompts().length, plan = saved.plan;
  assert.match(await f.command('pr-comment', ''), new RegExp(`\\] PREVIEW; source review=${N}\\n`));
  assert.deepEqual(plannedSince(f, again).map(packet => packet.findings.map(finding => finding.id)), [['F-3', 'F-4']]);
  saved = await savedReview(f, N);
  assert.deepEqual(saved.plan, plan);
  const creates = f.azure.callsTo('createThread').length;
  assert.match(await f.command('pr-comment', '--publish'), /Publication \(ALREADY_PRESENT=3\)/);
  assert.deepEqual([f.azure.callsTo('createThread').length, f.azure.state.threads.length], [creates, 6]);
});

test('a --since review that carries a person\'s adjustments: without a step its receipt offers the preview; a preview is planned with them; publication is not attempted, and the preview waits for a person', async t => {
  // R holds F-1 and F-2 on the first line of A.java. A person leaves F-1 out and lowers F-2, on R; nothing of R is
  // posted. A push changes another line of the file, and N carries both findings and the adjustments.
  const carrying = async (flag, { settings, later = true } = {}) => {
    const { f, state, url } = await sinceFixture(t, settings ? { settings } : {});
    const first = await f.command(), R = reviewId(first);
    if (settings) await commentStep(f, first);
    assert.match(await f.command('pr-comment', '--exclude F-1 --severity F-2=low'), /\] PREVIEW; source review=/);
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    state.later = later;
    const receipt = await f.command('pr-review', `${url} --since${flag}`);
    assert.match(receipt, COMPLETE);
    return { f, R, N: reviewId(receipt), receipt };
  };
  const findings = [{ id: 'F-1', severity: 'high', excluded: true, summary: defect(1) }, { id: 'F-2', severity: 'low', original: 'high', summary: defect(2) },
    { id: 'F-3', severity: 'high', summary: 'Later defect (pass 1)' }, { id: 'F-4', severity: 'high', summary: 'Later defect (pass 2)' }];
  const carried = R => `Adjustments carried from review ${R} (not stated on the PR):\n- Excluded from publication: F-1\n- F-2: severity high → low\n\n`;
  // What the receipt and the report give as examples keeps what was carried, as each list replaces the saved one, and adds one finding.
  // Neither names F-2, whose level the person changed, as one more: typed one after the other they take nothing back.
  const commands = commandList('/pr-comment --exclude F-1,F-3', '/pr-comment --severity F-2=low,F-4=low');
  const index = '\n\nhigh: 2 · medium: 0 · low: 1\n\n| Severity | Summary | Location |\n| --- | --- | --- |\n| 🔴 high | F-3 — Later defect (pass 1) | head:/src/A.java:1 |\n| 🔴 high | F-4 — Later defect (pass 2) | head:/src/A.java:1 |\n' +
    '| 🔵 low | F-2 — Fixture defect (pass 2, shard 1/1) | head:/src/A.java:1 |\n\nReviewed source commit: `eeeeeeeeeeee`\n\nReported new since the review of `bbbbbbbbbbbb`: F-3, F-4\n\n';
  const steps = (N, typed) => nextSteps(N, '/pr-comment --publish                   post this preview as the PAT owner (safe to repeat)', '/pr-comment --exclude F-1,F-3           leave F-3 out as well, then read the new preview',
    '/pr-comment --severity F-2=low,F-4=low  publish F-4 as low, then read the new preview', '/pr-comment --reset                     undo your adjustments, then read the new preview', '/pr-comment --show                      show this preview again (no model)',
    `${typed.padEnd(38)}  ${NEXT_ROUND}`);
  // What is in the way as those findings are adjusted: the one left out and the lowered one are not.
  const standing = 'cannot be wrapped up yet; round 2; commit eeeeeeeeeeee. In the way: 2 high (F-3, F-4). Not in the way: 1 low (F-2); 1 left out by a person (F-1).';
  // The preview a comment run made of such an N: the document says where the adjustments are from, lists the
  // findings as adjusted and names what is new, and the receipt offers the preview's steps, publication among them.
  // The next round takes the option typed for this review, and the panel's command says what the setting says where
  // none was typed.
  const previewed = async ({ f, R, N }, step, head, typed = '', sent = typed || '--no-comment') => {
    const parts = receiptParts(step.receipt);
    assert.equal(parts.head, head);
    assert.equal(parts.note, standing);
    assert.ok(parts.document.startsWith(`${carried(R)}🤖 AI-generated review; not human review or approval.`), parts.document);
    assert.ok(parts.document.includes(index), parts.document);
    assert.ok(parts.document.includes('\n\nInline comments prepared: 2\n\n### F-3 — `/src/A.java:1-1`\n') && parts.document.includes('\n\n### F-4 — `/src/A.java:1-1`\n') && parts.document.includes('\n\nSkipped findings:\n- F-2: Low severity.\n\n'), parts.document);
    assert.equal(parts.tail, steps(N, `/pr-review --since${typed ? ` ${typed}` : ''}`));
    assert.deepEqual(nextIn(f, step.receipt), offer(N, { plan: false, publish: true, posts: 3, adjust: true, again: roundSent(sent), findings }));
    assert.deepEqual(panelOf(f), [step.run, 'PREVIEW', ['Post 3 comments…', 'Adjust findings…', 'Reset adjustments…', 'Review new commits…']]);
    assert.equal(parts.document, `${await shownPreview(f, N)}\n\nNothing was posted. To post this exact preview: /pr-comment ${N} --publish`);
    assert.equal(f.azure.callsTo('createThread').length, 0, 'Nothing was written to the PR.');
  };

  // No step follows (afterReview: none here). The receipt and the report say, where they list the comment
  // commands, that the comments are previewed first; the receipt offers that preview and the findings to adjust,
  // as they are adjusted, and no publication.
  {
    const made = await carrying(''), { f, R, N, receipt } = made;
    const report = f.notices.find(notice => notice.sessionID === reportSession(receipt) && notice.text.startsWith(`# AZPR ${N} `)).text;
    for (const text of [receipt, report]) assert.equal(commentCommands(text), `${commands}\n\n${carriesAdjustments(R)}`);
    await sleep(100);
    assert.equal(f.notices.filter(notice => notice.sessionID === 'ordinary').at(-1).text, receipt, 'No step follows the receipt.');
    assert.deepEqual(nextIn(f, receipt), offer(N, { plan: true, publish: false, posts: 0, adjust: true, again: roundSent('--no-comment'), findings }));
    assert.deepEqual(panelOf(f), [N, 'COMPLETE', ['Preview comments', 'Adjust findings…', 'Reset adjustments…', 'Review new commits…']]);
    assert.ok(receipt.includes(`\nWrap-up notice: ${standing} `), receipt);
    // The step the panel offers plans the preview with the adjustments. A person posts it, and the PR gets what
    // they leave: a summary without F-1 that lists F-2 as low, and the comments of the two new findings.
    const plan = planCommand(panelAt(f).next);
    assert.match(plan.text, new RegExp(`^${N} --seen [a-f0-9]{12}$`));
    const preview = await f.command(plan.name, plan.text), run = reviewId(preview);
    await previewed(made, { receipt: preview, run }, stepHead(run, 'PREVIEW', N));
    assert.match(await f.command('pr-comment', '--publish'), new RegExp(`\\] POSTED; source review=${N}\\n`));
    const saved = await savedReview(f, N);
    assert.deepEqual(saved.plan.comments.map(c => c.findingId), ['F-3', 'F-4']);
    assert.deepEqual(f.azure.state.threads.map(thread => thread.comments[0].content).sort(), [saved.plan.summary.content, ...saved.plan.comments.map(c => c.content)].sort());
    assert.ok(f.azure.state.threads.every(thread => !thread.comments[0].content.includes('F-1')), 'The finding a person left out is nowhere on the PR.');
  }

  // The commands that the receipt gives as examples are taken as they are printed, one after the other and in either
  // order, each time on a review of its own: what was carried stays, one finding more is left out and one is lowered.
  for (const order of [[0, 1], [1, 0]]) {
    const { f, N, receipt } = await carrying('');
    const typed = [...commentCommands(receipt).matchAll(/`\/pr-comment (--(?:exclude|severity) [^`]+)`/g)].map(match => match[1]);
    assert.equal(typed.length, 2);
    for (const index of order) {
      const preview = await f.command('pr-comment', typed[index]);
      assert.ok(preview.includes(`] PREVIEW; source review=${N}\n`) && preview.includes(`\nAdjusted by a person: ${['excluded F-3', 'F-4 severity high → low'][index]}. `), preview);
    }
    const { excluded, severity } = (await savedReview(f, N)).adjustments;
    assert.deepEqual([excluded, severity], [['F-1', 'F-3'], { 'F-2': 'low', 'F-4': 'low' }]);
  }

  // A preview, by the flag or by the setting. It is planned with the adjustments, in a run of its own.
  for (const [flag, source, settings] of [[' --preview', '--preview'], ['', 'afterReview.review: preview', s => { s.afterReview.review = 'preview'; }]]) {
    const made = await carrying(flag, { settings }), { f, R, N, receipt } = made;
    assert.equal(commentCommands(receipt), `**Automatic preview** (\`${source}\`): AZPR now plans a comment preview as a separate command with its own receipt; nothing is posted. A review without findings to comment on gets no preview.\n\n${commands}\n\n${carriesAdjustments(R)}`);
    assert.ok(offersNothing(f, receipt), 'The preview that follows is what happens next.');
    const step = await commentStep(f, receipt);
    assert.equal(step.started, stepStarted(step.run, N, 'preview', source));
    await previewed(made, step, stepHead(step.run, 'PREVIEW', N, source), flag.trim(), '--preview');
  }

  // Publication. It is not attempted: the step plans the preview and posts nothing, and its receipt says
  // why the preview waits and names the command that posts it.
  {
    const made = await carrying(' --publish'), { f, R, N, receipt } = made;
    assert.equal(commentCommands(receipt), `**Automatic publication** (\`--publish\`): this review carries a person's adjustments from review ${R}, so nothing is posted automatically. AZPR now plans a comment preview with them, as a separate command with its own receipt; posting that preview is a person's.\n\n${commands}\n\n${carriesAdjustments(R)}`);
    assert.ok(offersNothing(f, receipt));
    const step = await commentStep(f, receipt);
    assert.equal(step.started, stepStarted(step.run, N, 'publication', '--publish'));
    await previewed(made, step, `${stepHead(step.run, 'PREVIEW', N, '--publish')}${notAttempted(N, R)} After reading the preview, post it with /pr-comment ${N} --publish\n`, '--publish');
    // A person posts it, with the step the panel offers: the summary and the two new comments.
    const publish = publishCommand(panelAt(f).next);
    assert.match(await f.command(publish.name, publish.text), new RegExp(`\\] POSTED; source review=${N}\\n`));
    assert.equal(f.azure.state.threads.length, 3);
  }

  // A step that is stopped while its preview is being saved ends CANCELLED: the action had its preview, and the
  // receipt's own lines name no publication that was not attempted and no command that posts. What it encloses is
  // the preview as the action returned it, its last sentence with it, as for a /pr-comment command stopped there.
  {
    const hold = holdOnce();
    const { f, state, url } = await sinceFixture(t, { during({ role }) { if (state.later && ROLES[role].format === 'comment-plan') hold.armed = true; }, reviewSaveHook: hold.hook });
    const R = reviewId(await f.command());
    assert.match(await f.command('pr-comment', '--exclude F-1 --severity F-2=low'), /\] PREVIEW; source review=/);
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    state.later = true;
    const receipt = await f.command('pr-review', `${url} --since --publish`), N = reviewId(receipt);
    // The step planned its preview and saves it now: the first save after its planner ran.
    await within(hold.waiting, 10000);
    const started = f.notices.findLast(notice => /\] STARTED \/pr-comment /.test(notice.text)).text, run = reviewId(started);
    assert.equal(started, stepStarted(run, N, 'publication', '--publish'));
    assert.match(await f.command('pr-stop', run), /cancellation requested/);
    hold.release();
    const stopped = (await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${run}] `) && RECEIPT.test(notice.text)))).text;
    assert.ok(stopped.startsWith(`[AZPR ${run}] CANCELLED; source review=${N}\nActed on ${describedAs(N)}.\nStarted automatically after review ${N} completed (--publish).\n`), stopped);
    const cut = receiptParts(stopped);
    assert.doesNotMatch(cut.head, /Automatic publication|\/pr-comment/, 'The lines of a stopped step say nothing of a publication, attempted or not, and name no command.');
    assert.ok(!stopped.includes(notAttempted(N, R)));
    assert.ok(cut.document.endsWith(`\n\nNothing was posted. To post this exact preview: /pr-comment ${N} --publish`), cut.document);
    assert.equal(cut.tail, GRANTS_REVOKED, 'No step is offered.');
    assert.equal(f.azure.callsTo('createThread').length, 0);
  }

  // The same stop where the step found nothing new to post (every finding is low, so the plan holds no inline
  // comment). Its receipt says what the step found and names no command: only the receipt that is held to its preview, the one of
  // the status NOTHING_TO_POST, names the command that posts the summary.
  {
    // The first save of a review after the step said that it started: the step saves the plan it made.
    let f;
    const hold = holdOnce(() => f?.notices.some(notice => /\] STARTED \/pr-comment /.test(notice.text)));
    hold.armed = true;
    const made = await sinceFixture(t, { reviewers: ratedAs(() => 'low'), reviewSaveHook: hold.hook });
    f = made.f;
    const R = reviewId(await f.command());
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    made.state.later = 'none';
    const N = reviewId(await f.command('pr-review', `${made.url} --since --publish`));
    await within(hold.waiting, 10000);
    const run = reviewId(f.notices.findLast(notice => /\] STARTED \/pr-comment /.test(notice.text)).text);
    assert.match(await f.command('pr-stop', run), /cancellation requested/);
    hold.release();
    const stopped = receiptParts((await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${run}] `) && RECEIPT.test(notice.text)))).text);
    assert.ok(stopped.head.startsWith(`${stepHead(run, 'CANCELLED', N, '--publish')}Automatic publication found nothing new to post: no finding was reported new since review ${R} of bbbbbbbbbbbb, and the plan holds no inline comment. The plan is saved.\nReason: `), stopped.head);
    assert.doesNotMatch(stopped.head, /\/pr-comment/, 'A stopped step names no command that posts.');
    assert.ok(stopped.document.includes('\n\nNothing was reported new since the review of `bbbbbbbbbbbb`.\n\n') && !stopped.document.includes('/pr-comment'), stopped.document);
    assert.equal(stopped.tail, GRANTS_REVOKED);
    assert.equal(f.azure.callsTo('createThread').length, 0);
  }

  // The same where the adjustments leave one low finding and nothing is new. An automatic publication would find
  // nothing new to post; none is attempted, so that is not asked, and the preview waits like any other.
  {
    const { f, R, N, receipt } = await carrying(' --publish', { later: 'none' });
    const step = await commentStep(f, receipt), parts = receiptParts(step.receipt);
    assert.equal(parts.head, `${stepHead(step.run, 'PREVIEW', N, '--publish')}${notAttempted(N, R)} After reading the preview, post it with /pr-comment ${N} --publish\n`);
    assert.ok(parts.document.startsWith(`${carried(R)}🤖 AI-generated review; not human review or approval.`), parts.document);
    assert.ok(parts.document.includes('\n\nhigh: 0 · medium: 0 · low: 1\n\n| Severity | Summary | Location |\n| --- | --- | --- |\n| 🔵 low | F-2 — Fixture defect (pass 2, shard 1/1) | head:/src/A.java:1 |\n\nReviewed source commit: `eeeeeeeeeeee`\n\nNothing was reported new since the review of `bbbbbbbbbbbb`.\n\n'), parts.document);
    assert.ok(parts.document.endsWith(`\n\nInline comments prepared: 0\n\nNo inline comments are proposed.\n\nSkipped findings:\n- F-2: Low severity.\n\nNothing was posted. To post this exact preview: /pr-comment ${N} --publish`), parts.document);
    assert.equal(parts.tail, nextSteps(N, '/pr-comment --publish              post this preview as the PAT owner (safe to repeat)', '/pr-comment --exclude F-1,F-2      leave F-2 out as well; nothing is left to post then',
      '/pr-comment --severity F-2=medium  publish F-2 as medium, then read the new preview', '/pr-comment --reset                undo your adjustments, then read the new preview', '/pr-comment --show                 show this preview again (no model)',
      `/pr-review --since --publish       ${NEXT_ROUND}`));
    assert.equal(parts.note, 'can be wrapped up; round 2; commit eeeeeeeeeeee. In the way: nothing. Not in the way: 1 low (F-2); 1 left out by a person (F-1).');
    assert.deepEqual(nextIn(f, step.receipt), offer(N, { plan: false, publish: true, posts: 1, adjust: true, again: roundSent('--publish'), findings: findings.slice(0, 2) }));
    assert.deepEqual(panelOf(f), [step.run, 'PREVIEW', ['Post 1 comment…', 'Adjust findings…', 'Reset adjustments…', 'Review new commits…']]);
    assert.doesNotMatch(step.receipt, /nothing new to post/);
    assert.equal(f.azure.callsTo('createThread').length, 0);
  }
});

test('a --since review whose record never reached the disk does not say that its carried adjustments are saved, and a step that found another command\'s plan says nothing of that plan\'s save', async t => {
  const reviews = f => join(f.stateDirectory, 'reviews');
  {
    // R is adjusted and saved. The store becomes read-only while N is reviewed: N has no copy on disk, and the
    // preview its step plans cannot be saved either.
    let lock = null, at = 'initial';
    const { f, state, url } = await sinceFixture(t, { async during({ role }) { if (lock && state.later && ROLES[role].format === at) { await chmod(lock, 0o500); lock = null; } } });
    t.after(() => chmod(reviews(f), 0o700).catch(() => {}));
    const R = reviewId(await f.command());
    assert.match(await f.command('pr-comment', '--exclude F-1 --severity F-2=low'), /\] PREVIEW; source review=/);
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    state.later = true;
    lock = reviews(f);
    const receipt = await f.command('pr-review', `${url} --since --preview`), N = reviewId(receipt);
    assert.match(receipt, COMPLETE);
    const step = await commentStep(f, receipt);
    assert.match(step.receipt, new RegExp(`^\\[AZPR ${step.run}\\] INCOMPLETE; source review=${N}\\n`));
    assert.match(step.receipt, new RegExp(`The new preview of review ${N} could not be saved \\(.+\\); it was dropped, so nothing can be posted from it\\.`));
    assert.doesNotMatch(step.receipt, /The adjustments are saved/, `Only review ${R} has them on disk.`);
    assert.match(step.receipt, new RegExp(`\\nThe review is kept\\. Fix the cause, then run /pr-comment ${N} again; comments that already exist are skipped\\.\\n`));
    await chmod(reviews(f), 0o700);
    // Once the review is on disk (the next command saves it), a preview that cannot be saved says so again.
    assert.match(await f.command('pr-comment', `${N} --show`), /has no saved preview/);
    const adjustments = (await savedReview(f, N)).adjustments;
    assert.deepEqual([adjustments.excluded, adjustments.severity, adjustments.carried], [['F-1'], { 'F-2': 'low' }, R]);
    at = 'comment-plan';
    lock = reviews(f);
    const again = await f.command('pr-comment', N);
    assert.match(again, new RegExp(`The new preview of review ${N} could not be saved \\(.+\\); it was dropped, so nothing can be posted from it\\.`));
    assert.match(again, new RegExp(`The adjustments are saved\\. Fix the cause, then run /pr-comment ${N} to plan the preview again\\.`));
    await chmod(reviews(f), 0o700);
  }
  {
    // Every finding is low and nothing is new, so the step of N will find nothing new to post. While N's sessions are
    // cleaned up, a person previews N, and that preview cannot be saved: it stays in this process. The step takes
    // it as the plan there is, and says nothing of a save it did not make.
    const hold = holdOnce();
    const { f, state, url } = await sinceFixture(t, { settings: s => { s.debug.enabled = false; }, remove: hold.hook, reviewers: ratedAs(() => 'low') });
    t.after(() => chmod(reviews(f), 0o700).catch(() => {}));
    const R = reviewId(await f.command());
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    state.later = 'none';
    hold.armed = true;
    const from = f.notices.length;
    await f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: `${url} --since --publish` }, delivery: 'steer' });
    await within(hold.waiting, 15000);
    const N = reviewId(f.notices.slice(from).find(notice => /\] STARTED \/pr-review /.test(notice.text)).text);
    await chmod(reviews(f), 0o500);
    const preview = await f.command('pr-comment', N);
    assert.match(preview, new RegExp(`\\] PREVIEW; source review=${N}\\n`));
    assert.match(preview, /could not be saved/, 'The person is told that this preview is not on disk.');
    hold.release();
    const receipt = (await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${N}] COMPLETE`)))).text;
    const step = await commentStep(f, receipt);
    const head = receiptParts(step.receipt).head;
    assert.ok(head.startsWith(`${stepHead(step.run, 'NOTHING_TO_POST', N, '--publish')}Automatic publication found nothing new to post: no finding was reported new since review ${R} of bbbbbbbbbbbb, and the plan holds no inline comment. /pr-comment ${N} --publish posts its summary all the same.\n`), head);
    assert.doesNotMatch(step.receipt, /The plan is saved/, 'The step made no plan, and the one it found is not on disk.');
    await chmod(reviews(f), 0o700);
    assert.equal((await savedReview(f, N)).plan ?? null, null, 'The record on disk holds no plan.');
  }
});

test('a --since review with no finding to publish gets the notice of a skipped step and no comment run; one whose carried adjustments exclude every finding ends NOTHING_TO_POST and names --reset', async t => {
  // The push corrects both findings of R, and nothing is reported new.
  {
    const { f, state, url } = await sinceFixture(t);
    const R = reviewId(await f.command());
    f.azure.push({ head: SINCE_HEAD, sources: FIRST_LINE });
    Object.assign(state, { later: 'none', checks: { 'F-1': CORRECTED, 'F-2': CORRECTED } });
    const prompts = f.prompts().length;
    const receipt = await f.command('pr-review', `${url} --since --publish`), N = reviewId(receipt);
    assert.ok(receipt.includes(`\nSince notice: this review builds on review ${R} (bbbbbbbbbbbb → eeeeeeeeeeee): 1 file(s) reviewed now, 1 carried; earlier findings: 0 still there, 0 partly fixed, 0 cannot tell, 2 fixed; new findings: 0.\n`), receipt);
    // No finding is left, so there is none to adjust, and no row says how.
    assert.equal(commentCommands(receipt), `${AUTOMATIC_PUBLICATION}\n\n${commandList()}`);
    // The one notice under the review's ID is the run's last word in the conversation: no comment run started,
    // no planner was asked and nothing was written.
    const step = await commentStep(f, receipt);
    assert.deepEqual(step, { skipped: `[AZPR ${N}] Automatic publication skipped: the review has no findings to comment on, so nothing was planned or posted and no model was used. /pr-comment ${N} still previews a summary-only comment.` });
    await sleep(50);
    assert.equal(f.notices.filter(notice => notice.sessionID === 'ordinary').at(-1).text, step.skipped);
    assert.ok(!f.notices.some(notice => /\] STARTED \/pr-comment /.test(notice.text)));
    assert.deepEqual(plannedSince(f, prompts), []);
    assert.equal(f.azure.state.threads.length, 0);
    // The review's receipt offers what the notice names: the preview of a summary alone.
    assert.deepEqual(nextIn(f, receipt), offer(N, { plan: true, publish: false, posts: 0, adjust: true, again: roundSent('--publish'), findings: [] }));
    assert.deepEqual(panelOf(f), [N, 'COMPLETE', ['Preview comments', 'Review new commits…']]);
    // Nothing is in the way any more, and what is next is another push.
    assert.ok(receipt.includes('\nWrap-up notice: can be wrapped up; round 2; commit eeeeeeeeeeee. In the way: nothing. Not in the way: nothing. After another push, run /pr-review --since --publish in this conversation.\n'), receipt);
  }

  // A person left both findings of R out; N carries both, and the exclusions with them, and nothing is new.
  const { f, state, url } = await sinceFixture(t);
  const R = reviewId(await f.command());
  assert.match(await f.command('pr-comment', '--exclude F-1,F-2'), /\] NOTHING_TO_POST; source review=/);
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  state.later = 'none';
  const prompts = f.prompts().length;
  const receipt = await f.command('pr-review', `${url} --since --publish`), N = reviewId(receipt);
  // The step runs as for any review whose findings are all excluded: an empty plan is saved and no model is asked.
  // Its receipt says where the adjustments are from and names the command that lifts them.
  const step = await commentStep(f, receipt), parts = receiptParts(step.receipt);
  assert.equal(step.started, stepStarted(step.run, N, 'publication', '--publish'));
  assert.equal(parts.head, stepHead(step.run, 'NOTHING_TO_POST', N, '--publish'));
  assert.equal(parts.document, `Adjustments carried from review ${R} (not stated on the PR):\n- Excluded from publication: F-1, F-2\n\n\n\nInline comments prepared: 0\n\nNo inline comments are proposed.\n\nSkipped findings:\n- None.\n\n` +
    `The adjustments carried from review ${R} exclude every finding of review ${N}, so nothing will be posted. /pr-comment ${N} --reset lifts them.`);
  assert.equal(parts.tail, GRANTS_REVOKED);
  // A person left both out, so nothing is in the way; the next round is what the receipt names and offers.
  assert.equal(parts.note, 'can be wrapped up; round 2; commit eeeeeeeeeeee. In the way: nothing. Not in the way: 2 left out by a person (F-1, F-2).');
  assert.equal(parts.round, nextRound('/pr-review --since --publish'));
  assert.deepEqual(plannedSince(f, prompts), []);
  assert.deepEqual((await savedReview(f, N)).plan, { summary: null, comments: [], skipped: [] });
  assert.equal(f.azure.state.threads.length, 0);
  assert.equal(offersRound(f, step.receipt), roundSent('--publish'));
  assert.deepEqual(panelOf(f), [step.run, 'NOTHING_TO_POST', ['Review new commits…']]);
  // The command it names lifts them: both findings are planned, and the adjustments are no longer carried ones.
  const reset = await f.command('pr-comment', '--reset'), lifted = receiptParts(reset);
  assert.equal(lifted.head, `${stepHead(reviewId(reset), 'PREVIEW', N)}Adjusted by a person: restored F-1; restored F-2. The comments were planned again, so their wording may differ: read the whole preview before publishing.\n`);
  assert.ok(lifted.document.startsWith('🤖 AI-generated review; not human review or approval.') && lifted.document.includes('\n\nInline comments prepared: 2\n\n'), lifted.document);
  const adjustments = (await savedReview(f, N)).adjustments;
  assert.deepEqual([adjustments.excluded, adjustments.severity, Object.hasOwn(adjustments, 'carried'), adjustments.changes.length], [[], {}, false, 1]);
  // Excluded again by a command on N itself, the receipt says what it says of any review.
  const excluded = receiptParts(await f.command('pr-comment', '--exclude F-1,F-2'));
  assert.ok(excluded.document.startsWith('Adjusted by a person after the preview (not stated on the PR):\n- Excluded from publication: F-1, F-2\n\n'), excluded.document);
  assert.ok(excluded.document.endsWith(`\n\nA person excluded every finding of review ${N}, so nothing will be posted. /pr-comment ${N} --exclude none restores them.`), excluded.document);
  assert.equal(f.azure.state.threads.length, 0);
});

test('a --since review that no person adjusted is posted by itself under --publish: what the earlier review posted keeps its one thread, what is new opens threads that were not there, and a push that brought nothing posts nothing', async t => {
  // The usual setting previews. R's preview is posted by a person: its two comments and its summary.
  const { f, state, url } = await sinceFixture(t, { settings: s => { s.afterReview.review = 'preview'; } });
  const first = await f.command(), R = reviewId(first), X = f.azure.state.head;
  await commentStep(f, first);
  assert.match(await f.command('pr-comment', '--publish'), new RegExp(`\\] POSTED; source review=${R}\\n`));
  assert.equal(f.azure.state.threads.length, 3);
  const earlier = await savedReview(f, R);
  const [m0, m1] = [lineOne(earlier, 0), lineOne(earlier, 1)], [t0] = holding(f, m0), [t1] = holding(f, m1);

  // A push, and one new finding on the line of the two posted comments; the command says --publish.
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  state.later = 'one';
  let before = new Set(f.azure.state.threads.map(thread => thread.id)), prompts = f.prompts().length;
  const receipt = await f.command('pr-review', `${url} --since --publish`), N = reviewId(receipt);
  assert.equal(commentCommands(receipt), `${AUTOMATIC_PUBLICATION}\n\n${commandList('/pr-comment --exclude F-1,F-2', '/pr-comment --severity F-3=low')}`);
  assert.ok(offersNothing(f, receipt));
  let step = await commentStep(f, receipt), parts = receiptParts(step.receipt);
  assert.equal(step.started, stepStarted(step.run, N, 'publication', '--publish'));
  assert.equal(parts.head, stepHead(step.run, 'POSTED', N, '--publish'));
  // The planner was given the new finding alone, and its comment is the third on that line.
  assert.deepEqual(plannedSince(f, prompts).map(packet => [packet.commentWork.kind, packet.findings.map(finding => finding.id)]), [['plan', ['F-3']]]);
  let saved = await savedReview(f, N), ledger = new Map(saved.publication);
  const m2 = lineOne(saved, 2);
  assert.deepEqual(saved.plan.comments.map(c => [c.findingId, c.marker]), [['F-3', m2]]);
  // On the PR: R's three threads as they were, and two that were not there. One holds the new finding's comment,
  // with the text of N's item, and is the thread N's record names for it; the other holds N's summary, which names
  // the commit R reviewed and the finding reported new since.
  assert.equal(f.azure.state.threads.length, 5);
  assert.deepEqual([holding(f, m0), holding(f, m1)], [[t0], [t1]]);
  const [t2] = holding(f, m2), summary = ledger.get(saved.plan.summary.marker).threadId;
  assert.ok(!before.has(t2) && !before.has(summary) && summary !== t2, 'Both threads are new.');
  assert.deepEqual([ledger.get(m2).state, ledger.get(m2).findingId, ledger.get(m2).threadId], ['VERIFIED', 'F-3', t2]);
  assert.equal(threadText(f, t2), saved.plan.comments[0].content);
  assert.equal(threadText(f, summary), saved.plan.summary.content);
  // Each says how the review's findings were produced: in this review, or in the earlier one it builds on.
  assert.ok(threadText(f, t2).endsWith(`\n\n---\n${SINCE_DISCLOSURE} Models: \`fixture/review-a\`, \`fixture/review-b\`\n\n${m2}`), threadText(f, t2));
  assert.ok(threadText(f, summary).startsWith(`🤖 ${SINCE_DISCLOSURE} Models: \`fixture/review-a\`, \`fixture/review-b\`\n\n## PR Review Summary\n\n`), threadText(f, summary));
  assert.ok(saved.plan.summary.content.includes(`\n\nReviewed source commit: \`${SINCE_HEAD.slice(0, 12)}\`\n\nReported new since the review of \`${X.slice(0, 12)}\`: F-3\n\n`), saved.plan.summary.content);
  // The receipt's document: the preview, what the runtime skipped, and what was posted.
  assert.ok(parts.document.includes(`\n\nInline comments prepared: 1\n\n### F-3 — \`/src/A.java:1-1\`\n`), parts.document);
  assert.ok(parts.document.includes(`\n\nSkipped findings:\n${skippedOnPr('F-1', t0)}\n${skippedOnPr('F-2', t1)}\n\nPublication (VERIFIED=2):\n- PR summary: VERIFIED; thread=${summary}\n- F-3 (\`/src/A.java:1\`): VERIFIED; thread=${t2}\n\n`), parts.document);
  assert.equal(parts.tail, GRANTS_REVOKED);
  // What is in the way is said in the receipt alone: no comment on the PR holds a word of it.
  assert.equal(parts.note, 'cannot be wrapped up yet; round 2; commit eeeeeeeeeeee. In the way: 3 high (F-1, F-2, F-3). Not in the way: nothing.');
  for (const thread of f.azure.state.threads) assert.doesNotMatch(thread.comments[0].content, /wrap|round 2/i);
  assert.equal(parts.round, nextRound('/pr-review --since --publish'));
  assert.equal(offersRound(f, step.receipt), roundSent('--publish'));
  assert.deepEqual(panelOf(f), [step.run, 'POSTED', ['Review new commits…']]);

  // Another push, and nothing new. The next review knows the comments R posted and the one N posted: every finding
  // is skipped by the runtime, no planner session runs, and the automatic publication has nothing new to post. Both
  // rules hold here (every finding is discussed; nothing is new since N): the reason is the first one's, and the
  // receipt names the command that posts the summary whichever rule gives the reason.
  const LAST = '9'.repeat(40);
  f.azure.push({ head: LAST, sources: { '/src/A.java': 'fixture code\na second change\n' } });
  state.later = 'none';
  prompts = f.prompts().length;
  const again = await f.command('pr-review', `${url} --since --publish`), N2 = reviewId(again);
  step = await commentStep(f, again);
  parts = receiptParts(step.receipt);
  assert.equal(parts.head, `${stepHead(step.run, 'NOTHING_TO_POST', N2, '--publish')}Automatic publication found nothing new to post: every finding is already discussed on the PR (thread ${t0}, thread ${t1}, thread ${t2}). The plan is saved. /pr-comment ${N2} --publish posts its summary all the same.\n`);
  assert.deepEqual(plannedSince(f, prompts), []);
  saved = await savedReview(f, N2);
  assert.deepEqual(byMarker(saved.method.since.comments), byMarker([{ marker: m0, thread: t0, findings: ['F-1'] }, { marker: m1, thread: t1, findings: ['F-2'] }, { marker: m2, thread: t2, findings: ['F-3'] }]));
  assert.deepEqual(saved.plan.skipped.map(skip => [skip.findingId, skip.cause, skip.threadId]), [['F-1', 'existing-thread', t0], ['F-2', 'existing-thread', t1], ['F-3', 'existing-thread', t2]]);
  // The plan is those skips and a summary without a note, which says that nothing was reported new.
  assert.equal(parts.document, `${saved.plan.summary.content}\n\nInline comments prepared: 0\n\nNo inline comments are proposed.\n\nSkipped findings:\n${skippedOnPr('F-1', t0)}\n${skippedOnPr('F-2', t1)}\n${skippedOnPr('F-3', t2)}`);
  assert.ok(saved.plan.summary.content.includes(`\n\n## PR Review Summary\n\nhigh: 3 · medium: 0 · low: 0\n\n`) && saved.plan.summary.content.includes(`\n\nReviewed source commit: \`${LAST.slice(0, 12)}\`\n\nNothing was reported new since the review of \`${SINCE_HEAD.slice(0, 12)}\`.\n\n`), saved.plan.summary.content);
  assert.equal(parts.tail, GRANTS_REVOKED);
  assert.equal(parts.note, 'cannot be wrapped up yet; round 3; commit 999999999999. In the way: 3 high (F-1, F-2, F-3). Not in the way: nothing.');
  assert.equal(parts.round, nextRound('/pr-review --since --publish'));
  assert.equal(offersRound(f, step.receipt), roundSent('--publish'));
  assert.deepEqual(panelOf(f), [step.run, 'NOTHING_TO_POST', ['Review new commits…']]);
  assert.equal(f.azure.state.threads.length, 5, 'Nothing was written.');
  // A person's command keeps its behaviour: it posts that plan, which is the summary.
  before = new Set(f.azure.state.threads.map(thread => thread.id));
  assert.match(await f.command('pr-comment', '--publish'), /\nPublication \(VERIFIED=1\):\n- PR summary: VERIFIED; thread=\d+\n/);
  assert.deepEqual(f.azure.state.threads.filter(thread => !before.has(thread.id)).map(thread => thread.comments[0].content), [saved.plan.summary.content]);
});

test('automatic publication of a --since review posts nothing where no finding is new and no inline comment is planned, also beside a low finding and on a PR that has no summary; a person\'s command posts the summary', async t => {
  for (const [name, low, posted] of [['beside a low finding', ['F-2'], true], ['on a PR without a summary', ['F-1', 'F-2'], false]]) {
    // The rating of the first review makes the named findings low; a carried finding is not rated again.
    const { f, state, url } = await sinceFixture(t, { reviewers: ratedAs(id => low.includes(id) ? 'low' : 'high') });
    const R = reviewId(await f.command());
    // Posted, R's plan is the comment of its one high finding and its summary; a low finding has no comment.
    if (posted) assert.match(await f.command('pr-comment', '--publish'), /\nPublication \(VERIFIED=2\):\n/, name);
    const threads = f.azure.state.threads.length;
    assert.equal(threads, posted ? 2 : 0, name);
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    state.later = 'none';
    const receipt = await f.command('pr-review', `${url} --since --publish`), N = reviewId(receipt);
    const step = await commentStep(f, receipt), parts = receiptParts(step.receipt), saved = await savedReview(f, N);
    // Not every finding is discussed on the PR (a low one has no thread), so the rule of any review does not apply;
    // the one of a review made with --since does. The summary is a person's to post, by the command the receipt names.
    assert.equal(parts.head, `${stepHead(step.run, 'NOTHING_TO_POST', N, '--publish')}Automatic publication found nothing new to post: no finding was reported new since review ${R} of bbbbbbbbbbbb, and the plan holds no inline comment. The plan is saved. /pr-comment ${N} --publish posts its summary all the same.\n`, name);
    assert.deepEqual([saved.plan.comments.length, saved.plan.skipped.map(skip => skip.cause)], [0, posted ? ['existing-thread', 'low-severity'] : ['low-severity', 'low-severity']], name);
    assert.ok(parts.document.startsWith(saved.plan.summary.content) && parts.document.includes('\n\nNothing was reported new since the review of `bbbbbbbbbbbb`.\n\n'), parts.document);
    assert.equal(parts.tail, GRANTS_REVOKED, name);
    // A low finding is never in the way: with nothing but low ones the PR can be wrapped up.
    assert.equal(parts.note, posted ? 'cannot be wrapped up yet; round 2; commit eeeeeeeeeeee. In the way: 1 high (F-1). Not in the way: 1 low (F-2).'
      : 'can be wrapped up; round 2; commit eeeeeeeeeeee. In the way: nothing. Not in the way: 2 low (F-1, F-2).', name);
    assert.equal(parts.round, nextRound('/pr-review --since --publish'), name);
    assert.equal(offersRound(f, step.receipt), roundSent('--publish'), name);
    assert.deepEqual(panelOf(f), [step.run, 'NOTHING_TO_POST', ['Review new commits…']], name);
    assert.equal(f.azure.state.threads.length, threads, name);
    assert.match(await f.command('pr-comment', `${N} --publish`), /\nPublication \(VERIFIED=1\):\n- PR summary: VERIFIED; thread=\d+\n/, name);
    assert.equal(f.azure.state.threads.length, threads + 1, name);
    assert.equal(f.azure.state.threads.at(-1).comments[0].content, saved.plan.summary.content, name);
  }
});

test('a --since step that found nothing new names the command that posts its summary only for the plan it showed: replaced while the step ended, its receipt says REPLACED; the receipt of any other review stays as it was', async t => {
  // The deletion of the step's planner session waits for OpenCode: the step's command locks are released by then.
  const heldPlanner = sessions => holdOnce(sessionID => ROLES[sessions().get(sessionID)?.agent]?.format === 'comment-plan');
  const stepOf = (f, from) => reviewId(f.notices.slice(from).find(notice => /\] STARTED \/pr-comment /.test(notice.text)).text);
  const lateReceipt = async (f, run) => (await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${run}] `) && RECEIPT.test(notice.text)))).text;
  {
    // R holds a high and a low finding and is posted. A push brings nothing new: the step of N plans a summary
    // alone, posts nothing and names the command that posts it.
    const hold = heldPlanner(() => world.f.sessions);
    const world = await sinceFixture(t, { settings: s => { s.debug.enabled = false; }, remove: hold.hook,
      reviewers: ratedAs(id => id === 'F-2' ? 'low' : 'high') });
    const { f, state, url } = world;
    await f.command();
    assert.match(await f.command('pr-comment', '--publish'), /\nPublication \(VERIFIED=2\):\n/);
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    state.later = 'none';
    hold.armed = true;
    const from = f.notices.length;
    await f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: `${url} --since --publish` }, delivery: 'steer' });
    await within(hold.waiting, 15000);
    const N = reviewId(f.notices.slice(from).find(notice => /\] STARTED \/pr-review /.test(notice.text)).text), step = stepOf(f, from);
    // A person raises the low finding meanwhile: the preview that is saved now holds an inline comment.
    assert.match(await f.command('pr-comment', `${N} --severity F-2=high`), new RegExp(`\\] PREVIEW; source review=${N}\\n`));
    assert.equal((await savedReview(f, N)).plan.comments.length, 1);
    const shown = panelAt(f);
    hold.release();
    const late = await lateReceipt(f, step);
    assert.ok(late.startsWith(`[AZPR ${step}] REPLACED; source review=${N}\nActed on ${describedAs(N)}.\nThis run's preview was replaced before its receipt: `), late);
    assert.doesNotMatch(late, /<azpr_comment_data>|--publish|nothing new to post/, 'It names no command that would post another plan than the one it made.');
    assert.ok(offersNothing(f, late));
    assert.deepEqual(panelAt(f), shown, 'The panel goes on showing what the person\'s command said.');
    assert.equal(f.azure.state.threads.length, 2, 'Nothing was posted.');
  }
  {
    // A review made without --since whose findings are all discussed on the PR: its step's receipt names no command,
    // and is what it was also where a person planned the preview again meanwhile.
    const hold = heldPlanner(() => f.sessions);
    let discussed = null;
    const f = await fixture(t, { settings: s => { s.debug.enabled = false; }, remove: hold.hook, answer({ role, packet }) {
      if (ROLES[role].format !== 'comment-plan' || discussed === null) return undefined;
      return { status: 'READY', comments: [], skipped: packet.findings.map(item => ({ findingId: item.id, cause: 'existing-thread', threadId: discussed, reason: `Thread ${discussed} already discusses it.` })) };
    } });
    assert.match((await commentStep(f, await f.command('pr-review', `${f.azure.prUrl()} --publish`))).receipt, /\] POSTED; /);
    discussed = f.azure.state.threads.find(thread => thread.threadContext).id;
    hold.armed = true;
    const from = f.notices.length;
    await f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: `${f.azure.prUrl()} --publish` }, delivery: 'steer' });
    await within(hold.waiting, 15000);
    const review = reviewId(f.notices.slice(from).find(notice => /\] STARTED \/pr-review /.test(notice.text)).text), step = stepOf(f, from);
    assert.match(await f.command('pr-comment', review), new RegExp(`\\] PREVIEW; source review=${review}\\n`));
    hold.release();
    const late = await lateReceipt(f, step);
    assert.match(late, new RegExp(`^\\[AZPR ${step}\\] NOTHING_TO_POST; source review=${review}\\nActed on [^\\n]+\\nStarted automatically [^\\n]+\\nAutomatic publication found nothing new to post: every finding is already discussed on the PR \\(thread ${discussed}\\)\\. The plan is saved\\.\\n`));
    assert.doesNotMatch(late, /REPLACED|--publish posts its summary/);
  }
});

test('a --since step whose new finding is already discussed on the PR names the command that posts its summary too', async t => {
  // R's findings are posted. A push brings a new finding, and the planner finds it discussed by a live thread: every
  // finding is discussed on the PR, though one is new since R. Only the rule for a repeated summary gives a reason
  // then, and the receipt of a review made with --since names the command whichever rule gave it.
  let discussed = null;
  const { f, state, url } = await sinceFixture(t, { reviewers: state => input => (ROLES[input.role].format === 'comment-plan' && discussed !== null
    ? { status: 'READY', comments: [], skipped: input.packet.findings.map(item => ({ findingId: item.id, cause: 'existing-thread', threadId: discussed, reason: `Thread ${discussed} already discusses it.` })) }
    : laterReviewers(state)(input)) });
  await f.command();
  assert.match(await f.command('pr-comment', '--publish'), /\nPublication \(VERIFIED=\d+\):\n/);
  const threads = f.azure.state.threads.length;
  discussed = f.azure.state.threads.find(thread => thread.threadContext).id;
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  state.later = true;
  const receipt = await f.command('pr-review', `${url} --since --publish`), N = reviewId(receipt);
  const step = await commentStep(f, receipt), parts = receiptParts(step.receipt), saved = await savedReview(f, N);
  assert.ok(saved.final.dispositions.some(row => row.status === 'REPORTED' && !row.carried), 'A finding is new since R.');
  assert.deepEqual([saved.plan.comments.length, [...new Set(saved.plan.skipped.map(skip => skip.cause))]], [0, ['existing-thread']]);
  const head = `${stepHead(step.run, 'NOTHING_TO_POST', N, '--publish')}Automatic publication found nothing new to post: every finding is already discussed on the PR (`;
  assert.ok(parts.head.startsWith(head) && parts.head.endsWith(`). The plan is saved. /pr-comment ${N} --publish posts its summary all the same.\n`), parts.head);
  assert.equal(f.azure.state.threads.length, threads, 'Nothing was posted.');
});

test('whether a person adjusted a --since review is asked when its step takes the comment lock: adjusted while its sessions were cleaned up, it is only previewed, also after --reset; once its publication began, the step plans nothing; where the step cannot start, its next step posts nothing; one that nobody adjusted is posted by itself, also where a person posted it meanwhile', async t => {
  for (const variant of ['adjusted', 'reset', 'excluded', 'published', 'published, to preview', 'no model', 'posted', 'no step']) {
    const published = variant.startsWith('published'), flag = variant === 'published, to preview' ? '--preview' : '--publish';
    // The deletion of one session of the review waits for OpenCode. The run's command locks are released by then,
    // and the review can be named from its STARTED notice.
    const hold = holdOnce();
    const { f, state, url } = await sinceFixture(t, { settings: s => { s.debug.enabled = false; }, remove: hold.hook });
    await f.command();
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    state.later = true;
    // N is made without adjustments: R has none. Its command says --publish (one variant: --preview; the last: no step at all).
    hold.armed = true;
    const from = f.notices.length;
    await f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: `${url} --since${variant === 'no step' ? '' : ` ${flag}`}` }, delivery: 'steer' });
    await hold.waiting;
    const N = reviewId(f.notices.slice(from).find(notice => /\] STARTED \/pr-review /.test(notice.text)).text);
    // A person adjusts N meanwhile, and in four variants goes on: lifts the adjustment again, leaves every
    // finding out, or posts the preview. In one variant nobody adjusts N: a person posts it as it is.
    if (variant === 'posted') assert.match(await f.command('pr-comment', `${N} --publish`), new RegExp(`\\] POSTED; source review=${N}\\n`));
    else assert.match(await f.command('pr-comment', `${N} --exclude F-3`), new RegExp(`\\] PREVIEW; source review=${N}\\nActed on [^\\n]+\\nAdjusted by a person: excluded F-3\\.`), variant);
    if (variant === 'excluded') assert.match(await f.command('pr-comment', `${N} --exclude F-1,F-2,F-3,F-4`), new RegExp(`\\] NOTHING_TO_POST; source review=${N}\\n`));
    if (variant === 'reset') assert.match(await f.command('pr-comment', `${N} --reset`), /\nAdjusted by a person: restored F-3\./);
    if (published) assert.match(await f.command('pr-comment', `${N} --publish`), new RegExp(`\\] POSTED; source review=${N}\\n`));
    const threads = f.azure.state.threads.length, prompts = f.prompts().length, plan = (await savedReview(f, N)).plan;
    assert.equal(threads, published ? 4 : variant === 'posted' ? 5 : 0, variant);
    // The step is prepared as a command that may have to plan, also where a preview is saved: whether it plans is
    // known only under the lock. So its model is looked up in the host's catalog, once.
    let lookups = 0;
    const list = f.context.model.list;
    f.context.model.list = async () => { lookups++; return variant === 'no model' ? { data: [] } : list(); };
    hold.release();
    const receipt = (await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${N}] COMPLETE`)))).text;
    // The section of comment commands is of the moment the review completed: four findings, none adjusted.
    const commands = commandList('/pr-comment --exclude F-1,F-2', '/pr-comment --severity F-3=low');
    // The review's receipt offers nothing once a command acted on the review, whatever follows it.
    assert.ok(offersNothing(f, receipt), variant);
    if (variant === 'no step') {
      assert.equal(commentCommands(receipt), commands);
      // F-3 is left out by now, and every such list replaces the saved one: what the review says about leaving a finding out gives none.
      assert.match(receipt, /\nWrap-up notice: cannot be wrapped up yet; [^\n]* A finding you will not fix can be left out, [^\n]*, or the comment commands below\.\n/);
      assert.doesNotMatch(/\nWrap-up notice: [^\n]*/.exec(receipt)[0], /--exclude/);
      await sleep(100);
      assert.equal(f.notices.filter(notice => notice.sessionID === 'ordinary').at(-1).text, receipt, 'No step follows the receipt.');
      assert.deepEqual([panelOf(f), lookups], [[N, 'COMPLETE', []], 0]);
      continue;
    }
    // Its text was rendered with the report, before the adjustment: it announces the publication. What came of
    // that is the step's to say.
    if (flag === '--publish') assert.equal(commentCommands(receipt), `${AUTOMATIC_PUBLICATION}\n\n${commands}`, variant);
    const step = await commentStep(f, receipt), parts = receiptParts(step.receipt);
    assert.equal(step.started, stepStarted(step.run, N, flag === '--publish' ? 'publication' : 'preview', flag), variant);
    assert.equal(lookups, 1, variant);
    const saved = await savedReview(f, N);
    if (variant === 'posted') {
      // Nobody adjusted N, so its step posts as the step of any review does: the preview the person's command
      // saved, with no planner session, and every comment of it is found on the PR.
      assert.equal(parts.head, stepHead(step.run, 'POSTED', N, '--publish'));
      assert.match(parts.document, /\n\nPublication \(ALREADY_PRESENT=5\):\n- PR summary: ALREADY_PRESENT; thread=\d+\n/);
      assert.deepEqual([parts.round, parts.tail], [nextRound('/pr-review --since --publish'), GRANTS_REVOKED]);
      assert.equal(offersRound(f, step.receipt), roundSent('--publish'));
      assert.deepEqual(panelOf(f), [step.run, 'POSTED', ['Review new commits…']]);
      assert.deepEqual([plannedSince(f, prompts), saved.plan, f.azure.state.threads.length, f.azure.callsTo('createThread').length], [[], plan, threads, threads]);
      continue;
    }
    if (variant === 'excluded') {
      // Every finding is left out: the step ends as for any review whose findings are all excluded, with the words
      // of adjustments a command made, and asks no model.
      assert.equal(parts.head, stepHead(step.run, 'NOTHING_TO_POST', N, '--publish'));
      assert.equal(parts.document, 'Adjusted by a person after the preview (not stated on the PR):\n- Excluded from publication: F-1, F-2, F-3, F-4\n\n\n\nInline comments prepared: 0\n\nNo inline comments are proposed.\n\nSkipped findings:\n- None.\n\n' +
        `A person excluded every finding of review ${N}, so nothing will be posted. /pr-comment ${N} --exclude none restores them.`);
      // The review's own receipt named four in the way; this one is about the review as the person left it.
      assert.equal(parts.note, 'can be wrapped up; round 2; commit eeeeeeeeeeee. In the way: nothing. Not in the way: 4 left out by a person (F-1, F-2, F-3, F-4).');
      assert.deepEqual([parts.round, parts.tail], [nextRound('/pr-review --since --publish'), GRANTS_REVOKED]);
      assert.equal(offersRound(f, step.receipt), roundSent('--publish'));
      assert.deepEqual(panelOf(f), [step.run, 'NOTHING_TO_POST', ['Review new commits…']]);
      assert.deepEqual([plannedSince(f, prompts), saved.plan, f.azure.state.threads.length], [[], { summary: null, comments: [], skipped: [] }, 0]);
      continue;
    }
    if (published) {
      // The publication of an adjusted review began: the step keeps what a typed command keeps. It plans nothing;
      // its run ends INCOMPLETE with the refusal that command gets as its reason, the saved preview stays, and
      // what posts it is --publish, also for a step that was to preview: planning is refused from here on.
      assert.equal(parts.head, `${stepHead(step.run, 'INCOMPLETE', N, flag)}Reason: [AZPR] Publication of review ${N}'s adjusted preview has started, so it is not planned again. /pr-comment ${N} --publish retries the saved preview and /pr-comment ${N} --show shows it; run a new review to change what is posted.\n` +
        `\nThe review is kept. Fix the cause, then run /pr-comment ${N} --publish again; comments that already exist are skipped.\n`);
      assert.deepEqual([parts.document, parts.tail], ['', GRANTS_REVOKED]);
      assert.ok(offersNothing(f, step.receipt));
      assert.deepEqual(panelOf(f), [step.run, 'INCOMPLETE', []]);
      assert.deepEqual(plannedSince(f, prompts), []);
      assert.deepEqual(saved.plan, plan);
      assert.equal(f.azure.state.threads.length, threads);
      assert.match(await f.command('pr-comment', `${N} --publish`), /\nPublication \(ALREADY_PRESENT=4\):\n/);
      assert.equal(f.azure.state.threads.length, threads);
      continue;
    }
    if (variant === 'no model') {
      // The step was to plan the preview once more, and the host no longer offers the model for it. The preview the
      // person's command saved stays; the step was not to post it, so its receipt names the command that plans.
      assert.equal(parts.head, `${stepHead(step.run, 'INCOMPLETE', N, '--publish')}Reason: [AZPR] The selected review.reviewers[0] model (fixture/review-a) is unavailable in the host catalog. No fallback was selected.\n` +
        `\nThe review is kept. Fix the cause, then run /pr-comment ${N} again; comments that already exist are skipped.\n`);
      assert.deepEqual([plannedSince(f, prompts), saved.plan, f.azure.state.threads.length], [[], plan, 0]);
      continue;
    }
    // A person adjusted N: also where the adjustment was lifted again. The publication is not attempted; the
    // step plans the preview once more, as the review is under the lock, and posts nothing.
    const reset = variant === 'reset';
    assert.equal(parts.head, `${stepHead(step.run, 'PREVIEW', N, '--publish')}${notAttempted(N)} After reading the preview, post it with /pr-comment ${N} --publish\n`, variant);
    assert.deepEqual(plannedSince(f, prompts).map(packet => [packet.commentWork.kind, packet.findings.map(finding => finding.id)]), [['plan', reset ? ['F-1', 'F-2', 'F-3', 'F-4'] : ['F-1', 'F-2', 'F-4']]], variant);
    assert.ok(parts.document.startsWith(reset ? '🤖 AI-generated review; not human review or approval.' : 'Adjusted by a person after the preview (not stated on the PR):\n- Excluded from publication: F-3\n\n🤖 AI-generated review; not human review or approval.'), parts.document);
    assert.ok(parts.document.endsWith(`\n\nSkipped findings:\n- None.\n\nNothing was posted. To post this exact preview: /pr-comment ${N} --publish`), parts.document);
    // The summary names what it lists of the findings reported new: not one a person left out.
    assert.ok(parts.document.includes(`\n\nReviewed source commit: \`eeeeeeeeeeee\`\n\nReported new since the review of \`bbbbbbbbbbbb\`: ${reset ? 'F-3, F-4' : 'F-4'}\n\n`), parts.document);
    assert.equal(parts.tail, reset
      ? nextSteps(N, '/pr-comment --publish           post this preview as the PAT owner (safe to repeat)', '/pr-comment --exclude F-1,F-2   leave F-1 and F-2 out, then read the new preview', '/pr-comment --severity F-3=low  publish F-3 as low, then read the new preview', '/pr-comment --show              show this preview again (no model)', `/pr-review --since --publish    ${NEXT_ROUND}`)
      : nextSteps(N, '/pr-comment --publish           post this preview as the PAT owner (safe to repeat)', '/pr-comment --exclude F-3,F-1   leave F-1 out as well, then read the new preview', '/pr-comment --severity F-2=low  publish F-2 as low, then read the new preview',
        '/pr-comment --reset             undo your adjustments, then read the new preview', '/pr-comment --show              show this preview again (no model)', `/pr-review --since --publish    ${NEXT_ROUND}`), variant);
    const next = nextIn(f, step.receipt);
    assert.deepEqual([next.plan, next.publish, next.posts, next.adjust, next.findings.map(finding => [finding.id, Boolean(finding.excluded)])], [false, true, reset ? 5 : 4, true, [['F-1', false], ['F-2', false], ['F-3', !reset], ['F-4', false]]], variant);
    assert.deepEqual(panelOf(f), [step.run, 'PREVIEW', [...(reset ? ['Post 5 comments…', 'Adjust findings…'] : ['Post 4 comments…', 'Adjust findings…', 'Reset adjustments…']), 'Review new commits…']], variant);
    assert.deepEqual(saved.plan.comments.map(c => c.findingId), reset ? ['F-1', 'F-2', 'F-3', 'F-4'] : ['F-1', 'F-2', 'F-4'], variant);
    assert.equal(f.azure.callsTo('createThread').length, 0, variant);
  }
});

test('a --since review that was given rows of comments plans nothing where the PR\'s threads cannot be read, and the command can be run again; a review that was given none plans as before', async t => {
  const refusal = () => azureError(403, 'UnauthorizedRequestException', 'TF401027: You need the Git GenericRead permission.');
  const cause = 'Azure DevOps refused PR threads (HTTP 403 UnauthorizedRequestException: TF401027: You need the Git GenericRead permission.). The PAT needs Code (Read) and Pull Request Threads (Read & write) for this organization.';
  const reason = N => `Reason: The PR's threads could not be read (${cause}), and review ${N} plans around the comments it knows to be on the PR; nothing was planned.\n\nThe review is kept. Fix the cause, then run /pr-comment ${N} again; comments that already exist are skipped.\n`;
  const { f, state, url } = await sinceFixture(t);
  await f.command();
  assert.match(await f.command('pr-comment', '--publish'), /\] POSTED; source review=/);
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  state.later = true;
  const N = reviewId(await f.command('pr-review', `${url} --since`));
  assert.equal((await savedReview(f, N)).method.since.comments.length, 2, 'N was given the rows of R\'s two comments.');
  // A person's command: the run fails with that reason, no planner is asked, and the panel offers the planning again.
  f.azure.state.fail.threads = refusal;
  let prompts = f.prompts().length;
  const creates = f.azure.callsTo('createThread').length;
  const failed = await f.command('pr-comment', ''), run = reviewId(failed), parts = receiptParts(failed);
  assert.equal(parts.head, `${stepHead(run, 'INCOMPLETE', N)}${reason(N)}`);
  assert.deepEqual([parts.document, parts.tail], ['', GRANTS_REVOKED]);
  assert.deepEqual(plannedSince(f, prompts), []);
  assert.equal((await savedReview(f, N)).plan, null);
  assert.deepEqual(panelOf(f), [run, 'INCOMPLETE', ['Preview comments', 'Adjust findings…']]);
  // Run again once the threads can be read: planned around the two comments.
  delete f.azure.state.fail.threads;
  assert.match(await f.command('pr-comment', ''), new RegExp(`\\] PREVIEW; source review=${N}\\n`));
  assert.deepEqual(plannedSince(f, prompts).map(packet => packet.findings.map(finding => finding.id)), [['F-3', 'F-4']]);
  assert.notEqual((await savedReview(f, N)).plan, null);
  // A planning that fails so leaves no preview behind, like any planning that fails.
  f.azure.state.fail.threads = refusal;
  assert.match(await f.command('pr-comment', ''), /\] INCOMPLETE; source review=/);
  assert.equal((await savedReview(f, N)).plan, null);
  // The step a later review hands on fails the same way, and names the command to run again.
  f.azure.push({ head: '9'.repeat(40), sources: { '/src/A.java': 'fixture code\na second change\n' } });
  prompts = f.prompts().length;
  const receipt = await f.command('pr-review', `${url} --since --publish`), N2 = reviewId(receipt);
  const step = await commentStep(f, receipt), handed = receiptParts(step.receipt);
  assert.equal(handed.head, `${stepHead(step.run, 'INCOMPLETE', N2, '--publish')}${reason(N2)}`);
  assert.deepEqual([handed.document, handed.tail], ['', GRANTS_REVOKED]);
  assert.deepEqual(plannedSince(f, prompts), []);
  assert.equal(f.azure.callsTo('createThread').length, creates, 'Nothing was written.');

  // A review that was given no row (nothing of R was posted) plans without the threads, as any review does: the
  // planner can still read them itself, and the run says that they could not be read ahead of it.
  const none = await sinceFixture(t);
  await none.f.command();
  none.f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  none.state.later = true;
  const M = reviewId(await none.f.command('pr-review', `${none.url} --since`));
  assert.deepEqual((await savedReview(none.f, M)).method.since.comments, []);
  none.f.azure.state.fail.threads = refusal;
  const planned = await none.f.command('pr-comment', '');
  assert.match(planned, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] PREVIEW; source review=${M}\\n`));
  assert.ok(planned.includes(`\nDebug warning: Existing discussions could not be read before planning: ${cause}\n`), planned);
  assert.match(planned, /\nInline comments prepared: 4\n/);
});

test('a finding ID at the beginning of a longer name counts as that finding: text that holds one holds publication, for a retired finding as for an excluded one', () => {
  const retired = [{ id: 'F-7', review: '1234abcd', status: 'REPORTED', reason: 'fixed' }];
  const review = (content, more) => ({ profile: 'review', verification: 'none', final: { dispositions: [] }, plan: { comments: [{ kind: 'inline', findingId: 'F-2', path: '/src/a.ts', startLine: 2, marker: 'm', content }] },
    method: { kind: 'reviewers', version: 3, since: { review: '1234abcd', commit: 'b'.repeat(40), retired: [] } }, ...more });
  const reads = content => {
    const base = review(content);
    return [retiredReferences({ ...base, method: { ...base.method, since: { ...base.method.since, retired } } }), excludedReferences({ ...base, adjustments: { excluded: ['F-7'], severity: {} } })];
  };
  const names = ['the comment of F-2 at /src/a.ts:2 names F-7'];
  for (const name of ['F-7', 'F-7b', 'F-7-old', 'F-7_old', 'F-7.patch']) assert.deepEqual(reads(`The guard of ${name} went.`), [names, names], `${name} must hold the preview: a false alarm is preferred.`);
  // The number is read whole: another finding's ID is no longer name of this one.
  assert.deepEqual(reads('The guard of F-70 went.'), [[], []]);
});

test('text that names a finding a carried adjustment excludes, or one the review no longer holds, holds the preview of a --since review: its step posts nothing and names no command that posts it', async t => {
  const POSTS = /\/pr-comment(?: [a-f0-9]{8})? --publish/;
  // A held preview. In R, F-3's summary names F-2, and a person left F-2 out: R's preview is held. N carries all
  // three findings and that exclusion, so its summary row of F-3 names an excluded finding as well.
  {
    const { f, state, url } = await sinceFixture(t, { reviewers: namingReviewers('/src/A.java') });
    const R = reviewId(await f.command());
    assert.match(await f.command('pr-comment', '--exclude F-2'), /Publication is held because text it would post names a finding you excluded/);
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    state.later = 'none';
    const receipt = await f.command('pr-review', `${url} --since --publish`), N = reviewId(receipt);
    const step = await commentStep(f, receipt), parts = receiptParts(step.receipt);
    // The publication is not attempted (a person's adjustments are on N), and the receipt says so; what holds the
    // preview is in its document, and no command that posts it is named anywhere.
    assert.equal(parts.head, `${stepHead(step.run, 'PREVIEW', N, '--publish')}${notAttempted(N, R)}\n`);
    assert.ok(parts.document.startsWith(`Adjustments carried from review ${R} (not stated on the PR):\n- Excluded from publication: F-2\n\n🤖 AI-generated review; not human review or approval.`), parts.document);
    assert.ok(parts.document.endsWith('\n\nNothing was posted. Publication is held because text it would post names a finding you excluded: the PR summary names F-2 (in the summary row of F-3). Exclude those findings as well or restore the excluded ones, then read the new preview.'), parts.document);
    assert.equal(parts.tail, nextSteps(N, '/pr-comment --exclude F-2,F-1   leave F-1 out as well, then read the new preview', '/pr-comment --severity F-3=low  publish F-3 as low, then read the new preview',
      '/pr-comment --reset             undo your adjustments, then read the new preview', '/pr-comment --show              show this preview again (no model)', `/pr-review --since --publish    ${NEXT_ROUND}`));
    assert.doesNotMatch(step.receipt, POSTS);
    const next = nextIn(f, step.receipt);
    assert.deepEqual([next.plan, next.publish, next.adjust, next.findings.map(finding => [finding.id, Boolean(finding.excluded)])], [false, false, true, [['F-1', false], ['F-2', true], ['F-3', false]]]);
    assert.deepEqual(panelOf(f), [step.run, 'PREVIEW', ['Adjust findings…', 'Reset adjustments…', 'Review new commits…']]);
    assert.equal(f.azure.callsTo('createThread').length, 0);
  }

  // A held preview, with nothing new. R's second pass reports F-2 on A.java and F-3 on B.java, whose summary names
  // F-2; R is posted. The push corrects F-1 and F-2, F-3 is still there, and its summary row names a finding N no
  // longer holds.
  const { f, state, url } = await sinceFixture(t, { reviewers: namingReviewers('/src/B.java') });
  const R = reviewId(await f.command());
  assert.match(await f.command('pr-comment', '--publish'), new RegExp(`\\] POSTED; source review=${R}\\n`));
  assert.equal(f.azure.state.threads.length, 4);
  const [thread] = holding(f, (await savedReview(f, R)).plan.comments.find(c => c.findingId === 'F-3').marker);
  f.azure.push({ head: SINCE_HEAD, sources: FIRST_LINE });
  Object.assign(state, { later: 'none', checks: { 'F-1': CORRECTED, 'F-2': CORRECTED } });
  const prompts = f.prompts().length;
  const receipt = await f.command('pr-review', `${url} --since --publish`), N = reviewId(receipt);
  let saved = await savedReview(f, N);
  assert.deepEqual([saved.final.dispositions.map(row => row.id), saved.method.since.retired.map(entry => [entry.id, entry.reason])], [['F-3'], [['F-1', 'fixed'], ['F-2', 'fixed']]]);
  // N is not adjusted, so its publication is attempted. The hold is decided before anything else: F-3's comment
  // is on the PR and nothing is new, which alone would end NOTHING_TO_POST. The run ends as a held publication
  // ends, with what holds it, and names no command that posts the preview.
  const held = `Nothing was posted. Publication is held because text it would post names a finding of an earlier review of this PR that this review no longer holds: the PR summary names F-2 (in the summary row of F-3). Exclude the findings whose text names it, then read the new preview.`;
  const step = await commentStep(f, receipt), parts = receiptParts(step.receipt);
  assert.equal(parts.head, `${stepHead(step.run, 'INCOMPLETE', N, '--publish')}Reason: Publication is held: text it would post names a finding this review no longer holds; nothing was posted.\n`);
  assert.ok(parts.document.includes('\n\nNothing was reported new since the review of `bbbbbbbbbbbb`.\n\n'), parts.document);
  assert.ok(parts.document.endsWith(`\n\nInline comments prepared: 0\n\nNo inline comments are proposed.\n\nSkipped findings:\n${skippedOnPr('F-3', thread)}\n\n${held}`), parts.document);
  assert.equal(parts.tail, GRANTS_REVOKED);
  assert.doesNotMatch(step.receipt, POSTS);
  assert.doesNotMatch(step.receipt, /nothing new to post|Fix the cause/);
  assert.ok(offersNothing(f, step.receipt));
  assert.deepEqual(panelOf(f), [step.run, 'INCOMPLETE', []]);
  assert.deepEqual(plannedSince(f, prompts), [], 'Every finding there was to plan was skipped: no planner session ran.');
  assert.equal(f.azure.state.threads.length, 4);
  // A person's preview says the same and offers no publication; a typed --publish is held as well.
  const preview = await f.command('pr-comment', ''), shown = receiptParts(preview);
  assert.equal(shown.head, stepHead(reviewId(preview), 'PREVIEW', N));
  assert.ok(shown.document.endsWith(`\n\n${held}`), shown.document);
  assert.equal(shown.tail, nextSteps(N, '/pr-comment --exclude F-3       leave F-3 out; nothing is left to post then', '/pr-comment --severity F-3=low  publish F-3 as low, then read the new preview', '/pr-comment --show              show this preview again (no model)', `/pr-review --since --publish    ${NEXT_ROUND}`));
  assert.deepEqual([nextIn(f, preview).publish, nextIn(f, preview).adjust], [false, true]);
  assert.deepEqual(panelOf(f), [reviewId(preview), 'PREVIEW', ['Adjust findings…', 'Review new commits…']]);
  const typed = receiptParts(await f.command('pr-comment', '--publish'));
  assert.match(typed.head, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] INCOMPLETE; source review=${N}\\nActed on [^\\n]+\\nReason: Publication is held: text it would post names a finding this review no longer holds; nothing was posted\\.\\n$`));
  // Leaving out the finding whose text names it lifts the hold (here nothing is left to post then); --reset brings
  // the finding back, and the hold with it.
  assert.match(await f.command('pr-comment', '--exclude F-3'), new RegExp(`\\] NOTHING_TO_POST; source review=${N}\\n[^]*A person excluded every finding of review ${N}, so nothing will be posted\\.`));
  const reset = receiptParts(await f.command('pr-comment', '--reset'));
  assert.ok(reset.document.endsWith(`\n\n${held}`), reset.document);
  assert.doesNotMatch(reset.tail, POSTS);
  assert.equal(f.azure.state.threads.length, 4);
});

test('the comments of a --since review need nothing of the review it builds on: with that review and its data gone, a new process plans around the comments it posted, shows, adjusts and posts the preview, and the next --since knows them all', async t => {
  const { f, state, url } = await sinceFixture(t);
  const { R, earlier, m0, m1, t0, t1 } = await postedReview(f);
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  state.later = true;
  const N = reviewId(await f.command('pr-review', `${url} --since`));
  await f.cleanup();
  // R is gone, as after its eviction: its record and its data.
  assert.equal(typeof earlier.dataDirectory, 'string');
  await rm(join(f.stateDirectory, 'reviews', `${R}.json`));
  await rm(earlier.dataDirectory, { recursive: true, force: true });

  // A new process. Planned: the two carried findings are skipped for the threads R's record named, which N holds
  // itself, and the planner is given the two new ones.
  const g = await fixture(t, { directory: f.directory, azure: f.azure, answer: laterReviewers({ later: true }) });
  let prompts = g.prompts().length;
  const preview = await g.command('pr-comment', '');
  assert.match(preview, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] PREVIEW; source review=${N}\\n`));
  assert.deepEqual(plannedSince(g, prompts).map(packet => packet.findings.map(finding => finding.id)), [['F-3', 'F-4']]);
  assert.ok(preview.includes(`\nSkipped findings:\n${skippedOnPr('F-1', t0)}\n${skippedOnPr('F-2', t1)}\n`), preview);
  // Shown, without a model.
  prompts = g.prompts().length;
  assert.match(await g.command('pr-comment', '--show'), new RegExp(`^\\[AZPR\\] Saved preview of review ${N}, planned [^;]+; no model or Azure DevOps request was made\\.\\n`));
  assert.equal(g.prompts().length, prompts);
  // Adjusted: planned again around the same comments. The one comment left is the third on its line.
  assert.match(await g.command('pr-comment', '--exclude F-3'), new RegExp(`\\] PREVIEW; source review=${N}\\nActed on [^\\n]+\\nAdjusted by a person: excluded F-3\\.`));
  assert.deepEqual(plannedSince(g, prompts).map(packet => packet.findings.map(finding => finding.id)), [['F-4']]);
  let saved = await savedReview(g, N);
  const m2 = lineOne(saved, 2);
  assert.deepEqual([saved.plan.comments.map(c => [c.findingId, c.marker]), saved.plan.skipped.map(skip => [skip.findingId, skip.threadId])], [[['F-4', m2]], [['F-1', t0], ['F-2', t1]]]);
  // Posted: that comment and N's summary, in threads that were not there; R's comments keep theirs.
  const before = new Set(g.azure.state.threads.map(thread => thread.id));
  assert.match(await g.command('pr-comment', '--publish'), new RegExp(`\\] POSTED; source review=${N}\\n`));
  const [t2] = holding(g, m2);
  assert.ok(t2 !== undefined && !before.has(t2));
  assert.equal(g.azure.state.threads.length, 5);
  assert.deepEqual([holding(g, m0), holding(g, m1)], [[t0], [t1]]);

  // The next --since builds on N. It is given the rows N was given and those of N's own record, takes over the
  // adjustment as one made on N, and its comments are planned around all three comments.
  g.azure.push({ head: '9'.repeat(40), sources: { '/src/B.java': 'fixture code\na changed second line\n' } });
  const third = await g.command('pr-review', `${url} --since`), N2 = reviewId(third);
  assert.match(third, COMPLETE);
  saved = await savedReview(g, N2);
  assert.deepEqual(byMarker(saved.method.since.comments), byMarker([{ marker: m0, thread: t0, findings: ['F-1'] }, { marker: m1, thread: t1, findings: ['F-2'] }, { marker: m2, thread: t2, findings: ['F-4'] }]));
  assert.deepEqual(saved.adjustments, { excluded: ['F-3'], severity: {}, carried: N, changes: [] });
  assert.deepEqual(saved.final.dispositions.map(row => [row.id, row.finding.location, row.carried?.review ?? null]), [['F-1', 'head:/src/A.java:1', N], ['F-2', 'head:/src/A.java:1', N], ['F-3', 'head:/src/A.java:1', N], ['F-4', 'head:/src/A.java:1', N],
    ['F-5', 'head:/src/B.java:1', null], ['F-6', 'head:/src/B.java:1', null]]);
  prompts = g.prompts().length;
  const next = await g.command('pr-comment', '');
  assert.deepEqual(plannedSince(g, prompts).map(packet => packet.findings.map(finding => finding.id)), [['F-5', 'F-6']]);
  assert.ok(next.includes(`\nSkipped findings:\n${skippedOnPr('F-1', t0)}\n${skippedOnPr('F-2', t1)}\n${skippedOnPr('F-4', t2)}\n`), next);
  assert.ok(next.startsWith(`${stepHead(reviewId(next), 'PREVIEW', N2)}`) && next.includes(`\n<azpr_comment_data>\nWrap-up note: cannot be wrapped up yet; round 3; commit 999999999999. In the way: 5 high (F-1, F-2, F-4, F-5, F-6). Not in the way: 1 left out by a person (F-3).\n\nAdjustments carried from review ${N} (not stated on the PR):\n- Excluded from publication: F-3\n\n`), next);
  assert.ok(g.prompts().every(call => !call.text.includes(R)), 'No prompt names the review that is gone.');
});

test('a --since review whose PR moved once more is published to as any review is: by itself nothing, and by a person\'s command each new comment where its lines are now', async t => {
  // R is posted; a push; N is made with --publish and reports one new finding. While N's comments are planned the
  // PR moves again (another line of the file changes), so the publication reads another head than N reviewed.
  const LAST = '9'.repeat(40), box = {};
  const { f, state, url } = await sinceFixture(t, { during: async ({ role }) => {
    if (!box.move || !/comment-plan$/.test(role)) return;
    box.move = false;
    box.f.azure.push({ head: LAST, sources: { '/src/A.java': 'fixture code\na second change\n' } });
  } });
  box.f = f;
  const { R, earlier, m0, m1, t0, t1 } = await postedReview(f);
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  state.later = 'one';
  box.move = true;
  const receipt = await f.command('pr-review', `${url} --since --publish`), N = reviewId(receipt);
  // By itself: nothing is posted, not even the summary, and the preview waits for a person.
  const step = await commentStep(f, receipt), parts = receiptParts(step.receipt);
  assert.equal(box.move, false, 'The PR moved while the comments were planned.');
  assert.equal(parts.head, `${stepHead(step.run, 'PREVIEW', N, '--publish')}Automatic publication posted nothing: the PR's source is not the reviewed commit (eeeeeeeeeeee → 999999999999). After reading the preview, post it with /pr-comment ${N} --publish\n`);
  assert.ok(parts.document.startsWith(`Nothing was posted: the PR's source is not the reviewed commit (the review describes eeeeeeeeeeee; the PR is at 999999999999), and automatic publication posts nothing then. /pr-comment ${N} --publish posts this preview, placing each inline comment where the lines it quotes are unchanged and naming those it leaves out.\n\n`), parts.document);
  assert.ok(parts.document.includes(`\n\nSkipped findings:\n${skippedOnPr('F-1', t0)}\n${skippedOnPr('F-2', t1)}`), parts.document);
  assert.equal(f.azure.state.threads.length, 3);
  assert.deepEqual([nextIn(f, step.receipt).publish, nextIn(f, step.receipt).posts], [true, 2]);
  // By a person's command, without a model: the new comment is placed on the head that was read (its line is as it
  // was), in a thread that was not there, and the summary is posted; R's comments keep their threads.
  const before = new Set(f.azure.state.threads.map(thread => thread.id)), prompts = f.prompts().length;
  const posted = await f.command('pr-comment', '--publish');
  assert.match(posted, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] POSTED; source review=${N}\\n`));
  assert.match(posted, /<azpr_comment_data>\nThe PR's source is not the reviewed commit: the review describes eeeeeeeeeeee, and this publication read 999999999999\./);
  assert.equal(f.prompts().length, prompts);
  const saved = await savedReview(f, N), [t2] = holding(f, saved.plan.comments[0].marker);
  assert.deepEqual([saved.plan.comments.map(c => c.findingId), f.azure.state.threads.length, before.has(t2)], [['F-3'], 5, false]);
  assert.deepEqual([holding(f, m0), holding(f, m1)], [[t0], [t1]]);
});

test('where the runtime skipped every finding of a --since review, no planner session runs and its comments name no comment model; where one ran, they name it', async t => {
  for (const later of ['none', 'one']) {
    const { f, state, url } = await sinceFixture(t);
    await f.command();
    assert.match(await f.command('pr-comment', '--publish'), /\] POSTED; source review=/);
    f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
    state.later = later;
    const N = reviewId(await f.command('pr-review', `${url} --since`));
    await f.cleanup();
    // A new process whose first reviewer model, the one that plans comments, is none of the models the reviews ran with.
    const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.models.review.reviewers = ['fixture/planner', 'fixture/review-b']; } });
    const prompts = g.prompts().length, sessions = g.sessionsFor('azpr-review-comment-plan').length;
    assert.match(await g.command('pr-comment', N), new RegExp(`\\] PREVIEW; source review=${N}\\n`));
    const saved = await savedReview(g, N), models = text => /(?:^|\n)(?:🤖 )?AI-generated review; [^\n]* Models: ([^\n]+)(?:\n|$)/.exec(text)[1];
    if (later === 'none') {
      // Both findings have their comment on the PR: the plan is those skips and a summary, made by no model.
      assert.deepEqual([plannedSince(g, prompts), g.sessionsFor('azpr-review-comment-plan').length - sessions, saved.plan.comments.length], [[], 0, 0]);
      assert.equal(models(saved.plan.summary.content), '`fixture/review-a`, `fixture/review-b`');
      continue;
    }
    // The new finding is planned by that model, and the summary and the comment say so.
    assert.deepEqual([plannedSince(g, prompts).map(packet => packet.findings.map(finding => finding.id)), g.sessionsFor('azpr-review-comment-plan').length - sessions], [[['F-3']], 1]);
    for (const item of [saved.plan.summary, ...saved.plan.comments]) assert.equal(models(item.content), '`fixture/review-a`, `fixture/review-b`, `fixture/planner`', item.content);
  }
});

test('the step of a review made without --since is as it was: adjusted by a command while its sessions were cleaned up, its saved preview is posted by itself; where that preview is held and each item waits for a person, the items are looked at first', async t => {
  // What 0.5.11 does, and what a command without --since goes on doing: the step keeps no rule of its own for a
  // review that a person adjusted meanwhile. The rule that such a review is only previewed is a --since review's.
  // A review whose command says --publish, up to the moment the deletion of one of its sessions waits for OpenCode.
  const cleanedUp = async answer => {
    const hold = holdOnce();
    const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'], answer, settings: s => { s.debug.enabled = false; }, remove: hold.hook });
    hold.armed = true;
    await f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: `${f.azure.prUrl()} --publish` }, delivery: 'steer' });
    await hold.waiting;
    return { f, release: hold.release, review: reviewId(f.notices.find(notice => /\] STARTED \/pr-review /.test(notice.text)).text) };
  };
  const { f, release, review } = await cleanedUp();
  assert.match(await f.command('pr-comment', `${review} --exclude F-2`), new RegExp(`\\] PREVIEW; source review=${review}\\nActed on [^\\n]+\\nAdjusted by a person: excluded F-2\\.`));
  const prompts = f.prompts().length, plan = (await savedReview(f, review)).plan;
  release();
  const receipt = (await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${review}] COMPLETE`)))).text;
  const step = await commentStep(f, receipt), parts = receiptParts(step.receipt);
  assert.equal(parts.head, stepHead(step.run, 'POSTED', review, '--publish'));
  assert.doesNotMatch(step.receipt, /Automatic publication was not attempted/);
  // The preview the person's command saved is the one posted, with no model: the summary and the comment of F-1.
  const saved = await savedReview(f, review);
  assert.deepEqual([plannedSince(f, prompts), saved.plan], [[], plan]);
  assert.deepEqual(f.azure.state.threads.map(thread => thread.comments[0].content).sort(), [saved.plan.summary.content, ...saved.plan.comments.map(c => c.content)].sort());
  assert.deepEqual(saved.plan.comments.map(c => c.findingId), ['F-1']);

  // The same with a preview that is held (the summary's row of F-3 names F-2, which the person left out) and whose
  // items all wait for a person (each holds an image). The checks keep the order they had: the items are looked at
  // before what holds the preview, so the step ends as a preview whose items were all held back. Only for a review
  // made with --since is the hold decided first.
  const naming = namingReviewers('/src/B.java')({});
  const other = await cleanedUp(input => {
    if (ROLES[input.role].format !== 'comment-plan') return naming(input);
    const planned = defaultAnswer(input);
    return { ...planned, summary: `${planned.summary} ![x](y.png)`, comments: planned.comments.map(c => ({ ...c, body: `${c.body}\n\n![x](y.png)` })) };
  });
  const g = other.f, id = other.review;
  assert.match(await g.command('pr-comment', `${id} --exclude F-2`), /\n\nNothing was posted\. Publication is held because text it would post names a finding you excluded: the PR summary names F-2 \(in the summary row of F-3\)\. /);
  const asked = g.prompts().length;
  other.release();
  const second = await commentStep(g, (await g.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${id}] COMPLETE`)))).text), document = receiptParts(second.receipt);
  assert.equal(document.head, `${stepHead(second.run, 'PREVIEW', id, '--publish')}Automatic publication held back every item: the PR summary contains an image; the comment for F-1 (/src/A.java:1) contains an image; ` +
    `the comment for F-3 (/src/B.java:1) contains an image. Nothing was posted; after reading the preview, post it with /pr-comment ${id} --publish\n`);
  assert.ok(document.document.endsWith(`\n\nSkipped findings:\n- None.\n\nNothing was posted. To post this exact preview: /pr-comment ${id} --publish`), document.document);
  assert.deepEqual([plannedSince(g, asked), g.azure.state.threads.length, panelOf(g)], [[], 0, [second.run, 'PREVIEW', ['Adjust findings…', 'Reset adjustments…', 'Review new commits…']]]);
});

test('what the rating session read counts for no finding\'s source and is not kept for comment planning: the review holds what its reviewers read', async t => {
  const MAIN = '/src/Main.java', OTHER = '/src/Other.java', read = [];
  const f = await fixture(t, {
    async during({ session, role, invoke }) {
      if (ROLES[role].format !== 'rating') return;
      for (const path of [MAIN, OTHER]) read.push((await invoke(session, 'azpr_read_file', { path, version: 'head' })).output);
    },
    // The first pass also reports a defect in a file of the repository that it did not read, and insists on it.
    answer: input => (input.role !== 'azpr-review-reviewer' ? undefined : { ...defaultAnswer(input), findings: [finding('F-1', MAIN), finding('F-2', OTHER, 'high', 'Not read')] }) });
  f.azure.state.sources[OTHER] = 'other code\n';
  const saved = await savedReview(f, reviewId(await f.command()));
  assert.deepEqual(read.map(text => text.split(' ')[0]), [MAIN, OTHER], 'The rating session read both files.');
  const unread = saved.final.dispositions.filter(row => (row.finding ?? row.partialFinding).summary === 'Not read');
  assert.deepEqual(unread.map(row => row.status), ['NEEDS_INFO'], 'A read of the rating session must not count for the source of a reviewer\'s finding.');
  assert.match(unread[0].reason, /this session did not read \/src\/Other\.java at HEAD/);
  assert.deepEqual(saved.toolText.map(entry => [entry.tool, entry.input.path]), [['azpr_read_file', MAIN]], 'Only what the reviewers read may be kept for comment planning.');
});

test('the request of a pass that starts after another one ended is that one\'s request: OpenCode is handed nothing of which pass it is or of what was found, also in a review made with --since', async t => {
  const requests = [], ended = [];
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'], settings: settings => { settings.workflow.parallelSessions = 1; },
    async prepared({ session, role, turn, frame }) {
      if (ROLES[role].format !== 'initial') return;
      requests.push({ role, turn, after: ended.length, sent: JSON.stringify({ system: frame.system, tools: Object.keys(frame.tools), messages: frame.messages.map(({ role: from, content }) => ({ from, content })) }) });
    },
    answer: input => { if (ROLES[input.role].format === 'initial') ended.push(input.role); return undefined; } });
  const alike = () => {
    assert.deepEqual(requests.map(({ role, turn, after }) => [role, turn, after]), [['azpr-review-reviewer', 0, 0], ['azpr-review-reviewerb', 0, 1]], 'The second pass starts once the first has answered.');
    assert.equal(requests[1].sent, requests[0].sent, 'The second pass must be sent what the first was sent.');
  };
  assert.match(await f.command(), COMPLETE);
  alike();
  requests.length = ended.length = 0;
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  assert.match(await f.command('pr-review', `${f.azure.prUrl()} --since`), COMPLETE);
  alike();
});

test('/pr-quick and /pr-deep take --since as /pr-review does, and the fix check runs with the first reviewer model of the mode that runs', async t => {
  for (const mode of ['quick', 'deep']) {
    const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'], settings: quickSettings });
    const R = reviewId(await f.command(`pr-${mode}`));
    f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
    let receipt = '';
    await assert.doesNotReject(async () => { receipt = await f.command(`pr-${mode}`, `${f.azure.prUrl()} --since`); }, `/pr-${mode} takes --since.`);
    assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete[;,]/);
    assert.ok(receipt.includes(`\nSince notice: this review builds on review ${R} (`), receipt);
    const saved = await savedReview(f, reviewId(receipt));
    assert.deepEqual([saved.profile, saved.method.since.review], [mode, R]);
    const checks = [...f.sessions.values()].filter(session => ROLES[session.agent].format === 'fix-check');
    assert.deepEqual(checks.map(session => [session.agent, `${session.model.providerID}/${session.model.id}`]), [[`azpr-${mode}-fix-check`, f.settings.models[mode].reviewers[0]]], `The fix check is /pr-${mode}'s own.`);
  }
});

test('/pr-review --since without a URL takes the PR of this conversation\'s current review, not of the one another conversation used last', async t => {
  const { azure, url } = twoPullRequests(['/src/A.java']);
  const f = await fixture(t, { azure });
  const mine = reviewId(await f.command('pr-review', url(123)));
  await f.command('pr-review', url(456), 'second');
  azure.push({ head: SINCE_HEAD });
  const saved = await savedReview(f, reviewId(await f.command('pr-review', '--since')));
  assert.deepEqual([saved.prUrl, saved.method.since.review], [url(123), mine]);
});

test('/pr-review --since without a URL takes the PR of the review used last, which /pr-comment --list marks, not of the one completed last', async t => {
  const { azure, url } = twoPullRequests(['/src/A.java']);
  const f = await fixture(t, { azure });
  const first = reviewId(await f.command('pr-review', url(123)));
  await f.command('pr-review', url(456));
  // The person goes back to the first PR's review.
  await f.command('pr-comment', `${first} --show`);
  assert.equal(/\n- review ([a-f0-9]{8}) [^\n]*; current\n/.exec(await f.command('pr-comment', '--list'))?.[1], first);
  azure.push({ head: SINCE_HEAD });
  const saved = await savedReview(f, reviewId(await f.command('pr-review', '--since')));
  assert.deepEqual([saved.prUrl, saved.method.since.review], [url(123), first]);
});

test('/pr-review --since without a URL takes over the PR alone: neither the context nor the comment flag typed for the current review', async t => {
  const { f, url } = await sinceFixture(t);
  const first = await f.command('pr-review', `${url} --publish focus on the retry path`);
  assert.ok(first.includes(AUTOMATIC_PUBLICATION), first);
  assert.match((await commentStep(f, first)).receipt, /\] POSTED; /);
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  const prompts = f.prompts().length;
  const receipt = await f.command('pr-review', '--since');
  assert.ok(receipt.includes(`\nSince notice: this review builds on review ${reviewId(first)} (`), receipt);
  const sent = f.prompts().slice(prompts);
  assert.ok(sent.length > 0 && sent.every(call => !call.text.includes('focus on the retry path')), 'No model is given the context of the earlier review.');
  assert.ok(!receipt.includes(AUTOMATIC_PUBLICATION), 'The flag typed for the earlier review posts nothing of this one.');
});

test('the comments of a review that AZPR 0.7.2 made with --since are published', async t => {
  const files = ['/src/A.java', '/src/B.java'];
  const { first, store } = await leave(t, () => [], { files });
  const record = JSON.parse((await readFile(new URL('saved-by-0.7.2.json', import.meta.url), 'utf8')).replaceAll('STATE', first.stateDirectory)).since;
  assert.equal(record.method.version, 2);
  // The record is that version's; the private data beside it, which the file does not hold, is what a review of the
  // same PR at the same commit leaves here.
  first.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'fixture code\na changed second line\n' } });
  const g = await fixture(t, { directory: first.directory, azure: first.azure });
  const { dataDirectory } = await savedReview(g, reviewId(await g.command()));
  await g.cleanup();
  await store.save(deserializeReview({ ...record, dataDirectory }));
  const f = await fixture(t, { directory: first.directory, azure: first.azure });
  let receipt = '';
  await assert.doesNotReject(async () => { receipt = await f.command('pr-comment', `${record.id} --publish`); }, 'A review of version 2 is published.');
  assert.match(receipt, new RegExp(`\\] POSTED; source review=${record.id}\\n`));
  // Its four findings, two of them carried, and the summary.
  assert.equal(f.azure.callsTo('createThread').length, 5);
});

test('a --since review whose planning ended while the PR\'s threads were read is saved without a disclosure: no planner session ran that it could name', async t => {
  const { f, state, url } = await sinceFixture(t);
  await f.command();
  assert.match(await f.command('pr-comment', '--publish'), /\] POSTED; /);
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  state.later = true;
  const N = reviewId(await f.command('pr-review', `${url} --since`));
  f.azure.state.fail.threads = () => azureError(403, 'UnauthorizedRequestException', 'Fixture refusal.');
  assert.match(await f.command('pr-comment', ''), /\] INCOMPLETE; /);
  const failed = await savedReview(f, N);
  assert.deepEqual([failed.attribution, failed.summaryAttribution], [undefined, undefined], 'No disclosure is set before the read.');
  // Once the threads can be read a planner session runs, and the disclosure names its model.
  delete f.azure.state.fail.threads;
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW; /);
  assert.match(JSON.stringify((await savedReview(f, N)).attribution), /review-a/);
});

test('a --since step that found nothing new names no command where its very plan was posted while the step ended: its receipt says REPLACED', async t => {
  // The deletion of the step's planner session waits for OpenCode: the step's command locks are released by then.
  const hold = holdOnce(sessionID => ROLES[world.f.sessions.get(sessionID)?.agent]?.format === 'comment-plan');
  const world = await sinceFixture(t, { settings: s => { s.debug.enabled = false; }, remove: hold.hook, reviewers: ratedAs(id => id === 'F-2' ? 'low' : 'high') });
  t.after(() => hold.release());
  const { f, state, url } = world;
  await f.command();
  assert.match(await f.command('pr-comment', '--publish'), /\nPublication \(VERIFIED=2\):\n/);
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  state.later = 'none';
  hold.armed = true;
  const from = f.notices.length, started = kind => reviewId(f.notices.slice(from).find(notice => notice.text.includes(`] STARTED /pr-${kind} `)).text);
  await f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: `${url} --since --publish` }, delivery: 'steer' });
  assert.equal(await within(hold.waiting.then(() => 'held'), 15000), 'held');
  const N = started('review'), step = started('comment'), { plan, adjustments } = await savedReview(f, N);
  // A person posts the plan the step made. Neither the plan nor the adjustments change: only the publication record does.
  assert.match(await f.command('pr-comment', `${N} --publish`), /\nPublication \(VERIFIED=1\):\n- PR summary: VERIFIED; /);
  const after = await savedReview(f, N);
  assert.deepEqual([after.plan, after.adjustments], [plan, adjustments]);
  hold.release();
  const late = (await f.waitFor(notices => notices.find(notice => notice.text.startsWith(`[AZPR ${step}] `) && RECEIPT.test(notice.text)))).text;
  assert.ok(late.startsWith(`[AZPR ${step}] REPLACED; source review=${N}\n`), `A plan that was posted meanwhile must not be offered: ${late}`);
  assert.doesNotMatch(late, /--publish|nothing new to post/);
  assert.ok(offersNothing(f, late));
});

test('a corrected answer of the check with something usable replaces the earlier one also where it settles fewer findings', async t => {
  const at = 'head:/src/A.java:1', open = id => ({ id, state: 'open', reason: 'It still stands.', location: at });
  // Three earlier findings. The first answer settles two of them, the corrected one the third alone, and of the last nothing can be used.
  const answers = [[{ id: 'F-1', state: 'fixed', reason: 'The line was corrected.', evidence: [at] }, open('F-2'), { ...open('F-3'), state: 'solved' }], [open('F-3')], 'All are done.'];
  const { f, state, url } = await sinceFixture(t, { reviewers: state => input => {
    if (ROLES[input.role].format === 'fix-check') return Array.isArray(answers[input.turn]) ? { checks: answers[input.turn] } : answers[input.turn];
    if (state.later || input.role !== 'azpr-review-reviewer') return laterReviewers(state)(input);
    return { ...defaultAnswer(input), findings: [finding('F-1', '/src/A.java', 'high', 'One defect'), finding('F-2', '/src/A.java', 'high', 'Another defect')] };
  } });
  await f.command();
  state.later = 'none';
  f.azure.push({ head: SINCE_HEAD, sources: FIRST_LINE });
  const receipt = await f.command('pr-review', `${url} --since`), saved = await savedReview(f, reviewId(receipt));
  assert.equal((await stageRecords(receipt)).find(stage => ROLES[stage.role].format === 'fix-check').repairs.length, 2);
  assert.deepEqual([saved.final.dispositions.map(row => [row.id, row.check.state, row.check.code]), saved.method.since.retired],
    [[['F-1', 'unclear', 'missing'], ['F-2', 'unclear', 'missing'], ['F-3', 'open', undefined]], []], 'Only what the last usable answer says may count, however few findings it settles.');
});

test('AZPR 0.5.0 to 0.7.2 read the file of a review made with --since: its envelope is the one those versions take', async t => {
  // How those versions read a saved review's file: `parseReview` of `src/store.mjs` as 0.5.11 to 0.7.2 have it, word for word (0.5.0 asks the same).
  const FORMAT = 1, checksum = value => createHash('sha256').update(value).digest('hex');
  function parseReview(raw) {
    try {
      const envelope = JSON.parse(raw);
      if (envelope?.format !== FORMAT || typeof envelope.body !== 'string' || checksum(envelope.body) !== envelope.sha256) return null;
      const review = deserializeReview(JSON.parse(envelope.body));
      return typeof review.id === 'string' && typeof review.origin === 'string' ? review : null;
    } catch { return null; }
  }
  const { f, url } = await sinceFixture(t), R = reviewId(await f.command());
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  const N = reviewId(await f.command('pr-review', `${url} --since`)), read = parseReview(await reviewFile(f, N));
  assert.deepEqual([read?.id, read?.origin, read?.method.since.review], [N, 'ordinary', R], 'Those versions must be able to list and show the review.');
});

test('the reviewers of a --since review are sent what a review of the same files without --since sends them, also where every file is reviewed again because one left the PR', async t => {
  const [A, B, C] = ['/src/A.java', '/src/B.java', '/src/C.java'], LATER = '9'.repeat(40), state = {}, sent = [];
  const f = await fixture(t, { files: [A, B, C], answer: laterReviewers(state), async prepared({ role, turn, frame }) {
    if (ROLES[role].format === 'initial') sent.push(JSON.stringify([role, turn, frame.system, Object.keys(frame.tools), frame.messages.map(({ role: from, content }) => ({ from, content }))]));
  } });
  await f.command();
  state.later = 'none';
  f.azure.push({ head: LATER, files: [A, C], sources: { [`${LATER}:${B}`]: 'as it was before the PR\n' } });
  const requests = async typed => {
    sent.length = 0;
    const receipt = await f.command('pr-review', typed);
    assert.match(receipt, COMPLETE);
    return { since: (await savedReview(f, reviewId(receipt))).method.since, sent: [...sent].sort() };
  };
  const left = await requests(`${f.azure.prUrl()} --since`), whole = await requests(f.azure.prUrl());
  assert.deepEqual([left.since.files, whole.since, left.sent.length], [{ reviewed: 2, carried: 0 }, undefined, 2]);
  assert.deepEqual(left.sent, whole.sent, 'Nothing a reviewer is sent may say that the review builds on another, or why it reviews every file again.');
});

test('what is posted for the earlier review after a --since review completed is not used when that one\'s comments are planned, and its record stays as it was', async t => {
  const { f, state, url } = await sinceFixture(t), R = reviewId(await f.command());
  state.later = 'none';
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  const N = reviewId(await f.command('pr-review', `${url} --since`)), made = await savedReview(f, N);
  assert.deepEqual([made.method.since.review, made.method.since.comments, made.final.dispositions.map(row => row.id)], [R, [], ['F-1', 'F-2']]);
  // The same comments planned by a process that holds both reviews, and once more by one in which the earlier is gone.
  await f.command('pr-comment', `${R} --publish`);
  const earlier = await savedReview(f, R);
  assert.ok(earlier.publication.some(([, row]) => row.findingId === 'F-1' && row.state === 'VERIFIED'), 'The earlier review\'s comments are on the PR.');
  const planned = async g => {
    const from = g.prompts().length;
    assert.match(await g.command('pr-comment', N), new RegExp(`\\] PREVIEW; source review=${N}\\n`));
    const { plan, method } = await savedReview(g, N);
    return { given: plannedSince(g, from).map(packet => packet.findings.map(item => item.id)), comments: plan.comments, skipped: plan.skipped, method };
  };
  const kept = await planned(f);
  assert.deepEqual([kept.given, kept.skipped], [[['F-1', 'F-2']], []], 'What was posted for the earlier review afterwards must skip no finding.');
  assert.deepEqual(kept.method, made.method);
  await f.cleanup();
  await rm(join(f.stateDirectory, 'reviews', `${R}.json`));
  await rm(earlier.dataDirectory, { recursive: true, force: true });
  const g = await fixture(t, { directory: f.directory, azure: f.azure, answer: laterReviewers(state) });
  assert.deepEqual(await planned(g), kept, 'The plan must be the same whether the process still holds the earlier review or not.');
});

test('a --since run copies the earlier review in the step that chooses it: a change that comes right after the choice does not reach the run', async t => {
  const first = await sinceFixture(t), R = reviewId(await first.f.command());
  await first.f.cleanup();
  // A new process reads the review from the disk. The choice reads which reviewer models it was made with; what waits for
  // the end of that step (a microtask) then changes a finding, as a command could that runs while the choice awaits.
  const parse = JSON.parse;
  let changes = 0;
  t.mock.method(JSON, 'parse', (...args) => {
    const value = parse(...args);
    if (value?.id === R && value.final && value.snapshot) {
      const { requested } = value.method;
      Object.defineProperty(value.method, 'requested', { enumerable: true, configurable: true, get() {
        queueMicrotask(() => { changes++; value.final.dispositions[0].finding.summary = 'Changed right after the choice'; });
        return requested;
      } });
    }
    return value;
  });
  const f = await fixture(t, { directory: first.f.directory, azure: first.f.azure, answer: laterReviewers({ later: 'none' }) });
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  assert.equal(changes, 0, 'Nothing reads the models before the choice.');
  const receipt = await f.command('pr-review', `${f.azure.prUrl()} --since`), saved = await savedReview(f, reviewId(receipt));
  assert.ok(changes > 0, 'The review was changed right after it was chosen.');
  assert.equal(saved.method.since.review, R);
  assert.deepEqual(saved.final.dispositions.map(row => row.finding.summary), [defect(), defect(2)], 'Nothing may be awaited between the choice of the earlier review and its copy.');
});

test('a --since run of another conversation leaves the earlier review as last used as it was: the conversation that has it keeps its current review', async t => {
  const { azure, url } = twoPullRequests(['/src/A.java', '/src/B.java']);
  const f = await fixture(t, { azure, answer: laterReviewers({ later: 'none' }) });
  const R = reviewId(await f.command('pr-review', url(123))), other = reviewId(await f.command('pr-review', url(124)));
  const current = async () => (await f.command('pr-comment', '--list')).split('\n').filter(line => line.endsWith('; current')).map(line => /^- review ([a-f0-9]{8}) /.exec(line)[1]);
  assert.deepEqual(await current(), [other]);
  azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'a changed first line\n' } });
  const N = reviewId(await f.command('pr-review', `${url(123)} --since`, 'second'));
  assert.equal((await savedReview(f, N)).method.since.review, R);
  assert.deepEqual(await current(), [other], 'Building on a review must not count as a use of it.');
});

test('where the earlier findings stand is settled before any session of a --since run starts: from then on Azure DevOps is asked for no list and no comparison, and one that would fail ends no run', async t => {
  let sessions = 0, before = null;
  const { f, state, url } = await sinceFixture(t, { creating: () => {
    if (!state.later || sessions++) return;
    before = f.azure.state.calls.length;
    for (const route of ['compare', 'changes']) f.azure.state.fail[route] = () => azureError(404, 'GitItemNotFoundException', 'Fixture: no longer there.');
  } });
  await f.command();
  state.later = 'none';
  f.azure.push({ head: SINCE_HEAD, sources: SECOND_LINE });
  const from = f.azure.state.calls.length, receipt = await f.command('pr-review', `${url} --since`);
  const asked = calls => calls.map(call => call.route).filter(route => ['compare', 'changes'].includes(route));
  assert.ok(sessions > 0 && asked(f.azure.state.calls.slice(from, before)).includes('compare'), 'The comparison is asked for before the first session.');
  assert.deepEqual(asked(f.azure.state.calls.slice(before)), [], 'Nothing about the earlier findings\' places may be asked once a session started.');
  assert.match(receipt, COMPLETE);
  assert.deepEqual((await savedReview(f, reviewId(receipt))).final.dispositions.map(row => [row.id, row.finding.location]), [['F-1', 'head:/src/A.java:1'], ['F-2', 'head:/src/A.java:1']]);
});
