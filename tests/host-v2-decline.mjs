import { withCommandCompletion } from './host-command.mjs';
import { fakeAzure, FAKE_PAT } from './fake-azure.mjs';
/** Opt-in exact-host fixture for a shell request that a person declines, for
 * a person's stop while a notice waits, and for the execution OpenCode starts
 * after a turn by itself.
 * node tests/host-v2-decline.mjs /absolute/path/opencode
 * With shell: "ask" a reviewer's shell request asks a person, here through
 * OpenCode's permission route. Seven reviews of one file, one pass each, no
 * rating, one after another in one host:
 * - plain: the first shell request is declined without a message. OpenCode
 *   interrupts that step, gives its message the error "Step interrupted" and
 *   ends the execution as a person's stop: an idle marker of the outcome
 *   interrupted follows the step. The turn ends at that step: the pass fails
 *   as interrupted (failure=permanent, terminal=interrupted) and is not tried
 *   again.
 * - background: the reviewer starts a background command (approved), then asks
 *   for another command. Once that request waits for a person, the fixture
 *   lets the first command end, and declines the request without a message
 *   once its notice waits in the session's inbox. The stop withdraws the wake
 *   that notice asked for, so OpenCode starts no other execution, and the pass
 *   fails like the plain one.
 * - mixed: as background, but the step whose request is declined ends with a
 *   finish reason OpenCode does not know. That error comes first, so the step's
 *   message keeps it instead of "Step interrupted", and the declined call says
 *   what ended the step: the turn ends there all the same.
 * - message: as background, but the request is declined with a message.
 *   OpenCode gives the model the message as the command's result, and the turn
 *   goes on with the notice in it, the late result of the session's own
 *   command: the review is COMPLETE.
 * - stop: as background, but the request is not answered: once the notice
 *   waits in the inbox, a person stops the session as the terminal UI's Esc
 *   does (an interrupt that resumes what waits). The step ends as interrupted,
 *   and OpenCode starts another execution for the notice. Its request is no
 *   request of the turn, which ended at the interrupted step, and is refused
 *   before anything is sent: by AZPR's turn check where the execution began
 *   while AZPR still waited for the session, which is what the host usually
 *   does (it rings the wake for what waits after it accepted the stop, and the
 *   stopping execution, still settling, starts the next one), and by the
 *   authorization where that wait ended first. The pass fails as interrupted.
 * - failed: as background, but the request after the background command is
 *   the model's, and the provider refuses it (HTTP 400) once the notice waits
 *   in the inbox. The step fails, and with it the execution; its wake for the
 *   notice stays (a failure takes back no wake), so OpenCode starts the next
 *   execution as the failed one settles, before anything that waits for the
 *   session is released. AZPR's turn check refuses that execution's request,
 *   always: the turn ended at the failure's marker. The pass fails as the
 *   provider's refusal (permanent).
 * - late: as background, but the request is declined at once, while the
 *   background command still runs. The run ends with its receipt; then the
 *   fixture lets the command end. Its notice wakes the session, and the
 *   request of the execution OpenCode starts then is refused too: no command
 *   is under way any more.
 * OpenCode 2.4.4 and earlier record the end of a step declined without a
 * message as a shutdown (no idle marker follows it), and a notice that waits
 * then wakes the session at once (see the comparison of OpenCode 2.4.5 with
 * 2.4.2, which docs/VALIDATION_HISTORY.md links). The fixture holds the forms of the
 * tested host that AZPR tells the end of such a turn by: the step's message
 * and the marker after it.
 * Synthetic completions test orchestration, not model review quality.
 */
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), binary = process.argv[2];
assert.ok(binary?.startsWith('/'));
assert.equal(process.argv[3], undefined, 'The fixture takes no option.');
await mkdir(join(root, '.local'), { recursive: true });
const fixture = await mkdtemp(join(root, '.local/host-v2-decline-'));
const dirs = Object.fromEntries(['config', 'data', 'cache', 'state', 'tmp', 'home', 'work'].map(name => [name, join(fixture, name)]));
await Promise.all(Object.values(dirs).map(path => mkdir(path, { recursive: true })));
const sleep = ms => new Promise(done => setTimeout(done, ms));
const files = ['/src/app.ts'];
const SCENARIOS = ['plain', 'background', 'mixed', 'message', 'stop', 'failed', 'late'];
// The scenarios whose reviewer starts a background command first.
const DELAYED = ['background', 'mixed', 'message', 'stop', 'failed', 'late'];
const DECLINE = 'The user declined this tool call';
const MESSAGE = 'Not this command; review without it.';
const marker = join(dirs.work, 'background-done.txt'), gate = join(dirs.work, 'gate.txt');
const requests = [], events = [], receipts = [];
const started = new Set(), answeredAt = {}, sessionOf = {};
let child, logs = '', current;
// Lets the background command end, and waits until its notice waits in the session's inbox and has rung for it.
let noticeWaits;
const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part.text ?? '').join('') : '';
const provider = createServer(async (request, response) => {
  try {
    let body = ''; for await (const chunk of request) body += chunk;
    const input = JSON.parse(body);
    const users = input.messages.filter(m => m.role === 'user');
    let payload; try { payload = JSON.parse(textOf(users[0]?.content)); } catch { /* not a reviewer prompt */ }
    const tools = input.messages.filter(m => m.role === 'tool');
    const scenario = /\bdecline-(plain|background|mixed|message|stop|failed|late)\b/.exec(payload?.userContext ?? '')?.[1];
    const entry = { scenario: scenario ?? null, reviewer: Boolean(payload?.assignment), results: tools.length,
      afterAnswer: Boolean(scenario && answeredAt[scenario] !== undefined), lastTool: textOf(tools.at(-1)?.content).slice(0, 200),
      notices: input.messages.filter(m => m.role !== 'tool' && textOf(m.content).includes('<background-result kind="shell"')).length };
    requests.push(entry);
    let call, final, finish;
    const delayed = DELAYED.includes(scenario);
    if (payload?.assignment?.files && scenario) {
      // Only a scenario's first reviewer session asks for shell; a later one answers at once.
      if (tools.length === 0 && !started.has(scenario)) {
        started.add(scenario);
        call = delayed
          // It ends once the fixture opens the gate, which it does when the next request waits for a person, and after
          // about a minute without it, so that it ends also when the fixture was stopped and the host was not. Literal
          // words only: OpenCode analyzes the command, and refuses AZPR's reviewer one it could not.
          ? { name: 'shell', arguments: { command: 'for a in 0 1 2 3 4 5 6 7 8 9; do for b in 0 1 2 3 4 5 6 7 8 9; do for c in 0 1 2 3 4 5; do [ -f gate.txt ] && break 3; sleep 0.1; done; done; done; touch background-done.txt', background: true } }
          : { name: 'shell', arguments: { command: 'echo first' } };
      } else if (delayed && tools.length === 1 && !entry.afterAnswer) {
        if (scenario === 'failed') {
          // The model's request after the background command: once that command has ended and its notice waits (and
          // has rung for the session), the provider refuses it.
          await noticeWaits(sessionOf.failed);
          answeredAt.failed = Date.now();
          response.writeHead(400, { 'content-type': 'application/json' });
          response.end(JSON.stringify({ error: { message: 'Fixture: this request is refused.', type: 'invalid_request_error', code: 'fixture_refused' } }));
          return;
        }
        call = { name: 'shell', arguments: { command: 'echo second' } };
        // A finish reason OpenCode does not know: it still runs the call, and the step fails with that error first.
        if (scenario === 'mixed') finish = 'probe_unknown';
      } else {
        final = { status: 'COMPLETE', coverage: { files: payload.assignment.files, gaps: [] }, findings: [], report: `Reviewed (${scenario}).` };
      }
    } else {
      final = 'Fixture summary.';
    }
    const delta = call ? { tool_calls: [{ index: 0, id: 'decline_' + requests.length, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] } : { content: typeof final === 'string' ? final : JSON.stringify(final) };
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    const emit = value => response.write('data: ' + JSON.stringify(value) + '\n\n');
    emit({ id: 'decline', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: { role: 'assistant', ...delta }, finish_reason: null }] });
    emit({ id: 'decline', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: {}, finish_reason: finish ?? (call ? 'tool_calls' : 'stop') }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
    response.end('data: [DONE]\n\n');
  } catch (error) { logs += '\nPROVIDER: ' + error.stack; events.push({ providerError: String(error.stack ?? error).slice(0, 400) }); response.writeHead(400).end(JSON.stringify({ error: { message: String(error) } })); }
});
provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
const providerURL = `http://127.0.0.1:${provider.address().port}/v1`;
const azure = fakeAzure({ org: 'fixture', project: 'project', repo: 'repository', prId: 321, files, sources: Object.fromEntries(files.map(path => [path, 'export const value = 1;\n'])) });
const adoServer = createServer((request, response) => { azure.serve(request, response).catch(error => { response.writeHead(500); response.end(String(error)); }); });
adoServer.listen(0, '127.0.0.1'); await once(adoServer, 'listening');
const azureURL = `http://127.0.0.1:${adoServer.address().port}`;
const settings = JSON.parse(await readFile(join(root, 'config/settings.example.json'), 'utf8'));
// One pass and no rating: each scenario's review has one reviewer session, or two where it is tried again.
settings.models.review = { reviewers: ['fixture/first'], rater: false };
settings.shell = 'ask';
settings.debug = { enabled: true, directory: join(fixture, 'debug') };
settings.workflow = { ...settings.workflow, shardFiles: 24, parallelSessions: 2 };
settings.afterReview = { quick: 'none', review: 'none', deep: 'none' };
settings.azure = { ...settings.azure, organization: 'fixture', pat: FAKE_PAT };
await writeFile(join(fixture, 'settings.json'), JSON.stringify(settings));
const install = spawnSync('/bin/sh', [join(root, 'install.sh'), '--config-dir', dirs.config, '--settings', join(fixture, 'settings.json')], { encoding: 'utf8' });
assert.equal(install.status, 0, install.stderr);
await writeFile(join(dirs.config, 'opencode.json'), JSON.stringify({ update: 'disable', snapshots: false, warming: false, model: 'fixture/first',
  providers: { fixture: { package: '@opencode/ai/providers/openai-compatible', settings: { baseURL: providerURL, apiKey: 'unused' },
    models: { first: { limit: { context: 100000, output: 4000 } } } } } }));
const password = randomUUID();
const env = { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', XDG_CONFIG_HOME: join(fixture, 'xdg-config'), XDG_DATA_HOME: dirs.data, XDG_CACHE_HOME: dirs.cache, XDG_STATE_HOME: dirs.state, TMPDIR: dirs.tmp, OPENCODE_TEST_HOME: dirs.home, OPENCODE_CONFIG_DIR: dirs.config, OPENCODE_PASSWORD: password, OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_DISABLE_PROJECT_CONFIG: '1', OPENCODE_DISABLE_FILEWATCHER: '1', OPENCODE_DISABLE_FFF: '1', AZPR_TEST_AZURE_BASE_URL: azureURL };
let answering = true, responder;
// A person who could not answer as the scenario says ends the fixture with that failure at once: the review would
// otherwise wait for the answer until the receipt's own timeout, which would say less.
let failAnswering;
const answeringFailed = new Promise((_, reject) => { failAnswering = reject; });
answeringFailed.catch(() => {});
try {
  child = spawn(binary, ['serve', '--hostname', '127.0.0.1', '--port', '0'], { cwd: dirs.work, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const url = await Promise.race([new Promise((resolveReady, reject) => { child.once('error', reject); child.once('exit', code => reject(new Error('Host exited ' + code))); child.stdout.on('data', data => { logs += data; const match = logs.match(/server listening on (http:\/\/127\.0\.0\.1:\d+)/); if (match) resolveReady(match[1]); }); child.stderr.on('data', data => { logs += data; }); }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('startup timeout')), 30000).unref())]);
  const rawApi = async (path, body) => { const response = await fetch(url + path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Basic ${Buffer.from('opencode:' + password).toString('base64')}`, 'content-type': 'application/json', 'x-opencode-directory': dirs.work }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(300000) }); const raw = await response.text(); if (!response.ok) throw new Error(`${path}: ${response.status} ${raw}`); return raw ? JSON.parse(raw) : undefined; };
  const api = withCommandCompletion(rawApi, 300000);
  noticeWaits = async sessionID => {
    await writeFile(gate, '');
    const until = Date.now() + 60000;
    const waiting = async () => JSON.stringify((await rawApi(`/api/session/${sessionID}/inbox`)).data ?? []).includes('background-result');
    // OpenCode admits the notice to the inbox, then rings for the session, and only then takes the command off its
    // list of background jobs: a notice that waits for a command no longer listed has rung.
    const rung = async () => ((await rawApi(`/api/experimental/job?sessionID=${sessionID}&kind=shell`)).data ?? []).length === 0;
    const ready = async () => existsSync(marker) && await waiting() && await rung();
    while (Date.now() < until && !await ready()) await sleep(50);
    assert.ok(await ready(), 'The background command ended, and its notice waits in the inbox and has rung for the session.');
  };
  // A person answers each shell request of the review under way, as its scenario says.
  const answered = new Set();
  responder = (async () => {
    while (answering) {
      try {
        for (const item of (await rawApi('/api/permission/request')).data ?? []) {
          if (answered.has(item.id)) continue;
          answered.add(item.id);
          const scenario = current, background = JSON.stringify(item).includes('background-done');
          events.push({ scenario, asked: item.action, background });
          if (DELAYED.includes(scenario) && background) {
            sessionOf[scenario] = item.sessionID;
            await rawApi(`/api/session/${item.sessionID}/permission/${item.id}/reply`, { decision: 'once' });
            continue;
          }
          // The request waits for a person: the background command may end now. The person answers once that command
          // has ended and its notice waits in the session's inbox, having rung for it, so that the notice waits as the
          // step ends.
          if (['background', 'mixed', 'message', 'stop'].includes(scenario)) await noticeWaits(item.sessionID);
          answeredAt[scenario] = Date.now();
          if (scenario === 'stop') {
            // As the terminal UI's Esc: the session is interrupted, and what waits in its inbox is taken up.
            const stopped = await rawApi(`/api/session/${item.sessionID}/interrupt?resume=true`, {});
            events.push({ scenario, stopped });
            continue;
          }
          await rawApi(`/api/session/${item.sessionID}/permission/${item.id}/reply`, { decision: 'reject', ...(scenario === 'message' ? { message: MESSAGE } : {}) });
          events.push({ scenario, declined: true, withMessage: scenario === 'message' });
        }
      } catch (error) { events.push({ responderError: String(error.stack ?? error).slice(0, 400) }); failAnswering(error); }
      await sleep(50);
    }
  })();
  const origin = (await api('/api/session', { title: 'Decline fixture', location: { directory: dirs.work } })).data;
  const prUrl = 'https://dev.azure.com/fixture/project/_git/repository/pullrequest/321';
  const outcomes = {};
  for (const scenario of SCENARIOS) {
    current = scenario;
    await rm(gate, { force: true }); await rm(marker, { force: true });
    await Promise.race([api(`/api/session/${origin.id}/command`, { name: 'pr-review', text: `${prUrl} decline-${scenario}`, delivery: 'steer' }), answeringFailed]);
    // The run's receipt, not whatever notice came last: a progress notice is sent without waiting for it.
    const receipt = (await api(`/api/session/${origin.id}/inbox`)).data.map(item => item.payload?.text ?? '')
      .filter(text => /^\[AZPR [a-f0-9]{8}\] [A-Z_]+(?:;|\n|$)/.test(text)).at(-1);
    receipts.push(receipt);
    const debug = /Private debug directory: ([^\n]+)/.exec(receipt)?.[1];
    assert.ok(debug, receipt);
    const result = JSON.parse(await readFile(join(debug, 'result.json'), 'utf8'));
    const session = /^- azpr-review-reviewer[^\n]*session=(ses_[A-Za-z0-9]+)/m.exec(receipt)?.[1];
    // The session has settled by the receipt: AZPR waited for what OpenCode started in it after the turn. What OpenCode
    // writes of instructions into a session by itself (an update of its date instruction after midnight, say) is no
    // step of a turn: the shapes leave it out.
    const context = async () => ((await rawApi(`/api/session/${session}/context`)).data ?? []).filter(message => message.type !== 'system');
    let messages = await context();
    if (['stop', 'failed', 'late'].includes(scenario)) {
      // The execution OpenCode starts for the notice ends with a marker of its own, also where it began after AZPR's
      // wait for the session (the run's receipt can come first). In `late` the run has ended before the background
      // command may end: now it may, and its notice wakes the session.
      if (scenario === 'late') {
        // Without the gate the command ends after about a minute: it must not have ended before the receipt.
        assert.ok(!existsSync(marker), 'The background command still waited for the gate when the run\'s receipt arrived.');
        await writeFile(gate, '');
      }
      const done = () => messages.at(-1)?.type === 'idle' && messages.slice(0, -1).findLast(message => message.type !== 'idle')?.type === 'synthetic';
      const until = Date.now() + 90000;
      while (Date.now() < until && !done()) {
        await sleep(100);
        messages = await context();
      }
    }
    // A notice whose wake a stop withdrew stays in the session's inbox, undelivered.
    const inbox = JSON.stringify((await rawApi(`/api/session/${session}/inbox`)).data ?? []);
    outcomes[scenario] = { receipt, result, session, messages, waiting: inbox.includes('background-result') };
  }
  answering = false; await responder;
  assert.deepEqual(events.filter(event => event.responderError), [], 'The person answered every request.');
  const host = /v(\d+\.\d+\.\d+)/.exec(spawnSync(binary, ['--version'], { encoding: 'utf8', env }).stdout)?.[1] ?? 'unknown';
  const of = scenario => requests.filter(entry => entry.scenario === scenario);
  const shapes = messages => messages.map(message => message.type === 'assistant' ? `assistant:${message.error?.type ?? message.finish}` : message.type === 'idle' ? `idle:${message.outcome}` : message.type);
  const declinedCall = message => (message.content ?? []).some(part => part.type === 'tool' && part.state?.status === 'error' && part.state.error?.type === 'aborted' && part.state.error.message === DECLINE);
  const interruptedStep = message => message.type === 'assistant' && message.error?.type === 'aborted' && message.error?.message === 'Step interrupted' && declinedCall(message);
  const FAILED = /^- azpr-review-reviewer: FAILED; session=ses_[A-Za-z0-9]+; model=fixture\/first; failure=permanent; error=\[AZPR\] Reviewer execution did not finish successfully \(session=[a-z]+; terminal=interrupted; assistantResponses=\d; finish=error\)\.$/m;
  // A person's stop also ends the call whose request waited for an answer, with an error that the receipt counts.
  const STOPPED = /^- azpr-review-reviewer: FAILED; session=ses_[A-Za-z0-9]+; model=fixture\/first; observed-tool-errors=1; failure=permanent; error=\[AZPR\] Reviewer execution did not finish successfully \(session=[a-z]+; terminal=interrupted; assistantResponses=\d; finish=error\)\.$/m;
  const TURN_CHECK = '[AZPR] No reviewer turn is open in this session; a request the host starts by itself is not authorized.';
  const NO_COMMAND = '[AZPR] No active command-scoped reviewer authorization.';
  // The provider's refusal fails the pass for good: it is not tried again.
  const REFUSED = /^- azpr-review-reviewer: FAILED; session=ses_[A-Za-z0-9]+; model=fixture\/first; failure=permanent; error=\[AZPR\] Model provider request failed \(HTTP 400; 1 tool calls observed\)\. Reviewer execution did not finish successfully \(session=failed; terminal=failed; assistantResponses=2; finish=error\)\.$/m;
  // The review is INCOMPLETE, and its one pass failed as interrupted and was not tried again.
  const failedOnce = (run, line) => {
    assert.match(run.receipt, /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\n/, run.receipt);
    assert.match(run.receipt, line, run.receipt);
    assert.equal([...run.receipt.matchAll(/^- azpr-review-reviewer/gm)].length, 1, 'The pass was not tried again.');
    const [stage] = run.result.stages;
    assert.deepEqual([stage.status, stage.failureClass, stage.execution?.terminalOutcome, stage.execution?.interrupted], ['FAILED', 'permanent', 'interrupted', true]);
    return stage;
  };
  const lastIdle = messages => messages.findLast(message => message.type === 'idle');
  const refused = stage => stage.requestObservations.refusedOutsideTurn ?? 0;
  const answers = scenario => of(scenario).map(entry => [entry.results, entry.afterAnswer]);

  // plain: the declined step ended its execution as a person's stop; the turn ended at the step.
  const plain = outcomes.plain, plainStage = failedOnce(plain, FAILED);
  assert.deepEqual(shapes(plain.messages), ['user', 'assistant:aborted', 'idle:interrupted'], 'OpenCode gave the declined step its error and ended the execution as a person\'s stop.');
  assert.ok(interruptedStep(plain.messages[1]), 'The declined step carries "Step interrupted", and the declined call its own error.');
  assert.equal(plainStage.requestObservations.authorizedPrimary, 1);
  assert.deepEqual(answers('plain'), [[0, false]], 'One request, none after the decline.');

  // background: the stop withdrew the wake that the waiting notice asked for: OpenCode started no other execution.
  const background = outcomes.background, backgroundStage = failedOnce(background, FAILED);
  assert.deepEqual(shapes(background.messages), ['user', 'assistant:tool-calls', 'assistant:aborted', 'idle:interrupted'],
    'The declined step and the end of its execution; no execution for the notice that waited.');
  assert.ok(interruptedStep(background.messages[2]), 'The declined step carries "Step interrupted", and the declined call its own error.');
  assert.equal(backgroundStage.requestObservations.authorizedPrimary, 2, 'Two requests of the turn were authorized, none after the declined step.');
  assert.equal(refused(backgroundStage), 0, 'No request was made after the decline.');
  assert.ok(background.waiting, 'The notice stays in the session\'s inbox, undelivered.');
  assert.deepEqual(answers('background'), [[0, false], [1, false]], 'No request reached the provider after the decline.');

  // mixed: the declined step's message keeps the error that came first in it; the declined call says what ended
  // the step, and the turn ended there all the same.
  const mixedRun = outcomes.mixed, mixedStage = failedOnce(mixedRun, FAILED);
  const mixedShapes = shapes(mixedRun.messages);
  assert.deepEqual([mixedShapes[0], mixedShapes[1], mixedShapes[3], mixedShapes.length], ['user', 'assistant:tool-calls', 'idle:interrupted', 4], JSON.stringify(mixedShapes));
  const mixedStep = mixedRun.messages[2];
  assert.ok(mixedStep.type === 'assistant' && mixedStep.error && mixedStep.error.type !== 'aborted' && declinedCall(mixedStep),
    'The declined step carries the error that came first in it, and the declined call its decline.');
  assert.equal(mixedStage.requestObservations.authorizedPrimary, 2);
  assert.equal(refused(mixedStage), 0, 'No request was made after the decline.');
  assert.ok(mixedRun.waiting, 'The notice stays in the session\'s inbox, undelivered.');
  assert.deepEqual(answers('mixed'), [[0, false], [1, false]], 'No request reached the provider after the decline.');

  // message: the model received the message as the command's result, and the notice that waited before its next request:
  // the turn went on with both, and its answer stands.
  const message = outcomes.message;
  assert.match(message.receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/, message.receipt);
  assert.match(message.receipt, /^- azpr-review-reviewer: COMPLETE; session=ses_[A-Za-z0-9]+; model=fixture\/first; observed-tool-errors=1$/m, message.receipt);
  assert.deepEqual(shapes(message.messages), ['user', 'assistant:tool-calls', 'assistant:tool-calls', 'synthetic', 'assistant:stop', 'idle:succeeded']);
  assert.match(String(message.messages[3].text ?? ''), /^<background-result kind="shell"/, 'The notice is that of the background command.');
  assert.equal(message.result.stages[0].shellNotices, 1, 'AZPR took the notice for the late result of the session\'s own command.');
  const answered2 = of('message');
  assert.deepEqual(answered2.map(entry => [entry.results, entry.afterAnswer]), [[0, false], [1, false], [2, true]]);
  assert.ok(answered2[2].lastTool.includes('permission.rejected') && answered2[2].lastTool.includes(MESSAGE), answered2[2].lastTool);
  assert.deepEqual(answered2.map(entry => entry.notices), [0, 0, 1], 'The request after the message holds the notice, so the model received it.');

  // stop: the stopped step and the marker of the stop, the notice that the stop took up, and the end of the execution
  // OpenCode started for it. Its request was refused: by AZPR's turn check where that execution began while AZPR still
  // waited for the session (the host's usual order), by the authorization where the wait ended first.
  const stopRun = outcomes.stop, stopStage = failedOnce(stopRun, STOPPED);
  assert.deepEqual(events.filter(event => event.stopped).map(event => event.stopped), [{ interrupted: true }], 'OpenCode answered the stop.');
  assert.deepEqual(shapes(stopRun.messages), ['user', 'assistant:tool-calls', 'assistant:aborted', 'idle:interrupted', 'synthetic', 'idle:failed'],
    'The stopped step, the stop\'s marker, the notice it took up and the end of the execution OpenCode started for it.');
  assert.match(String(stopRun.messages[4].text ?? ''), /^<background-result kind="shell"/, 'The notice is that of the background command.');
  const stopRoute = refused(stopStage) === 1 ? 'the turn check' : 'the authorization';
  assert.ok([0, 1].includes(refused(stopStage)), JSON.stringify(stopStage.requestObservations));
  assert.equal(lastIdle(stopRun.messages).error?.message, refused(stopStage) === 1 ? TURN_CHECK : NO_COMMAND, `${stopRoute} refused the request of the execution OpenCode started for the notice.`);
  assert.equal(stopStage.requestObservations.authorizedPrimary, 2, 'Two requests of the turn were authorized, none after the stop.');
  assert.ok(!stopRun.waiting, 'The stop took the notice up.');
  assert.deepEqual(answers('stop'), [[0, false], [1, false]], 'No request reached the provider after the stop.');

  // failed: the provider refused the request after the background command, and the failure's marker ended the turn.
  // OpenCode started the next execution for the notice that waited as the failed one settled, before it released the
  // wait for the session: AZPR's turn check refused its request.
  const failedRun = outcomes.failed;
  assert.match(failedRun.receipt, /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\n/, failedRun.receipt);
  assert.match(failedRun.receipt, REFUSED, failedRun.receipt);
  assert.equal([...failedRun.receipt.matchAll(/^- azpr-review-reviewer/gm)].length, 1, 'The pass was not tried again.');
  const [failedStage] = failedRun.result.stages;
  assert.deepEqual([failedStage.status, failedStage.failureClass, failedStage.execution?.terminalOutcome, failedStage.execution?.interrupted], ['FAILED', 'permanent', 'failed', false], JSON.stringify(failedStage.execution));
  const failedStep = failedRun.messages[2];
  assert.deepEqual(shapes(failedRun.messages), ['user', 'assistant:tool-calls', `assistant:${failedStep?.error?.type}`, 'idle:failed', 'synthetic', 'idle:failed'],
    'The refused step, the end of its execution, the notice that waited and the end of the execution OpenCode started for it.');
  assert.ok(failedStep.type === 'assistant' && /^provider\./.test(failedStep.error?.type ?? '') && failedStep.error.status === 400, JSON.stringify(failedStep.error));
  assert.match(String(failedRun.messages[4].text ?? ''), /^<background-result kind="shell"/, 'The notice is that of the background command.');
  assert.equal(lastIdle(failedRun.messages).error?.message, TURN_CHECK, 'AZPR\'s turn check refused the request of the execution OpenCode started for the notice.');
  assert.equal(failedStage.requestObservations.authorizedPrimary, 2, 'Two requests of the turn were authorized, none after the failure.');
  assert.equal(refused(failedStage), 1, 'The request of the execution OpenCode started after the failure was refused as one outside the turn.');
  assert.ok(!failedRun.waiting, 'The execution OpenCode started took the notice up.');
  assert.deepEqual(answers('failed'), [[0, false], [1, false]], 'No request reached the provider after its refusal.');

  // late: the decline ended the turn; the notice that came after the run's receipt woke the session, and the request
  // of the execution OpenCode started then was refused: no command was under way.
  const late = outcomes.late, lateStage = failedOnce(late, FAILED);
  assert.deepEqual(shapes(late.messages), ['user', 'assistant:tool-calls', 'assistant:aborted', 'idle:interrupted', 'synthetic', 'idle:failed'],
    'The declined step, the end of its execution, the notice that came after the run, and the end of the execution it started.');
  assert.ok(interruptedStep(late.messages[2]), 'The declined step carries "Step interrupted", and the declined call its own error.');
  assert.match(String(late.messages[4].text ?? ''), /^<background-result kind="shell"/, 'The notice is that of the background command.');
  assert.equal(lastIdle(late.messages).error?.message, NO_COMMAND, 'The request after the run was refused: no command was under way.');
  assert.equal(lateStage.requestObservations.authorizedPrimary, 2, 'Two requests of the turn were authorized, none after the decline.');
  assert.deepEqual(answers('late'), [[0, false], [1, false]], 'No request reached the provider after the decline.');

  // The conversation's own model was asked nothing: every request was a reviewer's; and the provider answered each.
  assert.ok(requests.every(entry => entry.reviewer && entry.scenario), JSON.stringify(requests));
  assert.deepEqual(events.filter(event => event.providerError), [], 'The provider answered every request as its scenario says.');
  console.log(JSON.stringify({ status: 'PASS', host, plain: 'FAILED permanent at the declined step; idle:interrupted after it; one request',
    background: 'FAILED permanent; the notice that waited started no execution; two requests authorized, none after the decline',
    mixed: `FAILED permanent; the declined step carries ${mixedStep.error.type}, its call the decline; no execution after it`,
    message: 'COMPLETE; the model received the message as the command\'s result, and the notice of its background command in the same turn',
    stop: `FAILED permanent; the execution OpenCode started for the notice was refused by ${stopRoute}; no request after the stop`,
    failed: 'FAILED permanent at the provider\'s refusal; the execution OpenCode started for the notice was refused by the turn check (1); no request after the refusal',
    late: 'FAILED permanent; the notice after the run woke the session, and its request was refused: no command under way', providerRequests: requests.length }, null, 2));
} finally {
  answering = false; await responder?.catch(() => {});
  if (child && child.exitCode === null && child.signalCode === null) { const stopped = once(child, 'exit'); child.kill('SIGTERM'); const timer = setTimeout(() => child.kill('SIGKILL'), 5000).unref(); await stopped; clearTimeout(timer); }
  provider.closeAllConnections(); await new Promise(done => provider.close(done));
  adoServer.closeAllConnections(); await new Promise(done => adoServer.close(done));
  await writeFile(join(fixture, 'host.log'), logs); await writeFile(join(fixture, 'requests.json'), JSON.stringify(requests, null, 2));
  await writeFile(join(fixture, 'events.json'), JSON.stringify(events, null, 2)); await writeFile(join(fixture, 'receipts.txt'), receipts.join('\n\n==========\n\n'));
  console.error('Private decline evidence: ' + fixture);
}
