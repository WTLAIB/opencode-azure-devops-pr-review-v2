// The runtime's tests, in parts (tests/runtime-*.test.mjs). This part: comment planning, and a run's sessions and their deletion.
import test from 'node:test';
import assert from 'node:assert/strict';
import fsPromises, { chmod, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROLES } from '../src/config.mjs';
import { inlineMarker } from '../src/comments.mjs';
import { COMMENT_TURN_CHARACTERS, PAGE_CHARACTERS } from '../src/comment-data.mjs';
import { createReviewStore } from '../src/store.mjs';
import { fakeAzure, azureError, FAKE_PAT } from './fake-azure.mjs';
import {
  COMPLETE, SINCE_HEAD, UNSETTLED_ABORT_MS, defaultAnswer, defect, deferred, draftSession, eventually, findingPerFile,
  fixture, garbled, oldReviews, quickSettings, repeating, reportSession, reviewId,
  runFiles, savedReview, savedReviews, sessionRecords, sleep, stageRecords, within, gate, unplacedAnswer, unansweredDeletion, temporary,
  instructionLoad, placeSystem
} from './runtime-fixture.mjs';
import { replaced } from './replaced.mjs';
import { renderOtherPlaces, commentAttribution } from '../src/attribution.mjs';

test('planning gets runtime-read discussions and source; transient thread reads are retried and logged', async t => {
  const f = await fixture(t);
  await f.command();
  f.azure.state.threads.push({ id: 7, status: 'active', comments: [{ content: 'Human note on the guard', commentType: 'text', author: { displayName: 'Ann' } }, { content: 'Ann voted 10', commentType: 'system' }], threadContext: { filePath: '/src/Main.java', rightFileStart: { line: 1 } } });
  let failures = 1;
  f.azure.state.fail.threads = () => { if (failures-- > 0) return azureError(503, 'ServiceUnavailableException', 'Try again.'); };
  const receipt = await f.command('pr-comment', '--publish');
  assert.match(receipt, /\] POSTED/);
  const planner = f.sessionsFor('azpr-review-comment-plan')[0];
  assert.equal(planner.packet.discussionsRead, true);
  assert.deepEqual(planner.packet.existingDiscussions.map(d => [d.threadId, d.author, d.comments]), [[7, 'Ann', 1]]);
  assert.match(planner.packet.sourceExcerpts[0].text, /^1 \| fixture code/);
  assert.equal(planner.packet.evidenceIndex, undefined);
  assert.equal(planner.packet.snapshot.commits, undefined, 'Commit messages are review context, not planning input.');
  const debug = /Private debug directory: ([^\n]+)/.exec(receipt)?.[1];
  const raw = await readFile(join(debug, 'azure-calls.jsonl'), 'utf8');
  const calls = raw.trim().split('\n').map(line => JSON.parse(line));
  assert.ok(calls.some(call => call.call === 'PR threads' && !call.ok && call.status === 503 && call.willRetry), 'The transient failure is logged and retried.');
  assert.ok(calls.some(call => call.call === 'thread creation' && call.ok && call.contentCharacters > 0));
  assert.ok(calls.every(call => !('content' in call) && !('body' in call)), 'Comment bodies are never logged.');
  for (const secret of [FAKE_PAT, Buffer.from(':' + FAKE_PAT).toString('base64')]) {
    for (const file of await readdir(debug)) assert.ok(!(await readFile(join(debug, file), 'utf8')).includes(secret), `${file} must not contain the PAT.`);
  }
  assert.equal(JSON.parse(await readFile(join(debug, 'result.json'), 'utf8')).azureRetries, 1);
});

// A preview: its receipt, the files it asked Azure DevOps for and what its planners were sent, in a fixed order.
const previewed = async (f, id = '') => {
  const calls = f.azure.state.calls.length, prompts = f.prompts().length;
  const receipt = await f.command('pr-comment', id);
  assert.match(receipt, /\] PREVIEW/);
  const inputs = f.prompts().slice(prompts).map(call => call.text).sort();
  return { inputs, asked: f.azure.state.calls.slice(calls).filter(call => call.route === 'items').map(call => `${call.query['versionDescriptor.version']}:${call.query.path}`).sort(),
    excerpts: inputs.flatMap(text => JSON.parse(text).sourceExcerpts ?? []) };
};

test('a preview asks Azure DevOps for no file that a reviewer read, also after a restart', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'], answer = findingPerFile(files);
  const f = await fixture(t, { files, answer });
  const id = reviewId(await f.command());
  const first = await previewed(f);
  assert.deepEqual([first.asked, [...new Set(first.excerpts.map(item => item.path))].sort()], [[], files]);
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure: f.azure, answer });
  const again = await previewed(g, id);
  assert.deepEqual([again.asked, again.excerpts], [[], first.excerpts]);
});

test('planners are sent the same whether a file\'s text was saved by the review or comes from Azure DevOps, which is asked only where the saved text is missing or damaged', async t => {
  // Texts that a save or a second decoding could change, each longer than the range that the first reader is shown.
  const sources = {
    '/src/A.java': Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('fixture code\r\nsecond\rstill second\r\n\r\nlast, without a line end')]),
    '/src/B.java': Buffer.concat([Buffer.from('fixture code\nno UTF-8: '), Buffer.from([0xff, 0xc3, 0x28]), Buffer.from('\n雪 \u2028 end\n\n')]),
    '/src/C.java': `fixture code\n${Array.from({ length: 600 }, (_, line) => `line ${line + 2}\n`).join('')}`,
  };
  const files = Object.keys(sources);
  const f = await fixture(t, { files, answer: findingPerFile(files), azure: fakeAzure({ files, sources }),
    async during({ role, turn, invoke, session }) {
      if (ROLES[role].format === 'initial' && !turn) for (const path of files) await invoke(session, 'azpr_read_file', { path, version: 'head', startLine: 1, endLine: 1 });
    } });
  const id = reviewId(await f.command());
  const saved = await previewed(f);
  assert.deepEqual([saved.asked, [...new Set(saved.excerpts.map(item => item.path))].sort()], [[], files]);
  const observed = new Map((await savedReview(f, id)).toolText.map(item => [item.input.path, item.outputRef]));
  assert.deepEqual([...observed.keys()].sort(), files);
  const pagesFiles = async ({ file }) => (await readdir(join(file, '..'))).filter(name => name.startsWith(file.split('/').at(-1))).map(name => join(file, '..', name));
  // An object alone that is damaged is restored from its pages, so nothing is asked for it.
  for (const { file } of observed.values()) await writeFile(file, 'fixture code\ndamaged\n');
  assert.deepEqual(await previewed(f), saved);
  // The value of A is damaged in every file of it, that of B is gone; C is as it was saved.
  for (const file of await pagesFiles(observed.get('/src/A.java'))) await writeFile(file, 'fixture code\ndamaged\n');
  for (const file of await pagesFiles(observed.get('/src/B.java'))) await rm(file);
  const mended = await previewed(f), head = f.azure.state.head;
  assert.deepEqual(mended.asked, [`${head}:/src/A.java`, `${head}:/src/B.java`]);
  assert.deepEqual(mended.inputs, saved.inputs);
});

test('when Azure DevOps refuses to read files, planners are sent what they are sent otherwise: the excerpts of the text the review saved, and with them the findings that may share a comment', async t => {
  const files = ['/src/A.java', '/src/B.java'];
  const f = await fixture(t, { files, answer: findingPerFile(files) });
  await f.command();
  const read = await previewed(f);
  f.azure.state.fail.items = () => azureError(403, 'AccessDeniedException', 'Refused.');
  const refused = await previewed(f);
  assert.deepEqual([refused.asked, refused.inputs], [[], read.inputs]);
  assert.deepEqual([...new Set(refused.excerpts.map(item => `${item.path} ${item.text.split('\n')[0]}`))].sort(), files.map(path => `${path} 1 | fixture code`));
  // Without a file's text no finding of it is offered for a comment of several.
  assert.ok(refused.inputs.some(text => JSON.parse(text).repeatCandidates?.length), 'The planner is offered findings that may share a comment.');
});

test('a preview asks Azure DevOps for the file of a finding that no reviewer of its review read, at that review\'s commit', async t => {
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java'] });
  await f.command();
  // The next review carries the findings of A.java and gives its reviewers B.java alone.
  f.azure.push({ head: SINCE_HEAD, sources: { '/src/B.java': 'fixture code\nchanged\n' } });
  assert.match(await f.command('pr-review', `${f.azure.prUrl()} --since`), COMPLETE);
  // The PR moves once more, and A.java with it: the preview reads the file as that review read the others.
  f.azure.push({ head: '9'.repeat(40), sources: { '/src/A.java': 'fixture code\nof a later commit\n' } });
  const preview = await previewed(f);
  assert.deepEqual(preview.asked, [`${SINCE_HEAD}:/src/A.java`]);
  assert.deepEqual([...new Set(preview.excerpts.map(item => `${item.path} ${item.text.split('\n')[1]}`))].sort(), ['/src/A.java 2 | second line of /src/A.java', '/src/B.java 2 | changed']);
});

test('comment pages are planned two at a time, never more than parallelSessions; planner evidence carries its page', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'];
  for (const parallelSessions of [4, 1]) {
    let inFlight = 0, most = 0;
    const together = deferred(), reviewers = findingPerFile(files);
    const f = await fixture(t, { files, settings: settings => { settings.workflow.parallelSessions = parallelSessions; },
      answer: input => { if (input.role === 'azpr-review-comment-plan' && input.turn === 0 && input.packet.commentWork.kind === 'plan') inFlight--; return reviewers(input); },
      async during({ role, packet, session, turn, invoke }) {
        // The grouping pass runs alone, before the pages.
        if (role !== 'azpr-review-comment-plan' || turn || packet.commentWork.kind !== 'plan') return;
        most = Math.max(most, ++inFlight);
        await invoke(session, 'azpr_read_file', { path: '/src/A.java', version: 'head' });
        // A planner waits, briefly, for a second one to start.
        if (inFlight === 2) together.resolve();
        await Promise.race([together.promise, sleep(200)]);
      } });
    const id = reviewId(await f.command());
    const receipt = await f.command('pr-comment', '');
    assert.match(receipt, /\] PREVIEW/);
    const lanes = Math.min(2, parallelSessions);
    assert.equal(most, lanes, `parallelSessions ${parallelSessions}`);
    const planners = f.sessionsFor('azpr-review-comment-plan');
    assert.deepEqual(planners.map(session => session.packet.commentWork.kind), ['group', 'plan', 'plan'], 'Findings in three files: one grouping pass, then the pages.');
    assert.deepEqual(planners.slice(1).map(session => session.packet.commentWork.page).sort(), [1, 2], 'Six findings fill two pages.');
    assert.deepEqual(f.calls.filter(call => call.kind === 'create' && call.agent === 'azpr-review-comment-plan').map(call => call.title.replace(/^\[AZPR [a-f0-9]{8}\] /, '')).sort(),
      ['Comment plan (grouping)', 'Comment plan (page 1 of 2)', 'Comment plan (page 2 of 2)']);
    const saved = await savedReview(f, id);
    assert.equal(saved.commentEvidence.length, 2);
    assert.ok(saved.commentEvidence.every(item => item.page === f.sessions.get(item.sessionID).packet.commentWork.page), 'The runtime tags each planner tool result with its page.');
    const debug = /Private debug directory: ([^\n]+)/.exec(receipt)[1];
    assert.equal(JSON.parse(await readFile(join(debug, 'comment-plan.json'), 'utf8')).parallelPages, lanes);
  }
});

test('when a planning page fails, the page already running finishes before the command reports the failure', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'];
  const failed = deferred(), reviewers = findingPerFile(files);
  const f = await fixture(t, { files,
    answer: input => {
      if (input.role === 'azpr-review-comment-plan' && input.packet.commentWork.page === 2) { failed.resolve(); return { $provider: 401 }; }
      return reviewers(input);
    },
    async during({ role, packet, turn }) {
      // Page 1 is still running when page 2 fails.
      if (role === 'azpr-review-comment-plan' && packet.commentWork.page === 1 && !turn) { await within(failed.promise); await sleep(100); }
    } });
  const id = reviewId(await f.command());
  const receipt = await f.command('pr-comment', '');
  assert.match(receipt, /\] INCOMPLETE/);
  const planners = (await stageRecords(receipt)).filter(stage => stage.stage === 'comment-plan' && stage.commentWork.kind === 'plan');
  assert.deepEqual(planners.map(stage => [stage.commentWork.page, stage.status]).sort(), [[1, 'READY'], [2, 'FAILED']], 'The running page finished; the failed page was not retried.');
  const saved = await savedReview(f, id);
  assert.equal(saved.plan, null);
  // The page that is still running is asked for no correction once the other has failed: its answer, also one
  // that cannot be read, is taken as its last turn would take it, and no further model turn is spent on a plan
  // that will not be made. While no page has failed, such an answer gets its correction turn as ever.
  // The failure counts from the moment the stage knows that no new session will be tried, while the failed
  // session is still being stopped: page 1 answers during that, with the stop held open, and is not corrected.
  // A failure that is tried again in a new session is none yet: the other page is corrected as ever, and the
  // preview is planned.
  for (const fails of [true, false, 'once']) {
    const answered = deferred(), stopping = deferred(), release = deferred(), turns = [];
    let failing, tried = 0, pageOne, read = 0, held;
    const g = await fixture(t, { files,
      answer: input => {
        if (input.role !== 'azpr-review-comment-plan' || input.packet.commentWork.kind !== 'plan') return reviewers(input);
        if (input.packet.commentWork.page === 2) {
          failing ??= input.session.id; answered.resolve();
          return fails === true ? { $provider: 401 } : fails === 'once' && !tried++ ? { $provider: 503 } : reviewers(input);
        }
        turns.push(input.turn);
        pageOne = input.session.id;
        return input.turn ? reviewers(input) : 'This is no JSON.';
      },
      // Page 1's session is read once for its answer and once more when its stage has ended: the stop of the
      // failed session is held open until then, so that page 1 has made its decision while the stop was under
      // way. `held` says that the stop was held and let go by that, not by running out of time.
      reading(session) { if (fails === true && session.id === pageOne && ++read === 2) release.resolve(); },
      async interrupting(sessionID) {
        if (!fails || sessionID !== failing) return;
        stopping.resolve();
        held = await within(release.promise.then(() => true), 4000);
      },
      async during({ role, packet, turn }) {
        if (role !== 'azpr-review-comment-plan' || packet.commentWork.kind !== 'plan' || packet.commentWork.page !== 1) return;
        // Page 1 answers once page 2 has answered and, where that failed, while its session is being stopped.
        if (!turn) await within((fails ? stopping : answered).promise);
        else release.resolve();
      } });
    await g.command();
    const planned = await g.command('pr-comment', '');
    assert.match(planned, fails === true ? /\] INCOMPLETE/ : /\] PREVIEW/, String(fails));
    const record = (await stageRecords(planned)).find(stage => stage.stage === 'comment-plan' && stage.commentWork.kind === 'plan' && stage.commentWork.page === 1);
    assert.deepEqual([turns, record.repairs?.length, held], fails === true ? [[0], undefined, true] : [[0, 1], 1, fails ? true : undefined], String(fails));
    release.resolve();
  }
});

test('what a planning turn\'s tools returned stays recorded with its page when that turn fails: a declined step, also of a correction turn, and a failed correction turn', async t => {
  for (const [name, failing, ending] of [['a first turn that a decline ended', 0, { $declined: true }], ['a correction turn that a decline ended', 1, { $declined: true }], ['a correction turn that the provider refused', 1, { $provider: 401 }]]) {
    const azure = fakeAzure({ files: ['/src/Main.java'], sources: { '/src/Read.java': 'read before the turn failed\n' } });
    const f = await fixture(t, { azure,
      answer: input => input.role !== 'azpr-review-comment-plan' ? undefined : input.turn === failing ? ending : 'This is no JSON.',
      async during({ session, role, turn, invoke }) {
        if (role === 'azpr-review-comment-plan' && turn === failing) await invoke(session, 'azpr_read_file', { path: '/src/Read.java', version: 'head' });
      } });
    const id = reviewId(await f.command());
    assert.match(await f.command('pr-comment', ''), /\] INCOMPLETE/, `${name}: the planning failed.`);
    const planners = f.sessionsFor('azpr-review-comment-plan');
    assert.deepEqual(planners.map(session => session.turns), [failing + 1], `${name}: it was the last turn of the only planning session.`);
    const { plan, commentEvidence } = await savedReview(f, id);
    assert.equal(plan, null, name);
    assert.deepEqual(commentEvidence.map(item => [item.sessionID, item.page, item.tool, item.input.path]), [[planners[0].id, 1, 'azpr_read_file', '/src/Read.java']], `${name}: the saved review keeps the tool result of the failed turn, with its page.`);
    assert.match(JSON.parse(await readFile(commentEvidence[0].result.file, 'utf8')).output, /read before the turn failed/, `${name}: the result itself is saved.`);
  }
});

test('/pr-stop cancels both running planning pages; nothing keeps running and no plan is kept', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'];
  const { entered: both, release } = gate(t);
  let entered = 0, hold = true;
  const f = await fixture(t, { abortTimeoutMs: UNSETTLED_ABORT_MS, files, answer: findingPerFile(files), async during({ role, packet, turn }) {
    if (role !== 'azpr-review-comment-plan' || turn || !hold || packet.commentWork.kind !== 'plan') return;
    if (++entered === 2) both.resolve();
    await within(release.promise, 10000);
  } });
  const id = reviewId(await f.command());
  const running = f.command('pr-comment', '');
  await within(both.promise);
  const started = f.notices.filter(n => n.sessionID === 'ordinary' && /\] STARTED /.test(n.text)).at(-1).text;
  const runId = /\[AZPR ([a-f0-9]{8})\] STARTED/.exec(started)[1];
  assert.match(await f.command('pr-stop', runId), /cancellation requested/);
  const receipt = await running;
  assert.match(receipt, /\] CANCELLED/);
  const planners = (await stageRecords(receipt)).filter(stage => stage.stage === 'comment-plan' && stage.commentWork.kind === 'plan');
  assert.deepEqual(planners.map(stage => [stage.status, stage.failureClass]), [['FAILED', 'cancelled'], ['FAILED', 'cancelled']], 'Both pages were stopped; none is left running.');
  hold = false;
  release.resolve();
  const saved = await savedReview(f, id);
  assert.equal(saved.plan, null, 'A cancelled refresh keeps no plan.');
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/, 'A later preview plans again.');
});

test('a first /pr-comment that is stopped while it reads the PR\'s threads saves the review with its disclosure lines, as it always did', async t => {
  const f = await fixture(t, {});
  const id = reviewId(await f.command());
  const before = await savedReview(f, id);
  assert.deepEqual([Object.hasOwn(before, 'attribution'), Object.hasOwn(before, 'summaryAttribution')], [false, false], 'A review that was never planned has none yet.');
  const reading = deferred();
  f.azure.state.fail.threads = () => { reading.resolve(); return new Promise(() => {}); };
  const running = f.command('pr-comment', '');
  await within(reading.promise);
  const runId = /\[AZPR ([a-f0-9]{8})\] STARTED/.exec(f.notices.filter(n => n.sessionID === 'ordinary' && /\] STARTED /.test(n.text)).at(-1).text)[1];
  assert.match(await f.command('pr-stop', runId), /cancellation requested/);
  assert.match(await running, /\] CANCELLED/);
  delete f.azure.state.fail.threads;
  // The lines were set before the read began, so the save that ends the stopped command carries them.
  const stopped = await savedReview(f, id);
  assert.equal(stopped.plan, null);
  assert.ok(typeof stopped.attribution === 'string' && stopped.attribution.length > 0, 'The disclosure line is on disk.');
  assert.ok(typeof stopped.summaryAttribution === 'string' && stopped.summaryAttribution.length > 0, 'So is the summary\'s.');
  // They are the lines a preview that ran to its end saves.
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  const planned = await savedReview(f, id);
  assert.deepEqual([stopped.attribution, stopped.summaryAttribution], [planned.attribution, planned.summaryAttribution]);
});

test('one defect in three files gets one comment that lists the other two; the grouping pass is a stage of its own', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'], reviewers = findingPerFile(files);
  const f = await fixture(t, { files, answer: input => reviewers(input) ?? repeating(input) });
  await f.command();
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /\] PREVIEW/);
  const planners = f.sessionsFor('azpr-review-comment-plan');
  const pass = planners.find(session => session.packet.commentWork.kind === 'group');
  assert.deepEqual(Object.keys(pass.packet).sort(), ['commentWork', 'findings', 'outputLanguage', 'reviewId']);
  assert.equal(pass.packet.findings.length, 6, 'Both passes reported each file.');
  assert.deepEqual(pass.packet.findings.map(item => [item.id, item.location, item.summary]), files.flatMap((path, index) =>
    [1, 2].map(n => [`F-${2 * index + n}`, `head:${path}:1`, defect(n)])), 'Numbered by file, then by pass.');
  assert.ok(f.notices.some(n => /PROGRESS — Planning comments: looking for one defect at several places \(6 findings\)/.test(n.text)));
  const stages = (await stageRecords(preview)).filter(stage => stage.stage === 'comment-plan');
  assert.deepEqual(stages.map(stage => [stage.commentWork.kind, stage.label, stage.status]).sort(), [['group', 'grouping', 'READY'], ['plan', 'page 1 of 2', 'READY'], ['plan', 'page 2 of 2', 'READY']]);
  const page = planners.find(session => session.packet.repeatCandidates);
  assert.deepEqual(page.packet.repeatCandidates, [['F-1', 'F-3', 'F-5']], 'The group is on one page, in the order of the findings.');
  assert.match(preview, /### F-1, F-3, F-5 — `\/src\/A\.java:1-1`\n\nCombined: One guard, dropped in each file\.\n\n🔴 high: The guard loses state\n\nTrigger, impact and correction\.\n\n\*\*📍 Also at\*\* \(the same defect; fix these places with it\):\n- `\/src\/B\.java:1` \(F-3\)\n- `\/src\/C\.java:1` \(F-5\)\n\n---\n/);
  assert.match(preview, /Inline comments prepared: 4\n/, 'One comment for the three places, one for each other finding.');
  assert.match(preview, /high: 6 · medium: 0 · low: 0/, 'The index still lists every place.');
  // What is posted is the previewed text, the list included.
  const posted = await f.command('pr-comment', '--publish');
  assert.match(posted, /\] POSTED/);
  assert.match(posted, /- F-1, F-3, F-5 \(`\/src\/A\.java:1`\): (?:POSTED|VERIFIED)/);
  const thread = f.azure.state.threads.find(item => /Also at/.test(item.comments[0].content));
  assert.equal(thread.threadContext.filePath, '/src/A.java');
  assert.match(thread.comments[0].content, /- `\/src\/B\.java:1` \(F-3\)\n- `\/src\/C\.java:1` \(F-5\)/);
  assert.equal(f.azure.state.threads.filter(item => item.threadContext).length, 4);
});

test('a comment for several places is its own comment on the PR: posted in full next to a comment for its place alone, and found again by its own marker', async t => {
  // One finding per file, from the first pass alone: three places on one page, and no other comment on their lines.
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'], perFile = findingPerFile(files);
  const reviewers = input => input.role === 'azpr-review-reviewerb' ? { ...perFile(input), findings: [] } : perFile(input);
  const f = await fixture(t, { files, answer: input => reviewers(input) ?? repeating(input) });
  const id = reviewId(await f.command());
  const saved = async () => (await savedReview(f, id)).plan.comments.find(item => item.otherPlaces);
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  const planned = await saved();
  assert.deepEqual([planned.path, planned.findingIds], ['/src/A.java', ['F-1', 'F-2', 'F-3']]);
  assert.ok(planned.content.endsWith(`\n\n${planned.linesMarker}\n\n${planned.marker}`), 'The comment ends with the marker of its lines and its own.');
  // Meanwhile the PR got a comment for that place alone (an earlier plan, posted from another machine): it has the
  // marker any comment for one place on those quoted lines has, which is not the shared comment's.
  const place = inlineMarker((await savedReview(f, id)).target, planned, 0);
  assert.equal([planned.marker, planned.linesMarker].includes(place), false);
  const single = `${planned.body}\n\n${place}`;
  f.azure.state.threads.push({ id: 77, status: 'active', isDeleted: false, comments: [{ id: 1, parentCommentId: 0, commentType: 'text', author: { displayName: 'AZPR fixture' }, content: single }],
    threadContext: { filePath: '/src/A.java', rightFileStart: { line: 1, offset: 1 }, rightFileEnd: { line: 1, offset: 13 } } });
  // The saved preview is posted as it was read: the shared comment is another comment than the one found there, so it
  // is posted with its list, and the receipt says of every finding what is so.
  const posted = await f.command('pr-comment', '--publish');
  assert.match(posted, /\] POSTED/);
  assert.match(posted, /- F-1, F-2, F-3 \(`\/src\/A\.java:1`\): (?:POSTED|VERIFIED); thread=\d+\n/);
  assert.equal(f.azure.state.threads.find(thread => thread.id === 77).comments[0].content, single, 'The earlier comment is as it was.');
  const listing = f.azure.state.threads.filter(thread => /- `\/src\/B\.java:1` \(F-2\)\n- `\/src\/C\.java:1` \(F-3\)/.test(thread.comments[0].content));
  assert.deepEqual(listing.map(thread => thread.threadContext.filePath), ['/src/A.java']);
  // Planned again, with that comment on the PR: it is the same comment, nothing is sent back, and publication finds it.
  const again = await f.command('pr-comment', '');
  assert.match(again, /\] PREVIEW/);
  assert.equal((await saved()).marker, planned.marker);
  assert.ok((await stageRecords(again)).every(stage => !stage.repairs?.length));
  const second = await f.command('pr-comment', '--publish');
  assert.match(second, /- F-1, F-2, F-3 \(`\/src\/A\.java:1`\): ALREADY_PRESENT; thread=\d+\n/);
  assert.equal(f.azure.state.threads.filter(thread => /Also at/.test(thread.comments[0].content)).length, 1, 'Nothing was posted twice.');
});

test('a comment for several places is planned away from lines where the PR already has a comment of AZPR\'s', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'], perFile = findingPerFile(files);
  const reviewers = input => input.role === 'azpr-review-reviewerb' ? { ...perFile(input), findings: [] } : perFile(input);
  // The planner comments on each finding separately until the test lets it combine them.
  let combine = false;
  const f = await fixture(t, { files, answer: input => reviewers(input) ?? repeating({ ...input, packet: combine ? input.packet : { ...input.packet, repeatCandidates: [] } }) });
  await f.command();
  // An earlier publication: a thread for each place. Only the first is posted here.
  assert.match(await f.command('pr-comment', ''), /Inline comments prepared: 3\n/);
  const id = reviewId(f.notices.map(n => n.text).filter(text => /\] COMPLETE/.test(text))[0]);
  const first = (await savedReview(f, id)).plan.comments[0];
  assert.deepEqual([first.findingId, first.path, Object.hasOwn(first, 'otherPlaces')], ['F-1', '/src/A.java', false]);
  f.azure.state.threads.push({ id: 77, status: 'active', isDeleted: false, comments: [{ id: 1, parentCommentId: 0, commentType: 'text', author: { displayName: 'AZPR fixture' }, content: first.content }],
    threadContext: { filePath: '/src/A.java', rightFileStart: { line: 1, offset: 1 }, rightFileEnd: { line: 1, offset: 13 } } });
  // A new plan combines the three and sees that comment: the page is sent back once with the thread named, and the
  // shared comment stands at the second place.
  combine = true;
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /\] PREVIEW/);
  assert.match(preview, /### F-2, F-1, F-3 — `\/src\/B\.java:1-1`\n[\s\S]*\*\*📍 Also at\*\* \(the same defect; fix these places with it\):\n- `\/src\/A\.java:1` \(F-1\)\n- `\/src\/C\.java:1` \(F-3\)\n/);
  const page = (await stageRecords(preview)).find(stage => stage.repairs?.length);
  assert.match(JSON.stringify(page.repairs), /the PR already has a comment of AZPR's on these quoted lines \(thread 77\), and a second one is not put on them/);
  const posted = await f.command('pr-comment', '--publish');
  assert.match(posted, /- F-2, F-1, F-3 \(`\/src\/B\.java:1`\): (?:POSTED|VERIFIED)/);
  assert.deepEqual(f.azure.state.threads.filter(thread => thread.threadContext).map(thread => thread.threadContext.filePath).sort(), ['/src/A.java', '/src/B.java'], 'One new thread, at the second place.');
});

test('a grouping pass that takes many steps is told to finish in its own words: groups and READY, no page and no continuation', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'], reviewers = findingPerFile(files), frames = {}, stuck = {};
  const f = await fixture(t, { files, answer: input => reviewers(input) ?? repeating(input), async during({ session, role, packet, turn, emit, invoke }) {
    if (role !== 'azpr-review-comment-plan' || turn || frames[packet.commentWork.kind]) return;
    const model = structuredClone(session.model);
    const context = async () => {
      const frame = { sessionID: session.id, agent: role, model, system: [], messages: f.project(session.history), tools: { azpr_read_file: {}, read: {} } };
      await emit('session', 'context', frame);
      return frame;
    };
    // Eleven more steps of the turn, as of a model that keeps calling tools: the next one is the thirteenth request.
    for (let step = 0; step < 11; step++) {
      assert.deepEqual((await context()).system, [], 'No checkpoint before the twelfth request.');
      await emit('session', 'model.request', { sessionID: session.id, agent: role, model, kind: 'primary' });
    }
    frames[packet.commentWork.kind] = await context();
    if (packet.commentWork.kind !== 'plan') return;
    // The same request where another plugin left a list of tools that cannot be emptied and parts that cannot be
    // replaced: the tools stay listed and the note is not added, the request goes on, and a tool that the model
    // calls all the same is not run.
    const fixed = (event, name, value) => Object.defineProperty(event, name, { value, enumerable: true, writable: false, configurable: true });
    stuck.frame = fixed(fixed({ sessionID: session.id, agent: role, model, messages: f.project(session.history) }, 'tools', Object.freeze({ azpr_read_file: {}, read: {} })), 'system', []);
    await emit('session', 'context', stuck.frame);
    await emit('session', 'model.request', { sessionID: session.id, agent: role, model, kind: 'primary' });
    stuck.calls = [await invoke(session, 'read', { filePath: 'notes.md' }).then(() => 'ran', error => error.message), await invoke(session, 'azpr_read_file', { path: '/src/A.java' }).then(() => 'ran', error => error.message)];
    stuck.session = session.id;
    // The tools are taken out of the list that is there, and the list stays: what a hook keeps on it that is no
    // tool (something unlisted, something under a symbol) is still there for the hooks after this one.
    const mark = Symbol('mark');
    stuck.list = Object.defineProperty({ azpr_read_file: {}, read: {}, edit: {}, [mark]: 'of a hook' }, 'revision', { value: 7 });
    stuck.emptied = { sessionID: session.id, agent: role, model, system: [], messages: f.project(session.history), tools: stuck.list };
    await emit('session', 'context', stuck.emptied);
    stuck.kept = [stuck.emptied.tools === stuck.list, Object.keys(stuck.list), stuck.list.revision, stuck.list[mark]];
  } });
  await f.command();
  const planned = await f.command('pr-comment', '');
  assert.match(planned, /\] PREVIEW/);
  assert.deepEqual([Object.keys(stuck.frame.tools), stuck.frame.system, stuck.calls], [['azpr_read_file', 'read'], [], Array(2).fill('[AZPR] Tools are unavailable for this response.')]);
  const observed = (await stageRecords(planned)).find(stage => stage.sessionID === stuck.session).requestObservations;
  assert.deepEqual([observed.toolsLeftListed, observed.notesNotAdded, stuck.kept, stuck.emptied.system.length], [1, 1, [true, [], 7, 'of a hook'], 1], 'The stage\'s record says what could not be done, and only that.');
  assert.deepEqual([frames.group.tools, frames.plan.tools], [{}, {}], 'Neither may call a tool in that response.');
  assert.equal(frames.group.system.length, 1);
  assert.equal(frames.group.system[0].text, 'Finish the grouping now; tools are unavailable for this response. Return exactly one JSON object: {"status": "READY", "groups": [...]} with the groups you are sure of from the findings in your input, and [] when there is none. This pass has no continuation.');
  assert.match(frames.plan.system[0].text, /^Finish this work page now; tools are unavailable for this response\.[\s\S]*Otherwise return CONTINUE with completed comments\/skips and a "continuation" note/);
});

test('a planning page that read too much gets no tools in its next request and is told to finish, however few requests it made', async t => {
  // Each result is short enough to reach the model whole; together they are more than a planning turn may read.
  const azure = fakeAzure({ files: ['/src/Main.java'], sources: { '/src/Long.java': 'a line of the source\n'.repeat(160) } });
  const frames = [];
  let read = 0, requests = 1, refused;
  const f = await fixture(t, { azure, async during({ session, role, turn, emit, invoke }) {
    if (role !== 'azpr-review-comment-plan' || turn) return;
    const model = structuredClone(session.model);
    const step = async () => {
      const frame = { sessionID: session.id, agent: role, model, system: [], messages: f.project(session.history), tools: { azpr_read_file: {}, read: {} } };
      await emit('session', 'context', frame);
      await emit('session', 'model.request', { sessionID: session.id, agent: role, model, kind: 'primary' });
      requests++;
      frames.push(frame);
    };
    // One result a request, well below the number of requests after which a turn is told to finish anyway.
    while (read < COMMENT_TURN_CHARACTERS && requests < 10) {
      const characters = JSON.stringify(await invoke(session, 'azpr_read_file', { path: '/src/Long.java' })).length;
      assert.ok(characters < PAGE_CHARACTERS, 'The fixture\'s results are not paged.');
      read += characters;
      await step();
    }
    refused = await invoke(session, 'azpr_read_file', { path: '/src/Long.java' }).then(() => 'ran', error => error.message);
  } });
  await f.command();
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  assert.ok(read >= COMMENT_TURN_CHARACTERS, 'The fixture read more than a planning turn may.');
  assert.deepEqual([Object.keys(frames[0].tools), frames[0].system], [['azpr_read_file', 'read'], []], 'A page that has read little keeps its tools.');
  assert.deepEqual(frames.at(-1).tools, {}, 'A page that read too much gets no tools.');
  assert.match(frames.at(-1).system[0]?.text ?? '', /tools are unavailable for this response\.[\s\S]*CONTINUE/, 'It is told to finish or to hand on what is left.');
  assert.equal(refused, '[AZPR] Tools are unavailable for this response.', 'A tool it calls all the same is not run.');
});

test('a large tool result of a planning session is saved whole in private pages and the model gets their place; a small one, and a reviewer\'s, stays as it is', async t => {
  const azure = fakeAzure({ files: ['/src/Main.java'], sources: { '/src/Large.java': 'a "quoted" line of the source\n'.repeat(900), '/src/Small.java': 'small source\n' } });
  const returned = {}, visible = {};
  const f = await fixture(t, { azure, async during({ session, role, turn, invoke }) {
    if (turn || !['azpr-review-reviewer', 'azpr-review-comment-plan'].includes(role)) return;
    for (const path of ['/src/Large.java', '/src/Small.java']) returned[`${role} ${path}`] = structuredClone(await invoke(session, 'azpr_read_file', { path }));
  } });
  // A hook after AZPR's sees the result as the model gets it.
  await f.context.tool.hook('execute.after', event => { visible[`${event.agent} ${event.input.path}`] = event.result; });
  const id = reviewId(await f.command());
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  const large = 'azpr-review-comment-plan /src/Large.java', whole = returned[large];
  assert.ok(JSON.stringify(whole).length > PAGE_CHARACTERS, 'The fixture\'s result is a large one.');
  for (const key of ['azpr-review-comment-plan /src/Small.java', 'azpr-review-reviewer /src/Large.java', 'azpr-review-reviewer /src/Small.java']) {
    assert.deepEqual(visible[key], returned[key], `${key}: the result reaches the model as it is.`);
  }
  const { commentEvidence } = await savedReview(f, id);
  const { result } = commentEvidence.find(item => item.input.path === '/src/Large.java');
  assert.ok(JSON.stringify(visible[large]).length < PAGE_CHARACTERS, 'A large result does not reach the model itself.');
  assert.deepEqual(visible[large].content, [{ type: 'text', text: visible[large].output }], 'Both forms of the result say the same.');
  assert.ok(visible[large].output.includes(JSON.stringify(result.pages)), 'The model is given the place of the saved pages.');
  const saved = await readFile(result.file, 'utf8'), rows = (await readFile(result.pages, 'utf8')).trimEnd().split('\n').map(row => JSON.parse(row));
  assert.deepEqual(JSON.parse(saved), whole, 'The result is saved whole.');
  assert.ok(rows.length > 1, 'It is saved in pages.');
  assert.equal(rows.map(row => row.text).join(''), saved, 'The pages hold all of it.');
  for (const file of [result.file, result.pages]) {
    assert.ok(file.startsWith(f.stateDirectory + '/'), 'It is kept in the private state directory.');
    assert.equal((await stat(file)).mode & 0o777, 0o600, 'Only its owner can read it.');
  }
});

test('failed tool calls, errors a tool reported and truncated results are counted for the session they belong to, a reviewer\'s and a planner\'s', async t => {
  const roles = ['azpr-review-reviewerb', 'azpr-review-comment-plan'];
  const f = await fixture(t, { async during({ session, role, turn, emit }) {
    if (turn || !roles.includes(role)) return;
    // The outcomes as the host hands them to its hooks: one call that failed, two results that say they are an
    // error, each in one of the two places, and three that the host cut.
    const cut = { output: 'a part', metadata: { truncated: true } };
    const outcomes = [{ status: 'error', error: new Error('Fixture tool failure') }, { status: 'completed', result: { output: 'no', metadata: { isError: true } } },
      { status: 'completed', result: { output: 'no', isError: true } }, ...Array.from({ length: 3 }, () => ({ status: 'completed', result: structuredClone(cut) }))];
    for (const [index, outcome] of outcomes.entries()) {
      const call = { sessionID: session.id, agent: role, messageID: `outcome_step_${index}`, id: `outcome_${index}`, tool: 'read', input: {} };
      await emit('tool', 'execute.before', call);
      await emit('tool', 'execute.after', { ...call, ...outcome });
    }
  } });
  const receipts = [await f.command(), await f.command('pr-comment', '')];
  assert.match(receipts[0], COMPLETE);
  assert.match(receipts[1], /\] PREVIEW/);
  for (const [index, role] of roles.entries()) {
    const stage = (await stageRecords(receipts[index])).find(item => item.role === role);
    const { hostErrors, reportedErrors, truncated, observedErrors, withoutOutcome } = stage.toolObservations;
    assert.deepEqual({ hostErrors, reportedErrors, truncated, observedErrors, withoutOutcome }, { hostErrors: 1, reportedErrors: 2, truncated: 3, observedErrors: 3, withoutOutcome: 0 }, `${role}: the stage's record counts each kind of outcome.`);
    // The reviewer's fixture also reads its one assigned file, which is the only call that went well.
    assert.equal(stage.completedTools, index ? 0 : 1, `${role}: none of them counts as a completed call.`);
    assert.match(receipts[index], /^Tool error notice: 1 tool call\(s\) failed\./m, `${role}: the receipt says that a call failed.`);
  }
  // A preview's receipt lists no sessions; a review's does.
  assert.match(receipts[0], /^- azpr-review-reviewerb \[reviewer 2 of 2\]: COMPLETE; [^\n]*; observed-tool-errors=1; truncated-tool-results=3$/m, 'The session\'s row names its failed calls and its truncated results.');
});

test('a grouping pass that fails costs only the grouping; /pr-stop during it starts no page', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'], reviewers = findingPerFile(files);
  let failing = true;
  const entered = deferred();
  let hold = false;
  const f = await fixture(t, { files,
    answer: input => input.role === 'azpr-review-comment-plan' && input.packet.commentWork.kind === 'group' && failing
      ? { $provider: 429, $providerType: 'provider.chatgpt-workspace-limit', $retryAfterMs: 18000000 } : reviewers(input),
    async during({ session, role, packet, turn }) {
      // The pass's request is under way until AZPR interrupts its session: the stop ends it, no clock does.
      if (hold && role === 'azpr-review-comment-plan' && packet.commentWork.kind === 'group' && !turn) { entered.resolve(); await new Promise(resolve => { session.onInterrupt = resolve; }); }
    } });
  await f.command();
  const preview = await f.command('pr-comment', '');
  assert.match(preview, /\] PREVIEW/);
  assert.ok(f.notices.some(n => /PROGRESS — Planning comments: the grouping failed \([^\n]* and asks to try again after about \d{4}-\d{2}-\d{2} \d{2}:\d{2} \(UTC[+-]\d{2}:\d{2}\), [^\n]*\); planning goes on without grouping repeated places\./.test(n.text)), 'The notice holds the time to wait for.');
  assert.match(preview, /Inline comments prepared: 6\n/);
  assert.doesNotMatch(preview, /Also at/);
  const stages = (await stageRecords(preview)).filter(stage => stage.stage === 'comment-plan');
  assert.deepEqual(stages.map(stage => [stage.commentWork.kind, stage.status]).sort(), [['group', 'FAILED'], ['plan', 'READY'], ['plan', 'READY']]);
  // Stopped while the pass runs: the run ends, and no page session is made.
  failing = false; hold = true;
  const before = f.sessionsFor('azpr-review-comment-plan').length;
  const running = f.command('pr-comment', '');
  await within(entered.promise);
  const started = f.notices.filter(n => n.sessionID === 'ordinary' && /\] STARTED /.test(n.text)).at(-1).text;
  assert.match(await f.command('pr-stop', /\[AZPR ([a-f0-9]{8})\] STARTED/.exec(started)[1]), /cancellation requested/);
  const receipt = await running;
  assert.match(receipt, /\] CANCELLED/);
  assert.doesNotMatch(receipt, /Cancellation warning/, 'The interrupted pass settled.');
  hold = false;
  assert.equal(f.sessionsFor('azpr-review-comment-plan').length, before + 1, 'Only the grouping pass had a session.');
  assert.doesNotMatch(f.notices.map(n => n.text).join('\n'), /the grouping failed \(Review stopped/);
});

test('AZPR tools read ranges, list folders and threads for private reviewers only', async t => {
  const outputs = {};
  const sources = { '/src/Main.java': Array.from({ length: 1500 }, (_, i) => `line ${i + 1}`).join('\n') + '\n' };
  const f = await fixture(t, { azure: fakeAzure({ files: ['/src/Main.java', '/src/lib/Util.java', '/img/logo.png'], binary: ['/img/logo.png'], sources }), async during({ session, role, invoke }) {
    if (role !== 'azpr-review-reviewer' || outputs.first) return;
    outputs.first = (await invoke(session, 'azpr_read_file', { path: 'src/Main.java' })).output;
    outputs.range = (await invoke(session, 'azpr_read_file', { path: '/src/Main.java', version: 'base', startLine: 1499, endLine: 1500 })).output;
    outputs.binary = (await invoke(session, 'azpr_read_file', { path: '/img/logo.png' })).output;
    outputs.missing = await invoke(session, 'azpr_read_file', { path: '/nope.txt' });
    outputs.invalid = await invoke(session, 'azpr_read_file', { path: '/src/Main.java', version: 'main' });
    outputs.list = (await invoke(session, 'azpr_list_files', { path: '/src' })).output;
    outputs.threads = (await invoke(session, 'azpr_pr_threads', {})).output;
  } });
  f.azure.state.threads.push({ id: 9, status: 'active', comments: [{ content: 'x'.repeat(2500), commentType: 'text', author: { displayName: 'Bo' } }], threadContext: { filePath: '/src/Main.java', rightFileStart: { line: 3 } } });
  assert.match(await f.command(), /\] COMPLETE/);
  assert.match(outputs.first, /^\/src\/Main\.java at HEAD \(PR source\) bbbbbbbbbbbb — lines 1-1000 of 1500\. Continue with startLine 1001\./);
  assert.match(outputs.first, /\n1 \| line 1\n/);
  assert.match(outputs.range, /at BASE \(merge base\) aaaaaaaaaaaa — lines 1499-1500 of 1500\.\n[\s\S]*1500 \| line 1500$/);
  assert.match(outputs.binary, /is a binary file \(8 bytes\)/);
  assert.equal(outputs.missing.metadata.isError, true);
  assert.match(outputs.missing.output, /could not find file \/nope\.txt \(HTTP 404 GitItemNotFoundException/);
  assert.match(outputs.invalid.output, /version "main" is not "head", "base" or a full commit SHA/);
  assert.match(outputs.list, /^\/src at HEAD \(PR source\) bbbbbbbbbbbb — 2 entries\.\n\/src\/Main\.java\n\/src\/lib\/$/);
  assert.match(outputs.threads, /1 live thread\(s\)/);
  assert.match(outputs.threads, /shortened; read threadId 9 for the full text/);
  // Ordinary sessions neither see nor run AZPR tools.
  const frame = await f.emit('session', 'context', { sessionID: 'ordinary', agent: 'build', tools: { read: {}, azpr_read_file: {}, azpr_pr_threads: {} } });
  assert.deepEqual(Object.keys(frame.tools), ['read']);
  // Also not in the requests OpenCode builds outside a turn: a summary and a generation carry the whole tool list.
  for (const kind of ['compaction', 'generate']) {
    const other = await f.emit('session', kind, { sessionID: 'ordinary', agent: 'build', tools: { read: {}, azpr_read_file: {}, azpr_pr_threads: {} } });
    assert.deepEqual(Object.keys(other.tools), ['read'], kind);
  }
  await assert.rejects(f.registry.tool('azpr_read_file').execute({ path: '/src/Main.java' }, { sessionID: 'ordinary', agent: 'build' }), /only to an active AZPR reviewer session/);
});

test('private sessions are sessions of their own at the conversation\'s location, marked with their run, role and conversation', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], conversation: id => ({ id, location: { directory: '/work/project', workspaceID: 'wrk_1' } }) });
  const review = reviewId(await f.command());
  const reviewers = [...f.sessions.values()];
  assert.deepEqual(reviewers.map(session => session.agent), ['azpr-review-reviewer', 'azpr-review-reviewerb', 'azpr-review-dedupe', 'azpr-review-rating']);
  for (const session of reviewers) {
    assert.equal(Object.hasOwn(session, 'parentID'), false, 'Never a child: OpenCode 2.3.0 hands a child\'s answers to its parent.');
    assert.deepEqual(session.location, { directory: '/work/project', workspaceID: 'wrk_1' });
    assert.deepEqual(session.metadata, { azpr: { run: review, role: session.agent, conversation: 'ordinary' } });
    assert.match(session.title, new RegExp(`^\\[AZPR ${review}\\] `));
  }
  // A comment run's sessions also name the review they act on.
  const preview = await f.command('pr-comment', '');
  const [planner] = f.sessionsFor('azpr-review-comment-plan');
  assert.deepEqual(planner.metadata, { azpr: { run: reviewId(preview), role: 'azpr-review-comment-plan', conversation: 'ordinary', review } });
  assert.notEqual(reviewId(preview), review);
  assert.deepEqual(planner.location, { directory: '/work/project', workspaceID: 'wrk_1' });
});

test('a completed review keeps only the session holding its report; its other sessions and those of its comment runs are deleted at once', async t => {
  const f = await fixture(t, { files: ['/src/Main.java', '/src/Util.java'], settings: s => { s.debug.enabled = false; } });
  const receipt = await f.command();
  assert.match(receipt, COMPLETE);
  const review = reviewId(receipt);
  const report = reportSession(receipt);
  const created = () => f.calls.filter(call => call.kind === 'create').length, removed = () => f.calls.filter(call => call.kind === 'remove').map(call => call.sessionID);
  assert.equal(created(), 4, 'Two passes, the duplicate check and the rating.');
  assert.deepEqual([...f.sessions.keys()], [report], 'Only the session holding the report is left.');
  assert.equal(f.sessions.get(report).agent, 'azpr-review-rating');
  assert.ok(f.notices.some(n => n.sessionID === report && new RegExp(`# AZPR ${review} — COMPLETE`).test(n.text)), 'The report stays readable.');
  assert.ok(receipt.includes('\nSession notice: 3 reviewer session(s) of this run were deleted when it ended; only a session that holds the report or draft is kept (deletePrivateSessions). debug.enabled keeps them all.\n'), receipt);
  assert.deepEqual((await savedReview(f, review)).reportSessions, [report]);
  // The report session still means its review, and a comment run leaves no session of its own.
  const preview = await f.command('pr-comment', '', report);
  assert.match(preview, new RegExp(`\\] PREVIEW; source review=${review}\\n`));
  assert.equal(created(), 5, 'One planning session ran.');
  assert.equal(removed().length, 4);
  assert.deepEqual([...f.sessions.keys()], [report]);
  assert.deepEqual((await savedReview(f, review)).reportSessions, [report]);
  assert.doesNotMatch(preview, /Session notice/, 'A comment receipt names no session.');
  // Nothing is removed twice.
  assert.equal(new Set(removed()).size, removed().length);
});

test('while debugging every session of a review and of its comment runs is kept with the review', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const receipt = await f.command();
  const review = reviewId(receipt);
  await f.command('pr-comment', '');
  assert.equal(f.calls.filter(call => call.kind === 'remove').length, 0);
  assert.doesNotMatch(receipt, /Session notice/);
  assert.equal(f.sessions.size, 5, 'The four sessions of the review and the planner.');
  assert.deepEqual((await savedReview(f, review)).reportSessions.sort(), [...f.sessions.keys()].sort(), 'Kept sessions are deleted when the review is.');
});

test('a session whose deletion fails stays on record and is deleted later with the review', async t => {
  let stuck, refusing = true;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; },
    remove(sessionID) { stuck ??= sessionID; if (refusing && sessionID === stuck) throw new Error('Fixture deletion failed'); } });
  const receipt = await f.command();
  const review = reviewId(receipt);
  const report = reportSession(receipt);
  assert.ok(stuck && stuck !== report);
  assert.deepEqual((await savedReview(f, review)).reportSessions.sort(), [report, stuck].sort(), 'The review still names the session it could not delete.');
  assert.equal(Object.hasOwn(await savedReview(f, review), 'closingSessions'), false, 'OpenCode answered: nothing is outstanding.');
  assert.match(receipt, /\nSession notice: 2 reviewer session\(s\) of this run were deleted/, 'Only deletions that succeeded are counted: two of three.');
  assert.deepEqual([...f.sessions.keys()].sort(), [report, stuck].sort());
  // It is still there, so it is one of the review's own sessions and takes commands.
  assert.match(await f.command('pr-comment', '--list', stuck), /Reviews saved for this conversation \(1\)/);
  // Nineteen later reviews and the next one put it beyond the limit of twenty: it goes, and both sessions with it.
  const store = await createReviewStore({ root: f.stateDirectory }), [saved] = await store.load();
  for (let i = 0; i < 19; i++) await store.save({ ...saved, id: i.toString(16).padStart(8, '0'), completedAt: `2999-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`, dataDirectory: undefined, reportSessions: new Set() });
  refusing = false;
  const next = await f.command();
  assert.equal((await savedReviews(f)).some(item => item.id === review), false, 'The review was evicted.');
  assert.deepEqual([...f.sessions.keys()], [reportSession(next)]);
});

test('a deletion OpenCode refuses because the session is gone already needs no further attempt', async t => {
  // The tag is SessionNotFoundError from OpenCode 2.6.0 on, and was Session.NotFoundError before.
  const notFound = (tag = 'SessionNotFoundError') => Object.assign(new Error(''), { _tag: tag, name: tag, sessionID: 'ses_old_0' });
  // What OpenCode answers when the evicted review's session is deleted, and when it is read afterwards.
  for (const [label, removal, reading, recorded] of [
    ['OpenCode says the session does not exist', notFound, null, []],
    ['OpenCode through 2.5.1 says the session does not exist', () => notFound('Session.NotFoundError'), null, []],
    ['the deletion fails otherwise and the session cannot be found', () => new Error('Fixture deletion failed'), notFound, []],
    ['the deletion fails and the session is still there', () => new Error('Fixture deletion failed'), null, [['ses_old_0']]],
    ['the deletion fails and the session cannot be read either', () => new Error('Fixture deletion failed'), () => new Error('Fixture read failed'), [['ses_old_0']]],
  ]) {
    const directory = await temporary(t);
    await oldReviews(directory, 20);
    const f = await fixture(t, { directory, files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; },
      conversation(id) { if (id === 'ses_old_0' && reading) throw reading(); return { id, location: { directory } }; },
      remove(sessionID) { if (sessionID === 'ses_old_0') throw removal(); } });
    assert.match(await f.command(), COMPLETE, label);
    assert.deepEqual((await sessionRecords(f)).retried, recorded, `${label}: ${recorded.length ? 'it stays on record and is tried again' : 'nothing is recorded for a session that is gone'}.`);
  }
});

// The host clears the retry mark of a step it retried once the retried step starts. Such a step counts where a request of its turn, prepared after a retry that AZPR's `retry` hook allowed in that turn, saw that
// very failure marked: the retried attempt's request is prepared before its step starts. Nothing else counts: no
// retry of an earlier turn, no retry the hook refused or the host did not propose, and no retry that left no errored
// message.
test('a step OpenCode retried without its mark counts only where its turn saw it marked after a retry AZPR allowed', async t => {
  // One retried step, and two in one turn: each was seen marked, and the answer stands in its own session.
  for (const count of [1, 2]) {
    const f = await fixture(t, { settings: quickSettings, answer: input => input.role === 'azpr-quick-reviewer' ? { $cuts: Array.from({ length: count }, () => ({})) } : undefined });
    const receipt = await f.command('pr-quick');
    assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/, receipt);
    assert.match(receipt, new RegExp(`\\n- azpr-quick-reviewer: COMPLETE; session=[^;\\n]+; model=fixture/quick-reviewer; step-retries=${count}\\n`), receipt);
    assert.equal(f.sessionsFor('azpr-quick-reviewer').length, 1, 'No new session: the host already retried the step.');
    const [stage] = await stageRecords(receipt);
    assert.deepEqual(stage.requestObservations.retries, Array.from({ length: count }, (_, index) => ({ attempt: index + 2, proposed: true, allowed: true })));
    assert.equal(stage.requestObservations.retriedMarks.length, count, 'Each retried step was seen marked by the request that followed its retry.');
    assert.ok(stage.requestObservations.retriedMarks.every(id => /^cut_\d+$/.test(id)), JSON.stringify(stage.requestObservations.retriedMarks));
    assert.equal(stage.hostStepRetries, count);
    assert.doesNotMatch(receipt, /Retry notice/);
    const response = JSON.parse(await readFile(join(/Private debug directory: ([^\n]+)/.exec(receipt)[1], '01-azpr-quick-reviewer.response.json'), 'utf8'));
    assert.equal(response.retriedSteps, count);
    assert.doesNotMatch(response.text, /^\{"status":"COM\{/, 'The interrupted text is not part of the answer.');
  }

  // Two turns: the first turn's retry does not stand for a step of the correction turn that its own turn did not see
  // marked after a retry AZPR allowed (the host retried it without asking the hook).
  const g = await fixture(t, { settings: quickSettings, answer(input) {
    if (input.role !== 'azpr-quick-reviewer') return undefined;
    return input.turn ? { $cuts: [{ hook: false }] } : { $cuts: [{}], answer: unplacedAnswer(input) };
  } });
  const corrected = await g.command('pr-quick');
  assert.match(corrected, /\n- azpr-quick-reviewer: COMPLETE; session=[^;\n]+; model=fixture\/quick-reviewer; repair-turns=1;[^\n]*repair=failed:transient[^\n]*\n/, corrected);
  assert.equal(g.sessionsFor('azpr-quick-reviewer').length, 1, 'The answer before the failed correction turn is the review.');
  const [correctedStage] = await stageRecords(corrected);
  assert.deepEqual([correctedStage.repairFailure.turn, correctedStage.repairFailure.failureClass], [1, 'transient']);
  assert.match(correctedStage.repairFailure.error, /no complete, successful final assistant response/);
  assert.equal(correctedStage.hostStepRetries, 1, 'Only the first turn\'s retried step was taken for the host\'s.');
  assert.equal(correctedStage.requestObservations.retriedMarks.length, 1);
  assert.deepEqual((await savedReview(g, reviewId(corrected))).final.dispositions.map(row => [row.id, row.status]), [['F-1', 'REPORTED'], ['F-2', 'NEEDS_INFO']]);

  // A retry before any output leaves no errored message: the request after it finds nothing marked that failed,
  // records nothing, and uses the retry up; the answer stands in its own session.
  const p = await fixture(t, { settings: quickSettings, answer: input => input.role === 'azpr-quick-reviewer' ? { $cuts: [{ sameId: true }] } : undefined });
  const preOutput = await p.command('pr-quick');
  assert.match(preOutput, /\n- azpr-quick-reviewer: COMPLETE; session=[^;\n]+; model=fixture\/quick-reviewer\n/, preOutput);
  assert.equal(p.sessionsFor('azpr-quick-reviewer').length, 1);
  const [preStage] = await stageRecords(preOutput);
  assert.deepEqual(preStage.requestObservations.retries, [{ attempt: 2, proposed: true, allowed: true }]);
  assert.equal(preStage.requestObservations.retriedMarks, undefined, 'The retry before any output recorded no failure.');

  // Nothing else stands for the mark, and the turn fails and its stage is tried in a new session, as before: the host
  // proposed no retry; AZPR refused the one it proposed (a used-up limit fails every attempt alike); the host retried
  // without asking the hook; the mark was not the host's (no attempt, or not a whole number); and one retry that AZPR
  // allowed before any output, whose attempt answered under the step's own ID, beside another errored step that the
  // host did not retry, or that it retried without asking the hook (the earlier retry was used up by its own
  // request, though it recorded nothing).
  for (const [label, cuts] of [
    ['the host proposed no retry', [{ decision: { retry: false } }]],
    ['AZPR refused the retry the host proposed', [{ retryError: { type: 'provider.quota', message: 'fixture quota' } }]],
    ['the host did not ask the hook', [{ hook: false }]],
    ['a mark without an attempt', [{ mark: { at: 3 } }]],
    ['a mark whose attempt is no whole number', [{ mark: { attempt: 1.5, at: 3 } }]],
    ['one of two retried steps without a retry of its own', [{}, { hook: false }]],
    ['a retry before any output beside an errored step nobody retried', [{ sameId: true }, { hook: false, mark: false }]],
    ['a retry before any output, then a step the host retried without asking the hook', [{ sameId: true }, { hook: false }]],
  ]) {
    let first = true;
    const h = await fixture(t, { settings: quickSettings, answer(input) {
      if (input.role !== 'azpr-quick-reviewer' || !first) return undefined;
      first = false;
      return { $cuts: cuts };
    } });
    const outcome = await h.command('pr-quick');
    assert.match(outcome, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/, `${label}: ${outcome}`);
    assert.equal(h.sessionsFor('azpr-quick-reviewer').length, 2, `${label}: the stage was tried again in a new session.`);
    const [failed] = await stageRecords(outcome);
    assert.deepEqual([failed.status, failed.failureClass], ['FAILED', 'transient'], label);
    assert.match(failed.error, /no complete, successful final assistant response/, label);
  }

  // A mark that the session still holds counts for nothing by itself: where no retry AZPR allowed came before the
  // request that saw it, the step is no retried one, and the stage is tried again in a new session.
  let once = true;
  const k = await fixture(t, { settings: quickSettings, answer(input) {
    if (input.role !== 'azpr-quick-reviewer' || !once) return undefined;
    once = false;
    return { $cuts: [{ hook: false, clear: false }] };
  } });
  const kept = await k.command('pr-quick');
  assert.match(kept, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/, kept);
  assert.equal(k.sessionsFor('azpr-quick-reviewer').length, 2, 'The stage was tried again in a new session.');
  const [keptStage] = await stageRecords(kept);
  assert.deepEqual([keptStage.status, keptStage.failureClass, keptStage.hostStepRetries, keptStage.requestObservations.retries, keptStage.requestObservations.retriedMarks], ['FAILED', 'transient', undefined, [], undefined]);
  assert.match(keptStage.error, /no complete, successful final assistant response/);
});

test('a tool call the host stops ends at once: the request only it waits for is aborted, a read the run shares goes on', async t => {
  const azure = fakeAzure({ files: ['/src/Main.java'], sources: { '/src/Shared.java': 'shared code\n' } });
  // Every Azure DevOps request with the signal it was sent with.
  const requests = [], send = azure.fetch;
  azure.fetch = (url, init = {}) => { requests.push({ url: String(url), signal: init.signal }); return send(url, init); };
  const requestOf = match => requests.findLast(request => match(new URL(request.url)));
  // Resolves once the request is on its way, however long the machine takes to send it.
  const sent = async match => { for (let waited = 0; !requestOf(match); waited += 2) { assert.ok(waited < 5000, 'The request was never sent.'); await sleep(2); } return requestOf(match); };
  const threadsRequest = url => url.pathname.endsWith('/threads'), sharedRequest = url => url.searchParams.get('path') === '/src/Shared.java';
  const release = deferred(), outcomes = {};
  let signalReads = 0;
  const f = await fixture(t, { azure, async during({ session, role, turn, invoke }) {
    if (turn !== 0 || role !== 'azpr-review-reviewerb') return;
    const stoppable = () => { const controller = new AbortController(); return { controller, execution: { get signal() { signalReads++; return controller.signal; } } }; };
    // 1. A read of the PR threads belongs to this call alone.
    azure.state.fail.threads = () => new Promise(() => {});
    const threads = stoppable();
    const pendingThreads = invoke(session, 'azpr_pr_threads', {}, threads.execution).then(() => 'returned', error => error);
    const ownRequest = await sent(threadsRequest);
    assert.equal(ownRequest.signal.aborted, false);
    threads.controller.abort(new Error('Fixture: the host stopped the call'));
    outcomes.threads = await within(pendingThreads, 1000);
    outcomes.threadsRequestAborted = ownRequest.signal.aborted;
    delete azure.state.fail.threads;
    // 2. A file read is shared by the run's sessions: the stopped call ends, the request goes on.
    azure.state.fail.items = call => call.query.path === '/src/Shared.java' ? release.promise.then(() => undefined) : undefined;
    const shared = stoppable();
    const pendingRead = invoke(session, 'azpr_read_file', { path: '/src/Shared.java' }, shared.execution).then(() => 'returned', error => error);
    const sharedRead = await sent(sharedRequest);
    shared.controller.abort(new Error('Fixture: the host stopped the call'));
    outcomes.read = await within(pendingRead, 1000);
    outcomes.readRequestAborted = sharedRead.signal.aborted;
    const again = invoke(session, 'azpr_read_file', { path: '/src/Shared.java' });
    release.resolve();
    outcomes.again = (await again).output;
    outcomes.sharedRequests = requests.filter(request => sharedRequest(new URL(request.url))).length;
    // 3. A context without a usable signal (an older host) changes nothing.
    outcomes.plain = (await invoke(session, 'azpr_read_file', { path: '/src/Shared.java' }, { signal: { aborted: true } })).output;
  } });
  const receipt = await f.command();
  assert.match(receipt, COMPLETE, 'A stopped tool call does not end the run.');
  assert.match(outcomes.threads.message, /the host stopped the call/);
  assert.equal(outcomes.threadsRequestAborted, true, 'Its own Azure DevOps request was aborted.');
  assert.match(outcomes.read.message, /the host stopped the call/);
  assert.equal(outcomes.readRequestAborted, false, 'The read other sessions may be waiting for went on.');
  assert.match(outcomes.again, /shared code/);
  assert.equal(outcomes.sharedRequests, 1, 'The later call got the same read.');
  assert.match(outcomes.plain, /shared code/);
  assert.equal(signalReads, 2, 'The signal is read once per call, which is what tells OpenCode 2.3.0 that the tool stops by itself.');
  const secondPass = (await stageRecords(receipt)).find(stage => stage.role === 'azpr-review-reviewerb');
  assert.equal(secondPass.toolTimeouts, 0);
  assert.equal(secondPass.sessionReads, 2, 'Only reads whose content the session saw count: the assigned file and the shared one, once.');
});

test('a stopped tool call leaves the recursive listing and the archive download that the run\'s sessions share running, and a later call gets the same one', async t => {
  const azure = fakeAzure({ files: ['/src/Main.java', '/lib/Other.java'] });
  // Each Azure DevOps request with the signal it was sent with.
  const requests = [], send = azure.fetch;
  azure.fetch = (url, init = {}) => { requests.push({ query: new URL(url).searchParams, signal: init.signal }); return send(url, init); };
  const listing = scope => query => query.get('scopePath') === scope && query.get('recursionLevel') === 'Full' && query.get('$format') !== 'zip';
  const shared = [
    ['the recursive listing of azpr_find_files', 'azpr_find_files', { pattern: '*.java' }, listing('/'), /Main\.java/],
    ['the recursive listing of azpr_list_files', 'azpr_list_files', { path: '/lib', recursive: true }, listing('/lib'), /Other\.java/],
    ['the repository archive', 'azpr_search_code', { query: 'fixture code' }, query => query.get('$format') === 'zip', /Main\.java:1/],
  ];
  const outcomes = [];
  const f = await fixture(t, { azure, async during({ session, role, turn, invoke }) {
    if (turn || role !== 'azpr-review-reviewerb') return;
    for (const [, tool, input, matches] of shared) {
      const arrived = deferred(), release = deferred(), controller = new AbortController();
      // The answer is held back until the call that asked first was stopped and another one asks.
      azure.state.fail.items = async call => { if (matches(new URLSearchParams(call.query))) { arrived.resolve(); await release.promise; } };
      const stopped = invoke(session, tool, input, { signal: controller.signal }).then(() => 'returned', error => error.message);
      await within(arrived.promise);
      const request = requests.findLast(item => matches(item.query));
      controller.abort(new Error('Fixture: the host stopped the call'));
      const outcome = { stopped: await within(stopped, 1000), aborted: request?.signal.aborted };
      const again = invoke(session, tool, input);
      release.resolve();
      outcomes.push({ ...outcome, again: (await again).output, requests: requests.filter(item => matches(item.query)).length });
    }
    delete azure.state.fail.items;
  } });
  assert.match(await f.command(), COMPLETE);
  for (const [index, [name, , , , found]] of shared.entries()) {
    const outcome = outcomes[index];
    assert.match(String(outcome.stopped), /the host stopped the call/, `${name}: the stopped call ends at once.`);
    assert.equal(outcome.aborted, false, `${name}: the request other sessions may be waiting for goes on.`);
    assert.match(outcome.again, found, `${name}: a later call gets its result.`);
    assert.equal(outcome.requests, 1, `${name}: the later call asked for nothing again.`);
  }
});

test('the receipt lists the passes in their order and the report goes to the last of them, whichever session OpenCode creates first', async t => {
  // The host answers the second pass's session first: the first pass's is created only once that one exists.
  const second = deferred();
  const f = await fixture(t, { files: ['/src/Main.java'],
    async creating(input) { if (input.agent === 'azpr-review-reviewer') await second.promise; },
    created(session) { if (session.agent === 'azpr-review-reviewerb') second.resolve(); },
    // Neither pass files a finding, so no duplicate check and no rating follow: the last stage is the second pass.
    answer(input) { return ROLES[input.role].format === 'initial' ? { ...defaultAnswer(input), findings: [] } : undefined; } });
  const receipt = await f.command();
  assert.match(receipt, /\] COMPLETE/);
  const sessions = [...f.sessions.values()];
  assert.deepEqual(sessions.map(session => session.agent), ['azpr-review-reviewerb', 'azpr-review-reviewer'], 'The second pass\'s session exists first, and nothing follows the passes.');
  const rows = receipt.split('\n').filter(line => line.startsWith('- azpr-review-'));
  assert.deepEqual(rows.map(line => /^- (\S+) \[([^\]]+)\]/.exec(line).slice(1)), [['azpr-review-reviewer', 'reviewer 1 of 2'], ['azpr-review-reviewerb', 'reviewer 2 of 2']]);
  assert.equal(reportSession(receipt), sessions[0].id, 'The report is in the last pass\'s session, not in the one that was created last.');
  assert.ok(f.notices.some(n => n.sessionID === sessions[0].id && /^# AZPR [a-f0-9]{8} — COMPLETE\n/.test(n.text)));
});

test('once a run has ended, a command typed in a session it is deleting is refused, while it is saved and while the host deletes', async t => {
  const directory = await temporary(t);
  await oldReviews(directory, 20);
  const deleting = deferred(), stalled = deferred(), outcomes = {};
  const typed = (instance, sessionID) => instance.commands.get('pr-comment').execute({ sessionID, prompt: { text: '' }, delivery: 'steer' });
  const f = await fixture(t, { directory, files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    async remove(sessionID) {
      // The oldest saved review is evicted while the new one is saved: the new review's sessions all still exist.
      if (sessionID === 'ses_old_0') {
        outcomes.firstPass = f.sessionsFor('azpr-review-reviewer')[0].id;
        outcomes.checker = f.sessionsFor('azpr-review-dedupe')[0].id;
        outcomes.whileSaved = await typed(f, outcomes.firstPass).then(() => 'started', error => error.message);
        outcomes.recordWhileSaved = (await savedReviews(f)).find(review => review.origin === 'ordinary');
      }
      // The deletion of the second pass's session stalls, so a command can be typed there while it is under way.
      if (f.sessions.get(sessionID)?.agent === 'azpr-review-reviewerb') { deleting.resolve(sessionID); await stalled.promise; }
    } });
  t.after(() => stalled.resolve());
  const reviewing = f.command();
  const secondPass = await within(deleting.promise);
  assert.ok(secondPass, 'The cleanup reached the session of the second pass.');
  await assert.rejects(typed(f, secondPass), /This reviewer session is being deleted: its run has ended, or its review is no longer kept\. Type the command in the conversation/);
  stalled.resolve();
  const receipt = await reviewing;
  assert.match(receipt, COMPLETE);
  const report = reportSession(receipt);
  assert.match(outcomes.whileSaved, /This reviewer session is being deleted: its run has ended/, 'Refused from the moment the run ended, before anything was saved or deleted.');
  // The record saved before the deletions names the sessions to delete apart: a process ending then would not take them for the review's own.
  assert.deepEqual(outcomes.recordWhileSaved.reportSessions, [report]);
  assert.deepEqual(outcomes.recordWhileSaved.closingSessions.sort(), [outcomes.firstPass, secondPass, outcomes.checker].sort());
  const saved = await savedReview(f, reviewId(receipt));
  assert.deepEqual(saved.reportSessions, [report]);
  assert.equal(Object.hasOwn(saved, 'closingSessions'), false, 'OpenCode confirmed every deletion.');
  assert.deepEqual([...f.sessions.keys()], [report]);
  assert.ok(receipt.includes('\nSession notice: 3 reviewer session(s) of this run were deleted'), receipt);
});

test('a review is not evicted until its command has ended: the cleanup, the receipt and the comment step it hands on', async t => {
  const stalled = deferred(), deleting = deferred();
  let stuck;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    async remove(sessionID) { stuck ??= sessionID; if (sessionID === stuck) { deleting.resolve(); await stalled.promise; } } });
  t.after(() => stalled.resolve());
  const first = f.command('pr-review', `${f.azure.prUrl()} --preview`, 'origin-0');
  await within(deleting.promise);
  // The cleanup has begun, so the report is queued: with findings, the rating's session holds it.
  const report = f.sessionsFor('azpr-review-rating')[0].id;
  assert.ok(f.notices.some(n => n.sessionID === report && /^# AZPR [a-f0-9]{8} — COMPLETE\n/.test(n.text)));
  // Twenty newer reviews complete in other conversations while the first one's cleanup waits for the host.
  for (let n = 1; n <= 20; n++) assert.match(await f.command('pr-review', f.azure.prUrl(), `origin-${n}`), COMPLETE);
  const oldest = (await savedReviews(f)).sort((a, b) => a.completedAt.localeCompare(b.completedAt))[0];
  assert.equal(oldest.origin, 'origin-0', 'The first review is still saved, one over the limit.');
  assert.equal((await savedReviews(f)).length, 21);
  assert.ok(f.sessions.has(report), 'Its report session was not deleted under it.');
  stalled.resolve();
  const receipt = await first;
  assert.match(receipt, COMPLETE);
  const review = reviewId(receipt);
  // The comment step the review hands on still finds the review, its data and its report session.
  const preview = await within(f.waitFor(notices => notices.find(n => n.sessionID === 'origin-0' && /^\[AZPR [a-f0-9]{8}\] [A-Z_]+; source review=/.test(n.text))));
  assert.match(preview.text, new RegExp(`\\] PREVIEW; source review=${review}\\n`), preview.text);
  assert.ok(f.sessions.has(report), 'The receipt names a session that exists.');
  assert.equal((await savedReviews(f)).filter(saved => saved.id === review).length, 1);
  assert.equal((await savedReviews(f)).length, 21, 'No save brought back a second record, and none was evicted under the command.');
  // Its turn comes with the next completed review: it is the oldest of 22 then.
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'origin-21'), COMPLETE);
  const saved = await savedReviews(f);
  assert.equal(saved.length, 20);
  assert.ok(!saved.some(item => item.id === review));
  assert.ok(!f.sessions.has(report), 'The evicted review took its report session with it.');
});

test('a session a command still owes its answer is not deleted, and is one of the review\'s own afterwards', async t => {
  const { entered: answering, release, pause } = gate(t);
  let started, listing;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    async during({ role }) {
      if (role !== 'azpr-review-rating' || started) return;
      // While the review still runs (its last stage has begun), a person asks in the first pass's session which
      // reviews are saved. The answer is still on its way when the run ends and its cleanup comes to that session.
      started = f.sessionsFor('azpr-review-reviewer')[0].id;
      listing = f.commands.get('pr-comment').execute({ sessionID: started, prompt: { text: '--list' }, delivery: 'steer' });
      await within(answering.promise);
    },
    async syntheticDelay(input) { if (started && input.sessionID === started) { await pause(); } } });
  const receipt = await f.command();
  assert.match(receipt, COMPLETE);
  const review = reviewId(receipt), report = reportSession(receipt);
  assert.ok(f.sessions.has(started), 'The session was left alone although no run was active in it.');
  assert.ok(receipt.includes('\nSession notice: 2 reviewer session(s) of this run were deleted'), receipt);
  assert.deepEqual([...f.sessions.keys()].sort(), [report, started].sort(), 'The second pass and the duplicate check are gone.');
  const saved = await savedReview(f, review);
  assert.deepEqual(saved.reportSessions.sort(), [report, started].sort(), 'Still there, it is one of the review\'s own sessions and goes with the review.');
  assert.equal(Object.hasOwn(saved, 'closingSessions'), false);
  release.resolve();
  await listing;
  assert.ok(f.notices.some(n => n.sessionID === started && /No completed review is saved for this conversation/.test(n.text)), 'The answer arrived where the command was typed.');
  // Commands work there again, and mean this review.
  assert.match(await f.command('pr-comment', '--list', started), new RegExp(`- review ${review} \\(/pr-review\\) of PR #123 [^\\n]*; current\\n`));
});

test('a session whose deletion OpenCode never answered stays closed to commands, also after a restart, and is on its run\'s own record as still to be deleted', async t => {
  const f = await unansweredDeletion(t);
  const receipt = await f.command();
  assert.match(receipt, COMPLETE);
  const review = reviewId(receipt), report = reportSession(receipt);
  assert.ok(receipt.includes('\nSession notice: 2 reviewer session(s) of this run were deleted'), 'Only the deletions OpenCode confirmed are counted: two of three.');
  const saved = await savedReview(f, review);
  assert.deepEqual(saved.reportSessions, [report], 'It is no session of the review any more.');
  assert.deepEqual(saved.closingSessions, [f.unanswered], 'It stays on the review\'s record apart, to be deleted with the review.');
  // The run that asked for the deletion records it as still to be deleted, under a name of its own, and its record goes.
  const records = await sessionRecords(f);
  assert.deepEqual(records.retried, [[f.unanswered]]);
  assert.ok(records.names.length === 1 && records.names[0].endsWith(`-retry${review}u.json`), records.names.join());
  assert.deepEqual(await runFiles(f), []);
  // OpenCode may still carry the deletion out, so no command starts there: its answer could lose its session.
  const typed = instance => instance.commands.get('pr-comment').execute({ sessionID: f.unanswered, prompt: { text: '--list' }, delivery: 'steer' });
  await assert.rejects(typed(f), /This reviewer session is being deleted: its run has ended/);
  // A new plugin instance does not know what the earlier one was waiting for; the records tell it. Here OpenCode
  // still has the session and refuses to delete it.
  await f.cleanup();
  let refuse = true;
  const removed = [];
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.debug.enabled = false; },
    remove: sessionID => { removed.push(sessionID); if (refuse && sessionID === f.unanswered) throw new Error('Fixture deletion refused'); } });
  await eventually(() => removed.includes(f.unanswered), 'Tried again at the pass after the load.');
  await assert.rejects(typed(g), /This reviewer session is being deleted: its run has ended/);
  assert.match(await g.command('pr-comment', '--list', report), /Reviews saved for this conversation \(1\)/, 'The review\'s own session still works.');
  // Evicted with its review, its sessions are asked to be deleted.
  for (let n = 1; n <= 20; n++) assert.match(await g.command('pr-review', f.azure.prUrl(), `origin-${n}`), COMPLETE);
  assert.ok(removed.includes(report));
  // Once OpenCode deletes it, no record names it any more.
  refuse = false;
  assert.match(await g.command('pr-check'), /\] READY\n/);
  await eventually(async () => !(await sessionRecords(g)).retried.length, 'Its records go.');
});

test('an unfinished review keeps its draft session until its command has ended, whatever other runs finish meanwhile', async t => {
  const stalled = deferred(), deleting = deferred();
  let stuck;
  const f = await fixture(t, { settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    answer: garbled,
    async remove(sessionID) { stuck ??= sessionID; if (sessionID === stuck) { deleting.resolve(); await stalled.promise; } } });
  t.after(() => stalled.resolve());
  const first = f.command('pr-review', f.azure.prUrl(), 'origin-0');
  await within(deleting.promise);
  const draft = draftSession(f);
  // Twenty newer unfinished runs end in other conversations while the first one's cleanup waits for the host.
  for (let n = 1; n <= 20; n++) assert.match(await f.command('pr-review', f.azure.prUrl(), `origin-${n}`), /\] PARTIAL/);
  assert.ok(f.sessions.has(draft), 'The record of its sessions was not released under it.');
  const meanwhile = await sessionRecords(f);
  assert.equal(meanwhile.kept.length, 21, 'One record over the limit while its command has not ended.');
  assert.deepEqual(meanwhile.kept[0], [draft]);
  assert.equal(meanwhile.retried.length, 1, 'The sessions its cleanup is deleting are on record apart.');
  assert.ok(meanwhile.retried[0].includes(stuck) && !meanwhile.retried[0].includes(draft));
  // The passes those runs started left them to the run's own cleanup: OpenCode was asked once.
  assert.equal(f.calls.filter(call => call.kind === 'remove' && call.sessionID === stuck).length, 1);
  stalled.resolve();
  const receipt = await first;
  assert.match(receipt, /\] PARTIAL/);
  assert.ok(receipt.includes(`session=${draft}`) && f.sessions.has(draft), 'The receipt names a draft session that exists.');
  const after = await sessionRecords(f);
  assert.deepEqual(after.kept[0], [draft], 'Its record holds what it keeps.');
  assert.deepEqual(after.retried, [], 'Nothing is left to delete.');
  // Its turn comes with the next run: its record is the oldest of 22.
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'origin-21'), /\] PARTIAL/);
  await eventually(async () => (await sessionRecords(f)).kept.length === 20 && !f.sessions.has(draft), 'Its record was not released with the next run.');
});

test('a session leaves the records only when it is gone: kept drafts in use, refused deletions and evicted reviews', async t => {
  // 1. A person types a command in an older unfinished review's draft session while 20 later unfinished runs push
  //    its record beyond the limit: the draft is spared, and recorded as still to be deleted.
  const { entered: answering, release, pause } = gate(t);
  let draft, refuse;
  const f = await fixture(t, { settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    answer: garbled,
    remove(sessionID) { if (refuse?.(sessionID)) throw new Error('Fixture deletion refused'); },
    async syntheticDelay(input) { if (draft && input.sessionID === draft && /No completed review/.test(input.text)) { await pause(); } } });
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'origin-0'), /\] PARTIAL/);
  draft = draftSession(f);
  const listing = f.commands.get('pr-comment').execute({ sessionID: draft, prompt: { text: '--list' }, delivery: 'steer' });
  await within(answering.promise);
  for (let n = 1; n <= 20; n++) assert.match(await f.command('pr-review', f.azure.prUrl(), `origin-${n}`), /\] PARTIAL/);
  await eventually(async () => (await sessionRecords(f)).retried.length === 1 && (await sessionRecords(f)).kept.length === 20);
  assert.ok(f.sessions.has(draft), 'The draft a command answers in was not deleted.');
  let records = await sessionRecords(f);
  assert.deepEqual(records.retried, [[draft]], 'It is on record as still to be deleted.');
  assert.equal(records.kept.length, 20, 'Its own record made room for the newest 20.');
  release.resolve();
  await listing;
  // 2. The next pass deletes it. A deletion OpenCode refuses is recorded the same way and tried again.
  const drafts = () => new Set(f.notices.filter(n => /^# AZPR [a-f0-9]{8} — PARTIAL\n/.test(n.text)).map(n => n.sessionID));
  refuse = sessionID => sessionID !== draft && drafts().has(sessionID);
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'origin-21'), /\] PARTIAL/);
  await eventually(async () => !f.sessions.has(draft) && (await sessionRecords(f)).kept.length === 20 && (await sessionRecords(f)).retried.length === 1 && (await sessionRecords(f)).retried[0][0] !== draft, 'The spared draft did not go with the next pass.');
  records = await sessionRecords(f);
  assert.equal(records.retried.length, 1);
  const [refused] = records.retried[0];
  assert.ok(f.sessions.has(refused) && refused !== draft, 'The draft OpenCode refused to delete is on record as still to be deleted.');
  assert.equal(records.kept.length, 20);
  refuse = null;
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'origin-22'), /\] PARTIAL/);
  await eventually(async () => !f.sessions.has(refused) && !(await sessionRecords(f)).retried.length && (await sessionRecords(f)).kept.length === 20);

  // 3. An evicted review whose report session cannot be deleted leaves that session on record as still to be
  //    deleted. It takes no commands, also after a restart, and a pass at load tries it again.
  const directory = await temporary(t);
  await oldReviews(directory, 20);
  let refusing = true;
  const options = { directory, files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; },
    remove(sessionID) { if (refusing && sessionID === 'ses_old_0') throw new Error('Fixture deletion refused'); } };
  const g = await fixture(t, options);
  assert.match(await g.command(), COMPLETE);
  const evicted = await sessionRecords(g);
  assert.deepEqual(evicted.retried, [['ses_old_0']]);
  assert.match(evicted.names[0], /-retry00000000\.json$/, 'The record is the evicted review\'s.');
  assert.deepEqual(evicted.kept, []);
  const fromOld = instance => instance.commands.get('pr-review').execute({ sessionID: 'ses_old_0', prompt: { text: g.azure.prUrl() }, delivery: 'steer' });
  await assert.rejects(fromOld(g), /This reviewer session is being deleted: its run has ended, or its review is no longer kept/);
  // A successful review tries it again too; OpenCode still refuses.
  const attempts = instance => instance.calls.filter(call => call.kind === 'remove' && call.sessionID === 'ses_old_0').length;
  await eventually(() => attempts(g) >= 2, 'The pass after the review that evicted it did not try again.');
  const before = attempts(g);
  assert.match(await g.command('pr-review', g.azure.prUrl(), 'again'), COMPLETE);
  await eventually(() => attempts(g) > before, 'Not tried again after a successful review.');
  await eventually(async () => (await sessionRecords(g)).retried.length === 1);
  await g.cleanup();
  const h = await fixture(t, { ...options, azure: g.azure });
  await assert.rejects(fromOld(h), /This reviewer session is being deleted: its run has ended, or its review is no longer kept/, 'Still closed after the restart.');
  const tried = instance => instance.calls.some(call => call.kind === 'remove' && call.sessionID === 'ses_old_0');
  for (let waited = 0; !tried(h); waited += 5) { assert.ok(waited < 5000, 'The pass at load did not try it.'); await sleep(5); }
  assert.deepEqual((await sessionRecords(h)).retried, [['ses_old_0']], 'OpenCode still refuses: the record stays.');
  await h.cleanup();
  refusing = false;
  const i = await fixture(t, { ...options, azure: g.azure });
  for (let waited = 0; (await sessionRecords(i)).retried.length; waited += 5) { assert.ok(waited < 5000, 'The pass at load did not delete it.'); await sleep(5); }
  assert.ok(tried(i));
});

test('what could not be deleted of an unfinished run stays on record when the run\'s kept draft expires', async t => {
  let stuck, refusing = true;
  const f = await fixture(t, { settings: s => { s.debug.enabled = false; },
    remove(sessionID) { stuck ??= sessionID; if (refusing && sessionID === stuck) throw new Error('Fixture deletion refused'); },
    answer: garbled });
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'origin-0'), /\] PARTIAL/);
  const draft = draftSession(f);
  assert.deepEqual(await sessionRecords(f).then(({ kept, retried }) => ({ kept, retried })), { kept: [[draft]], retried: [[stuck]] });
  // Twenty later unfinished runs push the first run's kept draft beyond the limit, while OpenCode still refuses to
  // delete the run's other session. The run has two records then, and one pass deals with both.
  for (let n = 1; n <= 20; n++) assert.match(await f.command('pr-review', f.azure.prUrl(), `origin-${n}`), /\] PARTIAL/);
  await eventually(async () => !f.sessions.has(draft) && (await sessionRecords(f)).kept.length === 20, 'The expired draft did not go.');
  assert.ok(f.sessions.has(stuck));
  assert.deepEqual((await sessionRecords(f)).retried, [[stuck]], 'The session that is still there is still on record: the draft\'s outcome did not replace it.');
  refusing = false;
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'origin-21'), /\] PARTIAL/);
  await eventually(async () => !f.sessions.has(stuck) && !(await sessionRecords(f)).retried.length, 'It was not tried again.');
});

test('a session of an unfinished review that is still to be deleted takes no commands, also after a restart', async t => {
  const typed = (instance, sessionID) => instance.commands.get('pr-comment').execute({ sessionID, prompt: { text: '--list' }, delivery: 'steer' });
  // 1. A deletion OpenCode never answered may still be carried out.
  const answer = deferred();
  let stuck;
  const f = await fixture(t, { settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 30, answer: garbled,
    async remove(sessionID) { stuck ??= sessionID; if (sessionID === stuck) await answer.promise; } });
  t.after(() => answer.resolve());
  assert.match(await f.command(), /\] PARTIAL/);
  assert.deepEqual((await sessionRecords(f)).retried, [[stuck]]);
  await assert.rejects(typed(f, stuck), /This reviewer session is being deleted: its run has ended/);
  await f.cleanup();
  // A new plugin instance does not know what the earlier one was waiting for; the record tells it.
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.debug.enabled = false; },
    remove(sessionID) { if (sessionID === stuck) throw new Error('Fixture deletion refused'); } });
  await assert.rejects(typed(g, stuck), /This reviewer session is being deleted: its run has ended/);
  await g.cleanup();
  // Also where sessions are no longer deleted: the session stays closed, and every record is left as it is,
  // those of kept sessions beyond the limit too, so that nothing is forgotten if deletion is turned on again.
  const earlier = await createReviewStore({ root: f.stateDirectory });
  for (let n = 0; n < 21; n++) await earlier.keepSessions(`0000${String(n).padStart(4, '0')}`, [`ses_kept_${n}`]);
  const before = await sessionRecords(f);
  assert.equal(before.kept.length, 22);
  const h = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.debug.enabled = false; s.deletePrivateSessions = false; } });
  await assert.rejects(typed(h, stuck), /This reviewer session is being deleted: its run has ended/);
  await sleep(100);
  assert.equal(h.calls.filter(call => call.kind === 'remove').length, 0);
  assert.deepEqual(await sessionRecords(h), before);

  // 2. A session a command still answered in when the run ended is spared, closed, and deleted at the next pass.
  const { entered: answering, release, pause } = gate(t);
  let started, listing;
  const i = await fixture(t, { settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000, answer: garbled,
    async during({ role }) {
      // While the second pass runs, a person types a command in the session of the first one.
      if (role !== 'azpr-review-reviewerb' || started) return;
      [started] = [...i.sessions.keys()];
      listing = typed(i, started);
      await within(answering.promise);
    },
    async syntheticDelay(input) { if (started && input.sessionID === started) { await pause(); } } });
  assert.match(await i.command(), /\] PARTIAL/);
  const draft = draftSession(i);
  assert.ok(started !== draft && i.sessions.has(started), 'The session the command answers in was left alone.');
  assert.deepEqual(await sessionRecords(i).then(({ kept, retried }) => ({ kept, retried })), { kept: [[draft]], retried: [[started]] });
  await assert.rejects(typed(i, started), /This reviewer session is being deleted: its run has ended/, 'No further command starts there.');
  release.resolve();
  await listing;
  assert.ok(i.notices.some(n => n.sessionID === started && /No completed review is saved for this conversation/.test(n.text)), 'The answer arrived where the command was typed.');
  assert.match(await i.command('pr-review', i.azure.prUrl(), 'second'), /\] PARTIAL/);
  await eventually(async () => !i.sessions.has(started) && !(await sessionRecords(i)).retried.length, 'The next pass did not delete it.');
  assert.ok(i.sessions.has(draft));
});

test('an evicted review stays on record until its sessions are dealt with, so a process that ends meanwhile finds it again', async t => {
  const directory = await temporary(t);
  await oldReviews(directory, 20);
  const stalled = deferred(), deleting = deferred();
  const f = await fixture(t, { directory, files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    async remove(sessionID) { if (sessionID === 'ses_old_0') { deleting.resolve(); await stalled.promise; } } });
  t.after(() => stalled.resolve());
  const reviewing = f.command();
  await within(deleting.promise);
  // OpenCode is deleting the evicted review's session; the record that names it is still there.
  assert.ok((await savedReviews(f)).some(review => review.id === '00000000'), 'A process that ended now would still know the session.');
  // The next process finds the review over the limit again and deletes its session.
  const removed = [];
  const g = await fixture(t, { directory, azure: f.azure, settings: s => { s.debug.enabled = false; }, remove: sessionID => { removed.push(sessionID); } });
  assert.deepEqual(removed, ['ses_old_0']);
  assert.ok(!(await savedReviews(g)).some(review => review.id === '00000000'));
  assert.deepEqual((await sessionRecords(g)).retried, []);
  stalled.resolve();
  assert.match(await reviewing, COMPLETE);
});

test('a session created after its stage was stopped is on record and closed while it is deleted', async t => {
  const entered = deferred(), release = deferred(), stalled = deferred();
  const f = await fixture(t, { files: ['/src/Main.java'], removeTimeoutMs: 60000,
    async creating() { entered.resolve(); await release.promise; },
    async remove() { await stalled.promise; } });
  t.after(() => { release.resolve(); stalled.resolve(); });
  const running = f.command();
  await entered.promise;
  assert.match(await f.command('pr-stop', ''), /cancellation requested/);
  assert.match(await running, /\] CANCELLED/);
  // The host finishes creating the sessions of both passes only now, and is slow to delete them.
  release.resolve();
  await eventually(async () => (await sessionRecords(f)).retried.flat().length === 2, 'The late sessions were not put on record.');
  const late = [...f.sessions.keys()];
  const { retried, names } = await sessionRecords(f);
  assert.deepEqual(retried.flat().sort(), [...late].sort(), 'A process that ended now would still know both.');
  // A record's name ends with its ID, and one of the same ID can replace another.
  assert.equal(new Set(names.map(name => name.slice(name.lastIndexOf('-') + 1))).size, 2, `Each is recorded under an ID of its own: ${names.join()}`);
  await assert.rejects(f.commands.get('pr-comment').execute({ sessionID: late[0], prompt: { text: '--list' }, delivery: 'steer' }), /This reviewer session is being deleted/);
  stalled.resolve();
  await eventually(async () => !f.sessions.size && !(await sessionRecords(f)).retried.length, 'The late sessions or their records stayed.');
  // A later prompt in such a session is refused like any private session's.
  await assert.rejects(f.emit('session', 'prompt', { sessionID: late[0], prompt: { text: 'anything' } }), /Only the exact plugin-started reviewer input is authorized/);
});

test('a run stopped in any microtask after the host created a session leaves no session behind', async t => {
  for (let after = 0; after <= 12; after++) {
    let stopping;
    const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; },
      created() {
        stopping ??= (async () => { for (let turn = 0; turn < after; turn++) await null; return f.command('pr-stop', ''); })();
      } });
    assert.match(await f.command(), /\] CANCELLED/);
    assert.match(await stopping, /cancellation requested/);
    await eventually(async () => !f.sessions.size && !(await sessionRecords(f)).retried.length, `Stopped ${after} microtask(s) after the first session was created, a session or its record stayed.`);
  }
});

test('the review whose receipt arrives last is the current one, also when its cleanup waited while another review was used', async t => {
  const current = async instance => /- review ([a-f0-9]{8}) [^\n]*; current\n/.exec(await instance.command('pr-comment', '--list'))?.[1];
  // 1. A comment run: OpenCode is slow to delete its planner session, and a person looks at another review meanwhile.
  const stalled = deferred(), deleting = deferred();
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    async remove(sessionID) { if (f.sessions.get(sessionID)?.agent === 'azpr-review-comment-plan') { deleting.resolve(); await stalled.promise; } } });
  t.after(() => stalled.resolve());
  const a = reviewId(await f.command()), b = reviewId(await f.command());
  assert.equal(await current(f), b);
  const previewing = f.command('pr-comment', a);
  await within(deleting.promise);
  assert.match(await f.command('pr-comment', `${b} --show`), new RegExp(`Review ${b} has no saved preview`));
  stalled.resolve();
  const preview = await previewing;
  assert.match(preview, new RegExp(`\\] PREVIEW; source review=${a}\\n`));
  assert.equal(await current(f), a, 'A command without an ID acts on the review whose receipt arrived last.');
  // The choice is saved: a restarted process acts on the same review.
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.debug.enabled = false; } });
  assert.equal(await current(g), a);

  // 2. A review: OpenCode is slow to delete one of its reviewer sessions, and a person looks at an earlier review.
  const waiting = deferred(), reached = deferred();
  let slow = false;
  const h = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    async remove() { if (slow) { slow = false; reached.resolve(); await waiting.promise; } } });
  t.after(() => waiting.resolve());
  const earlier = reviewId(await h.command());
  slow = true;
  const reviewing = h.command();
  await within(reached.promise);
  assert.match(await h.command('pr-comment', `${earlier} --show`), new RegExp(`Review ${earlier} has no saved preview`));
  waiting.resolve();
  const receipt = await reviewing;
  assert.match(receipt, COMPLETE);
  assert.equal(await current(h), reviewId(receipt), 'The review whose receipt arrived last, not the one looked at during its cleanup.');
  await h.cleanup();
  const i = await fixture(t, { directory: h.directory, azure: h.azure, settings: s => { s.debug.enabled = false; } });
  assert.equal(await current(i), reviewId(receipt));
});

test('what could not be deleted is tried again after every run: one that creates no session, and a comment run', async t => {
  const directory = await temporary(t);
  await oldReviews(directory, 20);
  const f = await fixture(t, { directory, files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; },
    remove(sessionID) { if (sessionID === 'ses_old_0') throw new Error('Fixture deletion refused'); } });
  const attempts = () => f.calls.filter(call => call.kind === 'remove' && call.sessionID === 'ses_old_0').length;
  // The review that evicts the oldest one asks OpenCode twice: when it evicts, and in the pass after it.
  const review = reviewId(await f.command());
  await eventually(() => attempts() === 2, 'The pass after the review did not try again.');
  // A check creates no session; a pass follows it all the same.
  const created = () => f.calls.filter(call => call.kind === 'create').length, before = created();
  assert.match(await f.command('pr-check'), /^\[AZPR [a-f0-9]{8}\] [A-Z_]+/);
  assert.equal(created(), before, 'The check created no session.');
  await eventually(() => attempts() === 3, 'A run that created no session started no pass.');
  // So does a comment run.
  assert.match(await f.command('pr-comment', review), /\] PREVIEW; source review=/);
  await eventually(() => attempts() === 4, 'A comment run started no pass.');
  assert.deepEqual((await sessionRecords(f)).retried, [['ses_old_0']], 'OpenCode still refuses: it stays on record.');
});

test('a later preview survives the cleanup of an earlier comment run whose planning failed', async t => {
  const stalled = deferred(), deleting = deferred();
  let failPlanning = true, stuck;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    answer: ({ role }) => failPlanning && ROLES[role].format === 'comment-plan' ? { $provider: 401 } : undefined,
    async remove(sessionID) {
      if (f.sessions.get(sessionID)?.agent !== 'azpr-review-comment-plan') return;
      stuck ??= sessionID;
      if (sessionID === stuck) { deleting.resolve(); await stalled.promise; }
    } });
  t.after(() => stalled.resolve());
  const review = reviewId(await f.command());
  // The first comment run fails while planning; OpenCode is slow to delete its planner session.
  const failed = f.command('pr-comment', '');
  await within(deleting.promise);
  // The person fixes the cause and tries again at once: this run plans and saves a preview.
  failPlanning = false;
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW; source review=/);
  assert.ok((await savedReview(f, review)).plan, 'The preview is saved.');
  stalled.resolve();
  assert.match(await failed, /\] INCOMPLETE; source review=/);
  assert.ok((await savedReview(f, review)).plan, 'The earlier run\'s cleanup did not erase it.');
  assert.match(await f.command('pr-comment', '--show'), /Saved preview of review [a-f0-9]{8}, planned /);
});

test('a review whose session a running command answers in is not evicted under it', async t => {
  const planning = deferred(), entered = deferred();
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; },
    async during({ role }) { if (role === 'azpr-review-comment-plan') { entered.resolve(); await planning.promise; } } });
  t.after(() => planning.resolve());
  const older = await f.command(), newer = await f.command();
  const olderReport = reportSession(older);
  // In the older review's report session a person asks for the newer review's comments: the answer goes there.
  await f.commands.get('pr-comment').execute({ sessionID: olderReport, prompt: { text: reviewId(newer) }, delivery: 'steer' });
  await within(entered.promise);
  // Twenty more reviews complete elsewhere while that command plans: both reviews are over the limit now.
  for (let n = 1; n <= 20; n++) assert.match(await f.command('pr-review', f.azure.prUrl(), `origin-${n}`), COMPLETE);
  assert.ok(f.sessions.has(olderReport), 'The session the command answers in still exists.');
  const kept = (await savedReviews(f)).map(review => review.id);
  assert.ok(kept.includes(reviewId(older)) && kept.includes(reviewId(newer)), 'Neither the review that owns it nor the one being commented on was evicted.');
  planning.resolve();
  const preview = await within(f.waitFor(notices => notices.find(n => n.sessionID === olderReport && /\] PREVIEW; source review=/.test(n.text))));
  assert.match(preview.text, new RegExp(`\\] PREVIEW; source review=${reviewId(newer)}\\n`));
  // The next completed review evicts what waited.
  assert.match(await f.command('pr-review', f.azure.prUrl(), 'origin-21'), COMPLETE);
  const after = (await savedReviews(f)).map(review => review.id);
  assert.equal(after.length, 20);
  assert.ok(!after.includes(reviewId(older)) && !after.includes(reviewId(newer)));
  assert.ok(!f.sessions.has(olderReport), 'The evicted review took its report session with it.');
});

test('a run\'s sessions are on record before any is deleted, for a comment run and for an unfinished review', async t => {
  // A comment run: while its planner session's deletion waits for the host, the saved review names that session.
  const stalled = deferred(), deleting = deferred();
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    async remove(sessionID) { if (f.sessions.get(sessionID)?.agent === 'azpr-review-comment-plan') { deleting.resolve(sessionID); await stalled.promise; } } });
  t.after(() => stalled.resolve());
  const receipt = await f.command();
  const review = reviewId(receipt), report = reportSession(receipt);
  const previewing = f.command('pr-comment', '');
  const planner = await within(deleting.promise);
  const meanwhile = await savedReview(f, review);
  assert.deepEqual(meanwhile.closingSessions, [planner], 'A process that ended now would still know the planner session, and that it may be gone.');
  assert.deepEqual(meanwhile.reportSessions, [report]);
  stalled.resolve();
  assert.match(await previewing, /\] PREVIEW; source review=/);
  const after = await savedReview(f, review);
  assert.deepEqual(after.reportSessions, [report]);
  assert.equal(Object.hasOwn(after, 'closingSessions'), false);

  // An unfinished review: while its cleanup is under way every session is on record, the one it keeps apart from
  // those it is deleting.
  const waiting = deferred(), reached = deferred();
  let stuck;
  // Three passes, so that the run has two sessions to delete besides the one it keeps.
  const g = await fixture(t, { settings: s => { s.debug.enabled = false; s.models.review.reviewers = ['fixture/review-a', 'fixture/review-b', 'fixture/review-a']; }, removeTimeoutMs: 60000, answer: garbled,
    async remove(sessionID) { stuck ??= sessionID; if (sessionID === stuck) { reached.resolve(); await waiting.promise; } } });
  t.after(() => waiting.resolve());
  const partial = g.command();
  await within(reached.promise);
  const draft = draftSession(g);
  const during = await sessionRecords(g);
  assert.deepEqual(during.kept, [[draft]], 'The session holding the draft is the one the run keeps.');
  assert.equal(during.retried.length, 1);
  assert.equal(during.retried[0].length, 2, 'The other sessions are on record as still to be deleted before any is.');
  assert.ok(during.retried[0].includes(stuck) && g.sessions.has(stuck));
  // The process ends here. The next one knows which sessions were still to go: they take no commands, and it
  // deletes them at once, without waiting for 20 later runs.
  const removed = [];
  const h = await fixture(t, { directory: g.directory, azure: g.azure, settings: s => { s.debug.enabled = false; }, remove: sessionID => { removed.push(sessionID); } });
  await assert.rejects(h.commands.get('pr-comment').execute({ sessionID: stuck, prompt: { text: '--list' }, delivery: 'steer' }), /This reviewer session is being deleted/);
  await eventually(async () => !(await sessionRecords(h)).retried.length, 'The pass at load did not deal with them.');
  assert.deepEqual([...removed].sort(), [...during.retried[0]].sort());
  assert.deepEqual((await sessionRecords(h)).kept, [[draft]], 'The draft session stays the run\'s own.');
  await h.cleanup();
  waiting.resolve();
  assert.match(await partial, /\] PARTIAL/);
  assert.deepEqual(await sessionRecords(g).then(({ kept, retried }) => ({ kept, retried })), { kept: [[draft]], retried: [] }, 'One record for the run, with what it keeps.');
});

test('a comment planning that failed leaves alone a preview that another command planned while it ended', async t => {
  const entered = deferred(), gate = deferred();
  t.after(() => gate.resolve());
  // The first planning session fails for good; the second plans as usual.
  let planners = 0;
  const f = await fixture(t, { files: ['/src/Main.java'], answer(input) {
    if (input.role !== 'azpr-review-comment-plan' || input.turn) return undefined;
    return ++planners === 1 ? { $provider: 401, $providerType: 'provider.auth' } : undefined;
  } });
  const id = reviewId(await f.command());
  // The failed run's diagnostics are saved after its command locks were released: that save stalls.
  let armed = true;
  const restore = replaced(t, fsPromises, 'writeFile', original => async (file, data, ...rest) => {
    if (armed && /[\\/]result\.json$/.test(String(file))) { armed = false; entered.resolve(); await gate.promise; }
    return original(file, data, ...rest);
  });
  const failing = f.command('pr-comment', id);
  assert.equal(await within(entered.promise.then(() => true), 5000), true, 'The failed run is saving its diagnostics.');
  const second = await within(f.command('pr-comment', id), 5000);
  assert.match(second ?? 'timed out', /^\[AZPR [a-f0-9]{8}\] PREVIEW; source review=/);
  restore();
  gate.resolve();
  assert.doesNotMatch(await failing, /\] PREVIEW;/);
  // The preview the second command planned is the review's: shown again, and on record.
  assert.match(await f.command('pr-comment', `${id} --show`), new RegExp(`^\\[AZPR\\] Saved preview of review ${id}`));
  assert.ok((await savedReview(f, id)).plan, 'The saved review keeps the preview.');
});

test('a tool call stopped while its observation is saved ends at once and is credited with no read', async t => {
  const entered = deferred(), gate = deferred(), outcomes = {};
  t.after(() => gate.resolve());
  const f = await fixture(t, { azure: fakeAzure({ files: ['/src/Main.java'], sources: { '/src/Other.java': 'other code\n' } }),
    async during({ session, role, turn, invoke }) {
      if (turn !== 0 || role !== 'azpr-review-reviewerb') return;
      // The tool's own work is done when the text it showed is saved for comment planning; that save stalls.
      const restore = replaced(t, fsPromises, 'writeFile', original => async (file, data, ...rest) => { if (data === 'other code\n') { entered.resolve(); await gate.promise; } return original(file, data, ...rest); });
      const controller = new AbortController();
      const pending = invoke(session, 'azpr_read_file', { path: '/src/Other.java' }, { signal: controller.signal }).then(() => 'returned', error => error);
      outcomes.saving = await within(entered.promise.then(() => true), 2000);
      controller.abort(new Error('Fixture: the host stopped the call'));
      outcomes.stopped = await within(pending, 1000);
      restore();
      gate.resolve();
    } });
  const receipt = await f.command();
  assert.match(receipt, COMPLETE);
  assert.equal(outcomes.saving, true, 'The call was stopped while its observation was being saved.');
  assert.match(outcomes.stopped?.message ?? String(outcomes.stopped), /the host stopped the call/, 'It ended without waiting for the save.');
  const secondPass = (await stageRecords(receipt)).find(stage => stage.role === 'azpr-review-reviewerb');
  assert.equal(secondPass.sessionReads, 1, 'Only the assigned file: the stopped call showed the session nothing.');
  assert.doesNotMatch(receipt, /observation could not be saved/);
});

test('a review cannot be started from a saved review\'s own session, also after a restart', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; } });
  const receipt = await f.command();
  const report = reportSession(receipt);
  const start = (fixtureInstance, name) => fixtureInstance.commands.get(name).execute({ sessionID: report, prompt: { text: f.azure.prUrl() }, delivery: 'steer' });
  await assert.rejects(start(f, 'pr-review'), /Start a new review from your ordinary development session, not a reviewer session/);
  // A new plugin instance no longer knows which sessions the earlier one created; the saved review still names its own.
  await f.cleanup();
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.debug.enabled = false; } });
  for (const name of ['pr-review', 'pr-quick', 'pr-check']) {
    await assert.rejects(start(g, name), /Start a new review from your ordinary development session, not a reviewer session/, name);
  }
  assert.equal(g.calls.filter(call => call.kind === 'create').length, 0);
  // Its comment commands still work there.
  assert.match(await g.command('pr-comment', '--list', report), /Reviews saved for this conversation \(1\)/);
  // The same holds for the draft session an unfinished review kept: its record names it after a restart.
  const h = await fixture(t, { settings: s => { s.debug.enabled = false; }, answer: garbled });
  assert.match(await h.command(), /\] PARTIAL/);
  const draft = draftSession(h);
  await h.cleanup();
  const i = await fixture(t, { directory: h.directory, azure: h.azure, settings: s => { s.debug.enabled = false; } });
  await assert.rejects(i.commands.get('pr-review').execute({ sessionID: draft, prompt: { text: h.azure.prUrl() }, delivery: 'steer' }),
    /Start a new review from your ordinary development session, not a reviewer session/);
});

test('evicted reviews take their private sessions with them; deletePrivateSessions false keeps them', async t => {
  for (const keep of [false, true]) {
    const directory = await temporary(t);
    await oldReviews(directory, 21);
    const f = await fixture(t, { directory, settings: s => { s.deletePrivateSessions = !keep; } });
    const removed = f.calls.filter(call => call.kind === 'remove').map(call => call.sessionID);
    assert.deepEqual(removed, keep ? [] : ['ses_old_0']);
  }
});

test('a saved review whose data cannot be deleted at a start hides none of the others: they are shown, and their sessions stay private', async t => {
  const directory = await temporary(t);
  await oldReviews(directory, 21);
  const store = await createReviewStore({ root: join(directory, 'state') });
  const data = join(store.dirs.data, 'oldest'), locked = join(data, 'locked');
  await mkdir(locked, { recursive: true });
  await writeFile(join(locked, 'entry'), '');
  await store.save({ ...await store.saved('00000000'), dataDirectory: data });
  await store.save({ ...await store.saved('00000014'), origin: 'ordinary' });
  await chmod(locked, 0o500);
  try {
    const f = await fixture(t, { directory });
    assert.match(await f.command('pr-comment', '--show'), /^\[AZPR\] Review 00000014 has no saved preview/);
    await assert.rejects(f.commands.get('pr-check').execute({ sessionID: 'ses_old_15', prompt: { text: f.azure.prUrl() } }), /not a reviewer session/);
    assert.equal((await savedReviews(f)).length, 20);
  } finally { await chmod(locked, 0o700); }
});

test('private sessions are deleted a few at a time, so a host that stalls on deletion costs one timeout per batch', async t => {
  const directory = await temporary(t);
  const store = await createReviewStore({ root: join(directory, 'state') });
  const evicted = Array.from({ length: 20 }, (_, i) => `ses_old_${i}`);
  for (let i = 0; i < 21; i++) {
    await store.save({ id: i.toString(16).padStart(8, '0'), origin: 'ordinary', completedAt: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
      reportSessions: new Set(i ? [`ses_kept_${i}`] : evicted), publication: new Map(), final: { dispositions: [] } });
  }
  const starts = [];
  // The host never confirms a deletion; each one ends at the removal timeout.
  const f = await fixture(t, { directory, removeTimeoutMs: 50, remove: () => { starts.push(performance.now()); return new Promise(() => {}); } });
  // The pass at load tries the unanswered ones again in the background, so a session may be asked for twice here.
  assert.deepEqual([...new Set(f.calls.filter(call => call.kind === 'remove').map(call => call.sessionID))].sort(), [...evicted].sort(), 'Every session is still attempted.');
  assert.equal(starts.filter(at => at - starts[0] < 25).length, 8, 'Eight start together; the next ones wait for a timeout.');
});

test('a PR from another organization is refused before any Azure call; a rejected PAT is explained', async t => {
  const f = await fixture(t);
  await assert.rejects(f.commands.get('pr-review').execute({ sessionID: 'ordinary', prompt: { text: 'https://dev.azure.com/other/proj/_git/repo/pullrequest/1' } }), /belongs to organization "other", but azure.organization is "org"/);
  assert.equal(f.azure.state.calls.length, 0);
  f.azure.state.pat = 'a-different-valid-token-0123456789';
  const receipt = await f.command('pr-check');
  assert.match(receipt, /\] NOT_READY[\s\S]*Azure DevOps rejected the PAT for organization "org" \(HTTP 203\)/);
  assert.equal(f.azure.callsTo('pr').length, 1, 'An authentication failure is not retried.');
});

test('a private session may send as many requests as its turn needs: none is refused for their number, and its tools stay', async t => {
  const STEPS = 400;
  let sent = 0, refusal, listed;
  const f = await fixture(t, { async during({ session, role, turn, emit }) {
    if (role !== 'azpr-review-reviewer' || turn) return;
    const model = structuredClone(session.model);
    try {
      for (; sent < STEPS; sent++) {
        const frame = { sessionID: session.id, agent: role, model, system: [], messages: f.project(session.history), tools: { azpr_read_file: {} } };
        await emit('session', 'context', frame);
        await emit('session', 'model.request', { sessionID: session.id, agent: role, model, kind: 'primary' });
        listed = [Object.keys(frame.tools), frame.system];
      }
    } catch (error) { refusal = error.message; }
  } });
  const receipt = await f.command();
  assert.deepEqual([refusal, sent, listed], [undefined, STEPS, [['azpr_read_file'], []]], 'Every request passed, and the last one like the first.');
  assert.match(receipt, COMPLETE);
});

test('a planning session told to finish: a list of tools that cannot be emptied or looked at stays and is counted, and the note never changes the list of parts that was handed over', async t => {
  const seen = {};
  const f = await fixture(t, { async during({ session, role, packet, turn, emit }) {
    if (role !== 'azpr-review-comment-plan' || turn || packet.commentWork.kind !== 'plan' || seen.session) return;
    seen.session = session.id;
    const model = structuredClone(session.model);
    const request = async places => {
      const event = { sessionID: session.id, agent: role, model, system: [], messages: f.project(session.history), tools: {}, ...places };
      await emit('session', 'context', event);
      await emit('session', 'model.request', { sessionID: session.id, agent: role, model, kind: 'primary' });
      return event;
    };
    // Eleven more steps: every request after them is told to finish.
    for (let step = 0; step < 11; step++) await request({});
    // A list that cannot be emptied, in a place that could be given another one.
    seen.fixed = Object.freeze({ azpr_read_file: {}, read: {} });
    seen.kept = (await request({ tools: seen.fixed })).tools;
    // The parts as another hook still holds them, and a list of parts that is no ordinary one.
    seen.parts = [{ type: 'text', text: 'AZPR ROLE' }];
    seen.noted = (await request({ system: seen.parts })).system;
    seen.marked = Object.assign([{ type: 'text', text: 'AZPR ROLE' }], { note: 'of a hook' });
    seen.unnoted = (await request({ system: seen.marked })).system;
    // A list of tools behind an accessor.
    seen.asked = 0;
    const lazy = { sessionID: session.id, agent: role, model, system: [], messages: f.project(session.history), get tools() { seen.asked++; return { read: {} }; } };
    await emit('session', 'context', lazy);
    seen.ended = true;
  } });
  await f.command();
  const planned = await f.command('pr-comment', '');
  assert.match(planned, /\] PREVIEW/);
  assert.equal(seen.ended, true, 'Every request of the fixture passed.');
  assert.equal(seen.kept, seen.fixed, 'The list that cannot be emptied stays the request\'s list.');
  assert.deepEqual([seen.parts.length, seen.noted === seen.parts, seen.noted.length], [1, false, 2], 'The note is in a new list; the one that was handed over is as it was.');
  assert.match(seen.noted[1].text, /^Finish this work page now;/);
  assert.deepEqual([seen.unnoted === seen.marked, seen.marked.length, seen.marked.note], [true, 1, 'of a hook'], 'A list that is no ordinary one gets no note.');
  const observed = (await stageRecords(planned)).find(stage => stage.sessionID === seen.session).requestObservations;
  assert.deepEqual([seen.asked, observed.toolsLeftListed], [0, 2], 'Neither the list that stayed nor the one behind an accessor counts as emptied, and the accessor is not called.');
  assert.equal(observed.notesNotAdded, 1);
});

test('planning is told which other places a comment on the PR covers', async t => {
  const f = await fixture(t);
  await f.command();
  const marker = letter => `<!-- azpr-comment:${letter.repeat(32)} -->`;
  const places = [{ findingId: 'F-8', place: '/src/Second.java:30-34' }, { findingId: 'F-9', place: '/src/Third.java:12' }];
  const attribution = commentAttribution({ stages: [{ model: 'fixture/reviewer' }] }, 'en', 'fixture/planner');
  const content = `One guard, dropped in each file.\n\n${renderOtherPlaces(places, 'en')}\n\n---\n${attribution}\n\n${marker('b')}\n\n${marker('d')}`;
  f.azure.state.threads.push({ id: 7, status: 'active', comments: [{ id: 1, parentCommentId: 0, content, commentType: 'text', author: { displayName: 'AZPR fixture' } }],
    threadContext: { filePath: '/src/First.java', rightFileStart: { line: 4 } } });
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  const { existingDiscussions } = f.sessionsFor('azpr-review-comment-plan')[0].packet;
  assert.deepEqual(existingDiscussions.map(item => [item.threadId, item.path, item.alsoAt]), [[7, '/src/First.java', ['/src/Second.java:30-34', '/src/Third.java:12']]]);
});

test('a start cleans data that no review names and that is stale; fresh data stays', async t => {
  const directory = await temporary(t), data = join(directory, 'state', 'data');
  const stale = join(data, 'aaaaaaaa-stale'), fresh = join(data, 'bbbbbbbb-fresh'), twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
  for (const path of [stale, fresh]) await mkdir(path, { recursive: true, mode: 0o700 });
  await fsPromises.utimes(stale, twoDaysAgo, twoDaysAgo);
  await fixture(t, { directory });
  await eventually(async () => !(await readdir(data)).includes('aaaaaaaa-stale'), 'Stale data that no review names was still there after a start.');
  assert.deepEqual(await readdir(data), ['bbbbbbbb-fresh'], 'Data that may belong to a run under way stays.');
});

test('the hooks of a summary and a generation call no accessor that stands in the place of the tools', async t => {
  const f = await fixture(t);
  for (const kind of ['compaction', 'generate']) {
    let asked = 0;
    await f.emit('session', kind, { sessionID: 'ordinary', agent: 'build', system: [], messages: [], get tools() { asked++; return { read: {}, azpr_read_file: {} }; } });
    assert.equal(asked, 0, `${kind}: the event's tools were read as a property.`);
  }
});


test('the answer of a planning page whose work was given up is taken as its last: the page is READY with what is wrong with the answer, not failed', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'], reviewers = findingPerFile(files), stopping = deferred();
  let failing;
  const f = await fixture(t, { files,
    answer(input) {
      if (input.role !== 'azpr-review-comment-plan' || input.packet.commentWork.kind !== 'plan') return reviewers(input);
      if (input.packet.commentWork.page === 1) return 'This is no JSON.';
      failing = input.session.id;
      return { $provider: 401 };
    },
    // The stage has said that page 2 failed for good before it stops that page's session.
    interrupting(sessionID) { if (sessionID === failing) stopping.resolve(true); },
    async during({ role, packet }) {
      if (role === 'azpr-review-comment-plan' && packet.commentWork.kind === 'plan' && packet.commentWork.page === 1) assert.ok(await within(stopping.promise), 'Page 2 failed while page 1 was running.');
    } });
  await f.command();
  const receipt = await f.command('pr-comment', '');
  assert.match(receipt, /\] INCOMPLETE/);
  const page = (await stageRecords(receipt)).find(stage => stage.stage === 'comment-plan' && stage.commentWork.kind === 'plan' && stage.commentWork.page === 1);
  assert.deepEqual([page.status, page.error, page.repairs?.length, page.unresolvedIssues], ['READY', undefined, undefined, ['Your answer could not be used: no JSON object was found.']], 'The answer that was there was taken, uncorrected.');
});

test('a stopped tool call aborts its own request for a listing of one level, which no other call waits for', async t => {
  const azure = fakeAzure({ files: ['/src/Main.java', '/lib/Other.java'] }), send = azure.fetch, arrived = deferred();
  const oneLevel = query => query.get('scopePath') === '/lib' && query.get('recursionLevel') === 'OneLevel';
  let request, outcome;
  azure.fetch = (url, init = {}) => { if (oneLevel(new URL(url).searchParams)) request = init; return send(url, init); };
  const f = await fixture(t, { azure, async during({ session, role, turn, invoke }) {
    if (turn || role !== 'azpr-review-reviewerb') return;
    // The listing is never answered: only the stop can end it.
    azure.state.fail.items = call => { if (oneLevel(new URLSearchParams(call.query))) { arrived.resolve(); return new Promise(() => {}); } };
    const controller = new AbortController();
    const stopped = invoke(session, 'azpr_list_files', { path: '/lib' }, { signal: controller.signal }).then(() => 'returned', error => error.message);
    await within(arrived.promise);
    const before = request?.signal.aborted;
    controller.abort(new Error('Fixture: the host stopped the call'));
    outcome = { ended: await within(stopped, 1000), before, after: request?.signal.aborted };
    delete azure.state.fail.items;
  } });
  assert.match(await f.command(), COMPLETE);
  assert.match(String(outcome.ended), /the host stopped the call/);
  assert.deepEqual([outcome.before, outcome.after], [false, true], 'The request for the listing was aborted with the call.');
});

test('no private session may compact, whatever its role: reviewers, the check of earlier findings, the duplicate check, the rating, the grouping pass and the planning pages', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'], reviewers = findingPerFile(files), asked = new Map();
  const f = await fixture(t, { files, answer: input => ROLES[input.role].format === 'fix-check' ? undefined : reviewers(input), async during({ session, role, packet, turn, emit }) {
    if (turn) return;
    const outcome = await emit('session', 'model.request', { sessionID: session.id, agent: role, model: structuredClone(session.model), kind: 'compaction' }).then(() => 'allowed', error => error.message);
    const name = packet.commentWork ? `${role} (${packet.commentWork.kind})` : role;
    asked.set(name, [...(asked.get(name) ?? []), outcome]);
  } });
  await f.command();
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  // A review made with --since after a push also checks the earlier findings.
  f.azure.push({ head: 'e'.repeat(40), sources: { '/src/B.java': 'a changed first line\n' } });
  await f.command('pr-review', `${f.azure.prUrl()} --since`);
  const ran = [...new Set([...f.sessions.values()].map(session => session.agent))];
  assert.deepEqual([...new Set(ran.map(role => ROLES[role].format))].sort(), [...new Set(Object.values(ROLES).map(spec => spec.format))].sort(), 'The fixture ran every kind of private session.');
  assert.ok(asked.has('azpr-review-comment-plan (group)') && asked.has('azpr-review-comment-plan (plan)'), 'Both kinds of comment planning asked.');
  for (const [name, outcomes] of asked) for (const outcome of outcomes) assert.match(outcome, /^\[AZPR\] Private review compaction is not authorized/, `${name}: a compaction was not refused.`);
});

test('a session that is being deleted refuses /pr-stop and a command\'s help as well', async t => {
  const deleting = deferred(), stalled = deferred();
  t.after(() => stalled.resolve());
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.debug.enabled = false; }, removeTimeoutMs: 60000,
    // The deletion of the second pass's session stalls, so commands can be typed there while it is under way.
    async remove(sessionID) { if (f.sessions.get(sessionID)?.agent === 'azpr-review-reviewerb') { deleting.resolve(sessionID); await stalled.promise; } } });
  const reviewing = f.command(), sessionID = await within(deleting.promise);
  assert.ok(sessionID, 'The cleanup reached the session of the second pass.');
  const typed = (command, text) => f.commands.get(command).execute({ sessionID, prompt: { text }, delivery: 'steer' }).then(() => 'answered', error => error.message);
  const outcomes = { stop: await typed('pr-stop', ''), commentHelp: await typed('pr-comment', '--help'), stopHelp: await typed('pr-stop', '--help') };
  stalled.resolve();
  assert.match(await reviewing, COMPLETE);
  assert.match(outcomes.stop, /This reviewer session is being deleted/, '/pr-stop is refused there.');
  assert.match(outcomes.commentHelp, /This reviewer session is being deleted/, 'The help of /pr-comment is refused there.');
  assert.match(outcomes.stopHelp, /This reviewer session is being deleted/, 'The help of /pr-stop is refused there.');
});

test('the summaries and generations of an ordinary session keep their system parts and messages; only AZPR\'s tools are taken out', async t => {
  const f = await fixture(t);
  for (const kind of ['compaction', 'generate']) {
    const messages = () => [{ id: 'msg_1', role: 'user', content: [{ type: 'text', text: 'How does the guard work?' }] }, instructionLoad()];
    const event = await f.emit('session', kind, { sessionID: 'ordinary', agent: 'build', system: placeSystem(), messages: messages(), tools: { read: {}, azpr_read_file: {} } });
    assert.deepEqual(event.system, placeSystem(), `${kind}: the system parts stay, the instructions of its place among them.`);
    assert.deepEqual(event.messages, messages(), `${kind}: the messages stay.`);
    assert.deepEqual(Object.keys(event.tools), ['read'], kind);
  }
});

test('a grouping pass that is told to finish runs no tool either, where a list that could not be emptied still offers them', async t => {
  const files = ['/src/A.java', '/src/B.java', '/src/C.java'], reviewers = findingPerFile(files);
  let offered, calls;
  const f = await fixture(t, { files, answer: input => reviewers(input) ?? repeating(input), async during({ session, role, packet, turn, emit, invoke }) {
    if (role !== 'azpr-review-comment-plan' || turn || packet.commentWork.kind !== 'group') return;
    const request = async tools => {
      const event = { sessionID: session.id, agent: role, model: structuredClone(session.model), system: [], messages: f.project(session.history), tools };
      await emit('session', 'context', event);
      await emit('session', 'model.request', { sessionID: session.id, agent: role, model: structuredClone(session.model), kind: 'primary' });
      return event;
    };
    // Eleven more steps of the turn: the request after them is told to finish.
    for (let step = 0; step < 11; step++) await request({ azpr_read_file: {}, read: {} });
    offered = await request(Object.freeze({ azpr_read_file: {}, read: {} }));
    calls = [];
    for (const [tool, input] of [['read', { filePath: 'notes.md' }], ['azpr_read_file', { path: '/src/A.java' }]]) calls.push(await invoke(session, tool, input).then(() => 'ran', error => error.message));
  } });
  await f.command();
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  assert.match(offered.system[0].text, /^Finish the grouping now; tools are unavailable for this response\./);
  assert.deepEqual(Object.keys(offered.tools), ['azpr_read_file', 'read'], 'The list still offers them.');
  assert.deepEqual(calls, Array(2).fill('[AZPR] Tools are unavailable for this response.'), 'Neither tool was run.');
});

test('a review made without --since is planned without the PR\'s threads where they cannot be read, and the receipt says so', async t => {
  const f = await fixture(t);
  const id = reviewId(await f.command());
  f.azure.state.fail.threads = () => azureError(403, 'UnauthorizedRequestException', 'TF401027: You need the Git GenericRead permission.');
  const receipt = await f.command('pr-comment', '');
  assert.match(receipt, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] PREVIEW; source review=${id}\\n`), 'The comments are planned all the same.');
  assert.match(receipt, /\nDebug warning: Existing discussions could not be read before planning: [^\n]*HTTP 403/);
  assert.ok((await savedReview(f, id)).plan.comments.length > 0, 'A comment is planned.');
  assert.equal(f.sessionsFor('azpr-review-comment-plan')[0].packet.discussionsRead, false, 'The planner is told that they were not read.');
});
