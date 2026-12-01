import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { TESTED_HOST_VERSION } from '../src/host.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));

test('the npm package is publishable and carries the runtime entry', () => {
  assert.equal(pkg.name, 'opencode-azure-devops-pr-review');
  assert.equal(pkg.private, undefined, 'npm refuses to publish a private package');
  assert.equal(pkg.publishConfig?.access, 'public');
  // The server part, and the part OpenCode's terminal UI loads by itself when the plugin is active.
  assert.deepEqual(pkg.exports, { '.': './server.js', './tui': './src/tui.js' });
  assert.equal(pkg.repository?.url, 'git+https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2.git');
  // The runtime plus the README, changelog and license; npmjs.com resolves the README's links and images on GitHub.
  assert.deepEqual(pkg.files, ['server.js', 'src/', 'README.md', 'CHANGELOG.md', 'LICENSE']);
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) assert.equal(pkg[field], undefined, field);
  for (const hook of ['preinstall', 'install', 'postinstall', 'prepare', 'prepack', 'postpack', 'prepublishOnly']) assert.equal(pkg.scripts?.[hook], undefined, hook);
  // Only the compiler of the terminal panel's JSX, at exact versions; npm installs none of it with the package.
  assert.deepEqual(pkg.devDependencies, { '@babel/core': '7.29.7', 'babel-preset-solid': '1.9.16' });
});

test('the tested OpenCode release is chosen in one place: the README shows it, CI and CONTRIBUTING read it', () => {
  // TESTED_HOST_VERSION in src/host.mjs is the selection; a move of the tested host changes it and the README.
  const readme = read('README.md');
  const badge = /^\[!\[Tested with OpenCode ([^\]]+)\]\(https:\/\/img\.shields\.io\/badge\/OpenCode-([^%)]+)%20tested-blue\)\]\(docs\/VALIDATION\.md\)$/m.exec(readme);
  assert.deepEqual(badge?.slice(1), [TESTED_HOST_VERSION, TESTED_HOST_VERSION], 'The README badge shows the tested release.');
  const row = /^\| OpenCode \| \*\*OpenCode CLI ([^*]+)\*\* \(`@opencode\/cli`; V2 plugin API\), the one release AZPR is tested with\./m.exec(readme);
  assert.equal(row?.[1], TESTED_HOST_VERSION, 'The Compatibility row names the tested release.');
  // A host version written into the workflow or the contributor's command, or the latest one, is another selection.
  const reads = "import('./src/host.mjs').then(m => process.stdout.write(m.TESTED_HOST_VERSION))";
  for (const [path, variable] of [['.github/workflows/ci.yml', 'version'], ['CONTRIBUTING.md', 'AZPR_HOST_VERSION']]) {
    const text = read(path);
    assert.doesNotMatch(text, /@opencode\/cli@(?!\$)/, `${path} installs no host version of its own.`);
    assert.ok(text.includes(`${variable}=$(node --input-type=module -e "${reads}")`), `${path} reads the tested release from src/host.mjs.`);
    assert.ok(text.includes(`"@opencode/cli@$${variable}"`), `${path} installs the release it read.`);
  }
});

test('the terminal part is shipped compiled and binds only what OpenCode provides', () => {
  const compiled = read('src/tui.js');
  assert.match(compiled, /^\/\/ Generated from tui-view\.jsx by scripts\/build-tui\.mjs \(@babel\/core 7\.29\.7, babel-preset-solid 1\.9\.16; /, 'The file names the compiler that made it.');
  assert.ok(existsSync(new URL('../src/tui-view.jsx', import.meta.url)), 'Its source is in the repository and in the package.');
  // OpenCode 2.3.x compiles no JSX under node_modules, where it installs packages: nothing here may need its compiler.
  assert.doesNotMatch(compiled, /<\/?[A-Za-z][\w.]*(?:\s[^<>]*)?\/?>\s*$/m, 'No JSX is left in the compiled file.');
  const imports = [...compiled.matchAll(/^import\s+(?:\{([^}]*)\}|[\w$]+)\s+from\s+"([^"]+)";?$/gm)].map(([, names = '', source]) => ({ source, names: names.split(',').map(name => name.trim().split(/\s+as\s+/)[0]).filter(Boolean) }));
  assert.equal(imports.length, [...compiled.matchAll(/^import\b/gm)].length, 'Every import has the plain form the host rewrites to its own modules.');
  // The host hands a plugin its own copies of these; a copy of its own would be a second renderer.
  assert.deepEqual([...new Set(imports.map(item => item.source))].sort(), ['./tui-actions.mjs', './tui-model.mjs', './tui-setup.mjs', '@opentui/core', '@opentui/solid', 'solid-js']);
  const helpers = new Set(['createComponent', 'createElement', 'createTextNode', 'effect', 'insert', 'insertNode', 'memo', 'mergeProps', 'setProp', 'spread', 'use']);
  for (const name of imports.filter(item => item.source === '@opentui/solid').flatMap(item => item.names)) assert.ok(helpers.has(name), `@opentui/solid: ${name} is one of the universal renderer's helpers`);
  // Solid's control flow comes from solid-js: the compiler would otherwise expect it from the renderer.
  const solid = imports.filter(item => item.source === 'solid-js').flatMap(item => item.names);
  for (const name of ['For', 'Show']) assert.ok(solid.includes(name), `${name} is imported from solid-js`);
  assert.doesNotMatch(read('src/tui-model.mjs'), /^import\b|\bimport\(/m, 'What the panel shows is worked out without any import.');
  assert.doesNotMatch(read('src/tui-setup.mjs'), /^import\b|\bimport\(/m, 'What setup asks is worked out without any import.');
  assert.doesNotMatch(read('src/tui-actions.mjs'), /^import\b|\bimport\(/m, 'What the panel\'s rows do is worked out without any import.');
  const parts = compiled + read('src/tui-model.mjs') + read('src/tui-setup.mjs') + read('src/tui-actions.mjs');
  assert.doesNotMatch(parts, /settings\.json|node:fs|process\.env/, 'The terminal part reads no file and no environment.');
  // Setup's dialogs talk to the server part only, over AZPR's own RPC, and nothing asks Azure DevOps anything.
  assert.doesNotMatch(parts, /\bfetch\(|dev\.azure\.com\/[^{<]|session\.(?:prompt|synthetic)\b/, 'The terminal part asks Azure DevOps nothing and sends no prompt or notice.');
  // One place sends a command of the server part: the steps at the panel's foot, which a person picks. What they
  // send is made in tui-actions.mjs, of two commands and no other: /pr-comment for what a review or a preview
  // offers, and /pr-stop for the run under way, made in one place of that run's ID alone. Setup and the model of
  // the panel send nothing.
  assert.equal([...compiled.matchAll(/session\.command\(/g)].length, 1, 'The view sends a command in one place.');
  assert.doesNotMatch(read('src/tui-model.mjs') + read('src/tui-setup.mjs') + read('src/tui-actions.mjs'), /session\.command\b/);
  assert.deepEqual([...new Set([...read('src/tui-actions.mjs').matchAll(/name: '([^']+)'/g)].map(match => match[1]))].sort(), ['pr-comment', 'pr-stop'], 'The steps send /pr-comment or /pr-stop and nothing else.');
  assert.deepEqual([...read('src/tui-actions.mjs').matchAll(/name: 'pr-stop'[^}]*/g)].map(match => match[0].trim()), ["name: 'pr-stop', text: next.stop"], '/pr-stop names the run it was offered for, and nothing else.');
  // One command of its own, to show or hide the panel. Whether the panel opens by itself is a setting of AZPR
  // (terminalPanel), which reaches it with the notices: it keeps no preference of its own.
  assert.deepEqual([...compiled.matchAll(/slash:\s*\{\s*name:\s*"([^"]+)"/g)].map(match => match[1]), ['pr-panel']);
  assert.doesNotMatch(compiled, /\.storage\b/, 'The terminal part stores nothing.');
});

test('a release tag publishes the npm package through trusted publishing, with no stored token', () => {
  // npmjs.com trusts this file in the AZPR environment; the repository lets only v* tags use that environment.
  const workflow = read('.github/workflows/publish.yml');
  assert.match(workflow, /^on:\n  push:\n    tags:\n      - 'v\*'\n\n/m, 'Only a pushed v* tag starts it.');
  assert.match(workflow, /^    environment: AZPR$/m, 'It runs in the environment that npmjs.com trusts.');
  assert.match(workflow, /^      id-token: write$/m, 'It asks GitHub for the short-lived OpenID Connect token.');
  assert.doesNotMatch(workflow, /secrets\.|NODE_AUTH_TOKEN|_authToken/, 'It names no stored token.');
  assert.match(workflow, /"\$GITHUB_REF_NAME" != "v\$version"/, 'The tag names the package version.');
  assert.match(workflow, /git merge-base --is-ancestor "\$GITHUB_SHA" origin\/main/, 'The tagged commit is on main.');
  assert.match(workflow, /git archive "\$GITHUB_SHA" \| tar -x -C "\$package"\n {10}cd "\$package"\n(?: {10}npm (?!publish)[^\n]*\n)* {10}npm publish --access public\n$/, 'It publishes a clean export of the tag, from that export.');
  // The tag is pushed after CI passed on its commit; the job waits for that result rather than trusting the order.
  const job = /^  [a-z]+:\n    name: ([^\n]+)$/m.exec(read('.github/workflows/ci.yml'))?.[1];
  assert.ok(job && workflow.includes(`          CHECK: ${job}\n`), `It waits for the check that ci.yml's job reports (${job}).`);
  const gate = workflow.indexOf('check-runs'), publish = workflow.indexOf('npm publish');
  assert.ok(gate > 0 && gate < publish && /case " \$runs " in \*" completed\/success "\*\) exit 0 ;; esac/.test(workflow), 'It publishes only after a successful CI run of the tagged commit.');
  assert.match(workflow, /^      checks: read$/m, 'It may read the commit\'s check runs.');
  assert.match(workflow, /^  group: publish-\$\{\{ github\.ref_name \}\}$/m, 'Runs of different tags do not replace each other.');
});

test('release notes and install instructions name the package version', () => {
  const version = pkg.version;
  assert.equal(read('CHANGELOG.md').match(/^## (\S+)/m)?.[1], version, 'The newest changelog section is the package version.');
  assert.ok(existsSync(new URL(`../docs/releases/v${version}.md`, import.meta.url)), `docs/releases/v${version}.md exists`);
  for (const path of ['README.md', 'docs/QUICKSTART.md', `docs/releases/v${version}.md`]) {
    const text = read(path);
    assert.ok(text.includes(`opencode plugin add ${pkg.name}@${version}`), `${path} installs ${pkg.name}@${version}`);
    assert.ok(text.includes(`github:WTLAIB/opencode-azure-devops-pr-review-v2#v${version}`), `${path} names the v${version} Git package`);
    for (const [, other] of text.matchAll(/opencode plugin (?:add|remove) (?:opencode-azure-devops-pr-review@|'github:WTLAIB\/opencode-azure-devops-pr-review-v2#v)(\d+\.\d+\.\d+)/g)) {
      assert.equal(other, version, `${path} installs or removes only v${version}`);
    }
  }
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
