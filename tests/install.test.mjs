// Real shell operations in disposable directories; no live models or Azure calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync,
  readdirSync, rmSync, chmodSync, statSync, lstatSync, symlinkSync, renameSync, cpSync, readlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { COMMAND_NAMES, PROMPTS } from '../src/config.mjs';
import { TESTED_HOST_VERSION } from '../src/host.mjs';

const pkg = dirname(dirname(fileURLToPath(import.meta.url)));
const destination = 'plugins/azpr-v2';
const TEAM_PAT = 'team-private-pat-0123456789abcdef';
const requiredFiles = [
  'install.sh', 'LICENSE', 'scripts/merge-settings.py', 'config/settings.example.json',
  ...['plugin.js', 'setup.mjs', 'session.mjs', 'runtime.mjs', 'config.mjs', 'output.mjs', 'comments.mjs', 'comment-data.mjs', 'comment-work.mjs', 'diagnostics.mjs', 'attribution.mjs',
    'host.mjs', 'tool-queue.mjs', 'azure.mjs', 'diff.mjs', 'search.mjs', 'review-tools.mjs', 'review-work.mjs', 'since.mjs', 'fix-check.mjs', 'wrap-up.mjs', 'store.mjs',
    // The terminal part: what the panel shows, what setup asks (the server part shares its RPC definition), what the
    // panel's rows do, and the view, whose JSX OpenCode compiles when it loads it.
    'tui-model.mjs', 'tui-setup.mjs', 'tui-actions.mjs', 'tui-view.jsx'].map(name => 'src/' + name),
  ...['common', 'review', 'fix-check', 'dedupe', 'rating', 'comment-policy', 'comment-plan'].map(name => 'src/prompts/' + name + '.md'),
];
const roots = [];
test.after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function setup() {
  const temp = mkdtempSync(join(tmpdir(), 'azpr-v2-install-'));
  roots.push(temp);
  const root = join(temp, 'config space', 'opencode');
  mkdirSync(root, { recursive: true });
  const config = JSON.stringify({
    model: 'original/developer',
    agent: { build: { model: 'original/build' }, plan: { model: 'original/plan' } },
    mcp: { servers: { ado: { type: 'local', command: ['existing-server'], codemode: false } } },
    permission: { bash: 'ask' },
  });
  writeFileSync(join(root, 'opencode.json'), config);
  mkdirSync(join(root, 'plugins'));
  writeFileSync(join(root, 'plugins/another.js'), 'export default { id: "another", setup() {} };\n');
  mkdirSync(join(root, 'commands'));
  writeFileSync(join(root, 'commands/my-command.md'), 'Original command\n');
  return { temp, root, config };
}
function run(file, args = [], extra = {}) {
  return spawnSync('/bin/sh', [file, ...args], {
    encoding: 'utf8', timeout: 15000, env: { ...process.env }, ...extra,
  });
}
function install(s, args = [], extra = {}) {
  return run(join(s.source ?? pkg, 'install.sh'), ['--config-dir', s.root, ...args], extra);
}
function uninstall(s, args = [], extra = {}) {
  return run(join(pkg, 'uninstall.sh'), ['--config-dir', s.root, ...args], extra);
}
function minimalSource(s) {
  s.source = join(s.temp, 'manual source');
  for (const file of requiredFiles) {
    mkdirSync(dirname(join(s.source, file)), { recursive: true });
    cpSync(join(pkg, file), join(s.source, file));
  }
}
async function installedAgents(s) {
  const { validateSettings, buildAgents, PROMPTS: names } = await import(pathToFileURL(join(s.root, destination, 'config.mjs')).href);
  const settings = validateSettings(JSON.parse(readFileSync(join(s.root, destination, 'settings.json'), 'utf8')));
  const prompts = Object.fromEntries(names.map(name => [name, readFileSync(join(s.root, destination, 'prompts', name + '.md'), 'utf8')]));
  const agents = buildAgents(settings, prompts);
  // Review and deep, two passes each: per mode the fix check, two reviewers, the duplicate check, the rating and the planner. Quick is off.
  assert.equal(Object.keys(agents).length, 12);
  return agents;
}
function ok(result) { assert.equal(result.status, 0, result.stdout + result.stderr + (result.error ?? '')); }
function bad(result) { assert.notEqual(result.status, 0); }
function original(s) {
  assert.equal(readFileSync(join(s.root, 'opencode.json'), 'utf8'), s.config);
  assert.equal(readFileSync(join(s.root, 'plugins/another.js'), 'utf8'), 'export default { id: "another", setup() {} };\n');
  assert.equal(readFileSync(join(s.root, 'commands/my-command.md'), 'utf8'), 'Original command\n');
}
function clean(s) { assert.ok(!readdirSync(s.root).some(name => name.startsWith('.azpr-'))); }
function profile(s) {
  const settings = JSON.parse(readFileSync(join(pkg, 'config/settings.example.json'), 'utf8'));
  Object.assign(settings.models.review, { reviewers: ['team/first', 'team/second'] });
  Object.assign(settings.models.deep, { reviewers: ['team/deep-first', 'team/deep-second'] });
  Object.assign(settings.azure, { organization: 'team', pat: TEAM_PAT });
  const file = join(s.temp, 'team.json');
  writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
  return file;
}
function installed(s, file) { return join(s.root, destination, file); }
function wrapper(s, content) {
  const bin = join(s.temp, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'mv'), content);
  chmodSync(join(bin, 'mv'), 0o755);
  return { env: { ...process.env, PATH: bin + ':' + process.env.PATH } };
}

test('manual copy list and all runtime modules and prompts match the required source package', () => {
  const readme = readFileSync(join(pkg, 'docs', 'INSTALLING.md'), 'utf8');
  const section = readme.slice(readme.indexOf('### Manual copying without Git'));
  const listed = /```text\n([\s\S]*?)\n```/.exec(section)[1].trim().split('\n');
  assert.deepEqual(listed.sort(), [...requiredFiles].sort());
  const runtime = readdirSync(join(pkg, 'src')).filter(name => /\.(mjs|js|jsx|py)$/.test(name)).map(name => 'src/' + name);
  assert.deepEqual([...runtime, ...PROMPTS.map(name => 'src/prompts/' + name + '.md')].sort(), requiredFiles.filter(file => file.startsWith('src/')).sort());
  assert.ok(!existsSync(join(pkg, 'commands')));
});

test('fresh installation creates one V2 package and preserves existing configuration and unrelated files', async () => {
  const s = setup();
  ok(install(s)); original(s); clean(s);
  for (const name of ['runtime.mjs', 'session.mjs', 'plugin.js', 'comments.mjs', 'config.mjs', 'settings.schema.json', 'README.md', 'docs/ARCHITECTURE.md', 'uninstall.sh']) {
    assert.ok(existsSync(installed(s, name)), name);
  }
  assert.deepEqual(JSON.parse(readFileSync(installed(s, 'package.json'), 'utf8')), { type: 'module', exports: './server.js', private: true });
  const { default: plugin } = await import(pathToFileURL(installed(s, 'plugin.js')).href);
  assert.equal(plugin.id, 'azpr');
  assert.equal(typeof plugin.setup, 'function');
  assert.deepEqual(readdirSync(join(s.root, 'plugins')).sort(), ['another.js', 'azpr-v2']);
  assert.deepEqual(readdirSync(join(s.root, 'commands')), ['my-command.md']);
  for (const name of ['azpr', 'skills', 'agents', 'azpr-v2-backups']) assert.ok(!existsSync(join(s.root, name)));
  assert.equal(statSync(installed(s, 'settings.json')).mode & 0o777, 0o600);
  assert.equal(readFileSync(installed(s, 'LICENSE'), 'utf8'), readFileSync(join(pkg, 'LICENSE'), 'utf8'));
});

test('the closing message names the tested OpenCode release that the installed host.mjs names', () => {
  const s = setup();
  const result = install(s);
  ok(result);
  assert.ok(result.stdout.includes(`\nAzure PR Review installed (target host: @opencode/cli ${TESTED_HOST_VERSION}; Ubuntu 22.04).\n`), result.stdout);
  // The message follows the constant, not a release written into the installer: a source whose host.mjs names
  // another release names that one.
  const other = setup();
  minimalSource(other);
  const host = join(other.source, 'src/host.mjs'), line = `export const TESTED_HOST_VERSION = '${TESTED_HOST_VERSION}';`;
  const text = readFileSync(host, 'utf8');
  assert.ok(text.includes(`\n${line}\n`), 'host.mjs names the tested release on a line of its own.');
  writeFileSync(host, text.replace(line, "export const TESTED_HOST_VERSION = '9.8.7';"));
  const moved = install(other);
  ok(moved);
  assert.ok(moved.stdout.includes('\nAzure PR Review installed (target host: @opencode/cli 9.8.7; Ubuntu 22.04).\n'), moved.stdout);
});

// OpenCode 2.0.22 Host.resolve resolves local <directory>/server before index;
// a package's exports field alone does not select its local directory entry.
async function loadDirectoryEntry(s) {
  const entry = createRequire(import.meta.url).resolve(installed(s, 'server'));
  const loaded = await import(pathToFileURL(entry).href);
  const original = await import(pathToFileURL(installed(s, 'plugin.js')).href);
  assert.equal(loaded.default, original.default);
  assert.equal(loaded.default.id, 'azpr');
  assert.equal(typeof loaded.default.setup, 'function');
  assert.ok(lstatSync(installed(s, 'server.js')).isFile(), 'The installer owns a regular entry file, not a workaround symlink.');
  return entry;
}

test('local directory entry resolves and loads from a minimal fresh install', async () => {
  const s = setup(); minimalSource(s);
  ok(install(s, ['--settings', profile(s)]));
  await loadDirectoryEntry(s);
  assert.equal(readdirSync(installed(s, '')).length, 32); // 22 server modules + 4 of the terminal part + 2 entries + metadata + settings + prompts + license
  // The terminal part's entry is the installer's, like the server part's: it hands on the view, which is installed as
  // the source has it.
  assert.equal(readFileSync(installed(s, 'tui.js'), 'utf8'), "export { default } from './tui-view.jsx';\n");
  assert.deepEqual(readFileSync(installed(s, 'tui-view.jsx')), readFileSync(join(pkg, 'src', 'tui-view.jsx')));
  original(s); clean(s);
});

test('replacement replaces an earlier package.json and the temporary entry symlink with generated regular files', async () => {
  const s = setup(); ok(install(s, ['--settings', profile(s)]));
  rmSync(installed(s, 'server.js'), { force: true });
  symlinkSync('plugin.js', installed(s, 'server.js'));
  const metadata = readFileSync(installed(s, 'package.json'), 'utf8');
  writeFileSync(installed(s, 'package.json'), '{"type":"module","exports":"./plugin.js","private":true}\n');
  const settings = readFileSync(installed(s, 'settings.json'));
  ok(install(s, ['--replace']));
  await loadDirectoryEntry(s);
  assert.equal(readFileSync(installed(s, 'package.json'), 'utf8'), metadata);
  assert.deepEqual(readFileSync(installed(s, 'settings.json')), settings);
  original(s); clean(s);
});

test('37-file manual source package installs and compiles every role without optional files or npm', async () => {
  const s = setup(); minimalSource(s); assert.equal(requiredFiles.length, 37);
  ok(install(s, ['--settings', profile(s)]));
  for (const name of ['README.md', 'docs', 'uninstall.sh', 'settings.schema.json', 'node_modules']) assert.ok(!existsSync(installed(s, name)));
  const agents = await installedAgents(s);
  assert.deepEqual(agents['azpr-review-reviewer'].model, { providerID: 'team', id: 'first' });
  assert.deepEqual(agents['azpr-deep-reviewerb'].model, { providerID: 'team', id: 'deep-second' });
  const before = readFileSync(installed(s, 'settings.json'), 'utf8');
  ok(install(s, ['--replace']));
  assert.equal(readFileSync(installed(s, 'settings.json'), 'utf8'), before);
  original(s); clean(s);
});

test('every required module, prompt, or settings helper is checked before replacement', () => {
  const s = setup(); ok(install(s, ['--settings', profile(s)])); minimalSource(s);
  const paths = ['settings.json', 'runtime.mjs', 'plugin.js', 'package.json'];
  const before = paths.map(path => readFileSync(installed(s, path), 'utf8'));
  for (const file of requiredFiles.filter(file => file !== 'install.sh')) {
    const path = join(s.source, file); renameSync(path, path + '.held');
    try {
      const result = install(s, ['--replace']); bad(result);
      assert.ok(result.stderr.includes(file + ' is missing or unreadable'));
      assert.deepEqual(paths.map(path => readFileSync(installed(s, path), 'utf8')), before);
      clean(s);
    } finally { renameSync(path + '.held', path); }
  }
  original(s);
});

test('a stale settings example cannot reintroduce removed settings into a current profile', () => {
  const s = setup(), file = profile(s); ok(install(s, ['--settings', file])); minimalSource(s);
  const before = readFileSync(installed(s, 'settings.json'), 'utf8');
  const defaultsPath = join(s.source, 'config/settings.example.json');
  const defaults = JSON.parse(readFileSync(defaultsPath, 'utf8')); defaults.structuredOutput = true;
  writeFileSync(defaultsPath, JSON.stringify(defaults));
  const result = install(s, ['--replace', '--settings', file]); bad(result);
  assert.match(result.stderr, /current version-3 layout/);
  assert.equal(readFileSync(installed(s, 'settings.json'), 'utf8'), before); original(s); clean(s);
});

test('optional copy failures warn without preventing a valid source installation', async () => {
  const s = setup(), bin = join(s.temp, 'optional-copy-bin'); mkdirSync(bin);
  writeFileSync(join(bin, 'cp'), '#!/bin/sh\ncase "$*" in */README.md*|*/docs*|*/uninstall.sh*|*/settings.schema.json*) exit 71;; esac\nexec /bin/cp "$@"\n');
  chmodSync(join(bin, 'cp'), 0o755);
  const result = install(s, ['--settings', profile(s)], { env: { ...process.env, PATH: bin + ':' + process.env.PATH } });
  ok(result); assert.match(result.stderr, /WARNING: Could not copy optional/);
  assert.deepEqual((await installedAgents(s))['azpr-review-reviewerb'].model, { providerID: 'team', id: 'second' });
  original(s); clean(s);
});

test('duplicate installation refuses without explicit replacement', () => {
  const s = setup(); ok(install(s));
  const before = readFileSync(installed(s, 'settings.json'), 'utf8');
  bad(install(s)); assert.equal(readFileSync(installed(s, 'settings.json'), 'utf8'), before);
  original(s); clean(s);
});

test('replacement preserves chosen model mappings, language and bytes without a backup', async () => {
  const s = setup(), file = profile(s), settings = JSON.parse(readFileSync(file, 'utf8'));
  settings.outputLanguage = 'zh-TW';
  writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
  ok(install(s, ['--settings', file])); ok(install(s, ['--replace']));
  assert.equal(readFileSync(installed(s, 'settings.json'), 'utf8'), readFileSync(file, 'utf8'));
  assert.ok(!existsSync(join(s.root, 'azpr-v2-backups')));
  const agents = await installedAgents(s);
  assert.match(agents['azpr-review-reviewer'].system, /outputLanguage: zh-TW/);
  for (const role of ['reviewer', 'reviewerb', 'dedupe', 'comment-plan']) assert.deepEqual(agents['azpr-review-' + role].permissions.find(rule => rule.action === 'shell'), { action: 'shell', resource: '*', effect: 'deny' });
  original(s); clean(s);
});

test('explicit current-layout settings replace the installed model mapping without changing the source', () => {
  const s = setup(); ok(install(s)); const file = profile(s), raw = readFileSync(file, 'utf8');
  ok(install(s, ['--replace', '--settings', file]));
  assert.equal(readFileSync(installed(s, 'settings.json'), 'utf8'), raw);
  assert.equal(readFileSync(file, 'utf8'), raw);
  original(s); clean(s);
});

// What AZPR 0.4.x installed or a person kept from it: the two reviewers, the verifier, a rater, documentation-only help,
// the verifier's batch size and private values, in a layout of its own.
const earlierSettings = () => ({ $schema: './settings.schema.json', version: 2,
  models: { _help: { functional: 'PRIVATE_HELP_TEXT', risk: 'Risk documentation', verifier: 'Verifier documentation' },
    review: { functional: 'team/functional', risk: 'team/risk', verifier: 'team/verifier', rater: '' },
    deep: { functional: 'team/deep-functional', risk: 'team/deep-risk', verifier: 'team/deep-verifier', rater: 'team/deep-rater' }, quick: { reviewer: 'team/quick' } },
  outputLanguage: 'zh-TW', debug: { enabled: true, directory: 'private diagnostics' }, runTimeoutSeconds: 2400, afterReview: { review: 'publish' },
  azure: { organization: 'team', pat: TEAM_PAT, proxy: 'http://user:PRIVATE_WORD@proxy.example.com:8080' }, workflow: { shardFiles: 10, shardFindings: 7 } });

/** What the installer says of settings of AZPR 0.4.x, on stderr, and nothing else of them. */
const EARLIER_REFUSED = 'ERROR: These settings are from AZPR 0.4.x (settings version 2), which this version does not read or change. Update them with AZPR 0.6.1 first, whose /pr-setup shows the update and writes it, or install without them and set AZPR up anew with /pr-setup. No installed files were replaced.\n';
// What refuses to replace an installation that holds such settings, whatever takes their place.
const INSTALLED_REFUSED = 'ERROR: The installed settings are from AZPR 0.4.x (settings version 2), which this version does not read, change or replace. Update them with AZPR 0.6.1 first, whose /pr-setup shows the update and writes it, or move them out of plugins/azpr-v2 (a replacement removes that directory with all it holds) and install again. No installed files were replaced.\n';
/** Every file under a directory with its bytes, and every symbolic link with its target: what a refusal must leave as it was. */
function tree(directory, base = directory) {
  return Object.fromEntries(readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const path = join(directory, entry.name), name = path.slice(base.length + 1);
    if (entry.isSymbolicLink()) return [[name, `-> ${readlinkSync(path)}`]];
    if (entry.isDirectory()) return [[`${name}/`, statSync(path).mode & 0o777], ...Object.entries(tree(path, base))];
    return [[name, `${statSync(path).mode & 0o777} ${readFileSync(path, 'utf8')}`]];
  }));
}

test('settings of AZPR 0.4.x (version 2) are refused: nothing is installed or replaced, and nothing of the file is printed', async () => {
  // A marker in the settings stands for every private value: none of it may reach the output.
  const MARKER = 'PRIVATE_MARKER_0123456789';
  const legacy = { ...earlierSettings(), outputLanguage: MARKER };
  const s = setup(), file = join(s.temp, 'earlier.json');
  const raw = JSON.stringify(legacy, null, '\t') + '\n';
  writeFileSync(file, raw);
  minimalSource(s);
  // A first installation with them: refused, and nothing is installed.
  const first = install(s, ['--settings', file]); bad(first);
  assert.deepEqual([first.stdout, first.stderr], ['', EARLIER_REFUSED]);
  assert.equal(readFileSync(file, 'utf8'), raw, 'The source file is unchanged.');
  assert.ok(!existsSync(installed(s, '')), 'Nothing was installed.');
  original(s); clean(s);
  // An installation whose settings a person replaced with them: --replace replaces nothing, alone, with them as the
  // profile, and with a profile of this version, which would otherwise take their place and leave no copy of them.
  ok(install(s));
  writeFileSync(installed(s, 'settings.json'), raw, { mode: 0o600 });
  const before = tree(installed(s, '')), current = profile(s), currentText = readFileSync(current, 'utf8');
  for (const args of [['--replace'], ['--replace', '--settings', file], ['--replace', '--settings', current]]) {
    const result = install(s, args); bad(result);
    assert.deepEqual([result.stdout, result.stderr], ['', INSTALLED_REFUSED], args.join(' '));
    assert.equal(readFileSync(current, 'utf8'), currentText);
    assert.deepEqual(tree(installed(s, '')), before, `${args.join(' ')}: the installed directory is unchanged.`);
    assert.equal(readFileSync(file, 'utf8'), raw);
    original(s); clean(s);
  }
  // A version written as 2.0 or 2e0 is 2, as JSON reads it and as 0.4.6 took it; so are CRLF line endings, and
  // whatever else a version-2 file holds: retired sections, unknown names, odd values. Each is refused the same way.
  for (const text of [...['2.0', '2e0'].map(written => JSON.stringify(legacy, null, 2).replace('"version": 2', `"version": ${written}`) + '\n'),
    JSON.stringify(legacy, null, 2).replace(/\n/g, '\r\n') + '\r\n',
    ...[{ mcp: { server: MARKER, concurrency: 5 } }, { models: { freeB: MARKER } }, { models: MARKER }, { steps: { initial: 60 }, marker: MARKER }, { custom: { array: [1, 2], value: MARKER } }].map(extra => JSON.stringify({ version: 2, ...extra }))]) {
    assert.ok(/"version": ?2(?:\.0|e0)?[,\r\n]/.test(text) && text.includes(MARKER), text);
    writeFileSync(installed(s, 'settings.json'), text, { mode: 0o600 });
    const snapshot = tree(installed(s, ''));
    for (const args of [['--replace'], ['--replace', '--settings', current]]) {
      const result = install(s, args); bad(result);
      assert.deepEqual([result.stdout, result.stderr], ['', INSTALLED_REFUSED], `${args.join(' ')}: ${text}`);
      assert.equal(readFileSync(installed(s, 'settings.json'), 'utf8'), text);
      assert.deepEqual(tree(installed(s, '')), snapshot, text);
      original(s); clean(s);
    }
    writeFileSync(file, text);
    const fresh = setup(); fresh.source = s.source;
    const refused = install(fresh, ['--settings', file]); bad(refused);
    assert.deepEqual([refused.stdout, refused.stderr, existsSync(installed(fresh, '')), readFileSync(file, 'utf8')], ['', EARLIER_REFUSED, false, text], text);
    original(fresh); clean(fresh);
  }
  // A version written as a string is no version 2: refused as a file of no known layout.
  writeFileSync(installed(s, 'settings.json'), JSON.stringify({ ...legacy, version: '2' }));
  const string = install(s, ['--replace']); bad(string);
  assert.match(string.stderr, /current version-3 layout/);
  assert.doesNotMatch(string.stdout + string.stderr, new RegExp(MARKER));
  // The installed code does not run such a file either: it refuses it with its own message.
  const { validateSettings, EARLIER_SETTINGS } = await import(pathToFileURL(installed(s, 'config.mjs')).href);
  assert.throws(() => validateSettings(legacy), error => error.message === EARLIER_SETTINGS);
  original(s); clean(s);
});

test('a current settings file with the model names of 0.4.x is refused and preserved, never stamped with this version', () => {
  const s = setup(), file = profile(s); ok(install(s, ['--settings', file]));
  const baseline = JSON.parse(readFileSync(file, 'utf8'));
  const earlier = earlierSettings();
  for (const change of [
    // Documentation-only help is no setting of version 3, whatever it holds.
    settings => { settings.models._help = { functional: 'PRIVATE_HELP_VALUE' }; }, settings => { settings.models._help = null; }, settings => { settings.models._help = []; },
    // The earlier layout under this version's number, or under none: a file of neither layout.
    settings => { settings.models = earlier.models; }, settings => { settings.models = earlier.models; delete settings.version; },
    settings => { settings.models.review.verifier = 'team/PRIVATE_HELP_VALUE'; }, settings => { settings.models.quick = { reviewer: 'team/PRIVATE_HELP_VALUE' }; },
    settings => { settings.models.deep.reviewers = 'team/PRIVATE_HELP_VALUE'; },
  ]) {
    const settings = structuredClone(baseline); change(settings);
    const raw = JSON.stringify(settings); writeFileSync(installed(s, 'settings.json'), raw);
    const result = install(s, ['--replace']); bad(result);
    assert.match(result.stderr, /current version-3 layout \(a list of reviewer models per mode\)/);
    assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_HELP_VALUE|team\//);
    assert.equal(readFileSync(installed(s, 'settings.json'), 'utf8'), raw);
    original(s); clean(s);
  }
});

test('current partial settings merge only missing defaults and preserve existing values', () => {
  const s = setup(), file = join(s.temp, 'partial.json');
  const partial = { version: 3, models: { review: { reviewers: ['team/new'] } }, outputLanguage: 'zh-TW', enabled: false, debug: { enabled: true }, custom: { array: [1, 2], value: null } };
  const raw = JSON.stringify(partial); writeFileSync(file, raw);
  const result = install(s, ['--settings', file]); ok(result);
  assert.doesNotMatch(result.stdout + result.stderr, /team\/new/);
  const merged = JSON.parse(readFileSync(installed(s, 'settings.json'), 'utf8'));
  // A list is one value: the chosen models are kept, never mixed with the example's placeholders.
  assert.deepEqual(merged.models, { review: { reviewers: ['team/new'], rater: '' }, deep: { reviewers: [], rater: '' }, quick: { reviewers: [], rater: '' } });
  assert.equal(merged.version, 3);
  assert.deepEqual(merged.debug, { enabled: true, directory: '', keepRuns: 20 });
  for (const key of ['enabled', 'outputLanguage', 'custom']) assert.deepEqual(merged[key], partial[key]);
  assert.equal(merged.runTimeoutSeconds, null);
  assert.equal(readFileSync(file, 'utf8'), raw);
  original(s); clean(s);
});

test('replacement adds the empty quick list and an empty rater to settings without them and keeps every other value', () => {
  const s = setup(); ok(install(s));
  const file = installed(s, 'settings.json'), settings = JSON.parse(readFileSync(file, 'utf8'));
  delete settings.models.quick;
  settings.models.review = { reviewers: ['team/a', 'team/b'] };
  settings.runTimeoutSeconds = 2400;
  writeFileSync(file, JSON.stringify(settings));
  const result = install(s, ['--replace']); ok(result);
  assert.match(result.stdout, /Settings defaults added: models\.review\.rater, models\.quick\n/);
  const merged = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(merged.models.quick, { reviewers: [], rater: '' }, '/pr-quick stays off until a model is chosen.');
  // An empty rater lets the first reviewer model rate; the chosen models are untouched.
  assert.deepEqual(merged.models.review, { ...settings.models.review, rater: '' });
  assert.equal(merged.runTimeoutSeconds, 2400, 'A set value stays where the default is null.');
  // Configured quick reviewers are kept as they are, and so is a rating that was turned off: false is a value.
  merged.models.quick.reviewers = ['team/quick', 'team/quick'];
  merged.models.review.rater = false;
  writeFileSync(file, JSON.stringify(merged));
  const again = install(s, ['--replace']); ok(again);
  assert.match(again.stdout, /Settings defaults added: none\./);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).models, merged.models);
  // A file that names no version is taken for a current one and gains the version with the other defaults.
  const { version: _version, ...unversioned } = merged;
  writeFileSync(file, JSON.stringify(unversioned));
  const stamped = install(s, ['--replace']); ok(stamped);
  assert.match(stamped.stdout, /Settings defaults added: version\n/);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { ...unversioned, version: 3 });
  const t = setup(); writeFileSync(join(t.root, 'opencode.json'), JSON.stringify({ command: { 'pr-quick': { template: 'x' } } }));
  const refused = install(t); assert.notEqual(refused.status, 0); assert.match(refused.stderr, /Reserved command\/agent keys/);
  original(s); clean(s);
});

for (const raw of ['{"private":"DO_NOT_PRINT",}', '{"version":2,"version":2}', '{"version":3,"version":3}', '{"version":2,"models":{"review":{},"review":{}}}', '{"models":{"review":{},"review":{}}}', '[]', 'null', '{"value":NaN}', '{"version":2,"value":1e999}']) {
  test(`invalid JSON settings fail before replacing installed files: ${raw}`, () => {
    const s = setup(); ok(install(s)); const file = installed(s, 'settings.json'); writeFileSync(file, raw);
    const before = readFileSync(installed(s, 'runtime.mjs'), 'utf8');
    const result = install(s, ['--replace']); bad(result); assert.match(result.stderr, /valid JSON objects/);
    assert.doesNotMatch(result.stderr, /DO_NOT_PRINT/);
    assert.equal(readFileSync(file, 'utf8'), raw); assert.equal(readFileSync(installed(s, 'runtime.mjs'), 'utf8'), before);
    original(s); clean(s);
  });
}

test('a profile takes the place of installed settings that cannot be read, as it does of any others', () => {
  const s = setup(); ok(install(s)); const file = installed(s, 'settings.json'), chosen = profile(s), text = readFileSync(chosen);
  for (const [name, content] of [['no JSON', '{"private":"DO_NOT_PRINT",}'], ['a name twice', '{"version":2,"version":2}'], ['a number that is not finite', '{"version":2,"value":1e999}'],
    ['no object', '[]'], ['nothing', ''], ['no UTF-8', Buffer.from([0x7b, 0xff, 0xfe, 0x7d])], ['a version nobody knows', '{"version":4}']]) {
    writeFileSync(file, content);
    const result = install(s, ['--replace', '--settings', chosen]);
    assert.equal(result.status, 0, `Installed settings with ${name} do not stop a profile: ${result.stderr}`);
    assert.doesNotMatch(result.stdout + result.stderr, /DO_NOT_PRINT/);
    assert.deepEqual(readFileSync(file), text, `The profile stands in the place of installed settings with ${name}.`);
  }
  assert.deepEqual(readFileSync(chosen), text, 'The profile itself is not changed.');
  original(s); clean(s);
});

for (const invalid of [
  { version: 1 }, { version: 4 }, { version: true }, { version: '2' }, { version: '3' }, { version: 2.5 }, { version: null },
  { models: { freeA: 'private/old' } }, { version: 3, models: { freeB: 'private/old' } },
  { version: 3, models: { deep: 'private/old' } }, { models: null },
  { steps: { initial: 60 } }, { maxStageCharacters: null }, { structuredOutput: false }, { azure: 'legacy' },
  { comments: { enabled: false, maxComments: 5 } }, { auxiliaryModels: "preserve" }, { outputRetries: 0 },
]) test(`removed settings, V1 profiles and unknown versions are rejected without migration: ${JSON.stringify(invalid)}`, () => {
  const s = setup(); ok(install(s)); const file = installed(s, 'settings.json'), raw = JSON.stringify(invalid); writeFileSync(file, raw);
  const result = install(s, ['--replace']); bad(result); assert.match(result.stderr, /current version-3 layout/);
  assert.doesNotMatch(result.stdout + result.stderr, /private\/old/);
  assert.equal(readFileSync(file, 'utf8'), raw); assert.ok(existsSync(installed(s, 'runtime.mjs')));
  original(s); clean(s);
});

for (const rel of ['azpr/settings.json', 'plugins/azpr/settings.json', 'plugins/azpr.js', 'plugin/azpr.js', 'plugin/azpr-v2/package.json', 'commands/pr-review.md', 'command/pr-check.md', 'agents/azpr-deep.md']) {
  test(`old or conflicting integrations are preserved even with --replace: ${rel}`, () => {
    const s = setup(), file = join(s.root, rel); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, 'EXISTING_PRIVATE_CONTENT');
    const result = install(s, ['--replace']); bad(result);
    assert.match(result.stderr, /Conflicting/); assert.doesNotMatch(result.stderr, /EXISTING_PRIVATE_CONTENT/);
    assert.equal(readFileSync(file, 'utf8'), 'EXISTING_PRIVATE_CONTENT');
    assert.ok(!existsSync(installed(s, 'settings.json'))); original(s); clean(s);
  });
}


test('replacement adds afterReview with the default preview and keeps a chosen comment step', () => {
  const s = setup(); ok(install(s));
  const file = installed(s, 'settings.json'), settings = JSON.parse(readFileSync(file, 'utf8'));
  delete settings.afterReview;
  writeFileSync(file, JSON.stringify(settings));
  const result = install(s, ['--replace']); ok(result);
  assert.match(result.stdout, /Settings defaults added: afterReview\n/);
  const merged = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(merged.afterReview, { quick: 'preview', review: 'preview', deep: 'preview' }, 'A settings file without the setting gets the default: a preview, which posts nothing.');
  // A partial choice keeps its value and gains only the missing modes.
  merged.afterReview = { review: 'publish' };
  writeFileSync(file, JSON.stringify(merged));
  const again = install(s, ['--replace']); ok(again);
  assert.match(again.stdout, /Settings defaults added: afterReview\.quick, afterReview\.deep/);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).afterReview, { review: 'publish', quick: 'preview', deep: 'preview' });
  original(s); clean(s);
});

test('replacement adds an empty azure.patFile, keeps the PAT where it is and never prints it', () => {
  const s = setup(); ok(install(s));
  const file = installed(s, 'settings.json'), settings = JSON.parse(readFileSync(file, 'utf8'));
  delete settings.azure.patFile;
  Object.assign(settings.azure, { organization: 'team', pat: TEAM_PAT });
  writeFileSync(file, JSON.stringify(settings));
  const result = install(s, ['--replace']); ok(result);
  assert.match(result.stdout, /Settings defaults added: azure\.patFile/);
  assert.ok(!result.stdout.includes(TEAM_PAT) && !result.stderr.includes(TEAM_PAT));
  const merged = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(merged.azure.patFile, '');
  assert.equal(merged.azure.pat, TEAM_PAT);
  // A PAT kept in its own file stays configured that way.
  Object.assign(merged.azure, { pat: '', patFile: '/home/team/.config/azpr/pat' });
  writeFileSync(file, JSON.stringify(merged));
  ok(install(s, ['--replace']));
  const again = JSON.parse(readFileSync(file, 'utf8')).azure;
  assert.deepEqual([again.pat, again.patFile], ['', '/home/team/.config/azpr/pat']);
  original(s); clean(s);
});
test('a command of a person under any of AZPR\'s command names stops installation and is preserved', () => {
  const s = setup(), jsonc = JSON.stringify({ command: { NAME: { template: 'EXISTING_PRIVATE_CONTENT' } } });
  for (const [rel, content, message] of [['command/NAME.md', 'EXISTING_PRIVATE_CONTENT', /Conflicting command file/],
    ['commands/NAME.md', 'EXISTING_PRIVATE_CONTENT', /Conflicting command file/], ['opencode.jsonc', jsonc, /Reserved command\/agent keys/]]) {
    for (const name of COMMAND_NAMES) {
      const file = join(s.root, rel.replace('NAME', name)), text = content.replace('NAME', name);
      mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text);
      const result = install(s);
      assert.notEqual(result.status, 0, `${rel}: ${name}`);
      assert.match(result.stderr, message); assert.doesNotMatch(result.stderr, /EXISTING_PRIVATE_CONTENT/);
      assert.equal(readFileSync(file, 'utf8'), text);
      assert.ok(!existsSync(installed(s, ''))); original(s); clean(s);
      rmSync(file);
    }
  }
});

test('reserved JSONC keys stop installation without editing configuration', () => {
  const s = setup(), file = join(s.root, 'opencode.jsonc');
  const content = '// User comment\n{"command":{"pr-review":{"template":"mine"}}}\n'; writeFileSync(file, content);
  bad(install(s, ['--replace'])); assert.equal(readFileSync(file, 'utf8'), content);
  original(s); clean(s);
});

for (const rel of ['plugins', destination]) test(`symlinked installation paths never change their targets: ${rel}`, () => {
  const s = setup(), external = join(s.temp, 'external'); mkdirSync(external);
  if (existsSync(join(s.root, rel))) rmSync(join(s.root, rel), { recursive: true });
  symlinkSync(external, join(s.root, rel));
  bad(install(s, ['--replace'])); assert.deepEqual(readdirSync(external), []); clean(s);
});

test('an unrelated package at the V2 destination is never replaced or archived', () => {
  const s = setup(); mkdirSync(installed(s, ''), { recursive: true });
  writeFileSync(installed(s, 'runtime.mjs'), 'ANOTHER_PACKAGE');
  bad(install(s, ['--replace'])); bad(uninstall(s, ['--apply']));
  assert.equal(readFileSync(installed(s, 'runtime.mjs'), 'utf8'), 'ANOTHER_PACKAGE'); original(s); clean(s);
});

test('V2 install lock prevents concurrent installation and removal', () => {
  const s = setup(); ok(install(s)); const lock = join(s.root, '.azpr-v2-install.lock'); mkdirSync(lock);
  bad(install(s, ['--replace'])); bad(uninstall(s, ['--apply']));
  assert.ok(existsSync(lock)); assert.ok(existsSync(installed(s, 'runtime.mjs'))); original(s);
});

test('a V1 install lock is preserved and prevents V2 installation', () => {
  const s = setup(); const lock = join(s.root, '.azpr-install.lock'); mkdirSync(lock);
  bad(install(s)); assert.ok(existsSync(lock)); assert.ok(!existsSync(installed(s, 'runtime.mjs'))); original(s);
});

test('invalid installer arguments do not install files', () => {
  const s = setup();
  for (const args of [['--settings', join(s.temp, 'missing')], ['--unknown'], ['--settings']]) bad(install(s, args));
  assert.ok(!existsSync(installed(s, 'runtime.mjs'))); original(s); clean(s);
});

test('XDG paths with spaces work and JSON strings are never executed', () => {
  const s = setup(), xdg = join(s.temp, 'XDG space'), file = join(s.temp, 'data.json');
  writeFileSync(file, JSON.stringify({ custom: '$(touch never-execute)' }));
  ok(run(join(pkg, 'install.sh'), ['--settings', file], { cwd: s.temp, env: { ...process.env, XDG_CONFIG_HOME: xdg } }));
  assert.equal(JSON.parse(readFileSync(join(xdg, 'opencode', destination, 'settings.json'), 'utf8')).custom, '$(touch never-execute)');
  assert.ok(!existsSync(join(s.temp, 'never-execute')));
});

test('failed replacement restores the original package and settings exactly', () => {
  const s = setup(); ok(install(s, ['--settings', profile(s)]));
  const settings=JSON.parse(readFileSync(installed(s,'settings.json'),'utf8'));
  settings.debug={enabled:true,directory:'A private value that must survive a failed replacement.'};
  writeFileSync(installed(s,'settings.json'),JSON.stringify(settings,null,2)+'\n');
  const files = ['runtime.mjs', 'settings.json', 'plugin.js', 'server.js', 'package.json'];
  const before = files.map(file => readFileSync(installed(s, file), 'utf8'));
  const extra = wrapper(s, '#!/bin/sh\ncase "$1" in --) shift;; esac\ncase "$1" in */new/plugins/azpr-v2) exit 71;; esac\nexec /bin/mv "$@"\n');
  bad(install(s, ['--replace'], extra));
  assert.deepEqual(files.map(file => readFileSync(installed(s, file), 'utf8')), before);
  original(s); clean(s);
});

for (const args of [[], ['--replace']]) test(`a package that is only partly in place when its move fails is removed, and the directory is as it was: ${args[0] ?? 'first installation'}`, () => {
  // Text files only, which tree() compares byte for byte.
  const s = setup(); minimalSource(s);
  if (args.length) ok(install(s, ['--settings', profile(s)]));
  const before = tree(s.root), moved = join(s.temp, 'moved');
  // As a move to another file system that fails midway: some files are at the target, and the source is still whole.
  const extra = wrapper(s, '#!/bin/sh\ncase "$1" in --) shift;; esac\ncase "$1" in */new/plugins/azpr-v2) mkdir "$2" && cp "$1/runtime.mjs" "$1/settings.json" "$2/" && ls "$2" > "$MOVED"; exit 71;; esac\nexec /bin/mv "$@"\n');
  bad(install(s, args, { env: { ...extra.env, MOVED: moved } }));
  assert.equal(readFileSync(moved, 'utf8'), 'runtime.mjs\nsettings.json\n', 'The new package was partly at the target.');
  const after = tree(s.root);
  assert.deepEqual(Object.keys(after), Object.keys(before));
  assert.deepEqual(Object.keys(before).filter(name => after[name] !== before[name]), [], 'Every file has its bytes and its mode.');
});

test('a required file that vanishes after the checks fails the replacement: the original package stays, without a staged copy or a lock', () => {
  const s = setup(); minimalSource(s); ok(install(s, ['--settings', profile(s)]));
  const before = tree(s.root), bin = join(s.temp, 'vanishing-bin'); mkdirSync(bin);
  // The first copy of the installation takes the file away, which the checks before it still found.
  writeFileSync(join(bin, 'cp'), '#!/bin/sh\nrm -f -- "$VANISHES"\nexec /bin/cp "$@"\n');
  chmodSync(join(bin, 'cp'), 0o755);
  // One file of each copy: a module, a prompt and the license.
  for (const file of ['src/diff.mjs', 'src/prompts/dedupe.md', 'LICENSE']) {
    const path = join(s.source, file);
    const result = install(s, ['--replace'], { env: { ...process.env, PATH: bin + ':' + process.env.PATH, VANISHES: path } });
    bad(result);
    assert.ok(result.stderr.includes(path), `${file}: the message names the file by its path.`);
    assert.ok(!existsSync(path), `${file}: it was there for the checks and not for its copy.`);
    assert.deepEqual(tree(s.root), before, `${file}: every file has its bytes and its mode, and nothing is added.`);
    cpSync(join(pkg, file), path);
  }
});

test('failed automatic recovery retains the original package and prints its recovery path', () => {
  const s = setup(), file = profile(s); ok(install(s, ['--settings', file]));
  const raw = readFileSync(file, 'utf8');
  const extra = wrapper(s, '#!/bin/sh\ncase "$1" in --) shift;; esac\ncase "$1" in */new/plugins/azpr-v2|*/previous/plugins/azpr-v2) exit 71;; esac\nexec /bin/mv "$@"\n');
  const result = install(s, ['--replace'], extra); bad(result);
  const recovery = /emergency files retained: ([^\n]+)/.exec(result.stderr)?.[1]; assert.ok(recovery);
  assert.equal(readFileSync(join(recovery, 'previous', destination, 'settings.json'), 'utf8'), raw);
  assert.ok(!existsSync(join(s.root, '.azpr-v2-install.lock')));
  assert.ok(!existsSync(join(s.root, 'azpr-v2-backups'))); original(s);
});

test('missing Python stops before modifying an installed package', () => {
  const s = setup(); ok(install(s)); const before = readFileSync(installed(s, 'settings.json'), 'utf8');
  const bin = join(s.temp, 'without-python'); mkdirSync(bin); symlinkSync('/usr/bin/dirname', join(bin, 'dirname'));
  const result = install(s, ['--replace'], { env: { ...process.env, PATH: bin } }); bad(result); assert.match(result.stderr, /Python 3 is required/);
  assert.equal(readFileSync(installed(s, 'settings.json'), 'utf8'), before); original(s); clean(s);
});

test('credentials, main config backups, unrelated skills, and historical installation backups remain untouched', () => {
  const s = setup();
  const files = ['auth.json', 'opencode.json.backup', 'skills/azure-pr-review/SKILL.md', 'azpr-backups/replaced.historical/settings.json', 'azpr-v2-backups/uninstalled.historical/settings.json'];
  for (const file of files) { mkdirSync(dirname(join(s.root, file)), { recursive: true }); writeFileSync(join(s.root, file), 'DO_NOT_READ_OR_EDIT'); }
  ok(install(s)); ok(install(s, ['--replace']));
  for (const file of files) assert.equal(readFileSync(join(s.root, file), 'utf8'), 'DO_NOT_READ_OR_EDIT');
  assert.deepEqual(readdirSync(join(s.root, 'azpr-backups')), ['replaced.historical']);
  assert.deepEqual(readdirSync(join(s.root, 'azpr-v2-backups')), ['uninstalled.historical']); original(s); clean(s);
});

test('uninstall preview preserves the complete V2 package', () => {
  const s = setup(); ok(install(s)); ok(uninstall(s));
  assert.ok(existsSync(installed(s, 'runtime.mjs'))); assert.ok(!existsSync(join(s.root, 'azpr-v2-backups'))); original(s); clean(s);
});

test('explicit uninstall archives only the V2 package including private settings', () => {
  const s = setup(), file = profile(s); ok(install(s, ['--settings', file]));
  mkdirSync(join(s.root, 'plugins/azpr')); writeFileSync(join(s.root, 'plugins/azpr/settings.json'), 'OLD_PRIVATE_PROFILE');
  ok(uninstall(s, ['--apply']));
  assert.ok(!existsSync(installed(s, 'runtime.mjs')));
  const archives = readdirSync(join(s.root, 'azpr-v2-backups')); assert.equal(archives.length, 1);
  const archive = join(s.root, 'azpr-v2-backups', archives[0], destination);
  assert.equal(readFileSync(join(archive, 'settings.json'), 'utf8'), readFileSync(file, 'utf8'));
  assert.ok(statSync(join(archive, 'server.js')).isFile());
  assert.equal(readFileSync(join(s.root, 'plugins/azpr/settings.json'), 'utf8'), 'OLD_PRIVATE_PROFILE'); original(s); clean(s);
});

test('failed uninstall leaves the installed package available', () => {
  const s = setup(); ok(install(s));
  const extra = wrapper(s, '#!/bin/sh\nexit 71\n');
  bad(uninstall(s, ['--apply'], extra));
  assert.ok(existsSync(installed(s, 'settings.json'))); assert.deepEqual(readdirSync(join(s.root, 'azpr-v2-backups')), []); original(s); clean(s);
});

test('uninstall refuses a symlinked archive destination without moving the package', () => {
  const s = setup(); ok(install(s)); const external = join(s.temp, 'external'); mkdirSync(external);
  symlinkSync(external, join(s.root, 'azpr-v2-backups'));
  bad(uninstall(s, ['--apply'])); assert.ok(existsSync(installed(s, 'runtime.mjs'))); assert.deepEqual(readdirSync(external), []); original(s); clean(s);
});

test('uninstall without a V2 installation preserves old integrations and creates no archive', () => {
  const s = setup(); mkdirSync(join(s.root, 'plugins/azpr')); writeFileSync(join(s.root, 'plugins/azpr/settings.json'), 'OLD_PROFILE');
  ok(uninstall(s, ['--apply']));
  assert.equal(readFileSync(join(s.root, 'plugins/azpr/settings.json'), 'utf8'), 'OLD_PROFILE');
  assert.ok(!existsSync(join(s.root, 'azpr-v2-backups'))); original(s); clean(s);
});

test('a configured PAT survives replacement byte for byte and is never printed', () => {
  const s = setup(), file = profile(s); ok(install(s, ['--settings', file]));
  const before = readFileSync(installed(s, 'settings.json'), 'utf8');
  const again = install(s, ['--replace']); ok(again);
  assert.doesNotMatch(again.stdout + again.stderr, /team-private-pat/);
  assert.equal(readFileSync(installed(s, 'settings.json'), 'utf8'), before);
  assert.equal(JSON.parse(before).azure.pat, TEAM_PAT);
  assert.equal(statSync(installed(s, 'settings.json')).mode & 0o777, 0o600);
  original(s); clean(s);
});

test('a closed output pipe never leaves a lock or a staged copy of private settings', () => {
  const s = setup(); ok(install(s, ['--settings', profile(s)]));
  const quoted = value => `'${value.replaceAll("'", "'\\''")}'`;
  for (const args of [['--replace'], ['--replace', '--settings', profile(s)]]) {
    // `head -c 1` closes the pipe after one byte, as `| head -1` did in a live run.
    const result = spawnSync('/bin/sh', ['-c', `sh ${quoted(join(pkg, 'install.sh'))} --config-dir ${quoted(s.root)} ${args.map(quoted).join(' ')} 2>&1 | head -c 1 >/dev/null`], { encoding: 'utf8', timeout: 15000 });
    assert.equal(result.status, 0, result.stderr);
    clean(s);
    assert.ok(existsSync(installed(s, 'runtime.mjs')) && existsSync(installed(s, 'settings.json')));
    assert.equal(statSync(installed(s, 'settings.json')).mode & 0o777, 0o600);
  }
  const removal = spawnSync('/bin/sh', ['-c', `sh ${quoted(join(pkg, 'uninstall.sh'))} --config-dir ${quoted(s.root)} --apply 2>&1 | head -c 1 >/dev/null`], { encoding: 'utf8', timeout: 15000 });
  assert.equal(removal.status, 0, removal.stderr);
  clean(s);
  assert.ok(!existsSync(installed(s, 'runtime.mjs')), 'The package was archived.');
});

// A configuration directory with modes of its own, whatever the umask of the test run: open, group-writable and
// private entries, so that a mode that is narrowed shows as well as one that is widened.
function modesOf(s) {
  mkdirSync(join(s.root, 'skills/mine'), { recursive: true });
  writeFileSync(join(s.root, 'skills/mine/SKILL.md'), 'Original skill\n');
  writeFileSync(join(s.root, 'auth.json'), 'Private to the person\n');
  for (const [rel, mode] of [['', 0o755], ['opencode.json', 0o644], ['plugins', 0o775], ['plugins/another.js', 0o664], ['commands', 0o755],
    ['commands/my-command.md', 0o755], ['skills', 0o755], ['skills/mine', 0o700], ['skills/mine/SKILL.md', 0o644], ['auth.json', 0o600]]) chmodSync(join(s.root, rel), mode);
}
// Every entry that is not AZPR's own, with its mode and its content; the directory itself is the first.
function unrelatedFiles(s) {
  const own = name => name.startsWith(`${destination}/`) || name.startsWith('azpr-v2-backups/');
  return { './': statSync(s.root).mode & 0o777, ...Object.fromEntries(Object.entries(tree(s.root)).filter(([name]) => !own(name))) };
}

test('an installation and a replacement leave every unrelated file and directory its mode and its content', () => {
  const s = setup(); modesOf(s);
  const before = unrelatedFiles(s);
  for (const args of [[], ['--replace']]) {
    ok(install(s, args));
    assert.ok(existsSync(installed(s, 'runtime.mjs')));
    assert.deepEqual(unrelatedFiles(s), before, `${args[0] ?? 'first installation'}: the installer changed an unrelated entry.`);
  }
});

test('an uninstall leaves every unrelated file and directory its mode and its content', () => {
  const s = setup(); ok(install(s)); modesOf(s);
  const before = unrelatedFiles(s);
  ok(uninstall(s, ['--apply']));
  assert.ok(!existsSync(installed(s, '')), 'The package was archived.');
  assert.deepEqual(unrelatedFiles(s), before, 'The uninstaller changed an unrelated entry.');
});

for (const [rel, message] of [['plugin/azpr/settings.json', /Conflicting integration path/], ['agent/azpr-review.md', /Conflicting agent file/]]) {
  test(`an old integration in a singular directory is a conflict and is preserved even with --replace: ${rel}`, () => {
    const s = setup(), file = join(s.root, rel); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, 'EXISTING_PRIVATE_CONTENT');
    const result = install(s, ['--replace']);
    assert.notEqual(result.status, 0, `${rel} did not stop the installer.`);
    assert.match(result.stderr, message); assert.doesNotMatch(result.stdout + result.stderr, /EXISTING_PRIVATE_CONTENT/);
    assert.equal(readFileSync(file, 'utf8'), 'EXISTING_PRIVATE_CONTENT');
    assert.ok(!existsSync(installed(s, ''))); original(s); clean(s);
  });
}

// The agent key stands in a file that another test shows is read, and config.json holds a command key that another
// test shows is reserved: each row fails for its own side alone.
for (const [side, rel, value] of [
  ['an agent key azpr-*', 'opencode.jsonc', { agent: { 'azpr-review-reviewer': { model: 'EXISTING_PRIVATE_CONTENT' } } }],
  ['a reserved key in config.json', 'config.json', { command: { 'pr-review': { template: 'EXISTING_PRIVATE_CONTENT' } } }],
]) test(`${side} stops installation without editing the configuration`, () => {
  const s = setup(), file = join(s.root, rel), content = `${JSON.stringify(value)}\n`; writeFileSync(file, content);
  const result = install(s, ['--replace']);
  assert.notEqual(result.status, 0, `${side} did not stop the installer.`);
  assert.match(result.stderr, /Reserved command\/agent keys/); assert.doesNotMatch(result.stdout + result.stderr, /EXISTING_PRIVATE_CONTENT/);
  assert.equal(readFileSync(file, 'utf8'), content);
  assert.ok(!existsSync(installed(s, ''))); original(s); clean(s);
});

for (const rel of ['commands', 'command', 'plugin']) test(`a symbolic link at an integration directory stops installation and stays as it is: ${rel}`, () => {
  const s = setup(), external = join(s.temp, 'external'), link = join(s.root, rel); mkdirSync(external);
  rmSync(link, { recursive: true, force: true }); symlinkSync(external, link);
  const result = install(s, ['--replace']);
  assert.notEqual(result.status, 0, `A linked ${rel} did not stop the installer.`);
  assert.match(result.stderr, /Symlinked integration directory/);
  assert.equal(readlinkSync(link), external); assert.deepEqual(readdirSync(external), []);
  assert.ok(!existsSync(installed(s, ''))); clean(s);
});

test('the number of files that the manual-copy section states is the number it lists', () => {
  const text = readFileSync(join(pkg, 'docs', 'INSTALLING.md'), 'utf8');
  const section = text.slice(text.indexOf('### Manual copying without Git'));
  const stated = /These \*\*(\d+) files\*\*/.exec(section)?.[1], listed = /```text\n([\s\S]*?)\n```/.exec(section)[1].trim().split('\n');
  assert.equal(Number(stated), listed.length, 'The stated number is not the number of listed files.');
});
