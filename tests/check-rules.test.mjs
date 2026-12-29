// The rules of scripts/check-rules.mjs: the sources keep each of them, and small sources that break one are found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RULES, brokenRules, shippedSources } from '../scripts/check-rules.mjs';

const shipped = shippedSources();
/** The sources of src/ keep the rule. */
const kept = (rule, message) => assert.deepEqual(brokenRules(shipped, [rule]), [], message);
/** Each of `sources` ([file, text]) breaks the rule, and what is found says what `says` matches; each of `fine` keeps it. */
function finds(rule, says, sources, fine = []) {
  for (const [file, text] of sources) {
    const found = brokenRules({ [file]: text }, [rule]);
    assert.ok(found.length > 0, `${rule} finds what is wrong in ${file}: ${text}`);
    for (const line of found) {
      assert.match(line, says, text);
      assert.ok(line.startsWith(`${file}:`) && line.includes(`[${rule}]`), 'It names the file and the rule.');
    }
  }
  for (const [file, text] of fine) assert.deepEqual(brokenRules({ [file]: text }, [rule]), [], text);
}

test('only reviewMethod tells from the record how a saved review\'s findings were produced', () => {
  kept('methodKind', 'No other function judges a method\'s kind; sinceRecord, which is given a method alone, is the named exception.');
  finds('methodKind', /ask reviewMethod\(review\)/, [
    ['src/runtime.mjs', 'const f = review => review.method?.kind !== \'reviewers\';'],
    ['src/runtime.mjs', 'const f = review => { const how = review.method; return how.kind === \'reviewers\'; };'],
    ['src/runtime.mjs', 'const f = review => { const { method: { kind } } = review; return kind; };'],
    ['src/runtime.mjs', 'const f = ({ method }) => method[\'kind\'];'],
    ['src/runtime.mjs', 'const f = review => review.verification === \'none\';'],
  ], [
    ['src/runtime.mjs', 'const f = review => reviewMethod(review) === \'reviewers\'; const copy = final => ({ verification: final.verification, method: final.method });'],
    ['src/comments.mjs', 'export function reviewMethod(review) { return review.method.kind === \'reviewers\' && review.verification === \'none\'; }'],
  ]);
  assert.match(brokenRules({ 'src/comments.mjs': 'export const reviewMethod = () => null;' }, ['methodKind']).join('\n'), /the exception for reviewMethod stands for nothing/, 'An exception that nothing uses is reported.');
});

const inRuntime = body => `async function setupAzurePrReview() { const store = await createReviewStore({}).catch(() => null); const writes = createReviewWrites(); await store.load(); ${body}\n async function evictReviews() { await store.enforceLimit(); } }`;

test('every save and removal of a review\'s record in the runtime waits its turn in the one queue of review writes', () => {
  kept('reviewWrites', 'Each write is part of an action given to writes.write or writes.latest; the load and the limit on disk are the named exceptions.');
  finds('reviewWrites', /outside the queue of the review's record/, [
    'const markUsed = review => store.save(review);',
    'const evict = async old => { await store.remove(old).catch(() => {}); };',
    'const markUsed = review => { const { save } = store; return save(review); };',
    'const markUsed = review => { const kept = store; return kept.save(review); };',
    'const change = (review, how) => store[how](review);',
    // Queued, but the queue does not wait for it.
    'const save = review => writes.write(review.id, () => { void store.save(review); });',
    'const save = review => writes.write(review.id, async () => { setTimeout(() => store.save(review)); });',
    // Another function than the queue's action, and the exceptions' calls in another place.
    'const save = review => later.write(review.id, () => store.save(review));',
    'const trim = () => store.enforceLimit();',
    'const again = () => store.load();',
  ].map(body => ['src/runtime.mjs', inRuntime(body)]), [
    ['src/runtime.mjs', inRuntime('const save = review => writes.write(review.id, async () => { await store.save(review); });')],
    ['src/runtime.mjs', inRuntime('const save = review => writes.latest(review.id, () => store.save(review)); const drop = old => writes.write(old.id, () => store.remove(old)).catch(() => {});')],
    ['src/runtime.mjs', inRuntime('const end = run => store.runs.remove(run.id);')],
  ]);
  finds('reviewWrites', /a second queue/, [['src/runtime.mjs', inRuntime('const more = createReviewWrites();')]]);
});

test('of src/, only setup.mjs writes the settings file and the token file, and asks Azure DevOps whether a token works', () => {
  kept('setupWrites', 'The other modules read the two files, or write files of their own and know neither path.');
  finds('setupWrites', /only src\/setup\.mjs/, [
    ['src/runtime.mjs', 'import { writeFile } from \'node:fs/promises\';'],
    ['src/runtime.mjs', 'import * as fs from \'node:fs\';'],
    ['src/runtime.mjs', 'const fs = import(\'node:fs/promises\');'],
    ['src/runtime.mjs', 'import { open } from \'node:fs/promises\'; const f = path => open(path, \'w\');'],
    ['src/runtime.mjs', 'import { open, constants } from \'node:fs/promises\'; const f = path => open(path, constants.O_RDONLY | constants.O_CREAT);'],
    ['src/runtime.mjs', 'const f = (options, text) => writeText(options.settingsPath, text);'],
    ['src/runtime.mjs', 'const f = (settings, text) => { const { patFile } = settings.azure; return writeText(patFile, text); };'],
    ['src/runtime.mjs', 'const f = (path, text) => Bun.write(path, text);'],
    ['src/store.mjs', 'const f = (settingsPath) => {};'],
    ['src/store.mjs', 'const f = root => join(root, \'settings.json\');'],
    ['src/runtime.mjs', 'const f = (azure, run) => azure.access(run);'],
    ['src/runtime.mjs', 'const f = (azure, run) => { const { access } = azure; return access(run); };'],
  ], [
    ['src/runtime.mjs', 'import { constants, open, readFile } from \'node:fs/promises\'; const f = path => open(path, constants.O_RDONLY | constants.O_NOFOLLOW); const g = options => readFile(options.settingsPath, \'utf8\');'],
    ['src/setup.mjs', 'import { writeFile } from \'node:fs/promises\'; const f = (settingsPath, client) => writeFile(settingsPath, client.access());'],
    ['src/store.mjs', 'import { writeFile } from \'node:fs/promises\'; const f = path => writeFile(path, \'\');'],
  ]);
});

const inView = (body, more = '') => `import { SETUP_RPC } from "./tui-setup.mjs"\n${more}\nfunction panelPart(context) { context.client.session.command({}) }\nfunction setupPart(context) { const rpc = context.client.rpc(SETUP_RPC); ${body} }`;

test('the dialogs of /pr-setup use the server part\'s RPC and the screen: no file, no network, no model, no command, no store', () => {
  kept('setupDialogs', 'src/tui-setup.mjs, setupPart of the view and all that it comes to reach nothing else.');
  finds('setupDialogs', /the setup dialogs hand every answer to src\/setup\.mjs/, [
    ['src/tui-setup.mjs', 'export const f = url => fetch(url);'],
    ['src/tui-setup.mjs', 'export const f = url => globalThis.fetch?.(url);'],
    ['src/tui-setup.mjs', 'export const f = token => Bun?.write("t", token);'],
    ['src/tui-setup.mjs', 'export const f = () => process.env.HOME;'],
    ['src/tui-setup.mjs', 'export const f = token => console.log(token);'],
    ['src/tui-setup.mjs', 'export const f = () => import("node:fs");'],
    ...[
      'context.client.session?.command?.({})',
      'const { client } = context; client.session.prompt({})',
      'const session = context.client.session; session.command({})',
      'context.client?.session?.generate?.({})',
      'context.client["session"].command({})',
      'context.data.session.remove("s")',
      'context.storage.set("a", 1)',
      'const all = { ...context }',
      'context.client.rpc(OTHER_RPC)',
    ].map(body => ['src/tui-view.jsx', inView(body, 'const OTHER_RPC = {}')]),
    // What setupPart comes to is looked at as well: a function, and a component with the context in its props.
    ['src/tui-view.jsx', inView('ask(context)', 'function ask(context) { return context.client.message.list({}) }')],
    ['src/tui-view.jsx', inView('ask(context)', 'const ask = (context) => <Field context={context} />\nfunction Field(props) { props.context.client.session.command({}); return <box /> }')],
    ['src/tui-view.jsx', inView('ask(context)', 'function ask(host) { return host.client.message.list({}) }')],
    ['src/tui-view.jsx', inView('note()', 'const note = () => new WebSocket("ws://localhost")')],
    ['src/tui-view.jsx', inView('createReader({})', 'import { createReader } from "./tui-model.mjs"')],
  ], [
    ['src/tui-view.jsx', inView('ask(context)', 'const ask = (context) => <Field context={context} />\nfunction Field(props) { return <box fg={props.context.theme.text} /> }')],
    ['src/tui-view.jsx', inView('rpc.status({}); context.data.listen(() => {}); context.data.session?.get?.("s"); context.data.location.model.list(); context.ui.dialog.select({}); context.keymap.layer(() => ({}))')],
  ]);
  finds('setupDialogs', /there is no function setupPart\(context\)/, [['src/tui-view.jsx', 'function setupPart(host) { host.client.session.command({}) }']]);
  finds('setupDialogs', /imports nothing/, [['src/tui-setup.mjs', 'import "node:fs";']]);
});

const request = 'async function send({ method, url }) { return fetchImpl(url, { method }); }\n  async function request(run, { method = "GET", path }) { return queue.run(() => send({ method, url: path })); }';
const THREAD = 'async createThread(run, snapshot, item) { const body = { comments: [{ parentCommentId: 0, content: item.content }], status: 1 }; return request(run, { method: "POST", path: `${pullRequest(snapshot)}/threads`, body }); }';
const inAzure = (more = '', thread = THREAD) => `export function createAzureClient({ fetch: fetchImpl }) {\n  ${request}\n  const pullRequest = snapshot => snapshot.id;\n  return { ${thread}, threads: run => request(run, { path: "threads" }),\n    ${more} };\n}`;

test('AZPR sends Azure DevOps one kind of request besides a GET, the POST that creates a thread: no comment is changed or answered', () => {
  kept('azureMethods', 'createThread of src/azure.mjs makes the one POST.');
  const says = /AZPR creates threads and changes or answers no comment on a PR/;
  finds('azureMethods', says, [
    'reply: (run, snapshot, body) => request(run, { path: "comments", ["method"]: "x", body })',
    'change: (run, verb, body) => request(run, { method: verb, path: "threads/1", body })',
    'change: (run, options) => request(run, options)',
    'change: (run, options) => request(run, { path: "threads/1", ...options })',
    'change: (run, url) => send({ method: "patch", url })',
    'change: url => fetchImpl(url, { method: "patch" })',
    'change: run => [run].map(request)',
  ].map(more => ['src/azure.mjs', inAzure(more)]));
  const broken = (text, name = 'src/azure.mjs') => brokenRules({ [name]: text }, ['azureMethods']).join('\n');
  assert.deepEqual(broken(inAzure()), '');
  assert.match(broken(inAzure('close: (run, body) => request(run, { method: "PATCH", path: "threads/1", body })')), /the method PATCH is named outside/);
  assert.match(broken(inAzure('reply: (run, snapshot, body) => request(run, { method: "POST", path: `${pullRequest(snapshot)}/threads/1/comments`, body })')), says, 'A second POST is found.');
  // The one POST answers a comment where its path or its parent says so.
  assert.match(broken(inAzure('', THREAD.replace('/threads`', '/threads/${item.thread}/comments`'))), says, 'A POST to the comments of a thread is found.');
  assert.match(broken(inAzure('', THREAD.replace('parentCommentId: 0', 'parentCommentId: item.parent'))), says, 'An answer to a comment is found.');
  assert.match(broken('const f = url => fetch(url, { method: "PATCH" });', 'src/comments.mjs'), /the method PATCH is named outside/);
});

test('the command of the next round is written in one place, sinceText', () => {
  kept('sinceCommand', 'The help and the usage line of a command, with placeholders, are the named exceptions.');
  finds('sinceCommand', /take it from sinceText/, [
    ['src/wrap-up.mjs', 'const f = mode => `Run /pr-${mode} --since.`;'],
    ['src/wrap-up.mjs', 'const f = () => "/pr-review --since";'],
    ['src/wrap-up.mjs', 'const f = (mode, flag) => \'/pr-\' + mode + \' --since \' + flag;'],
    ['src/wrap-up.mjs', 'const f = (mode, on) => `/pr-${mode}${on ? \' --since\' : \'\'}`;'],
    ['src/wrap-up.mjs', 'const f = (name, url) => [`/${name}`, url, \'--since\'].join(\' \');'],
    ['src/wrap-up.mjs', 'const FLAG = \'--since\'; const f = mode => `/pr-${mode} ${FLAG}`;'],
  ], [
    ['src/wrap-up.mjs', 'const f = (mode, flag) => `Run ${sinceText({ mode, flag })}, which --since says.`; const g = mode => `--since cannot build on it; run /pr-${mode} again`;'],
    ['src/attribution.mjs', 'export const sinceText = ({ mode }) => `/pr-${mode} --since`;'],
  ]);
});

test('what stands in the data block of a notice went through enclose', () => {
  kept('noticeBlocks', 'Every writer of a block encloses its text.');
  finds('noticeBlocks', /without enclose/, [
    'const f = report => `<azpr_report_data>\\n${report}\\n</azpr_report_data>`;',
    'const f = report => \'<azpr_report_data>\\n\' + report + \'\\n</azpr_report_data>\';',
    'const f = report => `<azpr_report_data>\\n${enclose(\'comment\', report)}\\n</azpr_report_data>`;',
    'const f = (report, more) => `<azpr_report_data>\\n${enclose(\'report\', report)}${more}\\n</azpr_report_data>`;',
    'const f = report => { let safe = enclose(\'report\', report); safe += report; return `<azpr_report_data>\\n${safe}\\n</azpr_report_data>`; };',
    'const f = report => [\'<azpr_report_data>\', report].join(\'\\n\');',
    'const f = (name, report) => `<azpr_${name}_data>\\n${enclose(name, report)}\\n</azpr_${name}_data>`;',
  ].map(text => ['src/runtime.mjs', text]), [
    ['src/runtime.mjs', 'const f = report => `Data:\\n<azpr_report_data>\\n${enclose(\'report\', report)}\\n</azpr_report_data>\\nEnd`;'],
    ['src/runtime.mjs', 'const f = plan => { const safe = enclose(\'comment\', plan); return `<azpr_comment_data>\\n${safe}\\n</azpr_comment_data>`; };'],
    ['src/tui-model.mjs', 'const DATA = /<azpr_(report|comment)_data>\\n([^]*?)\\n<\\/azpr_\\1_data>/;'],
  ]);
});

test('npm run check runs every rule on the sources of src/, and fails where one is broken', t => {
  const { check } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts;
  assert.ok(check.split('&&').map(part => part.trim()).includes('node scripts/check-rules.mjs'), 'The check is a step of its own, whose failure ends the check.');
  assert.deepEqual(Object.keys(RULES).sort(), ['azureMethods', 'methodKind', 'noticeBlocks', 'reviewWrites', 'setupDialogs', 'setupWrites', 'sinceCommand', 'viewReads'], 'Each rule has a test here.');
  for (const name of ['runtime.mjs', 'azure.mjs', 'tui-view.jsx', 'plugin.js']) assert.ok(shipped[`src/${name}`], `${name} is among the sources.`);
  const root = mkdtempSync(join(tmpdir(), 'azpr-check-rules-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'src'));
  const run = text => {
    writeFileSync(join(root, 'src/new.mjs'), text);
    return spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/check-rules.mjs', import.meta.url)), root], { encoding: 'utf8' });
  };
  const good = run('export const f = review => review.id;\n'), bad = run('\nexport const f = review => review.method.kind;\n');
  assert.deepEqual([good.status, good.stderr], [0, '']);
  assert.equal(bad.status, 1, 'A broken rule fails the check.');
  assert.match(bad.stderr, /^src\/new\.mjs:2: \[methodKind\] .*reviewMethod\(review\)/, 'It says where, which rule, and what to do instead.');
});

test('the terminal view reads nothing of a session from the server by itself: only the functions it hands to createReader do', () => {
  assert.match(shipped['src/tui-view.jsx'], /createReader\(\{[^]*?client\.session\.inbox\.list\(/, 'The view hands the reading of an inbox to createReader.');
  kept('viewReads', 'The view reads a session past createReader (tui-model.mjs), where the order and the races of its answers are tested.');
  finds('viewReads', /is used outside createReader: the view reads a session from the server only in the functions it hands to createReader/, [
    ['src/tui-view.jsx', 'context.client.session.inbox.list({ sessionID })'],
    ['src/tui-view.jsx', 'context.client?.message?.list?.({ sessionID })'],
    ['src/tui-view.jsx', 'context["client"].session.list({})'],
    ['src/tui-view.jsx', 'const { client } = context'],
    ['src/tui-view.jsx', 'const session = context.client.session'],
    ['src/tui-view.jsx', 'data.session.sync(sessionID)'],
    ['src/tui-view.jsx', 'const { session } = data; session.sync(sessionID)'],
  ], [
    // The reader's functions, a command, the RPC of the setup and what the host holds already are no reading by the view.
    ['src/tui-view.jsx', 'createReader({ inbox: (id) => context.client.session.inbox.list({ id }), lookup: (id) => data.session.sync(id) }); context.client.session.command({}); context.client.rpc(SETUP_RPC); data.session.message.list(id); context.data.location.model.sync()'],
    ['src/tui-model.mjs', 'export const read = context => context.client.session.inbox.list({})'],
  ]);
  assert.deepEqual(brokenRules({ 'src/tui-view.jsx': '\ncontext.client.session.inbox.list({ sessionID })' }, ['viewReads']).map(line => line.slice(0, line.indexOf(' is used'))), ['src/tui-view.jsx:2: [viewReads] client.session.inbox.list'], 'It says what is read, and where.');
});
