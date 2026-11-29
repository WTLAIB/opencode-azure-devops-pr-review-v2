import { fakeAzure, FAKE_PAT } from './fake-azure.mjs';
/** Opt-in exact-host fixture for a run that OpenCode ends while it is under way.
 * node tests/host-v2-restart.mjs /absolute/path/opencode
 * Two scenarios, each in an isolated profile of its own: a /pr-review of a pull request of two files, one pass, no
 * rating; the fake model holds the reviewer's request and never answers it; while it waits, the run's record names
 * the reviewer's session, and the host is killed with SIGKILL, as a machine or a WSL distribution that restarts
 * ends it; the same profile starts again, and AZPR loads at that place.
 * - service: the host runs as the managed service runs it (`opencode serve --service`, which `opencode service`
 *   starts), with debug on. That host resumes at boot the session whose execution the killed process left claimed:
 *   it adds its restart message, and AZPR refuses the request of that execution. The session is kept on a record;
 *   a /pr-check typed in it is refused. With that record gone and the host started once more, a /pr-check there is
 *   still refused: the session's stored agent, as the host reports it, is one of AZPR's private agents.
 * - serve: the host runs as the other fixtures run it (`opencode serve`), with debug off. The session is deleted,
 *   and no record is left.
 * In both, the conversation receives the run's INTERRUPTED receipt, naming the session, and no model is asked
 * anything after the restart.
 * Synthetic completions test orchestration, not model review quality.
 */
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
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
const fixture = await mkdtemp(join(root, '.local/host-v2-restart-'));
const files = ['/src/a.ts', '/src/b.ts'];
const prUrl = 'https://dev.azure.com/fixture/project/_git/repository/pullrequest/321';
const SCENARIOS = [{ name: 'service', service: true, debug: true }, { name: 'serve', service: false, debug: false }];
const RECEIPT = /^\[AZPR [a-f0-9]{8}\] [A-Z_]+(?:;|\n|$)/;
const sleep = ms => new Promise(done => setTimeout(done, ms));
const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part.text ?? '').join('') : '';
const results = {};
let logs = '';
const children = new Set();

// Until `check()` gives a value, for at most `ms`: that value.
async function until(check, ms, what) {
  const end = Date.now() + ms;
  do { const value = await check(); if (value) return value; await sleep(100); } while (Date.now() < end);
  throw new Error(`Timed out waiting for ${what}.`);
}

async function scenario({ name, service, debug }) {
  const base = join(fixture, name);
  const dirs = Object.fromEntries(['config', 'data', 'cache', 'state', 'tmp', 'home', 'work'].map(dir => [dir, join(base, dir)]));
  await Promise.all(Object.values(dirs).map(path => mkdir(path, { recursive: true })));
  let phase = 1;
  const held = [], requests = [];
  const provider = createServer(async (request, response) => {
    try {
      let body = ''; for await (const chunk of request) body += chunk;
      const input = JSON.parse(body);
      const users = input.messages.filter(m => m.role === 'user');
      let payload; try { payload = JSON.parse(textOf(users[0]?.content)); } catch { /* not a reviewer prompt */ }
      requests.push({ phase, reviewer: Boolean(payload?.assignment) });
      // The reviewer's request is never answered: the host is killed while it waits.
      if (payload?.assignment && phase === 1) { held.push(response); return; }
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      const emit = value => response.write('data: ' + JSON.stringify(value) + '\n\n');
      emit({ id: 'r', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: { role: 'assistant', content: 'Fixture summary.' }, finish_reason: null }] });
      emit({ id: 'r', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
      response.end('data: [DONE]\n\n');
    } catch (error) { logs += `\n[${name}] PROVIDER: ${error.stack}`; response.writeHead(400).end(JSON.stringify({ error: { message: String(error) } })); }
  });
  provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
  const azure = fakeAzure({ org: 'fixture', project: 'project', repo: 'repository', prId: 321, files, sources: Object.fromEntries(files.map(path => [path, 'export const value = 1;\n'])) });
  const adoServer = createServer((request, response) => { azure.serve(request, response).catch(error => { response.writeHead(500); response.end(String(error)); }); });
  adoServer.listen(0, '127.0.0.1'); await once(adoServer, 'listening');
  let host;
  try {
    const settings = JSON.parse(await readFile(join(root, 'config/settings.example.json'), 'utf8'));
    settings.models.review = { reviewers: ['fixture/first'], rater: false };
    settings.debug = { enabled: debug, directory: join(base, 'debug') };
    settings.workflow = { ...settings.workflow, shardFiles: 24, parallelSessions: 2 };
    settings.afterReview = { quick: 'none', review: 'none', deep: 'none' };
    settings.azure = { ...settings.azure, organization: 'fixture', pat: FAKE_PAT };
    await writeFile(join(base, 'settings.json'), JSON.stringify(settings));
    const install = spawnSync('/bin/sh', [join(root, 'install.sh'), '--config-dir', dirs.config, '--settings', join(base, 'settings.json')], { encoding: 'utf8' });
    assert.equal(install.status, 0, install.stderr);
    await writeFile(join(dirs.config, 'opencode.json'), JSON.stringify({ update: 'disable', snapshots: false, warming: false, model: 'fixture/first',
      providers: { fixture: { package: '@opencode/ai/providers/openai-compatible', settings: { baseURL: `http://127.0.0.1:${provider.address().port}/v1`, apiKey: 'unused' },
        models: { first: { limit: { context: 100000, output: 4000 } } } } } }));
    const password = randomUUID();
    // The managed service takes its password from its own configuration (`service.json` in the configuration directory).
    if (service) await writeFile(join(dirs.config, 'service.json'), JSON.stringify({ password }), { mode: 0o600 });
    const env = { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', XDG_CONFIG_HOME: join(base, 'xdg-config'), XDG_DATA_HOME: dirs.data, XDG_CACHE_HOME: dirs.cache, XDG_STATE_HOME: dirs.state,
      TMPDIR: dirs.tmp, OPENCODE_TEST_HOME: dirs.home, OPENCODE_CONFIG_DIR: dirs.config, OPENCODE_PASSWORD: password, OPENCODE_DISABLE_MODELS_FETCH: '1',
      OPENCODE_DISABLE_PROJECT_CONFIG: '1', OPENCODE_DISABLE_FILEWATCHER: '1', OPENCODE_DISABLE_FFF: '1', AZPR_TEST_AZURE_BASE_URL: `http://127.0.0.1:${adoServer.address().port}` };
    const start = async () => {
      const proc = spawn(binary, ['serve', ...(service ? ['--service'] : []), '--hostname', '127.0.0.1', '--port', '0'], { cwd: dirs.work, env, stdio: ['ignore', 'pipe', 'pipe'] });
      children.add(proc);
      let own = '';
      const url = await Promise.race([new Promise((ready, fail) => { proc.once('error', fail); proc.once('exit', code => fail(new Error(`Host exited ${code}`)));
        proc.stdout.on('data', data => { own += data; logs += data; const match = own.match(/server listening on (http:\/\/127\.0\.0\.1:\d+)/); if (match) ready(match[1]); });
        proc.stderr.on('data', data => { logs += data; }); }),
      new Promise((_, fail) => setTimeout(() => fail(new Error('startup timeout')), 30000).unref())]);
      return { proc, url };
    };
    const call = async (path, body, { ok = true } = {}) => {
      const response = await fetch(host.url + path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Basic ${Buffer.from('opencode:' + password).toString('base64')}`, 'content-type': 'application/json', 'x-opencode-directory': dirs.work },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) });
      const raw = await response.text();
      if (ok && !response.ok) throw new Error(`${path}: ${response.status} ${raw.slice(0, 400)}`);
      return { status: response.status, ok: response.ok, data: raw ? JSON.parse(raw) : undefined };
    };
    const inbox = async id => ((await call(`/api/session/${id}/inbox`)).data.data ?? []).map(item => item.payload?.text ?? '');
    const state = join(dirs.state, 'opencode', 'azpr-v2');
    // The directories exist from the first load on: a listing that fails is a failure, not an empty directory.
    const listing = async sub => (await readdir(join(state, sub))).filter(file => file.endsWith('.json')).sort();

    // Phase 1: the review starts, and its reviewer waits for the model.
    host = await start();
    const origin = (await call('/api/session', { title: 'Restart fixture', location: { directory: dirs.work } })).data.data;
    await call(`/api/session/${origin.id}/command`, { name: 'pr-review', text: prUrl, delivery: 'steer' });
    await until(() => held.length > 0, 60000, 'the reviewer\'s request');
    const run = /^\[AZPR ([a-f0-9]{8})\] STARTED /.exec((await inbox(origin.id)).find(text => /\] STARTED /.test(text)) ?? '')?.[1];
    assert.ok(run, 'The run started.');
    const reviewer = ((await call('/api/session')).data.data ?? []).find(session => session.metadata?.azpr?.run === run && session.metadata.azpr.role === 'azpr-review-reviewer')?.id;
    assert.ok(reviewer, 'Its reviewer session is listed.');
    // On record before its prompt: the session that waits for the model is named there.
    const record = JSON.parse(await readFile(join(state, 'runs', `${run}.json`), 'utf8'));
    assert.deepEqual([record.format, record.run, record.mode, record.conversation, record.receiptSession, record.place.directory, record.stages.map(stage => [stage.sessionID, stage.role, stage.status])],
      [1, run, 'review', origin.id, origin.id, dirs.work, [[reviewer, 'azpr-review-reviewer', 'RUNNING']]], JSON.stringify(record));
    assert.deepEqual(await listing('sessions'), [], 'Nothing else names it yet.');
    host.proc.kill('SIGKILL'); await once(host.proc, 'exit');
    children.delete(host.proc);
    for (const response of held) response.destroy();
    phase = 2;

    // Phase 2: the same profile starts again. Listing the commands at the conversation's place loads AZPR there, as
    // a client that opens that folder does (the managed service may have loaded it already, to resume the session).
    host = await start();
    await until(async () => ((await call('/api/command')).data?.data ?? []).some(command => command.name === 'pr-review'), 60000, 'AZPR to load at the place');
    const receipt = await until(async () => (await inbox(origin.id)).find(text => text.startsWith(`[AZPR ${run}] INTERRUPTED\n`)), 60000, 'the INTERRUPTED receipt');
    assert.ok(RECEIPT.test(receipt), receipt);
    assert.ok(receipt.startsWith(`[AZPR ${run}] INTERRUPTED\nReason: AZPR's record of this /pr-review says that it was still under way when its OpenCode process ended. Where a receipt of this run arrived before this one, that receipt stands.\n- azpr-review-reviewer: INTERRUPTED; session=${reviewer}\n`), receipt);
    assert.equal((await inbox(origin.id)).filter(text => RECEIPT.test(text)).length, 1, 'One receipt.');
    await until(async () => (await listing('runs')).length === 0, 30000, 'the run\'s record to go');
    const outcome = { receipt: receipt.split('\n')[0], session: reviewer };
    if (service) {
      // The host resumed the session at boot, and AZPR refused that execution's request.
      const shapes = await until(async () => {
        const messages = ((await call(`/api/session/${reviewer}/context`)).data.data ?? []).filter(message => message.type !== 'system');
        const resumed = messages.some(message => message.type === 'synthetic' && /The server restarted while you were working/.test(String(message.text ?? '')));
        const refused = messages.some(message => message.type === 'idle' && message.outcome === 'failed' && /No active command-scoped reviewer authorization/.test(String(message.error?.message ?? '')));
        return resumed && refused && messages.map(message => message.type === 'idle' ? `idle:${message.outcome}` : message.type);
      }, 30000, 'the host\'s resume of the session and AZPR\'s refusal');
      assert.ok(receipt.includes('\nSession notice: 1 reviewer session(s) of this run are kept on record while debug.enabled is on, like those of a review that did not complete.\n'), receipt);
      const kept = await listing('sessions');
      assert.equal(kept.length, 1, JSON.stringify(kept));
      assert.ok(kept[0].endsWith(`-${run}i.json`), kept[0]);
      assert.deepEqual(JSON.parse(await readFile(join(state, 'sessions', kept[0]), 'utf8')), [reviewer]);
      // A check typed in the kept session is refused at once (OpenCode answers a command that throws with its error).
      const refusal = await call(`/api/session/${reviewer}/command`, { name: 'pr-check', text: prUrl, delivery: 'steer' }, { ok: false });
      assert.equal(refusal.ok, false);
      assert.deepEqual(refusal.data, { _tag: 'CommandExecutionError', command: 'pr-check', message: '[AZPR] Start a new review from your ordinary development session, not a reviewer session.' });
      // Phase 3: no record names the session any more (as after a load that no longer finds one); the host starts once
      // more. A check typed there is refused by the agent the host has stored for that session.
      host.proc.kill('SIGKILL'); await once(host.proc, 'exit');
      children.delete(host.proc);
      await rm(join(state, 'sessions', kept[0]));
      host = await start();
      await until(async () => ((await call('/api/command')).data?.data ?? []).some(command => command.name === 'pr-review'), 60000, 'AZPR to load at the place again');
      assert.deepEqual(await listing('sessions'), []);
      const unrecorded = await call(`/api/session/${reviewer}/command`, { name: 'pr-check', text: prUrl, delivery: 'steer' }, { ok: false });
      assert.deepEqual([unrecorded.ok, unrecorded.data], [false, { _tag: 'CommandExecutionError', command: 'pr-check', message: '[AZPR] Start a new review from your ordinary development session, not a reviewer session.' }]);
      Object.assign(outcome, { kept: kept[0], resumed: shapes, check: 'refused', unrecordedCheck: 'refused by its stored agent' });
    } else {
      assert.ok(receipt.includes('\nSession notice: 1 reviewer session(s) of this run are gone (deleted now, or before OpenCode ended).\n'), receipt);
      const looked = await call(`/api/session/${reviewer}`, undefined, { ok: false });
      assert.equal(looked.status, 404, JSON.stringify(looked.data));
      await until(async () => (await listing('sessions')).length === 0, 30000, 'no record of sessions to be left');
      Object.assign(outcome, { deleted: true });
    }
    assert.deepEqual(requests.filter(entry => entry.phase === 2), [], 'No model was asked anything after the restart.');
    assert.equal(requests.filter(entry => entry.phase === 1 && entry.reviewer).length, 1);
    results[name] = outcome;
  } finally {
    if (host?.proc && host.proc.exitCode === null && host.proc.signalCode === null) { const stopped = once(host.proc, 'exit'); host.proc.kill('SIGTERM'); const timer = setTimeout(() => host.proc.kill('SIGKILL'), 5000).unref(); await stopped; clearTimeout(timer); }
    if (host?.proc) children.delete(host.proc);
    for (const response of held) response.destroy();
    provider.closeAllConnections(); await new Promise(done => provider.close(done));
    adoServer.closeAllConnections(); await new Promise(done => adoServer.close(done));
  }
}

try {
  for (const each of SCENARIOS) await scenario(each);
  const host = /v(\d+\.\d+\.\d+)/.exec(spawnSync(binary, ['--version'], { encoding: 'utf8' }).stdout)?.[1] ?? 'unknown';
  console.log(JSON.stringify({ status: 'PASS', host,
    service: 'opencode serve --service, debug on: the host resumed the session and AZPR refused its request; INTERRUPTED in the conversation; the session kept on a record; /pr-check there refused, also once no record names it',
    serve: 'opencode serve, debug off: INTERRUPTED in the conversation; the session deleted; no record left', results }, null, 2));
} finally {
  for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  await writeFile(join(fixture, 'host.log'), logs);
  console.error('Private restart evidence: ' + fixture);
}
