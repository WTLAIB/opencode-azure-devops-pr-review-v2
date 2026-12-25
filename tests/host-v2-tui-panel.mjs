import { fakeAzure, FAKE_PAT } from './fake-azure.mjs';
/** Opt-in exact-host fixture for the terminal panel. Fake loopback models and Azure DevOps REST only.
 * node tests/host-v2-tui-panel.mjs /absolute/path/opencode [--native [--package SPEC]]
 * The real TUI runs in a detached tmux session (tmux is required): the fixture reads its screen and
 * drives its keyboard and mouse. A review of six files starts from the TUI: two passes (two models
 * in models.review.reviewers) over two shards, so four reviewer sessions, which are held until the
 * panel was seen with them running under the names the runtime gave them (Review (reviewer 1 of 2,
 * part 1 of 2) and so on), each row beginning with its state. The second pass files one finding per file and the first pass one more on the last file, so
 * the review goes through every stage of the pipeline: a duplicate check merges that one, and the
 * severity rating (rater: "", the default: the first reviewer model rates) sets every level, which
 * the counts of the report and the preview then show. Checked on the screen: while a run is under way
 * the panel offers to stop it, which asks first and then sends /pr-stop for that run (a first review
 * is stopped that way, with a click and with the key); the panel opens by itself
 * and leaves the keyboard with the prompt; a click on a row opens that session, and the panel is
 * back with the conversation; the report and the comment preview are rendered Markdown, the report
 * read from the session of the last stage (the rating), which is the one session the review keeps;
 * /pr-panel,
 * the panel's one command; a terminal too narrow for two panes is not taken over; after a review or
 * a preview the panel lists what can be done next in one row at its foot, level with the host's
 * status bar, and one that is picked asks first and then sends the command: findings are left out
 * (applied from the foot of their list, with a click and with its key) and the comments posted
 * without typing a command; a click there leaves the keyboard with the prompt, and a preview that
 * is planned again is shown from its beginning. The scroll bar is read from the colours of the
 * cells as well (tmux capture-pane -e): drawn only while the text is taller than the panel, in its
 * last column over the content's margin, its track on the panel's ground beside the conversation
 * and full screen (also when the open panel is widened and narrowed), its thumb in the colour of
 * close and moving with the text; thumb, track and wheel (three rows a notch) scroll without taking
 * the keyboard, and nothing a drag ends on is picked: a step (also one whose press lost its
 * release), close, or a session's row. The host is then
 * restarted with terminalPanel: manual: the notices carry the setting, and the panel opens only when
 * asked. The settings file starts without the settings newer versions brought: loading AZPR adds
 * them, and commands start all the same.
 * Last, a review made with --since after a push that changed no file of the PR, started with the panel's
 * step for the new commits, which asks first: its one session checks the earlier findings, and the panel
 * lists it and shows the report it holds, which opens with the round and what is in the way of wrapping
 * the PR up, with a review's steps under it. The same step with nothing pushed, before that review and
 * after it: the run reviews nothing, and the panel goes back to the preview or report it showed, with its
 * steps, under a line that says so. And a fork of the conversation, whose panel is about what was said last
 * there and offers the next round of its review. In a terminal of 120 columns, a click where the step of a run
 * under way stood until that run ended: it meets the step that resets a person's adjustments, which asks first.
 * With --native the package is installed by OpenCode's plugin manager: the view must load from
 * there, where the host compiles its JSX, and no compiler may be installed with it (the package
 * ships the view's source and nothing compiled).
 * --package SPEC installs a published package (an npm version or a public Git commit) instead of
 * the one packed from this checkout.
 * Synthetic completions test the panel and the host, not model review quality.
 */
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { syntheticOf } from '../src/tui-model.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), binary = process.argv[2], native = process.argv[3] === '--native';
const published = native && process.argv[4] === '--package' ? process.argv[5] : undefined;
assert.ok(binary?.startsWith('/'));
assert.ok(native || process.argv[3] === undefined, 'The only option is --native.');
assert.ok(process.argv.length <= 4 || (published && process.argv.length === 6), 'Only --native accepts a following --package SPEC.');
assert.equal(spawnSync('tmux', ['-V'], { encoding: 'utf8', timeout: 15000, killSignal: 'SIGKILL' }).status, 0, 'tmux is required: the fixture runs the TUI in it and reads its screen.');
await mkdir(join(root, '.local'), { recursive: true });
const fixture = await mkdtemp(join(root, '.local/host-v2-tui-'));
const dirs = Object.fromEntries(['config', 'data', 'cache', 'state', 'tmp', 'home', 'work'].map(name => [name, join(fixture, name)]));
await Promise.all(Object.values(dirs).map(path => mkdir(path, { recursive: true })));
const files = ['/src/orders/reserve.ts', '/src/orders/snapshot.ts', '/src/orders/dispatch.ts', '/src/billing/invoice.ts', '/src/billing/refund.ts', '/src/billing/ledger.ts'];
const requests = [];
let child, logs = '';
// The reviewers' answers wait here until the panel was seen with their sessions running.
let release; const held = new Promise(resolveHeld => { release = resolveHeld; });
// The planner's answer waits here while a step looks at the comment run under way.
let planned, plan = () => {};
const holdThePlan = () => { planned = new Promise(resolvePlan => { plan = resolvePlan; }); };
// The level the rating gives a finding of the review: every third one low, the others high. The reviewers file
// everything as medium, so a count without a medium finding is the rating's.
const levelOf = id => (Number(id.split('-')[1]) - 1) % 3 === 2 ? 'low' : 'high';
const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part.text ?? '').join('') : '';
// The two reviewer models of models.review.reviewers, one per pass: a request says which model it is for, never
// which role. The first one also checks duplicates, rates, plans the comments and checks an earlier review's
// findings, which its payload tells apart.
const FIRST = 'first', SECOND = 'second';
// Shards are made of the sorted paths, and findings are numbered by path: the last file holds the last findings.
const LAST_FILE = [...files].sort().at(-1);
const provider = createServer(async (request, response) => {
  try {
    let body = ''; for await (const chunk of request) body += chunk;
    const input = JSON.parse(body);
    const users = input.messages.filter(m => m.role === 'user');
    let payload; try { payload = JSON.parse(textOf(users[0]?.content)); } catch { /* an ordinary conversation */ }
    const results = input.messages.filter(m => m.role === 'tool').length;
    const assignment = payload?.assignment;
    requests.push({ model: input.model, sessionID: request.headers['x-opencode-session-id'], files: assignment?.files?.length, stage: assignment?.kind ?? (assignment?.files ? 'review' : undefined), work: payload?.commentWork?.kind, tools: input.tools?.length ?? 0, toolResults: results });
    const fileTool = input.tools?.find(t => t.function.name === (input.model === SECOND ? 'azpr_read_diff' : 'azpr_read_file'))?.function.name;
    let call, final;
    if (assignment?.kind === 'duplicates') {
      // What two sessions reported in one file: the later findings repeat the first one.
      const [kept, ...repeated] = assignment.findingIds;
      final = { status: 'COMPLETE', merged: repeated.map(id => ({ id, mergedInto: kept, reason: 'The same missing guard, reported by the other pass.' })), report: `Duplicates of ${assignment.file} merged.` };
    } else if (assignment?.kind === 'fix-check') {
      // The findings of the earlier review (--since): it looks at the first one's file as it was, and finds all of them still there.
      if (!results) call = { name: 'azpr_read_file', arguments: { path: /:(\/[^:]+)/.exec(assignment.findings[0].location)[1], version: 'base' } };
      else final = { checks: assignment.findingIds.map(id => ({ id, state: 'open', reason: 'The guard is still missing there.' })) };
    } else if (assignment?.kind === 'rating') {
      final = { status: 'COMPLETE', ratings: assignment.findingIds.map(id => ({ id, severity: levelOf(id), reason: 'Rated by what the code shows.' })), report: 'Every level set.' };
    } else if (assignment?.files) {
      const assigned = assignment.files;
      // A finding counts only where its own session read the file: one read per assigned file, then the answer.
      if (results < assigned.length && fileTool) call = { name: fileTool, arguments: fileTool === 'azpr_read_diff' ? { path: assigned[results] } : { path: assigned[results], version: 'head' } };
      else {
        await held;
        const named = path => path.split('/').at(-1).replace('.ts', '');
        const finding = (id, path, line, summary) => ({ id, summary, evidence: 'HEAD removes `if (!ready) return`, so **a second caller** sees the half-written state.',
          counterevidence: 'No caller re-checks the flag.', location: `head:${path}:${line}`, severity: 'medium', suggestion: 'Restore the guard.' });
        // The second pass files one finding per file. The first pass files one, on the last file of the review and
        // in other words: the one thing two sessions report, which the duplicate check then has to merge.
        // The finding in refund.ts holds a "1" in its words, so that the host's own search, which finds the letters of
        // a query in their order anywhere in a title, would list it for "F-1" beside F-1 (see the adjustment below).
        // The one in ledger.ts says more than a row of a narrow panel holds, with no digit: the report's table is
        // then wider than the panel (see the report at 132 columns).
        const more = { refund: ' in 1 of 2 calls', ledger: ', so a posting that runs at the same moment reads a balance without its own entry and books the difference twice' };
        const findings = input.model === SECOND ? assigned.map((path, i) => finding(`F-${i + 1}`, path, 1, `\`${named(path)}\` drops the guard before it changes state${more[named(path)] ?? ''}`))
          : assigned.filter(path => path === LAST_FILE).map(path => finding('F-1', path, 2, `\`${named(path)}\` is written without the guard`));
        final = { status: 'COMPLETE', coverage: { files: assigned, gaps: [] }, findings, report: `Shard ${assignment.shard} reviewed.` };
      }
    } else if (payload?.commentWork?.kind === 'group') {
      // The pass before several planning pages: nothing repeats in this review.
      final = { status: 'READY', groups: [] };
    } else if (payload?.commentWork?.kind === 'plan') {
      await planned;
      final = { status: 'READY', ...(payload.commentWork.allowSummary ? { summary: 'This change reworks the order and billing helpers.' } : {}),
        comments: payload.findings.filter(f => f.severity !== 'low').map(f => ({ findingId: f.id, severity: f.severity, path: /head:([^:]+)/.exec(f.location)[1], startLine: 1, endLine: 1, anchor: 'fixture code',
          body: `🔴 **high**: ${f.summary}\n\n**Suggested fix**\n\n\`\`\`ts\nif (!ready) return\n\`\`\`` })),
        skipped: payload.findings.filter(f => f.severity === 'low').map(f => ({ findingId: f.id, cause: 'low-severity', reason: 'Low severity stays in the summary.' })) };
    } else final = 'The conversation\'s own model was asked.';
    const delta = call ? { tool_calls: [{ index: 0, id: 'fixture_' + requests.length, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] } : { content: typeof final === 'string' ? final : JSON.stringify(final) };
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    const emit = value => response.write('data: ' + JSON.stringify(value) + '\n\n');
    emit({ id: 'tui', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: { role: 'assistant', ...delta }, finish_reason: null }] });
    emit({ id: 'tui', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: {}, finish_reason: call ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
    response.end('data: [DONE]\n\n');
  } catch (error) { logs += '\nPROVIDER: ' + error.stack; response.writeHead(400).end(JSON.stringify({ error: { message: String(error) } })); }
});
provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
const providerURL = `http://127.0.0.1:${provider.address().port}/v1`;
// Each file loses a line between BASE and HEAD. A finding counts only where its own session read the file, and a
// diff shows source only where the two versions differ: the pass that reads diffs would otherwise have read nothing.
const BASE = 'a'.repeat(40), HEAD = 'b'.repeat(40);
const azure = fakeAzure({ org: 'fixture', project: 'project', repo: 'repository', prId: 321, files, base: BASE, head: HEAD,
  sources: Object.fromEntries(files.flatMap(path => [[`${HEAD}:${path}`, 'fixture code\nsecond line\n'], [`${BASE}:${path}`, 'fixture code\nif (!ready) return\nsecond line\n']])) });
const adoServer = createServer((request, response) => { azure.serve(request, response).catch(error => { response.writeHead(500); response.end(String(error)); }); });
adoServer.listen(0, '127.0.0.1'); await once(adoServer, 'listening');
const azureURL = `http://127.0.0.1:${adoServer.address().port}`;
const settings = JSON.parse(await readFile(join(root, 'config/settings.example.json'), 'utf8'));
// Two passes, each with a model of its own. The rater stays as the example has it ("": the first reviewer model
// rates), so the review runs every stage a default setup runs.
settings.models.review = { ...settings.models.review, reviewers: [`fixture/${FIRST}`, `fixture/${SECOND}`] };
assert.equal(settings.models.review.rater, '');
settings.workflow = { ...settings.workflow, shardFiles: 3, parallelSessions: 4 };
// Each comment step is typed here; debug stays off, as installed, so a run deletes its sessions when it ends.
settings.afterReview = { quick: 'none', review: 'none', deep: 'none' };
settings.azure = { ...settings.azure, organization: 'fixture', pat: FAKE_PAT };
const password = randomUUID();
const env = { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', TERM: 'xterm-256color', COLORTERM: 'truecolor', XDG_CONFIG_HOME: join(fixture, 'xdg-config'), XDG_DATA_HOME: dirs.data, XDG_CACHE_HOME: dirs.cache, XDG_STATE_HOME: dirs.state, TMPDIR: dirs.tmp, OPENCODE_TEST_HOME: dirs.home, OPENCODE_CONFIG_DIR: dirs.config, OPENCODE_PASSWORD: password, OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_DISABLE_PROJECT_CONFIG: '1', OPENCODE_DISABLE_FILEWATCHER: '1', OPENCODE_DISABLE_FFF: '1', AZPR_TEST_AZURE_BASE_URL: azureURL };
const run = (command, args, options = {}) => { const result = spawnSync(command, args, { encoding: 'utf8', timeout: 180000, ...options }); assert.equal(result.status, 0, `${command} ${args.join(' ')}\n${result.stderr}${result.stdout}`); return result.stdout; };
const config = { update: 'disable', snapshots: false, warming: false, model: 'fixture/chat',
  providers: { fixture: { package: '@opencode/ai/providers/openai-compatible', settings: { baseURL: providerURL, apiKey: 'unused' },
    models: Object.fromEntries([FIRST, SECOND, 'chat'].map(id => [id, { limit: { context: 64000, output: 4000 } }])) } } };
await writeFile(join(dirs.config, 'opencode.json'), JSON.stringify(config));
if (native) {
  let spec = published;
  if (!spec) {
    // As published: npm's own packing, installed through OpenCode's plugin manager from an isolated Git commit.
    const packed = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', fixture], { cwd: root }))[0];
    assert.ok(packed.files.some(file => file.path === 'src/tui-view.jsx') && packed.files.some(file => file.path === 'src/tui-model.mjs'), 'The package carries the terminal part.');
    assert.ok(!packed.files.some(file => file.path === 'src/tui.js'), 'The package carries no compiled view.');
    run('tar', ['-xzf', join(fixture, packed.filename), '-C', fixture]);
    const packageDirectory = join(fixture, 'package');
    for (const args of [['init', '-q'], ['add', '.'], ['-c', 'user.name=AZPR fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Native package fixture']]) run('git', args, { cwd: packageDirectory });
    spec = `git+file://${packageDirectory}#${run('git', ['rev-parse', 'HEAD'], { cwd: packageDirectory }).trim()}`;
  }
  assert.match(run(binary, ['plugin', 'add', spec], { cwd: dirs.work, env }), /installed and added/);
  // The package keeps no settings: they are in the user's configuration, with the PAT in a file of its own.
  const patFile = join(fixture, 'xdg-config', 'azpr', 'pat');
  await mkdir(dirname(patFile), { recursive: true, mode: 0o700 });
  await writeFile(patFile, FAKE_PAT, { mode: 0o600 });
  await writeFile(join(dirname(patFile), 'settings.json'), JSON.stringify({ ...settings, azure: { ...settings.azure, pat: '', patFile } }), { mode: 0o600 });
} else {
  await writeFile(join(fixture, 'settings.json'), JSON.stringify(settings));
  run('/bin/sh', [join(root, 'install.sh'), '--config-dir', dirs.config, '--settings', join(fixture, 'settings.json')]);
}
// The settings file without some of the settings that have a default, as a version before those settings existed
// would have left it: loading AZPR writes them into it. Without them it is still a file of this layout
// (version 3, a list of reviewer models), which AZPR loads: the reviews below run with it.
const settingsFile = native ? join(fixture, 'xdg-config', 'azpr', 'settings.json') : join(dirs.config, 'plugins', 'azpr-v2', 'settings.json');
const newer = ['terminalPanel', 'deletePrivateSessions', 'progressNotices'];
const older = JSON.parse(await readFile(settingsFile, 'utf8'));
assert.deepEqual([older.version, older.models.review], [3, { reviewers: [`fixture/${FIRST}`, `fixture/${SECOND}`], rater: '' }]);
for (const name of newer) { assert.ok(Object.hasOwn(older, name), name); delete older[name]; }
assert.ok(Object.hasOwn(older.workflow, 'stageIdleSeconds'));
delete older.workflow.stageIdleSeconds;
await writeFile(settingsFile, JSON.stringify(older, null, 2) + '\n', { mode: 0o600 });

// ------------------------------------------------------------------ the terminal
// A Unix socket's path is limited to about a hundred bytes, which a checkout in a long directory exceeds
// (as on a CI runner), and a long TMPDIR too.
const socketRoot = [tmpdir(), '/tmp'].find(directory => Buffer.byteLength(join(directory, 'azpr-tui-XXXXXX', 's')) < 100);
assert.ok(socketRoot, 'No temporary directory with a path short enough for tmux\'s socket.');
const socketDirectory = await mkdtemp(join(socketRoot, 'azpr-tui-'));
const socket = join(socketDirectory, 's'), tmuxConfig = join(fixture, 'tmux.conf');
await writeFile(tmuxConfig, ['set -g default-terminal "tmux-256color"', 'set -as terminal-features ",*:RGB"', 'set -g escape-time 0', 'set -g mouse off', 'set -g status off', 'set -g history-limit 0'].join('\n') + '\n');
// A tmux command that outlasts its time is killed outright: one that ignored SIGTERM would hold the fixture, its last
// cleanup included, and with it the failure being reported.
const tmux = (...args) => spawnSync('tmux', ['-S', socket, '-f', tmuxConfig, ...args], { encoding: 'utf8', env, timeout: 15000, killSignal: 'SIGKILL' });
const screen = () => tmux('capture-pane', '-p', '-t', 'azpr').stdout ?? '';
const sleep = ms => new Promise(done => setTimeout(done, ms));
/**
 * End the terminal where another one follows on this socket. tmux stops its server after `kill-server` has returned,
 * and a session that is started on the socket meanwhile ends with that server ("server exited unexpectedly"). The
 * server is gone when `has-session` fails with tmux's word that no server runs on this socket, or that there is
 * nothing to connect to (the two answers of tmux 3.2a, each matched whole); any other answer is not that. One
 * deadline holds for the commands and the waits between them: each command is given only the time it leaves and is
 * killed when that runs out, and a server that is still there then fails the fixture here, with what tmux answered
 * (a command the deadline cut is no answer).
 * What `kill-server` itself answers is not judged, since that command can end with the server it stops; and that
 * the server is gone does not say whether the terminal before was still there.
 */
async function closeTerminal() {
  const until = performance.now() + 5000, left = () => Math.max(1, Math.ceil(until - performance.now()));
  const within = (...args) => spawnSync('tmux', ['-S', socket, '-f', tmuxConfig, ...args], { encoding: 'utf8', env, timeout: left(), killSignal: 'SIGKILL' });
  const gone = [`no server running on ${socket}`, `error connecting to ${socket} (No such file or directory)`];
  const killed = within('kill-server');
  let polled = null, answered = null;
  while (performance.now() < until) {
    polled = within('has-session');
    if (!polled.error) answered = polled;
    if (answered === polled && polled.status === 1 && gone.includes((polled.stderr ?? '').trimEnd())) return;
    await sleep(Math.min(20, left()));
  }
  const told = said => said && { status: said.status, signal: said.signal, stderr: said.stderr, error: said.error?.message };
  assert.fail(`tmux's server was still there 5 s after kill-server. kill-server: ${JSON.stringify(told(killed))}; the last has-session that answered: ${JSON.stringify(told(answered ?? polled))}`);
}
/** Wait until the screen matches; the failure shows the screen as it was last. */
async function see(pattern, what, timeout = 60000) {
  const deadline = Date.now() + timeout;
  let shown = '';
  while (Date.now() < deadline) {
    shown = screen();
    const match = typeof pattern === 'function' ? pattern(shown) : pattern.exec(shown);
    if (match) return match;
    await sleep(200);
  }
  assert.fail(`${what}\n--- screen ---\n${shown}`);
}
const type = text => tmux('send-keys', '-t', 'azpr', '-l', text);
const key = name => tmux('send-keys', '-t', 'azpr', name);
/** Escape on its own: a key that follows at once would make it the prefix of an Alt chord. */
const escape = async () => { key('Escape'); await sleep(500); };
/** The panel's header stays in place while its content scrolls. */
const panelOpen = shown => /AZPR [a-f0-9]{8} · [A-Z_]+ +close/.test(shown);
const wide = character => /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿가-힣豈-﫿︰-﹏＀-｠￠-￦]|\p{Extended_Pictographic}/u.test(character);
const columns = text => [...text].reduce((sum, character) => sum + (wide(character) ? 2 : 1), 0);
/** A left click in the middle of the first place the screen shows `text`. */
async function click(text) {
  const lines = (await see(shown => shown.includes(text) && shown, `"${text}" is not on the screen to click.`)).split('\n');
  const row = lines.findIndex(line => line.includes(text));
  const column = columns(lines[row].slice(0, lines[row].indexOf(text))) + Math.max(1, Math.floor(columns(text) / 2));
  for (const action of ['M', 'm']) tmux('send-keys', '-t', 'azpr', '-l', `\x1b[<0;${column};${row + 1}${action}`);
}
/** The middle of the first place inside the panel that shows `text`, as a terminal reports a position: [column, row], from 1. */
async function spot(text) {
  const lines = (await see(shown => panelOpen(shown) && shown.includes(text) && shown, `"${text}" is not on the screen with the panel open.`)).split('\n');
  const edge = lines.find(line => panelOpen(line)).search(/AZPR [a-f0-9]{8} · /);
  const row = lines.findIndex(line => line.indexOf(text, edge) >= 0);
  assert.ok(row >= 0, `"${text}" is not in the panel.\n--- screen ---\n${lines.join('\n')}`);
  return [columns(lines[row].slice(0, lines[row].indexOf(text, edge))) + Math.max(1, Math.floor(columns(text) / 2)), row + 1];
}
/**
 * The left button pressed in the middle of `from` inside the panel, moved in a few steps to the middle of `to`
 * and let go there: a selection where it starts on text, a press that is given up where it starts on a step. Both are looked for from the panel's left edge on, since the
 * conversation beside it can show the same words.
 */
async function dragInPanel(from, to) {
  await dragAt(await spot(from), await spot(to));
}
/** A mouse report as the terminal sends it (SGR): `code` 0 the left button, 32 a movement with it held, 35 one with no
 * button held, 64 and 65 a notch of the wheel up and down; `action` M a press or a movement, m a release. Columns and
 * rows count from 1. */
const mouse = (code, column, row, action = 'M') => tmux('send-keys', '-t', 'azpr', '-l', `\x1b[<${code};${column};${row}${action}`);
/** The left button pressed at one place, moved in a few steps to another and let go there. */
async function dragAt([fromColumn, fromRow], [toColumn, toRow]) {
  mouse(0, fromColumn, fromRow);
  for (let step = 1; step <= 4; step++) {
    mouse(32, Math.round(fromColumn + (toColumn - fromColumn) * step / 4), Math.round(fromRow + (toRow - fromRow) * step / 4));
    await sleep(50);
  }
  mouse(0, toColumn, toRow, 'm');
}
/**
 * The screen with its colours: a list of rows, each the list of its cells `{ ch, fg, bg }`. The panel is at the right
 * edge, so its cells are counted from there (`row.at(-1)` is the last column): a character that the conversation
 * beside it draws two cells wide does not move them. tmux carries the colours it set last from one row to the next.
 */
function capture() {
  const shown = tmux('capture-pane', '-p', '-e', '-N', '-t', 'azpr').stdout ?? '';
  const rows = [[]];
  let fg, bg;
  for (let index = 0; index < shown.length;) {
    if (shown[index] === '\x1b') {
      const sgr = /^\x1b\[([0-9;:]*)m/.exec(shown.slice(index, index + 80));
      if (sgr) {
        const codes = sgr[1] === '' ? [0] : sgr[1].split(/[;:]/).map(Number);
        for (let at = 0; at < codes.length; at++) {
          const code = codes[at];
          if (code === 0) fg = bg = undefined;
          else if (code === 39) fg = undefined;
          else if (code === 49) bg = undefined;
          else if ([38, 48, 58].includes(code) && codes[at + 1] === 2) {
            const hex = '#' + codes.slice(at + 2, at + 5).map(value => value.toString(16).padStart(2, '0')).join('');
            if (code === 38) fg = hex; else if (code === 48) bg = hex;
            at += 4;
          } else if ([38, 48, 58].includes(code) && codes[at + 1] === 5) {
            if (code === 38) fg = `@${codes[at + 2]}`; else if (code === 48) bg = `@${codes[at + 2]}`;
            at += 2;
          } else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) fg = `@${code}`;
          else if ((code >= 40 && code <= 47) || (code >= 100 && code <= 107)) bg = `@${code}`;
        }
        index += sgr[0].length;
        continue;
      }
      // Any other sequence (a hyperlink's, say) draws nothing.
      const other = /^\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-?]*[ -/]*[@-~]|[^[\]])/.exec(shown.slice(index, index + 4096));
      index += other ? other[0].length : 1;
      continue;
    }
    if (shown[index] === '\n') { rows.push([]); index++; continue; }
    const ch = String.fromCodePoint(shown.codePointAt(index));
    index += ch.length;
    // A mark that joins the character before it is in that character's cell.
    if (/^[\p{Mn}\p{Me}\p{Cf}]$/u.test(ch) && rows.at(-1).length) rows.at(-1).at(-1).ch += ch;
    else rows.at(-1).push({ ch, fg, bg });
  }
  // tmux ends every row with a line break, the last one too.
  while (rows.length && !rows.at(-1).length) rows.pop();
  return rows;
}
const cellText = cells => cells.map(cell => cell.ch).join('');
/** What the scroll bar is drawn with: the thumb in half cells. Its track is a cell of the bar's background. */
const THUMB = new Set(['█', '▀', '▄']);
/**
 * The open panel on a captured screen. `header` is the row of its name and `close`; `width` the cells it takes
 * from the right edge; `first` the first row of the scroll area (under the header, the progress line where there
 * is one, and an empty row); `foot` the row of the line above its steps (or the screen's end), where the scroll
 * area and the bar's track end. `area` lists the rows between the header and the foot, `thumb` those of them whose
 * last cell is drawn with the thumb. Undefined while the panel is not open.
 */
function panelShot() {
  const rows = capture();
  const header = rows.findIndex(row => panelOpen(cellText(row)));
  if (header < 0) return undefined;
  // The panel's name is two cells from its left edge; the conversation beside it can name the run as well.
  let name = rows[header].length - 1;
  while (name >= 0 && !/^AZPR [a-f0-9]{8} · /.test(cellText(rows[header].slice(name, name + 16)))) name--;
  const width = rows[header].length - name + 2;
  let foot = rows.findIndex((row, index) => index > header && row.length >= 40 && row.slice(-40).every(cell => cell.ch === '─'));
  if (foot < 0) foot = rows.length;
  const blank = index => !cellText(rows[index].slice(-width)).trim();
  // The text that scrolls begins below the one empty row under the header and what stands in place under the header.
  const first = rows.findIndex((row, index) => index > header && blank(index)) + 1;
  const area = [];
  for (let index = header + 1; index < foot; index++) area.push(index);
  return { rows, header, width, first, foot, area, thumb: area.filter(index => THUMB.has(rows[index].at(-1)?.ch)), dump: rows.map(cellText).join('\n') };
}
/**
 * The text of the scroll area, row by row, without the bar's column. One cell more is taken on the left and the
 * rows are trimmed: a character drawn two cells wide in the panel is one cell of the capture.
 */
const scrolled = shot => shot.area.filter(index => index >= shot.first).map(index => cellText(shot.rows[index].slice(-shot.width - 1, -1)).trim());
/** How many rows the text moved up between two captures (negative: down); undefined where no shift fits. */
function shiftOf(before, after) {
  const [a, b] = [scrolled(before), scrolled(after)];
  for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8]) {
    let compared = 0, equal = true;
    for (let index = 0; index < b.length && equal; index++) {
      const was = a[index + k];
      if (was === undefined || !was || !b[index]) continue;
      compared++;
      equal = was === b[index];
    }
    if (equal && compared >= 5) return k;
  }
  return undefined;
}
/** Wait until the panel is drawn the same in two captures a moment apart, and that drawing passes `ready`. */
async function steadyShot(ready, what) {
  let last;
  return see(() => {
    const shot = panelShot();
    const same = shot && last && shot.dump === last.dump;
    last = shot;
    return same && ready(shot) && shot;
  }, what);
}
/** The size of the terminal, in cells: [columns, rows]. */
const paneSize = () => ['pane_width', 'pane_height'].map(name => Number(tmux('display-message', '-p', '-t', 'azpr', `#{${name}}`).stdout.trim()));
/**
 * A click on a step of a panel that has just opened. On a busy machine OpenCode can draw a panel and not hand on the
 * mouse events of the next moment: neither the press nor the release reaches it. So the pointer is moved onto the step
 * first, as a person's is, and again until the step is drawn on the ground it has under the pointer; only then it is
 * clicked. A movement changes nothing and can be made again; a second click could count twice.
 */
async function clickOpened(step) {
  const [column, row] = await spot(step), fromEdge = column - paneSize()[0] - 1;
  await see(() => {
    const cells = capture()[row - 1] ?? [], ground = cells.at(fromEdge)?.bg;
    if (ground !== undefined && ground !== cells.at(-1)?.bg) return true;
    mouse(35, column, row);
    return false;
  }, `"${step}" was not drawn as the step under the pointer.`);
  await click(step);
}
/**
 * What the scroll bar of an open panel must look like: drawn in its last column, over the content's right margin,
 * so that the column before it is blank and the text keeps its width; `close` two columns from the edge; the
 * track on the ground the panel has around it (the cell beside it), and the thumb in the colour of `close`.
 */
function barDrawn(shot, where) {
  const { rows, header } = shot;
  assert.equal(cellText(rows[header].slice(-7)), 'close  ', `${where}: "close" is not two columns from the panel's edge.\n${shot.dump}`);
  assert.ok(shot.thumb.length > 0, `${where}: no thumb is drawn in the panel's last column.\n${shot.dump}`);
  // The colours compared are read from the capture: where it carried none, every comparison would hold.
  const muted = rows[header].at(-7).fg;
  assert.ok(muted !== undefined, `${where}: no colour of "close" was read from the screen.`);
  for (const index of shot.area) {
    const [bar, beside] = [rows[index].at(-1), rows[index].at(-2)];
    assert.ok(THUMB.has(bar.ch) || bar.ch === ' ', `${where}: row ${index + 1} has "${bar.ch}" where the bar is drawn.\n${shot.dump}`);
    assert.equal(beside.ch, ' ', `${where}: the column before the bar is not blank on row ${index + 1}.\n${shot.dump}`);
    assert.ok(beside.bg !== undefined, `${where}: no ground of the panel was read from the screen on row ${index + 1}.`);
    assert.equal(bar.bg, beside.bg, `${where}: the track is not on the panel's ground on row ${index + 1}.`);
    if (THUMB.has(bar.ch)) assert.equal(bar.fg, muted, `${where}: the thumb is not drawn in the colour of "close".`);
  }
}
/** The questions and the list a step opens. */
const DIALOGS = /Post these comments on the pull request\?|Adjust the findings before posting|Reset \d+ adjustments?\?|Stop this run\?|Review what was pushed to PR #\d+\?/;
/**
 * `handled`, for what must not have opened a step's question or list: the word typed would go there. Such a
 * question can open a moment after the release that picked its step, so the screen is looked at again then.
 */
async function quiet(word, what) {
  await sleep(1000);
  key('C-x'); key('Left');
  type(word);
  const shown = await see(now => (DIALOGS.test(now) || new RegExp(`┃\\s+${word}`).test(now)) && now, `The prompt did not show "${word}": the terminal UI has not handled what was sent before it.`);
  assert.doesNotMatch(shown, DIALOGS, what);
  await sleep(1000);
  assert.doesNotMatch(screen(), DIALOGS, what);
  key('C-u');
  await see(now => !now.includes(word), `The prompt kept "${word}".`);
}
/**
 * A word typed now, without giving the prompt the keyboard first, lands in the prompt: nothing done since took
 * the keyboard from it. The words hold none of the panel's keys, which would act where the panel has it.
 */
async function promptKeeps(word, what) {
  assert.doesNotMatch(word, /[cpausqjkr]/);
  type(word);
  await see(new RegExp(`┃\\s+${word}`), what);
  key('C-u');
  await see(now => !now.includes(word), `The prompt kept "${word}".`);
}
/**
 * The left button pressed in the middle of `text` inside the panel and moved one cell on it, with no release:
 * what a terminal reports when the pointer then leaves it with the button down.
 */
async function pressAndHold(text) {
  const [column, row] = await spot(text);
  mouse(0, column, row);
  await sleep(50);
  mouse(32, column + 1, row);
}
/**
 * Wait until the terminal UI has handled everything that was sent to it so far. It handles its input in the order
 * it arrives, so a word that is typed after it and seen in the prompt came after all of it: what tmux was told to
 * send is not yet what the terminal UI did, least of all on a busy machine. The prompt is given the keyboard
 * first, whichever pane had it, and is left empty.
 */
async function handled(word) {
  key('C-x'); key('Left');
  type(word);
  await see(new RegExp(`┃\\s+${word}`), `The prompt did not show "${word}": the terminal UI has not handled what was sent before it.`);
  key('C-u');
  await see(shown => !shown.includes(word), `The prompt kept "${word}".`);
}
/**
 * Type a slash command the way a person does: wait for its suggestion, then send it. AZPR's server commands take
 * arguments, so Enter right after the name only completes it: they are typed with the space that follows the name.
 * The panel's own commands take none and run at once.
 */
async function command(name, suggestion, text) {
  key('C-u');
  type(`/${name}`);
  await see(shown => shown.includes(suggestion), `The TUI did not suggest /${name}.`);
  key('C-u');
  type(text === undefined ? `/${name}` : `/${name} ${text}`.trimEnd() + ' ');
  await sleep(400);
  key('Enter');
}
/** What the TUI suggests for the start of a command, once `expected` is among it. */
async function suggested(prefix, expected) {
  key('C-u');
  type(prefix);
  const shown = await see(now => now.includes(expected) && now, `The TUI did not suggest "${expected}" for ${prefix}.`);
  key('C-u');
  return shown;
}

/** The reviewer sessions of a review here, by the names the runtime gives them: two passes over two shards. */
const REVIEWER_ROWS = ['Review (reviewer 1 of 2, part 1 of 2)', 'Review (reviewer 1 of 2, part 2 of 2)', 'Review (reviewer 2 of 2, part 1 of 2)', 'Review (reviewer 2 of 2, part 2 of 2)'];
/** Whether the panel lists exactly those four as running, the state first, each with the session it opens. */
const reviewersRunning = shown => JSON.stringify([...shown.matchAll(/● running +(\S[^\n]*?) ses_[A-Za-z0-9]+/g)].map(match => match[1]).sort()) === JSON.stringify(REVIEWER_ROWS);
/**
 * A sentence as the panel draws it: it may be broken after any word (and, as the host breaks rows, inside a word
 * after a slash or a hyphen), and the rest of the row and the start of the next one then belong to whatever is
 * beside it (the conversation is on the panel's left).
 */
const BREAK = '[^\\n]*\\n[^\\n]{0,140}?';
const wrapped = text => new RegExp(text.split(' ').map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[/-](?=.)/g, `$&(?:${BREAK})?`)).join(`(?: |${BREAK})`));
/**
 * A receipt's stage lines without what differs from run to run: each stage's role, the name of its session, its
 * status and its model. Reviewer sessions start side by side, so their lines are sorted; the stages after them
 * keep the order they ran in.
 */
const stageLines = receipt => {
  const lines = [...receipt.matchAll(/^- (azpr-[a-z-]+(?: \[[^\]]+\])?: [A-Z_]+); session=ses_[A-Za-z0-9]+; (model=[^;\n]+)/gm)].map(match => `${match[1]}; ${match[2]}`);
  const reviewer = line => /^azpr-review-reviewer[b-d]? /.test(line);
  return [...lines.filter(reviewer).sort(), ...lines.filter(line => !reviewer(line))];
};
const REVIEWER_STAGES = status => [1, 2].flatMap(pass => [1, 2].map(shard => `azpr-review-reviewer${pass === 2 ? 'b' : ''} [reviewer ${pass} of 2, part ${shard} of 2]: ${status}; model=fixture/${pass === 2 ? SECOND : FIRST}`));
// /pr-review's description begins with these words; the command list shows the beginning of it.
const REVIEW_SUGGESTION = 'Azure DevOps PR review; --help for options';
const PR_URL = 'https://dev.azure.com/fixture/project/_git/repository/pullrequest/321';

const result = { status: 'PASS', installation: published ? `native ${published}` : native ? 'native' : 'source' };
let diagnose = async () => {};
try {
  /** Start the host; resolves with its URL. What it prints is searched from where this start began. */
  const serve = () => {
    const from = logs.length;
    const started = child = spawn(binary, ['serve', '--hostname', '127.0.0.1', '--port', '0'], { cwd: dirs.work, env, stdio: ['ignore', 'pipe', 'pipe'] });
    return Promise.race([new Promise((ready, reject) => { started.once('error', reject); started.once('exit', code => reject(new Error('Host exited ' + code))); started.stdout.on('data', data => { logs += data; const match = logs.slice(from).match(/server listening on (http:\/\/127\.0\.0\.1:\d+)/); if (match) ready(match[1]); }); started.stderr.on('data', data => { logs += data; }); }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('startup timeout')), 30000).unref())]);
  };
  const stopServer = async () => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const stopped = once(child, 'exit'); child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000).unref(); await stopped; clearTimeout(timer);
  };
  let url = await serve();
  const api = async (path, body) => { const response = await fetch(url + path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Basic ${Buffer.from('opencode:' + password).toString('base64')}`, 'content-type': 'application/json', 'x-opencode-directory': dirs.work }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) }); const raw = await response.text(); if (!response.ok) throw new Error(`${path}: ${response.status} ${raw}`); return raw ? JSON.parse(raw) : undefined; };
  const origin = (await api('/api/session', { title: 'Panel fixture', location: { directory: dirs.work } })).data.id;
  const queued = async () => (await api(`/api/session/${origin}/inbox`)).data;
  const inbox = async () => (await queued()).map(item => item.payload?.text ?? '');
  // On a failure: what the server holds for each of AZPR's sessions, next to the screen.
  diagnose = async () => {
    const sessions = (await api('/api/session')).data.filter(session => session.metadata?.azpr || session.id === origin);
    const state = [];
    for (const session of sessions) {
      const queued = (await api(`/api/session/${session.id}/inbox`).catch(error => ({ data: [{ payload: { text: String(error) } }] }))).data;
      state.push({ id: session.id, title: session.title, azpr: session.metadata?.azpr, inbox: queued.map(item => ({ id: item.id, type: item.type, head: String(item.payload?.text ?? '').slice(0, 70) })) });
    }
    await writeFile(join(fixture, 'sessions.json'), JSON.stringify(state, null, 2));
  };
  // The server lists the plugin with a terminal part, which the TUI then loads by itself.
  const listed = async () => (await api('/api/plugin')).data.find(plugin => plugin.id === 'azpr');
  const loaded = async () => { for (let attempt = 0; attempt < 100 && !(await listed()); attempt++) await sleep(200); return listed(); };
  assert.deepEqual((await loaded())?.features, { server: true, tui: true });
  assert.equal((await listed()).source.type, native ? 'package' : 'local');
  // Loading AZPR completed the settings file: the newer settings are there at their defaults, the rest is as it was,
  // and the file is the owner's alone. The review below then starts, so the runtime read the completed file.
  const completed = JSON.parse(await readFile(settingsFile, 'utf8'));
  assert.deepEqual(newer.map(name => completed[name]), ['auto', true, true]);
  assert.equal(completed.workflow.stageIdleSeconds, 600);
  assert.deepEqual({ ...completed, workflow: { ...completed.workflow, stageIdleSeconds: undefined }, ...Object.fromEntries(newer.map(name => [name, undefined])) },
    { ...older, workflow: { ...older.workflow, stageIdleSeconds: undefined }, ...Object.fromEntries(newer.map(name => [name, undefined])) });
  assert.equal((await stat(settingsFile)).mode & 0o777, 0o600);
  assert.deepEqual((await readdir(dirname(settingsFile))).filter(name => /\.tmp$|\.lock$/.test(name)), []);
  result.settings = 'settings an earlier version did not have were written into the file when AZPR loaded';

  /** The TUI in a terminal of this size, showing the fixture's conversation or another session. */
  const openTerminal = async (width, height, session = origin) => {
    const started = tmux('new-session', '-d', '-s', 'azpr', '-x', String(width), '-y', String(height), '-c', dirs.work, binary, '--server', url, '--session', session);
    assert.equal(started.status, 0, `tmux could not start the TUI: ${started.stderr || started.error?.message || 'no message'}`);
    await see(/ctrl\+p\s+commands/, 'The TUI did not start.');
  };
  await openTerminal(170, 46);

  // 0. A review under way can be stopped from the panel: its foot offers that, and nothing else, for as long as
  // the run has no receipt. Picking it asks first, with "no" first; "yes" sends /pr-stop for that run to the
  // session on screen, which the runtime takes like a typed command.
  await command('pr-review', REVIEW_SUGGESTION, PR_URL);
  const stopped = (await see(/AZPR ([a-f0-9]{8}) · RUNNING/, 'A review that starts did not open the panel.'))[1];
  await see(reviewersRunning, 'The panel does not list the four reviewer sessions of the first review (two passes over two shards) as running.');
  await see(/\[s\] Stop this run…/, 'While a review is under way the panel does not offer to stop it.');
  assert.doesNotMatch(screen(), /\[c\] Preview comments|\[p\] Post \d+ comments?|\[a\] Adjust findings…/, 'A run under way offers only to be stopped.');
  // What the panel holds fits in it: no scroll bar is drawn, and its last column is blank.
  const fits = await steadyShot(shot => reviewersRunning(shot.dump) && /\[s\] Stop this run…/.test(shot.dump), 'The panel of the review under way did not settle.');
  assert.deepEqual(fits.area.map(index => fits.rows[index].at(-1).ch).filter(ch => ch !== ' '), [], `A scroll bar is drawn while the panel's content fits.\n${fits.dump}`);
  // A session's row is clicked like a step: a drag from one row to another opens neither session, and a drag from
  // the step to a row opens nothing and asks nothing.
  await dragInPanel('Review (reviewer 1 of 2, part 1 of 2)', 'Review (reviewer 2 of 2, part 2 of 2)');
  await dragInPanel('Stop this run…', 'Review (reviewer 1 of 2, part 2 of 2)');
  await sleep(1000);
  assert.doesNotMatch(screen(), new RegExp(`\\[AZPR ${stopped}\\] Review`), 'A drag that ended on a session\'s row opened a session.');
  await quiet('rows-dragged', 'A drag from the step to a session\'s row asked to stop the run.');
  assert.doesNotMatch(screen(), new RegExp(`\\[AZPR ${stopped}\\] Review`), 'A drag that ended on a session\'s row opened a session.');
  assert.ok(panelOpen(screen()) && reviewersRunning(screen()), 'A drag between the rows changed what the panel shows.');
  // The step is where the steps of a preview are: on the line of the host's status bar, under a line that crosses the panel.
  const during = screen().split('\n');
  const stopRow = during.findIndex(line => /\[s\] Stop this run…/.test(line));
  assert.match(during[stopRow], /ctrl\+p\s+commands\s+\[s\] Stop this run…/, 'The step is not level with the status bar.');
  assert.match(during[stopRow - 1], /─{40,}/, 'No line separates the step from what is above it.');
  // The start notice names the passes and their models, and says that the run can be stopped, as data: that is
  // what the panel offers.
  const startedNotice = (await queued()).find(item => (item.payload?.text ?? '').startsWith(`[AZPR ${stopped}] STARTED `));
  assert.equal(startedNotice.payload.text, `[AZPR ${stopped}] STARTED /pr-review (2 passes: fixture/${FIRST}, fixture/${SECOND}). Work continues in this OpenCode process; the result will return to this conversation. Stop with /pr-stop ${stopped}.`);
  assert.deepEqual(startedNotice.payload.metadata, { azpr: { next: { stop: stopped } } });
  // A click asks first; Enter alone takes the first row, and the run goes on. The click left the keyboard with the prompt.
  await click('Stop this run…');
  await see(/Stop this run\?/, 'A click on the step did not ask before stopping.');
  await see(new RegExp(`No, let it run\\s+AZPR ${stopped} \\(/pr-review\\)`), 'Letting the run go on is not the first row, or the run is not named.');
  await see(/Yes, stop it\s+Sent requests may still be billed/, 'Stopping is not offered with what it leaves.');
  key('Enter');
  await see(shown => !/Stop this run\?/.test(shown), 'The question did not close.');
  await sleep(1500);
  assert.ok(!(await inbox()).some(text => /cancellation requested|\] CANCELLED/.test(text)), 'Declined: nothing was sent.');
  assert.match(screen(), new RegExp(`AZPR ${stopped} · RUNNING`), 'Declined: the run goes on.');
  type('still-typing');
  await see(/┃\s+still-typing/, 'The click on the step, or its question, took the keyboard from the prompt.');
  key('C-u');
  // With the keyboard, the panel's key does the same; "yes" stops the run.
  await click('Sessions (click one to open it)');
  key('s');
  await see(/Stop this run\?/, 'The key did not ask before stopping.');
  // The key pressed once more is typed into the question. The host's own search would find "s" in "Yes, stop it"
  // alone and select it; the question answers by the beginning of a row instead, so no row is left to take, and
  // Enter does nothing.
  key('s');
  await see(shown => /No results found/.test(shown) && !/Yes, stop it|No, let it run/.test(shown), 'The key pressed once more left a row of the question to take.');
  key('Enter');
  await sleep(1500);
  assert.match(screen(), /Stop this run\?/, 'Enter closed the question although no row was listed.');
  assert.ok(!(await inbox()).some(text => /cancellation requested|\] CANCELLED/.test(text)), 'The key pressed twice and Enter stopped the run.');
  key('BSpace');
  await see(shown => /No, let it run/.test(shown) && /Yes, stop it/.test(shown), 'With nothing typed the question does not list both rows again.');
  type('Yes');
  await sleep(400);
  const answered = Date.now();
  key('Enter');
  await see(new RegExp(`AZPR ${stopped} · CANCELLED`), 'The run that was stopped from the panel did not end as CANCELLED.', 60000);
  result.stopSeconds = Math.round((Date.now() - answered) / 100) / 10;
  await see(shown => !/\[s\] Stop this run…/.test(shown), 'A run that has ended is still offered to be stopped.');
  // Nothing more is coming of that run, and the panel does not say "yet" of it. It was stopped while its four
  // reviewer sessions were at work: no later stage had a session, and none of the four holds a report to keep.
  await see(shown => /4 session\(s\) were deleted when their run ended\./.test(shown) && /This run has no report or preview to show here: see its receipt\./.test(shown), 'The panel does not say that the stopped run left nothing to show.');
  const afterStop = await inbox();
  assert.ok(afterStop.some(text => text.startsWith(`[AZPR ${stopped}] Authorization revoked and cancellation requested`)), 'The runtime did not take the step like a typed /pr-stop, in the session on screen.');
  const cancelled = afterStop.find(text => text.startsWith(`[AZPR ${stopped}] CANCELLED`));
  assert.ok(cancelled, 'The stopped run has no receipt in the conversation.');
  assert.equal(cancelled.split('\n')[0], `[AZPR ${stopped}] CANCELLED; verification none`);
  assert.deepEqual(stageLines(cancelled), REVIEWER_STAGES('FAILED'));
  assert.match(cancelled, /\nSession notice: 4 reviewer session\(s\) of this run were deleted when it ended; only a session that holds the report or draft is kept \(deletePrivateSessions\)\. debug\.enabled keeps them all\.\n/);
  assert.equal(azure.state.threads.length, 0);
  // The next review starts with the panel closed, as a first one does.
  await click('close');
  await see(shown => !panelOpen(shown), 'The panel did not close.');
  result.stop = 'a run under way is stopped from the panel: asked first with "no" first, by a click and by its key';

  // 1. A review that starts opens the panel by itself, with its sessions running, and the prompt keeps the keyboard.
  await command('pr-review', REVIEW_SUGGESTION, PR_URL);
  const review = (await see(/AZPR ([a-f0-9]{8}) · RUNNING/, 'A review that starts did not open the panel.'))[1];
  assert.notEqual(review, stopped);
  await see(shown => /Sessions \(click one to open it\)/.test(shown) && reviewersRunning(shown), 'The panel does not list the four reviewer sessions as running.');
  type('typed-while-the-panel-opened');
  await see(/┃\s+typed-while-the-panel-opened/, 'The keyboard left the prompt when the panel opened by itself.');
  key('C-u');
  result.opensByItself = 'on STARTED, the four reviewer sessions of two passes over two shards running, the prompt keeps the keyboard';

  // 2. A click on a row opens that session in a tab; back in the conversation the panel is there again.
  await click('Review (reviewer 2 of 2, part 1 of 2)');
  // The tab shows the beginning of the session's title; the session's own view has the title in full, wrapped over
  // rows beside the session's first message, at whichever space the width gives.
  await see(new RegExp(`^.*Panel fixture.*\\[AZPR ${review}\\] Review`, 'm'), 'A click on a session row did not open that session in a tab.');
  await see(wrapped(`[AZPR ${review}] Review (reviewer 2 of 2, part 1 of 2)`), 'The session that opened is not the one whose row was clicked.');
  await see(shown => !panelOpen(shown), 'The panel followed into the reviewer session.');
  await click('Panel fixture');
  await see(panelOpen, 'Back in the conversation the panel did not return.');
  result.rows = 'a click opens the session in a tab; the panel returns with the conversation';

  // 3. The report arrives: rendered, read from the session that holds it; the run's other sessions were deleted.
  release();
  await see(new RegExp(`AZPR ${review} · COMPLETE`), 'The panel does not show the review as COMPLETE.', 120000);
  // The conversation shows the table as Markdown source (| Severity | Summary |); the panel draws it as a grid.
  await see(/│ Severity\s+│ Summary/, 'The report\'s table is not rendered in the panel.');
  // The cells show the characters the runtime escaped for Azure DevOps as themselves, backticks included.
  await see(/F-1 — `invoice` drops the guard/, 'The summary cell does not show its text literally.');
  // The report waits in the session of the last stage, the severity rating: the one session the review keeps.
  // The other five (four reviewer sessions and the duplicate check) were deleted, and are counted.
  await see(/● complete +Severity rating \(report\) ses_/, 'The session that holds the report is not listed.');
  await see(/5 session\(s\) were deleted when their run ended\./, 'The panel does not say that the sessions of the reviewers and of the duplicate check were deleted.');
  assert.doesNotMatch(screen(), /● [a-z]+ +(?:Review \(|Duplicate check)/, 'A deleted session is still listed.');
  // No preview follows this review by itself (afterReview is none in this fixture), so the panel offers one, and
  // the findings to adjust before it; nothing can be posted before a preview was read. The review's next round, for
  // what is pushed after it, stands last.
  await see(/\[c\] Preview comments\s+\[a\] Adjust findings…\s+\[r\] Review new commits…/, 'After a review that no preview follows the panel does not offer one, the findings to adjust before it and the next round.');
  assert.doesNotMatch(screen(), /\[p\] Post \d+ comments?/);
  const receipt = (await inbox()).findLast(text => text.startsWith(`[AZPR ${review}] COMPLETE`));
  assert.doesNotMatch(receipt, /<azpr_report_data>/, 'With returnReport: receipt the report is only in its session; the panel read it there.');
  // The receipt states status, coverage and verification apart, and names every stage that ran: the four
  // reviewer sessions by their pass and shard, then the duplicate check and the rating, both with the first model.
  assert.equal(receipt.split('\n')[0], `[AZPR ${review}] COMPLETE; coverage complete, 6/6 file(s) in every pass; verification none`);
  assert.ok(receipt.includes(`\nWrap-up notice: cannot be wrapped up yet; round 1; commit ${HEAD.slice(0, 12)}. In the way: 4 high (F-1, F-2, F-4, F-5). Not in the way: 2 low (F-3, F-6). Fix what is in the way and push, then run /pr-review --since in this conversation.`), receipt.slice(0, 1600));
  assert.deepEqual(stageLines(receipt), [...REVIEWER_STAGES('COMPLETE'), `azpr-review-dedupe: COMPLETE; model=fixture/${FIRST}`, `azpr-review-rating: COMPLETE; model=fixture/${FIRST}`]);
  assert.match(receipt, /\nSession notice: 5 reviewer session\(s\) of this run were deleted when it ended; only a session that holds the report or draft is kept \(deletePrivateSessions\)\. debug\.enabled keeps them all\.\n/);
  const reportSession = /^- azpr-review-rating: COMPLETE; session=(ses_[A-Za-z0-9]+)/m.exec(receipt)[1];
  assert.ok(receipt.includes(`\nReport delivery: report queued to session=${reportSession}.\n`), 'The report is not queued to the session of the rating.');
  assert.match(screen(), new RegExp(`● complete +Severity rating \\(report\\) ${reportSession.slice(0, 12)}`), 'The row of the report session does not name that session.');
  result.report = 'rendered from the inbox of the session that holds it, the rating\'s; the five deleted sessions counted';

  // 3a. In a terminal of 132 columns the panel beside the conversation is 66 wide, narrower than the report's
  // table, whose summary in ledger.ts is long. The narrow column keeps its width, so "Severity" stays whole, and the
  // wide ones are narrowed (OpenTUI's balanced fitter; its default broke the word over two rows here).
  assert.equal(tmux('resize-window', '-t', 'azpr', '-x', '132', '-y', '46').status, 0);
  await steadyShot(shot => shot.width < 70 && /ctrl\+p\s+commands/.test(shot.dump) && scrolled(shot).some(line => /^│ Severity +│ Summary +│ Location +│$/.test(line)),
    'Beside the conversation at 132 columns the narrow column of the report\'s table did not keep its width.');
  assert.equal(tmux('resize-window', '-t', 'azpr', '-x', '170', '-y', '46').status, 0);
  await steadyShot(shot => shot.width > 80 && /ctrl\+p\s+commands/.test(shot.dump), 'Widened again, the panel did not go back beside the conversation.');
  result.table = 'at 132 columns the report\'s table keeps "Severity" whole and narrows the wide columns';

  // 4. A comment preview: its run opens the panel as well, and the preview replaces the report.
  await click('close');
  await see(shown => !panelOpen(shown), 'The panel did not close.');
  await command('pr-comment', 'Preview, adjust or publish review comments', '');
  const preview = (await see(/AZPR ([a-f0-9]{8}) · PREVIEW/, 'The preview did not open the panel.', 120000))[1];
  await see(new RegExp(`\\[AZPR ${preview}\\] PREVIEW; source review=${review}`), 'The panel does not name the preview it shows.');
  // The preview as it would be posted, rendered: its disclosure line comes first, and names the method of this
  // pipeline and the models of both passes (the conversation shows the model names in backticks, the panel draws
  // them as code, so only the panel has the line in these words).
  await see(wrapped(`AI-generated review; not human review or approval. Review method: findings checked by their reviewer against the source, no separate verification. Models: fixture/${FIRST}, fixture/${SECOND}`), 'The preview is not shown with its disclosure line.');
  // The levels are the rating's: the reviewers filed every finding as medium, and the finding the duplicate check
  // merged is not counted.
  await see(/high: 4 · medium: 0 · low: 2/, 'The preview\'s summary is not shown, or its levels are not those of the rating.');
  assert.equal(azure.state.threads.length, 0, 'A preview posts nothing.');
  // What the preview offers next, as the receipt names it, is listed in the panel: the summary and four comments
  // can be posted, and the findings adjusted. Nothing was adjusted yet, so there is nothing to undo.
  await see(/\[p\] Post 5 comments…\s+\[a\] Adjust findings…\s+\[r\] Review new commits…/, 'The panel does not list what the preview offers, posting first and the next round last.');
  assert.doesNotMatch(screen(), /\[u\] Reset adjustments/);
  // They are one row at the panel's foot: on the line of the host's status bar, under a line that is level with
  // the lower edge of the prompt, with the last row of the screen empty on both sides.
  const foot = screen().split('\n');
  const offered = foot.findIndex(line => /\[p\] Post 5 comments…/.test(line));
  assert.match(foot[offered], /ctrl\+p\s+commands\s+\[p\] Post 5 comments…/, 'The row is not level with the status bar.');
  assert.match(foot[offered - 1], /▀\s+─{40,}/, 'No line separates the row from the preview, level with the lower edge of the prompt.');
  assert.equal(foot.slice(offered + 1).join('').trim(), '', 'Something is drawn under the row.');
  result.preview = 'opens the panel and replaces the report; its next steps are listed';

  // 4b. The preview is longer than the panel, which shows a scroll bar: OpenTUI's own, in the panel's last column
  // over the content's right margin (no text moves for it), its track on the panel's ground and its thumb in the
  // colour of `close`, moving with the text. Thumb, track and wheel scroll the text and leave the keyboard with the
  // prompt (a word typed after each lands there); nothing a drag of the bar ends on is picked, and a drag that ends
  // on `close` or begins there leaves the panel open.
  const notices = (await inbox()).length;
  const [W, H] = paneSize();
  const top = await steadyShot(shot => shot.thumb.length > 0 && /Sessions \(click one to open it\)/.test(shot.dump), 'The preview, longer than the panel, has no scroll bar.');
  barDrawn(top, 'Beside the conversation');
  assert.equal(top.thumb[0], top.first, 'At the top of the preview the thumb does not begin at the top of the track.');
  // The thumb dragged half its way down: a part of the preview between its top and its end.
  await dragAt([W, top.thumb[0] + 1], [W, top.thumb[0] + 1 + Math.floor((top.foot - top.first - top.thumb.length) / 2)]);
  const middle = await steadyShot(shot => shot.thumb[0] > shot.first, 'The thumb dragged down did not move.');
  assert.ok(middle.thumb.at(-1) < middle.foot - 1, 'The thumb dragged half its way went to the end of the track.');
  assert.doesNotMatch(middle.dump, /Sessions \(click one to open it\)/, 'The text did not move with the thumb.');
  await promptKeeps('middle-held', 'A drag of the thumb gave the panel the keyboard.');
  // Dragged past the end of the track: the end of the preview, where the wheel moves nothing further.
  await dragAt([W, middle.thumb[0] + 1], [W, Math.min(H, middle.foot + 3)]);
  const end = await steadyShot(shot => shot.thumb.at(-1) === shot.foot - 1, 'The thumb dragged past the end of the track did not reach it.');
  assert.notDeepEqual(scrolled(end), scrolled(middle), 'The text did not go on to the end with the thumb.');
  await promptKeeps('bottom-held', 'A drag of the thumb past the track gave the panel the keyboard.');
  const [overText, overRow] = [W - Math.floor(top.width / 2), Math.floor((top.first + top.foot) / 2) + 1];
  mouse(65, overText, overRow);
  await promptKeeps('wheel-held', 'A notch of the wheel at the end of the preview gave the panel the keyboard.');
  assert.deepEqual(scrolled(panelShot()), scrolled(end), 'At the end of the preview a notch of the wheel moved the text.');
  // A notch of the wheel moves the text three rows, over the text and over the bar, up and down, where the text
  // could go farther: from the end, up over the text, up over the bar, and down over the bar.
  mouse(64, overText, overRow);
  const up = await steadyShot(shot => scrolled(shot).join('\n') !== scrolled(end).join('\n'), 'A notch of the wheel up did not move the text.');
  assert.equal(shiftOf(end, up), -3, 'A notch of the wheel up did not move the text three rows.');
  mouse(64, W, overRow);
  const higher = await steadyShot(shot => scrolled(shot).join('\n') !== scrolled(up).join('\n'), 'A notch of the wheel up over the bar did not move the text.');
  assert.equal(shiftOf(up, higher), -3, 'A notch of the wheel up over the bar did not move the text three rows.');
  mouse(65, W, overRow);
  const down = await steadyShot(shot => scrolled(shot).join('\n') !== scrolled(higher).join('\n'), 'A notch of the wheel down over the bar did not move the text.');
  assert.equal(shiftOf(higher, down), 3, 'A notch of the wheel down over the bar did not move the text three rows.');
  assert.deepEqual(scrolled(down), scrolled(up), 'Three rows down over the bar are not where three rows up had been.');
  await promptKeeps('wheel-moved', 'The wheel gave the panel the keyboard.');
  // A press on the first row of the track, from near the end: the top of the preview.
  assert.ok(!down.thumb.includes(down.first), 'Near the end of the preview the thumb covers the first row of the track.');
  mouse(0, W, down.first + 1); mouse(0, W, down.first + 1, 'm');
  const back = await steadyShot(shot => shot.thumb[0] === shot.first, 'A press on the first row of the track did not go to the top.');
  assert.deepEqual(scrolled(back), scrolled(top), 'A press on the first row of the track did not show the top of the preview.');
  await promptKeeps('left-bend', 'A press on the track gave the panel the keyboard.');
  // The thumb dragged from the top onto a step and let go there: the text scrolls, and the step is not picked.
  const post = await spot('Post 5 comments…');
  await dragAt([W, back.thumb[0] + 1], post);
  await steadyShot(shot => shot.thumb.at(-1) === shot.foot - 1, 'The thumb dragged onto a step did not scroll the text.');
  await quiet('thumb-on-a-step', 'The thumb let go on a step picked that step.');
  // A press on that step whose release was lost before the pointer moved, which OpenTUI leaves in place (it makes a
  // release up only for a gesture that moved), and then the thumb dragged from the top onto that step: the press
  // on the bar ended the step's.
  mouse(0, W, back.first + 1); mouse(0, W, back.first + 1, 'm');
  const again = await steadyShot(shot => shot.thumb[0] === shot.first, 'A press on the first row of the track did not go to the top again.');
  mouse(0, ...post);
  await sleep(200);
  await dragAt([W, again.thumb[0] + 1], post);
  const atEnd = await steadyShot(shot => shot.thumb.at(-1) === shot.foot - 1, 'The thumb dragged onto a step did not scroll the text.');
  await quiet('lost-then-thumb', 'The thumb let go on a step whose press was lost picked that step.');
  // The thumb dragged from the end onto `close`, a step dragged onto `close`, and `close` pressed and dragged off:
  // the text goes to the top with the thumb, and the panel stays open.
  await dragAt([W, atEnd.thumb[0] + 1], [W - 4, atEnd.header + 1]);
  await sleep(1000);
  assert.ok(panelOpen(screen()), 'The thumb let go on "close" closed the panel.');
  await steadyShot(shot => shot.thumb[0] === shot.first, 'The thumb dragged onto "close" did not scroll the text to the top.');
  await dragInPanel('Adjust findings…', 'close');
  await dragInPanel('close', 'Sessions (click one to open it)');
  await quiet('close-dragged', 'A drag that ended on "close" opened a list or a question.');
  assert.ok(panelOpen(screen()), 'A drag that ended on "close", or began there, closed the panel.');
  // The text keeps its width: a line of the preview reaches the column before the right margin, where the bar is
  // drawn over the margin's second column.
  assert.ok([top, middle, end].some(shot => shot.area.some(index => shot.rows[index].at(-3).ch !== ' ')), 'No line of the preview reaches the column before the margin: the bar took a column from the text.');
  assert.equal((await inbox()).length, notices, 'A gesture of the scroll bar, or between the panel\'s parts, sent a command.');
  assert.equal(azure.state.threads.length, 0);
  result.scrollBar = 'shown for the long preview and not while the content fits, in the last column over the margin, the track on the panel\'s ground and the thumb in the colour of close, moving with the text; thumb, track and wheel (three rows a notch, over the text and the bar) scroll without taking the keyboard; a drag of the bar picks no step it ends on (also one whose press was lost) and does not close the panel; drags between rows, from a step to a row or to close, and from close open and close nothing';

  // 5. Keyboard: the panel scrolls and closes with Escape once it has the keyboard.
  // A click inside the panel gives it the keyboard. Its header stays while the content scrolls.
  await click('Sessions (click one to open it)');
  key('PageDown');
  await see(shown => panelOpen(shown) && !/Sessions \(click one to open it\)/.test(shown), 'PageDown did not scroll the panel.');
  key('Home');
  await see(/Sessions \(click one to open it\)/, 'Home did not scroll the panel back to its top.');
  await escape();
  await see(shown => !panelOpen(shown), 'Escape did not close the panel that had the keyboard.');
  result.keyboard = 'PageDown, Home and Escape in the panel';

  // 6. /pr-panel shows and hides it. It is the panel's only command: sessions are opened from its rows or with
  // OpenCode's own session list, and whether it opens by itself is the setting terminalPanel.
  await command('pr-panel', 'The sessions of the review in this conversation');
  await see(panelOpen, '/pr-panel did not show the panel.');
  // The prompt keeps the keyboard, so the same command hides it again; q closes a panel that was given the keyboard.
  await command('pr-panel', 'The sessions of the review in this conversation');
  await see(shown => !panelOpen(shown), '/pr-panel did not hide the panel.');
  await command('pr-panel', 'The sessions of the review in this conversation');
  await click('Sessions (click one to open it)');
  key('q');
  await see(shown => !panelOpen(shown), 'q did not close the panel that had the keyboard.');
  assert.doesNotMatch(await suggested('/pr-p', 'The sessions of the review in this conversation'), /pr-panel-auto/, 'The panel has one command.');
  assert.doesNotMatch(await suggested('/pr-s', 'pr-stop'), /pr-sessions/, 'The panel has one command.');
  // --show answers at once with the saved preview, and with the default setting that opens the panel again.
  await command('pr-comment', 'Preview, adjust or publish review comments', '--show');
  await see(panelOpen, 'With terminalPanel: auto a preview shown again did not open the panel.');
  // A saved preview shown again is about its review: the review's status, with the preview as the document.
  await see(new RegExp(`AZPR ${review} · COMPLETE`), 'The saved preview is not shown under its review.');
  await see(new RegExp(`\\[AZPR\\] Saved preview of review ${review}`), 'The saved preview is not named.');
  // With the default setting only a notice that offers a next step carries metadata, and only that offer: the
  // start of a run (it can be stopped), the receipt of the review (no preview follows it by itself here), each
  // preview, and the saved preview shown again.
  for (const item of await queued()) {
    const offers = /^\[AZPR [a-f0-9]{8}\] (?:STARTED \/pr-|PREVIEW;|COMPLETE; coverage complete, 6\/6 file\(s\) in every pass; verification none\n)|^\[AZPR\] Saved preview /.test(item.payload?.text ?? '');
    assert.deepEqual(Object.keys(item.payload?.metadata?.azpr ?? {}), offers ? ['next'] : [], (item.payload?.text ?? '').slice(0, 60));
    assert.equal(item.payload?.metadata === undefined, !offers);
  }
  await click('close');
  await see(shown => !panelOpen(shown), 'The panel did not close.');
  result.commands = '/pr-panel shows and hides and is the only command of the panel';

  // 7. A terminal too narrow for two panes: the panel does not take the screen unasked.
  assert.equal(tmux('resize-window', '-t', 'azpr', '-x', '100', '-y', '40').status, 0);
  await sleep(1000);
  await command('pr-comment', 'Preview, adjust or publish review comments', '--show');
  await see(/AZPR: report or preview ready\. \/pr-panel shows it\./, 'In a narrow terminal the panel did not announce itself instead of opening.');
  assert.match(screen(), /ctrl\+p\s+commands/, 'The conversation is still on the screen.');
  await command('pr-panel', 'The sessions of the review in this conversation');
  await see(shown => panelOpen(shown) && !/ctrl\+p\s+commands/.test(shown), 'Asked for, the panel did not take the narrow screen.');
  // Full screen the host draws the panel on its base background, and the track is drawn on that. The wheel scrolls
  // the text there too, and the panel keeps its keys (Escape below).
  const full = await steadyShot(shot => shot.thumb.length > 0, 'The preview shown full screen has no scroll bar.');
  barDrawn(full, 'Full screen');
  mouse(65, Math.floor(paneSize()[0] / 2), Math.floor((full.first + full.foot) / 2) + 1);
  const wheeled = await steadyShot(shot => scrolled(shot).join('\n') !== scrolled(full).join('\n'), 'A notch of the wheel did not move the text full screen.');
  assert.equal(shiftOf(full, wheeled), 3, 'A notch of the wheel did not move the text three rows full screen.');
  // The same panel, widened and narrowed again: the track follows the ground the host draws it on.
  assert.equal(tmux('resize-window', '-t', 'azpr', '-x', '170', '-y', '46').status, 0);
  barDrawn(await steadyShot(shot => shot.thumb.length > 0 && /ctrl\+p\s+commands/.test(shot.dump), 'Widened, the panel did not go beside the conversation.'), 'Widened beside the conversation');
  assert.equal(tmux('resize-window', '-t', 'azpr', '-x', '100', '-y', '40').status, 0);
  barDrawn(await steadyShot(shot => shot.thumb.length > 0 && !/ctrl\+p\s+commands/.test(shot.dump), 'Narrowed again, the panel did not take the screen.'), 'Narrowed to full screen again');
  await escape();
  await see(/ctrl\+p\s+commands/, 'Escape did not give the narrow screen back.');
  result.narrow = 'announces itself instead of taking the screen; opens when asked';

  // 8. terminalPanel: manual. Settings are read when AZPR loads, so the host is restarted with the changed file; the
  // conversation, its notices and the saved review are still there.
  await closeTerminal();
  await stopServer();
  await writeFile(settingsFile, JSON.stringify({ ...completed, terminalPanel: 'manual' }, null, 2) + '\n', { mode: 0o600 });
  url = await serve();
  assert.deepEqual((await loaded())?.features, { server: true, tui: true });
  await openTerminal(170, 46);
  const before = (await queued()).length;
  // A comment run that starts and the preview it returns, then the saved preview shown again: none opens the panel.
  await command('pr-comment', 'Preview, adjust or publish review comments', '');
  for (let attempt = 0; attempt < 600 && !(await inbox()).slice(before).some(text => /^\[AZPR [a-f0-9]{8}\] PREVIEW/.test(text)); attempt++) await sleep(200);
  await command('pr-comment', 'Preview, adjust or publish review comments', '--show');
  for (let attempt = 0; attempt < 150 && !(await inbox()).at(-1)?.startsWith('[AZPR] Saved preview of review'); attempt++) await sleep(200);
  const marked = (await queued()).slice(before);
  assert.deepEqual(marked.map(item => /^\[AZPR(?: [a-f0-9]{8})?\] ?(Saved preview|[A-Z_]+)/.exec(item.payload.text)?.[1]).filter(kind => kind !== 'PROGRESS'), ['STARTED', 'PREVIEW', 'Saved preview']);
  assert.ok(marked.every(item => item.payload.metadata?.azpr?.panel === 'manual'), 'With terminalPanel: manual every notice says so, where the panel reads it.');
  await sleep(1500);
  assert.ok(!panelOpen(screen()), 'With terminalPanel: manual a run that starts and a preview that arrives leave the panel closed.');
  assert.doesNotMatch(screen(), /AZPR: report or preview ready/, 'Nor does it announce itself.');
  assert.equal(azure.state.threads.length, 0, 'A preview posts nothing.');
  // Asked for, it opens as always, with the newest preview.
  await command('pr-panel', 'The sessions of the review in this conversation');
  await see(panelOpen, 'With terminalPanel: manual /pr-panel did not show the panel.');
  await see(new RegExp(`\\[AZPR\\] Saved preview of review ${review}`), 'The panel opened by hand does not show the saved preview.');
  result.manual = 'terminalPanel: manual reaches the panel with the notices; it opens only with /pr-panel';

  // 9. A TUI that starts in the session holding the report, with the conversation neither on screen nor in a tab:
  // the host has the notices of no session but the one on screen, so the panel reads the conversation's from the
  // server, here after they were delivered. A command typed in that session is answered there, and the panel
  // shows it.
  const kept = (await api('/api/session')).data.filter(session => session.metadata?.azpr?.conversation === origin);
  assert.deepEqual(kept.map(session => [session.metadata.azpr.role, session.id]), [['azpr-review-rating', reportSession]], 'The review keeps the session that holds its report: the one of the last stage, the rating.');
  await closeTerminal();
  // A person talks to the conversation's own model: every notice that waited in its inbox is delivered, so the
  // inbox is empty and what AZPR told the conversation is among its messages. The notices are steered, so the
  // host hands them to that model together with the prompt, in one request (it would give each queued notice a
  // turn of its own); only this prompt of the fixture's makes the conversation's model run at all.
  const asked = requests.length;
  assert.ok(requests.every(request => request.model !== 'chat'), 'Until here the conversation\'s own model was never asked.');
  await api(`/api/session/${origin}/prompt`, { text: 'Thanks. Anything else?' });
  await api(`/api/experimental/session/${origin}/wait`, {});
  const turns = requests.slice(asked);
  assert.ok(turns.every(request => request.model === 'chat' && request.sessionID === origin), 'Only the conversation\'s own model ran, in the conversation.');
  assert.equal(turns.length, 1, 'The prompt and every notice that waited reached the conversation\'s model in one request.');
  assert.deepEqual(await inbox(), [], 'The notices were delivered: none waits in the conversation\'s inbox.');
  const told = (await api(`/api/session/${origin}/context`)).data.filter(message => message.type === 'synthetic').length;
  assert.ok(told >= 10, 'They are among the conversation\'s messages.');
  // The host keeps what it holds of a session in a tab, and the conversation was left in one: no tabs here.
  const uiSettings = join(dirs.config, 'cli.json');
  await writeFile(uiSettings, JSON.stringify({ tabs: { enabled: false } }));
  await openTerminal(170, 46, kept[0].id);
  await command('pr-panel', 'The sessions of the review in this conversation');
  // The last thing the conversation was told is the saved preview shown again in step 8, which is about the review.
  await see(new RegExp(`AZPR ${review} · COMPLETE`), 'In the report session the panel does not show what the conversation was told last.');
  await see(new RegExp(`\\[AZPR\\] Saved preview of review ${review}`), 'It does not show the document read from the conversation\'s notices.');
  await see(/● complete +Severity rating \(report\) ses_/, 'The session on screen is not listed as the one holding the report.');
  // More happens in the conversation, by another client of the server: a check, whose notices only the host's events
  // tell of here. The panel follows it, also once the host has dropped what it held of that conversation, as it does
  // when a session is created. (Nothing on the screen says that it did, so this waits a moment, and could miss a panel
  // that falls back on a slow machine; the view's unit test needs no clock.) Then the saved preview again.
  const elsewhere = (name, text) => api(`/api/session/${origin}/command`, { name, text, delivery: 'steer' });
  await elsewhere('pr-check', PR_URL);
  const checkRun = (await see(/AZPR ([a-f0-9]{8}) · READY/, 'In the report session the panel does not follow what happens in the conversation.'))[1];
  await api('/api/session', { title: 'Another conversation', location: { directory: dirs.work } });
  await sleep(2000);
  assert.match(screen(), new RegExp(`AZPR ${checkRun} · READY`), 'The panel went back to what the conversation was told before.');
  await elsewhere('pr-comment', `${review} --show`);
  await see(new RegExp(`AZPR ${review} · COMPLETE`), 'The panel does not follow the preview shown again in the conversation.');
  const toldElsewhere = await inbox();
  assert.deepEqual(toldElsewhere.map(text => /^\[AZPR(?: [a-f0-9]{8})?\] ?(Saved preview|[A-Z_]+)/.exec(text)?.[1]), ['STARTED', 'READY', 'Saved preview']);
  const own = async () => (await api(`/api/session/${kept[0].id}/inbox`)).data.map(item => item.payload?.text ?? '');
  // A comment run typed here: its notices arrive in this session, and the panel follows them.
  await command('pr-comment', 'Preview, adjust or publish review comments', '');
  const typedHere = (await see(/AZPR ([a-f0-9]{8}) · PREVIEW/, 'The panel does not show the comment run typed in the review\'s own session.', 120000))[1];
  await see(new RegExp(`\\[AZPR ${typedHere}\\] PREVIEW; source review=${review}`), 'The panel does not name the preview planned from this session.');
  assert.ok((await own()).some(text => text.startsWith(`[AZPR ${typedHere}] PREVIEW; source review=${review}`)), 'The runtime answered in the session the command was typed in.');
  assert.deepEqual(await inbox(), toldElsewhere, 'Nothing more was told to the conversation.');
  assert.equal((await api(`/api/session/${origin}/context`)).data.filter(message => message.type === 'synthetic').length, told);
  assert.equal(azure.state.threads.length, 0, 'A preview posts nothing.');
  result.ownSession = 'started in the report session, without tabs: the conversation\'s run is read from the server, and what happens there afterwards is followed; a command typed there is shown';

  // 10. What the preview offers is picked instead of typed. The panel is read to its end first, and the prompt
  // has the keyboard, as it has for a person who reads with the mouse: a key of the panel is a letter there.
  await see(/\[p\] Post 5 comments…\s+\[a\] Adjust findings…/, 'The panel does not list what the preview offers next.');
  // The review's next round is not among them: a review command is refused in one of AZPR's own sessions.
  assert.doesNotMatch(screen(), /Review new commits…/, 'The next round is offered in a session where its command would be refused.');
  await click('Sessions (click one to open it)');
  key('End');
  await see(shown => panelOpen(shown) && !/Sessions \(click one to open it\)/.test(shown) && /\[a\] Adjust findings…/.test(shown), 'The row did not stay in its place while the preview scrolled to its end.');
  key('C-x'); key('Left');
  type('p');
  await see(/┃\s+p\s/, 'The prompt did not get the keyboard back.');
  assert.doesNotMatch(screen(), /Post these comments on the pull request\?/, 'A key of the panel acted while the prompt had the keyboard.');
  key('C-u');
  // A click on one of them opens the list of findings: the findings come first, and nothing is to apply yet.
  await click('Adjust findings…');
  await see(/Adjust the findings before posting/, 'A click did not open the list of findings.');
  assert.doesNotMatch(screen(), /Apply, and plan the preview|apply ctrl\+s/, 'Something is to apply before anything was changed.');
  // An ID typed in full lists that finding alone, with its level. The host's own search would also list the finding
  // in refund.ts, whose words hold a "1" (past the width the row shows), so one frame must show F-1 and no other
  // finding.
  assert.match(screen(), /F-3 — `refund` drops the guard/, 'The list does not show the finding in refund.ts.');
  type('F-1');
  // One frame shows F-1 with its level, no other finding, and no heading above F-1: the host draws a list with a
  // search of its own flat. (The conversation beside the list shows the preview's headings: a finding's ID and its path.)
  await see(shown => /F-1 — `invoice` drops the guard\b[^\n]* high\b/.test(shown) && !/F-\d+ — `(?!invoice`|\/)/.test(shown) && !/Findings[^\n]*\n[^\n]*F-1 — /.test(shown),
    'Typing the ID did not list that finding alone, with its level and without a heading: the list was not searched by AZPR\'s own search.');
  key('Enter');
  await see(/F-1: how is it published\?/, 'Picking a finding did not ask what happens to it.');
  // The level the review gave it is the rating's: its reviewer filed it as medium.
  await see(/As high +The level the review gave it/, 'The review\'s own level is not marked, or it is not the level the rating set.');
  type('Leave');
  await sleep(400);
  key('Enter');
  // The list is back: its last row applies the change and says what changes, and so does the foot of the dialog,
  // which stays in view however long the list is. A click there applies it.
  await see(/Apply, and plan the preview again/, 'The list did not come back with the row that applies the change.');
  await see(/F-1 left out/, 'The row that applies the change does not say what changes.');
  await click('apply ctrl+s');
  const adjustedRun = (await see(shown => { const match = /AZPR ([a-f0-9]{8}) · PREVIEW/.exec(shown); return match && match[1] !== typedHere && match; }, 'The adjustment picked in the panel did not plan a new preview.', 120000))[1];
  // The preview that was planned again is shown from its beginning, though the one before it was read to its end.
  await see(/Sessions \(click one to open it\)/, 'The new preview is not shown from its beginning.');
  await see(/Excluded from publication: F-1/, 'The new preview does not say what a person left out.');
  await see(/high: 3 · medium: 0 · low: 2/, 'The new preview still counts the finding that was left out.');
  await see(/\[p\] Post 4 comments…\s+\[a\] Adjust findings…\s+\[u\] Reset adjustments…/, 'The row does not count what is left, or does not offer to reset the adjustment.');
  assert.ok((await own()).some(text => text.startsWith(`[AZPR ${adjustedRun}] PREVIEW; source review=${review}`) && /Adjusted by a person: excluded F-1\./.test(text)), 'The runtime took the command as a typed one, in the session on screen.');
  assert.equal(azure.state.threads.length, 0, 'An adjustment posts nothing.');
  // The clicks were buttons pressed: the prompt still has the keyboard.
  type('still-with-the-prompt');
  await see(/┃\s+still-with-the-prompt/, 'A click on the row took the keyboard from the prompt.');
  key('C-u');
  // Text is selected with the mouse, from the preview down to the row, and let go over a step. The release ends
  // the selection and is no click: a click there would have opened the step's question.
  const toldBefore = (await own()).length;
  await dragInPanel('PR Review Summary', 'Reset adjustments…');
  await quiet('selected-onto-a-step', 'The end of a selection over a step picked that step.');
  assert.equal((await own()).length, toldBefore, 'The end of a selection over a step sent that step\'s command.');
  assert.match(screen(), new RegExp(`AZPR ${adjustedRun} · PREVIEW`), 'The end of a selection over a step changed what the panel shows.');
  // The button is pressed on that step and let go after the pointer has left it, as a person does who thinks
  // better of it. OpenTUI sends that release to the step that was pressed: it is not picked either.
  await dragInPanel('Reset adjustments…', 'Sessions (click one to open it)');
  await quiet('step-left-again', 'A step that was pressed and then left was picked.');
  assert.equal((await own()).length, toldBefore, 'A step that was pressed and then left sent its command.');
  assert.match(screen(), new RegExp(`AZPR ${adjustedRun} · PREVIEW`), 'A step that was pressed and then left changed what the panel shows.');
  // The thumb of the scroll bar dragged from the top onto that step: the text scrolls, and the step is not picked. A
  // press on the first row of the track goes to the top, before and after.
  const [barColumn] = paneSize();
  const first = panelShot().first;
  mouse(0, barColumn, first + 1); mouse(0, barColumn, first + 1, 'm');
  const atTop = await steadyShot(shot => shot.thumb[0] === shot.first, 'A press on the first row of the track did not go to the top.');
  await dragAt([barColumn, atTop.thumb[0] + 1], await spot('Reset adjustments…'));
  await quiet('thumb-on-the-reset', 'The thumb let go on a step picked that step.');
  assert.equal((await own()).length, toldBefore, 'The thumb let go on a step sent that step\'s command.');
  await steadyShot(shot => shot.thumb.at(-1) === shot.foot - 1, 'The thumb dragged onto a step did not scroll the text.');
  mouse(0, barColumn, first + 1); mouse(0, barColumn, first + 1, 'm');
  await steadyShot(shot => shot.thumb[0] === shot.first && /Sessions \(click one to open it\)/.test(shot.dump), 'A press on the first row of the track did not go back to the top.');
  // The button is pressed on that step, moved on it and never let go: the pointer left the terminal there, and
  // the release was lost. OpenTUI 0.9 (OpenCode 2.4.0 and later) ends such a gesture at the next press of the
  // button, wherever that is, with a release it makes up for the step that was pressed, at the place of the
  // last movement. It comes more than a moment after that movement, so it picks nothing. (An earlier OpenTUI
  // sends the step the next press and its release, which is not on the step.)
  // The panel measures the moment where it handles the two events, so the wait is counted from when the terminal
  // UI is seen to have handled the movement, and the result is looked at once it has handled the press, with the
  // button still down: a question that opened by mistake would be closed by the release that follows, beside it.
  await pressAndHold('Reset adjustments…');
  await handled('held-on-the-step');
  await sleep(2500);
  const onText = await spot('Sessions (click one to open it)');
  mouse(0, ...onText);
  await quiet('pressed-somewhere-else', 'A release the host made up for a step that was pressed long before picked that step.');
  mouse(0, ...onText, 'm');
  await handled('let-go-somewhere-else');
  assert.equal((await own()).length, toldBefore, 'A release the host made up for a step sent that step\'s command.');
  assert.match(screen(), new RegExp(`AZPR ${adjustedRun} · PREVIEW`), 'A release the host made up changed what the panel shows.');
  // With the keyboard, the panel's keys do the same: `a` opens the list, and the key at its foot applies.
  await click('Sessions (click one to open it)');
  key('a');
  await see(/Adjust the findings before posting/, 'The key did not open the list of findings.');
  type('F-2');
  await sleep(400);
  key('Enter');
  await see(/F-2: how is it published\?/, 'Picking the second finding did not ask what happens to it.');
  type('Leave');
  await sleep(400);
  key('Enter');
  await see(/apply ctrl\+s/, 'The foot of the list does not offer to apply the change.');
  key('C-s');
  const secondRun = (await see(shown => { const match = /AZPR ([a-f0-9]{8}) · PREVIEW/.exec(shown); return match && match[1] !== adjustedRun && match[1] !== typedHere && match; }, 'The key at the foot of the list did not apply the adjustment.', 120000))[1];
  await see(/Excluded from publication: F-1, F-2/, 'The second adjustment did not keep the first.');
  await see(/\[p\] Post 3 comments…/, 'The row does not count what is left after the second adjustment.');
  assert.ok((await own()).some(text => text.startsWith(`[AZPR ${secondRun}] PREVIEW; source review=${review}`)), 'The second adjustment has no receipt in the session on screen.');
  assert.equal(azure.state.threads.length, 0, 'An adjustment posts nothing.');
  // No command but the ones that were picked reached the server from this session, whenever one sent in error
  // would have arrived: the previews planned here are the three that were asked for, in their order.
  assert.deepEqual((await own()).flatMap(text => { const run = /^\[AZPR ([a-f0-9]{8})\] PREVIEW;/.exec(text); return run ? [run[1]] : []; }), [typedHere, adjustedRun, secondRun],
    'A step that nobody picked started a run in this session.');
  // Posting asks first, with "no" first: Enter alone posts nothing. The key works while the panel has the keyboard.
  await click('Sessions (click one to open it)');
  key('p');
  await see(/Post these comments on the pull request\?/, 'The key did not ask before posting.');
  await see(/No, post nothing/, 'Declining is not offered.');
  key('Enter');
  await see(shown => !/Post these comments on the pull request\?/.test(shown), 'The question did not close.');
  await sleep(1500);
  assert.equal(azure.state.threads.length, 0, 'Declined: nothing was posted.');
  await click('Sessions (click one to open it)');
  key('p');
  await see(/Post these comments on the pull request\?/, 'The key did not ask again.');
  type('Yes');
  await sleep(400);
  key('Enter');
  const postedRun = (await see(shown => { const match = /AZPR ([a-f0-9]{8}) · ([A-Z_]+)/.exec(shown); return match && match[1] !== secondRun && match[2] !== 'RUNNING' && match; }, 'Posting picked in the panel did not end with a receipt.', 120000));
  assert.equal(postedRun[2], 'POSTED', `The publication ended as ${postedRun[2]}.`);
  assert.equal(azure.state.threads.length, 3, 'The summary and the two comments that were not left out are on the PR.');
  await see(shown => !/\[p\] Post \d+ comments?…/.test(shown), 'After posting the panel still offers the preview\'s steps.');
  // `close` acts on a release alone, like a session's row, so it keeps the same watch: pressed, moved on and never
  // let go, it does not close the panel at a press somewhere else. That press is on text that can be selected (the
  // panel's own status), and it is the last thing done in this terminal: an OpenTUI before 0.9 keeps such a
  // gesture for the next press on what cannot be selected.
  await pressAndHold('close');
  await handled('held-on-close');
  await sleep(2500);
  await click(`AZPR ${postedRun[1]} · POSTED`);
  await handled('pressed-on-the-status');
  await sleep(2000);
  assert.ok(panelOpen(screen()), 'A release the host made up for "close" closed the panel.');
  result.rows = `${result.rows}; after a preview its next steps are one row at the panel's foot: findings left out from their list (applied with a click and with the key at its foot) and the comments posted without typing; a click leaves the keyboard with the prompt`;

  // 11. A review made with --since, started in the conversation with the panel's step after a push that changed no
  // file of the PR. No reviewer runs: the one session checks the earlier review's findings, all still there, and holds
  // the report. The panel lists that session (the one the earlier review keeps is that review's) and shows the report,
  // which opens with the round, what became of those findings and what is in the way. The earlier review was adjusted
  // in step 10, and the review that builds on it carries those adjustments: its foot offers a preview, the findings to
  // adjust, the reset of what was adjusted and the next round, and nothing to post. A terminal of its own: the one
  // above ended with a press that was never let go.
  await closeTerminal();
  await rm(uiSettings);
  const reviewedHead = azure.state.head, pushedHead = 'd'.repeat(40);
  // (Another plugin tells the conversation so much first that the numbers of its messages gain a digit before AZPR's
  // next notices, for step 12.)
  for (let note = 1; note <= 40; note++) await api(`/api/session/${origin}/synthetic`, { text: `Note ${note} of another plugin.`, resume: false });
  await openTerminal(170, 46);
  const sessionsBeforeSince = (await api('/api/session')).data.map(session => session.id).sort();
  // terminalPanel is manual since step 8: the panel opens when it is asked for. The last thing this conversation was
  // told is the saved preview shown again in step 8, which offers the next round of its review.
  await command('pr-panel', 'The sessions of the review in this conversation');
  await see(/\[r\] Review new commits…/, 'In the conversation the saved preview does not offer the next round.');
  // It asks first, with "no" first: Enter alone reviews nothing.
  const toldInOrigin = (await inbox()).length;
  await clickOpened('Review new commits…');
  await see(/Review what was pushed to PR #321\?/, 'A click on the step did not ask before a review.');
  await see(/No, not now\s+If your fixes are not pushed yet/, 'Declining is not the first row, or does not say when to take it.');
  await see(/Yes, review it\s+No comments are prepared or posted/, 'The question does not say what becomes of the comments, which is this review\'s setting (afterReview: none).');
  key('Enter');
  await see(shown => !/Review what was pushed to PR #321\?/.test(shown), 'The question did not close.');
  await sleep(1500);
  assert.equal((await inbox()).length, toldInOrigin, 'Declined: nothing was sent.');

  // 11a. Picked before anything was pushed: the run reviews nothing, says so in its receipt, asks no model and creates
  // no session. The panel is then about what it showed before that run, the preview with its steps, and says under its
  // header which run ended without a report. That stays there while the text scrolls.
  const nothingToReview = async (told, against, head, sessionID = origin) => {
    let ended;
    const receipts = async () => (await api(`/api/session/${sessionID}/inbox`)).data.map(item => item.payload?.text ?? '').slice(told);
    for (let attempt = 0; attempt < 300 && !ended; attempt++) { await sleep(200); ended = (await receipts()).find(text => /^\[AZPR [a-f0-9]{8}\] (?!STARTED|PROGRESS)[A-Z_]+(?:;|\n|$)/.test(text)); }
    assert.ok(ended?.includes(`--since reviewed nothing: nothing changed since review ${against} (the PR is still at ${head.slice(0, 12)})`), `The step did not end with the receipt of a run that reviewed nothing: ${ended?.slice(0, 600)}`);
    return /^\[AZPR ([a-f0-9]{8})\] INCOMPLETE; verification none\n/.exec(ended)[1];
  };
  const passedOver = run => wrapped(`Run ${run} ended without a report (INCOMPLETE): see its receipt. Below is what was here before.`);
  const headed = (shot, run) => new RegExp(`AZPR ${run} · COMPLETE +close`).test(shot.dump);
  const previewShot = await steadyShot(shot => headed(shot, review) && /\[p\] Post \d+ comments…/.test(shot.dump), 'The panel does not show the saved preview with its steps.');
  const posting = /\[p\] Post \d+ comments…/.exec(previewShot.dump)[0], threadsThen = azure.state.threads.length, requestsThen = requests.length;
  await click('Review new commits…');
  await see(/Review what was pushed to PR #321\?/, 'The step did not ask before a review.');
  type('Yes');
  await sleep(400);
  key('Enter');
  const tooEarly = await nothingToReview(toldInOrigin, review, reviewedHead);
  await see(passedOver(tooEarly), 'The panel does not say that the run ended without a report.');
  const againShot = await steadyShot(shot => headed(shot, review) && ['[a] Adjust findings…', '[r] Review new commits…', posting].every(step => shot.dump.includes(step)), 'The preview did not come back under its own run and status, with its steps.');
  // The line takes rows from the text, which begins as it began before.
  const text = shot => scrolled(shot).filter(Boolean);
  assert.ok(text(againShot).length > 5 && text(againShot).every((line, index) => line === text(previewShot)[index]), `The preview that came back is not the one that was there:\n${text(againShot).join('\n')}\n--- before:\n${text(previewShot).join('\n')}`);
  await click('Sessions (click one to open it)');
  key('End');
  await steadyShot(shot => headed(shot, review) && shot.dump.includes(posting) && scrolled(shot).join('\n') !== scrolled(againShot).join('\n') && passedOver(tooEarly).test(screen()), 'The line about the last run did not stay in place while the text scrolled.');
  key('Home');
  await see(/Sessions \(click one to open it\)/, 'The text did not scroll back to its beginning.');
  // A step that is back does what it did. Posting asks, with "no" first: Enter alone sends nothing. Confirmed, the
  // command carries the word of the preview on screen, and step 10 adjusted that review from its own session: the
  // runtime refuses it, which a toast says, and posts nothing.
  const refusal = wrapped('/pr-comment was not started:');
  const posts = async () => { await click('Sessions (click one to open it)'); key('p'); await see(/Post these comments on the pull request\?/, 'A step that came back did not ask before posting.'); };
  const questionClosed = () => see(shown => !/Post these comments on the pull request\?/.test(shown), 'The question did not close.');
  await posts();
  key('Enter');
  await questionClosed();
  await sleep(1500);
  assert.doesNotMatch(screen(), refusal, 'Enter alone sent the command that posts.');
  await posts();
  type('Yes');
  await sleep(400);
  key('Enter');
  await questionClosed();
  await see(refusal, 'The comments of a preview that is no longer current were not refused.');
  await see(shown => !refusal.test(shown), 'The toast did not go away.', 30000);
  assert.deepEqual([azure.state.threads.length, requests.length, (await api('/api/session')).data.map(session => session.id).sort()], [threadsThen, requestsThen, sessionsBeforeSince], 'A review with nothing pushed posted something, asked a model or created a session.');

  // Now something is pushed.
  azure.push({ head: pushedHead });
  const beforeSince = requests.length, toldBeforeSince = (await inbox()).length;
  await click('Sessions (click one to open it)');
  key('r');
  await see(/Review what was pushed to PR #321\?/, 'The key did not ask before a review.');
  type('Yes');
  await sleep(400);
  key('Enter');
  // The run's receipt, found by its start notice, which says what a run with the flag does.
  const sinceEnd = async () => {
    const texts = (await inbox()).slice(toldBeforeSince), started = texts.findLast(text => /\] STARTED \/pr-review \(/.test(text) && text.includes(' It reviews what changed since the latest saved review of PR #321 (repository) '));
    const run = started && /^\[AZPR ([a-f0-9]{8})\]/.exec(started)[1];
    return run && texts.find(text => new RegExp(`^\\[AZPR ${run}\\] (?!STARTED|PROGRESS)[A-Z_]+(?:;|\\n|$)`).test(text));
  };
  let sinceReceipt;
  for (let attempt = 0; attempt < 300 && !(sinceReceipt = await sinceEnd()); attempt++) await sleep(200);
  assert.ok(sinceReceipt, 'The review made with --since did not end with a receipt.');
  const sinceRun = /^\[AZPR ([a-f0-9]{8})\]/.exec(sinceReceipt)[1];
  assert.ok(sinceReceipt.startsWith(`[AZPR ${sinceRun}] COMPLETE; coverage complete, 6/6 file(s) in every pass; verification none\n`), sinceReceipt.slice(0, 600));
  assert.equal((await inbox()).slice(toldBeforeSince).filter(text => /\] STARTED \/pr-/.test(text)).length, 1, 'The step was sent once.');
  // What a person left out in step 10 is not in the way, and the flag the step carried is this review's own.
  assert.ok(sinceReceipt.includes(`\nWrap-up notice: cannot be wrapped up yet; round 2; commit ${pushedHead.slice(0, 12)}. In the way: 2 high (F-4, F-5). Not in the way: 2 low (F-3, F-6); 2 left out by a person (F-1, F-2). Fix what is in the way and push, then run /pr-review --since --no-comment in this conversation.`), sinceReceipt.slice(0, 1600));
  assert.match(sinceReceipt, new RegExp(`\\nSince notice: this review builds on review ${review} \\(${reviewedHead.slice(0, 12)} → ${pushedHead.slice(0, 12)}\\): 0 file\\(s\\) reviewed now, 6 carried; earlier findings: 6 still there, 0 partly fixed, 0 cannot tell, 0 fixed; new findings: 0\\.\\n`), sinceReceipt.slice(0, 900));
  const checkSession = /^- azpr-review-fix-check: COMPLETE; session=(ses_\w+); model=fixture\/first$/m.exec(sinceReceipt)?.[1];
  assert.ok(checkSession, sinceReceipt.slice(0, 1200));
  assert.deepEqual(requests.slice(beforeSince).map(request => [request.stage, request.model, request.sessionID]), [['fix-check', FIRST, checkSession], ['fix-check', FIRST, checkSession]], 'Only the check of the earlier findings asks a model.');
  assert.deepEqual((await api('/api/session')).data.map(session => session.id).filter(id => !sessionsBeforeSince.includes(id)), [checkSession], 'It is the one session of the run.');
  await see(new RegExp(`AZPR ${sinceRun} · COMPLETE +close`), 'The panel does not show the review made with --since.');
  const inPanel = shot => scrolled(shot).join(' ').replace(/\s+/g, ' ');
  const sinceShot = await steadyShot(shot => inPanel(shot).includes(`Round 2 · reviewed up to ${pushedHead.slice(0, 12)} (the round before: ${reviewedHead.slice(0, 12)}, review ${review}) · 0 file(s) reviewed now, 6 carried`), 'The report of the review made with --since does not open with its round.');
  assert.match(inPanel(sinceShot), /Sessions \(click one to open it\).*● complete +Fix check/, 'The panel does not list the session that checked the earlier findings.');
  assert.doesNotMatch(inPanel(sinceShot), /● [a-z]+ +(?:Review \(|Duplicate check|Severity rating)/, 'The panel lists a session of the earlier review.');
  // (A row can break after an opening bracket, which leaves a space behind it here.)
  assert.match(inPanel(sinceShot).replaceAll('( ', '('), /Earlier findings: 6 .*Still there \(6\): F-1 \(high, left out\), F-2 \(high, left out\), F-3 \(low\), F-4 \(high\), F-5 \(high\), F-6 \(low\) New findings: none Cannot be wrapped up yet: 2 high \(F-4, F-5\)\./, 'The report does not open with what became of the earlier findings and what is in the way.');
  assert.ok(sinceReceipt.includes(`\nThis review carries a person's adjustments from review ${review} (the preview states them): preview its comments first, then post from that preview; \`/pr-comment --publish\` without a preview is refused. \`/pr-comment --reset\` lifts the adjustments.\n`), 'The receipt does not say that the review carries the adjustments of the earlier one.');
  // Four steps do not fit in one row of this panel: they wrap as whole items.
  await see(shown => ['[c] Preview comments', '[a] Adjust findings…', '[u] Reset adjustments…', '[r] Review new commits…'].every(step => shown.includes(step)), 'After a review made with --since that carries adjustments the panel does not offer a preview, the findings to adjust, the reset of what was adjusted and the next round.');
  assert.doesNotMatch(screen(), /\[p\] Post \d+ comments?|\[s\] Stop this run…/);
  result.since = 'a review made with --since after a push that changed no file, started with the panel\'s step, asked first with "no" first: one session, which checks the earlier findings and holds the report; the panel lists it, shows that report, which opens with the round and what is in the way, and offers a preview, the findings to adjust, the reset of the adjustments it carries and the next round, and nothing to post';
  // Picked again with nothing pushed since that review: its report is back, read from the session that holds it, with
  // that session's row and the same steps.
  const askedSince = requests.length, toldSince = (await inbox()).length;
  await click('Review new commits…');
  await see(/Review what was pushed to PR #321\?/, 'The step did not ask before another review.');
  type('Yes');
  await sleep(400);
  key('Enter');
  const refusedRun = await nothingToReview(toldSince, sinceRun, pushedHead);
  await see(passedOver(refusedRun), 'The panel does not say that the last run ended without a report.');
  const backShot = await steadyShot(shot => inPanel(shot).includes(`Round 2 · reviewed up to ${pushedHead.slice(0, 12)} `), 'The panel did not go back to the report that was there before the run.');
  assert.match(backShot.dump, new RegExp(`AZPR ${sinceRun} · COMPLETE +close`), 'The report does not stand under its own run and status.');
  assert.match(inPanel(backShot), /Sessions \(click one to open it\).*● complete +Fix check/, 'The sessions of that review are not listed again.');
  assert.ok(['[c] Preview comments', '[a] Adjust findings…', '[u] Reset adjustments…', '[r] Review new commits…'].every(step => backShot.dump.includes(step)), 'The steps did not come back.');
  assert.equal(requests.length, askedSince, 'A review with nothing pushed and nothing to check asked a model.');
  // A step that came back asks as it did before. Declined, nothing is sent.
  const toldBack = (await inbox()).length;
  await click('Review new commits…');
  await see(/Review what was pushed to PR #321\?/, 'A step that came back did not ask.');
  key('Enter');
  await see(shown => !/Review what was pushed to PR #321\?/.test(shown), 'The question did not close.');
  await sleep(1500);
  assert.equal((await inbox()).length, toldBack, 'Declined: nothing was sent.');
  result.back = 'the step picked with nothing pushed: the run reviews nothing and asks no model, and the panel goes back to what was there (the preview with the comments to post, later the report), its steps with it, under a line that names that run and stays while the text scrolls';

  // 12. A fork of the conversation, once what waited in its inbox was delivered. The host copies the delivered messages
  // into it, each with what the runtime stored beside it, under one ID for all of them, the fork's, and each message's
  // number, which has no leading zeros: these do not sort as text. The panel reads them in their order (`syntheticOf`),
  // so it is about what was said last there. The next round is offered there too: its command names the PR.
  await closeTerminal();
  const thanked = requests.length;
  await api(`/api/session/${origin}/prompt`, { text: 'And thanks again.' });
  await api(`/api/experimental/session/${origin}/wait`, {});
  turns.push(...requests.slice(thanked));
  const delivered = async id => (await api(`/api/session/${id}/context`)).data.filter(message => message.type === 'synthetic');
  const original = await delivered(origin), fork = (await api(`/api/session/${origin}/fork`, {})).data.id, copies = await delivered(fork);
  assert.deepEqual(copies.map(({ text, metadata }) => ({ text, metadata })), original.map(({ text, metadata }) => ({ text, metadata })), 'The fork does not hold what the conversation was told, with what was stored beside it.');
  const copiedAs = copies.map(message => /^(msg_[^_]+)_([1-9]\d*)$/.exec(message.id)), last = copies.at(-1).id;
  assert.ok(copiedAs.every(Boolean) && new Set(copiedAs.map(match => match[1])).size === 1, `The copied messages do not have the fork's ID and a number: ${copies.map(message => message.id).join(', ')}`);
  assert.ok(copies.some(message => message.id > last), `Sorted as text, the last message is the last one here: this fork does not show that the numbers count (${copiedAs.map(match => match[2]).join(', ')}).`);
  assert.deepEqual(syntheticOf(copies.toReversed(), []).map(entry => entry.id), copies.map(message => message.id), 'The panel does not read a fork\'s notices in the conversation\'s order.');
  await openTerminal(170, 46, fork);
  await command('pr-panel', 'The sessions of the review in this conversation');
  await see(new RegExp(`AZPR ${sinceRun} · COMPLETE +close`), 'In the fork the panel is not about what was said last.');
  assert.match(screen(), passedOver(refusedRun), 'In the fork the panel does not name the run that ended without a report.');
  await clickOpened('Review new commits…');
  await see(/Review what was pushed to PR #321\?/, 'In the fork the step did not ask before a review.');
  type('Yes');
  await sleep(400);
  key('Enter');
  // Nothing was pushed, so the command says that and asks no model. It went to the fork, and builds on the PR's latest review.
  // Among the copied notices, too, the panel goes back to what was there before the run.
  const beforeFork = requests.length, inFork = await nothingToReview(0, sinceRun, pushedHead, fork);
  await see(passedOver(inFork), 'In the fork the panel does not say that the last run ended without a report.');
  await see(shown => new RegExp(`AZPR ${sinceRun} · COMPLETE +close`).test(shown) && /\[r\] Review new commits…/.test(shown), 'In the fork the panel did not go back to what was said last before the run.');
  assert.equal(requests.length, beforeFork, 'A review with nothing pushed and nothing to check asked a model.');
  result.fork = `a fork of the conversation holds its ${copies.length} delivered notices (numbers ${copiedAs[0][2]} to ${copiedAs.at(-1)[2]}); the panel there is about the last one, and its step reviews the same PR`;

  // 13. The step of a run under way stands where a step of its review stands once the run has ended. In a terminal of
  // 120 columns the panel is about half as wide and a preview's steps take two rows: a click aimed at "Stop this run…"
  // in the moment the run ends lands on "Reset adjustments…", which asks before it clears what a person adjusted.
  // The conversation went on after the review, as it does while a model fixes what was found: its newest messages, all
  // that a terminal loads of a conversation it opens, hold no notice of AZPR's. The panel is about the review all the same.
  await closeTerminal();
  const went = requests.length;
  for (let more = 1; more <= 10; more++) {
    await api(`/api/session/${origin}/prompt`, { text: `One more thing (${more}).` });
    await api(`/api/experimental/session/${origin}/wait`, {});
  }
  turns.push(...requests.slice(went));
  const newest = (await api(`/api/session/${origin}/message?limit=20`)).data;
  assert.ok(newest.length === 20 && newest.every(message => message.type !== 'synthetic'), `The conversation's newest messages still hold a notice, so this does not show what it is for: ${newest.map(message => message.type).join(', ')}`);
  await openTerminal(120, 46);
  await command('pr-panel', 'The sessions of the review in this conversation');
  await see(shown => new RegExp(`AZPR ${sinceRun} · COMPLETE +close`).test(shown) && shown.includes('[c] Preview comments'), 'The panel does not offer the preview of the review made with --since.');
  // A preview that is stopped while it is planned leaves none. The review's report stays, and the panel offers to plan
  // the preview again.
  holdThePlan();
  await clickOpened('Preview comments');
  const halted = (await see(/AZPR ([a-f0-9]{8}) · RUNNING/, 'The step did not start a comment run.'))[1];
  await click('Stop this run…');
  await see(/Stop this run\?/, 'The step did not ask before stopping the comment run.');
  type('Yes');
  await sleep(400);
  key('Enter');
  await see(new RegExp(`AZPR ${halted} · CANCELLED +close`), 'The comment run that was stopped did not end as CANCELLED.', 60000);
  await see(shown => shown.includes('[c] Preview comments') && shown.includes('[a] Adjust findings…') && !shown.includes('[s] Stop this run…'), 'After a preview was stopped the panel does not offer to plan it again.');
  plan();
  result.halted = 'a preview that was stopped while it was planned is offered again';
  // The one step that is sent at once: it posts nothing and loses nothing. The planner's answer waits until the place
  // of the run's own step is known.
  holdThePlan();
  await clickOpened('Preview comments');
  const planning = (await see(/AZPR ([a-f0-9]{8}) · RUNNING/, 'The step did not start a comment run.'))[1];
  await steadyShot(shot => shot.dump.includes('[s] Stop this run…'), 'The comment run under way does not offer to be stopped.');
  const stopAt = await spot('Stop this run…');
  plan();
  const excludedNow = /Excluded from publication: F-1, F-2/;
  const twoRows = await steadyShot(shot => new RegExp(`AZPR ${planning} · PREVIEW`).test(shot.dump) && shot.dump.includes('[u] Reset adjustments…'), 'The comment run did not end with a preview whose adjustments can be reset.');
  assert.ok(twoRows.width < 70 && !/Adjust findings…\s+\[u\]/.test(twoRows.dump), `The steps take one row in a panel of ${twoRows.width} columns: this terminal does not show what it is for.`);
  const resetAt = await spot('Reset adjustments…');
  assert.ok(resetAt[1] === stopAt[1] && Math.abs(resetAt[0] - stopAt[0]) < 'Reset adjustments…'.length / 2, `"Stop this run…" stood at ${stopAt}, "Reset adjustments…" stands at ${resetAt}: the click below does not show what it is for.`);
  const toldThen = (await inbox()).length;
  // One click there asks, with "no" first, and says what would be lost. The step's key pressed once more is typed into
  // the question and leaves no row, so Enter takes none; with nothing typed Enter takes the first row.
  const clickThere = () => { mouse(0, ...stopAt); mouse(0, ...stopAt, 'm'); };
  clickThere();
  await see(/Reset 2 adjustments\?/, 'A click where the run\'s own step had been did not ask before resetting.');
  await see(shown => /No, keep them\s+2 left out/.test(shown) && /Yes, reset them\s+Then the preview is planned again/.test(shown), 'The question does not say what would be lost and what comes after it, or cuts it.');
  key('u');
  await see(shown => /No results found/.test(shown) && !/No, keep them|Yes, reset them/.test(shown), 'The key pressed once more left a row of the question to take.');
  key('Enter');
  await sleep(1000);
  assert.match(screen(), /Reset 2 adjustments\?/, 'Enter closed the question although no row was listed.');
  key('BSpace');
  await see(shown => /No, keep them/.test(shown) && /Yes, reset them/.test(shown), 'With nothing typed the question does not list both rows again.');
  key('Enter');
  await see(shown => !/Reset 2 adjustments\?/.test(shown), 'The question did not close.');
  // Two clicks in a row at that place, as from an impatient hand: whatever the second one meets, nothing is sent.
  clickThere(); clickThere();
  await sleep(2000);
  await escape();
  await quiet('clicked-twice', 'The question stayed open after Escape.');
  assert.equal((await inbox()).length, toldThen, 'A click where the run\'s own step had been, answered with "no" or not at all, sent a command.');
  await see(shown => new RegExp(`AZPR ${planning} · PREVIEW`).test(shown), 'Declined: the panel does not show the preview any more.');
  // Answered with yes, the adjustments are gone from the preview that is planned again, and with them the step.
  clickThere();
  await see(/Reset 2 adjustments\?/, 'The step did not ask again.');
  type('Yes');
  await sleep(400);
  key('Enter');
  const resetRun = (await see(shown => { const match = /AZPR ([a-f0-9]{8}) · PREVIEW/.exec(shown); return match && match[1] !== planning && match; }, 'The reset did not plan the preview again.', 120000))[1];
  const lifted = await steadyShot(shot => shot.dump.includes('[a] Adjust findings…') && shot.dump.includes('[r] Review new commits…'), 'The preview planned after the reset does not offer its steps.');
  assert.doesNotMatch(lifted.dump, /Reset adjustments…/, 'There is nothing left to reset, and the step is still offered.');
  const receiptOf = async run => (await inbox()).find(text => text.startsWith(`[AZPR ${run}] PREVIEW; source review=${sinceRun}`));
  assert.match(await receiptOf(planning), excludedNow, 'The preview before the reset does not say what a person left out.');
  assert.doesNotMatch(await receiptOf(resetRun), excludedNow, 'The preview after the reset still leaves findings out.');
  assert.equal((await inbox()).slice(toldThen).filter(text => /\] STARTED \/pr-/.test(text)).length, 1, 'The reset was sent more than once.');
  assert.equal(azure.state.threads.length, threadsThen, 'A preview posted something.');
  result.reset = `in a terminal of 120 columns (a panel of ${twoRows.width}) a click where "Stop this run…" stood until its run ended meets "Reset adjustments…", which asks first with "no" first; only "yes" lifts the adjustments`;

  result.longConversation = 'the panel names the review and offers its steps in a conversation whose newest 20 messages hold no notice of AZPR\'s';

  // 14. A person takes a prompt back and writes on: OpenCode removes that prompt and every message after it, here the
  // notices of both previews too, and says so. The panel is about the review again, with its steps.
  const undone = requests.length, lastPrompt = (await api(`/api/session/${origin}/message?type=user&limit=1`)).data[0];
  await api(`/api/session/${origin}/prompt`, { text: 'And one last thing.' });
  await api(`/api/experimental/session/${origin}/wait`, {});
  turns.push(...requests.slice(undone));
  const noticesKept = async () => (await api(`/api/session/${origin}/message?type=synthetic&limit=200`)).data.map(message => message.text ?? '');
  assert.ok((await noticesKept()).some(text => text.startsWith(`[AZPR ${resetRun}] PREVIEW;`)), 'The notice of the last preview was not delivered, so this does not show what it is for.');
  await see(shown => new RegExp(`AZPR ${resetRun} · PREVIEW +close`).test(shown), 'The panel does not show the last preview before the prompt is taken back.');
  await api(`/api/session/${origin}/revert/stage`, { messageID: lastPrompt.id });
  await api(`/api/session/${origin}/revert/commit`, {});
  assert.ok(!(await noticesKept()).some(text => text.includes(`[AZPR ${resetRun}]`) || text.includes(`[AZPR ${planning}]`)), 'Taking the prompt back left notices of the previews.');
  await see(shown => new RegExp(`AZPR ${sinceRun} · COMPLETE +close`).test(shown) && shown.includes('[c] Preview comments'), 'After a prompt was taken back the panel still shows a run whose notices are gone.');
  result.undo = 'a prompt taken back with the notices after it: the panel is about the review before them again, with its steps';

  // What the panel must never do: ask a model, or fail to load.
  const conversationTurns = requests.filter(request => request.model === 'chat');
  assert.deepEqual([...new Set(requests.map(request => request.model))].sort(), ['chat', FIRST, SECOND].sort());
  assert.deepEqual(conversationTurns, turns, 'Only AZPR\'s reviewers, checks, rating and planner asked a model, and the fixture\'s own prompts the conversation\'s: the panel asked none.');
  // Which model each stage asked: the second reviewer model only reviews; the first one also checks the
  // duplicates and the earlier findings, rates and plans the comments.
  assert.deepEqual([...new Set(requests.filter(request => request.model === SECOND).map(request => request.stage))], ['review']);
  // (A grouping pass before the planning pages runs only where findings could share a page; it is the planner's.)
  assert.deepEqual([...new Set(requests.filter(request => request.model === FIRST).map(request => request.stage ?? request.work))].filter(kind => kind !== 'group').sort(), ['duplicates', 'fix-check', 'plan', 'rating', 'review']);
  const ratingRequests = requests.filter(request => request.stage === 'rating');
  assert.deepEqual(ratingRequests.map(request => [request.model, request.tools, request.sessionID]), [[FIRST, 5, reportSession]], 'One rating request, of the first reviewer model, with AZPR\'s five tools for the PR\'s repository, in the session that then holds the report.');
  assert.equal(requests.filter(request => request.stage === 'duplicates').length, 1, 'One duplicate check: one file holds findings of two sessions.');
  const hostLog = await readFile(join(dirs.data, 'opencode', 'log', 'opencode.log'), 'utf8').catch(() => '');
  assert.doesNotMatch(hostLog, /plugin operation failed/, 'The TUI loaded the plugin\'s terminal part without an error.');
  if (native) {
    const cached = await readdir(dirs.cache, { recursive: true });
    assert.ok(cached.some(path => path.endsWith(join('node_modules', 'opencode-azure-devops-pr-review', 'src', 'tui-view.jsx'))), 'The TUI loaded the view from the installed package.');
    assert.ok(!cached.some(path => path.endsWith(join('node_modules', 'opencode-azure-devops-pr-review', 'src', 'tui.js'))), 'The installed package holds no compiled view.');
    assert.ok(!cached.some(path => /(^|\/)(@babel|babel-preset-solid)(\/|$)/.test(path)), 'The compiler is a development dependency: installing the package brings none of it.');
    result.package = 'the view\'s JSX loaded from the package cache; no compiler installed';
  }
  Object.assign(result, { reviewRun: review, previewRun: preview, providerRequests: requests.length - conversationTurns.length, conversationTurns: conversationTurns.length, azureCalls: azure.state.calls.length });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  await diagnose().catch(() => {});
  throw error;
} finally {
  await writeFile(join(fixture, 'screen.txt'), screen()).catch(() => {});
  tmux('kill-server');
  await rm(socketDirectory, { recursive: true, force: true }).catch(() => {});
  release(); plan();
  if (child && child.exitCode === null && child.signalCode === null) { const stopped = once(child, 'exit'); child.kill('SIGTERM'); const timer = setTimeout(() => child.kill('SIGKILL'), 5000).unref(); await stopped; clearTimeout(timer); }
  provider.closeAllConnections(); await new Promise(done => provider.close(done));
  adoServer.closeAllConnections(); await new Promise(done => adoServer.close(done));
  await writeFile(join(fixture, 'host.log'), logs); await writeFile(join(fixture, 'requests.json'), JSON.stringify(requests, null, 2));
  console.error('Private TUI panel evidence: ' + fixture);
}
