// The runtime's tests, in parts (tests/runtime-*.test.mjs). This part: the commands beside a review: comments and a person's adjustments, /pr-stop, /pr-check, --help, and the settings and the host the commands start with.
import test from 'node:test';
import assert from 'node:assert/strict';
import fsPromises, { chmod, mkdir, mkdtemp, readFile, writeFile, cp, rm, readdir, symlink } from 'node:fs/promises';
import { closeSync, constants as fsConstants, openSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { rootCertificates } from 'node:tls';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readPatFile, setupAzurePrReview } from '../src/runtime.mjs';
import { ROLES } from '../src/config.mjs';
import { TESTED_HOST_VERSION, MINIMUM_HOST_VERSION } from '../src/host.mjs';
import { fakeAzure, azureError, AZURE_HEADERS, FAKE_PAT } from './fake-azure.mjs';
import {
  COMPLETE, ROOT, TESTED, UNSETTLED_ABORT_MS, checkWith, clone, commentCommands, commentData, commentStep,
  completeAnswer, defaultAnswer, fixture, ownFinding, previewIds, receiptParts, reportSession, reviewId,
  savedReview, twoPullRequests, gate, temporary, namingReviewers, eventually, nextRound, offersRound, roundSent,
  commentAnswer, deferred, sleep
} from './runtime-fixture.mjs';
import { replaced } from './replaced.mjs';

test('publication sends nothing when the attempt record cannot be written', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  const attempts = join(f.stateDirectory, 'attempts');
  await chmod(attempts, 0o500);
  const failed = await f.command('pr-comment', `${review} --publish`);
  assert.match(failed, /\] FAILED/);
  assert.match(failed, /publication attempt could not be saved/);
  assert.equal(f.azure.callsTo('createThread').length, 0);
  await chmod(attempts, 0o700);
  assert.match(await f.command('pr-comment', `${review} --publish`), /\] POSTED/);
  assert.equal(f.azure.state.threads.length, 3);
});

test('comment preview, publication, idempotent re-publication and a restart in between', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /\] PREVIEW; source review=/);
  assert.match(preview, /Inline comments prepared: 2/);
  assert.equal(f.azure.state.threads.length, 0);
  // Simulate an OpenCode restart: a new plugin instance with the same state directory.
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  const posted = await g.command('pr-comment', `${review} --publish`);
  assert.match(posted, /\] POSTED; source review=/);
  assert.match(posted, /PR summary: VERIFIED/);
  assert.equal(f.azure.state.threads.length, 3);
  assert.equal(g.prompts().length, 0, 'The saved preview is published without another model request.');
  const again = await g.command('pr-comment', '--publish');
  assert.match(again, /\] POSTED/);
  assert.match(again, /ALREADY_PRESENT/);
  assert.equal(f.azure.state.threads.length, 3, 'Re-publishing never duplicates comments.');
});

test('direct --publish plans and posts in one command; a failed write is retried safely later', async t => {
  const f = await fixture(t);
  const first = await f.command();
  let failures = 1;
  f.azure.state.fail.createThread = () => { if (failures-- > 0) return azureError(503, 'ServiceUnavailableException', 'Service temporarily unavailable.'); };
  const partial = await f.command('pr-comment', '--publish');
  assert.match(partial, /\] PARTIALLY_POSTED/);
  assert.match(partial, /FAILED; error=Azure DevOps failed thread creation \(HTTP 503 ServiceUnavailableException/);
  assert.equal(f.azure.callsTo('createThread').length, 3, 'A failed write is not repeated within one publication.');
  // A publication that was typed and ended before it could post anything: its next step is that command again.
  f.azure.state.fail.pr = () => azureError(401, 'UnauthorizedRequestException', 'The token expired.');
  const refused = await f.command('pr-comment', '--publish');
  assert.match(refused, /\] INCOMPLETE; source review=/);
  assert.ok(refused.includes(`\nThe review is kept. Fix the cause, then run /pr-comment ${reviewId(first)} --publish again; comments that already exist are skipped.\n`), refused);
  delete f.azure.state.fail.pr;
  const done = await f.command('pr-comment', '--publish');
  assert.match(done, /\] POSTED/);
  assert.equal(f.azure.state.threads.length, 3);
});

test('a PR that is completed or abandoned is checked, reviewed and commented on like an active one; its status is named', async t => {
  // Merged before it was reviewed: the review and its comments still belong on the PR.
  const f = await fixture(t);
  f.azure.state.status = 'completed';
  const check = await f.command('pr-check');
  assert.match(check, /\] READY/, 'A status is no reason to call the PR unreadable.');
  assert.match(check, /\| PR metadata \| WARNING \| PR #123 is completed; head bbbbbbbbbbbb, base aaaaaaaaaaaa\. Reviews and comments work on it as on an active PR \|/);
  const receipt = await f.command();
  assert.match(receipt, COMPLETE);
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /\] PREVIEW/);
  assert.equal(f.azure.state.threads.length, 0);
  const posted = await f.command('pr-comment', '--publish');
  assert.match(posted, /\] POSTED/);
  assert.match(posted, /\nPublication \(VERIFIED=3\); the PR is completed:\n/, 'The receipt says which kind of PR took the comments.');
  assert.equal(f.azure.state.threads.length, 3);
  // Abandoned after the review: the same.
  const g = await fixture(t);
  await g.command();
  g.azure.state.status = 'abandoned';
  const abandoned = await g.command('pr-comment', '--publish');
  assert.match(abandoned, /\] POSTED[\s\S]*\nPublication \(VERIFIED=3\); the PR is abandoned:\n/);
  // The automatic step follows a review of such a PR as it follows any other.
  const h = await fixture(t, { settings: s => { s.afterReview = { review: 'publish' }; } });
  h.azure.state.status = 'completed';
  const step = await commentStep(h, await h.command());
  assert.match(step.receipt, /\] POSTED; source review=[a-f0-9]{8}\n[\s\S]*Publication \(VERIFIED=3\); the PR is completed:\n/);
  // An active PR: the check row and the publication line are what they were.
  const i = await fixture(t);
  assert.match(await i.command('pr-check'), /\| PR metadata \| ok \| PR #123 is active; head bbbbbbbbbbbb, base aaaaaaaaaaaa \|/);
  await i.command();
  assert.match(await i.command('pr-comment', '--publish'), /\nPublication \(VERIFIED=3\):\n/);
});

test('comment commands only see reviews from their own conversation', async t => {
  const f = await fixture(t);
  const receipt = await f.command('pr-review', f.azure.prUrl(), 'origin-a'), review = reviewId(receipt);
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'origin-b', prompt: { text: review } }), /No completed review/);
});

test('a person excludes a finding and changes a severity after the preview; --show repeats the saved preview without a model', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const preview = await f.command('pr-comment', '');
  const [first, second] = previewIds(preview);
  assert.ok(first && second);
  // Without the new options nothing changes: no new planner field, no new saved field, no adjustment text.
  assert.ok(f.sessionsFor('azpr-review-comment-plan').every(session => !Object.hasOwn(session.packet, 'adjustments')));
  assert.equal(Object.hasOwn(await savedReview(f, review), 'adjustments'), false);
  assert.doesNotMatch(preview, /Adjusted by a person/);
  const prompts = f.prompts().length, calls = f.azure.state.calls.length;
  const shown = await f.command('pr-comment', `${review} --show`);
  assert.match(shown, new RegExp(`^\\[AZPR\\] Saved preview of review ${review}, planned \\S+; no model or Azure DevOps request was made\\.\\nNothing was posted\\.`));
  assert.equal(commentData(shown), commentData(preview).split('\n\nNothing was posted.')[0]);
  assert.equal(f.prompts().length, prompts);
  assert.equal(f.azure.state.calls.length, calls);
  // f1 reads as F-1; the excluded finding appears nowhere in what would be posted.
  const excluded = await f.command('pr-comment', `${review} --exclude ${first.toLowerCase().replace('-', '')}`);
  assert.match(excluded, /\] PREVIEW; source review=/);
  assert.match(excluded, new RegExp(`Adjusted by a person: excluded ${first}\\. The comments were planned again, so their wording may differ`));
  assert.match(excluded, /Inline comments prepared: 1/);
  assert.match(excluded, new RegExp(`Excluded from publication: ${first}`));
  const posted = commentData(excluded).slice(commentData(excluded).indexOf('## PR Review Summary'));
  assert.ok(!posted.includes(first));
  assert.ok(posted.includes(`### ${second} — `));
  const planner = f.sessionsFor('azpr-review-comment-plan').at(-1).packet;
  assert.deepEqual(planner.adjustments.excludedFindings, [first]);
  assert.deepEqual(planner.findings.map(item => item.id), [second]);
  assert.deepEqual((await savedReview(f, review)).adjustments.excluded, [first]);
  // --severity replaces only its own list: the exclusion stays.
  const lowered = await f.command('pr-comment', `${review} --severity ${second}=low`);
  assert.match(lowered, new RegExp(`Adjusted by a person: ${second} severity high → low\\.`));
  assert.match(lowered, /Inline comments prepared: 0/);
  assert.match(lowered, /high: 0 · medium: 0 · low: 1/);
  const result = await f.command('pr-comment', `${review} --publish`);
  assert.match(result, /\] POSTED/);
  assert.equal(f.azure.state.threads.length, 1, 'Only the summary is posted.');
  const summary = f.azure.state.threads[0].comments[0].content;
  assert.ok(!summary.includes(first));
  assert.match(summary, /low: 1/);
  assert.doesNotMatch(summary, /Adjusted by a person|Excluded from publication/);
  // Once publication has started, adjustments are closed and the preview is not planned again; --show still works.
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: `${review} --exclude none` } }),
    new RegExp(`Publication of review ${review}'s comments has started, so its findings can no longer be adjusted`));
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: review } }),
    new RegExp(`Publication of review ${review}'s adjusted preview has started, so it is not planned again`));
  assert.match(await f.command('pr-comment', `${review} --show`), /Publication of this preview has started/);
  assert.match(await f.command('pr-comment', `${review} --publish`), /\] POSTED/, 'Retrying the same preview is safe.');
  assert.equal(f.azure.state.threads.length, 1);
});

test('every command that adjusts findings is taken as a review\'s receipt, its report and a preview print it; once publication has begun a preview prints none', async t => {
  // Two passes on two files: both report the first line of A.java, where the check merges the first report into the
  // second; the first also names a line that A.java does not have, and the second reports two defects in B.java.
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'], answer(input) {
    const { role, packet } = input, spec = ROLES[role];
    if (spec.format === 'dedupe') return { status: 'COMPLETE', merged: [{ id: 'F-1', mergedInto: 'F-2', reason: 'The same defect.' }], report: '' };
    if (spec.format !== 'initial') return undefined;
    const at = (number, location) => ({ ...ownFinding(input, '/src/A.java', 'high', number), summary: `Defect ${number} of pass ${spec.slot + 1}`, location });
    return completeAnswer(packet, spec.slot ? [at(1, 'head:/src/A.java:1'), at(2, 'head:/src/B.java:1'), at(3, 'head:/src/B.java:2')] : [at(1, 'head:/src/A.java:1'), at(2, 'head:/src/A.java:999')]);
  } });
  const adjusting = commands => commands.filter(command => /--(?:exclude|severity|reset)/.test(command)), typed = command => f.command('pr-comment', command.replace(/^\/pr-comment /, ''));
  const listed = text => [...commentCommands(text).matchAll(/`(\/pr-comment[^`]*)`/g)].map(match => match[1]);
  const next = receipt => [...receiptParts(receipt).tail.matchAll(/^ {2}(\/\S+(?: \S+)*) {2,}\S/gm)].map(match => match[1]);
  const receipt = await f.command(), review = reviewId(receipt), report = f.notices.find(notice => notice.sessionID === reportSession(receipt) && notice.text.startsWith(`# AZPR ${review} `)).text;
  assert.deepEqual((await savedReview(f, review)).final.dispositions.map(row => `${row.id}:${row.status}`), ['F-1:MERGED', 'F-2:REPORTED', 'F-3:NEEDS_INFO', 'F-4:REPORTED', 'F-5:REPORTED']);
  // F-1 and F-3 cannot be adjusted, so neither text names them. Typed one after the other, the second takes nothing back.
  for (const text of [receipt, report]) assert.deepEqual(adjusting(listed(text)), ['/pr-comment --exclude F-2,F-4', '/pr-comment --severity F-5=low']);
  let preview;
  for (const [command, said] of [['/pr-comment --exclude F-2,F-4', 'excluded F-2; excluded F-4'], ['/pr-comment --severity F-5=low', 'F-5 severity high → low']]) {
    preview = await typed(command);
    assert.ok(preview.startsWith(`[AZPR ${reviewId(preview)}] PREVIEW; source review=${review}\n`) && preview.includes(`\nAdjusted by a person: ${said}. `), preview);
  }
  // So is each that a preview then lists, whichever was typed before it.
  for (const [own, ...expected] of [['', '/pr-comment --exclude F-2,F-4,F-5', '/pr-comment --severity F-5=medium', '/pr-comment --reset'],
    ['/pr-comment --exclude F-4 --severity F-2=low', '/pr-comment --exclude F-4,F-5', '/pr-comment --severity F-2=low,F-5=low', '/pr-comment --reset']]) {
    if (own) preview = await typed(own);
    assert.deepEqual(adjusting(next(preview)), expected);
    const [exclude, severity] = expected;
    assert.match(await typed(severity), new RegExp(`\\] PREVIEW; source review=${review}\\n[^]*\\nAdjusted by a person: `));
    preview = await typed(exclude);
    assert.match(preview, new RegExp(`\\] (?:PREVIEW|NOTHING_TO_POST); source review=${review}\\n[^]*\\nAdjusted by a person: `));
  }
  const reset = await typed('/pr-comment --reset');
  assert.match(reset, /\] PREVIEW; [^]*\nAdjusted by a person: restored F-4; restored F-5; F-2 severity low → high\./);
  assert.deepEqual(next(reset), ['/pr-comment --publish', '/pr-comment --exclude F-2,F-4', '/pr-comment --severity F-5=low', '/pr-comment --show', '/pr-review --since']);

  // Another review of the PR, whose comments are posted before they are planned once more: they are listed as a
  // preview, and nothing of it says how to adjust what can no longer be adjusted.
  const second = reviewId(await f.command());
  assert.match(await f.command('pr-comment', '--publish'), new RegExp(`\\] POSTED; source review=${second}\\n`));
  const again = await f.command('pr-comment', '');
  assert.match(again, new RegExp(`\\] PREVIEW; source review=${second}\\n`));
  assert.deepEqual(next(again), ['/pr-comment --publish', '/pr-comment --show', '/pr-review --since']);
  assert.match(receiptParts(again).tail, /\nPublication of this review's comments has started, so its findings can no longer be adjusted\. For another review add its ID; \/pr-comment --list shows them\.\n/);
  for (const refused of ['--exclude F-2', '--severity F-2=low', '--reset']) await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: refused } }), /has started, so its findings can no longer be adjusted/);
  for (const command of ['/pr-comment --publish', '/pr-comment --show']) assert.doesNotMatch(await typed(command), /INCOMPLETE|refused/);
});

test('excluding every finding leaves nothing to post, without a model or a summary; --exclude none restores them', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const ids = previewIds(await f.command('pr-comment', ''));
  const prompts = f.prompts().length;
  const none = await f.command('pr-comment', `${review} --exclude ${ids.join(',')}`);
  assert.match(none, /\] NOTHING_TO_POST; source review=/);
  assert.match(none, new RegExp(`A person excluded every finding of review ${review}, so nothing will be posted`));
  assert.equal(f.prompts().length, prompts, 'No model was asked.');
  assert.doesNotMatch(none, /No defects reported|PR Review Summary/, 'Not even the summary of a review without findings.');
  const publish = await f.command('pr-comment', `${review} --publish`);
  assert.match(publish, /\] NOTHING_TO_POST/);
  assert.equal(f.azure.callsTo('createThread').length, 0);
  assert.match(await f.command('pr-comment', `${review} --show`), /A person excluded every finding, so nothing will be posted/);
  const back = await f.command('pr-comment', `${review} --exclude none`);
  assert.match(back, /\] PREVIEW/);
  assert.match(back, new RegExp(`Adjusted by a person: restored ${ids[0]}; restored ${ids[1]}\\.`));
  assert.match(back, /Inline comments prepared: 2/);
  assert.doesNotMatch(back, /Excluded from publication/);
});

test('adjustments need a review of this conversation and real finding IDs; they survive a restart, and --reset clears them', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const [first] = previewIds(await f.command('pr-comment', ''));
  const refuse = (text, pattern, origin = 'ordinary') => assert.rejects(f.commands.get('pr-comment').execute({ sessionID: origin, prompt: { text } }), pattern);
  // Without a review ID an adjustment acts on the conversation's current review, and a refusal names it.
  await refuse('--exclude F-99', new RegExp(`Nothing was changed: F-99 is not a finding of review ${review}\\.`));
  await refuse(`--exclude ${first}`, /No completed review/, 'another-conversation');
  await refuse(`${review} --exclude F-99`, new RegExp(`Nothing was changed: F-99 is not a finding of review ${review}\\. Findings of review ${review} you can adjust: `));
  await refuse(`${review} --exclude ${first} --publish`, /Usage: \/pr-comment/);
  await refuse(`${review} --severity ${first}=critical`, /Not a severity change/);
  await refuse(`${review} --exclude ${first}`, /No completed review/, 'another-conversation');
  assert.equal(Object.hasOwn(await savedReview(f, review), 'adjustments'), false, 'A refused request saves nothing.');
  assert.match(await f.command('pr-comment', `${review} --exclude ${first}`), /\] PREVIEW/);
  const prompts = f.prompts().length;
  assert.match(await f.command('pr-comment', `${review} --exclude ${first}`), /already has these adjustments; nothing was planned/);
  assert.equal(f.prompts().length, prompts);
  // A restart keeps the adjustments and their preview.
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  assert.match(await g.command('pr-comment', `${review} --show`), new RegExp(`Excluded from publication: ${first}`));
  // A plain re-plan keeps them; --reset clears them.
  const replanned = await g.command('pr-comment', review);
  assert.match(replanned, /Inline comments prepared: 1/);
  assert.match(replanned, new RegExp(`Excluded from publication: ${first}`));
  assert.doesNotMatch(replanned, /Adjusted by a person:/, 'A plain re-plan changes no adjustment.');
  const reset = await g.command('pr-comment', `${review} --reset`);
  assert.match(reset, new RegExp(`Adjusted by a person: restored ${first}\\.`));
  assert.match(reset, /Inline comments prepared: 2/);
  assert.doesNotMatch(reset, /Excluded from publication/);
  const saved = await savedReview(g, review);
  assert.deepEqual([saved.adjustments.excluded, saved.adjustments.severity], [[], {}]);
  assert.equal(saved.adjustments.changes.length, 2, 'Each change is recorded with its time.');
});

test('a comment command without an ID acts on the review this conversation used last, says which PR that is and what to type next', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const older = reviewId(await f.command()), newerReceipt = await f.command(), newer = reviewId(newerReceipt);
  const acted = id => new RegExp(`^\\[AZPR [a-f0-9]{8}\\] [A-Z_]+; source review=${id}\\nActed on review ${id} \\(/pr-review\\) of PR #123 in proj/repo\\.\\n`);
  // The review completed last is the current one.
  const before = f.notices.length;
  const preview = await f.command('pr-comment', '');
  assert.match(preview, acted(newer));
  assert.match(f.notices.slice(before).find(n => /\] STARTED \/pr-comment/.test(n.text)).text,
    new RegExp(`STARTED /pr-comment\\. Work continues [^\\n]*conversation\\. It acts on review ${newer} \\(/pr-review\\) of PR #123 in proj/repo\\. Stop with /pr-stop`), 'The start notice names the review before anything is planned or posted.');
  // The preview ends with the commands a person wants next, without the ID and with this review's finding IDs.
  const [first, second] = previewIds(preview);
  const next = text => /<\/azpr_comment_data>\n(Next [\s\S]*)\nAll grants are revoked\./.exec(text)?.[1];
  // The commands are padded to the longest one, here the --severity example.
  const row = (command, effect) => `  ${command.padEnd(`/pr-comment --severity ${first}=low`.length)}  ${effect}`;
  assert.equal(next(preview), [
    `Next (no review ID is needed while ${newer} is this conversation's current review):`,
    row('/pr-comment --publish', 'post this preview as the PAT owner (safe to repeat)'),
    row(`/pr-comment --exclude ${first}`, `leave ${first} out, then read the new preview`),
    row(`/pr-comment --severity ${second}=low`, `publish ${second} as low, then read the new preview`),
    row('/pr-comment --show', 'show this preview again (no model)'),
    row('/pr-review --since', 'after a push, in the conversation: check which findings are fixed and review what changed'),
    'Each --exclude or --severity list replaces the saved one. For another review add its ID; /pr-comment --list shows them.'].join('\n'));
  // A review named by its ID becomes the current one: the next commands need no ID.
  assert.match(await f.command('pr-comment', `${older} --show`), new RegExp(`Review ${older} has no saved preview`));
  const adjusted = await f.command('pr-comment', `--exclude ${first}`);
  assert.match(adjusted, acted(older));
  assert.match(adjusted, new RegExp(`Adjusted by a person: excluded ${first}`));
  // Each list replaces the saved one, so the examples keep what is saved and add to it.
  for (const line of [row(`/pr-comment --exclude ${first},${second}`, `leave ${second} out as well; nothing is left to post then`),
    row(`/pr-comment --severity ${second}=low`, `publish ${second} as low, then read the new preview`),
    row('/pr-comment --reset', 'undo your adjustments, then read the new preview'), row('/pr-comment --publish', 'post this preview as the PAT owner (safe to repeat)')])
    assert.ok(next(adjusted).includes(`\n${line}\n`), `${line}\n${next(adjusted)}`);
  assert.equal(Object.hasOwn(await savedReview(f, newer), 'adjustments'), false, 'The other review is untouched.');
  // --list shows what is saved, newest use first, without a model or Azure DevOps request.
  const prompts = f.prompts().length, calls = f.azure.state.calls.length;
  const list = await f.command('pr-comment', '--list');
  assert.match(list, new RegExp(`^\\[AZPR\\] Reviews saved for this conversation \\(2\\); no model or Azure DevOps request was made\\.\\n` +
    `- review ${older} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; preview saved, adjusted; current\\n` +
    `- review ${newer} \\(/pr-review\\) of PR #123 in proj/repo; completed [^;]+; preview saved\\n` +
    `A command without an ID acts on the current review \\(${older}\\); put an ID first to act on another one, for example /pr-comment ${newer} --show\\.$`));
  assert.equal(f.prompts().length, prompts);
  assert.equal(f.azure.state.calls.length, calls);
  assert.match(await f.command('pr-comment', '--list', 'another-conversation'), /^\[AZPR\] No completed review is saved for this conversation\./);
  // In one of a review's own sessions a command without an ID means that review, whatever is current elsewhere.
  const ownSession = reportSession(newerReceipt);
  await f.commands.get('pr-comment').execute({ sessionID: ownSession, prompt: { text: '--show' } });
  assert.match(f.notices.filter(n => n.sessionID === ownSession).at(-1).text, new RegExp(`^\\[AZPR\\] Saved preview of review ${newer}`));
  // That used the newer review, so it is the conversation's current one now; naming the older one again changes that back.
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`- review ${newer} [^\\n]*; current\\n`));
  assert.match(await f.command('pr-comment', `${older} --show`), new RegExp(`^\\[AZPR\\] Saved preview of review ${older}`));
  // The current review survives a restart: the last use is saved with the review.
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  assert.match(await g.command('pr-comment', '--show'), new RegExp(`^\\[AZPR\\] Saved preview of review ${older}`));
  // Publishing needs no ID either and posts the current review's adjusted preview.
  const posted = await g.command('pr-comment', '--publish');
  assert.match(posted, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] POSTED; source review=${older}\\nActed on review ${older} `));
  assert.doesNotMatch(posted, /\nNext \(/, 'Only a preview ends with next steps.');
});

test('the review a person looked at last stays the current one across a restart: --show and an unchanged adjustment save the choice', async t => {
  for (const look of ['--show', '--exclude none']) {
    const { azure, url, posted } = twoPullRequests();
    const f = await fixture(t, { azure });
    const older = reviewId(await f.command('pr-review', url(123)));
    assert.match(await f.command('pr-comment', ''), new RegExp(`\\] PREVIEW; source review=${older}\\nActed on review ${older} \\(/pr-review\\) of PR #123 in proj/repo\\.`));
    const newer = reviewId(await f.command('pr-review', url(456)));
    assert.match(await f.command('pr-comment', ''), new RegExp(`\\] PREVIEW; source review=${newer}\\nActed on review ${newer} \\(/pr-review\\) of PR #456 in proj/repo\\.`));
    // Looking at the older review's preview, or repeating its adjustments, starts no run and plans nothing ...
    const prompts = f.prompts().length;
    const answer = await f.command('pr-comment', `${older} ${look}`);
    assert.match(answer, look === '--show' ? new RegExp(`^\\[AZPR\\] Saved preview of review ${older}`) : new RegExp(`^\\[AZPR\\] Review ${older} already has these adjustments; nothing was planned\\.`), look);
    assert.equal(f.prompts().length, prompts, look);
    // ... and still makes it the current review, on disk too.
    assert.ok((await savedReview(f, older)).usedAt > (await savedReview(f, newer)).usedAt, `${look}: the choice is saved with the review, later than the other review's last use.`);
    assert.match(await f.command('pr-comment', '--list'), new RegExp(`- review ${older} \\(/pr-review\\) of PR #123 [^\\n]*; current\\n`), look);
    await f.cleanup();
    const g = await fixture(t, { directory: f.directory, azure });
    assert.match(await g.command('pr-comment', '--list'), new RegExp(`- review ${older} \\(/pr-review\\) of PR #123 [^\\n]*; current\\n`), `${look}: after a restart`);
    // A publication without an ID after the restart goes to the PR that was looked at, never to the other one.
    const publication = await g.command('pr-comment', '--publish');
    assert.match(publication, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] POSTED; source review=${older}\\nActed on review ${older} \\(/pr-review\\) of PR #123 in proj/repo\\.`), look);
    assert.ok(posted().length > 0 && posted().every(pr => pr === 123), `${look}: comments went to PR ${[...new Set(posted())].join(', ')}`);
  }
});

test('choices that overlap a save are all written: A, B, A without waiting leaves A current after a restart', async t => {
  // Without a pause all three choices come before the first save starts; with one, the first save of
  // A is writing (it read the review already) when the second choice of A arrives. Microtasks run in
  // the pause, file writes cannot finish in it.
  for (const pause of [false, true]) {
    const { azure, url, posted } = twoPullRequests();
    const f = await fixture(t, { azure });
    const a = reviewId(await f.command('pr-review', url(123)));
    assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
    const b = reviewId(await f.command('pr-review', url(456)));
    assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
    // Three --show commands one after another, none waiting for the one before.
    const show = id => f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: `${id} --show` }, delivery: 'steer' });
    const shown = [show(a)];
    if (pause) for (let tick = 0; tick < 5; tick++) await Promise.resolve();
    shown.push(show(b), show(a));
    await Promise.all(shown);
    const label = pause ? 'while the first save writes' : 'before the first save starts';
    assert.match(await f.command('pr-comment', '--list'), new RegExp(`- review ${a} \\(/pr-review\\) of PR #123 [^\\n]*; current\\n`), label);
    assert.ok((await savedReview(f, a)).usedAt > (await savedReview(f, b)).usedAt, `${label}: the record of A carries its last choice.`);
    await f.cleanup();
    const g = await fixture(t, { directory: f.directory, azure });
    assert.match(await g.command('pr-comment', '--list'), new RegExp(`- review ${a} \\(/pr-review\\) of PR #123 [^\\n]*; current\\n`), `${label}: after a restart`);
    assert.match(await g.command('pr-comment', '--publish'), new RegExp(`\\] POSTED; source review=${a}\\nActed on review ${a} \\(/pr-review\\) of PR #123 in proj/repo\\.`), label);
    assert.ok(posted().length > 0 && posted().every(pr => pr === 123), `${label}: comments went to PR ${[...new Set(posted())].join(', ')}`);
  }
});

test('a comment command refused because another command is running still saves its choice of review', async t => {
  const { azure, url } = twoPullRequests();
  let hold, release;
  const f = await fixture(t, { azure, async during({ role }) { if (/comment-plan$/.test(role) && hold) await hold; } });
  const a = reviewId(await f.command('pr-review', url(123)));
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  const b = reviewId(await f.command('pr-review', url(456)));
  // A preview of B is being planned, so the conversation is busy.
  hold = new Promise(resolve => { release = resolve; });
  const planned = f.command('pr-comment', b);
  await f.waitFor(notices => notices.some(n => new RegExp(`\\] STARTED /pr-comment\\. [^\\n]*It acts on review ${b} `).test(n.text)));
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: `${a} --publish` }, delivery: 'steer' }), /already running/);
  // The person named A: it is the current review, in this process and on disk, although nothing ran.
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`- review ${a} \\(/pr-review\\) of PR #123 [^\\n]*; current\\n`));
  assert.ok((await savedReview(f, a)).usedAt > (await savedReview(f, b)).completedAt, 'The choice of A is saved.');
  assert.equal(f.azure.callsTo('createThread').length, 0, 'Nothing was posted.');
  release();
  assert.match(await planned, new RegExp(`\\] PREVIEW; source review=${b}\\n`));
  // The preview of B arrived last, so B is current now.
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`- review ${b} \\(/pr-review\\) of PR #456 [^\\n]*; current\\n`));
});

test('the review whose preview arrives last is the current one, as its next steps say, also for an automatic preview', async t => {
  const { azure, url, posted } = twoPullRequests();
  let hold, release;
  const f = await fixture(t, { azure, async during({ role }) { if (/comment-plan$/.test(role) && hold) await hold; } });
  const older = reviewId(await f.command('pr-review', url(123)));
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  // The second review's automatic preview is still being planned when the person looks at the first one.
  hold = new Promise(resolve => { release = resolve; });
  const receipt = await f.command('pr-review', `${url(456)} --preview`);
  const newer = reviewId(receipt);
  await f.waitFor(notices => notices.some(n => /\] STARTED \/pr-comment \(automatic preview/.test(n.text)));
  assert.match(await f.command('pr-comment', `${older} --show`), new RegExp(`^\\[AZPR\\] Saved preview of review ${older}`));
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`- review ${older} [^\\n]*; current\\n`));
  release();
  const step = await commentStep(f, receipt);
  // Its receipt says no ID is needed while that review is the current one, so it is.
  assert.match(step.receipt, new RegExp(`\\nNext \\(no review ID is needed while ${newer} is this conversation's current review\\):\\n`));
  assert.match(await f.command('pr-comment', '--list'), new RegExp(`- review ${newer} \\(/pr-review\\) of PR #456 [^\\n]*; current\\n`));
  assert.match((await savedReview(f, newer)).usedAt, /^\d{4}-/);
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure });
  assert.match(await g.command('pr-comment', '--publish'), new RegExp(`\\] POSTED; source review=${newer}\\nActed on review ${newer} \\(/pr-review\\) of PR #456 in proj/repo\\.`));
  assert.ok(posted().length > 0 && posted().every(pr => pr === 456), `comments went to PR ${[...new Set(posted())].join(', ')}`);
});

test('the times that order reviews never run backwards: a review completed now outranks one saved with a later clock', async t => {
  const { azure, url } = twoPullRequests();
  const f = await fixture(t, { azure });
  const earlier = reviewId(await f.command('pr-review', url(123)));
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  await f.cleanup();
  // The saved review was used when the machine's clock was a day ahead of where it is now.
  const file = join(f.stateDirectory, 'reviews', `${earlier}.json`), envelope = JSON.parse(await readFile(file, 'utf8'));
  const ahead = new Date(Date.now() + 86400000).toISOString();
  const body = JSON.stringify({ ...JSON.parse(envelope.body), usedAt: ahead });
  await writeFile(file, JSON.stringify({ ...envelope, sha256: createHash('sha256').update(body).digest('hex'), body }));
  const g = await fixture(t, { directory: f.directory, azure });
  assert.match(await g.command('pr-comment', '--list'), new RegExp(`- review ${earlier} [^\\n]*; current\\n`), 'The edited record was loaded.');
  // A review completed after that is still the later one, and so is a later use of the first.
  const later = reviewId(await g.command('pr-review', url(456)));
  assert.ok((await savedReview(g, later)).completedAt > ahead);
  assert.match(await g.command('pr-comment', '--list'), new RegExp(`- review ${later} \\(/pr-review\\) of PR #456 [^\\n]*; current\\n`));
  assert.match(await g.command('pr-comment', `${earlier} --show`), new RegExp(`^\\[AZPR\\] Saved preview of review ${earlier}`));
  assert.ok((await savedReview(g, earlier)).usedAt > (await savedReview(g, later)).completedAt);
  assert.match(await g.command('pr-comment', '--list'), new RegExp(`- review ${earlier} \\(/pr-review\\) of PR #123 [^\\n]*; current\\n`));
});

test('an adjusted review whose new preview failed is not planned and posted in one step', async t => {
  let failPlanning = false;
  const f = await fixture(t, { files: ['/src/Main.java'], answer: ({ role }) => failPlanning && ROLES[role].format === 'comment-plan' ? { $provider: 401 } : undefined });
  const review = reviewId(await f.command());
  const [first] = previewIds(await f.command('pr-comment', ''));
  failPlanning = true;
  const failed = await f.command('pr-comment', `${review} --exclude ${first}`);
  assert.match(failed, /\] INCOMPLETE/);
  assert.match(failed, new RegExp(`Adjusted by a person: excluded ${first}\\.\\n`));
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: `${review} --publish` } }),
    new RegExp(`Review ${review} was adjusted and has no preview planned since`));
  assert.equal(f.azure.callsTo('createThread').length, 0);
  failPlanning = false;
  assert.match(await f.command('pr-comment', review), /\] PREVIEW/);
  // --reset is an adjustment too: when its preview fails, the review is not planned and posted in one step either.
  failPlanning = true;
  assert.match(await f.command('pr-comment', `${review} --reset`), /\] INCOMPLETE/);
  assert.deepEqual((await savedReview(f, review)).adjustments.excluded, []);
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: `${review} --publish` } }),
    new RegExp(`Review ${review} was adjusted and has no preview planned since`));
  assert.equal(f.azure.callsTo('createThread').length, 0);
  failPlanning = false;
  assert.match(await f.command('pr-comment', review), /Inline comments prepared: 2/);
  assert.match(await f.command('pr-comment', `${review} --publish`), /\] POSTED/);
  assert.equal(f.azure.state.threads.length, 3);
  // Once its publication has started, an adjusted review is not planned again.
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: review } }),
    new RegExp(`Publication of review ${review}'s adjusted preview has started, so it is not planned again`));
});

test('a saved adjustment never meets the preview planned before it, also when OpenCode stops while planning', async t => {
  const { entered, release, pause } = gate(t);
  let hold = false;
  const f = await fixture(t, { abortTimeoutMs: UNSETTLED_ABORT_MS, files: ['/src/Main.java'], async during({ role }) { if (hold && ROLES[role].format === 'comment-plan') { await pause(); } } });
  const review = reviewId(await f.command());
  const [first] = previewIds(await f.command('pr-comment', ''));
  const final = (await savedReview(f, review)).final;
  hold = true;
  const commands = f.commands;
  void commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: `${review} --exclude ${first}` } });
  await entered.promise;
  // While the new preview is being planned, the saved review has the adjustment and no preview at all.
  const saved = await savedReview(f, review);
  assert.deepEqual(saved.adjustments.excluded, [first]);
  assert.equal(saved.plan, null);
  assert.deepEqual(saved.final, final, 'The review itself is not changed.');
  // A restart at this point: the adjusted review has no preview, so it cannot be posted unread.
  await f.cleanup();
  release.resolve();
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  await assert.rejects(g.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: `${review} --publish` } }),
    new RegExp(`Review ${review} was adjusted and has no preview planned since`));
  assert.match(await g.command('pr-comment', `${review} --show`), /has no saved preview/);
  assert.equal(f.azure.callsTo('createThread').length, 0);
});

test('an adjusted review publishes as any other; its receipt names what the PR keeps from earlier publications', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const earlier = reviewId(await f.command());
  const plain = await f.command('pr-comment', `${earlier} --publish`);
  assert.match(plain, /\] POSTED/);
  assert.doesNotMatch(plain, /earlier text/, 'An unadjusted review reports as before.');
  const writes = f.azure.callsTo('createThread').length;
  // Another review of the same commit, with a changed severity: its comments land where the earlier ones are.
  const review = reviewId(await f.command());
  const [first, second] = previewIds(await f.command('pr-comment', review));
  assert.match(await f.command('pr-comment', `${review} --severity ${first}=medium`), /\] PREVIEW/);
  const posted = await f.command('pr-comment', `${review} --publish`);
  assert.match(posted, /\] POSTED/);
  assert.equal(f.azure.callsTo('createThread').length, writes, 'The earlier comments are skipped, not replaced.');
  assert.match(posted, new RegExp(`Already on the PR with earlier text, which AZPR does not change, so this preview is not what the PR shows there: the PR summary \\(it may still list findings you excluded or show earlier severities\\); ${first} at /src/Main\\.java:1 \\(you changed its severity\\)\\. Edit them on the PR if they should change\\.`));
  assert.doesNotMatch(posted, new RegExp(`${second} at /src/Main\\.java:1`), 'A comment whose text is the same is not named.');
  assert.match(posted, /PR summary: ALREADY_PRESENT; thread=\d+; the PR keeps its earlier text/);
  // A third review that excludes a finding: the PR still shows that finding's earlier comment and summary.
  const third = reviewId(await f.command());
  const [excluded] = previewIds(await f.command('pr-comment', third));
  assert.match(await f.command('pr-comment', `${third} --exclude ${excluded}`), /\] PREVIEW/);
  const without = await f.command('pr-comment', `${third} --publish`);
  assert.match(without, /\] POSTED/);
  assert.match(without, /The PR has 2 other AZPR comment\(s\) from earlier publications that are not part of this preview; AZPR does not change them, so a finding you excluded may still be visible there\./);
});

test('an adjustment that cannot be saved changes nothing and says so', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  const [first] = previewIds(await f.command('pr-comment', ''));
  const reviews = join(f.stateDirectory, 'reviews');
  await chmod(reviews, 0o500);
  t.after(() => chmod(reviews, 0o700).catch(() => {}));
  const prompts = f.prompts().length;
  const failed = await f.command('pr-comment', `${review} --exclude ${first}`);
  assert.match(failed, /\] INCOMPLETE/);
  assert.match(failed, new RegExp(`The adjustment of review ${review} could not be saved \\(.+\\); nothing was changed or planned\\.`));
  assert.match(failed, /Nothing was changed\. Fix the cause, then run the adjustment again\./);
  assert.doesNotMatch(failed, /Adjusted by a person:/);
  assert.equal(f.prompts().length, prompts, 'Nothing was planned.');
  // This process keeps the preview the person read, and so does the saved review.
  const unsaved = await f.command('pr-comment', `${review} --show`);
  assert.doesNotMatch(unsaved, /Adjusted by a person|Excluded from publication/);
  // Looking at a review makes it the current one; when that cannot be saved either, the answer says so.
  assert.match(unsaved, /\nThis review is the current one for now, but that choice could not be saved: after an OpenCode restart, name the review ID\.$/);
  await chmod(reviews, 0o700);
  assert.doesNotMatch(await f.command('pr-comment', `${review} --show`), /could not be saved/);
  assert.equal(Object.hasOwn(await savedReview(f, review), 'adjustments'), false);
  // A restart finds the same state: the preview the person read, without the adjustment.
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure: f.azure });
  assert.doesNotMatch(await g.command('pr-comment', `${review} --show`), /Adjusted by a person|Excluded from publication/);
  // Once the state can be written again, the same adjustment works.
  assert.match(await g.command('pr-comment', `${review} --exclude ${first}`), /\] PREVIEW/);
  assert.deepEqual((await savedReview(g, review)).adjustments.excluded, [first]);
});

test('a new preview of an adjusted review that cannot be saved is dropped, also in this process', async t => {
  let lock = null;
  const f = await fixture(t, { files: ['/src/Main.java'], async during({ role }) { if (lock && ROLES[role].format === 'comment-plan') { await chmod(lock, 0o500); lock = null; } } });
  const review = reviewId(await f.command());
  const [first] = previewIds(await f.command('pr-comment', ''));
  const reviews = join(f.stateDirectory, 'reviews');
  t.after(() => chmod(reviews, 0o700).catch(() => {}));
  // The adjustment is saved before planning; the store becomes read-only while its preview is planned.
  lock = reviews;
  const failed = await f.command('pr-comment', `${review} --exclude ${first}`);
  assert.match(failed, /\] INCOMPLETE/);
  assert.match(failed, new RegExp(`The new preview of review ${review} could not be saved \\(.+\\); it was dropped, so nothing can be posted from it\\.`));
  assert.match(failed, new RegExp(`The adjustments are saved\\. Fix the cause, then run /pr-comment ${review} to plan the preview again\\.`));
  assert.match(await f.command('pr-comment', `${review} --show`), /has no saved preview/);
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: 'ordinary', prompt: { text: `${review} --publish` } }),
    new RegExp(`Review ${review} was adjusted and has no preview planned since`));
  await chmod(reviews, 0o700);
  const saved = await savedReview(f, review);
  assert.deepEqual([saved.adjustments.excluded, saved.plan], [[first], null], 'The saved state is the adjustment without a preview.');
  assert.match(await f.command('pr-comment', review), /Inline comments prepared: 1/);
  assert.equal(f.azure.callsTo('createThread').length, 0);
});

test('a summary row that names an excluded finding holds the adjusted preview until a person resolves it', async t => {
  // The second pass files two findings on one line, and the second names the first by the ID the answer gave it. The
  // review gives them F-2 and F-3 (the first pass's finding on that line is F-1), and F-3's text names F-2.
  const f = await fixture(t, { files: ['/src/A.java'], answer: namingReviewers('/src/A.java')({}) });
  const review = reviewId(await f.command());
  assert.deepEqual(previewIds(await f.command('pr-comment', '')), ['F-1', 'F-2', 'F-3']);
  const [first, second] = ['F-2', 'F-3'];
  const held = await f.command('pr-comment', `${review} --exclude ${first}`);
  assert.match(held, /\] PREVIEW/);
  assert.match(held, new RegExp(`Nothing was posted\\. Publication is held because text it would post names a finding you excluded: the PR summary names ${first} \\(in the summary row of ${second}\\)\\. Exclude those findings as well or restore the excluded ones, then read the new preview\\.`));
  assert.doesNotMatch(held, /To post this exact preview/);
  assert.match(await f.command('pr-comment', `${review} --show`), /Publication is held because text it would post names a finding you excluded/);
  const refused = await f.command('pr-comment', `${review} --publish`);
  assert.match(refused, /\] INCOMPLETE/);
  assert.match(refused, /Reason: Publication is held: text it would post names a finding you excluded; nothing was posted\./);
  assert.doesNotMatch(refused, /Fix the cause/);
  assert.equal(f.azure.callsTo('createThread').length, 0);
  // The review itself is unchanged, and restoring F-2 lifts the hold.
  assert.match((await savedReview(f, review)).final.dispositions.find(row => row.id === second).finding.summary, /as in F-2$/);
  assert.match(await f.command('pr-comment', `${review} --exclude none`), /To post this exact preview/);
  assert.match(await f.command('pr-comment', `${review} --publish`), /\] POSTED/);
});

test('/pr-stop only cancels runs from the same conversation', async t => {
  const { entered, release, pause } = gate(t);
  const f = await fixture(t, { abortTimeoutMs: UNSETTLED_ABORT_MS, async during({ role }) { if (ROLES[role].format === 'initial') { await pause(); } } });
  const running = f.command('pr-review', f.azure.prUrl(), 'origin-a');
  await entered.promise;
  const runId = /\[AZPR ([a-f0-9]{8})\] STARTED/.exec(f.notices.find(n => /STARTED/.test(n.text)).text)[1];
  assert.match(await f.command('pr-stop', runId, 'origin-b'), /No active review in this conversation/);
  assert.match(await f.command('pr-stop', runId, 'origin-a'), /cancellation requested/);
  release.resolve();
  assert.match(await running, /\] CANCELLED/);
});

test('/pr-stop typed in a session of a run reaches that run and no other: a stage session while the run is under way, the session of the report for a comment run', async t => {
  const { entered, release, pause } = gate(t), planning = gate(t), azure = twoPullRequests();
  let held = 'initial';
  const f = await fixture(t, { azure: azure.azure, abortTimeoutMs: UNSETTLED_ABORT_MS,
    // A session of the host whose parent is the conversation: the host's session tree ties nothing to a run.
    conversation: id => ({ id, location: { directory: '/fixture' }, title: 'Named', ...(id === 'child' ? { parentID: 'origin-a' } : {}) }),
    async during({ role }) {
      if (held === 'initial' && ROLES[role].format === 'initial') await pause();
      if (held === 'plan' && ROLES[role].format === 'comment-plan') await planning.pause();
    } });
  const started = (origin, command) => f.waitFor(notices => notices.find(n => n.sessionID === origin && n.text.includes(`] STARTED /${command}`))).then(notice => reviewId(notice.text));
  const none = /No active review in this conversation/;
  const first = f.command('pr-review', azure.url(1), 'origin-a');
  await entered.promise;
  const [stage] = f.sessionsFor('azpr-review-reviewer').map(session => session.id);
  const second = f.command('pr-review', azure.url(2), 'origin-b');
  const runs = { a: await started('origin-a', 'pr-review'), b: await started('origin-b', 'pr-review') };
  assert.match(await f.command('pr-stop', runs.b, stage), none, 'A session of one conversation\'s run stops no run of another conversation.');
  assert.match(await f.command('pr-stop', '', 'child'), none, 'A child session of the conversation is no session of its run.');
  const stopped = await f.command('pr-stop', '', stage);
  assert.ok(stopped.startsWith(`[AZPR ${runs.a}] `) && /cancellation requested/.test(stopped), `/pr-stop typed in a stage session must reach the run under way that the session works for: ${stopped}`);
  held = 'plan';
  release.resolve();
  assert.match(await first, /\] CANCELLED/);
  const reviewed = await second;
  assert.match(reviewed, COMPLETE, 'The other conversation\'s run goes on.');
  // The saved review keeps the session of its report, which belongs to the conversation from then on.
  const preview = f.command('pr-comment', '', 'origin-b');
  await planning.entered.promise;
  const comment = await started('origin-b', 'pr-comment');
  const ended = await f.command('pr-stop', comment, reportSession(reviewed));
  assert.ok(ended.startsWith(`[AZPR ${comment}] `) && /cancellation requested/.test(ended), `/pr-stop typed in the session of a review's report must reach the comment run of that review: ${ended}`);
  planning.release.resolve();
  assert.match(await preview, /\] CANCELLED/);
});

test('of the conversation AZPR changes nothing but the name nobody gave it: beyond that it only leaves notices there', async t => {
  const { entered, release, pause } = gate(t);
  let hold = false;
  const f = await fixture(t, { titles: new Map(), abortTimeoutMs: UNSETTLED_ABORT_MS, settings(s) { s.afterReview.review = 'preview'; },
    async during({ role }) { if (hold && ROLES[role].format === 'initial') await pause(); } });
  // Every call of the host's session API that names the conversation, also of a method this fixture does not have.
  // The metadata of a session of AZPR's own names it too, which changes nothing of the conversation.
  const asked = [], host = f.context.session;
  f.context.session = new Proxy(host, { get(target, name) {
    const method = Reflect.get(target, name);
    if (typeof name !== 'string' || (method !== undefined && typeof method !== 'function')) return method;
    return (...args) => {
      const [{ metadata, ...input } = {}] = args;
      if (JSON.stringify([input, ...args.slice(1)]).includes('"ordinary"')) asked.push({ name, input });
      return method?.apply(target, args);
    };
  } });
  assert.match(await f.command('pr-check'), /\] READY/);
  const review = reviewId(await f.command());
  await f.waitFor(notices => notices.find(n => /\] PREVIEW; source review=/.test(n.text)));
  assert.match(await f.command('pr-comment', `${review} --publish`), /\] POSTED/);
  await assert.rejects(f.emit('session', 'prompt', { sessionID: 'ordinary', prompt: { text: `/pr-review ${f.azure.prUrl()}` } }));
  hold = true;
  const running = f.command();
  await entered.promise;
  assert.match(await f.command('pr-stop', ''), /cancellation requested/);
  release.resolve();
  assert.match(await running, /\] CANCELLED/);
  // Unloading ends what is under way, the naming too.
  await f.cleanup();
  const changes = asked.filter(call => !['get', 'context'].includes(call.name));
  assert.deepEqual([...new Set(changes.map(call => call.name))].sort(), ['synthetic', 'update'], 'The conversation gets notices and a name: no other call of the host may act on it.');
  assert.deepEqual(changes.filter(call => call.name === 'update').map(call => call.input), [{ sessionID: 'ordinary', title: 'AZPR: PR #123 (repo)' }], 'An update of the conversation carries its name and nothing else.');
});

test('a changed settings file blocks new runs only', async t => {
  const { entered, release, pause } = gate(t);
  const f = await fixture(t, { async during({ role }) { if (role === 'azpr-review-rating') { await pause(); } } });
  const running = f.command('pr-review', f.azure.prUrl(), 'origin-a');
  await entered.promise;
  await writeFile(join(f.directory, 'settings.json'), JSON.stringify(f.settings) + '\n');
  release.resolve();
  assert.match(await running, /\] COMPLETE/);
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'origin-b'), /settings\.json changed since OpenCode loaded it/);
});

test('the variant persistent is refused before a session starts, also of a model that offers it, and only the modes that name it are held up', async t => {
  const why = 'names the variant persistent, which AZPR cannot use: OpenCode then writes messages of its own into a review session, which AZPR does not accept there. Choose another variant in the settings.';
  const f = await fixture(t, { variants: ['high', 'persistent'], settings(s) { s.models.review.reviewers[1] = 'fixture/review-b#persistent'; s.models.deep.rater = 'fixture/rate#persistent'; s.models.quick.reviewers = ['fixture/review-a']; } });
  const check = await f.command('pr-check');
  assert.ok(check.includes(`| Model | FAILED | The selected review.reviewers[1] model ${why} |`), check);
  assert.ok(check.includes(`The selected deep.rater model ${why} /pr-deep is unavailable until it is fixed; other commands are not affected. |`), check);
  assert.ok((await f.command()).includes(`The selected review.reviewers[1] model ${why}`));
  assert.ok((await f.command('pr-deep')).includes(`The selected deep.rater model ${why}`));
  assert.equal(f.sessions.size, 0, 'No session starts, also not that of the pass whose model is fine.');
  assert.match(await f.command('pr-quick'), /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; /, 'A mode that does not name it runs.');
});

test('a mode whose list of reviewers is empty is off: its command says what to set; /pr-deep runs the same review with its own models', async t => {
  const f = await fixture(t, { settings(s) { s.models.deep.reviewers = []; } });
  await assert.rejects(f.commands.get('pr-deep').execute({ sessionID: 'ordinary', prompt: { text: f.azure.prUrl() } }),
    /\[AZPR\] \/pr-deep is off: models\.deep\.reviewers names no model\. Name at least one with \/pr-setup or in the settings file \(stronger than those of models\.review, or more passes\), then restart the OpenCode service \(opencode service restart\)\. No fallback to the models of another mode\.$/);
  assert.equal(f.notices.length, 0, 'Nothing starts.');
  assert.deepEqual([...f.agents.keys()].filter(name => name.startsWith('azpr-deep-')), [], 'A mode that is off has no private role.');
  // With its models, /pr-deep is the review with those models, never the review models.
  const g = await fixture(t);
  const receipt = await g.command('pr-deep');
  assert.match(receipt, COMPLETE);
  assert.match(g.notices[0].text, /\] STARTED \/pr-deep \(2 passes: fixture\/deep-a, fixture\/deep-b\)\. /);
  assert.deepEqual([...g.sessions.values()].map(session => [session.agent, session.model.id]),
    [['azpr-deep-reviewer', 'deep-a'], ['azpr-deep-reviewerb', 'deep-b'], ['azpr-deep-dedupe', 'deep-a'], ['azpr-deep-rating', 'deep-a']]);
  assert.equal((await savedReview(g, reviewId(receipt))).profile, 'deep');
  // A list is never partly set: one model is one pass, and its receipt states coverage as one number.
  const h = await fixture(t, { settings(s) { s.models.deep.reviewers = ['fixture/deep-a']; } });
  const single = await h.command('pr-deep');
  assert.match(single, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  assert.match(h.notices[0].text, /\] STARTED \/pr-deep \(1 pass: fixture\/deep-a\)\. /);
  assert.deepEqual([...h.sessions.values()].map(session => session.agent), ['azpr-deep-reviewer', 'azpr-deep-rating'], 'One session reported: nothing to compare.');
  assert.equal(h.agents.has('azpr-deep-reviewerb'), false, 'A reviewer role exists per entry of the list.');
});

test('/pr-check says what each mode runs with, and whether /pr-deep is off, would repeat /pr-review or lacks a model', async t => {
  const configured = await checkWith(t);
  assert.match(configured, /\] READY/);
  assert.match(configured, /Models checked: reviewers\[0\], reviewers\[1\] \(profile review\)\. Also checked for \/pr-deep: reviewers\[0\], reviewers\[1\] \(profile deep\)\.\n/);
  assert.match(configured, /\| Review models \| ok \| 2 passes: fixture\/review-a, fixture\/review-b; severity rating by fixture\/review-a \(the first reviewer model\)\. \|/);
  assert.match(configured, /\| Deep models \| ok \| 2 passes: fixture\/deep-a, fixture\/deep-b; severity rating by fixture\/deep-a \(the first reviewer model\)\. \|/);
  assert.match(configured, /\| Quick models \| ok \| Not set: \/pr-quick stays off until models\.quick\.reviewers names at least one model \(usually one fast model\)\. \|/);
  const unset = await checkWith(t, s => { s.models.deep.reviewers = []; });
  assert.match(unset, /\| Deep models \| ok \| Not set: \/pr-deep stays off until models\.deep\.reviewers names at least one model \(stronger models than models\.review\.reviewers, or more passes\)\. \|/);
  assert.doesNotMatch(unset, /Also checked for \/pr-deep/);
  // A list is never partly set: one deep model is one pass.
  assert.match(await checkWith(t, s => { s.models.deep.reviewers = ['fixture/deep-a']; }), /\| Deep models \| ok \| 1 pass: fixture\/deep-a; severity rating by fixture\/deep-a \(the first reviewer model\)\. \|/);
  const repeated = await checkWith(t, s => { s.models.deep = structuredClone(s.models.review); });
  assert.match(repeated, /\] READY/);
  assert.match(repeated, /\| Deep models \| WARNING \| 2 passes: fixture\/review-a, fixture\/review-b; severity rating by fixture\/review-a \(the first reviewer model\)\. models\.deep repeats models\.review, so \/pr-deep would only repeat \/pr-review; set stronger models or more passes there for the PRs that need them\. \|/);
  // What runs is compared, however it is written: a model at #default is that model, and a rater named as the first
  // reviewer model is the rater an empty one means.
  const written = await checkWith(t, s => { s.models.deep = { reviewers: s.models.review.reviewers.map(model => `${model}#default`), rater: s.models.review.reviewers[0] }; });
  assert.match(written, /\| Deep models \| WARNING \| [^|]*models\.deep repeats models\.review/);
  // The same models with a higher variant are a stronger setting, not a repeat; so are one model that differs, one
  // more pass and another rater.
  for (const stronger of [
    s => { s.models.deep = { ...s.models.review, reviewers: s.models.review.reviewers.map(model => `${model}#high`) }; },
    s => { s.models.deep = { ...s.models.review, reviewers: [s.models.review.reviewers[0], 'fixture/deep-b'] }; },
    s => { s.models.deep = { ...s.models.review, reviewers: [...s.models.review.reviewers, s.models.review.reviewers[0]] }; },
    s => { s.models.deep = { ...s.models.review, rater: 'fixture/deep-a' }; },
  ]) {
    const check = await checkWith(t, stronger);
    assert.match(check, /\| Deep models \| ok \| /);
    assert.doesNotMatch(check, /models\.deep repeats models\.review/);
  }
  const g = await fixture(t);
  const list = g.context.model.list;
  g.context.model.list = async () => ({ data: (await list()).data.filter(model => model.id !== 'deep-b') });
  const unavailable = await g.command('pr-check');
  assert.match(unavailable, /\] READY/);
  assert.match(unavailable, /\| Deep model \| WARNING \| The selected deep\.reviewers\[1\] model \(fixture\/deep-b\) is unavailable in the host catalog\. \/pr-deep is unavailable until it is fixed; other commands are not affected\. \|/);
  assert.match(await g.command('pr-review'), COMPLETE);
  assert.match(await g.command('pr-deep'), /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\nReason \(workflow\): \[AZPR\] The selected deep\.reviewers\[1\] model \(fixture\/deep-b\) is unavailable in the host catalog\. No fallback was selected\./);
});

test('command descriptions say what each command is for', async t => {
  const f = await fixture(t);
  const descriptions = Object.fromEntries([...f.commands].map(([name, command]) => [name, command.description]));
  // OpenCode's command list shows one line and cuts it (58 characters in a user's screenshot), so what
  // a command is for and that --help has the rest must fit in less.
  const lead = {
    'pr-check': 'Azure DevOps PR access check, no model; --help',
    'pr-review': 'Azure DevOps PR review; --help for options',
    'pr-deep': 'Azure DevOps PR review, stronger models; --help',
    'pr-quick': 'Quick Azure DevOps PR review; --help',
    'pr-stop': "Cancel this conversation's AZPR command; --help",
    'pr-comment': 'Preview, adjust or publish review comments; --help',
  };
  for (const [name, text] of Object.entries(lead)) {
    assert.ok(descriptions[name].startsWith(text), name);
    assert.ok(text.length <= 52, `${name}: ${text.length} characters`);
  }
  // Every mode is the same review with its own list of models; none of them claims a verification.
  assert.match(descriptions['pr-review'], /One pass per model of models\.review\.reviewers, a duplicate check and a rating;/);
  assert.match(descriptions['pr-deep'], /The same review with the models of models\.deep\.reviewers;/);
  assert.match(descriptions['pr-quick'], /The same review with the models of models\.quick\.reviewers, usually one fast pass;/);
  for (const name of ['pr-review', 'pr-deep', 'pr-quick']) assert.doesNotMatch(descriptions[name], /verif/i, name);
  assert.match(descriptions['pr-comment'], /--publish posts \(safe to repeat\)/);
  for (const name of ['pr-check', 'pr-review', 'pr-deep', 'pr-quick', 'pr-stop']) assert.match(descriptions[name], /\(explicit invocation only\)$/, name);
});

test('--help answers every command at once with its usage; no run, model or Azure DevOps request', async t => {
  const f = await fixture(t);
  const calls = f.azure.state.calls.length;
  const help = async (name, argument = '--help') => { await f.commands.get(name).execute({ sessionID: 'ordinary', prompt: { text: argument } }); return f.notices.at(-1).text; };
  for (const name of ['pr-review', 'pr-deep', 'pr-quick']) {
    const text = await help(name);
    assert.match(text, new RegExp(`^\\[AZPR\\] /${name} <Azure DevOps PR URL> \\[--since\\] \\[--preview \\| --publish \\| --no-comment\\] \\[context\\]\\n`), name);
    // --since is shown with what it does, with its form without a URL, and with what happens where it cannot be done.
    assert.ok(text.includes(`\n  /${name} <URL> --since       review what changed since the latest saved review of this PR, and check which of that review's findings are fixed\n`), name);
    assert.ok(text.includes(`\n  /${name} --since             the same for the PR of this conversation's current review\n`), name);
    assert.match(text, /\n--since goes with one of the other flags, in either order\. Where it cannot build on the earlier review \(other models than that review's, another target branch, a renamed file\), it reviews nothing and names the command that reviews the whole PR\.\n/, name);
    assert.match(text, new RegExp(`/${name} <URL> --no-comment  review only`));
    assert.match(text, /No model or Azure DevOps request was made for this help\.$/);
  }
  // The help says what follows a review with the settings as they are.
  assert.match(await help('pr-review'), /review, then what afterReview\.review says \(now: none\)/);
  assert.match(await help('pr-review'), /a duplicate check merges repeated reports and a rating sets the severities\. No separate verification runs, and the comments say so\./);
  assert.match(await help('pr-quick', ' -h '), /The same review as \/pr-review, run with the models of models\.quick\.reviewers: usually one pass of a fast model\./);
  assert.match(await help('pr-check'), /^\[AZPR\] \/pr-check <Azure DevOps PR URL>\n\nChecks that AZPR can read the PR/);
  assert.match(await help('pr-stop'), /^\[AZPR\] \/pr-stop \[run-id\]/);
  const comment = await help('pr-comment');
  for (const line of ['/pr-comment --exclude F-1,F-2 ', '/pr-comment --severity F-3=low,F-4=medium ', '/pr-comment --exclude F-1 --severity F-3=low ', '/pr-comment --publish ', '/pr-comment --list ', '/pr-comment 1a2b3c4d --publish '])
    assert.ok(comment.includes(`\n  ${line}`), line);
  assert.match(comment, /Without a review ID the command acts on this conversation's current review/);
  // The help has no review to take finding IDs from, so it says whose they are.
  assert.ok(comment.includes('\n\nThe finding IDs above are examples: use those of the report or the preview (f1 reads as F-1). Each --exclude or --severity list replaces the saved one, so name every finding you want in it.\n\n'), comment);
  assert.ok(f.notices.every(notice => !/\] STARTED /.test(notice.text)), 'No run starts.');
  assert.equal(f.prompts().length, 0);
  assert.equal(f.azure.state.calls.length, calls);
});

test('/pr-check is deterministic and needs no model session', async t => {
  const f = await fixture(t);
  const receipt = await f.command('pr-check');
  assert.match(receipt, /\] READY/);
  assert.equal(f.prompts().length, 0);
  f.azure.state.fail.threads = () => azureError(403, 'UnauthorizedRequestException', 'TF401027: You need the Git GenericRead permission.');
  assert.match(await f.command('pr-check'), /\] NOT_READY[\s\S]*PR discussions \| FAILED \| Azure DevOps refused PR threads \(HTTP 403/);
});

// A /pr-check whose last four reads (the commit list, the file at HEAD, the file at BASE and the discussions) are
// held until a test ends them (`end`, in the order it chooses), each with what `answers` makes of it. The queue has
// the room that the settings give it by default: the fixture's own holds three calls.
const LAST_READS = ['commits', 'HEAD', 'BASE', 'threads'];
async function heldCheck(t, answers = () => undefined) {
  const f = await fixture(t, { settings: s => { s.azure.concurrency = 6; } }), held = new Map();
  for (const route of ['commits', 'items', 'threads']) f.azure.state.fail[route] = async (call, state) => {
    const read = route !== 'items' ? route : call.query['versionDescriptor.version'] === state.head ? 'HEAD' : 'BASE', answer = deferred();
    held.set(read, answer);
    await answer.promise;
    return answers(read);
  };
  const receipt = f.command('pr-check');
  await eventually(() => held.size === LAST_READS.length, 'A read waited for the answer to another one that it does not need.');
  return { f, receipt, async end(order) { for (const read of order) { held.get(read).resolve(); await sleep(10); } } };
}

test('/pr-check reads the commit list, the file at HEAD, the file at BASE and the discussions side by side', async t => {
  const { f, receipt, end } = await heldCheck(t);
  assert.deepEqual(f.azure.state.calls.map(call => call.route), ['pr', 'iterations', 'changes', 'commits', 'items', 'items', 'threads']);
  await end(LAST_READS);
  assert.match(await receipt, /\] READY/);
});

test('/pr-check gives the same rows in the same order whichever read ends first, also where several fail', async t => {
  const rowsOf = receipt => receipt.split('\n').filter(line => /^\| (?:PR metadata|Changed files|HEAD source read|BASE source read|PR discussions) \|/.test(line));
  for (const failing of [[], ['HEAD', 'threads'], ['BASE', 'threads'], LAST_READS]) {
    const said = [];
    for (const order of [LAST_READS, LAST_READS.toReversed()]) {
      const { receipt, end } = await heldCheck(t, read => (failing.includes(read) ? azureError(403, 'UnauthorizedRequestException', 'No.') : undefined));
      await end(order);
      said.push(rowsOf(await receipt));
    }
    assert.deepEqual(said[1], said[0]);
    assert.deepEqual(said[0].map(line => line.split(' | ').slice(0, 2).join(' ')), ['| PR metadata ok', '| Changed files ok',
      ...[['HEAD source read', 'HEAD'], ['BASE source read', 'BASE'], ['PR discussions', 'threads']].map(([name, read]) => `| ${name} ${failing.includes(read) ? 'FAILED' : 'ok'}`)]);
  }
});

test('/pr-check says an error of the PR without waiting for another read, and asks for nothing after it', async t => {
  const f = await fixture(t), never = new Promise(() => {});
  f.azure.state.fail.pr = () => azureError(404, 'GitPullRequestNotFoundException', 'TF401180: The requested pull request was not found.');
  for (const route of ['iterations', 'changes', 'commits', 'items', 'threads']) f.azure.state.fail[route] = () => never;
  assert.match(await f.command('pr-check'), /\] NOT_READY[\s\S]*PR metadata \| FAILED \| Azure DevOps could not find PR \(HTTP 404/);
  assert.deepEqual(f.azure.state.calls.map(call => call.route), ['pr']);
});

test('/pr-check asks for the PR, its iterations, its changes, its commits, two files and its discussions once each, and for nothing after a failure of the first three', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] }), { state } = f.azure;
  const pr = '/org/pid/_apis/git/repositories/rid/pullRequests/123', items = '/org/pid/_apis/git/repositories/rid/items';
  const file = version => ({ path: '/src/Main.java', 'versionDescriptor.version': version, 'versionDescriptor.versionType': 'commit', download: 'false' });
  const requests = [['/org/proj/_apis/git/repositories/repo/pullRequests/123', {}], [`${pr}/iterations`, {}], [`${pr}/iterations/1/changes`, { $top: '2000' }],
    [`${pr}/commits`, { $top: '100' }], [items, file(state.head)], [items, file(state.base)], [`${pr}/threads`, {}]].map(([path, query]) => ({ path, query: { ...query, 'api-version': '7.1' } }));
  const refused = () => azureError(403, 'UnauthorizedRequestException', 'No.');
  const noSnapshot = () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json', ...AZURE_HEADERS } });
  for (const [route, answer, count] of [[null, null, 7], ['pr', refused, 1], ['iterations', refused, 2], ['changes', refused, 3], ['commits', refused, 7], ['items', refused, 7], ['threads', refused, 7],
    // A PR that no snapshot can be built from is known for one once its commits were read.
    ['pr', noSnapshot, 4]]) {
    state.calls.length = 0;
    state.fail = route ? { [route]: answer } : {};
    assert.match(await f.command('pr-check'), !route || route === 'commits' ? /\] READY/ : /\] NOT_READY/);
    const made = state.calls.map(({ path, query }) => ({ path, query })), expected = requests.slice(0, count);
    if (answer === noSnapshot) for (const request of expected) request.path = request.path.replace('/pid/', '/proj/').replace('/rid/', '/repo/');
    assert.deepEqual(made, expected, `${route ?? 'nothing'} fails`);
  }
});

test('/pr-stop ends a /pr-check whose reads are under way side by side', async t => {
  const { f, receipt } = await heldCheck(t);
  assert.match(await f.command('pr-stop', ''), /cancellation requested/);
  assert.match(await receipt, /\] CANCELLED/);
  assert.equal(f.azure.state.calls.length, 7);
});

test('/pr-stop ends a /pr-check that has the commit list and still reads the files and the discussions: a read that the stop ended is no row that failed', async t => {
  const { f, receipt, end } = await heldCheck(t);
  await end(['commits']);
  // Time for the answer to arrive: from then on only the three rows are waited for.
  await sleep(100);
  assert.match(await f.command('pr-stop', ''), /cancellation requested/);
  const text = await receipt;
  assert.match(text, /\] CANCELLED/);
  assert.doesNotMatch(text, /NOT_READY|source read|PR discussions/);
  assert.equal(f.azure.state.calls.length, 7);
});

test('/pr-check warns where the saved reviews are kept in the temporary directory, because the normal state directory cannot be used', async t => {
  // A file stands where the state directory should be; the directory for temporary files is this test's own.
  const directory = join(await mkdtemp(join(tmpdir(), 'azpr-v2-runtime-')), 'd'.repeat(200)), temporary = await mkdtemp(join(tmpdir(), 'azpr-v2-tmp-')), before = process.env.TMPDIR;
  await mkdir(directory);
  t.after(() => Promise.all([dirname(directory), temporary].map(path => rm(path, { recursive: true, force: true }))));
  await writeFile(join(directory, 'state'), 'not a directory');
  process.env.TMPDIR = temporary;
  t.after(() => { if (before === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = before; });
  const f = await fixture(t, { directory });
  const receipt = await f.command('pr-check'), kept = join(temporary, `azpr-v2-state-${process.getuid()}`);
  assert.match(receipt, /\] READY/, 'It is a warning, not a failure.');
  const row = receipt.split('\n').find(line => line.startsWith('| Saved reviews |'));
  assert.ok(row?.startsWith(`| Saved reviews | WARNING | Kept in ${kept}, where they may be lost at a restart. Those in ${f.stateDirectory}, where AZPR keeps them otherwise, are not shown, as that directory cannot be used: `), receipt);
  // It is whole, however long the paths are, and the reason stands at its end.
  assert.ok(row.length > 700 && /(?:EEXIST|ENOTDIR|not a directory)[^|]* \|$/.test(row), row);
  // What it says is so: a review is saved there.
  const review = reviewId(await f.command());
  assert.deepEqual(await readdir(join(kept, 'reviews')), [`${review}.json`]);
  // Where the state directory can be used there is no such row.
  assert.doesNotMatch(await (await fixture(t)).command('pr-check'), /Saved reviews/);
});

test('a fallback state directory of the predictable name that is not this user\'s own gives way to a private one of the process', async t => {
  const name = `azpr-v2-state-${process.getuid()}`, before = process.env.TMPDIR;
  const putBack = () => { if (before === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = before; };
  t.after(putBack);
  for (const planted of ['a link', 'a directory of another user']) {
    // A file stands where the state directory should be; the directory for temporary files is this test's own.
    const directory = await temporary(t), place = await temporary(t, 'azpr-v2-tmp-'), behind = await temporary(t, 'azpr-v2-behind-');
    await writeFile(join(directory, 'state'), 'not a directory');
    const predictable = join(place, name);
    let restore = () => {};
    if (planted === 'a link') await symlink(behind, predictable);
    else {
      await mkdir(predictable, { mode: 0o700 });
      // Only root can give a directory away, so the host's answer names another owner for this one.
      const foreign = original => async (path, ...rest) => {
        const info = await original(path, ...rest);
        return path === predictable ? Object.assign(Object.create(Object.getPrototypeOf(info)), info, { uid: process.getuid() + 1 }) : info;
      };
      const undo = ['lstat', 'stat'].map(method => replaced(t, fsPromises, method, foreign));
      restore = () => undo.forEach(put => put());
    }
    process.env.TMPDIR = place;
    const f = await fixture(t, { directory }).catch(error => assert.fail(`${planted} at the predictable name must not keep AZPR from loading: ${error.message}`));
    const review = reviewId(await f.command());
    restore();
    putBack();
    const own = (await readdir(place)).filter(entry => entry !== name && entry.startsWith('azpr-v2-state-'));
    assert.equal(own.length, 1, `${planted}: the state is kept in a new directory of this process.`);
    assert.deepEqual(await readdir(join(place, own[0], 'reviews')), [`${review}.json`], `${planted}: the review is saved in that directory.`);
    assert.equal((await fsPromises.stat(join(place, own[0]))).mode & 0o077, 0, `${planted}: that directory is private.`);
    assert.deepEqual(await readdir(planted === 'a link' ? behind : predictable), [], `${planted}: nothing is written into what someone else put there.`);
  }
});

test('azure.proxy, azure.caFile and azure.verifyTls reach every Azure DevOps request; /pr-check shows them without credentials', async t => {
  const recording = () => {
    const azure = fakeAzure(), inits = [], inner = azure.fetch;
    azure.fetch = (url, init) => { inits.push(init); return inner(url, init); };
    return { azure, inits };
  };
  const directory = await temporary(t, 'azpr-v2-ca-');
  const caFile = join(directory, 'corp-root.pem');
  await writeFile(caFile, `Corporate root\n${rootCertificates[0]}\n`);
  const a = recording();
  const f = await fixture(t, { azure: a.azure, settings(s) { s.azure.proxy = 'http://corp:secret-word@127.0.0.1:3128'; s.azure.caFile = caFile; } });
  const receipt = await f.command('pr-check');
  assert.match(receipt, /\] READY/);
  assert.match(receipt, /\| Azure DevOps REST \| ok \| organization org, api-version 7\.1; proxy http:\/\/127\.0\.0\.1:3128 with credentials; 1 extra CA certificate\(s\) from azure\.caFile; PAT from azure\.pat in settings\.json \|/);
  assert.ok(!receipt.includes('secret-word') && !receipt.includes(caFile));
  assert.ok(a.inits.length >= 5 && a.inits.every(init => init.proxy === 'http://corp:secret-word@127.0.0.1:3128' && init.tls.ca.length === rootCertificates.length + 1));

  const b = recording();
  const g = await fixture(t, { azure: b.azure, settings(s) { s.azure.verifyTls = false; } });
  const insecure = await g.command('pr-check');
  assert.match(insecure, /\] READY/, 'Disabled verification is a warning, not a failure.');
  assert.match(insecure, /\| TLS verification \| WARNING \| Disabled by azure\.verifyTls: false\. Certificates are not checked/);
  assert.ok(b.inits.every(init => init.tls?.rejectUnauthorized === false && init.proxy === undefined));
  const plain = await fixture(t);
  assert.doesNotMatch(await plain.command('pr-check'), /proxy|TLS verification|Project boundary/, 'Defaults add nothing.');
});

test('/pr-check names the running installation and warns about another AZPR entry that does not run', async t => {
  const running = { id: 'azpr', source: { type: 'package', target: 'opencode-azure-devops-pr-review@0.3.0', version: '0.3.0' }, state: { status: 'active' }, features: { server: true } };
  const builtin = { id: 'opencode.builtin', source: { type: 'builtin' }, state: { status: 'active' }, features: { server: true } };
  const check = async plugins => (await fixture(t, plugins === undefined ? {} : { plugins })).command('pr-check');
  assert.match(await check(), /\| AZPR \| ok \| This OpenCode does not list its plugins, so the running version is not shown\. \|/);
  const single = await check([builtin, running]);
  assert.match(single, /\] READY/);
  assert.match(single, /\| AZPR \| ok \| Running opencode-azure-devops-pr-review@0\.3\.0\. \|/);
  const duplicate = { id: 'azpr', source: { type: 'package', target: 'opencode-azure-devops-pr-review@0.3.1', version: '0.3.1' }, state: { status: 'failed', error: 'Duplicate plugin ID: azpr' }, features: { server: true } };
  const twice = await check([builtin, running, duplicate]);
  assert.match(twice, /\] READY/, 'A second entry is a warning, not a failure.');
  assert.match(twice, /\| AZPR \| WARNING \| Another AZPR entry is configured but not running; keep one \(see Upgrading in the README\)\. Running opencode-azure-devops-pr-review@0\.3\.0; not running: opencode-azure-devops-pr-review@0\.3\.1 \(Duplicate plugin ID: azpr\)\. \|/);
  const local = { id: 'azpr', source: { type: 'local', path: '/home/someone/.config/opencode/plugins/azpr-v2' }, state: { status: 'active' }, features: { server: true } };
  const mixed = await check([local, { ...duplicate, source: running.source }]);
  assert.match(mixed, /\| AZPR \| WARNING \| Another AZPR entry .* Running a local source installation; not running: opencode-azure-devops-pr-review@0\.3\.0 \(Duplicate plugin ID: azpr\)\. \|/);
  assert.doesNotMatch(mixed, /someone/, 'No local path is shown.');
  assert.match(await check(() => { throw new Error('plugin list unavailable'); }), /\] READY[\s\S]*\| AZPR \| ok \| The plugin list could not be read \(plugin list unavailable\)\. \|/);
  // A Git specification with a token, quoted again by the host's load error, never reaches the conversation.
  const tokened = { id: 'azpr', source: { type: 'package', target: 'git+https://oauth2:SENTINEL_TOKEN@github.com/WTLAIB/opencode-azure-devops-pr-review-v2.git#v0.3.0', version: '6dcb4d2b2bd4c4f01c0c515062f5b0fcc84eecfd' }, state: { status: 'active' }, features: { server: true } };
  const unloaded = { source: { type: 'package', target: 'git+https://SECOND_TOKEN@github.com/WTLAIB/opencode-azure-devops-pr-review-v2.git?ref=QUERY_TOKEN#main' }, state: { status: 'failed', error: 'Plugin entrypoint not found: git+https://SECOND_TOKEN@github.com/WTLAIB/opencode-azure-devops-pr-review-v2.git?ref=QUERY_TOKEN#main' } };
  const masked = await check([tokened, unloaded]);
  assert.doesNotMatch(masked, /SENTINEL_TOKEN|SECOND_TOKEN|QUERY_TOKEN|oauth2/);
  assert.match(masked, /\| AZPR \| WARNING \| Another AZPR entry .* Running git\+https:\/\/\*\*\*@github\.com\/WTLAIB\/opencode-azure-devops-pr-review-v2\.git#v0\.3\.0 \(commit 6dcb4d2\); not running: git\+https:\/\/\*\*\*@github\.com\/WTLAIB\/opencode-azure-devops-pr-review-v2\.git\?\*\*\*#main \(/, 'The row is cut at 300 characters after the advice and both masked labels.');
});

test('/pr-check names the tested OpenCode version in its own row', async t => {
  const f = await fixture(t);
  const check = await f.command('pr-check');
  assert.match(check, new RegExp(`\\| OpenCode \\| ok \\| OpenCode ${TESTED}, the tested version\\. \\|`));
});

test('another OpenCode version from the earliest supported one on, or one that is no release number or is not reported, is a note in /pr-check, not a warning; review receipts carry no host notice', async t => {
  // Reviews run on an OpenCode V2 host that provides what AZPR needs, which AZPR checks when it loads and when a
  // command starts: a warning would say that something is wrong where nothing is.
  for (const version of [...(MINIMUM_HOST_VERSION === TESTED_HOST_VERSION ? [] : [MINIMUM_HOST_VERSION]), '2.99.0', '0.0.0-dev-202611260101', null]) {
    const host = version === null ? 'OpenCode did not report its version' : `OpenCode ${version.replaceAll('.', '\\.')}`;
    const f = await fixture(t, { version });
    const check = await f.command('pr-check');
    assert.match(check, /\] READY/, String(version));
    assert.match(check, new RegExp(`\\| OpenCode \\| ok \\| ${host}\\. Note: AZPR is tested with ${TESTED}\\. Reviews run on an OpenCode V2 host that provides what AZPR needs; AZPR checks that when it loads and when a command starts, and refuses a command it cannot run\\. \\|`), String(version));
    assert.doesNotMatch(check, /\| OpenCode \| WARNING \|/, String(version));
    // A receipt names its debug directory, below the fixture's: that path is the machine's, no word about the host.
    const review = (await f.command('pr-review', f.azure.prUrl(), 'review')).split(f.directory).join('<directory>');
    assert.match(review, /\] COMPLETE/, String(version));
    assert.doesNotMatch(check.split(f.directory).join('<directory>') + review, /Host notice|differs from the tested/, String(version));
    assert.doesNotMatch(review, /tested with|the tested version/, `${version}: a review receipt does not repeat the host version.`);
    for (const text of [version ?? 'did not report its version', TESTED_HOST_VERSION]) assert.ok(!review.includes(text), `${version}: the review receipt names ${text}.`);
  }
});

test('an OpenCode release before the earliest supported one is a warning in /pr-check, which stays READY, and refuses nothing', async t => {
  // AZPR no longer knows how such a host works, so it says so where a person checks; whether a command can run is
  // still decided by what the host provides, and a review receipt says nothing of the host.
  for (const version of ['2.4.6', '2.2.5', '2.4.6+build.1']) {
    const f = await fixture(t, { version });
    const check = await f.command('pr-check');
    assert.match(check, /\] READY/, version);
    assert.ok(check.includes(`| OpenCode | WARNING | OpenCode ${version} is earlier than ${MINIMUM_HOST_VERSION}, the earliest release AZPR supports. Update OpenCode; AZPR is tested with ${TESTED_HOST_VERSION}. |`), version);
    // A receipt names its debug directory, below the fixture's: that path is the machine's, no word about the host.
    const review = (await f.command('pr-review', f.azure.prUrl(), 'review')).split(f.directory).join('<directory>');
    assert.match(review, /\] COMPLETE/, version);
    assert.doesNotMatch(review, /Host notice|earliest release|tested with|the tested version/, `${version}: a review receipt does not repeat the host version.`);
    for (const text of [version, MINIMUM_HOST_VERSION, TESTED_HOST_VERSION]) assert.ok(!review.includes(text), `${version}: the review receipt names ${text}.`);
  }
});

test('a host that lacks a method the review workflow needs fails the command with its name, before anything starts', async t => {
  const f = await fixture(t, { sessionInterrupt: false });
  // The host shows a command's error to the person who typed it.
  await assert.rejects(f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: f.azure.prUrl() } }), /^Error: \[AZPR\] OpenCode does not provide session\.interrupt; the review workflow is unavailable\.$/);
  assert.equal(f.notices.filter(notice => /\] STARTED /.test(notice.text)).length, 0, 'Nothing started.');
  assert.equal(f.calls.filter(call => call.kind === 'create').length, 0, 'No session was created.');
});

test('a host without the model catalog starts the run, which ends INCOMPLETE and names it', async t => {
  // The catalog is asked for at the readiness check every run begins with, after its STARTED notice; AZPR registers
  // without it.
  const f = await fixture(t, { modelList: false });
  const receipt = await f.command('pr-review', f.azure.prUrl(), 'review');
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\nReason \(workflow\): \[AZPR\] OpenCode does not provide model\.list; readiness checks is unavailable\.\n/);
  assert.equal(f.notices.filter(notice => /\] STARTED \/pr-review /.test(notice.text)).length, 1, 'The run started.');
  assert.equal(f.calls.filter(call => call.kind === 'create').length, 0, 'No session was created.');
});

test('a host without the permission hook gets a /pr-check warning about the project boundary; reviews still run', async t => {
  const f = await fixture(t, { permissionHook: false });
  const check = await f.command('pr-check');
  assert.match(check, /\] READY/, 'A missing permission hook is a warning, not a failure.');
  assert.match(check, new RegExp(`\\| Project boundary \\| WARNING \\| This OpenCode has no permission hook, so AZPR cannot keep private reviewers' native read, glob and grep inside the project; .* OpenCode ${TESTED}, the tested version, has the hook\\. \\|`));
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'review'), /\] COMPLETE/);
});

test('an unusable azure.caFile, or proxy and TLS settings on a runtime whose fetch ignores them, stop loading', async t => {
  const directory = await temporary(t, 'azpr-v2-transport-');
  await cp(new URL('src/prompts', ROOT), join(directory, 'prompts'), { recursive: true });
  const settings = JSON.parse(await readFile(new URL('config/settings.example.json', ROOT), 'utf8'));
  settings.models.review.reviewers = ['fixture/review-a', 'fixture/review-b'];
  settings.azure = { ...settings.azure, organization: 'org', pat: FAKE_PAT };
  const load = async (azure, options = { fetch: fakeAzure().fetch }) => {
    await writeFile(join(directory, 'settings.json'), JSON.stringify({ ...settings, azure: { ...settings.azure, ...azure } }));
    return setupAzurePrReview({}, directory, { stateDirectory: join(directory, 'state'), ...options });
  };
  const ca = name => join(directory, name);
  await writeFile(ca('empty.pem'), 'no certificate in this file\n');
  await writeFile(ca('broken.pem'), '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n');
  await assert.rejects(load({ caFile: ca('missing.pem') }), /azure\.caFile could not be read \(ENOENT\)/);
  await assert.rejects(load({ caFile: ca('empty.pem') }), /azure\.caFile contains no PEM certificate/);
  await assert.rejects(load({ caFile: ca('broken.pem') }), /Certificate 1 in azure\.caFile is not a valid PEM certificate/);
  // Node's own fetch would silently bypass the proxy; only Bun (OpenCode) or an injected fetch may use these settings.
  assert.equal(typeof process.versions.bun, 'undefined');
  for (const azure of [{ proxy: 'http://127.0.0.1:3128' }, { verifyTls: false }]) {
    await assert.rejects(load(azure, {}), /need OpenCode's Bun runtime, whose fetch applies per-request proxy and TLS options/);
  }
});

test('azure.patFile: the PAT comes from an owner-only file and is never shown; a changed file blocks new runs only', async t => {
  const directory = await temporary(t, 'azpr-v2-patfile-');
  const patFile = join(directory, 'pat');
  await writeFile(patFile, `${FAKE_PAT}\n`, { mode: 0o600 });
  const { entered, release, pause } = gate(t);
  const f = await fixture(t, { settings(s) { s.azure.pat = ''; s.azure.patFile = patFile; },
    async during({ role }) { if (role === 'azpr-review-rating') { await pause(); } } });
  // The fake service accepts only the PAT from the file.
  const check = await f.command('pr-check');
  assert.match(check, /\] READY/);
  assert.match(check, /\| Azure DevOps REST \| ok \| organization org, api-version 7\.1; PAT from azure\.patFile \|/);
  assert.ok(!check.includes(FAKE_PAT) && !check.includes(patFile), 'Neither the PAT nor the file path is shown.');
  const running = f.command('pr-review', f.azure.prUrl(), 'origin-a');
  await entered.promise;
  // A replaced PAT is used only after a restart, as with settings; the running review is unaffected.
  await writeFile(patFile, 'rotated-fixture-pat-0123456789abcdefghijk\n', { mode: 0o600 });
  release.resolve();
  assert.match(await running, /\] COMPLETE/);
  const blocked = await f.command('pr-review', f.azure.prUrl(), 'origin-b');
  assert.match(blocked, /azure\.patFile changed since OpenCode loaded it\. Restart the OpenCode service \(opencode service restart\) to use the new PAT/);
  assert.ok(!blocked.includes('rotated-fixture-pat'), 'The new PAT is not shown either.');
  // A file that became readable by others also blocks new runs.
  await writeFile(patFile, `${FAKE_PAT}\n`);
  await chmod(patFile, 0o644);
  assert.match(await f.command('pr-check', f.azure.prUrl(), 'origin-c'), /azure\.patFile could not be used \(group or others may access it; run chmod 600 on it\)/);
});

test('an unusable azure.patFile stops loading and never shows its content', async t => {
  const directory = await temporary(t, 'azpr-v2-patfile-');
  await cp(new URL('src/prompts', ROOT), join(directory, 'prompts'), { recursive: true });
  const settings = JSON.parse(await readFile(new URL('config/settings.example.json', ROOT), 'utf8'));
  settings.models.review.reviewers = ['fixture/review-a', 'fixture/review-b'];
  const load = async patFile => {
    await writeFile(join(directory, 'settings.json'), JSON.stringify({ ...settings, azure: { ...settings.azure, organization: 'org', pat: '', patFile } }));
    return setupAzurePrReview({}, directory, { stateDirectory: join(directory, 'state'), fetch: fakeAzure().fetch });
  };
  const file = async (name, content, mode = 0o600) => { const path = join(directory, name); await writeFile(path, content); await chmod(path, mode); return path; };
  await assert.rejects(load(join(directory, 'missing')), /azure\.patFile could not be used \(not found\)/);
  await assert.rejects(load(await file('shared', FAKE_PAT, 0o640)), /azure\.patFile could not be used \(group or others may access it; run chmod 600 on it\)/);
  await symlink(await file('target', FAKE_PAT), join(directory, 'link'));
  await assert.rejects(load(join(directory, 'link')), /azure\.patFile could not be used \(a symbolic link\)/);
  await mkdir(join(directory, 'folder'), { mode: 0o700 });
  await assert.rejects(load(join(directory, 'folder')), /azure\.patFile could not be used \(not a regular file\)/);
  await assert.rejects(load(await file('large', 'x'.repeat(5000))), /azure\.patFile could not be used \(larger than 4 KB\)/);
  // A FIFO is refused at once: waiting for a writer would hang loading and every later command.
  const fifo = join(directory, 'fifo');
  execFileSync('mkfifo', ['-m', '600', fifo]);
  const pending = load(fifo).then(() => null, error => error);
  let timer;
  try {
    const outcome = await Promise.race([pending, new Promise(resolve => { timer = setTimeout(() => resolve('timeout'), 5000); })]);
    assert.notEqual(outcome, 'timeout', 'Loading must not wait for a writer on a FIFO.');
    assert.match(outcome?.message ?? '', /azure\.patFile could not be used \(not a regular file\)/);
  } finally {
    clearTimeout(timer);
    // Release a reader that a broken check left waiting, so the test process can still exit.
    try { closeSync(openSync(fifo, fsConstants.O_WRONLY | fsConstants.O_NONBLOCK)); } catch {}
    await pending;
  }
  for (const [name, content, problem] of [['placeholder', 'YOUR_PERSONAL_ACCESS_TOKEN_0123456789', /still a placeholder/], ['two', `${FAKE_PAT} ${FAKE_PAT}`, /one token/], ['empty', '\n', /one token/]]) {
    const error = await load(await file(name, content)).then(() => null, caught => caught);
    assert.match(error?.message ?? '', /azure\.patFile must hold only the Azure DevOps PAT/);
    assert.match(error.message, problem);
    assert.ok(!error.message.includes(content.trim() || '\u0000'), 'The error never contains the content.');
  }
  // A good file passes; loading then stops only because this bare context offers no host APIs.
  await assert.rejects(load(await file('good', `  ${FAKE_PAT}  \n`)), /AZPR registration is unavailable/);
});

test('an azure.patFile owned by another user is refused, also where only its owner may read it', async t => {
  const patFile = join(await temporary(t, 'azpr-v2-patfile-'), 'pat');
  await writeFile(patFile, `${FAKE_PAT}\n`, { mode: 0o600 });
  assert.equal(await readPatFile(patFile), FAKE_PAT);
  // Only root can give a file away, so this process is another user than the file's owner.
  const user = process.getuid();
  t.mock.method(process, 'getuid', () => user + 1);
  await assert.rejects(readPatFile(patFile), error => {
    assert.match(error.message, /azure\.patFile could not be used \(owned by another user\)/);
    assert.ok(!error.message.includes(FAKE_PAT), 'The error never contains the content.');
    return true;
  }, 'A PAT file of another user must be refused.');
});

test('an OpenCode release before the earliest supported one refuses no /pr-comment: a preview, --show and --publish run as on any other', async t => {
  const f = await fixture(t, { version: '2.4.6' });
  assert.match(await f.command('pr-check'), /\| OpenCode \| WARNING \| OpenCode 2\.4\.6 is earlier than /, 'The host is an earlier release.');
  const review = reviewId(await f.command());
  const run = status => new RegExp(`^\\[AZPR [a-f0-9]{8}\\] ${status}; source review=${review}\\n`);
  for (const [args, answer] of [['', run('PREVIEW')], ['--show', new RegExp(`^\\[AZPR\\] Saved preview of review ${review}, `)], ['--publish', run('POSTED')]]) {
    assert.match(await f.command('pr-comment', args).catch(error => error.message), answer, `/pr-comment ${args}`);
  }
  assert.ok(f.azure.state.threads.length > 0, 'The comments are on the PR.');
});

test('azure.proxy and azure.verifyTls shape AZPR\'s own requests and leave the environment of the OpenCode process as it was', async t => {
  // An environment of this test's own, without what another load could have left in it.
  const before = process.env;
  t.after(() => { process.env = before; });
  for (const [what, change] of [['azure.proxy', { proxy: 'http://corp:other-word@127.0.0.1:3129' }], ['azure.verifyTls: false', { verifyTls: false }]]) {
    process.env = Object.fromEntries(Object.entries(before).filter(([name]) => !/proxy|^NODE_(?:TLS|EXTRA)_/i.test(name)));
    const found = { ...process.env };
    const f = await fixture(t, { settings(s) { Object.assign(s.azure, change); } });
    assert.match(await f.command('pr-check'), /\] READY/, what);
    assert.deepEqual({ ...process.env }, found, `${what} changes no environment variable: every other connection of the process, and its shells, would follow it.`);
  }
});

test('a review whose PR moved posts every comment of its preview, also those of findings in files that changed since', async t => {
  const f = await fixture(t);
  f.azure.state.delta = ['/src/Main.java'];
  f.azure.state.afterVersions = { head: 'c'.repeat(40) };
  const review = reviewId(await f.command());
  assert.deepEqual((await savedReview(f, review)).final.sourceMoved.findings, ['F-1', 'F-2'], 'Both findings are in a file that Azure DevOps lists as changed.');
  const posted = await f.command('pr-comment', '--publish');
  assert.match(posted, /\] POSTED/);
  assert.equal(f.azure.state.threads.length, 3, 'The summary and the comment of each finding are posted: the list of changed files leaves none out.');
});

test('a changed settings file does not block the comment commands that start no run: --show and --list answer', async t => {
  const f = await fixture(t);
  const review = reviewId(await f.command());
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  await writeFile(join(f.directory, 'settings.json'), JSON.stringify(f.settings) + '\n');
  assert.match(await commentAnswer(f, ''), /settings\.json changed since OpenCode loaded it/, 'The change is one that blocks a new run.');
  assert.match(await commentAnswer(f, '--show'), new RegExp(`^\\[AZPR\\] Saved preview of review ${review}`), '--show still answers.');
  assert.match(await commentAnswer(f, '--list'), new RegExp(`^\\[AZPR\\] Reviews saved for this conversation \\(1\\)[\\s\\S]*- review ${review} `), '--list still answers.');
});

test('a comment command that an adjusted review refuses still saves the choice of that review', async t => {
  let failPlanning = false;
  const { azure, url } = twoPullRequests();
  const f = await fixture(t, { azure, answer: ({ role }) => failPlanning && ROLES[role].format === 'comment-plan' ? { $provider: 401 } : undefined });
  const a = reviewId(await f.command('pr-review', url(123)));
  const [first] = previewIds(await f.command('pr-comment', ''));
  const b = reviewId(await f.command('pr-review', url(456)));
  const refused = async (args, reason) => {
    await f.command('pr-comment', `${b} --show`);
    assert.ok((await savedReview(f, b)).usedAt > (await savedReview(f, a)).usedAt, 'The other review is the current one before.');
    assert.match(await commentAnswer(f, args), reason);
    await eventually(async () => (await savedReview(f, a)).usedAt > (await savedReview(f, b)).usedAt, `The choice made by "/pr-comment ${args}" is not saved with the review.`);
  };
  failPlanning = true;
  assert.match(await f.command('pr-comment', `${a} --exclude ${first}`), /\] INCOMPLETE/);
  await refused(`${a} --publish`, /was adjusted and has no preview planned since/);
  failPlanning = false;
  assert.match(await f.command('pr-comment', a), /\] PREVIEW/);
  assert.match(await f.command('pr-comment', `${a} --publish`), /\] POSTED/);
  await refused(a, /adjusted preview has started, so it is not planned again/);
  // After a restart a command without an ID acts on it.
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure });
  assert.match(await g.command('pr-comment', '--list'), new RegExp(`- review ${a} \\(/pr-review\\) of PR #123 [^\\n]*; current\\n`));
});

test('a PR that was abandoned before its review is checked and reviewed like an active one', async t => {
  const f = await fixture(t);
  f.azure.state.status = 'abandoned';
  const check = await f.command('pr-check');
  assert.match(check, /\| PR metadata \| WARNING \| PR #123 is abandoned; head bbbbbbbbbbbb, base aaaaaaaaaaaa\. Reviews and comments work on it as on an active PR \|/, 'The check names the status as a warning, not as a failure.');
  assert.match(check, /\] READY/, 'The check calls an abandoned PR ready.');
  assert.match(await f.command(), COMPLETE, 'An abandoned PR is reviewed.');
});

test('an adjustment and the preview it drops are one save: no record on disk has the adjustment beside the earlier preview', async t => {
  const records = [];
  let watching = null;
  // Before each save of the review, what the save before it left on disk.
  const f = await fixture(t, { files: ['/src/Main.java'], async reviewSaveHook(id) { if (id === watching) records.push(await savedReview(f, id)); } });
  const review = reviewId(await f.command());
  const [first] = previewIds(await f.command('pr-comment', ''));
  const places = record => (record.plan?.comments ?? []).flatMap(comment => comment.findingIds ?? [comment.findingId]);
  assert.ok(places(await savedReview(f, review)).includes(first), 'The preview before the adjustment has a comment for the finding.');
  watching = review;
  assert.match(await f.command('pr-comment', `${review} --exclude ${first}`), /\] PREVIEW/);
  records.push(await savedReview(f, review));
  const adjusted = records.filter(record => record.adjustments?.excluded.includes(first));
  assert.ok(adjusted.some(record => record.plan === null), 'The adjustment was on disk before its new preview was.');
  assert.deepEqual(adjusted.filter(record => places(record).includes(first)), [], 'No saved record has the finding excluded and still a comment for it.');
});

test('the empty preview of a review whose findings are all excluded is dropped as well where it cannot be saved', async t => {
  let saves = null;
  const f = await fixture(t, { files: ['/src/Main.java'], reviewSaveHook() { if (saves !== null && ++saves > 1) throw new Error('Fixture save refused'); } });
  const review = reviewId(await f.command());
  const ids = previewIds(await f.command('pr-comment', ''));
  // The adjustment is the first save of the command; the preview that follows it, and every later save, is refused.
  saves = 0;
  const prompts = f.prompts().length, failed = await f.command('pr-comment', `${review} --exclude ${ids.join(',')}`);
  assert.match(failed, /\] INCOMPLETE/, 'A preview that could not be saved is no result.');
  assert.ok(failed.includes(`The new preview of review ${review} could not be saved (Fixture save refused); it was dropped, so nothing can be posted from it.`), failed);
  assert.equal(f.prompts().length, prompts, 'No model was asked: every finding is excluded.');
  assert.match(await f.command('pr-comment', `${review} --show`), /has no saved preview/);
  saves = null;
  const saved = await savedReview(f, review);
  assert.deepEqual([saved.adjustments.excluded, saved.plan], [ids, null], 'The saved state is the adjustment without a preview.');
});

test('a comment on the PR whose text differs from the preview\'s is never changed there, whether or not a person adjusted the review', async t => {
  let reworded = false;
  const f = await fixture(t, { files: ['/src/Main.java'], answer(input) {
    if (!reworded || ROLES[input.role].format !== 'comment-plan') return undefined;
    const plan = defaultAnswer(input);
    return { ...plan, comments: plan.comments.map(comment => ({ ...comment, body: `${comment.body}\n\nSaid in other words.` })) };
  } });
  assert.match(await f.command('pr-comment', `${reviewId(await f.command())} --publish`), /\] POSTED/);
  const posted = clone(f.azure.state.threads), sent = f.azure.state.calls.length;
  assert.ok(posted.length > 1, 'Inline comments and the summary are on the PR.');
  const untouched = what => {
    assert.deepEqual(f.azure.state.calls.slice(sent).filter(call => call.method !== 'GET').map(call => [call.method, call.path]), [], `${what}: nothing is written to the PR.`);
    assert.deepEqual(f.azure.state.threads, posted, `${what}: the posted comments are as they were.`);
  };
  reworded = true;
  const plain = reviewId(await f.command());
  assert.match(await f.command('pr-comment', plain), /Said in other words\./, 'The new preview has another text.');
  assert.match(await f.command('pr-comment', `${plain} --publish`), /ALREADY_PRESENT/);
  untouched('A review nobody adjusted');
  const adjusted = reviewId(await f.command()), [first] = previewIds(await f.command('pr-comment', ''));
  assert.match(await f.command('pr-comment', `${adjusted} --severity ${first}=medium`), /\] PREVIEW/);
  assert.match(await f.command('pr-comment', `${adjusted} --publish`), /Already on the PR with earlier text/);
  untouched('An adjusted review');
});

test('an adjustment that a panel step sends once publication has begun is refused like a typed one, also with the word for the comments as they are now', async t => {
  const f = await fixture(t);
  const review = reviewId(await f.command());
  assert.match(await f.command('pr-comment', '--publish'), /\] POSTED; /);
  const again = await f.command('pr-comment', ''), word = f.notices.findLast(notice => notice.text === again).metadata.azpr.next.state;
  assert.match(word, /^[a-f0-9]{12}$/);
  const [id] = (await savedReview(f, review)).final.dispositions.filter(row => row.status === 'REPORTED').map(row => row.id), prompts = f.prompts().length;
  const answer = text => f.command('pr-comment', text).then(receipt => `taken: ${receipt.slice(0, 200)}`, error => error.message);
  for (const adjust of [`--exclude ${id}`, `--severity ${id}=low`, '--reset']) {
    const typed = await answer(`${review} ${adjust}`);
    assert.match(typed, new RegExp(`Publication of review ${review}'s comments has started, so its findings can no longer be adjusted`), adjust);
    assert.equal(await answer(`${review} ${adjust} --seen ${word}`), typed, `${adjust} of the panel is answered like the typed one.`);
  }
  assert.equal(f.prompts().length, prompts, 'Nothing was planned.');
  assert.equal(Object.hasOwn(await savedReview(f, review), 'adjustments'), false, 'Nothing was saved.');
  // The word was the current one: a step that is not an adjustment is taken with it.
  assert.match(await f.command('pr-comment', `${review} --publish --seen ${word}`), /\] POSTED; /);
});

test('the variant persistent is told by its name also of a model that the catalog does not have, by /pr-check and by the command', async t => {
  const f = await fixture(t, { settings(s) { s.models.review.reviewers[1] = 'fixture/absent#persistent'; s.models.deep.rater = 'fixture/absent#persistent'; } });
  const list = f.context.model.list;
  f.context.model.list = async () => ({ data: (await list()).data.filter(model => model.id !== 'absent') });
  const named = label => `The selected ${label} model names the variant persistent, which AZPR cannot use: `;
  const check = await f.command('pr-check');
  for (const [text, label] of [[check, 'review.reviewers[1]'], [check, 'deep.rater'], [await f.command(), 'review.reviewers[1]'], [await f.command('pr-deep'), 'deep.rater']]) {
    assert.ok(text.includes(named(label)), `${label}: ${text}`);
    assert.doesNotMatch(text, /unavailable in the host catalog/, label);
  }
  assert.equal(f.sessions.size, 0);
});

test('the receipt of a publication that posted only a part names the next round and offers it', async t => {
  const f = await fixture(t);
  await f.command();
  let failures = 1;
  f.azure.state.fail.createThread = () => { if (failures-- > 0) return azureError(503, 'ServiceUnavailableException', 'Service temporarily unavailable.'); };
  const partial = await f.command('pr-comment', '--publish');
  assert.match(partial, /\] PARTIALLY_POSTED; /);
  assert.equal(receiptParts(partial).round, nextRound('/pr-review --since'));
  assert.equal(offersRound(f, partial), roundSent('--no-comment'));
});
