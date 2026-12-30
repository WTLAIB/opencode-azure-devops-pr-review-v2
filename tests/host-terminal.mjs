import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = ms => new Promise(done => setTimeout(done, ms));
/**
 * A sentence as the TUI draws it: it may be broken after any word (and, as the host breaks rows, inside a word
 * after a slash or a hyphen: a toast shows "Type /" and then "pr-setup"), and the rest of the row and the start of
 * the next one then belong to whatever is beside it.
 */
const BREAK = '[^\\n]*\\n[^\\n]{0,140}?';
export const wrapped = text => new RegExp(text.split(' ').map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[/-](?=.)/g, `$&(?:${BREAK})?`)).join(`(?: |${BREAK})`));

/** How often a wait reads the screen, in ms: what it waits for is noticed that soon after it was drawn. */
const READ_EVERY = 40;
/**
 * The moment, in ms, that a drawing is given before the screen is searched for what must *not* be there, clicked, or
 * taken for one that stands still: something wrong can be drawn a little after what was waited for.
 */
export const MOMENT = 200;

/** The earliest tmux the terminal fixtures work with. */
const TMUX_NEEDED = [3, 2];
/**
 * Refuse a tmux older than the fixtures need, by what `tmux -V` prints ("tmux 3.2a", "tmux next-3.4"). A build that
 * names no version of tmux's own ("tmux master", "tmux openbsd-7.6") is let through: nothing says that it is older.
 */
export function assertTmuxVersion(printed) {
  const needed = TMUX_NEEDED.join('.'), shown = String(printed ?? '').trim();
  assert.match(shown, /^tmux \S/, `tmux ${needed} or later is required; \`tmux -V\` printed "${shown}".`);
  const [, major, minor] = (/^tmux (?:next-)?(\d+)\.(\d+)/.exec(shown) ?? []).map(Number);
  const older = major < TMUX_NEEDED[0] || (major === TMUX_NEEDED[0] && minor < TMUX_NEEDED[1]);
  assert.ok(!older, `tmux ${needed} or later is required; this is ${shown}.`);
}

/** The terminal of a fixture that drives the real TUI (tests/host-v2-tui-*.mjs), in tmux. `onScreen` is given every screen that is read. */
export async function terminalIn({ fixture, env, binary, work, onScreen = () => {} }) {
  assertTmuxVersion(spawnSync('tmux', ['-V'], { encoding: 'utf8', env, timeout: 15000, killSignal: 'SIGKILL' }).stdout);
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
  const screen = () => { const shown = tmux('capture-pane', '-p', '-t', 'azpr').stdout ?? ''; onScreen(shown); return shown; };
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
  /** When `see` last noticed something it had to wait for, and so may have seen only just drawn. */
  let noticed = -Infinity;
  /** Wait until the screen matches; the failure shows the screen as it was last. It is read again every `every` ms. */
  async function see(pattern, what, timeout = 60000, every = READ_EVERY) {
    const deadline = Date.now() + timeout;
    let shown = '', waited = false;
    while (Date.now() < deadline) {
      shown = screen();
      const match = typeof pattern === 'function' ? pattern(shown) : pattern.exec(shown);
      if (match) {
        if (waited && every < MOMENT) noticed = performance.now();
        return match;
      }
      await sleep(every);
      waited = true;
    }
    assert.fail(`${what}\n--- screen ---\n${shown}`);
  }
  /** Give what `see` noticed its moment. Where nothing was just noticed, there is nothing to wait for. */
  const settle = () => sleep(Math.max(0, Math.ceil(noticed + MOMENT - performance.now())));
  /** `see` for a pattern that says what must not be on the screen (any more), and before a click: it reads no sooner than a moment after what was noticed last, and a moment apart. */
  const seeLater = async (pattern, what, timeout = 60000) => { await settle(); return see(pattern, what, timeout, MOMENT); };
  /** The screen, to look for what must not follow what was just noticed. */
  const screenLater = async () => { await settle(); return screen(); };
  const type = text => tmux('send-keys', '-t', 'azpr', '-l', '--', text);
  const key = name => tmux('send-keys', '-t', 'azpr', name);
  /** Escape on its own: a key that follows at once would make it the prefix of an Alt chord. */
  const escape = async () => { key('Escape'); await sleep(500); };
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
  /** The TUI in a terminal of this size, on the host at `url`, showing a session. */
  const open = async (url, session, width, height) => {
    const started = tmux('new-session', '-d', '-s', 'azpr', '-x', String(width), '-y', String(height), '-c', work, binary, '--server', url, '--session', session);
    assert.equal(started.status, 0, `tmux could not start the TUI: ${started.stderr || started.error?.message || 'no message'}`);
    // What is typed next needs a TUI that takes it: a start is not noticed sooner than a moment allows.
    await see(/ctrl\+p\s+commands/, 'The TUI did not start.', 60000, MOMENT);
  };
  return { socketDirectory, tmux, screen, screenLater, closeTerminal, see, seeLater, type, key, escape, command, open };
}

export const run = (command, args, options = {}) => { const result = spawnSync(command, args, { encoding: 'utf8', timeout: 180000, ...options }); assert.equal(result.status, 0, `${command} ${args.join(' ')}\n${result.stderr}${result.stdout}`); return result.stdout; };

/** What OpenCode's plugin manager installs as published: an isolated Git commit of what `npm pack` wrote into the fixture. */
export function committedPackage(fixture, filename) {
  run('tar', ['-xzf', join(fixture, filename), '-C', fixture]);
  const packageDirectory = join(fixture, 'package');
  for (const args of [['init', '-q'], ['add', '.'], ['-c', 'user.name=AZPR fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Native package fixture']]) run('git', args, { cwd: packageDirectory });
  return `git+file://${packageDirectory}#${run('git', ['rev-parse', 'HEAD'], { cwd: packageDirectory }).trim()}`;
}

/** The host of such a fixture: `url` is the address of its latest start, `logs` what it printed (and what a fixture adds). `stop` also ends one whose start failed. */
export function hostIn({ fixture, dirs, binary, azureURL }) {
  const password = randomUUID();
  // npm keeps its cache and logs in the home directory of the account unless it is told another place: here the fixture's profile.
  const env = { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', TERM: 'xterm-256color', COLORTERM: 'truecolor', XDG_CONFIG_HOME: join(fixture, 'xdg-config'), XDG_DATA_HOME: dirs.data, XDG_CACHE_HOME: dirs.cache, XDG_STATE_HOME: dirs.state, npm_config_cache: join(dirs.cache, 'npm'), TMPDIR: dirs.tmp, OPENCODE_TEST_HOME: dirs.home, OPENCODE_CONFIG_DIR: dirs.config, OPENCODE_PASSWORD: password, OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_DISABLE_PROJECT_CONFIG: '1', OPENCODE_DISABLE_FILEWATCHER: '1', OPENCODE_DISABLE_FFF: '1', AZPR_TEST_AZURE_BASE_URL: azureURL };
  let child;
  const host = {
    env, logs: '', url: undefined,
    /** What the host prints is searched from where this start began. */
    async start() {
      const from = host.logs.length;
      const started = child = spawn(binary, ['serve', '--hostname', '127.0.0.1', '--port', '0'], { cwd: dirs.work, env, stdio: ['ignore', 'pipe', 'pipe'] });
      host.url = await Promise.race([new Promise((ready, reject) => { started.once('error', reject); started.once('exit', code => reject(new Error('Host exited ' + code))); started.stdout.on('data', data => { host.logs += data; const match = host.logs.slice(from).match(/server listening on (http:\/\/127\.0\.0\.1:\d+)/); if (match) ready(match[1]); }); started.stderr.on('data', data => { host.logs += data; }); }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('startup timeout')), 30000).unref())]);
    },
    async stop() {
      if (!child || child.exitCode !== null || child.signalCode !== null) return;
      const stopped = once(child, 'exit'); child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000).unref(); await stopped; clearTimeout(timer);
    },
    async api(path, body) { const response = await fetch(host.url + path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Basic ${Buffer.from('opencode:' + password).toString('base64')}`, 'content-type': 'application/json', 'x-opencode-directory': dirs.work }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) }); const raw = await response.text(); if (!response.ok) throw new Error(`${path}: ${response.status} ${raw}`); return raw ? JSON.parse(raw) : undefined; },
    listed: async () => (await host.api('/api/plugin')).data.find(plugin => plugin.id === 'azpr'),
    async loaded() { for (let attempt = 0; attempt < 100 && !(await host.listed()); attempt++) await sleep(200); return host.listed(); },
  };
  return host;
}
