import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import babel from '@babel/core';
import { TESTED_HOST_VERSION, MINIMUM_HOST_VERSION } from '../src/host.mjs';
import { SETUP_RPC } from '../src/tui-setup.mjs';
import { compiledView } from './view-compiled.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));

/** The files under a directory of the repository, by their paths from its root. */
const filesUnder = directory => readdirSync(new URL(`../${directory}`, import.meta.url), { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? filesUnder(`${directory}${entry.name}/`) : [directory + entry.name]);
/** The repository's text files: those at its root and in its directories, without what .gitignore names there. */
function publicFiles() {
  const ignored = new Set(read('.gitignore').split('\n')), atRoot = readdirSync(new URL('../', import.meta.url), { withFileTypes: true });
  return [...atRoot.filter(entry => entry.isFile() && !ignored.has(entry.name)).map(entry => entry.name), ...['.github/', 'config/', 'docs/', 'scripts/', 'src/', 'tests/'].flatMap(filesUnder)]
    .filter(path => /\.(?:md|m?js|jsx|json|ya?ml|sh|py)$/.test(path));
}
const parsed = (path, text = read(path)) => babel.parseSync(text, { filename: path, sourceType: 'module', configFile: false, babelrc: false, parserOpts: { plugins: path.endsWith('.jsx') ? ['jsx'] : [] } });

test('the npm package is publishable and carries the runtime entry', () => {
  assert.equal(pkg.name, 'opencode-azure-devops-pr-review');
  assert.equal(pkg.private, undefined, 'npm refuses to publish a private package');
  assert.equal(pkg.publishConfig?.access, 'public');
  // The server part, and the part OpenCode's terminal UI loads by itself when the plugin is active.
  // The terminal part is the view's JSX source, which the host compiles when it loads it: the package holds no
  // compiled copy that could differ from it.
  assert.deepEqual(pkg.exports, { '.': './server.js', './tui': './src/tui-view.jsx' });
  assert.ok(!existsSync(new URL('../src/tui.js', import.meta.url)), 'No compiled view is kept beside its source.');
  assert.equal(pkg.scripts?.['build:tui'], undefined, 'Nothing is built for the package.');
  assert.equal(pkg.repository?.url, 'git+https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2.git');
  // The runtime plus the README and license; npmjs.com resolves the README's links and images on GitHub, where the
  // changelog it links stays.
  assert.deepEqual(pkg.files, ['server.js', 'src/', 'README.md', 'LICENSE']);
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) assert.equal(pkg[field], undefined, field);
  for (const hook of ['preinstall', 'install', 'postinstall', 'prepare', 'prepack', 'postpack', 'prepublishOnly']) assert.equal(pkg.scripts?.[hook], undefined, hook);
  // Only the compiler of the terminal panel's JSX, at exact versions, for the name check and the view's tests; npm
  // installs none of it with the package.
  assert.deepEqual(pkg.devDependencies, { '@babel/core': '7.29.7', 'babel-preset-solid': '1.9.16' });
});

test('the tested OpenCode release is chosen in one place: the README shows it, CI and CONTRIBUTING read it', () => {
  // TESTED_HOST_VERSION in src/host.mjs is the selection; a move of the tested host changes it and the README.
  const readme = read('README.md');
  const badge = /^\[!\[Tested with OpenCode ([^\]]+)\]\(https:\/\/img\.shields\.io\/badge\/OpenCode-([^%)]+)%20tested-blue\)\]\(docs\/VALIDATION\.md\)$/m.exec(readme);
  assert.deepEqual(badge?.slice(1), [TESTED_HOST_VERSION, TESTED_HOST_VERSION], 'The README badge shows the tested release.');
  const row = /^\| OpenCode \| \*\*OpenCode CLI ([^*]+)\*\* \(`@opencode\/cli`; V2 plugin API\), the one release AZPR is tested with\./m.exec(readme);
  assert.equal(row?.[1], TESTED_HOST_VERSION, 'The Compatibility row names the tested release.');
  // The earliest supported release is MINIMUM_HOST_VERSION, which the same row names; /pr-check warns below it.
  const least = /^\| OpenCode \| .* AZPR needs \*\*OpenCode ([^* ]+) or later\*\*: on an earlier release `\/pr-check` warns in its OpenCode row\./m.exec(readme);
  assert.equal(least?.[1], MINIMUM_HOST_VERSION, 'The Compatibility row names the earliest supported release.');
  // A host version written into the workflow or the contributor's command, or the latest one, is another selection.
  const reads = "import('./src/host.mjs').then(m => process.stdout.write(m.TESTED_HOST_VERSION))";
  for (const [path, variable] of [['.github/workflows/ci.yml', 'version'], ['CONTRIBUTING.md', 'AZPR_HOST_VERSION']]) {
    const text = read(path);
    assert.doesNotMatch(text, /@opencode\/cli@(?!\$)/, `${path} installs no host version of its own.`);
    assert.ok(text.includes(`${variable}=$(node --input-type=module -e "${reads}")`), `${path} reads the tested release from src/host.mjs.`);
    assert.ok(text.includes(`"@opencode/cli@$${variable}"`), `${path} installs the release it read.`);
  }
});

test('CI installs the tested host with one binary, that of the platform its jobs run on, at the release it read', () => {
  // With another release of the binary, or none, npm passes all the same: the host's install script then downloads
  // the right one by itself. Without --omit=optional npm downloads every build for Linux x64.
  const installs = read('.github/workflows/ci.yml').split('\n').filter(line => line.includes('@opencode/cli')).map(line => line.trim());
  assert.deepEqual(installs, ['npm install --prefix "$RUNNER_TEMP/azpr-host" --no-audit --no-fund --omit=optional "@opencode/cli@$version" "@opencode/cli-linux-x64@$version"']);
});

/**
 * The blocks of a file in which a statement about a release stands: of a page its paragraphs, list items and table
 * rows, of any other file its comments, and each line of code by itself (`code`).
 */
function statements(path, text) {
  const blocks = [];
  let open = null;
  for (const raw of text.split('\n')) {
    const comment = path.endsWith('.md') ? null : /^\s*(?:\/\/|\/?\*+|#)(.*)$/.exec(raw);
    const code = !path.endsWith('.md') && !comment;
    const line = (comment ? comment[1] : raw).trim();
    if (!line) { open = null; continue; }
    if (code || !open || /^(?:[-*] |\||\d+\. )/.test(line)) blocks.push(open = { code, text: line });
    else open.text += ` ${line}`;
    if (code) open = null;
  }
  return blocks;
}
/**
 * The statements of a file that name the release `version` of OpenCode as something else than what was measured on it
 * or what changed with it. A measurement says so in its sentence, or its paragraph has a date.
 */
function namesTestedHost(path, text, version) {
  const v = `v?${version.replaceAll('.', '\\.')}(?!\\.?\\d)`;
  const named = new RegExp(`(?<![\\d.])${v}`);
  const claimed = new RegExp(`\\btest(?:ed|s)?\\b(?:(?!\\b(?:measured|tried|seen)\\b).)*?(?<![\\d.])${v}`, 'i');
  const measured = new RegExp(`\\b(?:measured|tried|seen) on\\b.*?(?<![\\d.])${v}`, 'i');
  const changed = new RegExp(`\\b(?:from|through) (?:OpenCode )?${v}|(?<![\\d.])${v} (?:added|changed|dropped|fixed|introduced|removed|renamed)\\b`, 'i');
  return statements(path, text).filter(block => named.test(block.text)).flatMap(block => block.code ? [block.text] : block.text.split(/(?<=[.;]\)?) /).filter(sentence =>
    named.test(sentence) && (claimed.test(sentence) || !(measured.test(sentence) || changed.test(sentence) || /\b\d{4}-\d{2}-\d{2}\b/.test(block.text)))));
}

test('the tested OpenCode release is named nowhere but in its constant, the README\'s two places and dated records', () => {
  // Dated records say what ran on which release: VALIDATION and its history, the changelog and the release notes.
  const dated = /^(?:CHANGELOG\.md|docs\/VALIDATION(?:_HISTORY)?\.md|docs\/releases\/.+)$/;
  // The places that have to name it (the test above holds the README's two), each a line as it begins.
  const places = { 'src/host.mjs': ['export const TESTED_HOST_VERSION = '], 'README.md': ['[![Tested with OpenCode ', '| OpenCode | **OpenCode CLI '] };
  for (const path of publicFiles()) {
    // The lock file names the versions of npm packages.
    if (dated.test(path) || path === 'package-lock.json') continue;
    const text = read(path).split('\n').filter(line => !places[path]?.some(start => line.startsWith(start))).join('\n');
    // A test's code compares versions; what its comments say is held like any other text.
    const found = path.startsWith('tests/') ? statements(path, text).filter(block => !block.code).flatMap(block => namesTestedHost('comment.md', block.text, TESTED_HOST_VERSION)) : namesTestedHost(path, text, TESTED_HOST_VERSION);
    assert.deepEqual(found, [], `${path} names the tested release: refer to TESTED_HOST_VERSION or link the README's Compatibility row, and say "measured on" of a measurement.`);
  }
  const found = (text, path = 'page.md') => namesTestedHost(path, text, '7.8.9').length;
  for (const text of ['This guide was tested with OpenCode 7.8.9.', 'AZPR needs OpenCode\n7.8.9.', 'Tested on 2026-01-02 with v7.8.9.', 'The tested version (7.8.9) was measured on Linux.', '| Host | 7.8.9 |', 'Measured on 7.8.8. Install 7.8.9.']) assert.equal(found(text), 1, `found: ${text}`);
  for (const text of ['Seen from 7.8.0 to the tested version, measured on 7.8.0\nand 7.8.9.', 'OpenCode 7.8.9 removed it.', 'Through 7.8.8 it waited; from 7.8.9 it goes on.', 'On 2026-01-02 both ran.\n7.8.9 served it.', 'OpenCode 17.8.9 and 7.8.90.']) assert.equal(found(text), 0, `let through: ${text}`);
  assert.equal(found("const host = '7.8.9'; // measured on 7.8.9", 'src/x.mjs'), 1, 'A version in code is another selection, whatever its comment says.');
});

test('public pages, prompts and comments are in English: no Chinese, Japanese or Korean outside the samples listed here', () => {
  // What AZPR writes in another language and a page or prompt quotes. The strings of the sources are its output.
  const samples = {
    'CHANGELOG.md': ['已達結案條件'],
    'docs/COMMENTING.md': ['AI 審查，非人工審查或核准。審查方式：發現由審查者依原始碼自行查證，沒有另外的驗證。模型：…', '其他位置'],
    'src/prompts/comment-plan.md': ['補充問題說明', '改善建議'],
  };
  const other = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  for (const path of publicFiles()) {
    const source = read(path);
    if (!other.test(source)) continue;
    const parts = /\.(?:m?js|jsx)$/.test(path) ? parsed(path, source).comments.map(comment => comment.value) : [source];
    const lines = parts.flatMap(text => (samples[path] ?? []).reduce((rest, sample) => rest.replaceAll(sample, ''), text).split('\n'));
    assert.deepEqual(lines.filter(line => other.test(line)), [], `${path} is written in English; a sample of AZPR's own output is listed in this test.`);
  }
});

/** The modules a source file loads: by an import, by an export from another module, or at run time. */
function modulesLoaded(path, text = read(path)) {
  const loaded = [];
  // Every node, without the scopes that `traverse` works out and nothing here reads.
  babel.types.traverseFast(parsed(path, text), node => {
    if (/^(?:ImportDeclaration|ExportNamedDeclaration|ExportAllDeclaration)$/.test(node.type)) { if (node.source) loaded.push(node.source.value); }
    else if (/^Import(?:Expression)?$/.test(node.type)) loaded.push('import()');
  });
  return loaded;
}

test('the terminal part is shipped as its JSX source and binds only what OpenCode provides', () => {
  assert.ok(existsSync(new URL('../src/tui-view.jsx', import.meta.url)), 'The package\'s terminal part is the view\'s source.');
  // What is checked is the view as the host's compiler leaves it, in the compiler's formatting: a check of the
  // source's own text is passed by writing the same thing another way (a line break, a space before a dot).
  const view = compiledView();
  const imports = [...view.matchAll(/^import\s+(?:\{([^}]*)\}|[\w$]+)\s+from\s+"([^"]+)";?$/gm)].map(([, names = '', source]) => ({ source, names: names.split(',').map(name => name.trim().split(/\s+as\s+/)[0]).filter(Boolean) }));
  assert.equal(imports.length, [...view.matchAll(/^\s*import\b/gm)].length, 'Every import has the plain form the host rewrites to its own modules.');
  assert.doesNotMatch(view, /\bimport\(|\brequire\(/, 'The view loads nothing at run time.');
  // The host hands a plugin its own copies of these; a copy of its own would be a second renderer.
  assert.deepEqual([...new Set(imports.map(item => item.source))].sort(), ['./tui-actions.mjs', './tui-model.mjs', './tui-setup.mjs', '@opentui/core', '@opentui/solid', 'solid-js']);
  // Of the renderer the view takes what the compiler puts in for its JSX, and nothing by a name of its own.
  const helpers = new Set(['createComponent', 'createElement', 'createTextNode', 'effect', 'insert', 'insertNode', 'memo', 'mergeProps', 'setProp', 'spread', 'use']);
  for (const name of imports.filter(item => item.source === '@opentui/solid').flatMap(item => item.names)) assert.ok(helpers.has(name), `@opentui/solid: ${name} is one of the universal renderer's helpers`);
  assert.doesNotMatch(read('src/tui-view.jsx'), /@opentui\/solid["']/, 'The source imports nothing of the renderer itself: its helpers are the compiler\'s to add.');
  // Solid's control flow comes from solid-js: the compiler would otherwise expect it from the renderer.
  const solid = imports.filter(item => item.source === 'solid-js').flatMap(item => item.names);
  for (const name of ['For', 'Show']) assert.ok(solid.includes(name), `${name} is imported from solid-js`);
  assert.deepEqual(modulesLoaded('src/tui-model.mjs'), [], 'What the panel shows is worked out without any import.');
  assert.deepEqual(modulesLoaded('src/tui-setup.mjs'), [], 'What setup asks is worked out without any import.');
  assert.deepEqual(modulesLoaded('src/tui-actions.mjs'), [], 'What the panel\'s rows do is worked out without any import.');
  for (const text of ["import './x.mjs';", "import { a } from './x.mjs';", "export { a } from './x.mjs';", "export * from './x.mjs';", "const a = await import('./x.mjs');"]) assert.equal(modulesLoaded('x.mjs', text).length, 1, `it loads a module: ${text}`);
  const parts = view + read('src/tui-model.mjs') + read('src/tui-setup.mjs') + read('src/tui-actions.mjs');
  assert.doesNotMatch(parts, /settings\.json|node:fs|process\.env/, 'The terminal part reads no file and no environment.');
  // Setup's dialogs talk to the server part only, over AZPR's own RPC, and nothing asks Azure DevOps anything.
  assert.doesNotMatch(parts, /\bfetch\(|dev\.azure\.com\/[^{<]|session\.(?:prompt|synthetic)\b/, 'The terminal part asks Azure DevOps nothing and sends no prompt or notice.');
  // One place sends a command of the server part: the steps at the panel's foot, which a person picks. What they
  // send is made in tui-actions.mjs, of two commands and no other: /pr-comment for what a review or a preview
  // offers, and /pr-stop for the run under way, made in one place of that run's ID alone. The one command it does not
  // make is the next round's: the runtime wrote it, tui-model.mjs lets through one of the three review commands with
  // `--since` and a comment flag alone, and the step hands it on as it is. Setup and the model of the panel send
  // nothing.
  assert.equal([...view.matchAll(/session\.command\(/g)].length, 1, 'The view sends a command in one place.');
  assert.doesNotMatch(read('src/tui-model.mjs') + read('src/tui-setup.mjs') + read('src/tui-actions.mjs'), /session\.command\b/);
  assert.deepEqual([...new Set([...read('src/tui-actions.mjs').matchAll(/name: '([^']+)'/g)].map(match => match[1]))].sort(), ['pr-comment', 'pr-stop'], 'The steps make /pr-comment or /pr-stop and nothing else.');
  assert.deepEqual([...read('src/tui-actions.mjs').matchAll(/\bname: (?!')([^}]*)\}/g)].map(match => match[1].trim()), ['again.name, text: again.text'], 'What is not made here is the next round\'s command, as the runtime wrote it.');
  assert.deepEqual([...read('src/tui-model.mjs').matchAll(/^const NEXT_ROUND = (.+);$/gm)].map(match => match[1].match(/^\/\^\\\/\(pr-\(\?:([a-z|]+)\)\) .* --since \(([a-z|-]+)\)\)\$\/$/)?.slice(1)), [['review|quick|deep', '--preview|--publish|--no-comment']],
    'The next round is a review command with --since and one comment flag, from its first character to its last.');
  assert.deepEqual([...read('src/tui-actions.mjs').matchAll(/name: 'pr-stop'[^}]*/g)].map(match => match[0].trim()), ["name: 'pr-stop', text: next.stop"], '/pr-stop names the run it was offered for, and nothing else.');
  // One command of its own, to show or hide the panel. Whether the panel opens by itself is a setting of AZPR
  // (terminalPanel), which reaches it with the notices: it keeps no preference of its own.
  assert.deepEqual([...view.matchAll(/slash:\s*\{\s*name:\s*"([^"]+)"/g)].map(match => match[1]), ['pr-panel']);
  assert.doesNotMatch(view, /\.storage\b/, 'The terminal part stores nothing.');
});

test('the package ships the runtime\'s sources and prompts from src/ and nothing else', () => {
  // `files` names src/ as a whole, so whatever lies there is published: a schema, a recording or a private file too.
  const shipped = /^src\/(?:[\w-]+\.mjs|plugin\.js|tui-view\.jsx|prompts\/[\w-]+\.md)$/;
  assert.deepEqual(filesUnder('src/').filter(path => !shipped.test(path)), [], 'src/ holds modules, the view and prompts alone, since npm publishes all of it.');
});

/** A step's script of a workflow as the runner gets it: the lines under its `run: |`, without their indentation. */
function stepScript(workflow, name) {
  const lines = workflow.split('\n');
  const at = lines.findIndex(line => line.startsWith(`      - name: ${name}`));
  assert.ok(at >= 0, `the workflow has the step "${name}"`);
  const run = lines.findIndex((line, index) => index > at && line === '        run: |');
  const body = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() && !line.startsWith('          ')) break;
    body.push(line.slice(10));
  }
  return body.join('\n');
}

/**
 * This process's environment without what selects a Git repository (GIT_DIR, GIT_INDEX_FILE, GIT_WORK_TREE and the
 * rest): a test run from a Git hook inherits them, and the fixtures' git would then work on the caller's repository.
 */
const ownGit = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

/** git in a fixture's own repository, without the hooks a person's own configuration may name. */
const gitIn = repo => (...args) => {
  const result = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'init.defaultBranch=main', ...args], { encoding: 'utf8', env: ownGit() });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

/** Runs a script as the runner does under `shell: bash` (bash -e with pipefail), with stand-ins first on PATH. */
function runStep(script, { cwd, env = {}, stubs = {} }) {
  const bin = mkdtempSync(join(tmpdir(), 'azpr-publish-bin-'));
  try {
    for (const [name, body] of Object.entries(stubs)) {
      writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    }
    return spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], { cwd, encoding: 'utf8', env: { ...ownGit(), PATH: `${bin}:${process.env.PATH}`, ...env } });
  } finally { rmSync(bin, { recursive: true, force: true }); }
}

test('CI runs every host fixture, and the check that main requires passes only where every job passed', () => {
  const workflow = read('.github/workflows/ci.yml');
  // A pull request's run tests a branch. A push starts a run on main and for a v* tag only, and the one on main must
  // stay: the publication waits for a run that a push of the tagged commit started.
  assert.equal(/^on:\n([\s\S]*?)\n(?=\S)/m.exec(workflow)?.[1].replace(/\n+$/, ''), "  push:\n    branches:\n      - main\n    tags:\n      - 'v*'\n  pull_request:",
    'A push to main, a pushed v* tag and a pull request start it.');
  // Each host fixture run that CONTRIBUTING lists, once, whichever job runs it: moving runs between jobs loses none.
  const fixtures = text => [...text.matchAll(/^\s*(?:run: )?node (tests\/host-v2-[\w-]+\.mjs) "\$(?:AZPR_TEST_HOST|RUNNER_TEMP\/azpr-host\/node_modules\/\.bin\/opencode)"((?: --[\w-]+)*)$/gm)].map(match => match[1] + match[2]).sort();
  const listed = fixtures(read('CONTRIBUTING.md'));
  assert.ok(listed.length > 0 && new Set(listed).size === listed.length, 'CONTRIBUTING lists each fixture run once.');
  assert.deepEqual(fixtures(workflow), listed, 'CI runs each fixture run that CONTRIBUTING lists, once.');
  // The checks and the unit tests, each a step that nothing skips.
  const steps = workflow.split(/^ {6}- /m).slice(1);
  for (const command of ['npm run check', 'npm test']) {
    const running = steps.filter(step => step.split('\n').some(line => line.trim() === `run: ${command}`));
    assert.equal(running.length, 1, `CI runs \`${command}\` in one step.`);
    assert.doesNotMatch(running[0], /^\s*if:/m, `CI runs \`${command}\` whatever the event.`);
  }
  // The jobs run side by side. main's ruleset requires the check of one name, and a job that is skipped counts as
  // passed there: the job of that name waits for every other job, runs whatever became of them, and fails unless
  // every one of them passed. A job or step that may fail and pass would pass it a failure.
  const jobs = workflow.slice(workflow.indexOf('\njobs:\n') + 1).split(/^(?=  [\w-]+:$)/m).slice(1)
    .map(block => ({ id: /^ {2}([\w-]+):$/m.exec(block)[1], name: /^ {4}name: (.+)$/m.exec(block)?.[1], block }));
  const required = jobs.filter(job => job.name?.includes('Ubuntu 22.04 / Node 22'));
  assert.equal(required.length, 1, 'One job carries the name of the required check.');
  const [all] = required;
  // GitHub creates that job only once the others have ended. A pull request's run gives it the required name, and the
  // run that a push of the same commit starts names it apart: a merge tried between two checks of that name, the
  // second just created and still running, is refused, and GitHub then turns auto-merge off.
  const names = /^\$\{\{ github\.event_name == 'pull_request' && '([^']+)' \|\| '([^']+)' \}\}$/.exec(all.name);
  assert.equal(names?.[1], 'Ubuntu 22.04 / Node 22', 'A pull request\'s run gives it the name of the required check.');
  assert.ok(!names[2].includes('Ubuntu 22.04 / Node 22'), 'A push\'s run names it apart.');
  assert.match(all.block, /^ {4}if: always\(\)$/m, 'It runs whatever became of the other jobs.');
  assert.deepEqual(/^ {4}needs: \[([^\]]*)\]$/m.exec(all.block)?.[1].split(',').map(id => id.trim()).sort(), jobs.filter(job => job !== all).map(job => job.id).sort(), 'It waits for every other job.');
  assert.match(all.block, /^ {10}RESULTS: \$\{\{ join\(needs\.\*\.result, ' '\) \}\}$/m, 'It reads the result of every job it waits for.');
  assert.doesNotMatch(workflow, /continue-on-error/, 'No job or step passes where it failed.');
  const passes = results => runStep(stepScript(workflow, 'Every other job passed'), { cwd: tmpdir(), env: { RESULTS: results } }).status === 0;
  assert.equal(passes('success success success'), true);
  for (const results of ['success failure success', 'success skipped', 'cancelled success', '']) assert.equal(passes(results), false, `results: "${results}"`);
});

test('a release tag publishes the npm package through trusted publishing, with no stored token', () => {
  // npmjs.com trusts this file in the AZPR environment; the repository lets only v* tags use that environment.
  const workflow = read('.github/workflows/publish.yml');
  assert.equal(/^on:\n([\s\S]*?)\n(?=\S)/m.exec(workflow)?.[1].replace(/\n+$/, ''), "  push:\n    tags:\n      - 'v*'", 'Only a pushed v* tag starts it, and nothing else does.');
  assert.match(workflow, /^    environment: AZPR$/m, 'It runs in the environment that npmjs.com trusts.');
  assert.match(workflow, /^      id-token: write$/m, 'It asks GitHub for the short-lived OpenID Connect token.');
  assert.match(workflow, /^      actions: read$/m, 'It may read the runs of ci.yml.');
  assert.doesNotMatch(workflow, /secrets\.|NODE_AUTH_TOKEN|_authToken/, 'It names no stored token.');
  assert.match(workflow, /^    defaults:\n      run:\n        shell: bash$/m, 'Its steps run under bash -e with pipefail.');
  assert.match(workflow, /^  group: publish-\$\{\{ github\.ref_name \}\}$/m, 'Runs of different tags do not replace each other.');
  // The order of the steps: the guard, the wait for CI, the checks, then the publication.
  const order = ['The tag names the package version', 'Wait until CI has passed', 'Run the checks and tests', 'Publish a clean export of the tag'].map(name => workflow.indexOf(`      - name: ${name}`));
  assert.ok(order.every((at, index) => at > 0 && (index === 0 || at > order[index - 1])), `The steps keep their order: ${order}`);
  assert.match(stepScript(workflow, 'Wait until CI has passed'), /repos\/\$GITHUB_REPOSITORY\/actions\/workflows\/ci\.yml\/runs" -f head_sha="\$GITHUB_SHA" -f event=push /, 'It reads the runs of ci.yml that a push of the tagged commit started.');
  // What the steps' scripts take for given, which their own tests supply: the history of main, and gh's credential.
  assert.match(workflow, /^      - uses: actions\/checkout@[0-9a-f]{40} # v\S+\n        with:\n          fetch-depth: 0\n/m, 'The checkout fetches the history, so that origin/main is there for the guard.');
  assert.match(workflow, /^      - name: Wait until CI has passed[^\n]*\n        env:\n          GH_TOKEN: \$\{\{ github\.token \}\}\n/m, 'gh reads the runs with the job\'s token.');
  assert.match(stepScript(workflow, 'Publish a clean export of the tag'), /\ncd "\$package"\n(?:npm (?!publish)[^\n]*\n)*npm publish --access public\n?$/, 'It publishes from the export, and nothing after that in its step.');
  // Nothing runs after the publication, in this job or another: a failure after it would leave a version that is
  // already on the registry under a failed run (docs/RELEASING.md says what to do then).
  const jobs = workflow.slice(workflow.indexOf('\njobs:\n') + 1);
  assert.deepEqual(jobs.match(/^  [\w-]+:$/gm), ['  publish:'], 'The workflow has one job.');
  assert.doesNotMatch(jobs.slice(jobs.indexOf('      - name: Publish a clean export of the tag') + 1), /^      - /m, 'Publication is the job\'s last step.');
});

test('the publication waits until CI has passed on the tagged commit, and stops where it did not', () => {
  const script = stepScript(read('.github/workflows/publish.yml'), 'Wait until CI has passed');
  const sha = 'a'.repeat(40);
  // gh answers only the request the step must make, word for word: a GET of the runs of ci.yml that a push of the
  // tagged commit started, a hundred to a page. It answers with the API's JSON, one answer per call (FAIL: the
  // request fails); any other request fails. The step's own projection of that JSON runs.
  const gh = [
    'request="api -X GET repos/owner/repository/actions/workflows/ci.yml/runs -f head_sha=$GITHUB_SHA -f event=push -f per_page=100"',
    'if [ "$*" != "$request" ]; then echo "not the request for the runs: $*" >&2; exit 2; fi',
    'n=$(cat "$ANSWERS.n" 2>/dev/null || echo 1); echo $((n + 1)) > "$ANSWERS.n"',
    'line=$(sed -n "${n}p" "$ANSWERS"); if [ "$line" = FAIL ]; then exit 1; fi; printf "%s\\n" "$line"'].join('\n');
  // The step's projection runs in the real node. An answer equal to the one before it gets that one's output, so that
  // ninety equal answers do not start ninety processes. That holds only for a projection that works from its standard
  // input alone: of the names it does not declare it may use these, and of `process` its standard input.
  const projections = [...script.matchAll(/\bnode -e '([^']*)'/g)].map(match => match[1]);
  assert.deepEqual([projections.length, script.match(/\bnode\b/g).length], [1, 1], 'The step starts node in one place, with its script on the command line.');
  let outside;
  babel.traverse(parsed('projection.mjs', projections[0]), { Program(path) { outside = Object.keys(path.scope.globals); } });
  assert.deepEqual(outside.filter(name => !['JSON', 'console', 'process'].includes(name)), [], 'The projection uses nothing but its input.');
  assert.deepEqual(modulesLoaded('projection.mjs', projections[0]), [], 'The projection loads no module.');
  assert.doesNotMatch(projections[0], /\bprocess\b(?!\.stdin\b)/, 'The projection reads its standard input alone: no environment, no arguments.');
  const node = [
    'asked="$*"; input=$(cat)',
    'if [ -f "$ANSWERS.out" ] && [ "$asked$input" = "$(cat "$ANSWERS.in")" ]; then cat "$ANSWERS.out"; exit 0; fi',
    `output=$(printf '%s\\n' "$input" | "${process.execPath}" "$@") || exit`,
    'printf "%s\\n" "$asked$input" > "$ANSWERS.in"; printf "%s\\n" "$output" | tee "$ANSWERS.out"'].join('\n');
  const json = runs => JSON.stringify({ total_count: runs.length, workflow_runs: runs.map((run, index) => {
    const [status, conclusion] = run.split('/');
    return { id: index + 1, name: 'CI', event: 'push', head_sha: sha, status, conclusion: conclusion === 'null' ? null : conclusion };
  }) });
  // What the step decided, and after how many answers.
  const outcome = answers => {
    const dir = mkdtempSync(join(tmpdir(), 'azpr-publish-gate-'));
    try {
      writeFileSync(join(dir, 'answers'), answers.map(answer => answer === 'FAIL' ? answer : json(answer.split(' ').filter(Boolean))).join('\n') + '\n');
      const result = runStep(script, { cwd: dir, env: { GITHUB_REPOSITORY: 'owner/repository', GITHUB_SHA: sha, ANSWERS: join(dir, 'answers') }, stubs: { gh, node, sleep: 'exit 0' } });
      const verdict = result.status === 0 ? 'publish' : /did not pass/.test(result.stdout) ? 'refused' : /did not finish/.test(result.stdout) ? 'timed out' : `other ${result.status}: ${result.stdout}${result.stderr}`;
      return [verdict, Number(readFileSync(join(dir, 'answers.n'), 'utf8')) - 1];
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  assert.deepEqual(outcome(['completed/success']), ['publish', 1]);
  assert.deepEqual(outcome(['completed/failure completed/success']), ['publish', 1], 'A run that passed on this commit is enough.');
  assert.deepEqual(outcome(['completed/failure']), ['refused', 1]);
  assert.deepEqual(outcome(['completed/cancelled completed/failure']), ['refused', 1]);
  assert.deepEqual(outcome(['in_progress/null', 'queued/null', 'completed/success']), ['publish', 3], 'It waits while CI runs.');
  assert.deepEqual(outcome(['', 'completed/success']), ['publish', 2], 'It waits until CI has started.');
  assert.deepEqual(outcome(['FAIL', 'completed/success']), ['publish', 2], 'A request that failed is made again.');
  assert.deepEqual(outcome(['completed/failure in_progress/null', 'completed/failure completed/failure']), ['refused', 2], 'It waits for the run under way, then refuses.');
  assert.deepEqual(outcome(Array(90).fill('in_progress/null')), ['timed out', 90]);
});

test('only a tag that names the package version, of a commit on main, passes the publication\'s first step', () => {
  const script = stepScript(read('.github/workflows/publish.yml'), 'The tag names the package version');
  const repo = mkdtempSync(join(tmpdir(), 'azpr-publish-guard-'));
  const git = gitIn(repo);
  try {
    git('init', '-q');
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'p', version: '1.2.3' }));
    git('add', '.'); git('commit', '-q', '-m', 'on main');
    const onMain = git('rev-parse', 'HEAD');
    git('update-ref', 'refs/remotes/origin/main', onMain);
    git('checkout', '-q', '-b', 'side');
    writeFileSync(join(repo, 'other'), 'x');
    git('add', '.'); git('commit', '-q', '-m', 'off main');
    const offMain = git('rev-parse', 'HEAD');
    const passes = (ref, sha) => runStep(script, { cwd: repo, env: { GITHUB_REF_NAME: ref, GITHUB_SHA: sha } }).status === 0;
    assert.equal(passes('v1.2.3', onMain), true);
    assert.equal(passes('v1.2.4', onMain), false, 'A tag of another version is refused.');
    assert.equal(passes('1.2.3', onMain), false, 'A tag without its v is refused.');
    assert.equal(passes('v1.2.3', offMain), false, 'A commit that is not on main is refused.');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('the publication publishes the tagged commit\'s export, and nothing when the export fails', () => {
  const script = stepScript(read('.github/workflows/publish.yml'), 'Publish a clean export of the tag');
  const repo = mkdtempSync(join(tmpdir(), 'azpr-publish-export-')), runner = mkdtempSync(join(tmpdir(), 'azpr-publish-runner-'));
  const git = gitIn(repo);
  try {
    git('init', '-q');
    writeFileSync(join(repo, 'package.json'), '{"name":"p","version":"1.2.3"}\n');
    git('add', '.'); git('commit', '-q', '-m', 'tagged');
    const sha = git('rev-parse', 'HEAD');
    // The checkout holds more than the tagged commit: a later commit is checked out, and its working tree is edited.
    // What is published is the tagged commit's export, not HEAD and not the working tree.
    writeFileSync(join(repo, 'package.json'), '{"name":"p","version":"9.9.8"}\n');
    writeFileSync(join(repo, 'later.txt'), 'in a later commit');
    git('add', '.'); git('commit', '-q', '-m', 'later');
    writeFileSync(join(repo, 'untracked.txt'), 'not in the commit');
    writeFileSync(join(repo, 'package.json'), '{"name":"p","version":"9.9.9"}\n');
    const log = join(runner, 'npm.log');
    const npm = 'printf "%s|%s|%s\\n" "$PWD" "$*" "$(ls -A | tr "\\n" " ")" >> "$NPM_LOG"';
    const ok = runStep(script, { cwd: repo, env: { RUNNER_TEMP: runner, GITHUB_SHA: sha, NPM_LOG: log }, stubs: { npm } });
    assert.equal(ok.status, 0, ok.stderr);
    const calls = readFileSync(log, 'utf8').trim().split('\n').map(line => line.split('|'));
    assert.deepEqual(calls.map(([cwd, args]) => args), ['--version', 'pack --dry-run --json', 'publish --access public']);
    assert.ok(calls.every(([cwd, , files]) => cwd === join(runner, 'package') && files.trim() === 'package.json'), JSON.stringify(calls));
    assert.equal(readFileSync(join(runner, 'package', 'package.json'), 'utf8'), '{"name":"p","version":"1.2.3"}\n', 'The export is the commit, not the edited checkout.');
    // An export that fails stops the step before npm runs, also where it failed after writing an archive that tar
    // would extract.
    const failedLog = join(runner, 'failed.log'), again = mkdtempSync(join(runner, 'again-'));
    const realGit = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
    const failed = runStep(script, { cwd: repo, env: { RUNNER_TEMP: again, GITHUB_SHA: sha, NPM_LOG: failedLog }, stubs: { npm, git: `${JSON.stringify(realGit)} "$@"; exit 1` } });
    assert.notEqual(failed.status, 0);
    assert.ok(existsSync(join(again, 'source.tar')), 'The failed export left an archive.');
    assert.equal(existsSync(failedLog), false, 'npm did not run.');
  } finally {
    rmSync(repo, { recursive: true, force: true });
    rmSync(runner, { recursive: true, force: true });
  }
});

test('release notes and install instructions name the package version', () => {
  const version = pkg.version;
  assert.equal(read('CHANGELOG.md').match(/^## (\S+)/m)?.[1], version, 'The newest changelog section is the package version.');
  assert.ok(existsSync(new URL(`../docs/releases/v${version}.md`, import.meta.url)), `docs/releases/v${version}.md exists`);
  for (const path of ['README.md', 'docs/QUICKSTART.md', 'docs/INSTALLING.md', `docs/releases/v${version}.md`]) {
    const text = read(path);
    assert.ok(text.includes(`opencode plugin add ${pkg.name}@${version}`), `${path} installs ${pkg.name}@${version}`);
    assert.ok(text.includes(`github:WTLAIB/opencode-azure-devops-pr-review-v2#v${version}`), `${path} names the v${version} Git package`);
    for (const [, other] of text.matchAll(/opencode plugin (?:add|remove) (?:opencode-azure-devops-pr-review@|'github:WTLAIB\/opencode-azure-devops-pr-review-v2#v)(\d+\.\d+\.\d+)/g)) {
      assert.equal(other, version, `${path} installs or removes only v${version}`);
    }
  }
});

/** The text of a page's section of level two, from its heading to the next. */
const section = (text, heading) => text.split(/^(?=## )/m).find(part => part.startsWith(`## ${heading}`)) ?? '';
/** The link targets that a page's reader is shown. */
const linksOf = text => [...shownLines(text).join('\n').matchAll(/\]\(([^)\s]+)\)/g)].map(match => match[1]);
const REPOSITORY = 'https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2';

test('the newest changelog section is dated and links its release, and the changelog links notes where they stay', () => {
  const text = read('CHANGELOG.md'), newest = section(text, '');
  assert.match(newest.split('\n')[0], /^## \d+\.\d+\.\d+ — \d{4}-\d{2}-\d{2}$/, 'The newest changelog section carries its date.');
  assert.ok(linksOf(newest).includes(`${REPOSITORY}/releases/tag/v${pkg.version}`), 'The newest changelog section links the GitHub Release of its version.');
  // docs/releases/ keeps the current notes alone: a link to a file there on main, or by its path, breaks with the next release.
  for (const target of linksOf(text).filter(link => link.includes('docs/releases/'))) {
    const [, tag, file] = /\/blob\/(v[\d.]+)\/docs\/releases\/(v[\d.]+)\.md(?:#|$)/.exec(target) ?? [];
    assert.ok(target.startsWith(`${REPOSITORY}/blob/`) && tag && tag === file, `The changelog links a version's notes in that version's tag: ${target}`);
  }
});

test('docs/releases/ holds the notes of the current version alone, with the sections every release has', () => {
  const name = `v${pkg.version}.md`;
  assert.deepEqual(readdirSync(new URL('../docs/releases/', import.meta.url)), [name], 'A release removes the notes of the version before it.');
  const text = read(`docs/releases/${name}`), headings = shownLines(text).filter(line => line.startsWith('## '));
  for (const heading of ['Installation', 'Upgrading AZPR', 'Compatibility and validation']) {
    assert.ok(headings.includes(`## ${heading}`), `The release notes have the section "${heading}".`);
    for (const [link, version] of section(text, heading).matchAll(/\/blob\/v(\d+\.\d+\.\d+)\/[^)\s]*/g)) assert.equal(version, pkg.version, `"${heading}" links the pages of this version: ${link}`);
  }
});

test('the README, the quickstart and INSTALLING link and pin the current version', () => {
  const release = `${REPOSITORY}/releases/tag/v${pkg.version}`, archive = `${REPOSITORY}/archive/refs/tags/v${pkg.version}.tar.gz`;
  for (const [path, wanted] of [['README.md', [release]], ['docs/QUICKSTART.md', [archive]], ['docs/INSTALLING.md', [archive, `releases/v${pkg.version}.md`, '../CHANGELOG.md']]]) {
    const text = read(path), links = linksOf(text);
    for (const target of wanted) assert.ok(links.includes(target), `${path} links ${target}`);
    // Archives, release pages and notes by their address, and the package or tag that a command or a settings entry names.
    for (const [found, version] of text.matchAll(/(?:archive\/refs\/tags\/v|releases\/(?:tag\/)?v|opencode-azure-devops-pr-review(?:@|-v2#v))(\d+\.\d+\.\d+)/g)) assert.equal(version, pkg.version, `${path} names the current version: ${found}`);
  }
});

test('the README links the release, the package, the first steps and the community pages', () => {
  const links = linksOf(read('README.md')).map(link => link.split('#')[0]);
  for (const target of [`${REPOSITORY}/releases/tag/v${pkg.version}`, `https://www.npmjs.com/package/${pkg.name}`, 'docs/QUICKSTART.md', 'docs/DEMO.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md']) assert.ok(links.includes(target), `The README links ${target}`);
});

test('the table of dated host behaviour and the page on upgrading OpenCode name the tested release', () => {
  const table = section(read('docs/VALIDATION.md'), 'Host behaviour that AZPR dates').split(/^\|/m);
  assert.ok(table.length > 1, 'VALIDATION has the table of dated host behaviour.');
  const version = TESTED_HOST_VERSION.replaceAll('.', '\\.');
  assert.match(table[0], new RegExp(`\\bOpenCode\\s+${version}(?!\\.?\\d)`), 'The opening of the table names the tested release.');
  assert.match(section(read('docs/UPGRADING_OPENCODE.md'), 'What was run'), new RegExp(`(?<![\\d.])${version}(?!\\.?\\d)`), '"What was run" names the tested release.');
});

test('release notes link only absolute URLs, since they become the GitHub Release body', () => {
  for (const name of readdirSync(new URL('../docs/releases/', import.meta.url))) {
    const text = read(`docs/releases/${name}`);
    const targets = [...text.matchAll(/\]\(([^)\s]+)/g), ...text.matchAll(/^\[[^\]]+\]:\s*(\S+)/gm)].map(match => match[1]);
    for (const target of targets) assert.match(target, /^https:\/\//, `${name} links ${target}`);
  }
});

test('what the runtime says of the README names sections that are there', () => {
  // The settings dialog and /pr-setup --help send a person to one section of a long README, by name and by anchor.
  const headings = [...read('README.md').matchAll(/^#{2,4} (.+)$/gm)].map(match => match[1]);
  assert.ok(headings.includes('All settings and defaults'));
  assert.match(read('src/setup.mjs'), /section "All settings and defaults" \(https:\/\/github\.com\/\$\{REPOSITORY\}#all-settings-and-defaults\)/);
  // /pr-check sends a person with two AZPR entries to another.
  assert.ok(headings.includes('Upgrading'));
  assert.match(read('src/runtime.mjs'), /see Upgrading in the README/);
});

const AREA_TABLE = '| Area | Its rules are about | Source files they chiefly concern |';
const AREA_OPENING = 'Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules\nthat apply everywhere and lists the other areas\' files: read it first.\n\n';
/**
 * The lines of a Markdown text that its reader is shown: a line of a fenced code block, or of an HTML comment that
 * goes on past its line, is given as an empty one. It prefers hiding a line that is shown to the reverse.
 */
function shownLines(text) {
  let fence = null, comment = false;
  return text.split('\n').map(line => {
    if (fence) { if (fence.test(line)) fence = null; return ''; }
    if (comment) { comment = !line.includes('-->'); return ''; }
    const opens = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (opens) { fence = new RegExp(`^ {0,3}${opens[1][0]}{${opens[1].length},}\\s*$`); return ''; }
    comment = line.includes('<!--') && !line.includes('-->', line.lastIndexOf('<!--'));
    return comment ? '' : line;
  });
}
/**
 * What is wrong between AGENTS.md and the rule files of the areas (`files`, their texts by name), with the regular
 * files under src/ (`sources`; those of src/prompts/ as prompts/NAME) and the files of the repository (`exists`).
 */
function areaProblems(agents, files, sources, exists) {
  const lines = shownLines(agents), problems = [], listed = [];
  const head = lines.indexOf(AREA_TABLE);
  if (head < 0 || lines[head + 1] !== '| --- | --- | --- |') return ['AGENTS.md shows no table of the areas'];
  if (lines.lastIndexOf(AREA_TABLE) !== head) problems.push('the table of the areas stands twice');
  // The table goes on to the next empty line, as Markdown has it, and each line of it is an area's row in full.
  for (let at = head + 2; at < lines.length && lines[at].trim() !== ''; at += 1) {
    const cells = /^\| \[([^\]|]+)\]\(docs\/rules\/([a-z-]+\.md)\) \| [^|]+ \| ([^|]+) \|$/.exec(lines[at]);
    if (!cells) { problems.push(`a row of the table is no area's row: ${lines[at].slice(0, 70)}`); continue; }
    const [, title, name, named] = cells;
    if (listed.includes(name)) problems.push(`docs/rules/${name} has two rows`);
    listed.push(name);
    if (!files.has(name)) problems.push(`docs/rules/${name}, which the table lists, is no file`);
    // An area's file opens with the title the table gives it and sends its reader to AGENTS.md first.
    else if (!files.get(name).startsWith(`# ${title}\n\n${AREA_OPENING}`)) problems.push(`docs/rules/${name} does not open with its title and the way to AGENTS.md`);
    for (const item of named.split(', ')) {
      if (!sources.has(/^`([^`]+)`$/.exec(item)?.[1])) problems.push(`${item}, in the row of ${name}, is no file under src/`);
    }
  }
  for (const name of files.keys()) if (!listed.includes(name)) problems.push(`docs/rules/${name} has no row in the table`);
  // Every inline link of AGENTS.md that is no URL and no place of the file itself names a file that is there, by the
  // path from the repository's root as it is written plainly: so the links to the rule files outside the table too.
  for (const [, to] of agents.matchAll(/\]\(([^)\s]*)\)/g)) {
    if (/^([a-z][a-z0-9+.-]*:|#)/i.test(to)) continue;
    const path = to.split('#')[0];
    if (!/^[\w.-]+(\/[\w.-]+)*$/.test(path) || path.split('/').some(part => /^\.+$/.test(part)) || !exists(path)) problems.push(`AGENTS.md links ${to}, which is no file by its plain path`);
  }
  return problems;
}

test('AGENTS.md is no longer than what an agent is handed of it, it and the rule files of the areas list each other, and its links name files that are there', () => {
  const agents = read('AGENTS.md');
  // Codex CLI hands a session the first 32 KiB of AGENTS.md and nothing after them.
  const size = Buffer.byteLength(agents);
  assert.ok(size <= 32 * 1024, `AGENTS.md is ${size} bytes: a rule of an area belongs in its file under docs/rules/`);
  const regular = (path, prefix = '') => readdirSync(new URL(path, import.meta.url), { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => prefix + entry.name);
  const files = new Map(regular('../docs/rules/').map(name => [name, read(`docs/rules/${name}`)]));
  const sources = new Set([...regular('../src/'), ...regular('../src/prompts/', 'prompts/')]);
  const exists = path => statSync(new URL(`../${path}`, import.meta.url), { throwIfNoEntry: false })?.isFile() === true;
  assert.deepEqual(areaProblems(agents, files, sources, exists), []);
  // The check finds each of these, with the documents as they are but for the one change, and for the reason named:
  // a change that the check stopped finding must not pass for something else the change brings with it.
  const row = agents.split('\n').find(line => line.startsWith('| [Setup](docs/rules/setup.md) |'));
  assert.ok(row?.includes('`setup.mjs`'), 'The row the changes below are made to.');
  const start = agents.indexOf(AREA_TABLE), table = agents.slice(start, agents.indexOf('\n\n', start));
  assert.ok(start >= 0 && table.endsWith(row), 'The table, whose last row is that one.');
  // A link after the table, as one to that area's file would stand there: in order as it is, and found where it is
  // changed below. AGENTS.md itself needs no such link.
  const linked = to => `${agents}\nSee [Setup](${to}).\n`;
  assert.deepEqual(areaProblems(linked('docs/rules/setup.md'), files, sources, exists), [], 'A link to a rule file outside the table.');
  const finds = (what, problem, text, rules = files) => {
    const problems = areaProblems(text, rules, sources, exists);
    assert.ok(text !== agents || rules !== files, `${what}: the change was made`);
    assert.ok(problems.some(found => problem.test(found)), `${what}: ${problems.join('; ') || 'nothing found'}`);
  };
  for (const [what, problem, text] of [
    ['the table without its header', /shows no table/, agents.replace(`${AREA_TABLE}\n`, '')],
    ['the table inside an HTML comment', /shows no table/, agents.replace(table, `<!--\n${table}\n-->`)],
    ['the table inside a fenced block', /shows no table/, agents.replace(table, `~~~md\n${table}\n~~~`)],
    ['the table inside a longer fence that a shorter one does not close', /shows no table/, agents.replace(table, `\`\`\`\`\n\`\`\`\n${table}\n\`\`\`\``)],
    ['a row that a blank line parts from the table', /setup\.md has no row in the table/, agents.replace(row, `\n${row}`)],
    ['a row for a file that is not there', /hosts\.md, which the table lists, is no file/, agents.replace(row, `${row}\n| [Hosts](docs/rules/hosts.md) | Hosts | \`host.mjs\` |`)],
    ['a row that links another directory', /is no area's row: \| \[Setup\]\(docs\/rule\/setup\.md\)/, agents.replace(row, row.replace('(docs/rules/setup.md)', '(docs/rule/setup.md)'))],
    ['the same row twice', /setup\.md has two rows/, agents.replace(row, `${row}\n${row}`)],
    ['a second row after a blank', /is no area's row:  \| \[Setup\]/, agents.replace(row, `${row}\n ${row}`)],
    ['a second row without its first pipe', /is no area's row: \[Setup\]/, agents.replace(row, `${row}\n${row.slice(2)}`)],
    ['a line of text that goes on from the table', /is no area's row: See the files\./, agents.replace(row, `${row}\nSee the files.`)],
    ['a source file named outside a code span', /^setup\.mjs, in the row of setup\.md/, agents.replace(row, row.replace('`setup.mjs`', 'setup.mjs'))],
    ['a source that is a directory', /^`prompts`, in the row of setup\.md/, agents.replace(row, row.replace('`setup.mjs`', '`prompts`'))],
    ['a source outside src/', /^`\.\.\/README\.md`, in the row of setup\.md/, agents.replace(row, row.replace('`setup.mjs`', '`../README.md`'))],
    ['a source file that is not there', /^`set-up\.mjs`, in the row of setup\.md/, agents.replace(row, row.replace('`setup.mjs`', '`setup.mjs`, `set-up.mjs`'))],
    ['a link to a rule file that is not there', /links docs\/rules\/set-up\.md, which is no file/, linked('docs/rules/set-up.md')],
    ['a link to a rule file by another spelling of its path', /links \.\/docs\/rules\/setup\.md, which is no file/, linked('./docs/rules/setup.md')],
    ['a link to a missing rule file by another spelling', /links \.\/docs\/rules\/set-up\.md, which is no file/, linked('./docs/rules/set-up.md')],
    ['a link that leaves the repository and comes back', /links \.\.\/[^/]+\/docs\/rules\/setup\.md, which is no file/, linked('../x/docs/rules/setup.md')],
    ['a link to a directory', /links docs\/rules, which is no file/, linked('docs/rules')],
  ]) finds(what, problem, text);
  const setup = files.get('setup.md');
  for (const [what, problem, rules] of [
    ['a row whose file is gone', /setup\.md, which the table lists, is no file/, new Map([...files].filter(([name]) => name !== 'setup.md'))],
    ['a file without a row', /hosts\.md has no row in the table/, new Map([...files, ['hosts.md', setup]])],
    ['a file whose way to AGENTS.md is no link', /setup\.md does not open with/, new Map([...files, ['setup.md', setup.replace('[AGENTS.md](../../AGENTS.md) holds', '`[AGENTS.md](../../AGENTS.md)` holds')]])],
    ['a file under another title', /setup\.md does not open with/, new Map([...files, ['setup.md', setup.replace('# Setup\n', '# Set up\n')]])],
  ]) finds(what, problem, agents, rules);
});

test('no condition decides whether a pushed release tag publishes: neither the job nor a step of it has one', () => {
  const conditions = read('.github/workflows/publish.yml').split('\n').filter(line => /^\s*(?:- +)?(["']?)if\1\s*:/.test(line));
  assert.deepEqual(conditions, [], 'A condition can keep a pushed tag from publishing, or skip a step on the way.');
});


/** The jobs of a workflow by their IDs, each with its lines. */
const ciJobs = workflow => workflow.slice(workflow.indexOf('\njobs:\n') + 1).split(/^(?=  [\w-]+:$)/m).slice(1).map(block => ({ id: /^ {2}([\w-]+):$/m.exec(block)[1], block }));

test('every job of CI and of the publication runs on Ubuntu 22.04', () => {
  for (const path of filesUnder('.github/workflows/')) {
    const jobs = ciJobs(read(path));
    assert.ok(jobs.length > 0, `${path} has jobs.`);
    assert.deepEqual(jobs.map(job => [job.id, [...job.block.matchAll(/^\s*runs-on:\s*(.*)$/gm)].map(match => match[1])]), jobs.map(job => [job.id, ['ubuntu-22.04']]), `${path}: each job names the runner that AZPR targets.`);
  }
});

test('CI\'s jobs run side by side: only the job that waits for all the others waits for any', () => {
  const jobs = ciJobs(read('.github/workflows/ci.yml'));
  const waiting = jobs.filter(job => /^ {4}(["']?)needs\1\s*:/m.test(job.block)).map(job => job.id);
  assert.ok(jobs.length > 2, 'CI has jobs to run side by side.');
  assert.deepEqual(waiting, [jobs.find(job => /^ {4}name: .*Ubuntu 22\.04 \/ Node 22/m.test(job.block)).id], 'No other job waits for one.');
});

test('every job of CI has a time limit, and a run of CI ends before the publication stops waiting for it', () => {
  const jobs = ciJobs(read('.github/workflows/ci.yml'));
  const limits = new Map(jobs.map(job => [job.id, [...job.block.matchAll(/^ {4}timeout-minutes: (\d+)$/gm)].map(match => Number(match[1]))]));
  assert.deepEqual([...limits].filter(([, minutes]) => minutes.length !== 1 || minutes[0] < 1).map(([id]) => id), [], 'Without a limit, a job whose fixture or test does not end runs for six hours.');
  // A job starts once the jobs it waits for have ended, so a run lasts as long as its longest chain of them.
  const waitsFor = new Map(jobs.map(job => [job.id, /^ {4}needs: \[(.*)\]$/m.exec(job.block)?.[1].split(', ') ?? []]));
  assert.deepEqual([...waitsFor].filter(([, ids]) => ids.length).map(([id]) => id), jobs.filter(job => /^\s*(["']?)needs\1\s*:/m.test(job.block)).map(job => job.id), 'This test reads from one line which jobs a job waits for.');
  const ends = id => limits.get(id)[0] + Math.max(0, ...waitsFor.get(id).map(ends));
  const run = Math.max(...jobs.map(job => ends(job.id)));
  const wait = stepScript(read('.github/workflows/publish.yml'), 'Wait until CI has passed');
  const waited = Number(/\$\(seq 1 (\d+)\)/.exec(wait)[1]) * Number(/^\s*sleep (\d+)$/m.exec(wait)[1]) / 60;
  assert.ok(run < waited, `A run of CI lasts up to ${run} minutes, and the publication waits ${waited} minutes for it.`);
});

test('every host fixture under tests/ is run by CONTRIBUTING\'s list and by a job of CI', () => {
  const files = filesUnder('tests/').filter(path => /^tests\/host-v2-[^/]+\.mjs$/.test(path)).sort();
  assert.ok(files.length > 0, 'There are host fixtures.');
  for (const path of ['CONTRIBUTING.md', '.github/workflows/ci.yml']) {
    const run = new Set([...read(path).matchAll(/^\s*(?:run: )?node (tests\/host-v2-[\w-]+\.mjs) "\$/gm)].map(match => match[1]));
    assert.deepEqual(files.filter(file => !run.has(file)), [], `${path} runs every host fixture that is there.`);
  }
});

/** The time that `npm test` gives each test and each test file, in milliseconds. */
const testLimit = Number(/ --test-timeout=(\d+) /.exec(pkg.scripts.test)?.[1]);

test('npm run check runs each of its checks and stops at the first that fails; npm test runs every test file', () => {
  assert.deepEqual(pkg.scripts.check.split(' && '), [
    'for f in src/*.mjs src/*.js server.js scripts/*.mjs; do node --check "$f" || exit 1; done',
    'node scripts/check-names.mjs src/*.mjs src/tui-view.jsx src/plugin.js server.js scripts/*.mjs tests/*.mjs',
    'node scripts/check-rules.mjs',
    'sh -n install.sh',
    'sh -n uninstall.sh',
  ]);
  assert.equal(pkg.scripts.test, `node --test --test-timeout=${testLimit} tests/*.test.mjs`);
});

test('a test file that does not end fails npm test and is ended, sooner than any job that runs npm test is stopped', async () => {
  const running = filesUnder('.github/workflows/').sort().flatMap(path => ciJobs(read(path)).filter(job => /^\s*(?:- )?(?:run: )?npm test$/m.test(job.block))
    .map(job => [`${path}: ${job.id}`, Number(/^ {4}timeout-minutes: (\d+)$/m.exec(job.block)?.[1]) * 60_000]));
  assert.deepEqual(running.map(([job]) => job), ['.github/workflows/ci.yml: checks', '.github/workflows/publish.yml: publish'], 'The jobs that run npm test.');
  for (const [job, stopped] of running) assert.ok(testLimit < stopped, `${job} is stopped after ${stopped} ms, and only before that does the output name the file that did not end (after ${testLimit} ms).`);
  // The command of npm test itself with a limit of a second, on a file whose test never ends and keeps its process alive.
  const dir = mkdtempSync(join(tmpdir(), 'azpr-test-limit-'));
  let pid;
  const alive = () => { try { return process.kill(pid, 0); } catch { return false; } };
  try {
    writeFileSync(join(dir, 'never.test.mjs'), [
      'import test from \'node:test\';',
      'import { writeFileSync } from \'node:fs\';',
      'writeFileSync(\'pid\', String(process.pid));',
      'test(\'never ends\', () => new Promise(() => { setInterval(() => {}, 1_000_000); }));',
    ].join('\n'));
    const args = pkg.scripts.test.split(' ').slice(1).map(arg => arg.startsWith('--test-timeout=') ? '--test-timeout=1000' : arg === 'tests/*.test.mjs' ? 'never.test.mjs' : arg);
    // Inside a test file the runner runs no file; it knows that it is inside one by this variable.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name !== 'NODE_TEST_CONTEXT'));
    const result = spawnSync(process.execPath, ['--test-reporter=tap', ...args], { cwd: dir, env, encoding: 'utf8', timeout: 30_000 });
    if (existsSync(join(dir, 'pid'))) pid = Number(readFileSync(join(dir, 'pid'), 'utf8'));
    assert.equal(result.status, 1, `npm test fails where a file does not end:\n${result.stdout}${result.stderr}`);
    assert.match(result.stdout, /^not ok 1 - never\.test\.mjs$[^]*?test timed out after 1000ms/m, 'The output names the file that ran out of its time.');
    assert.ok(pid, 'The file was run.');
    for (let waited = 0; alive() && waited < 5000; waited += 50) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(alive(), false, 'The process of the file is ended: none is left behind.');
  } finally {
    if (pid && alive()) process.kill(pid, 'SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
});

/** The four files of the terminal part. */
const terminalFiles = ['src/tui-view.jsx', 'src/tui-model.mjs', 'src/tui-setup.mjs', 'src/tui-actions.mjs'];
/** What a pattern of Babel's node types finds in a source, each as its text, read from the syntax: `pick` gives the node or nothing. */
function findNodes(path, types, pick, text = read(path)) {
  const found = [];
  babel.traverse(parsed(path, text), { [types](at) { const node = pick(at.node, at); if (node) found.push(text.slice(node.start, node.end)); } });
  return found;
}
/** The calls of a member of that name, however they are written: `a.name()`, `a?.name?.()`, `a['name']()`. */
const callsOf = (path, name, text) => findNodes(path, 'CallExpression|OptionalCallExpression', node => {
  const { property, computed } = node.callee;
  return property && (computed ? property.value : property.name) === name && node;
}, text);

test('the panel looks for no new commit: the view asks the server part over setup\'s RPC alone, and repeats nothing on a timer', () => {
  assert.deepEqual(callsOf('src/tui-view.jsx', 'rpc'), ['context.client.rpc(SETUP_RPC)'], 'The one RPC the view opens is setup\'s.');
  assert.deepEqual(Object.keys(SETUP_RPC.methods).sort(), ['check', 'save', 'status', 'validate'], 'Setup\'s RPC has no method that looks at a PR.');
  for (const path of terminalFiles) assert.deepEqual(findNodes(path, 'Identifier', node => node.name === 'setInterval' && node), [], `${path} repeats nothing on a timer.`);
});

test('the terminal part names no global that reaches a file or the environment', () => {
  const globals = ['Bun', 'Deno', 'process', 'global', 'globalThis', 'require'];
  const named = (path, text) => findNodes(path, 'Identifier', (node, at) => globals.includes(node.name) && at.isReferencedIdentifier() && node, text);
  for (const path of terminalFiles) assert.deepEqual(named(path), [], `${path} reads no settings file, also not at the path that setup's status names.`);
  assert.deepEqual(named('x.mjs', 'globalThis.Bun.file(a); Bun.file(a); a.process; ({ process: 1 });'), ['globalThis', 'Bun']);
});

test('the view sends a command in one place, however the call is written', () => {
  assert.equal(callsOf('src/tui-view.jsx', 'command').length, 1, 'The view has one call that sends a command.');
  for (const text of ['s.command({});', 's.command?.({});', 's?.command({});', "s['command']({});"]) assert.equal(callsOf('x.mjs', 'command', text).length, 1, `it sends a command: ${text}`);
});

test('the only command the view sends is the one of the step it was handed', () => {
  const sent = callsOf('src/tui-view.jsx', 'command');
  assert.deepEqual(sent.filter(call => !/\{ sessionID, name: command\.name, text: command\.text \}\)$/.test(call)), [], 'No call names a command of its own.');
  assert.deepEqual(findNodes('src/tui-view.jsx', 'ObjectProperty', node => node.key.name === 'send' && node.value.type === 'ArrowFunctionExpression' && node.value), [`(sessionID, command) => ${sent[0]}`], 'The call is what the steps are given to send with.');
});

test('/pr-panel is the one slash command of the terminal part, however an entry is written', () => {
  const entries = path => findNodes(path, 'ObjectProperty|ObjectMethod', node => (node.key.name ?? node.key.value) === 'slash' && (node.value ?? node));
  assert.deepEqual(terminalFiles.flatMap(entries), ['{ name: "pr-panel" }'], 'No other command of the terminal part has a slash name.');
});

test('no compiled copy of the terminal view is kept anywhere in the repository', () => {
  const ignored = new Set(read('.gitignore').split('\n').map(line => line.replace(/^\/|\/$/g, '')));
  const sources = readdirSync(new URL('../', import.meta.url), { withFileTypes: true }).filter(entry => !entry.name.startsWith('.') && !ignored.has(entry.name))
    .flatMap(entry => entry.isDirectory() ? filesUnder(`${entry.name}/`) : [entry.name]).filter(path => /\.(?:[cm]?js|jsx)$/.test(path));
  assert.ok(sources.includes('src/tui-view.jsx') && sources.includes('server.js'), 'The sources are found.');
  // The compiler adds imports of the renderer, which no source has.
  assert.deepEqual(sources.filter(path => modulesLoaded(path).includes('@opentui/solid')), [], 'A file that imports the renderer is compiled output.');
});

test('the repository has no build and no lifecycle script: its scripts are the checks and the tests', () => {
  assert.deepEqual(Object.keys(pkg.scripts).sort(), ['check', 'test']);
});

test('the panel and setup fixtures run from the package and from an installed directory, in CI and in CONTRIBUTING\'s list', () => {
  const wanted = ['panel', 'setup'].flatMap(name => ['', ' --native'].map(option => `tests/host-v2-tui-${name}.mjs${option}`));
  for (const path of ['CONTRIBUTING.md', '.github/workflows/ci.yml']) {
    const run = [...read(path).matchAll(/^\s*(?:run: )?node (tests\/host-v2-tui-[\w-]+\.mjs) "\$[^"]+"((?: --[\w-]+)*)$/gm)].map(match => match[1] + match[2]);
    assert.deepEqual(wanted.filter(item => !run.includes(item)), [], `${path} has both forms of installation of both fixtures.`);
  }
});

test('no condition skips a job of CI or a step of one: only the job that waits for the others has one', () => {
  const conditions = ciJobs(read('.github/workflows/ci.yml')).flatMap(job => job.block.split('\n').filter(line => /^\s*(?:- +)?(["']?)if\1\s*:/.test(line)).map(line => `${job.id}: ${line.trim()}`));
  assert.deepEqual(conditions, ['all: if: always()'], 'A step that is skipped leaves its job passed, and the required check with it.');
});
