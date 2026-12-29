import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { VIEW, compiledView } from './view-compiled.mjs';

// The view is compiled in memory as the host compiles it (view-compiled.mjs).
// The compiled view imports what the host provides (@opentui/solid, @opentui/core, solid-js), which a test has
// not. Stand-ins take their place: elements are plain objects that keep their properties and children, a
// signal is a value, an effect runs once (and again when a test says that what it read changed), and a component that
// would be created is noted with its properties.
// That is enough for the wiring of setup and for the components a test runs itself.
const source = compiledView();
const imported = {};
for (const [, list, from] of source.matchAll(/^import \{([^}]+)\} from "(@opentui\/solid|@opentui\/core|solid-js)";$/gm)) {
  for (const item of list.split(',')) (imported[from] ??= new Set()).add(item.trim().split(/\s+as\s+/)[0]);
}
const STAND_INS = {
  createElement: 'export function createElement(tag) { return { tag, props: {}, children: [], focused: 0, focus() { this.focused++; } }; }',
  createTextNode: 'export function createTextNode(text) { return { text }; }',
  insertNode: 'export function insertNode(parent, node) { parent.children.push(node); }',
  setProp: 'export function setProp(node, name, value) { node.props[name] = value; return value; }',
  // What is inserted is kept as it is: a function is what the screen would show at that moment.
  insert: 'export function insert(parent, value) { parent.children.push({ shows: value }); }',
  createComponent: 'export function createComponent(component, props) { const created = { component, props }; (globalThis.azprCreated ??= []).push(created); return created; }',
  effect: 'export function effect(run, initial) { run(initial); }',
  memo: 'export function memo(read) { return read; }',
  use: 'export function use(run, node) { run(node); }',
  createSignal: 'export function createSignal(value) { return [() => value, next => { value = typeof next === "function" ? next(value) : next; }]; }',
  createMemo: 'export function createMemo(read) { return read; }',
  createEffect: 'export function createEffect(run) { (globalThis.azprEffects ??= []).push(run); run(); }',
  onMount: 'export function onMount(run) { (globalThis.azprMounted ??= []).push(run); }',
  onCleanup: 'export function onCleanup(run) { (globalThis.azprCleanups ??= []).push(run); }',
  // What the panel takes from the renderer: a button's number, a text attribute, and a style it hands on.
  MouseButton: 'export const MouseButton = { LEFT: 0, RIGHT: 2 };',
  TextAttributes: 'export const TextAttributes = { BOLD: 1, UNDERLINE: 8 };',
  SyntaxStyle: 'export const SyntaxStyle = { fromStyles: styles => ({ styles, destroy() {} }) };',
};
const stubs = Object.fromEntries(Object.entries(imported).map(([from, names]) => [from, [...names].map(name => STAND_INS[name] ?? `export function ${name}() {}`).join('\n')]));
// The compiled text is loaded under the view's own URL, so that what it imports of its directory is found there.
register(`data:text/javascript,${encodeURIComponent(`
let stubs, view;
export function initialize(data) { ({ stubs, view } = data); }
export async function resolve(specifier, context, next) {
  return Object.hasOwn(stubs, specifier) ? { url: 'azpr-stub:' + specifier, shortCircuit: true } : next(specifier, context);
}
export async function load(url, context, next) {
  if (url === view.url) return { format: 'module', shortCircuit: true, source: view.source };
  return url.startsWith('azpr-stub:') ? { format: 'module', shortCircuit: true, source: stubs[url.slice('azpr-stub:'.length)] } : next(url, context);
}`)}`, { data: { stubs, view: { url: VIEW.href, source } } });
const { default: plugin } = await import(VIEW.href);

const TOKEN = 'tui-view-token-0123456789abcdefghijklmnopqrstuvwxyz';
const ITSELF = Symbol('the component answers itself');
// For the token field: no four characters of it occur in anything the dialogs say.
const SECRET = 'q7Zx9Lm2Vb4Nc6Jh8Gf0Ds1Ap3Ko5Iu7Yt9Rw2Eq4Tz6Xc8';
const settle = async () => { for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve)); };

/**
 * A terminal UI as the setup part sees it: sessions of two project directories, the dialogs (answered from
 * `answers`, in order; a function is called with the dialog's options), and the RPC of a server part per
 * directory (`server`, whose methods a test replaces).
 */
function tui(answers = [], { state = 'ready', without } = {}) {
  const log = { calls: [], toasts: [], shown: [], stopped: 0 };
  const queue = [...answers];
  const next = (kind, options) => {
    log.shown.push(`${kind}: ${options.title ?? ''}`);
    if (!queue.length) throw new Error(`No answer was scripted for the ${kind} "${options.title}".`);
    const answer = queue.shift();
    return typeof answer === 'function' ? answer(options) : answer;
  };
  const rows = [
    { id: 'organization', group: 'Azure DevOps', label: 'Organization', kind: 'text', title: 'Azure DevOps organization', description: 'The name.', value: 'fixture', current: 'fixture' },
    { id: 'token', group: 'Azure DevOps', label: 'Access token', kind: 'secret', title: 'Personal access token', description: 'Create one.', value: 'saved', saved: true },
  ];
  const status = () => ({ version: 1, state, problem: '', editable: true, fileProblem: '', settingsFile: '/settings.json', settingsFileShown: '/settings.json', organization: 'fixture', rows });
  const server = { status: async () => status(), validate: async () => ({ ok: true, values: {}, shown: {} }), check: async input => ({ ok: true, organization: input.organization }), save: async () => ({ ok: true, status: status() }) };
  const handlers = { listen: [], command: null };
  const rpc = {};
  for (const method of ['status', 'validate', 'check', 'save']) {
    rpc[method] = async (input, options) => { log.calls.push({ method, directory: options?.location?.directory, ...(input.token ? { token: true } : {}) }); return server[method](input); };
  }
  const screen = { route: { type: 'session', sessionID: 'a' } };
  const context = {
    location: { directory: '/projects/home' },
    ui: {
      router: { current: () => screen.route },
      toast: { show: options => log.toasts.push(options) },
      dialog: {
        select: async options => next('select', options), prompt: async options => next('prompt', options), confirm: async options => next('confirm', options),
        alert: async options => { log.shown.push(`alert: ${options.title}`); },
        // AZPR's own token field: the test answers it through the component that would be drawn, or runs the
        // component itself (ITSELF) and types into it.
        show(render, onClose) {
          const created = render();
          log.shown.push(`secret: ${created.props.options.title ?? ''}`);
          if (!queue.length) throw new Error('No answer was scripted for the token field.');
          const answer = queue.shift();
          Promise.resolve(typeof answer === 'function' ? answer(created, onClose) : answer).then(value => value === ITSELF ? undefined : value === undefined ? onClose() : created.props.done(value));
        },
        clear() { log.cleared = (log.cleared ?? 0) + 1; },
      },
    },
    client: { rpc: definition => { assert.equal(definition.id, 'azpr.setup'); Object.entries(definition.methods); Object.entries(definition.events); return rpc; } },
    keymap: { layer(factory) { handlers.command = factory().commands[0]; } },
    data: {
      listen(handler) { handlers.listen.push(handler); return () => { log.stopped++; }; },
      session: { get: id => ({ location: { directory: `/projects/${id}` } }) },
      location: {
        model: { list: () => [], sync: async () => {} },
        provider: { list: () => [], sync: async () => {} },
      },
    },
  };
  for (const path of without ?? []) { const parts = path.split('.'); const last = parts.pop(); delete parts.reduce((object, part) => object[part], context)[last]; }
  const notice = (sessionID, metadata) => handlers.listen.forEach(handler => handler({ details: { type: 'session.inbox.enqueued', data: { sessionID, item: { type: 'synthetic', payload: { metadata } } } } }));
  return { context, log, server, handlers, screen, notice, left: () => queue.length, places: () => log.calls.map(call => `${call.method}@${call.directory}`) };
}

test('the dialogs of one setup talk to one project\'s server part, also when another session comes on screen meanwhile', async t => {
  const ui = tui(['token', TOKEN, undefined]);
  t.after(plugin.setup(ui.context));
  assert.deepEqual([ui.handlers.command.id, ui.handlers.command.palette, ui.handlers.command.slash], ['azpr.setup', true, undefined], 'The palette has the settings; the slash command is the server part\'s.');
  // Azure DevOps takes a moment to answer the check; a session of another project comes on screen meanwhile.
  let answer;
  ui.server.check = () => new Promise(resolve => { answer = resolve; });
  ui.handlers.command.run();
  await settle();
  assert.deepEqual(ui.places(), ['status@/projects/a', 'check@/projects/a']);
  ui.screen.route = { type: 'session', sessionID: 'b' };
  answer({ ok: true, organization: 'fixture' });
  await settle();
  assert.deepEqual(ui.places(), ['status@/projects/a', 'check@/projects/a', 'save@/projects/a'], 'What was checked for one project is saved by that project\'s server part.');
  assert.deepEqual(ui.log.calls.at(-1), { method: 'save', directory: '/projects/a', token: true });
  assert.equal(ui.left(), 0);
  // Once that setup has ended, the next one talks to the server part of the session on screen then.
  const again = tui([undefined, undefined]);
  t.after(plugin.setup(again.context));
  again.handlers.command.run();
  await settle();
  again.screen.route = { type: 'session', sessionID: 'b' };
  again.handlers.command.run();
  await settle();
  assert.deepEqual(again.places(), ['status@/projects/a', 'status@/projects/b']);
  // Without a session on screen: the directory this terminal UI works in.
  const home = tui([undefined]);
  home.screen.route = { type: 'home' };
  t.after(plugin.setup(home.context));
  home.handlers.command.run();
  await settle();
  assert.deepEqual(home.places(), ['status@/projects/home']);
});

test('a setup that is open when the terminal part is unloaded saves nothing afterwards', async () => {
  const ui = tui(['token', TOKEN]);
  const stop = plugin.setup(ui.context);
  let answer;
  ui.server.check = () => new Promise(resolve => { answer = resolve; });
  ui.handlers.command.run();
  await settle();
  assert.deepEqual(ui.places(), ['status@/projects/a', 'check@/projects/a']);
  stop();
  const before = [ui.log.shown.length, ui.log.toasts.length];
  answer({ ok: true, organization: 'fixture' });
  await settle();
  assert.deepEqual(ui.places(), ['status@/projects/a', 'check@/projects/a'], 'The answer that arrived after the unload leads to no save.');
  assert.deepEqual([ui.log.shown.length, ui.log.toasts.length], before, 'And to no dialog and no toast.');
});

test('/pr-setup opens the dialogs only in the session on screen, and only for the notice the server part marks', async t => {
  const ui = tui([undefined]);
  const stop = plugin.setup(ui.context);
  t.after(stop);
  ui.notice('b', { azpr: { setup: true } });
  ui.notice('a', { azpr: { panel: 'manual' } });
  ui.notice('a', undefined);
  await settle();
  assert.deepEqual(ui.places(), [], 'Another session\'s notice, and a notice that is not setup\'s, open nothing.');
  ui.notice('a', { azpr: { setup: true } });
  await settle();
  assert.deepEqual(ui.places(), ['status@/projects/a']);
  assert.deepEqual(ui.log.shown, ['select: AZPR settings']);
  stop();
  assert.equal(ui.log.stopped, 1, 'The listener is given back.');
  ui.notice('a', { azpr: { setup: true } });
  await settle();
  assert.deepEqual(ui.places(), ['status@/projects/a'], 'Nothing opens after the part was unloaded.');
});

test('the hint is asked for a little after the terminal UI started, and no timer outlives the part', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ui = tui([], { state: 'required' });
  plugin.setup(ui.context);
  assert.deepEqual(ui.places(), []);
  t.mock.timers.tick(1500);
  await settle();
  assert.deepEqual(ui.places(), ['status@/projects/a']);
  assert.deepEqual(ui.log.toasts, [{ message: 'AZPR is not set up yet. Type /pr-setup to set it up.', variant: 'info', duration: 8000 }]);
  t.mock.timers.tick(6000);
  await settle();
  assert.equal(ui.log.toasts.length, 1, 'Said once.');
  // Unloaded before the timers ran: nothing is asked of the host any more.
  const gone = tui([], { state: 'required' });
  plugin.setup(gone.context)();
  t.mock.timers.tick(10000);
  await settle();
  assert.deepEqual([gone.places(), gone.log.toasts], [[], []]);
});

test('on a host without the dialogs or the RPC the setup part stays out of the way', () => {
  for (const missing of ['ui.dialog.show', 'ui.dialog.select', 'ui.toast.show', 'client.rpc', 'keymap.layer', 'data.listen', 'data.location.model.list']) {
    const ui = tui([], { without: [missing] });
    const stop = plugin.setup(ui.context);
    assert.equal(typeof stop, 'function', missing);
    stop();
    assert.equal(ui.handlers.command, null, missing);
    assert.deepEqual([ui.handlers.listen.length, ui.log.calls.length], [0, 0], missing);
  }
});

test('on a host without a place for the panel the panel part stays out of the way', () => {
  for (const missing of ['ui.slot', 'ui.panel.open', 'ui.router.navigate', 'keymap.layer', 'data.listen', 'data.session.pending.list']) {
    const { context, stop } = panelTui([]);
    stop();
    const claimed = [];
    context.ui.slot = claim => { claimed.push(`slot ${claim.append}`); };
    context.keymap.layer = () => { claimed.push('keys'); };
    context.data.listen = () => { claimed.push('events'); return () => {}; };
    const parts = missing.split('.'), last = parts.pop();
    delete parts.reduce((object, part) => object[part], context)[last];
    plugin.setup(context)();
    assert.deepEqual(claimed, [], `Without ${missing} the panel part must claim nothing of the host.`);
  }
});

/** The token field as it would be mounted: its keys and pastes, and every text it shows at this moment. */
function mount(created) {
  globalThis.azprMounted = [];
  globalThis.azprCleanups = [];
  const root = created.component(created.props);
  const all = [];
  (function walk(node) { all.push(node); for (const child of node.children ?? []) walk(child); })(root);
  const box = all.find(node => node.props?.onKeyDown);
  const mounted = globalThis.azprMounted, cleanups = globalThis.azprCleanups;
  mounted.forEach(run => run());
  const shown = () => all.flatMap(node => node.text !== undefined ? [node.text] : node.shows === undefined ? []
    : [typeof node.shows === 'function' ? node.shows() : node.shows]).filter(text => typeof text === 'string');
  return {
    box, shown,
    type: text => { for (const character of text) box.props.onKeyDown({ name: character, sequence: character, preventDefault() {} }); },
    key: event => box.props.onKeyDown({ preventDefault() {}, ...event }),
    paste: text => box.props.onPaste({ bytes: new TextEncoder().encode(text), preventDefault() {} }),
    unmount: () => cleanups.forEach(run => run()),
  };
}
/** Whether a text shows any four characters of the token in a row. */
const leaks = (text, token = SECRET) => { for (let at = 0; at + 4 <= token.length; at++) if (text.includes(token.slice(at, at + 4))) return true; return false; };

test('the token field takes keys and pastes itself and draws only bullets and a count', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let field;
  const ui = tui(['token', created => { field = mount(created); return ITSELF; }, undefined]);
  t.after(plugin.setup(ui.context));
  ui.handlers.command.run();
  await settle();
  assert.deepEqual(ui.log.shown, ['select: AZPR settings', 'secret: Personal access token']);
  // Mounted: the field takes the keyboard a moment later, and again when it is clicked.
  assert.equal(field.box.focused, 0);
  t.mock.timers.tick(1);
  assert.equal(field.box.focused, 1);
  field.box.props.onMouseDown();
  assert.equal(field.box.focused, 2);
  assert.deepEqual(field.shown().filter(text => /token here|hidden/.test(text)), ['Paste the token here; it is not shown']);
  assert.ok(field.shown().some(text => text.includes('Leave it empty to keep the saved token')), 'The description is the server part\'s, with what the dialog adds.');

  // Typed characters, a paste with blanks and line breaks around and inside it, and keys that are no characters.
  field.type(SECRET.slice(0, 5));
  field.paste(`  ${SECRET.slice(5, 30)}\r\n ${SECRET.slice(30)}\n`);
  for (const event of [{ name: 'up', sequence: '\x1b[A' }, { name: 'tab', sequence: '\t' }, { name: 'c', ctrl: true, sequence: '\x03' }, { name: 'v', meta: true, sequence: 'v' },
    { name: 'f5', sequence: '\x1b[15~' }, { name: 'escape', sequence: '\x1b' }, { name: 'delete', sequence: '\x7f' }, {}, undefined]) field.key(event);
  field.type('é');
  assert.deepEqual(field.shown().filter(text => /hidden/.test(text)), [`${'•'.repeat(16)}  (${SECRET.length} characters, hidden)`], 'One key removed a character and one added one: the count is the token\'s.');
  assert.ok(!field.shown().some(text => leaks(text)), 'Nothing the field shows holds any part of what was entered.');
  assert.equal(ui.places().length, 1, 'Nothing was sent while typing.');
  // Backspace removes the last character; ctrl+u everything; an empty field does not save unless the token may be kept.
  field.key({ name: 'backspace' });
  field.type(SECRET.at(-1));
  field.key({ name: 'u', ctrl: true });
  assert.deepEqual(field.shown().filter(text => /token here|hidden/.test(text)), ['Paste the token here; it is not shown']);
  field.paste(SECRET);
  field.key({ name: 'return' });
  await settle();
  assert.deepEqual(ui.places(), ['status@/projects/a', 'check@/projects/a', 'save@/projects/a'], 'Enter hands the token to the server part, once.');
  assert.deepEqual(ui.log.calls.at(-1), { method: 'save', directory: '/projects/a', token: true });
  assert.ok(ui.log.cleared >= 1, 'The dialog is closed.');
  assert.ok(!JSON.stringify([ui.log.toasts, ui.log.shown]).includes(SECRET.slice(0, 8)), 'No toast and no dialog title holds it.');
  // Unmounted, the field has forgotten the value: a late Enter hands nothing on.
  field.unmount();
  field.key({ name: 'return' });
  await settle();
  assert.equal(ui.log.calls.filter(call => call.method === 'check').length, 1);
});

test('the token field keeps at most what a token can be, and an empty one is given only where a saved token may be kept', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answers = [];
  const open = async (optional, drive) => {
    let field;
    const done = value => answers.push(value);
    // The component as the dialog creates it, with properties of the test's own.
    const ui = tui(['token', created => { field = mount({ component: created.component, props: { context: created.props.context, options: { title: 'Personal access token', description: 'Create one.', optional }, done } }); return undefined; }, undefined]);
    t.after(plugin.setup(ui.context));
    ui.handlers.command.run();
    await settle();
    drive(field);
    field.unmount();
  };
  await open(false, field => { field.key({ name: 'enter' }); field.key({ name: 'kpenter' }); });
  assert.deepEqual(answers, [], 'A token that is required is not given empty.');
  await open(true, field => field.key({ name: 'return' }));
  assert.deepEqual(answers, [''], 'Empty keeps the saved token.');
  await open(false, field => {
    field.paste('x'.repeat(5000));
    assert.deepEqual(field.shown().filter(text => /hidden/.test(text)), [`${'•'.repeat(16)}  (2048 characters, hidden)`]);
    field.key({ name: 'return' });
  });
  assert.equal(answers.at(-1).length, 2048);
});

// ------------------------------------------------------------------------------------------- the panel's rows
const REVIEW = 'bb6a8570', RUN = '36ed1562', CONVERSATION = 'ses_conversation0000000000001';
const previewNotice = { text: `[AZPR ${RUN}] PREVIEW; source review=${REVIEW}\nActed on review ${REVIEW} (/pr-review) of PR #4 in Project/Repository.\n\n<azpr_comment_data>\n## PR Review Summary\n</azpr_comment_data>\nNext (no review ID is needed while ${REVIEW} is this conversation's current review):\n  /pr-comment --publish`,
  metadata: { azpr: { next: { review: REVIEW, state: '0f1e2d3c4b5a', target: `review ${REVIEW} (/pr-review) of PR #4 in Project/Repository`, publish: true, adjust: true, posts: 2,
    findings: [{ id: 'F-1', severity: 'medium', summary: 'a defect' }, { id: 'R-2', severity: 'low', original: 'high', summary: 'another' }] } } } };

// A run's STARTED notice as the runtime sends it: the run can be stopped, by its ID.
const STARTED_RUN = '4a3415af';
const startedNotice = { text: `[AZPR ${STARTED_RUN}] STARTED /pr-comment. Work continues in this OpenCode process; the result will return to this conversation. It acts on review ${REVIEW} (/pr-review) of PR #4 in Project/Repository. Stop with /pr-stop ${STARTED_RUN}.`,
  metadata: { azpr: { next: { stop: STARTED_RUN } } } };

/**
 * A terminal UI as the panel part sees it: one conversation on screen whose inbox holds a run's notices.
 * `arrive` adds a notice afterwards, `screen.panel` is the panel the host shows (none once it was closed),
 * `focused` says whether the panel has the keyboard, and `presentation` whether the host shows it beside the
 * conversation ("panel") or full screen. With `on` that session is on screen instead: the host then holds nothing of
 * the conversation, and `tell` reports a notice of it as the host does, by an event.
 */
function panelTui(notices, answers = [], { without, focused = true, theme, sessions = [], statuses = {}, presentation = 'panel', on = CONVERSATION, older = [] } = {}) {
  const log = { sent: [], shown: [], toasts: [], opened: [], read: [], closed: 0 };
  const queue = [...answers], layers = [], slots = {};
  const entry = (notice, index) => ({ id: `msg_${String(index).padStart(6, '0')}`, type: 'synthetic', delivery: 'steer',
    payload: { text: notice.text, description: notice.text, ...(notice.metadata ? { metadata: notice.metadata } : {}) } });
  const entries = notices.map((notice, index) => entry(notice, older.length + index));
  // Delivered messages the host has not loaded: it loads the newest ones, the server has them all.
  const told = older.map((notice, index) => ({ id: `msg_${String(index).padStart(6, '0')}`, type: 'synthetic', text: notice.text, metadata: notice.metadata }));
  const arrive = notice => { entries.push(entry(notice, older.length + entries.length)); };
  // The event's form in OpenCode: the notice's ID stands beside the item (`SessionEvent.InboxEnqueued`).
  const listening = [];
  const tell = notice => { arrive(notice); const { id: inboxID, ...item } = entries.at(-1); for (const handler of listening) handler({ details: { type: 'session.inbox.enqueued', data: { sessionID: CONVERSATION, inboxID, item } } }); };
  const held = id => (id === CONVERSATION && on === CONVERSATION ? entries : []);
  const screen = { panel: { name: 'azpr.panel', sessionID: on } };
  const context = {
    // Colours that say which token they are.
    theme: theme ?? { text: { base: 'base', muted: 'muted' }, markdown: { link: 'link', text: 'text' }, border: { base: 'rule' } },
    renderer: { idle: async () => {}, nativeScene: {} },
    ui: {
      slot(claim) { slots[claim.append] = claim.render; return () => {}; },
      panel: { open: () => true, close() {}, current: () => screen.panel },
      router: { navigate(route) { log.opened.push(route.sessionID); }, current: () => ({ type: 'session', sessionID: on }) },
      toast: { show: options => log.toasts.push(options) },
      dialog: { select: async options => {
        log.shown.push(options);
        if (!queue.length) throw new Error(`No answer was scripted for "${options.title}".`);
        const answer = queue.shift();
        return typeof answer === 'function' ? answer(options) : answer;
      } },
    },
    keymap: { layer(factory) { layers.push(factory); }, dispatch() {}, mode: { current: () => 'base' } },
    client: { message: { list: async input => { log.read.push(input); return { data: input.sessionID === CONVERSATION ? [...told].reverse() : [], cursor: {} }; } }, session: { inbox: { list: async ({ sessionID }) => (sessionID === CONVERSATION ? [...entries] : []) }, list: async () => ({ data: [] }), command: async input => { log.sent.push(input); } } },
    data: {
      listen: handler => { listening.push(handler); return () => {}; },
      // The conversation, and the sessions a test adds with what the host says of their state.
      session: { get: id => (id === CONVERSATION ? { id, title: 'A conversation' } : sessions.find(session => session.id === id)), list: () => [{ id: CONVERSATION, title: 'A conversation' }, ...sessions],
        status: id => statuses[id] ?? 'idle', sync: async () => {},
        message: { list: () => [] }, pending: { list: held } },
    },
  };
  for (const path of without ?? []) { const parts = path.split('.'); const last = parts.pop(); delete parts.reduce((object, part) => object[part], context)[last]; }
  const stop = plugin.setup(context);
  // The panel as the host would draw it in the conversation: its keys, and the rows of what can be done next.
  const input = { name: 'azpr.panel', sessionID: on, width: 96, presentation, focused, focus() {}, close() { log.closed++; } };
  globalThis.azprMounted = [];
  globalThis.azprCleanups = [];
  globalThis.azprEffects = [];
  const shown = slots['session.panel'](input).props.children;
  const root = shown.component(shown.props);
  const commands = layers.flatMap(factory => factory().commands ?? []);
  const command = id => commands.find(item => item.id === id);
  // The rows are drawn by <For>, whose child draws one of them: a row is clicked like the session rows.
  const all = [];
  (function walk(node) { if (!node || typeof node !== 'object') return; all.push(node); for (const child of node.children ?? []) walk(child.shows ?? child); })(root);
  const lists = () => all.filter(node => typeof node.props?.children === 'function' && Array.isArray(node.props.each)).map(node => ({ each: node.props.each, draw: node.props.children }));
  const sections = all.filter(node => node.component && Object.getOwnPropertyDescriptor(node.props, 'children')?.get).flatMap(node => { const inner = []; (function walk(child) { if (!child || typeof child !== 'object') return; inner.push(child); for (const next of child.children ?? []) walk(next.shows ?? next); })(node.props.when ? node.props.children : undefined); return inner; });
  const rowLists = [...lists(), ...sections.filter(node => typeof node.props?.children === 'function' && Array.isArray(node.props.each)).map(node => ({ each: node.props.each, draw: node.props.children }))];
  // A step is drawn for its name and reads what it shows whenever it is asked: `item` is the step as the panel
  // offered it when this was built.
  const rows = rowLists.flatMap(list => list.each.map(entry => list.draw(entry)).filter(created => created?.props && 'item' in created.props)
    .map(created => ({ item: created.props.item, element: created.component(created.props) })));
  // What the panel registered for the moment it is no longer drawn, and what it does whenever what it reads changes;
  // and what it does once the host has mounted it, which a test runs itself (`mount`).
  const cleanups = globalThis.azprCleanups, effects = globalThis.azprEffects, mounted = globalThis.azprMounted;
  // A session's row, drawn for an ID as the list of sessions draws it: that list is under a <Show> that shows
  // nothing while no session is known, so what it would show is looked through here.
  const sessionRow = id => {
    const hidden = [];
    for (const node of all.filter(node => node.component && Object.getOwnPropertyDescriptor(node.props, 'children')?.get)) {
      (function walk(child) { if (!child || typeof child !== 'object') return; hidden.push(child); for (const next of child.children ?? []) walk(next.shows ?? next); })(node.props.children);
    }
    const drawn = hidden.filter(node => typeof node.props?.children === 'function' && Array.isArray(node.props.each)).map(node => node.props.children(id)).find(created => created?.props && 'row' in created.props);
    return drawn?.component(drawn.props);
  };
  const happens = (type, data) => { for (const handler of listening) handler({ details: { type, data } }); };
  return { context, log, stop, command, rows, sessionRow, arrive, tell, told, happens, screen, root, all: [...all, ...sections], changed: () => effects.forEach(run => run()), undraw: () => cleanups.forEach(run => run()), mount: () => mounted.forEach(run => run()), slots, left: () => queue.length };
}

const event = () => ({ button: 0, stopPropagation() {} });
const CHANGED = 'Nothing was sent: what the panel showed has changed since. Read it again, then pick.';
// What the panel offers at the moment, by the keys that work.
const works = ui => ['plan', 'publish', 'adjust', 'reset', 'again', 'stop'].filter(id => ui.command(`azpr.panel.${id}`).enabled());

test('what a preview offers is one row at the panel\'s foot: each sends /pr-comment for the review shown, to the session on screen, after asking', async t => {
  const ui = panelTui([previewNotice], [options => options.options[1].value]);
  t.after(ui.stop);
  assert.deepEqual(ui.rows.map(row => [row.item.id, row.item.key, row.item.label]), [['publish', 'p', 'Post 2 comments…'], ['adjust', 'a', 'Adjust findings…'], ['reset', 'u', 'Reset adjustments…']]);
  // One of them: its key in brackets, then its label; the step the others lead to is drawn bold.
  const drawn = element => element.children.map(text => [text.props.fg, text.props.attributes, text.children.map(child => child.text ?? (typeof child.shows === 'function' ? child.shows() : child.shows)).join('')]);
  assert.deepEqual(drawn(ui.rows[0].element), [['link', undefined, '[p]'], ['base', 1, 'Post 2 comments…']]);
  assert.deepEqual(drawn(ui.rows[1].element), [['link', undefined, '[a]'], ['text', 0, 'Adjust findings…']]);
  // They wrap as whole items, under a line that crosses the panel, with an empty row below beside a conversation.
  const row = ui.all.find(node => node.props?.flexWrap === 'wrap');
  assert.deepEqual([row.props.flexDirection, row.props.columnGap], ['row', 3]);
  assert.deepEqual(ui.all.filter(node => Array.isArray(node.props?.border)).map(node => [node.props.border, node.props.borderColor, node.props.height]), [[['top'], 'rule', 1]]);
  for (const id of ['publish', 'adjust', 'reset']) assert.equal(ui.command(`azpr.panel.${id}`).enabled(), true, id);
  assert.deepEqual(['publish', 'adjust', 'reset'].map(id => ui.command(`azpr.panel.${id}`).bind), ['p', 'a', 'u'], 'The keys the rows show.');
  // A click on the first row: the question comes first, with "no" first.
  const publish = ui.rows[0].element;
  // The release that ends a selection of text is no click: dragged from the preview above, it ends wherever the
  // button is let go, and OpenTUI sends it to what lies there, marked as dragging. Nothing is asked or sent.
  let stopped = 0;
  for (const item of ui.rows) item.element.props.onMouseUp({ button: 0, isDragging: true, stopPropagation() { stopped++; } });
  await settle();
  assert.deepEqual([ui.log.shown.length, ui.log.sent, stopped], [0, [], 0], 'The end of a selection picks nothing, and goes on to whoever copies it.');
  // A click is a button pressed: the host gives a panel the keyboard on mouse down, which the left button stops here.
  let kept = 0;
  publish.props.onMouseDown({ button: 2, stopPropagation() { kept++; } });
  assert.equal(kept, 0);
  // OpenTUI 0.8 (OpenCode 2.3.x) can hand the step a press made elsewhere while a drag is held: it is none of the
  // step's, and it is stopped all the same, since the host would give the panel the keyboard for it.
  publish.props.onMouseDown({ button: 0, x: 70, y: 12, currentTarget: { x: 40, y: 20, width: 17, height: 1 }, stopPropagation() { kept++; } });
  assert.equal(kept, 1, 'A press handed to the step from elsewhere leaves the keyboard where it was.');
  publish.props.onMouseDown({ button: 0, stopPropagation() { kept++; } });
  assert.equal(kept, 2, 'The keyboard stays where it was.');
  publish.props.onMouseUp({ button: 0, stopPropagation() {} });
  await settle();
  assert.deepEqual(ui.log.shown.map(dialog => [dialog.title, dialog.options[0].title]), [['Post these comments on the pull request?', 'No, post nothing']]);
  assert.deepEqual(ui.log.sent, [{ sessionID: CONVERSATION, name: 'pr-comment', text: `${REVIEW} --publish --seen 0f1e2d3c4b5a` }]);
  // A click is the button pressed and let go on one step of one offer. A release without a press on that step
  // picks nothing: the button went down elsewhere, or on another step.
  const elsewhere = panelTui([previewNotice], []);
  t.after(elsewhere.stop);
  elsewhere.rows[2].element.props.onMouseUp(event());
  elsewhere.rows[1].element.props.onMouseDown(event());
  elsewhere.rows[2].element.props.onMouseUp(event());
  await settle();
  assert.deepEqual([elsewhere.log.sent, elsewhere.log.shown.length], [[], 0], 'A release without its press picks nothing.');
  // The preview is planned again while the button is held: the row now belongs to another notice, and the
  // release would ask about a preview that was not the one pressed.
  const yes = options => options.options[1].value;
  const held = panelTui([previewNotice], [yes]);
  t.after(held.stop);
  held.rows[2].element.props.onMouseDown(event());
  held.arrive({ ...previewNotice, text: previewNotice.text.replace(RUN, '4a3415af') });
  held.rows[2].element.props.onMouseUp(event());
  await settle();
  assert.deepEqual([held.log.sent, held.log.shown.length], [[], 0], 'The offer changed while the button was held.');
  // A press is one gesture's. One that was given up does not make a later release a click: it ended with the
  // release of a selection, with the right button, with a press or a release anywhere else in the panel, with a
  // click on a session's row, or with the button let go after the pointer had left the step (OpenTUI sends that
  // release to the element that was pressed).
  const given = panelTui([previewNotice], [yes]);
  t.after(given.stop);
  // The panel itself, as the slot draws it: a press or a release on it outside the scroll area (beside the header,
  // the blank row under it, the line above the steps) reaches its own handlers, not the scroll box's.
  const reset = given.rows[2].element, panel = given.root;
  assert.equal(panel.tag, 'box');
  assert.notEqual(panel, given.all.find(node => node.tag === 'scrollbox'));
  const place = { x: 40, y: 20, width: 17, height: 1 };
  const endings = {
    'the release of a selection': () => reset.props.onMouseUp({ ...event(), isDragging: true }),
    'another button': () => reset.props.onMouseDown({ ...event(), button: 2 }),
    'a press elsewhere in the panel': () => panel.props.onMouseDown(event()),
    'a release elsewhere in the panel': () => panel.props.onMouseUp(event()),
    'the pointer left the step': () => reset.props.onMouseUp({ ...event(), x: 70, y: 12, currentTarget: place }),
    // OpenTUI 0.8 (OpenCode 2.3.x) hands a press made while a drag is held to the element the drag began on,
    // wherever the pointer is: that press, on the bar say, is not one of the step's.
    'a press handed to the step from elsewhere': () => reset.props.onMouseDown({ ...event(), x: 70, y: 12, currentTarget: place }),
  };
  for (const [name, end] of Object.entries(endings)) {
    reset.props.onMouseDown(event());
    end();
    reset.props.onMouseUp({ ...event(), x: 45, y: 20, currentTarget: place });
    await settle();
    assert.deepEqual([given.log.sent, given.log.shown.length], [[], 0], name);
  }
  // Pressed and let go on the same step of the same offer, with the pointer still on it, it is picked: it asks,
  // and on a yes it is sent.
  reset.props.onMouseDown(event());
  reset.props.onMouseUp({ ...event(), x: 45, y: 20, currentTarget: place });
  await settle();
  assert.deepEqual([given.log.shown.map(dialog => dialog.title), given.log.sent.map(command => command.text)], [['Reset 1 adjustment?'], [`${REVIEW} --reset --seen 0f1e2d3c4b5a`]]);
  held.rows[2].element.props.onMouseDown(event());
  held.rows[2].element.props.onMouseUp(event());
  await settle();
  assert.deepEqual(held.log.sent.map(command => command.text), [`${REVIEW} --reset --seen 0f1e2d3c4b5a`], 'Also where the host does not say where the pointer is.');
  // A release the host makes up. OpenTUI 0.9 ends a drag whose release it never saw at the next press of the
  // button, wherever and whenever that is, with a release for the element that was pressed, at the place of the
  // last movement: on the step, when the pointer left the terminal from there. It picks nothing once more than
  // a moment has passed since that movement. The clock is the test's, so nothing here waits.
  const lost = panelTui([previewNotice], [yes]);
  t.after(lost.stop);
  const step = lost.rows[2].element, onStep = { ...event(), x: 45, y: 20, currentTarget: place };
  // Both clocks the panel reads are the test's: the time of day and the steady one, which move together here.
  const clock = Date.now, steady = performance.now;
  let now = 1_000_000;
  Date.now = () => now;
  performance.now = () => now;
  const restore = () => { Date.now = clock; performance.now = steady; };
  t.after(restore);
  step.props.onMouseDown(event());
  step.props.onMouseDrag(onStep);
  now += 60_000;
  step.props.onMouseUp(onStep);
  await settle();
  assert.deepEqual([lost.log.sent, lost.log.shown.length], [[], 0], 'A release long after the pointer last moved on the step picks nothing.');
  // What was pressed then is over. The pointer moves on the step again, with nothing pressed anew, and a release
  // follows at once: were the press still held, this would be a click.
  step.props.onMouseDrag(onStep);
  now += 150;
  step.props.onMouseUp(onStep);
  await settle();
  assert.deepEqual([lost.log.sent, lost.log.shown.length], [[], 0], 'The made-up release ended the gesture.');
  // A movement with another button is no movement of the gesture: the host sends it to whatever is under the
  // pointer, also to the step that a lost gesture still holds, and the release it makes up later is no click.
  step.props.onMouseDown(event());
  step.props.onMouseDrag(onStep);
  now += 60_000;
  step.props.onMouseDrag({ ...onStep, button: 2 });
  now += 150;
  step.props.onMouseUp(onStep);
  await settle();
  assert.deepEqual([lost.log.sent, lost.log.shown.length], [[], 0], 'A drag with the right button over the step does not make the made-up release a click.');
  // A hand that moves a little while it clicks: the release follows the movement at once, and it is a click.
  step.props.onMouseDown(event());
  step.props.onMouseDrag(onStep);
  now += 150;
  step.props.onMouseUp(onStep);
  await settle();
  assert.deepEqual(lost.log.sent.map(command => command.text), [`${REVIEW} --reset --seen 0f1e2d3c4b5a`], 'A release right after a movement on the step is a click.');
  // A button held still: the host makes up no release without a movement, so any time may pass.
  const still = panelTui([previewNotice], [yes]);
  t.after(still.stop);
  still.rows[2].element.props.onMouseDown(event());
  now += 3_600_000;
  still.rows[2].element.props.onMouseUp(onStep);
  await settle();
  assert.deepEqual(still.log.sent.map(command => command.text), [`${REVIEW} --reset --seen 0f1e2d3c4b5a`], 'A button held still for any time is a click.');
  // A movement belongs to the press before it: one that no press of a step preceded changes nothing.
  const stray = panelTui([previewNotice], [yes]);
  t.after(stray.stop);
  stray.rows[2].element.props.onMouseDrag(onStep);
  now += 60_000;
  stray.rows[2].element.props.onMouseDown(event());
  stray.rows[2].element.props.onMouseUp(onStep);
  await settle();
  assert.deepEqual(stray.log.sent.map(command => command.text), [`${REVIEW} --reset --seen 0f1e2d3c4b5a`], 'A movement before the press does not count against the click.');
  // A session's row and `close` act on a release alone: one the host made up would open a session, or close the
  // panel, at a press that was made somewhere else. They keep the same watch, each for itself.
  const others = panelTui([previewNotice], []);
  t.after(others.stop);
  const session = others.sessionRow('ses_made_up');
  const closing = others.all.find(node => typeof node.props?.onMouseUp === 'function' && node.children?.some(child => child?.text === 'close'));
  for (const [name, element, done] of [['a session\'s row', session, () => [...others.log.opened]], ['close', closing, () => others.log.closed]]) {
    const before = done();
    element.props.onMouseDown(event());
    element.props.onMouseDrag(event());
    now += 60_000;
    element.props.onMouseUp(event());
    assert.deepEqual(done(), before, `A release the host made up for ${name} does nothing.`);
    // Another button pressed on it meanwhile forgets nothing: the host ends the lost gesture at the next press of
    // the left button, and only that button begins a new one here.
    element.props.onMouseDown(event());
    element.props.onMouseDrag(event());
    now += 60_000;
    element.props.onMouseDown({ ...event(), button: 2 });
    element.props.onMouseUp(event());
    assert.deepEqual(done(), before, `A press of another button on ${name} does not make the made-up release a click.`);
    // Nor does a movement with another button over it.
    element.props.onMouseDown(event());
    element.props.onMouseDrag(event());
    now += 60_000;
    element.props.onMouseDrag({ ...event(), button: 2 });
    now += 150;
    element.props.onMouseUp(event());
    assert.deepEqual(done(), before, `A drag with another button over ${name} does not make the made-up release a click.`);
    element.props.onMouseDown(event());
    element.props.onMouseDrag(event());
    now += 150;
    element.props.onMouseUp(event());
    assert.notDeepEqual(done(), before, `A click on ${name} with a hand that moves a little is a click.`);
  }
  assert.deepEqual([others.log.opened, others.log.closed, others.log.sent], [['ses_made_up'], 1, []]);
  // Each clock is believed where it says that a moment has passed, and neither where it runs backwards: the time
  // of day can be set back between the movement and the release, and the steady clock stands still while the
  // machine sleeps.
  const clocks = panelTui([previewNotice], [yes]);
  t.after(clocks.stop);
  const watched = clocks.rows[2].element;
  // The moment is a second, to the millisecond, on each clock: a millisecond more on either is no click.
  for (const [name, day, steadily] of [['the time of day alone', 60_000, 150], ['the steady clock alone', 150, 60_000], ['the time of day set back', -60_000, 150], ['the steady clock gone back', 150, -5],
    ['a millisecond over the second by the time of day', 1001, 1000], ['a millisecond over the second by the steady clock', 1000, 1001]]) {
    let wall = 2_000_000, mono = 5_000;
    Date.now = () => wall;
    performance.now = () => mono;
    watched.props.onMouseDown(event());
    watched.props.onMouseDrag(onStep);
    wall += day;
    mono += steadily;
    watched.props.onMouseUp(onStep);
    await settle();
    assert.deepEqual([clocks.log.sent, clocks.log.shown.length], [[], 0], `No click by ${name}.`);
  }
  // Exactly a second after the movement, by both clocks, is still that moment.
  {
    let wall = 3_000_000, mono = 9_000;
    Date.now = () => wall;
    performance.now = () => mono;
    watched.props.onMouseDown(event());
    watched.props.onMouseDrag(onStep);
    wall += 1000;
    mono += 1000;
    watched.props.onMouseUp(onStep);
    await settle();
    assert.deepEqual(clocks.log.sent.map(command => command.text), [`${REVIEW} --reset --seen 0f1e2d3c4b5a`], 'A release exactly a second after the movement is a click.');
  }
  restore();
  // A key that would only type a letter into the prompt is drawn dim: its colour says that it works.
  const prompt = panelTui([previewNotice], [], { focused: false });
  t.after(prompt.stop);
  assert.deepEqual(prompt.rows.map(item => item.element.children[0].props.fg), ['muted', 'muted', 'muted']);
  // The key of a row does what a click on it does.
  const keys = panelTui([previewNotice], ['keep', yes]);
  t.after(keys.stop);
  keys.command('azpr.panel.publish').run();
  await settle();
  keys.command('azpr.panel.reset').run();
  await settle();
  assert.deepEqual(keys.log.sent, [{ sessionID: CONVERSATION, name: 'pr-comment', text: `${REVIEW} --reset --seen 0f1e2d3c4b5a` }], 'Posting was declined, and resetting was not.');
  assert.equal(keys.left(), 0);
});

test('a step keeps its element while the panel works its content out again: the row is drawn from the steps\' names', t => {
  // The renderer keeps an element for as long as the value it was drawn for is in the list. The panel's content is
  // worked out again with every notice and every answer of the server, and a step made anew each time would be
  // drawn anew each time: until the next frame it is not where the renderer looks for what lies under the
  // pointer, and a press or a release in that moment is lost. Names stay the same values; objects made anew do not.
  const ui = panelTui([previewNotice]);
  t.after(ui.stop);
  const list = ui.all.find(node => Array.isArray(node.props?.each) && node.props.each.includes('publish'));
  assert.deepEqual(list.props.each, ['publish', 'adjust', 'reset']);
  // What a step shows is read when it is drawn, not kept: planned again with another count, the element that is
  // there says so.
  const label = () => ui.rows[0].element.children[1].children.map(child => child.text ?? (typeof child.shows === 'function' ? child.shows() : child.shows)).join('');
  assert.equal(label(), 'Post 2 comments…');
  ui.arrive({ ...previewNotice, text: previewNotice.text.replace(RUN, '4a3415af'), metadata: { azpr: { next: { ...previewNotice.metadata.azpr.next, posts: 5 } } } });
  assert.equal(label(), 'Post 5 comments…');
});

test('an answer counts only while the panel still shows that offer there: not after another notice, another session or a closed panel', async t => {
  const later = { ...previewNotice, text: previewNotice.text.replace(RUN, '4a3415af'), metadata: { azpr: { next: { ...previewNotice.metadata.azpr.next, posts: 5 } } } };
  // The preview was planned again while the question was open: what would be posted is not what was read.
  const replanned = panelTui([previewNotice], [options => { replanned.arrive(later); return options.options[1].value; }]);
  t.after(replanned.stop);
  replanned.command('azpr.panel.publish').run();
  await settle();
  assert.deepEqual([replanned.log.sent, replanned.log.toasts.map(toast => toast.message)], [[], [CHANGED]]);
  // The same holds for a run that started meanwhile, which offers nothing.
  const started = panelTui([previewNotice], [options => { started.arrive({ text: `[AZPR 4a3415af] STARTED /pr-comment. It acts on review ${REVIEW} (/pr-review) of PR #4 in Project/Repository. Stop with /pr-stop 4a3415af.` }); return options.options[1].value; }]);
  t.after(started.stop);
  started.command('azpr.panel.publish').run();
  await settle();
  assert.deepEqual([started.log.sent, started.log.toasts.map(toast => toast.message)], [[], [CHANGED]]);
  // The panel was closed, or the host shows another session's: the session the answer was for is not on screen.
  for (const [name, panel] of [['closed', undefined], ['another session', { name: 'azpr.panel', sessionID: 'ses_another00000000000000001' }], ['another plugin', { name: 'other.panel', sessionID: CONVERSATION }]]) {
    const ui = panelTui([previewNotice], [options => { ui.screen.panel = panel; return options.options[1].value; }]);
    t.after(ui.stop);
    ui.command('azpr.panel.publish').run();
    await settle();
    assert.deepEqual([ui.log.sent, ui.log.toasts.map(toast => toast.message)], [[], [CHANGED]], name);
  }
  // The panel is no longer drawn (its session left the screen while the dialog stayed open).
  const gone = panelTui([previewNotice], [options => { gone.undraw(); return options.options[1].value; }]);
  t.after(gone.stop);
  gone.command('azpr.panel.publish').run();
  await settle();
  assert.deepEqual(gone.log.sent, []);
});

test('a run under way offers one step at the panel\'s foot: stopping it, asked first, as /pr-stop for that run to the session on screen', async t => {
  // The receipt of that run: a preview, with what it offers.
  const receipt = { ...previewNotice, text: previewNotice.text.replace(RUN, STARTED_RUN) };
  const ui = panelTui([previewNotice, startedNotice], [options => options.options[0].value, options => options.options[1].value]);
  t.after(ui.stop);
  assert.deepEqual(ui.rows.map(row => [row.item.id, row.item.key, row.item.label]), [['stop', 's', 'Stop this run…']], 'A run started after the preview: the preview\'s steps are gone, and the run offers only to be stopped.');
  // Its key in brackets, then its label; it is not the step anything leads to, so it is not drawn bold.
  const drawn = element => element.children.map(text => [text.props.fg, text.props.attributes, text.children.map(child => child.text ?? (typeof child.shows === 'function' ? child.shows() : child.shows)).join('')]);
  assert.deepEqual(drawn(ui.rows[0].element), [['link', undefined, '[s]'], ['text', 0, 'Stop this run…']]);
  assert.deepEqual([ui.command('azpr.panel.stop').bind, ui.command('azpr.panel.stop').enabled()], ['s', true], 'The key the row shows.');
  for (const id of ['plan', 'publish', 'adjust', 'reset', 'again']) assert.equal(ui.command(`azpr.panel.${id}`).enabled(), false, id);
  // The key: the question comes first, with "no" first, and names the run. Declined, nothing is sent.
  ui.command('azpr.panel.stop').run();
  await settle();
  assert.deepEqual(ui.log.shown.map(dialog => [dialog.title, dialog.options.map(option => option.title), dialog.options[0].description]), [['Stop this run?', ['No, let it run', 'Yes, stop it'], `AZPR ${STARTED_RUN} (/pr-comment)`]]);
  assert.deepEqual(ui.log.sent, []);
  // A click is the button pressed and let go on the step; the left button's press is stopped, so the keyboard stays where it was.
  const stop = ui.rows[0].element;
  let kept = 0;
  stop.props.onMouseDown({ button: 0, stopPropagation() { kept++; } });
  stop.props.onMouseUp(event());
  await settle();
  assert.deepEqual([kept, ui.log.shown.length, ui.log.sent, ui.log.toasts], [1, 2, [{ sessionID: CONVERSATION, name: 'pr-stop', text: STARTED_RUN }], []]);
  assert.equal(ui.left(), 0);
  // The run ended while the question was open: its receipt arrived. Nothing is sent, and that is said.
  const ended = panelTui([startedNotice], [options => { ended.arrive(receipt); return options.options[1].value; }]);
  t.after(ended.stop);
  ended.command('azpr.panel.stop').run();
  await settle();
  assert.deepEqual([ended.log.sent, ended.log.toasts.map(toast => toast.message)], [[], [CHANGED]]);
  // So it is for a run that ended and another one that started meanwhile (a review, then the preview that follows it
  // by itself): the answer was for the first run.
  const followed = panelTui([startedNotice], [options => {
    followed.arrive({ text: `[AZPR ${STARTED_RUN}] CANCELLED; source review=${REVIEW}\nActed on review ${REVIEW}.` });
    followed.arrive({ text: startedNotice.text.replaceAll(STARTED_RUN, '0c0ffee0'), metadata: { azpr: { next: { stop: '0c0ffee0' } } } });
    return options.options[1].value;
  }]);
  t.after(followed.stop);
  followed.command('azpr.panel.stop').run();
  await settle();
  assert.deepEqual([followed.log.sent, followed.log.toasts.map(toast => toast.message)], [[], [CHANGED]]);
  // The button was held while the run ended and the preview's steps took the row: the release would act on a
  // step that was not the one pressed, so it picks nothing. Progress of the same run changes nothing: the
  // step pressed before it is the step let go after it.
  const held = panelTui([startedNotice], [options => options.options[1].value]);
  t.after(held.stop);
  held.rows[0].element.props.onMouseDown(event());
  held.arrive({ text: `[AZPR ${STARTED_RUN}] PROGRESS — Planning comments, page 1/1` });
  held.rows[0].element.props.onMouseUp(event());
  await settle();
  assert.deepEqual(held.log.sent.map(command => `/${command.name} ${command.text}`), [`/pr-stop ${STARTED_RUN}`]);
  held.rows[0].element.props.onMouseDown(event());
  held.arrive(receipt);
  held.rows[0].element.props.onMouseUp(event());
  await settle();
  assert.deepEqual([held.log.sent.length, held.log.shown.length], [1, 1], 'The offer changed while the button was held.');
  // The step of the run that follows is drawn by the same element, since it has the same name. A press on the
  // step of the run that ended is not a press on the step of the next one: the release picks nothing, and a
  // press and a release under the next run ask about that run.
  const next = panelTui([startedNotice], [options => options.options[1].value]);
  t.after(next.stop);
  const retained = next.rows[0].element;
  retained.props.onMouseDown(event());
  next.arrive({ text: `[AZPR ${STARTED_RUN}] CANCELLED` });
  next.arrive({ text: startedNotice.text.replaceAll(STARTED_RUN, '1234abcd'), metadata: { azpr: { next: { stop: '1234abcd' } } } });
  retained.props.onMouseUp(event());
  await settle();
  assert.deepEqual([next.log.sent, next.log.shown.length], [[], 0], 'A press under one run and a release under the next.');
  retained.props.onMouseDown(event());
  retained.props.onMouseUp(event());
  await settle();
  assert.deepEqual([next.log.shown.map(dialog => dialog.options[0].description), next.log.sent], [['AZPR 1234abcd (/pr-comment)'], [{ sessionID: CONVERSATION, name: 'pr-stop', text: '1234abcd' }]]);
  // A key that would only type a letter into the prompt is drawn dim.
  const prompt = panelTui([startedNotice], [], { focused: false });
  t.after(prompt.stop);
  assert.deepEqual(prompt.rows.map(item => item.element.children[0].props.fg), ['muted']);
  // An action that is open when the terminal part is unloaded sends nothing afterwards.
  let answer;
  const unloaded = panelTui([startedNotice], [() => new Promise(resolve => { answer = resolve; })]);
  unloaded.command('azpr.panel.stop').run();
  await settle();
  unloaded.stop();
  answer('stop');
  await settle();
  assert.deepEqual([unloaded.log.sent, unloaded.log.toasts], [[], []]);
});

test('the next round of a review is one more step in the row, with a key of its own: asked first, and sent as the runtime wrote it to the session on screen', async t => {
  const text = 'https://dev.azure.com/organization/Project/_git/Repository/pullrequest/4 --since --publish';
  const with_ = notice => ({ ...notice, metadata: { azpr: { next: { ...notice.metadata.azpr.next, again: `/pr-deep ${text}` } } } });
  // Beside a preview's steps, and last; its key does what a click on it does.
  const ui = panelTui([with_(previewNotice)], [options => options.options[0].value, options => options.options[1].value, options => options.options[1].value]);
  t.after(ui.stop);
  assert.deepEqual(ui.rows.map(row => [row.item.id, row.item.key, row.item.label]).at(-1), ['again', 'r', 'Review new commits…']);
  assert.deepEqual([ui.rows.length, ui.command('azpr.panel.again').bind, ui.command('azpr.panel.again').enabled()], [4, 'r', true]);
  const keys = ['publish', 'adjust', 'reset', 'plan', 'again', 'stop'].map(id => ui.command(`azpr.panel.${id}`).bind);
  assert.equal(new Set(keys).size, keys.length, 'No two steps share a key.');
  ui.command('azpr.panel.again').run();
  await settle();
  assert.deepEqual([ui.log.shown.map(dialog => [dialog.title, dialog.options.map(option => option.title), dialog.options[1].description]), ui.log.sent],
    [[['Review what was pushed to PR #4?', ['No, not now', 'Yes, review it and POST its comments'], 'without asking']], []], 'Declined: nothing is sent.');
  ui.command('azpr.panel.again').run();
  await settle();
  const step = ui.rows.at(-1).element;
  step.props.onMouseDown(event());
  step.props.onMouseUp(event());
  await settle();
  assert.deepEqual([ui.log.sent, ui.log.toasts, ui.left()], [[{ sessionID: CONVERSATION, name: 'pr-deep', text }, { sessionID: CONVERSATION, name: 'pr-deep', text }], [], 0]);
  // Alone, after its comments were posted: the panel offers nothing else.
  const posted = { text: previewNotice.text.replace('PREVIEW', 'POSTED'), metadata: { azpr: { next: { review: REVIEW, target: 'a review', again: `/pr-deep ${text}` } } } };
  const after = panelTui([previewNotice, posted]);
  t.after(after.stop);
  assert.deepEqual(after.rows.map(row => row.item.id), ['again']);
  for (const id of ['plan', 'publish', 'adjust', 'reset', 'stop']) assert.equal(after.command(`azpr.panel.${id}`).enabled(), false, id);
  // A run that starts while the question is open takes the offer with it.
  const started = panelTui([posted], [options => { started.arrive(startedNotice); return options.options[1].value; }]);
  t.after(started.stop);
  started.command('azpr.panel.again').run();
  await settle();
  assert.deepEqual([started.log.sent, started.log.toasts.map(toast => toast.variant)], [[], ['warning']]);
});

test('in place of a document the panel says whether one is still awaited: not of a run that has ended', async t => {
  // What the panel shows where the report or preview would be.
  const says = ui => {
    const show = ui.all.find(node => node.component && Object.getOwnPropertyDescriptor(node.props ?? {}, 'fallback')?.get);
    return show.props.fallback.children.map(child => (typeof child.shows === 'function' ? child.shows() : child.shows)).join('');
  };
  const none = panelTui([]);
  t.after(none.stop);
  assert.equal(says(none), 'Loading the report…', 'Until the conversation\'s notices were read, nothing is said of its runs.');
  await settle();
  assert.equal(says(none), 'No AZPR run in this conversation yet.');
  // A host without the request for a session's messages: its inbox alone is read, and that is an answer.
  const inboxOnly = panelTui([], [], { without: ['client.message'] });
  t.after(inboxOnly.stop);
  await settle();
  assert.equal(says(inboxOnly), 'No AZPR run in this conversation yet.');
  const running = panelTui([startedNotice, { text: `[AZPR ${STARTED_RUN}] PROGRESS — Planning comments, page 1/1` }]);
  t.after(running.stop);
  assert.equal(says(running), 'No report or preview yet.');
  // Stopped from the panel, or failed before it had anything to show: nothing more is coming, and "yet" would say otherwise.
  for (const status of ['CANCELLED', 'INCOMPLETE', 'FAILED']) {
    const ended = panelTui([startedNotice, { text: `[AZPR ${STARTED_RUN}] ${status}; source review=${REVIEW}\nActed on review ${REVIEW} (/pr-review) of PR #4 in Project/Repository.\nReason: User requested /pr-stop.\n\n<azpr_comment_data>\n\n</azpr_comment_data>\nAll grants are revoked.` }]);
    t.after(ended.stop);
    assert.equal(says(ended), 'This run has no report or preview to show here: see its receipt.', status);
  }
});

test('a review that ended with nothing to show gives the panel back to what it showed, with its steps, under a line that says so', async t => {
  const NEXT = '0c0ffee0', NEWER = '7d23e170';
  const startedReview = run => ({ text: `[AZPR ${run}] STARTED /pr-review (2 passes: fixture/a, fixture/b). Work continues in this OpenCode process; the result will return to this conversation. Stop with /pr-stop ${run}.`, metadata: { azpr: { next: { stop: run } } } });
  const refused = { text: `[AZPR ${NEXT}] INCOMPLETE; verification none\nReason (review): --since reviewed nothing: nothing changed since review ${REVIEW}.` };
  // The line is a paragraph of its own under the header, drawn only while there is something to say.
  const line = ui => ui.all.find(node => node.component && String(node.props.when).startsWith('Run '))?.props;
  const ui = panelTui([previewNotice, startedReview(NEXT), refused], [options => options.options[1].value]);
  t.after(ui.stop);
  const said = `Run ${NEXT} ended without a report (INCOMPLETE): see its receipt. Below is what was here before.`;
  assert.equal(line(ui)?.when, said);
  const paragraph = line(ui).children;
  assert.deepEqual([paragraph.tag, paragraph.children.map(child => child.shows()), paragraph.props.fg, paragraph.props.flexShrink, paragraph.props.paddingRight], ['text', [said], 'base', 0, 2]);
  // Under it the preview and what it offered, which does what it did: posting asks first and names the review shown.
  assert.deepEqual(ui.rows.map(row => row.item.id), ['publish', 'adjust', 'reset']);
  ui.command('azpr.panel.publish').run();
  await settle();
  assert.deepEqual([ui.log.sent, ui.log.toasts], [[{ sessionID: CONVERSATION, name: 'pr-comment', text: `${REVIEW} --publish --seen 0f1e2d3c4b5a` }], []]);
  // Not while a run is under way, not over what came after it, and not where nothing was there before.
  for (const [name, notices] of [['the preview alone', [previewNotice]], ['the run under way', [previewNotice, startedReview(NEXT)]], ['a run that started since', [previewNotice, startedReview(NEXT), refused, startedReview(NEWER)]], ['the first run', [startedReview(NEXT), refused]]]) {
    const other = panelTui(notices);
    t.after(other.stop);
    assert.equal(line(other), undefined, name);
  }
});

test('in one of AZPR\'s own sessions the panel follows the conversation, whose notices only events tell of', async t => {
  const RATING = 'ses_rating0000000000000000001';
  const ui = panelTui([previewNotice], [], { on: RATING, sessions: [{ id: RATING, title: `[AZPR ${REVIEW}] Severity rating`, metadata: { azpr: { run: REVIEW, role: 'azpr-review-rating', conversation: CONVERSATION } } }] });
  t.after(ui.stop);
  await settle();
  assert.deepEqual(works(ui), ['publish', 'adjust', 'reset'], 'What the server holds of the conversation is read: its preview.');
  // The comments are posted from the conversation. The events are all that tells this panel, which offers them no more.
  ui.tell(startedNotice);
  assert.deepEqual(works(ui), ['stop']);
  ui.tell({ text: `[AZPR ${STARTED_RUN}] POSTED; source review=${REVIEW}\nActed on review ${REVIEW} (/pr-review) of PR #4 in Project/Repository.` });
  assert.deepEqual(works(ui), []);
});

test('a conversation whose notices are older than the messages the host has loaded shows them, and an undone prompt takes back what it takes from the conversation', async t => {
  const ui = panelTui([], [], { older: [previewNotice] });
  t.after(ui.stop);
  assert.deepEqual(works(ui), []);
  await settle();
  assert.deepEqual(works(ui), ['publish', 'adjust', 'reset']);
  assert.deepEqual(ui.log.read, [{ sessionID: CONVERSATION, type: 'synthetic', limit: 200 }], 'Read once, and of the messages only the kind AZPR writes.');
  // A prompt is undone, and the next one makes that final: the server has removed what came after it.
  ui.told.length = 0;
  ui.happens('session.revert.committed', { sessionID: CONVERSATION, to: 'msg_000000' });
  assert.deepEqual(works(ui), [], 'What was read is let go.');
});

// The review whose preview `previewNotice` is, as its own notices tell it: two sessions, one of which holds the report.
const PASS = 'ses_pass000000000000000000001', RATED = 'ses_rated00000000000000000001';
const reviewNotice = { text: `[AZPR ${REVIEW}] COMPLETE\n- azpr-review-reviewer: COMPLETE; session=${PASS}; model=fixture/a\n- azpr-review-rating: FAILED; session=${RATED}; model=fixture/a\n\nReport delivery: report queued to session=${PASS}.\nThis command has ended and all reviewer grants have been revoked. outputLanguage=en.`,
  metadata: { azpr: { next: { ...previewNotice.metadata.azpr.next, plan: true, publish: false, posts: 0 } } } };
const reviewSessions = [[PASS, 'Review', 'azpr-review-reviewer'], [RATED, 'Severity rating', 'azpr-review-rating']].map(([id, title, role]) => ({ id, title: `[AZPR ${REVIEW}] ${title}`, metadata: { azpr: { run: REVIEW, role, conversation: CONVERSATION } } }));

test('the older notices are read also where the terminal still holds the newest one: the preview is shown with what the review\'s own receipt says of its sessions', async t => {
  const ui = panelTui([previewNotice], [], { older: [reviewNotice], sessions: reviewSessions });
  t.after(ui.stop);
  const texts = id => {
    const found = [];
    (function walk(node) { if (!node || typeof node !== 'object') return; const text = node.text ?? (typeof node.shows === 'function' ? node.shows() : node.shows); if (typeof text === 'string') found.push(text); for (const child of node.children ?? []) walk(child); if (node.shows && typeof node.shows === 'object') walk(node.shows); })(ui.sessionRow(id));
    return found.map(text => text.trim());
  };
  assert.ok(texts(PASS).includes('finished') && !texts(PASS).includes('(report)'), JSON.stringify(texts(PASS)));
  await settle();
  assert.deepEqual(ui.log.read, [{ sessionID: CONVERSATION, type: 'synthetic', limit: 200 }]);
  assert.deepEqual([texts(PASS).includes('complete'), texts(PASS).includes('(report)'), texts(RATED).includes('failed'), texts(RATED).includes('(report)')], [true, true, true, false], JSON.stringify([texts(PASS), texts(RATED)]));
  assert.deepEqual(works(ui), ['publish', 'adjust', 'reset'], 'And the steps are the preview\'s.');
});

test('a prompt that is undone while the notices are read has them read again, and what was asked before answers for nothing', async t => {
  const ui = panelTui([], [], { older: [reviewNotice, previewNotice] }), pages = [];
  t.after(ui.stop);
  ui.context.client.message.list = input => new Promise(answer => { pages.push({ input, answer: count => answer({ data: ui.told.slice(0, count).reverse(), cursor: {} }) }); });
  await settle();
  assert.equal(pages.length, 1);
  // The undo takes the preview away. The panel reads the notices again, and what is left of them offers what it did.
  ui.happens('session.revert.committed', { sessionID: CONVERSATION, to: 'msg_000001' });
  ui.changed();
  await settle();
  assert.deepEqual(pages.map(page => page.input), [1, 2].map(() => ({ sessionID: CONVERSATION, type: 'synthetic', limit: 200 })));
  pages[1].answer(1);
  await settle();
  assert.deepEqual(works(ui), ['plan', 'adjust', 'reset']);
  // The page that was asked for before the undo comes now, with the preview: it changes nothing.
  pages[0].answer(2);
  await settle();
  ui.changed();
  await settle();
  assert.deepEqual([works(ui), pages.length], [['plan', 'adjust', 'reset'], 2]);
});

test('the sessions of the conversation on screen are asked for again when what was asked before no longer counts', async t => {
  for (const event of ['session.revert.committed', 'server.connected']) {
    const ui = panelTui([previewNotice]), lists = [], synced = [];
    t.after(ui.stop);
    ui.context.client.session.list = () => new Promise(answer => { lists.push(answer); });
    ui.context.data.session.sync = async id => { synced.push(id); };
    // A run starts: the panel opens, and asks for the sessions of its conversation.
    ui.tell(startedNotice);
    assert.equal(lists.length, 1, event);
    ui.happens(event, { sessionID: CONVERSATION });
    assert.equal(lists.length, 2, `${event}: the list that is under way answers for nothing any more.`);
    lists[0]({ data: [reviewSessions[0]], cursor: {} });
    await settle();
    assert.deepEqual(synced, [], event);
    lists[1]({ data: reviewSessions, cursor: {} });
    await settle();
    assert.deepEqual(synced, [PASS, RATED], event);
    // Not where the panel is closed: it asks when it is opened.
    ui.screen.panel = undefined;
    ui.happens(event, { sessionID: CONVERSATION });
    assert.equal(lists.length, 2, event);
  }
});

test('nothing is offered for a run or a preview whose notice does not say it, or on a host that cannot send a command', async t => {
  // A run whose STARTED notice an earlier version wrote: it does not say that the run can be stopped.
  const started = { text: startedNotice.text };
  for (const [name, ui] of [['a run under way, started by an earlier version', panelTui([previewNotice, started])], ['a preview of an earlier version', panelTui([{ text: previewNotice.text }])],
    ['no command to send', panelTui([previewNotice], [], { without: ['client.session.command'] })], ['no dialog to ask in', panelTui([previewNotice], [], { without: ['ui.dialog.select'] })],
    ['a run under way, no command to send', panelTui([startedNotice], [], { without: ['client.session.command'] })], ['a run under way, no dialog to ask in', panelTui([startedNotice], [], { without: ['ui.dialog.select'] })]]) {
    t.after(ui.stop);
    assert.deepEqual(ui.rows, [], name);
    for (const id of ['publish', 'adjust', 'reset', 'again', 'stop']) {
      assert.equal(ui.command(`azpr.panel.${id}`).enabled(), false, `${name}: ${id}`);
      ui.command(`azpr.panel.${id}`).run();
    }
    await settle();
    assert.deepEqual([ui.log.shown, ui.log.sent], [[], []], name);
  }
  // The panel's other keys are there as before.
  const plain = panelTui([{ text: previewNotice.text }]);
  t.after(plain.stop);
  assert.equal(typeof plain.command('azpr.panel.close').run, 'function');
});

test('a session\'s row opens with one solid dot whatever its state: its colour and the word after the label say which', t => {
  const view = panelTui([previewNotice], []);
  t.after(view.stop);
  // A session no receipt names yet reads "finished"; the row a person sees after a review is that one or "complete".
  const row = view.sessionRow('ses_made_up');
  const texts = [];
  (function walk(node) { if (!node || typeof node !== 'object') return; if (typeof node.text === 'string') texts.push(node.text); for (const child of node.children ?? []) walk(child.shows ?? child); })(row);
  assert.equal(texts[0], '●', JSON.stringify(texts));
  assert.ok(!texts.includes('○'), JSON.stringify(texts));
});

test('a session\'s row says its state first, in the colour of its dot, and then what the session is', t => {
  // A theme with a colour of its own for each feedback tone, so that the state word cannot borrow another one.
  const theme = { text: { base: 'base', muted: 'muted', feedback: { info: { base: 'info' }, error: { base: 'error' }, success: { base: 'success' } } },
    markdown: { link: 'link', text: 'text' }, border: { base: 'rule' } };
  // Two sessions of the run under way: one the host says is at work, one that has answered and that no receipt names yet.
  const sessions = ['ses_pageatwork00000000000001', 'ses_pageanswered000000000001'].map((id, index) =>
    ({ id, title: `[AZPR ${STARTED_RUN}] Comment plan (page ${index + 1} of 2)`, metadata: { azpr: { run: STARTED_RUN, role: 'azpr-comment-plan', conversation: CONVERSATION } } }));
  const view = panelTui([startedNotice], [], { theme, sessions, statuses: { [sessions[0].id]: 'running' } });
  t.after(view.stop);
  const texts = id => {
    const found = [];
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (node.tag === 'text') found.push({ fg: node.props.fg, shows: node.children.map(child => child.text ?? (typeof child.shows === 'function' ? child.shows() : '')).join('') });
      for (const child of node.children ?? []) walk(child.shows ?? child);
    })(view.sessionRow(id));
    return found.slice(0, 3);
  };
  // The dot, the state padded to one width in the dot's colour, then the name in the text's colour.
  assert.deepEqual(texts(sessions[0].id), [{ fg: 'info', shows: '●' }, { fg: 'info', shows: 'running ' }, { fg: 'base', shows: 'Comment plan (page 1 of 2)' }]);
  assert.deepEqual(texts(sessions[1].id), [{ fg: 'success', shows: '●' }, { fg: 'success', shows: 'finished' }, { fg: 'base', shows: 'Comment plan (page 2 of 2)' }]);
});

test('the scroll bar is OpenTUI\'s own, shown while the content is taller than the view: over the content\'s right margin, on the ground the host draws the panel on, its thumb in the muted colour', t => {
  // Colours that say which token they are, the backgrounds among them.
  const theme = { text: { base: 'base', muted: 'muted' }, markdown: { link: 'link', text: 'text' }, border: { base: 'rule' }, scrollbar: { base: 'scrollbar' },
    background: { base: 'ground', raised: { base: 'surface', high: 'hover' } } };
  const beside = panelTui([previewNotice], [], { theme });
  t.after(beside.stop);
  const scroll = beside.all.find(node => node.tag === 'scrollbox');
  // Shown only while the content is taller than the view: OpenTUI decides that where `visible` is not given. Drawn
  // over the content instead of beside it, so no text moves when it appears; the host draws a panel beside the
  // conversation on its raised background, and the track is that.
  assert.deepEqual(scroll.props.verticalScrollbarOptions, { position: 'absolute', trackOptions: { foregroundColor: 'muted', backgroundColor: 'surface' } });
  assert.ok(!Object.hasOwn(scroll.props, 'scrollbarOptions') && !Object.hasOwn(scroll.props, 'horizontalScrollbarOptions'));
  // The content keeps a margin of two columns, the last of which the bar covers.
  assert.deepEqual(scroll.props.contentOptions, { minHeight: 0, paddingRight: 2 });
  // The margin is the header's and the content's own, not the column's that holds them: the bar is in the panel's
  // last column. The steps at the foot keep theirs.
  const column = beside.all.find(node => node.tag === 'box' && node.props.paddingTop === 1 && node.props.paddingLeft === 2);
  assert.ok(column && !Object.hasOwn(column.props, 'paddingRight'), 'The column that holds the header and the content keeps no right margin.');
  const header = beside.all.find(node => node.tag === 'box' && node.props.flexDirection === 'row' && node.children.some(child => child.children?.some(text => text?.text === 'close')));
  assert.equal(header.props.paddingRight, 2, 'The header keeps its margin: `close` stays where it was.');
  // So does the line that says how far a run under way has come, under the header: it wraps where it did.
  const running = panelTui([startedNotice, { text: `[AZPR ${STARTED_RUN}] PROGRESS — Planning comments, page 1/1` }], [], { theme });
  t.after(running.stop);
  const line = running.all.find(node => node.tag === 'text' && node.children.some(child => typeof child.shows === 'function' && child.shows() === 'Planning comments, page 1/1'));
  assert.ok(line, 'A run under way shows how far it has come.');
  assert.equal(line.props.paddingRight, 2, 'The progress line keeps its margin.');
  // Full screen the host draws the panel on its base background, and the track is that.
  const full = panelTui([previewNotice], [], { theme, presentation: 'fullscreen' });
  t.after(full.stop);
  assert.deepEqual(full.all.find(node => node.tag === 'scrollbox').props.verticalScrollbarOptions.trackOptions, { foregroundColor: 'muted', backgroundColor: 'ground' });
  // The wheel: three rows a notch, as in OpenCode's own views, whatever the time; a key resets nothing.
  const wheel = scroll.props.scrollAcceleration;
  assert.deepEqual([wheel.tick(), wheel.tick(Date.now()), wheel.tick(0), typeof wheel.reset], [3, 3, 3, 'function']);
  wheel.reset();
  assert.equal(wheel.tick(Date.now()), 3);
});

test('a table wider than the panel keeps its narrow columns whole and narrows the wide ones: OpenTUI\'s balanced fitter', t => {
  const shown = panelTui([previewNotice]);
  t.after(shown.stop);
  // The document is drawn under <Show>s, whose children are read here as the screen would read them.
  const drawn = [];
  (function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    drawn.push(node);
    if (node.component && node.props?.when) walk(node.props.children);
    for (const child of node.children ?? []) walk(child.shows ?? child);
  })(shown.root);
  const documents = drawn.filter(node => node.tag === 'markdown');
  assert.equal(documents.length, 1, 'The preview is not drawn as one Markdown document.');
  // OpenTUI's default narrows every column in proportion, which beside the conversation broke "Severity" and
  // "🟡 medium" over two rows; the balanced fitter keeps a column narrower than an even share at its width.
  assert.deepEqual(documents[0].props.tableOptions, { style: 'grid', cellPaddingX: 1, columnFitter: 'balanced' });
});

test('a press on the scroll bar ends what was pressed: a step whose release was lost is not picked by the release of a drag of the bar', async t => {
  const place = { x: 40, y: 20, width: 17, height: 1 }, onStep = { ...event(), x: 45, y: 20, currentTarget: place };
  // OpenTUI stops a press on the bar before it bubbles, so the panel's own `forget` does not see it; the scroll
  // box's handlers run before OpenTUI's. Its release goes to the scroll box, and then, unmarked, to what lies
  // under the pointer: the step that was pressed before.
  for (const [name, bar] of [['press', scroll => scroll.props.onMouseDown(event())], ['release', scroll => scroll.props.onMouseUp(event())]]) {
    const ui = panelTui([previewNotice], []);
    t.after(ui.stop);
    const scroll = ui.all.find(node => node.tag === 'scrollbox');
    const adjust = ui.rows[1].element;
    adjust.props.onMouseDown(event());
    bar(scroll);
    adjust.props.onMouseUp(onStep);
    await settle();
    assert.deepEqual([ui.log.sent, ui.log.shown.length], [[], 0], `The bar's ${name} ended the step's press.`);
    // The step is clicked as before.
    adjust.props.onMouseDown(event());
    adjust.props.onMouseUp(onStep);
    await settle();
    assert.equal(ui.log.shown[0]?.title, 'Adjust the findings before posting', `A click on the step after the bar's ${name} is a click.`);
  }
});

test('letting go of the scroll bar presses nothing: whatever the release reaches next, no session opens, the panel stays and nothing is asked or sent', async t => {
  const draw = () => {
    const ui = panelTui([reviewNotice, previewNotice], [], { sessions: reviewSessions });
    t.after(ui.stop);
    return ui;
  };
  // The sessions the panel lists, in its order, and everything in it that can be clicked.
  const listed = draw().all.filter(node => Array.isArray(node.props?.each)).map(node => node.props.each).find(each => each.includes(PASS));
  assert.deepEqual(listed, [PASS, RATED]);
  const targets = {
    ...Object.fromEntries(listed.map(id => [`the row of ${id}`, ui => ui.sessionRow(id)])),
    ...Object.fromEntries(draw().rows.map(({ item }) => [`the step ${item.id}`, ui => ui.rows.find(row => row.item.id === item.id).element])),
    '`close`': ui => ui.all.find(node => typeof node.props?.onMouseUp === 'function' && node.children?.some(child => child?.text === 'close')),
  };
  assert.deepEqual(Object.keys(targets).slice(listed.length), ['the step publish', 'the step adjust', 'the step reset', '`close`']);
  const outcome = ui => [ui.log.opened, ui.log.closed, ui.log.shown.length, ui.log.sent];
  for (const [name, target] of Object.entries(targets)) {
    const ui = draw(), scroll = ui.all.find(node => node.tag === 'scrollbox');
    scroll.props.onMouseDown(event());
    scroll.props.onMouseUp(event());
    await settle();
    assert.deepEqual(outcome(ui), [[], 0, 0, []], 'The release on the bar itself.');
    // OpenTUI sends the release of a drag of the bar, unmarked, to what lies under the pointer as well.
    target(ui).props.onMouseUp(event());
    await settle();
    assert.deepEqual(outcome(ui), [[], 0, 0, []], name);
  }
});

test('a session\'s row and `close` are clicked like a step: pressed and let go on that one thing, with the pointer still on it', async t => {
  const on = place => ({ ...event(), x: place.x + 1, y: place.y, currentTarget: place });
  const off = place => ({ ...event(), x: place.x + 40, y: place.y + 9, currentTarget: place });
  const rowPlace = { x: 2, y: 4, width: 60, height: 1 }, otherPlace = { x: 2, y: 5, width: 60, height: 1 }, closePlace = { x: 90, y: 1, width: 5, height: 1 };
  const stepPlace = { x: 40, y: 30, width: 17, height: 1 };
  const draw = () => {
    const ui = panelTui([previewNotice], [options => options.options[1].value]);
    t.after(ui.stop);
    return { ui, row: ui.sessionRow('ses_one'), other: ui.sessionRow('ses_two'), close: ui.all.find(node => typeof node.props?.onMouseUp === 'function' && node.children?.some(child => child?.text === 'close')),
      step: ui.rows[1].element, scroll: ui.all.find(node => node.tag === 'scrollbox'), root: ui.root };
  };
  const outcome = ui => ({ opened: [...ui.log.opened], closed: ui.log.closed, sent: ui.log.sent.length, shown: ui.log.shown.length });
  const nothing = { opened: [], closed: 0, sent: 0, shown: 0 };
  // Gestures that click nothing. OpenTUI sends the release of a drag to what was pressed, wherever the pointer is,
  // and then to what lies under the pointer; a release can also come with no press before it at all.
  const gestures = {
    'a release on a row that was not pressed': p => p.row.props.onMouseUp(on(rowPlace)),
    'a row pressed and let go after the pointer left it': p => { p.row.props.onMouseDown(event()); p.row.props.onMouseUp(off(rowPlace)); },
    'a drag from one row to another (both are sent the release)': p => { p.row.props.onMouseDown(event()); p.row.props.onMouseUp(off(rowPlace)); p.other.props.onMouseUp(on(otherPlace)); },
    'a drag from one row to another, the second release alone': p => { p.row.props.onMouseDown(event()); p.other.props.onMouseUp(on(otherPlace)); },
    'a drag from a step to a row': p => { p.step.props.onMouseDown(event()); p.step.props.onMouseUp(off(stepPlace)); p.row.props.onMouseUp(on(rowPlace)); },
    'a drag from a row to a step': p => { p.row.props.onMouseDown(event()); p.step.props.onMouseUp(on(stepPlace)); },
    'a release on `close` that was not pressed': p => p.close.props.onMouseUp(on(closePlace)),
    '`close` pressed and let go after the pointer left it': p => { p.close.props.onMouseDown(event()); p.close.props.onMouseUp(off(closePlace)); },
    'a drag from a step to `close`': p => { p.step.props.onMouseDown(event()); p.step.props.onMouseUp(off(stepPlace)); p.close.props.onMouseUp(on(closePlace)); },
    'a drag from a row to `close`': p => { p.row.props.onMouseDown(event()); p.close.props.onMouseUp(on(closePlace)); },
    'a drag of the scroll bar that ends on `close`': p => { p.scroll.props.onMouseDown(event()); p.scroll.props.onMouseUp(event()); p.close.props.onMouseUp(on(closePlace)); },
    'a drag of the scroll bar that ends on a row': p => { p.scroll.props.onMouseDown(event()); p.scroll.props.onMouseUp(event()); p.row.props.onMouseUp(on(rowPlace)); },
    'a row pressed with another button': p => { p.row.props.onMouseDown({ ...event(), button: 2 }); p.row.props.onMouseUp(on(rowPlace)); },
    '`close` pressed with another button': p => { p.close.props.onMouseDown({ ...event(), button: 2 }); p.close.props.onMouseUp(on(closePlace)); },
    'a row pressed, then a press elsewhere in the panel': p => { p.row.props.onMouseDown(event()); p.scroll.props.onMouseDown(event()); p.row.props.onMouseUp(on(rowPlace)); },
    'a row pressed, then a press on the panel beside the scroll area': p => { p.row.props.onMouseDown(event()); p.root.props.onMouseDown(event()); p.row.props.onMouseUp(on(rowPlace)); },
    'a row pressed, then a release on the panel beside the scroll area': p => { p.row.props.onMouseDown(event()); p.root.props.onMouseUp(event()); p.row.props.onMouseUp(on(rowPlace)); },
    '`close` pressed, then a press on the panel beside the scroll area': p => { p.close.props.onMouseDown(event()); p.root.props.onMouseDown(event()); p.close.props.onMouseUp(on(closePlace)); },
    // OpenTUI 0.8 (OpenCode 2.3.x) sends a press made while a drag is held, whose release was lost, to the element
    // the drag began on, wherever the pointer is: a press that is not on the row or on `close` is none of theirs.
    'a press handed to a row from elsewhere, then let go on it': p => { p.row.props.onMouseDown(off(rowPlace)); p.row.props.onMouseUp(on(rowPlace)); },
    'a row pressed, then a press handed to it from elsewhere': p => { p.row.props.onMouseDown(event()); p.row.props.onMouseDown(off(rowPlace)); p.row.props.onMouseUp(on(rowPlace)); },
    'a press handed to `close` from elsewhere, then let go on it': p => { p.close.props.onMouseDown(off(closePlace)); p.close.props.onMouseUp(on(closePlace)); },
    '`close` pressed, then a press handed to it from elsewhere': p => { p.close.props.onMouseDown(event()); p.close.props.onMouseDown(off(closePlace)); p.close.props.onMouseUp(on(closePlace)); },
    // The wheel moves the row while the button is held: let go over the header, where the row went out of sight,
    // the pointer is not on it.
    'a row moved out of the scroll area while held, let go where it went': p => { p.scroll.viewport = { x: 2, y: 5, width: 60, height: 20 }; p.row.props.onMouseDown(event()); p.row.props.onMouseUp(on(rowPlace)); },
    // A press where the scroll area does not show the row is not on it either, though the row is back in view
    // when the button is let go.
    'a row pressed where the scroll area does not show it, let go once it is shown': p => { p.scroll.viewport = { x: 2, y: 5, width: 60, height: 20 }; p.row.props.onMouseDown(on(rowPlace)); p.scroll.viewport = { x: 2, y: 3, width: 60, height: 20 }; p.row.props.onMouseUp(on(rowPlace)); },
    '`close` pressed, then the release of a selection on it': p => { p.close.props.onMouseDown(event()); p.close.props.onMouseUp({ ...on(closePlace), isDragging: true }); p.close.props.onMouseUp(on(closePlace)); },
    // A selection begun elsewhere ends where the button is let go: on a row that is still pressed it opens nothing,
    // and it ends that press, so the plain release after it opens nothing either.
    'a row pressed, then the release of a selection on it': p => { p.row.props.onMouseDown(event()); p.row.props.onMouseUp({ ...on(rowPlace), isDragging: true }); p.row.props.onMouseUp(on(rowPlace)); },
    // A press with another button is no click of the left one, and it ends what was pressed.
    'a row pressed, then another button pressed on `close`': p => { p.row.props.onMouseDown(event()); p.close.props.onMouseDown({ ...event(), button: 2 }); p.row.props.onMouseUp(on(rowPlace)); },
    '`close` pressed, then another button pressed on a row': p => { p.close.props.onMouseDown(event()); p.row.props.onMouseDown({ ...event(), button: 2 }); p.close.props.onMouseUp(on(closePlace)); },
  };
  for (const [name, gesture] of Object.entries(gestures)) {
    const drawn = draw();
    gesture(drawn);
    await settle();
    assert.deepEqual(outcome(drawn.ui), nothing, name);
  }
  // A click is a button pressed: the left press on a row or on `close` is stopped, so the host does not give the
  // panel the keyboard, and the panel's own `forget` does not end the press that was just made. So is a left press
  // that OpenTUI 0.8 hands to either from elsewhere: it was made on the bar or on the conversation.
  for (const which of ['row', 'close']) {
    const drawn = draw();
    let stopped = 0;
    drawn[which].props.onMouseDown({ button: 2, stopPropagation() { stopped++; } });
    assert.equal(stopped, 0, `Another button on ${which} goes on to the panel.`);
    drawn[which].props.onMouseDown({ button: 0, stopPropagation() { stopped++; } });
    assert.equal(stopped, 1, `The left press on ${which} keeps the keyboard where it was.`);
    drawn[which].props.onMouseDown({ ...off(which === 'row' ? rowPlace : closePlace), stopPropagation() { stopped++; } });
    assert.equal(stopped, 2, `A press handed to ${which} from elsewhere leaves the keyboard where it was.`);
  }
  // What does not fit in a row's width is cut there: the right margin, which the scroll bar covers, stays blank.
  assert.equal(draw().row.props.overflow, 'hidden');
  // Pressed and let go on it: a row opens its session, `close` closes the panel; also where the host does not say
  // where the pointer is.
  for (const [name, click, expected] of [
    ['a click on a row', p => { p.row.props.onMouseDown(event()); p.row.props.onMouseUp(on(rowPlace)); }, { ...nothing, opened: ['ses_one'] }],
    ['a click on the other row', p => { p.other.props.onMouseDown(event()); p.other.props.onMouseUp(event()); }, { ...nothing, opened: ['ses_two'] }],
    ['a click on a row where the scroll area shows it', p => { p.scroll.viewport = { x: 2, y: 3, width: 60, height: 20 }; p.row.props.onMouseDown(on(rowPlace)); p.row.props.onMouseUp(on(rowPlace)); }, { ...nothing, opened: ['ses_one'] }],
    ['a click on `close`', p => { p.close.props.onMouseDown(event()); p.close.props.onMouseUp(on(closePlace)); }, { ...nothing, closed: 1 }],
    ['a click on `close` with no place given', p => { p.close.props.onMouseDown(event()); p.close.props.onMouseUp(event()); }, { ...nothing, closed: 1 }],
  ]) {
    const drawn = draw();
    click(drawn);
    await settle();
    assert.deepEqual(outcome(drawn.ui), expected, name);
  }
  // One release ends one press: a second release on the same row opens nothing more.
  const twice = draw();
  twice.row.props.onMouseDown(event());
  twice.row.props.onMouseUp(on(rowPlace));
  twice.row.props.onMouseUp(on(rowPlace));
  await settle();
  assert.deepEqual(outcome(twice.ui), { ...nothing, opened: ['ses_one'] });
});

test('a theme that lacks the newer tokens still gives everything the panel and the token field draw a colour it has', async t => {
  // Every colour of what is drawn, by the property that holds it; what is under a <Show> or a <For> is read as the
  // screen would read it, and each row of a list is drawn.
  const coloursOf = root => {
    const found = [];
    (function walk(node) {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      // A property without a value is not set at all: a text and a border are asked for theirs.
      if (node.tag === 'text') found.push(['fg', node.props.fg]);
      if (node.props?.border) found.push(['borderColor', node.props.borderColor]);
      for (const [name, value] of Object.entries(node.tag ? node.props : {})) {
        if (name === 'style') found.push(['style.fg', value.fg]);
        else if (name === 'verticalScrollbarOptions') found.push(['thumb', value.trackOptions.foregroundColor]);
        else if (name === 'syntaxStyle') for (const [style, { fg }] of Object.entries((typeof value === 'function' ? value() : value).styles)) found.push([style, fg]);
      }
      if (node.component && Array.isArray(node.props.each)) for (const entry of node.props.each) { const row = node.props.children(entry); walk(row.component(row.props)); }
      else if (node.component && node.props.when) walk(node.props.children);
      else if (node.component && 'fallback' in node.props) walk(node.props.fallback);
      for (const child of node.children ?? []) walk(typeof child.shows === 'function' ? child.shows() : child.shows ?? child);
    })(root);
    return found;
  };
  const running = { id: 'ses_pageatwork00000000000001', title: `[AZPR ${STARTED_RUN}] Comment plan`, metadata: { azpr: { run: STARTED_RUN, role: 'azpr-comment-plan', conversation: CONVERSATION } } };
  for (const [name, theme, muted, rule] of [
    ['the names of earlier releases', { text: { default: 'default', subdued: 'subdued' }, border: { default: 'line' } }, 'subdued', 'line'],
    ['no border', { text: { default: 'default', subdued: 'subdued' } }, 'subdued', 'subdued'],
    ['the text\'s colour alone', { text: { default: 'default' } }, 'default', 'default'],
    ['the text\'s colour alone, by its newer name', { text: { base: 'default' } }, 'default', 'default'],
  ]) {
    // A preview with its steps, a review whose sessions ended both ways, and a run at work: a session's row in every tone.
    for (const [shown, notices, options] of [
      ['a preview', [previewNotice], {}],
      ['a review', [reviewNotice], { sessions: reviewSessions }],
      ['a run under way', [startedNotice], { sessions: [running], statuses: { [running.id]: 'running' } }],
    ]) {
      const ui = panelTui(notices, [], { theme, ...options });
      t.after(ui.stop);
      const colours = coloursOf(ui.root);
      assert.deepEqual(colours.filter(([, colour]) => !['default', muted, rule].includes(colour)), [], `${shown}, ${name}: every colour drawn must be one the theme has.`);
      assert.ok(colours.some(([, colour]) => colour === 'default'), `${shown}, ${name}: the text has its colour.`);
      assert.deepEqual(colours.find(([property]) => property === 'thumb'), ['thumb', muted], `${shown}, ${name}: what is dim takes the dim text's colour, or the text's.`);
      assert.deepEqual(colours.find(([property]) => property === 'borderColor'), ['borderColor', rule], `${shown}, ${name}: the line over the steps takes the border's colour, or the dim text's.`);
      if (shown === 'a preview') assert.ok(colours.some(([property]) => property === 'markup.heading.1'), 'The document\'s own colours were looked at.');
      for (const { id } of options.sessions ?? []) assert.ok(ui.sessionRow(id), `The row of ${id} is drawn.`);
    }
    let field;
    const setup = tui(['token', created => { field = created.component(created.props); return ITSELF; }, undefined]);
    setup.context.theme = theme;
    t.after(plugin.setup(setup.context));
    setup.handlers.command.run();
    await settle();
    const colours = coloursOf(field);
    assert.ok(colours.length >= 4, 'The token field is drawn.');
    assert.deepEqual(colours.filter(([, colour]) => !['default', muted].includes(colour)), [], `The token field, ${name}: every colour drawn must be one the theme has.`);
  }
});

/**
 * The panel's terminal with no panel on screen yet, and a host that shows the one it is told to open: `opened` holds
 * their names, `dispatched` the commands the panel gave the host.
 */
function closedPanel(options) {
  const ui = panelTui([], [], options);
  const opened = [], dispatched = [];
  ui.screen.panel = undefined;
  ui.context.ui.panel.open = name => { opened.push(name); ui.screen.panel = { name, sessionID: CONVERSATION }; return true; };
  ui.context.ui.panel.close = () => { ui.screen.panel = undefined; };
  ui.context.keymap.dispatch = name => dispatched.push(name);
  return { ...ui, opened, dispatched, said: () => ui.log.toasts.map(toast => toast.message) };
}
const SAYS_READY = ['AZPR: report or preview ready. /pr-panel shows it.'];
/** Enough time for every step the panel takes later: a timer that is set by another one runs at the next tick of the mocked clock. */
const pass = t => { for (const time of [1, 1000, 1000]) t.mock.timers.tick(time); };

test('a step the panel takes a moment after it mounted acts only while that panel is the one open in its session, and no timer outlives it', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // A panel that opened by itself and has the keyboard, which takes both steps: it hands the keyboard back, and
  // closes again where it kept it.
  const open = () => { const ui = closedPanel({ focused: true }); t.after(ui.stop); ui.tell(startedNotice); ui.mount(); return ui; };
  const did = ui => ({ handedBack: ui.dispatched, closed: ui.log.closed, said: ui.said() });
  const still = open();
  assert.deepEqual(did(still), { handedBack: [], closed: 0, said: [] }, 'Neither step is taken while the panel mounts.');
  t.mock.timers.tick(1);
  assert.deepEqual(did(still), { handedBack: ['pane.focus.left'], closed: 0, said: [] }, 'A moment later the keyboard goes back to the prompt.');
  t.mock.timers.tick(1000);
  assert.deepEqual(did(still), { handedBack: ['pane.focus.left'], closed: 1, said: SAYS_READY }, 'A panel that kept the keyboard closes again.');
  for (const [name, change] of Object.entries({
    'another plugin\'s panel took the place': ui => { ui.screen.panel = { name: 'other.panel', sessionID: CONVERSATION }; },
    'the panel of another session is shown': ui => { ui.screen.panel = { name: 'azpr.panel', sessionID: 'ses_another00000000000000001' }; },
    'the panel was closed': ui => { ui.screen.panel = undefined; },
    // The host still shows a panel of AZPR's there, a newer one: the timers of the one before it are gone.
    'the panel is no longer drawn': ui => ui.undraw(),
  })) {
    const before = open();
    change(before);
    pass(t);
    assert.deepEqual(did(before), { handedBack: [], closed: 0, said: [] }, `${name} before the first step: neither step may act.`);
    const between = open();
    t.mock.timers.tick(1);
    change(between);
    t.mock.timers.tick(1000);
    assert.deepEqual(did(between), { handedBack: ['pane.focus.left'], closed: 0, said: [] }, `${name} between the steps: the second one may not act.`);
  }
});

test('a panel never opens by itself over another plugin\'s panel or a dialog: it says that something is ready, and /pr-panel still opens it', t => {
  const occupy = ui => { ui.screen.panel = { name: 'other.panel', sessionID: CONVERSATION }; ui.slots['session.panel']({ name: 'other.panel', sessionID: CONVERSATION }); };
  for (const [name, taken, free] of [
    ['another plugin\'s panel', occupy, ui => { ui.screen.panel = undefined; ui.undraw(); }],
    ['a dialog', ui => { ui.context.keymap.mode.current = () => 'modal'; }, ui => { ui.context.keymap.mode.current = () => 'base'; }],
  ]) {
    const ui = closedPanel();
    t.after(ui.stop);
    taken(ui);
    ui.tell(startedNotice);
    assert.deepEqual(ui.opened, [], `A notice may not open the panel over ${name}.`);
    assert.deepEqual(ui.said(), SAYS_READY, `Where ${name} is open, a toast must say that something is ready.`);
    // Once the place is free the next notice opens it, and says nothing.
    free(ui);
    ui.tell(previewNotice);
    assert.deepEqual([ui.opened, ui.said()], [['azpr.panel'], SAYS_READY], `After ${name} is gone, a notice opens the panel.`);
    // A person who asks for the panel gets it.
    const asked = closedPanel();
    t.after(asked.stop);
    taken(asked);
    asked.command('azpr.panel').run();
    assert.deepEqual([asked.opened, asked.said()], [['azpr.panel'], []], `/pr-panel opens the panel over ${name}.`);
  }
});

test('a panel that opened by itself closes again and says so where it would take the whole screen or keep the keyboard; one that was asked for stays', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [name, options, closes] of [
    ['full screen', { presentation: 'fullscreen' }, true],
    ['beside the conversation, with the keyboard still in it', { focused: true }, true],
    ['beside the conversation, the keyboard handed back', { focused: false }, false],
  ]) {
    const byItself = closedPanel(options);
    t.after(byItself.stop);
    byItself.tell(startedNotice);
    byItself.mount();
    pass(t);
    assert.deepEqual([byItself.log.closed, byItself.said()], closes ? [1, SAYS_READY] : [0, []], `Opened by itself, ${name}.`);
    const asked = closedPanel(options);
    t.after(asked.stop);
    asked.command('azpr.panel').run();
    asked.mount();
    pass(t);
    assert.deepEqual([asked.log.closed, asked.said()], [0, []], `Asked for, ${name}.`);
  }
});

test('the panel opens again when the screen returns to a session in which it was open, and stays closed where the person closed it', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ELSEWHERE = 'ses_another00000000000000001';
  // The host closes a panel when the screen leaves its session, and no longer draws it.
  const begin = () => {
    const ui = closedPanel({ focused: false });
    t.after(ui.stop);
    let on = CONVERSATION;
    ui.context.ui.router.current = () => ({ type: 'session', sessionID: on });
    ui.slots.app();
    const go = sessionID => { on = sessionID; ui.changed(); };
    const leave = () => { ui.undraw(); ui.screen.panel = undefined; go(ELSEWHERE); pass(t); };
    const back = () => { go(CONVERSATION); pass(t); };
    return { ...ui, go, leave, back };
  };
  for (const [how, open] of [['by itself', ui => ui.tell(startedNotice)], ['with /pr-panel', ui => ui.command('azpr.panel').run()]]) {
    const ui = begin();
    open(ui);
    assert.equal(ui.opened.length, 1, `It opens ${how}.`);
    ui.leave();
    assert.equal(ui.opened.length, 1, 'It does not open in the other session, where it was not open.');
    ui.back();
    assert.equal(ui.opened.length, 2, `Opened ${how}, it opens again on return.`);
    ui.leave();
    ui.back();
    assert.equal(ui.opened.length, 3, `Opened ${how}, it opens again on every return.`);
  }
  for (const [how, close] of Object.entries({
    'with its key': ui => { ui.command('azpr.panel.close').run(); ui.screen.panel = undefined; },
    'with a click on `close`': ui => {
      const word = ui.all.find(node => typeof node.props?.onMouseUp === 'function' && node.children?.some(child => child?.text === 'close'));
      word.props.onMouseDown(event());
      word.props.onMouseUp(event());
      ui.screen.panel = undefined;
    },
    'with /pr-panel': ui => ui.command('azpr.panel').run(),
  })) {
    const ui = begin();
    ui.tell(startedNotice);
    close(ui);
    assert.equal(ui.screen.panel, undefined, `It closes ${how}.`);
    ui.leave();
    ui.back();
    assert.equal(ui.opened.length, 1, `Closed ${how}, the panel must stay closed on return.`);
    // Asked for again, it is one that was open there.
    ui.command('azpr.panel').run();
    ui.leave();
    ui.back();
    assert.equal(ui.opened.length, 3, `Closed ${how} and opened again since, it opens on return.`);
  }
  const never = begin();
  never.leave();
  never.back();
  assert.equal(never.opened.length, 0, 'Where it was not open, a return opens nothing.');
});

/** What the panel's component was given as its panel, as the host hands it over: a test counts there what the view asks of it. */
const panelInput = () => globalThis.azprCreated.findLast(created => created.props?.panel?.name === 'azpr.panel').props.panel;
const clickOn = element => { element.props.onMouseDown(event()); element.props.onMouseUp(event()); };

test('a click on a step, on a session\'s row or on `close` acts and never asks the host to give the panel the keyboard', async t => {
  for (const [name, target, acted] of [
    ['a step', ui => ui.rows[1].element, ui => ui.log.shown.length],
    ['a session\'s row', ui => ui.sessionRow('ses_one'), ui => ui.log.opened.length],
    ['`close`', ui => ui.all.find(node => typeof node.props?.onMouseUp === 'function' && node.children?.some(child => child?.text === 'close')), ui => ui.log.closed],
  ]) {
    const ui = panelTui([previewNotice], [undefined], { focused: false }), asked = [];
    t.after(ui.stop);
    panelInput().focus = () => asked.push('focus');
    ui.context.keymap.dispatch = command => asked.push(command);
    clickOn(target(ui));
    await settle();
    assert.equal(acted(ui), 1, `The click on ${name} counts.`);
    assert.deepEqual(asked, [], `A click on ${name} must leave the keyboard where it was.`);
  }
});

test('a click on a session\'s row or on `close` counts also when what the panel offers changed while the button was held', async t => {
  for (const [name, target, expected] of [
    ['a session\'s row', ui => ui.sessionRow('ses_one'), [['ses_one'], 0]],
    ['`close`', ui => ui.all.find(node => typeof node.props?.onMouseUp === 'function' && node.children?.some(child => child?.text === 'close')), [[], 1]],
  ]) {
    const ui = panelTui([previewNotice]);
    t.after(ui.stop);
    const element = target(ui);
    assert.deepEqual(works(ui), ['publish', 'adjust', 'reset']);
    element.props.onMouseDown(event());
    ui.tell(startedNotice);
    assert.deepEqual(works(ui), ['stop'], 'Another notice\'s offer stands there now.');
    element.props.onMouseUp(event());
    await settle();
    assert.deepEqual([ui.log.opened, ui.log.closed], expected, `The click on ${name} has no offer to match.`);
  }
});

test('/pr-setup opens no dialog while no session is on screen, whichever session its notice is of', async t => {
  const ui = tui([undefined]);
  t.after(plugin.setup(ui.context));
  for (const route of [{ type: 'home' }, { type: 'plugin', id: 'other' }, undefined]) {
    ui.screen.route = route;
    ui.notice('a', { azpr: { setup: true } });
    await settle();
    assert.deepEqual([ui.places(), ui.log.shown], [[], []], `Nothing may open over the route ${route?.type}.`);
  }
  ui.screen.route = { type: 'session', sessionID: 'a' };
  ui.notice('a', { azpr: { setup: true } });
  await settle();
  assert.deepEqual(ui.log.shown, ['select: AZPR settings']);
});

test('a panel that opens again because the screen returned to its session closes, without a word, where it would take the whole screen or keep the keyboard', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [name, options, closed] of [
    ['with the keyboard still in it', { focused: true }, 1],
    ['full screen', { focused: false, presentation: 'fullscreen' }, 1],
    ['the keyboard handed back', { focused: false }, 0],
  ]) {
    const ui = closedPanel(options);
    t.after(ui.stop);
    let on = CONVERSATION;
    ui.context.ui.router.current = () => ({ type: 'session', sessionID: on });
    ui.slots.app();
    const go = sessionID => { on = sessionID; ui.changed(); pass(t); };
    // Asked for, so that nothing but the return opens it unasked.
    ui.command('azpr.panel').run();
    ui.screen.panel = undefined;
    go('ses_another00000000000000001');
    go(CONVERSATION);
    assert.equal(ui.opened.length, 2, 'The return opened it again.');
    ui.mount();
    pass(t);
    assert.deepEqual([ui.log.closed, ui.said()], [closed, []], `Opened by the return, ${name}.`);
  }
});

// Every kind of notice that offers steps, with the steps it offers.
const offeringNotices = [['a review\'s receipt', reviewNotice, ['plan', 'adjust', 'reset']], ['a preview', previewNotice, ['publish', 'adjust', 'reset']], ['a run that started', startedNotice, ['stop']]];

test('a notice that arrives sends nothing and asks nothing, whether the panel is open or opens for it', async t => {
  for (const [name, notice, steps] of offeringNotices) {
    for (const [how, ui] of [['open', panelTui([])], ['opening for it', closedPanel({ focused: false })]]) {
      t.after(ui.stop);
      ui.tell(notice);
      await settle();
      assert.deepEqual(works(ui), steps, name);
      assert.deepEqual([ui.log.sent, ui.log.shown], [[], []], `On ${name}, the panel ${how}: only a person picks a step.`);
    }
  }
});

test('a panel that stays open sends nothing and asks nothing, however much time passes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  for (const [name, notice, steps] of offeringNotices) {
    const ui = panelTui([notice], [], { focused: false });
    t.after(ui.stop);
    ui.mount();
    for (let minute = 0; minute < 10; minute++) { t.mock.timers.tick(60_000); await settle(); }
    assert.deepEqual(works(ui), steps, name);
    assert.deepEqual([ui.log.sent, ui.log.shown], [[], []], `Ten minutes of ${name} on screen pick no step.`);
  }
});

test('a step that becomes available while the panel is drawn is only shown, not picked', async t => {
  for (const [name, notice, steps] of offeringNotices) {
    const ui = panelTui([]);
    t.after(ui.stop);
    assert.deepEqual(works(ui), []);
    // The notice is there without its event, and everything that follows what the panel shows runs again.
    ui.arrive(notice);
    ui.changed();
    await settle();
    ui.changed();
    await settle();
    assert.deepEqual(works(ui), steps, name);
    assert.deepEqual([ui.log.sent, ui.log.shown], [[], []], `Drawing the steps of ${name} picks none of them.`);
  }
});

test('a first setup asks with the host\'s own prompt, select, confirm and alert: only the token field is drawn by the view', async t => {
  const ui = tui(['fixture', '', TOKEN, 'fixture/a', true]);
  t.after(plugin.setup(ui.context));
  const row = (id, kind, title) => ({ id, kind, title, label: title, description: `${title}.`, value: '', current: '' });
  const rows = [row('organization', 'text', 'Organization'), row('proxy', 'text', 'Proxy'), row('token', 'secret', 'Token'), row('reviewModel', 'model', 'Model')];
  ui.server.status = async () => ({ version: 1, state: 'required', editable: true, rows });
  ui.server.save = async () => ({ ok: true, status: { state: 'ready', rows } });
  ui.context.data.location.model.list = () => [{ providerID: 'fixture', id: 'a', capabilities: { tools: true } }];
  // Counted beside the fake's own log: whatever else the view drew would come this way.
  const show = ui.context.ui.dialog.show;
  let drawn = 0;
  ui.context.ui.dialog.show = (...given) => { drawn++; return show(...given); };
  ui.handlers.command.run();
  await settle();
  assert.deepEqual([ui.log.shown, drawn], [['prompt: Organization', 'prompt: Proxy', 'secret: Token', 'select: Model', 'confirm: Save AZPR\'s settings?', 'alert: AZPR is set up'], 1]);
  assert.deepEqual([ui.places().at(-1), ui.left()], ['save@/projects/a', 0]);
});

test('a step\'s key does what a click on that step does', async t => {
  for (const notice of [reviewNotice, previewNotice, startedNotice]) {
    const { rows, stop } = panelTui([notice]);
    stop();
    for (const [index, { item }] of rows.entries()) {
      // Left at its first question, where it asks one.
      const outcome = async pick => {
        const ui = panelTui([notice], [undefined]);
        t.after(ui.stop);
        pick(ui);
        await settle();
        return { sent: ui.log.sent, asked: ui.log.shown.map(dialog => dialog.title) };
      };
      const byKey = await outcome(ui => { const command = ui.command(`azpr.panel.${item.id}`); assert.equal(command.bind, item.key); command.run(); });
      assert.deepEqual(byKey, await outcome(ui => clickOn(ui.rows[index].element)), `The key of the step ${item.id}.`);
      assert.equal(byKey.sent.length + byKey.asked.length, 1, `The key of the step ${item.id} picks it.`);
      if (item.id === 'plan') assert.deepEqual(byKey.sent, [{ sessionID: CONVERSATION, name: 'pr-comment', text: `${REVIEW} --seen 0f1e2d3c4b5a` }]);
    }
  }
});

test('the inbox of a session that a receipt names is read only once the host has loaded the session and it says that it is this conversation\'s', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const [ours] = reviewSessions, theirs = { ...ours, metadata: { azpr: { ...ours.metadata.azpr, conversation: 'ses_someoneelses00000000000001' } } };
  for (const [name, loaded, reads] of [['this conversation\'s', ours, true], ['another conversation\'s', theirs, false]]) {
    const sessions = [], ui = panelTui([], [], { sessions }), listed = [], answers = new Map();
    t.after(ui.stop);
    ui.context.client.session.inbox.list = async ({ sessionID }) => { listed.push(sessionID); return []; };
    ui.context.data.session.sync = id => new Promise(answer => answers.set(id, answer));
    ui.tell(reviewNotice);
    ui.changed();
    await settle();
    assert.ok(answers.has(PASS), 'The session the receipt names is looked up.');
    assert.ok(!listed.includes(PASS), 'Until the lookup has answered nothing the session holds may be read.');
    sessions.push(loaded);
    answers.get(PASS)();
    await settle();
    ui.changed();
    await settle();
    assert.equal(listed.includes(PASS), reads, `The session turned out to be ${name}.`);
  }
});

/** What stands from `node` down to the first thing `wanted` names, both included, by what the screen shows at this moment; undefined without one. */
function pathTo(node, wanted, above = []) {
  if (!node || typeof node !== 'object') return undefined;
  if ('shows' in node) return pathTo(typeof node.shows === 'function' ? node.shows() : node.shows, wanted, above);
  const path = [...above, node];
  if (wanted(node)) return path;
  const drawn = 'when' in (node.props ?? {}) && !node.props.when ? undefined : node.props?.children;
  for (const child of node.component ? [drawn].flat() : node.children ?? []) {
    const found = pathTo(child, wanted, path);
    if (found) return found;
  }
  return undefined;
}
/** The list that draws a thing by its name: a step, or a session's row. */
const listOf = name => node => Array.isArray(node.props?.each) && node.props.each.includes(name);
/** What the view handed to the panel it drew last for this terminal UI: the host's `panel` and the view's `state`. */
const handedToPanel = ui => globalThis.azprCreated.findLast(created => created.props.context === ui.context && created.props.panel).props;

test('a session the server says was deleted leaves the panel\'s list, whatever the host still holds of it, and is not looked up again', async t => {
  const ui = panelTui([previewNotice], [], { sessions: reviewSessions }), synced = [];
  t.after(ui.stop);
  await settle();
  ui.context.data.session.sync = async id => { synced.push(id); };
  const { state } = handedToPanel(ui);
  assert.ok(pathTo(ui.root, listOf(PASS)), 'The session is listed.');
  ui.happens('session.deleted', { sessionID: PASS });
  assert.ok(ui.context.data.session.get(PASS), 'The host still holds it.');
  assert.equal(state.known()[PASS], 'missing', 'The event makes the session count as deleted.');
  assert.deepEqual([pathTo(ui.root, listOf(PASS)), Boolean(pathTo(ui.root, listOf(RATED)))], [undefined, true], 'Its row is gone, and only its row.');
  await state.lookup(PASS);
  assert.deepEqual(synced, [], 'The host is asked nothing about it.');
});

test('the models a setup offers are those of the place it was opened for, also when another session comes on screen meanwhile', async t => {
  const offered = [];
  const ui = tui([() => { ui.screen.route = { type: 'session', sessionID: 'b' }; return 'review'; }, options => { offered.push(...options.options.map(option => option.value)); }, undefined]);
  const status = await ui.server.status();
  ui.server.status = async () => ({ ...status, rows: [...status.rows, { id: 'review', group: 'Models', label: 'Review', kind: 'model', title: 'Review model', value: '', entries: [] }] });
  const asked = [], { model, provider } = ui.context.data.location;
  // Each project offers a model of its own name.
  model.sync = async at => { asked.push(`model.sync@${at?.directory}`); };
  provider.sync = async at => { asked.push(`provider.sync@${at?.directory}`); };
  provider.list = at => { asked.push(`provider.list@${at?.directory}`); return []; };
  model.list = at => { asked.push(`model.list@${at?.directory}`); return [{ id: at?.directory, providerID: 'fixture', capabilities: { tools: true } }]; };
  t.after(plugin.setup(ui.context));
  ui.handlers.command.run();
  await settle();
  assert.deepEqual(offered, ['fixture//projects/a'], 'The dialog offers the models of the project the setup was opened for.');
  assert.deepEqual(asked.sort(), ['model.list@/projects/a', 'model.sync@/projects/a', 'provider.list@/projects/a', 'provider.sync@/projects/a']);
  assert.equal(ui.left(), 0);
});

test('the steps stand on the panel\'s own ground: nothing from the panel down to their row draws a background', t => {
  const ui = panelTui([previewNotice], [], { theme: { text: { base: 'base', muted: 'muted' }, border: { base: 'rule' }, background: { base: 'ground', raised: { base: 'raised', high: 'high' } } } });
  t.after(ui.stop);
  const boxes = pathTo(ui.root, listOf('publish')).filter(node => node.tag);
  assert.deepEqual([boxes[0] === ui.root, boxes.at(-1).props.flexWrap], [true, 'wrap']);
  const line = boxes.at(-2).children.find(node => node.props?.border);
  assert.deepEqual([...boxes, line].map(node => node.props.backgroundColor), [undefined, undefined, undefined, undefined], 'The panel, the block of the steps, their row and the line above it.');
});

test('a press of another button does not forget the pointer\'s last movement: the release the host makes up after it is still known as one', t => {
  let now = 1_000_000;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(performance, 'now', () => now);
  const ui = panelTui([previewNotice]);
  t.after(ui.stop);
  const closing = ui.all.find(node => typeof node.props?.onMouseUp === 'function' && node.children?.some(child => child?.text === 'close'));
  // A release that is taken for a real one is stopped where it is handled; one the host made up goes on.
  let stopped = 0;
  const release = { button: 0, stopPropagation() { stopped++; } };
  for (const [name, element] of [['a step', ui.rows[2].element], ['a session\'s row', ui.sessionRow(PASS)], ['close', closing]]) {
    stopped = 0;
    element.props.onMouseDown(event());
    element.props.onMouseDrag(event());
    now += 60_000;
    element.props.onMouseDown({ ...event(), button: 2 });
    element.props.onMouseUp(release);
    assert.equal(stopped, 0, `The movement on ${name} is still known after a press of another button.`);
    element.props.onMouseDown(event());
    element.props.onMouseUp(release);
    assert.equal(stopped, 1, `A press of the left button on ${name} begins anew.`);
  }
});

test('a button held still on a session\'s row or `close` is a click for any time', t => {
  let now = 1_000_000;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(performance, 'now', () => now);
  const ui = panelTui([previewNotice]);
  t.after(ui.stop);
  const closing = ui.all.find(node => typeof node.props?.onMouseUp === 'function' && node.children?.some(child => child?.text === 'close'));
  for (const element of [ui.sessionRow(PASS), closing]) {
    element.props.onMouseDown(event());
    now += 3_600_000;
    element.props.onMouseUp(event());
  }
  assert.deepEqual([ui.log.opened, ui.log.closed], [[PASS], 1], 'An hour without a movement: the row opens its session, and `close` closes the panel.');
});

test('the keys of the steps take and lose their colour with the keyboard while the panel is open', t => {
  const ui = panelTui([previewNotice], [], { focused: false });
  t.after(ui.stop);
  const { panel } = handedToPanel(ui);
  // The steps as they were handed out when the panel was drawn: what they were given is read again, not made again.
  const steps = globalThis.azprCreated.slice(-ui.rows.length);
  assert.deepEqual(steps.map(step => step.props.item?.id), ['publish', 'adjust', 'reset']);
  const keys = () => steps.map(step => step.component(step.props).children[0].props.fg);
  assert.deepEqual(keys(), ['muted', 'muted', 'muted']);
  panel.focused = true;
  assert.deepEqual(keys(), ['link', 'link', 'link'], 'The keyboard came to the open panel.');
  panel.focused = false;
  assert.deepEqual(keys(), ['muted', 'muted', 'muted'], 'And left it.');
});

test('nothing around the steps is made anew while the panel\'s content is worked out again: no condition they stand under is keyed', t => {
  const ui = panelTui([previewNotice]);
  t.after(ui.stop);
  // A keyed <Show> makes everything in it anew with each new value, and the offer is a new object every time.
  const conditions = pathTo(ui.root, listOf('publish')).filter(node => node.component && 'when' in node.props);
  assert.ok(conditions.length > 0);
  assert.deepEqual(conditions.map(node => Boolean(node.props.keyed)), conditions.map(() => false));
});

test('an answer does not count once the open panel was handed another session, also one that shows the same offer', async t => {
  const ui = panelTui([previewNotice], [options => {
    // One of AZPR's own sessions follows the conversation: the same notice offers the same steps there.
    handedToPanel(ui).panel.sessionID = RATED;
    ui.screen.panel = { name: 'azpr.panel', sessionID: RATED };
    return options.options[1].value;
  }], { sessions: reviewSessions });
  t.after(ui.stop);
  ui.command('azpr.panel.publish').run();
  await settle();
  assert.deepEqual(works(ui), ['publish', 'adjust', 'reset'], 'The other session shows that offer too.');
  assert.deepEqual([ui.log.sent, ui.log.toasts.map(toast => toast.message)], [[], [CHANGED]]);
});

test('the line about a run that ended with nothing to show stands under the header, above everything from before that run', async t => {
  // The stand-in for `insert` appends whatever it is given; here it keeps the place the compiled view names.
  const placed = source.replace(/^import \{ insert as _\$insert \} from .*$/m, 'const _$insert = (parent, shows, before) => { const at = parent.children.indexOf(before); parent.children.splice(at < 0 ? parent.children.length : at, 0, { shows }); };')
    .replace(/from "(\.\/[^"]+)"/g, (_, path) => `from ${JSON.stringify(new URL(path, VIEW).href)}`);
  const { default: view } = await import(`data:text/javascript,${encodeURIComponent(placed)}`);
  const NEXT = '0c0ffee0';
  const ui = panelTui([previewNotice, { text: `[AZPR ${NEXT}] STARTED /pr-review (1 pass: fixture/a). Work continues in this OpenCode process; the result will return to this conversation. Stop with /pr-stop ${NEXT}.` },
    { text: `[AZPR ${NEXT}] INCOMPLETE; verification none\nReason (review): --since reviewed nothing: nothing changed since review ${REVIEW}.` }]);
  t.after(ui.stop);
  t.after(view.setup(ui.context));
  const shown = ui.slots['session.panel'](handedToPanel(ui).panel).props.children;
  const root = shown.component(shown.props);
  const says = text => node => node.text === text || (node.children ?? []).some(child => typeof child.shows === 'function' && child.shows() === text);
  const wanted = { header: says('close'), line: says(`Run ${NEXT} ended without a report (INCOMPLETE): see its receipt. Below is what was here before.`), document: node => node.tag === 'scrollbox' };
  const column = pathTo(root, wanted.document).at(-2);
  const order = column.children.flatMap(child => Object.keys(wanted).filter(name => pathTo(child, wanted[name])));
  assert.deepEqual(order, ['header', 'line', 'document']);
});

test('after an undo in any session the sessions of the conversation on screen are asked for again', async t => {
  const ui = panelTui([previewNotice]), synced = [];
  t.after(ui.stop);
  await settle();
  ui.context.client.session.list = async () => ({ data: reviewSessions, cursor: {} });
  ui.context.data.session.sync = async id => { synced.push(id); };
  ui.happens('session.revert.committed', { sessionID: 'ses_another00000000000000001', to: 'msg_000000' });
  await settle();
  assert.deepEqual(synced, [PASS, RATED]);
});

test('with one of AZPR\'s own sessions on screen the sessions of its conversation are asked for again after an undo and a reconnection', async t => {
  for (const type of ['session.revert.committed', 'server.connected']) {
    const ui = panelTui([previewNotice], [], { on: PASS, sessions: reviewSessions }), synced = [];
    t.after(ui.stop);
    await settle();
    ui.context.client.session.list = async () => ({ data: reviewSessions, cursor: {} });
    ui.context.data.session.sync = async id => { synced.push(id); };
    ui.happens(type, { sessionID: CONVERSATION });
    await settle();
    assert.deepEqual(synced, [PASS, RATED], type);
  }
});

test('nothing between the panel\'s edge and the scroll area keeps a right margin: the bar is in the panel\'s last column', t => {
  const view = panelTui([previewNotice]);
  t.after(view.stop);
  // The elements from the panel's outermost box down to the scroll area.
  const pathBetween = (node, above = []) => {
    if (!node || typeof node !== 'object') return undefined;
    if (node.tag === 'scrollbox') return above;
    for (const child of node.children ?? []) { const found = pathBetween(child.shows ?? child, [...above, node]); if (found) return found; }
    return undefined;
  };
  const around = pathBetween(view.root);
  assert.equal(around?.[0], view.root);
  assert.ok(around.length > 1, 'The panel\'s outer box and the column in it hold the scroll area.');
  for (const [depth, box] of around.entries()) {
    assert.deepEqual(['padding', 'paddingX', 'paddingRight', 'margin', 'marginX', 'marginRight'].filter(name => box.props[name]), [], `Box ${depth} around the scroll area keeps a right margin.`);
  }
});

test('what a session\'s row cannot fit is cut, not made narrower: its dot, its state and its label keep their width', t => {
  const view = panelTui([previewNotice]);
  t.after(view.stop);
  const texts = view.sessionRow('ses_made_up').children.map(child => child.shows ?? child).filter(node => node.tag === 'text').slice(0, 3);
  assert.deepEqual(texts.map(node => node.props.flexShrink), [0, 0, 0], 'The dot, the state and the label do not shrink.');
});

test('a left press on a row\'s place where the scroll area does not show the row is stopped too: the keyboard stays where it was', t => {
  const view = panelTui([previewNotice]);
  t.after(view.stop);
  const place = { x: 2, y: 4, width: 60, height: 1 }, row = view.sessionRow('ses_one');
  view.all.find(node => node.tag === 'scrollbox').viewport = { x: 2, y: 5, width: 60, height: 20 };
  let stopped = 0;
  row.props.onMouseDown({ button: 0, x: 3, y: 4, currentTarget: place, stopPropagation() { stopped++; } });
  assert.equal(stopped, 1, 'The press on a row out of sight does not reach the host.');
});
