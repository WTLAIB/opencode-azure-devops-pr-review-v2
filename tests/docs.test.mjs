// What the Markdown pages promise a reader: their links lead somewhere, and the shell commands of
// docs/UPGRADING_OPENCODE.md do what the page says of them. Those commands run in a disposable home with stand-ins
// for `opencode` and `npm`: no OpenCode, no installation and no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  accessSync, chmodSync, constants, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync,
  rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = path => readFileSync(join(root, path), 'utf8');

// ---- Links ----

// The files of the repository by their path from its root. A checkout holds more than Git tracks: installed packages
// and private directories, whose names begin with a dot, as only .github's does among the tracked ones. A clean
// checkout, as CI has, holds nothing else.
function repositoryFiles(directory = '') {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap(entry => {
    const path = posix.join(directory, entry.name);
    if (!entry.isDirectory()) return [path];
    return entry.name === 'node_modules' || (entry.name.startsWith('.') && path !== '.github') ? [] : repositoryFiles(path);
  });
}

// A page's text without its fenced blocks, whose content is no Markdown.
function withoutFences(text) {
  let fence = '';
  return text.split('\n').map(line => {
    const mark = /^\s*(?:> ?)*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = '';
      return '';
    }
    if (!mark || (mark[1][0] === '`' && mark[2].includes('`'))) return line;
    fence = mark[1];
    return '';
  }).join('\n');
}

// The targets of a page's links and images: inline ones, reference definitions and HTML attributes.
function targets(text) {
  // A code span is quoted text; one never crosses a blank line.
  const prose = withoutFences(text).replace(/(?<!`)(`+)(?!`)(?:(?!\n\s*\n)[\s\S])*?(?<!`)\1(?!`)/g, 'code');
  return [
    ...prose.matchAll(/\]\(\s*(?:<([^>\n]*)>|((?:[^\s()]|\([^\s()]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g),
    ...prose.matchAll(/^ {0,3}\[[^\]\n]+\]:\s*(?:<([^>\n]*)>|(\S+))/gm),
    ...prose.matchAll(/<(?:a|img|source|video)\b[^>]*?\s(?:href|src|srcset|poster)=(?:"([^"]*)"|'([^']*)')/gi),
  ].map(match => match[1] ?? match[2]);
}

// The anchors GitHub gives a page's headings: the heading's text in lower case, without punctuation, a hyphen for
// each space, and a number where an earlier heading has the same anchor.
function anchors(text) {
  const seen = new Set();
  for (const [, heading] of withoutFences(text).matchAll(/^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/gm)) {
    const words = heading.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(?<![\p{L}\p{N}_])(_+)(\S(?:.*?\S)?)\1(?![\p{L}\p{N}_])/gu, '$2');
    const anchor = words.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replaceAll(' ', '-');
    let name = anchor;
    for (let n = 1; seen.has(name); n++) name = `${anchor}-${n}`;
    seen.add(name);
  }
  return seen;
}

// Every relative link of `page` that leads nowhere. `files` are the repository's, `text` gives a page's text.
function brokenLinks(page, files, text) {
  const problems = [];
  for (const target of targets(text(page))) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue;
    const [, place, anchor] = /^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/s.exec(target);
    // GitHub reads a path that begins with a slash from the repository's root.
    const path = !place ? page : posix.normalize(place.startsWith('/') ? place.slice(1) : posix.join(posix.dirname(page), decodeURI(place)));
    const directory = path === '.' || files.some(file => file.startsWith(path.endsWith('/') ? path : `${path}/`));
    if (!files.includes(path) && !directory) problems.push(`${page} links ${target}, and the repository has no ${path}`);
    else if (anchor && path.endsWith('.md') && !anchors(text(path)).has(decodeURI(anchor))) problems.push(`${page} links ${target}, and ${path} has no such heading`);
  }
  return problems;
}

test('every relative link and image of the Markdown pages names a file of the repository, and its #heading a heading of that page', () => {
  const files = repositoryFiles(), pages = files.filter(file => file.endsWith('.md'));
  assert.ok(pages.includes('README.md') && pages.includes('docs/rules/since.md') && pages.includes('.github/pull_request_template.md'), 'The pages of every directory are read.');
  assert.deepEqual(pages.flatMap(page => brokenLinks(page, files, read)), [], 'A link of a page leads nowhere: correct the link, or the heading it names.');
});

test('the link check reads links, code and headings as GitHub does', () => {
  const pages = {
    'docs/a.md': [
      '# A page', '## `--since`: what *is* new?', '## Twice', '## Twice', '## snake_case and _stress_ ##', '```md', '## Quoted', '```',
      '[1](b.md) ![2](img/x.png "Title") [`3`](../README.md#top) [4](#twice-1) [5](#--since-what-is-new) [6](#snake_case-and-stress)',
      '[7](https://example.com/none.md) [8](mailto:a@example.com) [9](/docs/b.md) [10](img) [11](<b.md>)', '[r]: b.md', '<img src="img/x.png">',
      '`[quoted](none.md)`', '~~~', '[quoted](none.md)', '~~~',
    ].join('\n'),
    'docs/b.md': '[1](none.md) ![2](img/X.png)\n[3](a.md#quoted) [4](#none) [5](a.md#twice-2) [6](../../outside.md)\n\n[r]: gone.md\n<img alt="7" src="gone.png">',
    'README.md': '# Top',
  };
  const files = [...Object.keys(pages), 'docs/img/x.png'];
  assert.deepEqual(brokenLinks('docs/a.md', files, page => pages[page]), []);
  assert.deepEqual(brokenLinks('docs/b.md', files, page => pages[page]).map(problem => /links (\S+),/.exec(problem)[1]),
    ['none.md', 'img/X.png', 'a.md#quoted', '#none', 'a.md#twice-2', '../../outside.md', 'gone.md', 'gone.png']);
});

// ---- The commands of docs/UPGRADING_OPENCODE.md ----

const RELEASE = '9.9.9', EARLIER = '9.9.8';
// The programs the commands may use beside `opencode` and `npm`: the PATH they run with holds nothing else.
const TOOLS = ['basename', 'cp', 'date', 'ln', 'mkdir', 'mv', 'realpath', 'rm'];

function commandsUnder(heading) {
  const section = read('docs/UPGRADING_OPENCODE.md').split(/^## /m).find(part => part.startsWith(`${heading}\n`));
  const blocks = [...(section ?? '').matchAll(/^```sh\n([\s\S]*?)^```$/gm)].map(match => match[1]);
  assert.equal(blocks.length, 1, `docs/UPGRADING_OPENCODE.md has one block of commands under "${heading}"`);
  // With the PATH and the programs below, this keeps a changed page from reaching a program or a file outside the disposable home.
  assert.doesNotMatch(blocks[0], /(?:^|[^\w"}~])\/\w|\.\.|\bPATH=|\$\{?PATH\b/m, `The commands under "${heading}" name no absolute path, no parent directory and no PATH.`);
  // Nor anything by which a relative name would mean another place, or that writes without one of those programs.
  assert.doesNotMatch(blocks[0], /(?:^|[;&|({])\s*(?:cd|pushd|popd|eval|exec|source|\.)(?:\s|$)|[<>]/m, `The commands under "${heading}" change no directory, evaluate no text and redirect nothing.`);
  return blocks[0];
}

// The block with the first `from` filled in, as the page asks the reader to.
function fill(block, from, to) {
  assert.ok(block.includes(from), `The commands leave ${from} for the reader to fill in.`);
  return block.replace(from, to);
}

// Every file and link below a directory, by its path: a file's content, or where a link leads.
function tree(directory, prefix = '') {
  if (!existsSync(directory)) return {};
  return Object.assign({}, ...readdirSync(directory, { withFileTypes: true }).map(entry => {
    const path = join(directory, entry.name), name = prefix + entry.name;
    if (entry.isSymbolicLink()) return { [name]: `-> ${readlinkSync(path)}` };
    return entry.isDirectory() ? { [`${name}/`]: 'directory', ...tree(path, `${name}/`) } : { [name]: readFileSync(path, 'utf8') };
  }));
}

function put(directory, files) {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, name)), { recursive: true });
    writeFileSync(join(directory, name), content);
  }
}

const database = (state, name = 'opencode.db') => ({ [name]: `${state} database`, [`${name}-wal`]: `${state} wal`, [`${name}-shm`]: `${state} shm` });
const under = (directory, files) => Object.fromEntries(Object.entries(files).map(([name, content]) => [`${directory}/${name}`, content]));

// Where OpenCode keeps its files in a home.
const DATA = '.local/share/opencode';

// A home whose OpenCode keeps `files` in its data directory. `run` runs commands there as a shell with no other
// environment would, and returns what they called, in order, with the home written as ~.
function sandbox(t, files) {
  const base = mkdtempSync(join(tmpdir(), 'azpr-docs-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const home = join(base, 'home'), bin = join(base, 'bin'), state = join(base, 'state'), data = join(home, DATA);
  for (const directory of [home, bin, state, data]) mkdirSync(directory, { recursive: true });
  put(data, files);
  const script = (name, body) => {
    writeFileSync(join(bin, name), [
      '#!/bin/sh', `call="${name} $*"`, `printf '%s\\n' "$call" >> '${state}/calls'`,
      `IFS= read -r fail < '${state}/fail'`, 'if [ "$call" = "$fail" ]; then exit 1; fi', body, '',
    ].join('\n'));
    chmodSync(join(bin, name), 0o755);
  };
  const program = name => process.env.PATH.split(delimiter).map(directory => join(directory, name)).find(path => {
    try { accessSync(path, constants.X_OK); return statSync(path).isFile(); } catch { return false; }
  });
  // A variable that a changed page leaves empty makes `$data/blobs` a path of this machine: no program is given one.
  // Nor does one run from a directory outside the disposable home, where a relative name would be a file of this machine.
  const inside = `case "$PWD" in '${base}'|'${base}'/*) ;; *) exit 3;; esac; for path; do case "$path" in *..*) exit 3;; '${base}'/*) ;; /*) exit 3;; esac; done`;
  // The program itself gets this process's PATH, since the first one there may be a wrapper that looks for the next.
  const real = name => `PATH='${process.env.PATH}'\nexec '${program(name)}'`;
  for (const name of TOOLS) script(name, name === 'date' ? `IFS= read -r now < '${state}/now'\n${real(name)} -u -d "@$now" "$@"` : `${inside}\n${real(name)} "$@"`);
  // It colours its version, as where colours are forced, unless NO_COLOR asks for none.
  script('opencode', [
    'case "$*" in', `  'debug paths data') echo '${data}';;`, `  'debug paths db') echo '${data}/opencode.db';;`,
    `  --version) IFS= read -r version < '${state}/version'`,
    `    if [ "$NO_COLOR" = 1 ]; then echo "opencode v$version"; else printf '\\033[1mopencode v%s\\033[0m\\n' "$version"; fi;;`,
    `  'service stop'|'service start') ;;`, '  *) exit 2;;', 'esac',
  ].join('\n'));
  script('npm', [
    `IFS= read -r elsewhere < '${state}/elsewhere'`, 'case "$*" in',
    `  'install -g @opencode/cli@'*) if [ "$elsewhere" = no ]; then echo "\${3#@opencode/cli@}" > '${state}/version'; fi;;`, '  *) exit 2;;', 'esac',
  ].join('\n'));
  return {
    home, data,
    // `now` is the clock in seconds, `fail` the one call that fails, and `elsewhere` an npm whose OpenCode is not the
    // one the shell runs.
    run(commands, { from = EARLIER, now = 1_800_000_000, fail = '', elsewhere = false } = {}) {
      for (const [name, value] of Object.entries({ calls: '', version: `${from}\n`, now: `${now}\n`, fail: `${fail.replaceAll('~', home)}\n`, elsewhere: elsewhere ? 'yes\n' : 'no\n' })) writeFileSync(join(state, name), value);
      const { status, stdout, stderr, error } = spawnSync('/bin/sh', ['-c', `umask 022\n${commands}`], { cwd: home, env: { HOME: home, PATH: bin }, encoding: 'utf8', timeout: 30_000 });
      assert.ifError(error);
      return { status, stderr, last: stdout.trimEnd().split('\n').at(-1), calls: readFileSync(join(state, 'calls'), 'utf8').replaceAll(home, '~').split('\n').slice(0, -1) };
    },
    all: () => tree(home),
    // The directories the commands made in the home.
    made: prefix => readdirSync(home).filter(name => name.startsWith(prefix)).sort().map(name => join(home, name)),
  };
}

const mode = path => statSync(path).mode & 0o777;
const succeeded = (result, what) => assert.equal(result.status, 0, `${what}: ${result.stderr}`);
const position = (calls, pattern) => calls.findIndex(call => pattern.test(call));
const CHANGES = /^(?:mkdir|cp|mv|ln|rm|npm|opencode service)\b/;

// Each call of a run that succeeds fails in a run of its own: that run fails, and makes no later call of the first.
function eachStepNeedsTheOneBefore(good, runWith) {
  for (const [index, fail] of good.entries()) {
    const result = runWith(fail);
    assert.ok(result.calls.includes(fail), `${fail} is called again`);
    assert.notEqual(result.status, 0, `The commands fail where this one does: ${fail}`);
    const later = good.slice(index + 1).filter(call => result.calls.includes(call));
    assert.deepEqual(later, [], `Nothing runs after a step that failed: ${fail}`);
  }
}

const upgradeCommands = () => fill(commandsUnder('Back up and upgrade'), 'version=X.Y.Z', `version=${RELEASE}`);
const OLD = { ...database('old'), 'blobs/ab/file': 'old blob' };
const OTHERS = { 'auth.json': 'private', 'log/one.log': 'log' };

test('the upgrade commands change nothing while the release is not filled in, or where no database is found', t => {
  const box = sandbox(t, { ...OLD, ...OTHERS });
  const before = box.all();
  const unfilled = box.run(commandsUnder('Back up and upgrade'));
  assert.deepEqual(unfilled.calls, [], 'Without a release the commands end at once.');
  assert.deepEqual(box.all(), before);
  rmSync(join(box.data, 'opencode.db'));
  const without = box.all();
  const none = box.run(upgradeCommands());
  assert.notEqual(none.status, 0);
  assert.deepEqual(none.calls.filter(call => CHANGES.test(call)), [], 'Without a database no directory is made, the service is not stopped and nothing is installed.');
  assert.deepEqual(box.all(), without);
});

test('the upgrade commands copy the database, the two files beside it and the blobs, and nothing else, before they install the release', t => {
  const box = sandbox(t, { ...OLD, ...OTHERS });
  const before = tree(box.data);
  const result = box.run(upgradeCommands());
  succeeded(result, 'the upgrade');
  const [backup, ...more] = box.made('opencode-db-backup-');
  assert.deepEqual(more, []);
  assert.deepEqual(tree(backup), { 'db/': 'directory', ...under('db', database('old')), 'blobs/': 'directory', 'blobs/ab/': 'directory', 'blobs/ab/file': 'old blob' });
  assert.deepEqual(tree(box.data), before, 'What OpenCode uses stays as it was.');
  const { calls } = result;
  const install = calls.indexOf(`npm install -g @opencode/cli@${RELEASE}`);
  const stop = calls.indexOf('opencode service stop');
  assert.ok(stop >= 0 && stop < position(calls, /^cp /), 'The service is stopped before anything is copied.');
  assert.ok(install > calls.findLastIndex(call => call.startsWith('cp ')), 'The release is installed after the last copy.');
  assert.ok(calls.indexOf('opencode service start') > install, 'The service starts on the new release.');
  // SQLite keeps the two files only while it needs them, and OpenCode makes the blobs directory with its first file.
  const bare = sandbox(t, { 'opencode.db': 'old database' });
  succeeded(bare.run(upgradeCommands()), 'the upgrade of a database alone');
  assert.deepEqual(tree(bare.made('opencode-db-backup-')[0]), { 'db/': 'directory', 'db/opencode.db': 'old database' });
});

test('no step of the upgrade commands runs after one that failed, so nothing is installed without a complete backup', t => {
  const box = sandbox(t, OLD);
  const before = tree(box.data);
  const again = options => {
    for (const path of box.made('opencode-db-backup-')) rmSync(path, { recursive: true });
    return box.run(upgradeCommands(), options);
  };
  const good = again();
  succeeded(good, 'the upgrade');
  assert.equal(good.calls.filter(call => call.startsWith('cp ')).length, 4, 'Each copy is a step of its own.');
  eachStepNeedsTheOneBefore(good.calls, fail => again({ fail }));
  assert.deepEqual(tree(box.data), before, 'The database is as it was, whichever step failed.');
  const elsewhere = again({ elsewhere: true });
  assert.notEqual(elsewhere.status, 0, 'The commands fail where the shell runs another release than the one installed.');
  assert.ok(elsewhere.calls.some(call => call.startsWith('npm ')) && !elsewhere.calls.includes('opencode service start'), 'The release was installed, and the service is not started.');
});

test('the upgrade commands copy a linked database from the file it names, and linked blobs as the directory they name', t => {
  const box = sandbox(t, OTHERS);
  put(box.home, { ...under('disk', database('old', 'real.db')), 'place/ab/file': 'old blob' });
  symlinkSync('../../../disk/real.db', join(box.data, 'opencode.db'));
  symlinkSync('../../../place', join(box.data, 'blobs'));
  succeeded(box.run(upgradeCommands()), 'the upgrade');
  assert.deepEqual(tree(box.made('opencode-db-backup-')[0]), { 'db/': 'directory', ...under('db', database('old', 'real.db')), 'blobs/': 'directory', 'blobs/ab/': 'directory', 'blobs/ab/file': 'old blob' });
});

test('every run of the upgrade commands makes a backup directory of its own that only its owner can read, and names it last', t => {
  const box = sandbox(t, OLD);
  const first = box.run(upgradeCommands());
  succeeded(first, 'the first run');
  const [backup] = box.made('opencode-db-backup-');
  assert.equal(mode(backup), 0o700, 'Only its owner can read the backup.');
  assert.ok(first.last.endsWith(backup), `The last line names the backup: ${first.last}`);
  const kept = tree(backup);
  put(box.data, database('changed'));
  // A run of the same second finds the directory there and ends; one of the next second makes its own.
  const same = box.run(upgradeCommands());
  assert.notEqual(same.status, 0, 'A directory that is there already ends the commands.');
  assert.ok(!same.calls.includes('opencode service stop'));
  assert.deepEqual(tree(backup), kept, 'A later run changes nothing of an earlier backup.');
  const next = box.run(upgradeCommands(), { now: 1_800_000_001 });
  succeeded(next, 'a run one second later');
  const [, second, ...more] = box.made('opencode-db-backup-');
  assert.deepEqual(more, []);
  assert.ok(second && next.last.endsWith(second), `The last line names the backup of its own run: ${next.last}`);
  assert.deepEqual(tree(backup), kept, 'A later run changes nothing of an earlier backup.');
  assert.equal(tree(second)['db/opencode.db'], 'changed database');
});

const BACKUP = 'opencode-db-backup-20270101-000000';
const backCommands = () => fill(fill(commandsUnder('Going back'), 'version=X.Y.Z', `version=${EARLIER}`), '~/opencode-db-backup-YYYYMMDD-HHMMSS', `~/${BACKUP}`);
const NEW = { ...database('new'), 'blobs/ab/file': 'new blob', 'blobs/cd/other': 'new other blob' };
// A home after an upgrade: the newer database in use, and the backup of the older one.
function upgraded(t, files = NEW, backup = { ...under('db', database('old')), 'blobs/ab/file': 'old blob' }) {
  const box = sandbox(t, { ...files, ...OTHERS });
  put(join(box.home, BACKUP), backup);
  return { ...box, back: options => box.run(backCommands(), { from: RELEASE, ...options }), backup: () => tree(join(box.home, BACKUP)), since: () => box.made('opencode-db-since-upgrade-') };
}

// The same where the database and the blobs directory are links to other places. The links are relative: one that is only
// moved names another place from its new directory.
function upgradedWithLinks(t) {
  const box = upgraded(t, {}, { ...under('db', database('old', 'real.db')), 'blobs/ab/file': 'old blob' });
  put(box.home, { ...under('disk', database('new', 'real.db')), 'place/ab/file': 'new blob' });
  symlinkSync('../../../disk/real.db', join(box.data, 'opencode.db'));
  symlinkSync('../../../place', join(box.data, 'blobs'));
  return box;
}

test('going back puts the newer database aside in a directory only its owner can read, deletes nothing, and restores the backup', t => {
  const box = upgraded(t);
  const newer = tree(box.data), backup = box.backup();
  const result = box.back();
  succeeded(result, 'going back');
  const [since, ...more] = box.since();
  assert.deepEqual(more, []);
  assert.equal(mode(since), 0o700, 'Only its owner can read what was put aside.');
  assert.ok(result.last.endsWith(since), `The last line names the directory: ${result.last}`);
  const blobs = Object.fromEntries(Object.entries(newer).filter(([name]) => name.startsWith('blobs/')));
  assert.deepEqual(tree(since), { 'db/': 'directory', ...under('db', database('new')), ...blobs }, 'All of the newer database and its blobs is kept.');
  assert.deepEqual(tree(box.data), tree(sandbox(t, { ...OLD, ...OTHERS }).data), 'The backup is in place, and the other files of OpenCode are as they were.');
  assert.deepEqual(box.backup(), backup, 'The backup stays.');
  const { calls } = result, stop = calls.indexOf('opencode service stop');
  assert.ok(stop >= 0 && stop < position(calls, /^mv /), 'The service is stopped before anything is moved.');
  assert.ok(calls.indexOf('opencode service start') > calls.findLastIndex(call => /^(?:cp|mv) /.test(call)), 'The service starts on the restored database.');
});

test('going back ends before it stops the service, installs or moves anything without the backup, and at once without the release', t => {
  const box = upgraded(t);
  const before = box.all();
  const unfilled = box.run(fill(commandsUnder('Going back'), '~/opencode-db-backup-YYYYMMDD-HHMMSS', `~/${BACKUP}`), { from: RELEASE });
  assert.deepEqual(unfilled.calls, [], 'Without a release the commands end at once.');
  assert.deepEqual(box.all(), before);
  const missing = box.run(fill(commandsUnder('Going back'), 'version=X.Y.Z', `version=${EARLIER}`), { from: RELEASE });
  assert.notEqual(missing.status, 0);
  assert.deepEqual(missing.calls.filter(call => CHANGES.test(call)), [], 'Without the backup the service is not stopped, and nothing is installed or moved.');
  assert.deepEqual(box.all(), before);
});

test('going back moves nothing where the shell runs another OpenCode than the release installed', t => {
  const box = upgraded(t);
  const newer = tree(box.data);
  const result = box.back({ elsewhere: true });
  assert.notEqual(result.status, 0);
  assert.ok(result.calls.some(call => call.startsWith('npm ')), 'The release was installed, somewhere else.');
  assert.deepEqual(tree(box.data), newer, 'The database and the blobs are where they were.');
});

test('going back leaves no file of the newer database beside the restored one', t => {
  const box = upgraded(t, NEW, { 'db/opencode.db': 'old database' });
  succeeded(box.back(), 'going back');
  assert.deepEqual(Object.keys(tree(box.data)).filter(name => name.startsWith('opencode.db')), ['opencode.db'], 'SQLite would apply a newer -wal to the restored database.');
  assert.deepEqual(tree(join(box.since()[0], 'db')), database('new'));
});

test('going back keeps a linked database as a link to the restored file, and puts a blobs link aside as a link to its place', t => {
  const box = upgradedWithLinks(t);
  succeeded(box.back(), 'going back');
  const [since] = box.since();
  assert.equal(readlinkSync(join(box.data, 'opencode.db')), '../../../disk/real.db', 'The link to the database stays.');
  assert.deepEqual(tree(join(box.home, 'disk')), database('old', 'real.db'), 'The file it names is restored.');
  assert.deepEqual(tree(join(since, 'db')), database('new', 'real.db'), 'The newer file it named is put aside.');
  assert.deepEqual(tree(join(box.home, 'place')), { 'ab/': 'directory', 'ab/file': 'new blob' }, 'The place the blobs link named keeps what it held.');
  assert.ok(lstatSync(join(since, 'blobs')).isSymbolicLink(), 'The blobs link is put aside as a link.');
  assert.ok(existsSync(join(since, 'blobs')) && readFileSync(join(since, 'blobs/ab/file'), 'utf8') === 'new blob', 'The link put aside leads to the place it named.');
  assert.ok(lstatSync(join(box.data, 'blobs')).isDirectory(), 'The restored blobs are a directory.');
  assert.equal(readFileSync(join(box.data, 'blobs/ab/file'), 'utf8'), 'old blob');
});

test('where a step of going back fails, no later one runs, the backup is whole and what was moved is in the directory it made', t => {
  // Each home, with where a newer file is before it is moved and where it is put aside.
  const plain = [upgraded, Object.entries(NEW).map(([name, content]) => [content, `${DATA}/${name}`, name.startsWith('blobs/') ? name : `db/${name}`])];
  const linked = [upgradedWithLinks, [
    ...Object.entries(database('new', 'real.db')).map(([name, content]) => [content, `disk/${name}`, `db/${name}`]), ['new blob', 'place/ab/file'],
  ]];
  for (const [home, newer] of [plain, linked]) {
    const attempt = options => {
      const box = home(t), backup = box.backup(), result = box.back(options), failed = options?.fail ?? 'no step';
      assert.deepEqual(box.backup(), backup, `The backup stays as it was where this fails: ${failed}`);
      const [since] = box.since(), aside = since ? tree(since) : {}, all = box.all();
      for (const [content, place, kept] of newer) assert.ok(all[place] === content || aside[kept] === content, `${place} of the newer database is there or put aside where this fails: ${failed}`);
      return result;
    };
    const good = attempt();
    succeeded(good, 'going back');
    eachStepNeedsTheOneBefore(good.calls, fail => attempt({ fail }));
  }
});
