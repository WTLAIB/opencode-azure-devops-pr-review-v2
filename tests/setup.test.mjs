import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, link, mkdtemp, mkdir, readFile, writeFile, lstat, rm, symlink, readdir, cp, utimes } from 'node:fs/promises';
import fsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addMissingSettings, defaultPatFile, settingsFileFor, parseSetupArguments, saveSetup, setupPlugin } from '../src/setup.mjs';
import { AFTER_REVIEW, COMMANDS, COMMAND_NAMES, MAX_REVIEWERS, EARLIER_SETTINGS, SETTING_DEFAULTS, TERMINAL_PANEL, settingsText, validateSettings, withMissingSettings } from '../src/config.mjs';
import { AZURE_HEADERS, FAKE_PAT, azureError, fakeAzure, toolRegistry } from './fake-azure.mjs';
import { SETUP_RPC, createSetup } from '../src/tui-setup.mjs';
import { replaced } from './replaced.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'azpr-setup-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'package'), path = join(root, 'private config', 'settings.json'), pat = join(root, 'pat file');
  await mkdir(source);
  await cp(new URL('../src/prompts', import.meta.url), join(source, 'prompts'), { recursive: true });
  await writeFile(pat, FAKE_PAT, { mode: 0o600 });
  const commands = new Map(), agents = new Map(), reports = [], notices = [], hooks = [];
  // The RPC the terminal UI's dialogs call: the handlers of the newest registration that was not disposed.
  const rpc = { definition: null, handlers: null };
  const azure = fakeAzure({ org: 'fixture' });
  const tools = toolRegistry();
  const registration = () => ({ dispose() {} });
  const context = {
    options: { settingsFile: path },
    location: { directory: root },
    model: { list: async () => ({ data: [{ providerID: 'fixture', id: 'model', enabled: true, capabilities: { tools: true }, variants: [{ id: 'high' }] }] }) },
    command: {
      list: async () => ({ data: [...commands.values()] }),
      // Like the host: adding a command replaces the one that has its name, and a disposed transform takes
      // with it what it added, not what replaced that since.
      transform: async callback => {
        const added = [];
        callback({ add(command) { commands.set(command.name, command); added.push(command); } });
        return { dispose() { for (const command of added) if (commands.get(command.name) === command) commands.delete(command.name); } };
      },
    },
    agent: {
      get: async ({ agentID }) => ({ data: agents.get(agentID) }),
      // Like the host, a disposed transform takes what it added with it.
      transform: async callback => { const added = []; callback({ get: id => agents.get(id), update(id, mutate) {
        const agent = { id, permissions: [] }; mutate(agent); agents.set(id, agent); added.push(id);
      } }); return { dispose() { added.forEach(id => agents.delete(id)); } }; },
    },
    session: {
      get: async () => ({ data: { agent: 'build' } }),
      create: async () => { throw new Error('Setup must not create model sessions.'); },
      prompt: async () => { throw new Error('Setup must not prompt a model.'); },
      wait: async () => {}, context: async () => [], interrupt: async () => ({ interrupted: false }),
      // Like the host, a disposed registration takes its hook with it.
      hook: async (name, callback) => { const hook = { name, callback }; hooks.push(hook); return { dispose() { if (hooks.includes(hook)) hooks.splice(hooks.indexOf(hook), 1); } }; },
      synthetic: async input => {
        reports.push(input.text);
        notices.push({ text: input.text, metadata: input.metadata });
        return { id: `notice-${reports.length}`, sessionID: input.sessionID, type: 'synthetic', delivery: input.delivery, payload: { text: input.text } };
      },
    },
    tool: { hook: async () => registration(), list: tools.list, transform: tools.transform },
    // Like the host, which reads a definition's methods and its events: a definition without either is refused.
    rpc: { register: async (definition, handlers) => { Object.entries(definition.methods); Object.entries(definition.events); Object.assign(rpc, { definition, handlers });
      return { dispose() { if (rpc.handlers === handlers) rpc.handlers = null; } }; } },
  };
  const args = parseSetupArguments(`--organization fixture --model fixture/model --pat-file "${pat}"`);
  const options = { stateDirectory: join(root, 'state'), fetch: azure.fetch };
  return { root, source, path, pat, context, commands, agents, reports, notices, hooks, azure, args, rpc,
    setup: (extra = {}) => setupPlugin(context, source, { ...options, ...extra }),
    invoke: async (name, text = '') => {
      await commands.get(name).execute({ sessionID: 'origin', prompt: { text } });
      return reports.at(-1);
    },
    // A prompt as the host admits one: through every `prompt` hook in the order they were registered. The first
    // hook that refuses it ends that, and the error says which one it was (`refusedBy`, counted among them).
    prompt: async (text, sessionID = 'conversation') => {
      for (const [index, hook] of hooks.filter(hook => hook.name === 'prompt').entries()) {
        try { await hook.callback({ sessionID, prompt: { text } }); }
        catch (error) { throw Object.assign(error, { refusedBy: index }); }
      }
    },
  };
}

test('native settings stay outside packages; explicit and legacy settings take precedence', async t => {
  const f = await fixture(t), env = { HOME: f.root, XDG_CONFIG_HOME: join(f.root, 'xdg') };
  assert.equal(await settingsFileFor({}, f.source, env), join(env.XDG_CONFIG_HOME, 'azpr/settings.json'));
  assert.equal(await settingsFileFor({}, f.source, { HOME: f.root }), join(f.root, '.config/azpr/settings.json'));
  await writeFile(join(f.source, 'settings.json'), '{}');
  assert.equal(await settingsFileFor({}, f.source, env), join(f.source, 'settings.json'));
  assert.equal(await settingsFileFor({ settingsFile: f.path }, f.source, env), f.path);
  for (const options of [{ settingsFile: 'relative.json' }, { settingsFile: null }, { unknown: true }, []]) {
    await assert.rejects(settingsFileFor(options, f.source, env), /options|absolute path/);
  }
});

test('setup parser accepts quoted paths, help and explicit replace but no token option', () => {
  assert.equal(parseSetupArguments(''), null);
  assert.equal(parseSetupArguments('--help'), null);
  assert.equal(parseSetupArguments('-h'), null);
  assert.deepEqual(parseSetupArguments('--organization example --model fixture/model#high --pat-file "/path with spaces/pat" --replace'), {
    '--organization': 'example', '--model': 'fixture/model#high', '--pat-file': '/path with spaces/pat', '--replace': true,
  });
  assert.deepEqual(parseSetupArguments('--organization https://dev.azure.com/org/project/_git/repo/pullrequest/1 --model fixture/model'), {
    '--organization': 'https://dev.azure.com/org/project/_git/repo/pullrequest/1', '--model': 'fixture/model',
  });
  for (const input of ['--pat do-not-display-secret', '--organization org', '--model fixture/model --pat-file /pat', '--model a/b --model c/d', '--pat-file "unfinished']) {
    assert.throws(() => parseSetupArguments(input), error => !error.message.includes('do-not-display-secret'));
  }
  // There is no option that updates settings of AZPR 0.4.x any more: --migrate is an unknown option like any other.
  for (const input of ['--migrate 0123456789ab', '--migrate', '--language ja --migrate 0123456789ab', '--organization org --model fixture/model --replace --migrate 0123456789ab']) {
    assert.throws(() => parseSetupArguments(input), { message: '[AZPR] Unknown or repeated setup option. Use /pr-setup --help. Never put the PAT itself in a command.' }, input);
  }
});

test('without --pat-file setup uses the default PAT file, or keeps the one already set; --organization takes a URL', async t => {
  const f = await fixture(t);
  const environment = { HOME: join(f.root, 'home'), XDG_CONFIG_HOME: join(f.root, 'xdg') };
  const defaultPat = join(environment.XDG_CONFIG_HOME, 'azpr', 'pat');
  assert.equal(defaultPatFile(environment), defaultPat);
  assert.equal(defaultPatFile({ HOME: environment.HOME }), join(environment.HOME, '.config', 'azpr', 'pat'));
  const minimal = { '--organization': 'fixture', '--model': 'fixture/model' };
  await assert.rejects(saveSetup(f.context, f.path, minimal, environment),
    error => error.message.startsWith(`[AZPR] No --pat-file was given, and the default PAT file ${defaultPat} could not be used (not found).`) && error.message.includes('quickstart'));
  await assert.rejects(lstat(f.path), { code: 'ENOENT' });
  await mkdir(join(environment.XDG_CONFIG_HOME, 'azpr'), { recursive: true, mode: 0o700 });
  await writeFile(defaultPat, FAKE_PAT, { mode: 0o600 });
  t.after(await f.setup({ environment }));
  const receipt = await f.invoke('pr-setup', '--organization https://dev.azure.com/fixture/project/_git/repo/pullrequest/1 --model fixture/model');
  // A first setup is loaded at once: nothing was in use before it.
  assert.equal(receipt, `[AZPR] SETTINGS SAVED\nSettings: ${f.path}\nOrganization: fixture; PAT file: ${defaultPat}\n` +
    'AZPR has loaded them: run /pr-check <PR URL>. No model or Azure request was made.');
  assert.match(await f.invoke('pr-setup', '--help'), new RegExp(`by default ${defaultPat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`));
  const saved = async () => { const { organization, pat, patFile } = JSON.parse(await readFile(f.path, 'utf8')).azure; return { organization, pat, patFile }; };
  assert.deepEqual(await saved(), { organization: 'fixture', pat: '', patFile: defaultPat });
  await saveSetup(f.context, f.path, { ...minimal, '--organization': 'https://Fixture-2.visualstudio.com/DefaultCollection/project', '--pat-file': f.pat, '--replace': true }, environment);
  assert.deepEqual(await saved(), { organization: 'fixture-2', pat: '', patFile: f.pat }, 'Host names are case-insensitive; URL parsing lowercases them.');
  await saveSetup(f.context, f.path, { ...minimal, '--organization': 'https://dev.azure.com/changed/', '--replace': true }, environment);
  assert.deepEqual(await saved(), { organization: 'changed', pat: '', patFile: f.pat }, 'A replacement keeps the PAT file already set.');
  await chmod(f.pat, 0o644);
  await assert.rejects(saveSetup(f.context, f.path, { ...minimal, '--replace': true }, environment),
    new RegExp(`the PAT file in the current settings ${f.pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} could not be used \\(group or others may access it`));
  await chmod(f.pat, 0o600);
  const before = await readFile(f.path, 'utf8');
  for (const organization of ['http://dev.azure.com/fixture', 'https://user:secret@dev.azure.com/fixture', 'https://example.com/fixture', 'https://dev.azure.com/', 'dev.azure.com/fixture']) {
    await assert.rejects(saveSetup(f.context, f.path, { ...minimal, '--organization': organization, '--replace': true }, environment),
      error => !error.message.includes('secret'), organization);
  }
  assert.equal(await readFile(f.path, 'utf8'), before, 'A refused organization changes nothing.');
});

test('missing settings expose setup and blocked commands, without agents, tools or network calls', async t => {
  const f = await fixture(t);
  t.after(await f.setup());
  assert.deepEqual([...f.commands.keys()], ['pr-setup', ...Object.keys(COMMANDS)]);
  assert.equal(f.agents.size, 0);
  // One hook, and none of the runtime's: the one that keeps a command sent as an ordinary prompt from a model.
  assert.deepEqual(f.hooks.map(hook => hook.name), ['prompt']);
  assert.deepEqual(await f.context.tool.list(), []);
  assert.match(await f.invoke('pr-setup', '--help'), /fixture\/model[\s\S]*mode 600[\s\S]*--pat-file/);
  assert.match(await f.invoke('pr-check', 'https://example.invalid'), /SETUP REQUIRED/);
  assert.equal(f.azure.state.calls.length, 0);
  assert.deepEqual(await readdir(f.source), ['prompts']);
});

test('one of AZPR\'s commands that arrives as an ordinary prompt is stopped before a first setup too, and by the runtime\'s own hook once that is loaded', async t => {
  const f = await fixture(t);
  const cleanup = await f.setup({ noticeWaitMs: 150 });
  const NOTICE = name => `[AZPR] /${name} reached OpenCode as an ordinary prompt, not as a command, so AZPR stopped it: nothing ran and no model received it. That happens when it is sent before OpenCode has loaded its commands (opencode --prompt at startup, for example). Type /${name} again once it shows in the slash-command list.`;
  const REFUSAL = name => ({ message: `[AZPR] /${name} was sent as an ordinary prompt, not as a command; it was not passed to a model.` });
  const told = () => f.notices.map(notice => notice.text).filter(text => text.includes('reached OpenCode as an ordinary prompt'));
  // No settings yet: the commands only say that AZPR is not ready, and as text they would reach a model with the
  // PR URL and the context all the same. Every command AZPR has, whichever part registers it.
  for (const name of COMMAND_NAMES) await assert.rejects(f.prompt(`/${name} https://dev.azure.com/o/p/_git/r/pullrequest/1 focus on auth`), REFUSAL(name), name);
  assert.deepEqual(told(), COMMAND_NAMES.map(NOTICE), 'The conversation is told, in the runtime\'s own words.');
  // Anything else is the person's own prompt, as with the runtime: a question about a command, a longer name, a
  // name AZPR does not have, a command that does not begin the text, and a prompt without a text.
  for (const text of ['Hello.', 'What does /pr-review do?', '/pr-reviewer please', '/pr-unknown x', 'see /pr-review', '  /pr-comment --publish', '\n/pr-review x', '\t/pr-check', undefined, 7]) await f.prompt(text);
  assert.equal(told().length, COMMAND_NAMES.length);
  // A notice that cannot be left, or that the host does not answer for: the prompt is refused all the same, and
  // the refusal does not wait for the notice for long.
  const synthetic = f.context.session.synthetic;
  f.context.session.synthetic = async () => { throw new Error('Fixture notice unavailable'); };
  await assert.rejects(f.prompt('/pr-review x'), REFUSAL('pr-review'));
  f.context.session.synthetic = () => new Promise(() => {});
  const asked = Date.now();
  await assert.rejects(f.prompt('/pr-check'), REFUSAL('pr-check'));
  assert.ok(Date.now() - asked < 3000, 'The refusal waited for the notice only for a moment.');
  f.context.session.synthetic = synthetic;
  assert.equal(told().length, COMMAND_NAMES.length);
  // A first setup loads the runtime, whose own hook refuses such a prompt from then on: this one stands aside,
  // since which session is a private reviewer's, and what is said there, is the runtime's to judge.
  assert.match(await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`), /AZPR has loaded them/);
  assert.ok(f.hooks.filter(hook => hook.name === 'prompt').length === 2 && f.hooks[0].name === 'prompt', 'This hook was registered before the runtime\'s.');
  await assert.rejects(f.prompt('/pr-review https://dev.azure.com/o/p/_git/r/pullrequest/1'), error => error.message === REFUSAL('pr-review').message && error.refusedBy === 1);
  assert.deepEqual(told().slice(COMMAND_NAMES.length), [NOTICE('pr-review')], 'One notice, the runtime\'s.');
  await cleanup();
  assert.deepEqual([f.commands.size, f.hooks.length], [0, 0], 'Unloading takes the hook with everything else.');
  // A process that starts with settings it can use has the runtime's hook alone.
  const loaded = await f.setup();
  assert.equal(f.hooks.filter(hook => hook.name === 'prompt').length, 1);
  await assert.rejects(f.prompt('/pr-quick x'), REFUSAL('pr-quick'));
  await loaded();
  // Settings that cannot be used, also settings of 0.4.x, which this version refuses: no runtime, and the same hook.
  for (const text of ['{ "version": 3, ', JSON.stringify(legacyMinimal(f))]) {
    await writeFile(f.path, text, { mode: 0o600 });
    const unload = await f.setup({ environment: environmentOf(f) });
    assert.deepEqual([f.agents.size, f.hooks.map(hook => hook.name)], [0, ['prompt']], text);
    await assert.rejects(f.prompt('/pr-deep https://dev.azure.com/o/p/_git/r/pullrequest/1'), error => error.message === REFUSAL('pr-deep').message && error.refusedBy === 0, text);
    await unload();
  }
  // Switched off, AZPR has no command and refuses nothing.
  await writeFile(f.path, JSON.stringify({ ...minimalSettings(f), enabled: false }), { mode: 0o600 });
  const off = await f.setup();
  assert.deepEqual([f.commands.size, f.hooks.length], [0, 0]);
  await f.prompt('/pr-review x');
  await off();
  // A host without session hooks still gets setup and the commands that say what is missing.
  await rm(f.path);
  const hook = f.context.session.hook;
  delete f.context.session.hook;
  const bare = await f.setup();
  assert.deepEqual([[...f.commands.keys()], f.hooks.length], [['pr-setup', ...Object.keys(COMMANDS)], 0]);
  await bare();
  f.context.session.hook = hook;
});

test('setup writes private external settings, uses one model and loads a first setup at once', async t => {
  const f = await fixture(t);
  const cleanup = await f.setup();
  assert.match(await f.invoke('pr-setup', `--organization fixture --model fixture/model#high --pat-file "${f.pat}"`), /SETTINGS SAVED/);
  const saved = JSON.parse(await readFile(f.path, 'utf8'));
  // One model named for a first setup: two passes of /pr-review and one of /pr-quick; /pr-deep stays off.
  assert.equal(saved.version, 3);
  assert.deepEqual(saved.models, { review: { reviewers: ['fixture/model#high', 'fixture/model#high'], rater: '' },
    quick: { reviewers: ['fixture/model#high'], rater: '' }, deep: { reviewers: [], rater: '' } });
  // The file names every setting, so that each can be found and changed there.
  assert.deepEqual(withMissingSettings(saved).added, []);
  assert.equal(saved.terminalPanel, 'auto');
  assert.deepEqual(saved.afterReview, { quick: 'preview', review: 'preview', deep: 'preview' });
  assert.equal(saved.azure.pat, '');
  assert.equal(saved.azure.patFile, f.pat);
  assert.equal((await lstat(f.path)).mode & 0o777, 0o600);
  assert.equal((await lstat(join(f.root, 'private config'))).mode & 0o777, 0o700);
  // Nothing was loaded before, so the settings are read now, once: the commands are the real ones, without a restart.
  assert.ok(f.agents.has('azpr-review-reviewer'), 'The first setup loaded the runtime.');
  // A private role per pass: two for /pr-review, one for /pr-quick and none for /pr-deep, which is off.
  assert.deepEqual([...f.agents.keys()].filter(name => /-reviewer[b-d]?$/.test(name)).sort(), ['azpr-quick-reviewer', 'azpr-review-reviewer', 'azpr-review-reviewerb']);
  assert.deepEqual([...f.commands.keys()].sort(), ['pr-setup', ...Object.keys(COMMANDS)].sort());
  await assert.rejects(f.invoke('pr-review', 'a URL'), /absolute HTTPS Azure DevOps PR URL/, 'The review command itself answers.');
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR [a-f0-9]{8}\] STARTED/);
  // A second setup changes settings that are in use: it waits for a restart, as before.
  assert.match(await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}" --replace`),
    /^\[AZPR\] SETTINGS SAVED\n[\s\S]*\nTo load them, restart the OpenCode service /);
  await cleanup();
  assert.equal(f.commands.size, 0, 'Unloading removes every command, also those the first setup brought.');
  t.after(await f.setup());
  assert.ok(f.agents.has('azpr-review-reviewer'));
  assert.ok(f.agents.has('azpr-quick-reviewer'));
  assert.ok(f.hooks.some(hook => hook.name === 'model.request'), 'The original private grant and compaction guards still load.');
  assert.deepEqual(await readdir(f.source), ['prompts']);
  assert.ok(f.reports.every(report => !report.includes(FAKE_PAT)));
});

test('replacement is explicit and preserves deep, proxy, workflow and disabled intent', async t => {
  const f = await fixture(t);
  await saveSetup(f.context, f.path, f.args);
  const raw = JSON.parse(await readFile(f.path, 'utf8'));
  Object.assign(raw, { enabled: false, outputLanguage: 'zh-TW', workflow: { parallelSessions: 2 }, debug: { enabled: true, directory: 'private-debug' } });
  raw.models.deep = { reviewers: ['fixture/deep', 'fixture/deep#high', 'fixture/other'] };
  raw.azure.proxy = 'http://user:secret@example.invalid:8080';
  await writeFile(f.path, JSON.stringify(raw));
  const before = await readFile(f.path, 'utf8');
  await assert.rejects(saveSetup(f.context, f.path, f.args), /--replace/);
  assert.equal(await readFile(f.path, 'utf8'), before);
  await saveSetup(f.context, f.path, { ...f.args, '--replace': true, '--organization': 'changed' });
  const saved = JSON.parse(await readFile(f.path, 'utf8'));
  // What the file left out is added at its default; nothing that was there changes.
  assert.deepEqual(saved, { ...raw, azure: { ...raw.azure, organization: 'changed' },
    models: { ...raw.models, deep: { ...raw.models.deep, rater: '' } },
    workflow: { parallelSessions: 2, shardFiles: 25, repairAttempts: 2, stageRetries: 1, stageIdleSeconds: 600 },
    debug: { enabled: true, directory: 'private-debug', keepRuns: 20 } });
  // A replacement names the review and quick models anew, as a first setup does: the usual passes of the one
  // model. Who rates is not asked, so it stays, also a rating that was switched off; and so does /pr-deep.
  Object.assign(saved.models, { review: { reviewers: ['fixture/model', 'fixture/other', 'fixture/model'], rater: false }, quick: { reviewers: ['fixture/other', 'fixture/other'], rater: 'fixture/rater' } });
  await writeFile(f.path, JSON.stringify(saved));
  await saveSetup(f.context, f.path, { ...f.args, '--replace': true, '--organization': 'changed', '--model': 'fixture/model#high' });
  assert.deepEqual(JSON.parse(await readFile(f.path, 'utf8')), { ...saved, models: { review: { reviewers: ['fixture/model#high', 'fixture/model#high'], rater: false },
    quick: { reviewers: ['fixture/model#high'], rater: 'fixture/rater' }, deep: saved.models.deep } });
  t.after(await f.setup());
  assert.equal(f.commands.size, 0, 'enabled:false registers nothing.');
});

test('--replace saves what its other options repair: the file is validated with every option of the command applied', async t => {
  const f = await fixture(t), environment = environmentOf(f), replace = '--organization changed --model fixture/model --replace';
  t.after(await f.setup({ environment }));
  const base = withMissingSettings(minimalSettings(f)).settings;
  const proxy = { azure: { ...base.azure, proxy: 'not a proxy' } }, language = { outputLanguage: 'not a language' };
  const deep = { models: { ...base.models, deep: { reviewers: ['not a model'], rater: '' } } };
  for (const [wrong, option, label, repaired] of [
    [proxy, '--proxy none', 'Proxy', saved => assert.equal(saved.azure.proxy, '')],
    [language, '--language ja', 'Output language', saved => assert.equal(saved.outputLanguage, 'ja')],
    [deep, '--deep-model off', 'Deep models', saved => assert.deepEqual(saved.models.deep.reviewers, [])],
  ]) {
    const content = settingsText({ ...base, ...wrong });
    await writeSettingsFile(f, content);
    // Without the option that repairs it, the value stands in the way, whatever else is set.
    assert.match(await f.invoke('pr-setup', `${replace} --report full`), /^\[AZPR\] (?!SETTINGS SAVED)/, option);
    assert.equal(await readFile(f.path, 'utf8'), content, option);
    const receipt = await f.invoke('pr-setup', `${replace} ${option}`);
    assert.ok(receipt.startsWith(`[AZPR] SETTINGS SAVED\nSettings: ${f.path}\nOrganization: changed; PAT file: ${f.pat}\nChanged: ${label}\n`), receipt);
    const saved = JSON.parse(await readFile(f.path, 'utf8'));
    assert.equal(saved.azure.organization, 'changed');
    repaired(saved);
  }
  // No option makes up for a file that setup does not change, nor for a second value that is wrong.
  for (const content of ['{"version":3,', JSON.stringify({ ...base, ...proxy, version: 2 }), JSON.stringify({ ...base, ...proxy, version: 4 }), JSON.stringify({ ...base, azure: [] }),
    settingsText({ ...base, ...proxy, ...language })]) {
    await writeSettingsFile(f, content);
    assert.match(await f.invoke('pr-setup', `${replace} --proxy none`), /^\[AZPR\] (?!SETTINGS SAVED)/, content);
    assert.equal(await readFile(f.path, 'utf8'), content);
  }
  // Settings that cannot be used are refused before --model is looked up in the model catalog and the PAT file is read.
  await rm(f.path);
  await rm(f.pat);
  f.context.model.list = async () => { throw new Error('The catalog was asked.'); };
  assert.match(await f.invoke('pr-setup', `--organization "my org" --model fixture/model --pat-file "${f.pat}"`), /^\[AZPR\] azure\.organization must be /);
});

test('invalid JSON and unknown settings are never silently replaced or leaked', async t => {
  const f = await fixture(t);
  await mkdir(join(f.root, 'private config'));
  // The same faults in a file of 0.4.x (settings version 2): one that is no JSON object with unique keys is
  // repaired by hand like any other, and one with an unknown setting is refused as settings of 0.4.x, which this
  // version does not change.
  for (const [content, problem] of [['{"pat":"PRIVATE_TOKEN",}', /^\[AZPR\] settings\.json must be a JSON object without duplicate keys; repair it manually before setup\.$/],
    ['{"version":2,"version":2}', /^\[AZPR\] settings\.json must be a JSON object without duplicate keys; repair it manually before setup\.$/],
    [JSON.stringify({ version: 2, unknown: 'PRIVATE_TOKEN' }), { test: message => message === `[AZPR] ${EARLIER_SETTINGS}` }],
    ['{"version":3,"version":3}', /^\[AZPR\] settings\.json must be a JSON object without duplicate keys; repair it manually before setup\.$/],
    [JSON.stringify({ version: 3, unknown: 'PRIVATE_TOKEN' }), /^\[AZPR\] Unknown setting settings\.unknown; check for a typo\.$/]]) {
    await writeFile(f.path, content);
    await assert.rejects(saveSetup(f.context, f.path, { ...f.args, '--replace': true }), error => problem.test(error.message) && !error.message.includes('PRIVATE_TOKEN'), content);
    assert.equal(await readFile(f.path, 'utf8'), content);
  }
  t.after(await f.setup());
  assert.match(await f.invoke('pr-review'), /SETUP REQUIRED/);
  assert.equal(f.agents.size, 0);
});

test('/pr-setup with options names the setting that is wrong in the file, as the dialogs do, and none of its values', async t => {
  const f = await fixture(t), environment = environmentOf(f), secret = 'PRIVATE_VALUE';
  t.after(await f.setup({ environment }));
  const base = withMissingSettings(minimalSettings(f)).settings;
  for (const [wrong, problem] of [
    [{ shell: secret }, 'shell must be deny, ask or inherit.'],
    [{ shel: secret }, 'Unknown setting settings.shel; check for a typo.'],
    // A long name may be a pasted token: it is not named.
    [{ [secret.repeat(4)]: 'ask' }, 'Unknown setting in settings (its name is not shown because it does not look like a setting name); check for a typo.'],
    [{ workflow: { ...base.workflow, shardFiles: secret } }, 'workflow.shardFiles must be an integer from 1 to 1000.'],
    [{ models: { ...base.models, deep: { reviewers: [secret], rater: '' } } }, 'models.deep.reviewers[0]: select an actual provider/model ID from opencode models, optionally with a variant as provider/model#variant; do not use a display name or placeholder.'],
    [{ azure: { ...base.azure, pat: secret } }, 'Set either azure.pat or azure.patFile, not both: leave azure.pat empty when the PAT is in a file.'],
    [{ azure: { ...base.azure, pat: secret, patFile: '' } }, 'azure.pat must be an Azure DevOps personal access token for azure.organization (scopes: Code Read; Pull Request Threads Read & write), or leave it empty and set azure.patFile.'],
    [{ azure: { ...base.azure, proxy: `http://user:${secret}@proxy.example:8080/path` } }, 'azure.proxy must be empty or a proxy URL such as http://proxy.example.com:8080, optionally with percent-encoded credentials (http://user:password@host:port), without a path, query or fragment.'],
  ]) {
    const content = settingsText({ ...base, ...wrong });
    await writeSettingsFile(f, content);
    assert.equal(await f.invoke('pr-setup', '--language ja'), `[AZPR] ${problem}`);
    const answer = await f.rpc.handlers.save({ changes: { language: 'ja' } });
    assert.deepEqual([answer.ok, answer.problem], [false, problem]);
    assert.equal(await readFile(f.path, 'utf8'), content, problem);
  }
  // A first setup, whose settings are the options' own.
  await rm(f.path);
  assert.equal(await f.invoke('pr-setup', `--organization "${secret} org" --model fixture/model --pat-file "${f.pat}"`),
    '[AZPR] azure.organization must be your Azure DevOps organization name (the <org> in https://dev.azure.com/<org>).');
  await assert.rejects(lstat(f.path), { code: 'ENOENT' });
  assert.ok(!JSON.stringify(f.notices).includes(secret));
});

test('model availability, tool capability and variant errors leave no settings file', async t => {
  for (const models of [[], [{ providerID: 'fixture', id: 'model', enabled: false, capabilities: { tools: true } }], [{ providerID: 'fixture', id: 'model', enabled: true, capabilities: { tools: false } }]]) {
    const f = await fixture(t);
    f.context.model.list = async () => models;
    await assert.rejects(saveSetup(f.context, f.path, f.args), /unavailable|support tools/);
    await assert.rejects(lstat(f.path), { code: 'ENOENT' });
  }
  const f = await fixture(t);
  await assert.rejects(saveSetup(f.context, f.path, { ...f.args, '--model': 'fixture/model#missing' }), /variant/);
  await saveSetup(f.context, f.path, { ...f.args, '--model': 'fixture/model#default' });
  const { review, quick } = JSON.parse(await readFile(f.path, 'utf8')).models;
  assert.deepEqual([review.reviewers, quick.reviewers], [['fixture/model#default', 'fixture/model#default'], ['fixture/model#default']]);
});

test('setup refuses unsafe PAT, symlinked settings, writable directories and locks without touching targets', async t => {
  const f = await fixture(t);
  await chmod(f.pat, 0o644);
  await assert.rejects(saveSetup(f.context, f.path, f.args), /chmod 600/);
  await chmod(f.pat, 0o600);
  await mkdir(join(f.root, 'private config'));
  await symlink(f.pat, f.path);
  await assert.rejects(saveSetup(f.context, f.path, { ...f.args, '--replace': true }), /symbolic link/);
  assert.equal(await readFile(f.pat, 'utf8'), FAKE_PAT);
  await rm(f.path);
  await chmod(join(f.root, 'private config'), 0o777);
  await assert.rejects(saveSetup(f.context, f.path, f.args), /writable by other users/);
  await chmod(join(f.root, 'private config'), 0o700);
  await writeFile(`${f.path}.setup.lock`, 'existing');
  await assert.rejects(saveSetup(f.context, f.path, f.args), /Another setup is active, or its lock was left behind \(if none is running, delete settings\.json\.setup\.lock beside the settings file\)\. No settings changed\./);
  assert.equal(await readFile(`${f.path}.setup.lock`, 'utf8'), 'existing');
});

test('private reviewers and reserved command conflicts cannot use setup', async t => {
  const f = await fixture(t);
  t.after(await f.setup());
  // A session of any private role, also of the roles of 0.4.x, which the sessions of saved reviews still name.
  for (const agent of ['azpr-review-reviewer', 'azpr-quick-reviewerd', 'azpr-deep-rating', 'azpr-review-comment-plan-verified', 'azpr-review-functional', 'azpr-deep-verifier']) {
    f.context.session.get = async () => ({ data: { agent } });
    await assert.rejects(f.invoke('pr-setup', '--help'), /Private reviewers/, agent);
    await assert.rejects(f.invoke('pr-setup', ''), /Private reviewers/, agent);
  }
  f.context.session.get = async () => ({ data: { agent: 'build' } });
  assert.match(await f.invoke('pr-setup', '--help'), /^\[AZPR\] SETUP REQUIRED\n/, 'Any other session is answered.');
  const g = await fixture(t), original = { name: 'pr-setup' };
  g.commands.set('pr-setup', original);
  await assert.rejects(g.setup(), /Reserved command name conflict/);
  assert.equal(g.commands.get('pr-setup'), original);
});

// A settings file that names what /pr-setup asks for and nothing else, as a person writes one by hand or an
// earlier version left it: every setting that came later is missing from it.
const minimalSettings = f => ({ version: 3, models: { review: { reviewers: ['fixture/model', 'fixture/model'] }, quick: { reviewers: ['fixture/model'] } },
  azure: { organization: 'fixture', pat: '', patFile: f.pat } });
async function writeSettingsFile(f, text) {
  await mkdir(join(f.root, 'private config'), { recursive: true, mode: 0o700 });
  await writeFile(f.path, text, { mode: 0o600 });
}
// The same of AZPR 0.4.x (settings version 2), as 0.4.1's /pr-setup wrote it: three models for a review, one for a quick review.
const legacyMinimal = f => ({ version: 2, models: { review: { functional: 'fixture/model', risk: 'fixture/model', verifier: 'fixture/model' }, quick: { reviewer: 'fixture/model' } },
  azure: { organization: 'fixture', pat: '', patFile: f.pat } });
const checkReport = async f => {
  const before = f.reports.length;
  await f.invoke('pr-check', f.azure.prUrl());
  for (let count = 0; count < 400 && !f.reports.slice(before).some(report => /\] (READY|NOT_READY|INCOMPLETE)/.test(report)); count++) await new Promise(resolve => setTimeout(resolve, 5));
  return f.reports.slice(before).find(report => /\] (READY|NOT_READY|INCOMPLETE)/.test(report)) ?? f.reports.slice(before).join('\n');
};

test('loading AZPR writes the settings a file leaves out into it, at their defaults, and runs start as before', async t => {
  const f = await fixture(t);
  await mkdir(join(f.root, 'private config'), { mode: 0o700 });
  const raw = { ...minimalSettings(f), outputLanguage: 'zh-TW', workflow: { parallelSessions: 2 }, afterReview: { review: 'none' } };
  // As a person keeps it: their own indentation, and a mode other users can read.
  await writeFile(f.path, JSON.stringify(raw, null, 4), { mode: 0o644 });
  t.after(await f.setup());
  const text = await readFile(f.path, 'utf8'), saved = JSON.parse(text);
  assert.deepEqual(saved, withMissingSettings(raw).settings);
  assert.deepEqual(withMissingSettings(saved).added, [], 'Nothing is left out any more.');
  assert.equal(saved.terminalPanel, 'auto');
  assert.deepEqual([saved.outputLanguage, saved.workflow.parallelSessions, saved.workflow.shardFiles, saved.afterReview], ['zh-TW', 2, 25, { review: 'none', quick: 'preview', deep: 'preview' }],
    'Values that were there stay; the rest of their group is added.');
  assert.deepEqual(Object.keys(saved).slice(0, 6), ['version', 'models', 'azure', 'outputLanguage', 'workflow', 'afterReview'], 'Existing names keep their place.');
  assert.deepEqual(validateSettings(saved), validateSettings(raw), 'The completed file behaves as the file did.');
  assert.equal(text, JSON.stringify(saved, null, 2) + '\n');
  assert.equal((await lstat(f.path)).mode & 0o777, 0o600, 'The settings may hold a PAT: the new file is the owner\'s alone.');
  assert.deepEqual(await readdir(join(f.root, 'private config')), ['settings.json'], 'No lock or temporary file stays behind.');
  // The runtime read the completed file: a command is not refused over a file "changed since OpenCode loaded it".
  const report = await checkReport(f);
  assert.match(report, /\] READY/, report);
  assert.match(report, /\| Settings \| ok \| 24 setting\(s\) the settings file left out were added to it when AZPR loaded, at their defaults: models\.review\.rater, models\.deep, models\.quick\.rater, enabled, returnReport, debug, runTimeoutSeconds, shell and 16 more\. \|/);
  // What was added says how the file behaved already: the first reviewer model rates, and /pr-deep is off.
  assert.deepEqual(saved.models, { review: { reviewers: ['fixture/model', 'fixture/model'], rater: '' }, quick: { reviewers: ['fixture/model'], rater: '' }, deep: { reviewers: [], rater: '' } });
  assert.ok(f.reports.every(report => !report.includes(FAKE_PAT)));
});

test('a completed settings file is left alone: the next load writes nothing and /pr-check has no row about it', async t => {
  const f = await fixture(t);
  await saveSetup(f.context, f.path, f.args);
  const before = await readFile(f.path, 'utf8'), stamp = (await lstat(f.path)).ino;
  t.after(await f.setup());
  assert.equal(await readFile(f.path, 'utf8'), before);
  assert.equal((await lstat(f.path)).ino, stamp, 'The file was not replaced.');
  assert.deepEqual(await addMissingSettings(f.path), { added: [] });
  assert.doesNotMatch(await checkReport(f), /\| Settings \|/);
});

test('a settings file that is off, unusable or not safely replaceable is never rewritten', async t => {
  const f = await fixture(t);
  // Disabled: AZPR does nothing, also not to the file.
  const disabled = JSON.stringify({ ...minimalSettings(f), enabled: false });
  await writeSettingsFile(f, disabled);
  await (await f.setup())();
  assert.equal(await readFile(f.path, 'utf8'), disabled);
  // Not usable: the person repairs it; nothing is added around the problem. Nor to settings of another
  // version, whatever they lack: those of 0.4.x (version 2) this version neither reads nor changes.
  for (const broken of [JSON.stringify({ ...minimalSettings(f), shel: 'ask' }), '{"version": 3, "version": 3}', 'not JSON',
    JSON.stringify({ ...minimalSettings(f), models: { review: { reviewers: 'fixture/model' } } }), JSON.stringify({ ...minimalSettings(f), version: 4 }),
    JSON.stringify(legacyMinimal(f)), JSON.stringify({ ...legacyMinimal(f), shel: 'ask' }), JSON.stringify({ ...legacyMinimal(f), enabled: false }), '{"version": 2, "version": 2}']) {
    await writeFile(f.path, broken);
    await (await f.setup())();
    assert.equal(await readFile(f.path, 'utf8'), broken);
    assert.deepEqual(await addMissingSettings(f.path), { added: [] }, 'Called by itself it changes no such file either.');
    assert.equal(await readFile(f.path, 'utf8'), broken);
  }
  assert.deepEqual(await addMissingSettings(join(f.root, 'private config', 'absent.json')), { added: [] }, 'A file that is not there is not created.');
  // A symbolic link is never replaced by a regular file; the runtime reads through it as before, and /pr-check says what is missing.
  const real = join(f.root, 'dotfiles.json'), minimal = JSON.stringify(minimalSettings(f));
  await writeFile(real, minimal, { mode: 0o600 });
  await rm(f.path);
  await symlink(real, f.path);
  t.after(await f.setup());
  assert.equal(await readFile(real, 'utf8'), minimal);
  assert.ok((await lstat(f.path)).isSymbolicLink());
  const report = await checkReport(f);
  assert.match(report, /\] READY/, report);
  assert.match(report, /\| Settings \| WARNING \| 21 setting\(s\) are not in the settings file and could not be added to it: Setup refuses a symbolic link for settings\.json\. Their defaults apply: models\.review\.rater, models\.deep, models\.quick\.rater, enabled and 17 more\. \|/);
});

test('a settings file another writer holds: the load waits for it, then uses the file as it is', async t => {
  const f = await fixture(t);
  const minimal = JSON.stringify(minimalSettings(f));
  await writeSettingsFile(f, minimal);
  // A lock that stays (a setup that was killed): nothing is written, and the reason names no value.
  await writeFile(`${f.path}.setup.lock`, '');
  const started = Date.now();
  const held = await addMissingSettings(f.path, { waitMs: 150, pauseMs: 20 });
  assert.ok(Date.now() - started >= 150, 'It waited for the other writer.');
  assert.equal(held.added.length, 0);
  // What it lacks, by name: who rates, the modes that are off, and every setting /pr-setup does not ask for.
  assert.deepEqual(held.missing, ['models.review.rater', 'models.deep', 'models.quick.rater', 'enabled', 'returnReport', 'debug', 'outputLanguage', 'runTimeoutSeconds', 'shell', 'progressNotices',
    'deletePrivateSessions', 'terminalPanel', 'performanceMetrics', 'afterReview', 'azure.concurrency', 'azure.callTimeoutSeconds', 'azure.archiveMegabytes', 'azure.proxy', 'azure.caFile', 'azure.verifyTls', 'workflow']);
  assert.equal(held.problem, 'Another setup is active, or its lock was left behind (if none is running, delete settings.json.setup.lock beside the settings file). No settings changed.');
  assert.equal(await readFile(f.path, 'utf8'), minimal);
  // A lock left behind long ago has no writer to wait for: the load goes on at once.
  const longAgo = new Date(Date.now() - 120000);
  await utimes(`${f.path}.setup.lock`, longAgo, longAgo);
  const startedOld = Date.now();
  const old = await addMissingSettings(f.path, { waitMs: 5000, pauseMs: 20 });
  assert.ok(Date.now() - startedOld < 2000, 'Nothing waits for a lock that no one will release.');
  assert.deepEqual([old.added.length, old.missing.length, old.problem], [0, held.missing.length, held.problem]);
  assert.equal(await readFile(f.path, 'utf8'), minimal);
  await writeFile(`${f.path}.setup.lock`, '');
  // A lock that goes away: the file is completed after it.
  setTimeout(() => rm(`${f.path}.setup.lock`), 60);
  const after = await addMissingSettings(f.path, { waitMs: 3000, pauseMs: 20 });
  assert.equal(after.added.length, held.missing.length);
  assert.deepEqual(withMissingSettings(JSON.parse(await readFile(f.path, 'utf8'))).added, []);
  // A directory other users can write to is no place to replace a file in.
  await writeFile(f.path, minimal, { mode: 0o600 });
  await chmod(join(f.root, 'private config'), 0o777);
  const unsafe = await addMissingSettings(f.path);
  assert.equal(unsafe.problem, 'The settings directory must be a directory owned by you, not a symbolic link or writable by other users.');
  assert.equal(await readFile(f.path, 'utf8'), minimal);
  await chmod(join(f.root, 'private config'), 0o700);
  // A file with a second name elsewhere is not replaced either.
  await link(f.path, join(f.root, 'second name'));
  assert.match((await addMissingSettings(f.path)).problem, /^Setup requires a regular settings file owned by you, without hard links\.$/);
  assert.equal(await readFile(f.path, 'utf8'), minimal);
});

test('what a person saves while the settings file is being completed is kept', async t => {
  const f = await fixture(t);
  const minimal = minimalSettings(f);
  await writeSettingsFile(f, JSON.stringify(minimal));
  // The setup lock keeps AZPR's own writers apart, not an editor: this one saves after the completed text
  // was prepared and before it takes the file's place.
  let saves = 0;
  const edited = JSON.stringify({ ...minimal, terminalPanel: 'manual', outputLanguage: 'ja' });
  const result = await addMissingSettings(f.path, { pauseMs: 5, prepared: async () => { if (saves++ === 0) await writeFile(f.path, edited); } });
  const saved = JSON.parse(await readFile(f.path, 'utf8'));
  assert.deepEqual([saved.terminalPanel, saved.outputLanguage], ['manual', 'ja'], 'The person\'s values were not replaced by the defaults.');
  assert.deepEqual(saved, withMissingSettings(JSON.parse(edited)).settings, 'The saved file was then completed in its turn.');
  assert.equal(saves, 2, 'One attempt gave way to the save, the next one completed the saved file.');
  assert.ok(result.added.length > 0 && !result.added.includes('terminalPanel') && !result.added.includes('outputLanguage'));
  assert.deepEqual(await readdir(join(f.root, 'private config')), ['settings.json']);
  // A save on every attempt: the completion gives up after its wait and leaves the last save as it is.
  await writeFile(f.path, JSON.stringify(minimal), { mode: 0o600 });
  let count = 0;
  const busy = await addMissingSettings(f.path, { waitMs: 100, pauseMs: 10, prepared: () => writeFile(f.path, JSON.stringify({ ...minimal, outputLanguage: `x${count++ % 2 ? 'a' : 'b'}` })) });
  assert.equal(busy.added.length, 0);
  assert.equal(busy.problem, 'Settings changed during setup; retry after reviewing the file.');
  assert.match(JSON.parse(await readFile(f.path, 'utf8')).outputLanguage, /^x[ab]$/, 'The file is the editor\'s last save.');
  assert.deepEqual(await readdir(join(f.root, 'private config')), ['settings.json']);
});

test('a settings file switched off while AZPR loads is not rewritten', async t => {
  const f = await fixture(t);
  const disabled = JSON.stringify({ ...minimalSettings(f), enabled: false });
  await writeSettingsFile(f, disabled);
  assert.deepEqual(await addMissingSettings(f.path), { added: [] }, 'Called for a disabled file, the completion writes nothing.');
  assert.equal(await readFile(f.path, 'utf8'), disabled);
  // Enabled when the load looked at it, switched off before the completion could write.
  await writeFile(f.path, JSON.stringify(minimalSettings(f)), { mode: 0o600 });
  let done = false;
  const result = await addMissingSettings(f.path, { pauseMs: 5, prepared: async () => { if (!done) { done = true; await writeFile(f.path, disabled); } } });
  assert.deepEqual(result, { added: [] });
  assert.equal(await readFile(f.path, 'utf8'), disabled, 'The file its user switched off stays as they saved it.');
});

test('settings that are switched off between setup\'s read and the runtime\'s read load no runtime', async t => {
  const f = await fixture(t), usable = minimalSettings(f), list = f.context.command.list;
  await writeSettingsFile(f, JSON.stringify(usable));
  // Setup asks for the host's commands after its own look at the settings and before the runtime reads them.
  f.context.command.list = async () => {
    await writeFile(f.path, JSON.stringify({ ...usable, enabled: false }), { mode: 0o600 });
    return list();
  };
  t.after(await f.setup());
  assert.deepEqual([[...f.commands.keys()], f.agents.size, f.hooks.length, (await f.context.tool.list()).length], [['pr-setup'], 0, 0, 0]);
});

test('a load that stopped waiting for another writer accepts the completed file later; a person\'s change still blocks', async t => {
  const f = await fixture(t);
  const minimal = JSON.stringify(minimalSettings(f));
  await writeSettingsFile(f, minimal);
  // Another load holds the lock while this one loads: it reads the file as it is.
  await writeFile(`${f.path}.setup.lock`, '');
  t.after(await f.setup({ settingsWaitMs: 60 }));
  assert.equal(await readFile(f.path, 'utf8'), minimal);
  const waiting = await checkReport(f);
  assert.match(waiting, /\] READY/, waiting);
  assert.match(waiting, /\| Settings \| WARNING \| 21 setting\(s\) are not in the settings file and could not be added to it: Another setup is active, or its lock was left behind \(if none is running, delete settings\.json\.setup\.lock beside the settings file\)\. No settings changed\. Their defaults apply: models\.review\.rater, models\.deep and 19 more\. \|/);
  // The other load finishes: the file now has the same settings with their defaults written in.
  await writeFile(f.path, settingsText(withMissingSettings(JSON.parse(minimal)).settings), { mode: 0o600 });
  await rm(`${f.path}.setup.lock`);
  assert.equal((await f.rpc.handlers.status({})).state, 'ready', 'Setup says what the preflight will: defaults another load wrote in are no change.');
  const completed = await checkReport(f);
  assert.match(completed, /\] READY/, 'The completed file is the loaded settings: commands are not refused over it.');
  assert.doesNotMatch(completed, /\| Settings \|/, 'Nothing is missing any more, so nothing is warned about.');
  assert.match(await checkReport(f), /\] READY/, 'And it stays accepted.');
  // A value someone changed is still a changed file.
  const edited = JSON.parse(await readFile(f.path, 'utf8'));
  edited.outputLanguage = 'ja';
  await writeFile(f.path, settingsText(edited));
  assert.match(await checkReport(f), /settings\.json changed since OpenCode loaded it\. Restart the OpenCode service/);
  assert.equal((await f.rpc.handlers.status({})).state, 'restart');
  // So is a completed file that also carries another value.
  const g = await fixture(t);
  await writeSettingsFile(g, minimal.replace(f.pat, g.pat));
  await writeFile(`${g.path}.setup.lock`, '');
  t.after(await g.setup({ settingsWaitMs: 60 }));
  await writeFile(g.path, settingsText({ ...withMissingSettings(minimalSettings(g)).settings, shell: 'ask' }), { mode: 0o600 });
  assert.match(await checkReport(g), /settings\.json changed since OpenCode loaded it\. Restart the OpenCode service/, 'Defaults written in are accepted, a changed value with them is not.');
});

test('loads that happen at the same time complete the settings file once and all read the same text', async t => {
  const f = await fixture(t);
  await mkdir(join(f.root, 'private config'), { mode: 0o700 });
  const minimal = JSON.stringify(minimalSettings(f));
  // Many rounds: a load may open the file just before another one replaces it, and must then read the new file
  // instead of reporting that the settings file is not a regular one.
  for (let round = 0; round < 25; round++) {
    await writeFile(f.path, minimal, { mode: 0o600 });
    // Each reads the file right after its own attempt, as the runtime does.
    const loads = await Promise.all(Array.from({ length: 16 }, async () => {
      const result = await addMissingSettings(f.path, { pauseMs: 2 });
      return { result, text: await readFile(f.path, 'utf8') };
    }));
    const final = await readFile(f.path, 'utf8');
    assert.deepEqual(withMissingSettings(JSON.parse(final)).added, []);
    assert.equal(loads.filter(load => load.result.added.length).length, 1, 'One of them wrote the file.');
    assert.deepEqual(loads.map(load => load.result.problem).filter(Boolean), [], 'None reports a problem for a file another load completed.');
    assert.ok(loads.every(load => load.text === final), 'None read the file before it was complete, so none finds it changed later.');
    assert.deepEqual(await readdir(join(f.root, 'private config')), ['settings.json']);
    assert.equal(SETTING_DEFAULTS.terminalPanel, JSON.parse(final).terminalPanel);
  }
});

test('legacy installed configuration loads where it is, without being moved or rewritten, and changes still block new runs', async t => {
  const f = await fixture(t);
  f.context.options = {};
  const legacy = join(f.source, 'settings.json');
  await saveSetup(f.context, legacy, f.args);
  const before = await readFile(legacy, 'utf8');
  t.after(await f.setup());
  assert.equal(await readFile(legacy, 'utf8'), before);
  await writeFile(legacy, before + '\n');
  assert.match(await checkReport(f), /settings\.json changed since OpenCode loaded it\. Restart the OpenCode service/);
  assert.equal(f.azure.state.calls.length, 0);
});

test('SETUP REQUIRED and /pr-setup --help name the problem, never a setting value or the PAT', async t => {
  const f = await fixture(t);
  const shown = async () => {
    const cleanup = await f.setup();
    try { return [await f.invoke('pr-review', f.azure.prUrl()), await f.invoke('pr-setup', '--help')]; } finally { await cleanup(); }
  };
  const [blocked, help] = await shown();
  assert.match(blocked, /^\[AZPR\] SETUP REQUIRED\nNo review or Azure request was started\. Settings at .+ cannot be used: there is no settings file yet\. Run \/pr-setup \(in the terminal UI it asks in dialogs; --help shows the options\)/);
  assert.match(help, /^\[AZPR\] SETUP REQUIRED\nSettings: .+\nProblem when OpenCode loaded AZPR: there is no settings file yet\.\n\nIn OpenCode's terminal UI, \/pr-setup alone asks [^\n]+\n\n1\. /);
  await saveSetup(f.context, f.path, f.args);
  const valid = JSON.parse(await readFile(f.path, 'utf8'));
  const cases = [
    ['{"azure":{"pat":"PRIVATE_TOKEN_0123456789abcdef",}', /settings\.json must be a JSON object without duplicate keys; repair it manually before setup\./],
    [JSON.stringify({ ...valid, afterReview: { review: 'PRIVATE_VALUE' } }), /afterReview\.review must be none, preview or publish\./],
    // A list of models: an entry is named by its place, never shown; so is a list that is none, too long or empty, and a rater.
    [JSON.stringify({ ...valid, models: { review: { reviewers: ['fixture/model', 'PRIVATE_VALUE'] } } }), /models\.review\.reviewers\[1\]: select an actual provider\/model ID/],
    [JSON.stringify({ ...valid, models: { review: { reviewers: 'PRIVATE_VALUE' } } }), /models\.review\.reviewers must be a list of models, one per review pass \(1 to 4\)\./],
    [JSON.stringify({ ...valid, models: { review: { reviewers: Array(5).fill('PRIVATE_VALUE') } } }), /models\.review\.reviewers takes at most 4 models, one per review pass\./],
    [JSON.stringify({ ...valid, models: { review: { reviewers: [] } } }), /models\.review\.reviewers needs at least one model: \/pr-review runs one pass per entry\./],
    [JSON.stringify({ ...valid, models: { ...valid.models, deep: { reviewers: {}, rater: 'PRIVATE_VALUE' } } }), /models\.deep\.reviewers must be a list of models, one per review pass \(1 to 4; an empty list leaves the mode off\)\./],
    [JSON.stringify({ ...valid, models: { ...valid.models, deep: { reviewers: ['fixture/model'], rater: 'PRIVATE_VALUE' } } }), /models\.deep\.rater: select an actual provider\/model ID/],
    [JSON.stringify({ ...valid, models: { ...valid.models, quick: { reviewers: [], rater: ['PRIVATE_VALUE'] } } }), /models\.quick\.rater must be "" \(the first reviewer model rates\), a provider\/model ID, or false \(no severity rating\)\./],
    // The model roles of 0.4.x under this version's number are settings it does not know.
    [JSON.stringify({ ...valid, models: { review: { functional: 'PRIVATE_VALUE', risk: 'fixture/model', verifier: 'fixture/model' } } }), /Unknown setting models\.review\.functional; check for a typo\./],
    [JSON.stringify({ ...valid, workflow: { shardFindings: 15 } }), /Unknown setting workflow\.shardFindings; check for a typo\./],
    [JSON.stringify({ ...valid, version: 4 }), /settings\.version must be 3\. Use the settings example of this version; older layouts are not supported\./],
    [JSON.stringify({ ...valid, azure: { ...valid.azure, pat: 'PRIVATE_TOKEN_0123456789abcdef' } }), /Set either azure\.pat or azure\.patFile, not both/],
    [JSON.stringify({ ...valid, azure: { ...valid.azure, PRIVATE_TOKEN_0123456789abcdefghijklmnopqrstuvwxyz: '' } }), /Unknown setting in azure \(its name is not shown/],
  ];
  for (const [content, problem] of cases) {
    await writeFile(f.path, content);
    for (const text of await shown()) {
      assert.match(text, problem, content);
      assert.doesNotMatch(text, /PRIVATE_|fixture-pat/, 'No setting value or PAT is shown.');
    }
  }
  // Settings of 0.4.x, also with a value pasted into a model slot: the one message, and nothing of the file. With
  // a fault as well, the message is the same: the file is not read any further.
  await writeFile(f.path, JSON.stringify({ ...legacyMinimal(f), models: { review: { functional: 'fixture/model', risk: 'fixture/model#high', verifier: 'PRIVATE_VALUE' }, quick: { reviewer: 'fixture/model' } } }));
  const [refused, guide] = await shown();
  assert.equal(refused, `[AZPR] SETUP REQUIRED\nNo review or Azure request was started. Settings at ${f.path} cannot be used: ${EARLIER_SETTINGS} Run /pr-setup (in the terminal UI it asks in dialogs; --help shows the options); repair an existing settings file if necessary, then restart the OpenCode service (in a terminal: opencode service restart; if you run opencode serve yourself, restart that process).`);
  assert.ok(guide.startsWith(`[AZPR] SETUP REQUIRED\nSettings: ${f.path}\nProblem when OpenCode loaded AZPR: ${EARLIER_SETTINGS}\n\nIn OpenCode's terminal UI, /pr-setup alone asks `), guide);
  assert.doesNotMatch(guide, /SETTINGS UPDATE|--migrate/);
  for (const text of [refused, guide]) assert.doesNotMatch(text, /PRIVATE_|fixture-pat/, 'No setting value or PAT is shown.');
  await writeFile(f.path, JSON.stringify({ ...legacyMinimal(f), afterReview: { review: 'PRIVATE_VALUE' }, azure: { ...legacyMinimal(f).azure, PRIVATE_TOKEN_0123456789abcdefghijklmnopqrstuvwxyz: '' } }));
  assert.deepEqual(await shown(), [refused, guide]);
  await writeFile(f.path, JSON.stringify(valid));
  await chmod(f.pat, 0o644);
  for (const text of await shown()) assert.match(text, /azure\.patFile could not be used \(group or others may access it; run chmod 600 on it\)\./);
  await chmod(f.pat, 0o600);
  await chmod(f.path, 0o000);
  try { for (const text of await shown()) assert.match(text, /the settings file could not be read \(EACCES\)\./); }
  finally { await chmod(f.path, 0o600); }
  const cleanup = await f.setup();
  t.after(cleanup);
  assert.match(await f.invoke('pr-setup', '--help'), /^\[AZPR\] SETUP\nSettings: .+\n\nIn OpenCode's terminal UI, [^\n]+\n\n1\. /, 'Usable settings show no problem.');
  assert.ok(f.reports.every(report => !report.includes(FAKE_PAT)));
});

// ------------------------------------------------------------------ setup from the terminal UI's dialogs
const HOSTED = [{ id: 'fixture/model', name: 'Fixture Model', provider: 'Fixture AI', variants: ['high'] }];
// A certificate that belongs to no key anyone holds: made for these tests, its key was deleted.
const TEST_CA = `-----BEGIN CERTIFICATE-----
MIIBjTCCATOgAwIBAgIUODGvBy+MpkOsObO39fORDml1VdgwCgYIKoZIzj0EAwIw
HDEaMBgGA1UEAwwRQVpQUiB1bml0IHRlc3QgQ0EwHhcNMjYxMTE3MTk1MjQ2WhcN
MzYxMTE0MTk1MjQ2WjAcMRowGAYDVQQDDBFBWlBSIHVuaXQgdGVzdCBDQTBZMBMG
ByqGSM49AgEGCCqGSM49AwEHA0IABAbmktp+Rt3shLcM6VQnBFDSgjW3xYP2O0Vi
AzBLbuaBZB64TgE9rcyyqCAi+E2+Oqcx/YbT1DvFo+nROYCBWWijUzBRMB0GA1Ud
DgQWBBTauFprFSMPKqz2NKw/2FRTuadAyjAfBgNVHSMEGDAWgBTauFprFSMPKqz2
NKw/2FRTuadAyjAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0gAMEUCIFdB
lTeL05iydRA8gQYVf/8vUwzX82xWWS2B7vM7itkUAiEAkpqQTIAAqSaRUYRx7QzA
GsMfpygTU5EC3V1Enrw+Nes=
-----END CERTIFICATE-----
`;
const NEW_TOKEN = 'another-valid-token-0123456789abcdefghijklmnop';
/**
 * The terminal part's setup against this fixture's server part: dialogs answer from a list, everything shown is kept.
 * An answer that is a function is called when its dialog opens, and what it returns is the answer.
 */
function dialogs(f, answers) {
  const shown = [], toasts = [];
  const queue = [...answers];
  const next = (kind, options) => {
    shown.push({ kind, ...options });
    if (!queue.length) throw new Error(`No answer was scripted for the ${kind} "${options.title}".`);
    const answer = queue.shift();
    return typeof answer === 'function' ? answer(options) : answer;
  };
  const setup = createSetup({ call: (method, input) => f.rpc.handlers[method](input),
    dialog: { prompt: async options => next('prompt', options), select: async options => next('select', options), confirm: async options => next('confirm', options), alert: async options => { shown.push({ kind: 'alert', ...options }); } },
    secret: async options => next('secret', options), toast: options => toasts.push(options), models: async () => HOSTED });
  return { setup, shown, toasts, left: () => queue.length, said: () => JSON.stringify([shown, toasts]) };
}
const environmentOf = f => ({ HOME: join(f.root, 'home'), XDG_CONFIG_HOME: join(f.root, 'xdg') });
const mode = async path => (await lstat(path)).mode & 0o777;
const rowsOf = status => Object.fromEntries(status.rows.map(row => [row.id, row]));

test('the dialogs and the server part set AZPR up together: the token is checked, files are owner-only, and AZPR is loaded at once', async t => {
  // The token file is named for its organization: the default PAT file is the same for every settings file a person has.
  const f = await fixture(t), environment = environmentOf(f), tokenFile = join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-fixture');
  t.after(await f.setup({ environment }));
  assert.equal(f.rpc.definition, SETUP_RPC);
  const before = await f.rpc.handlers.status({});
  assert.deepEqual([before.version, before.state, before.problem, before.editable, before.settingsFile, before.organization], [1, 'required', 'there is no settings file yet.', true, f.path, '']);
  assert.deepEqual(before.rows.map(row => `${row.group}/${row.id}/${row.kind}`), ['Azure DevOps/organization/text', 'Azure DevOps/token/secret', 'Azure DevOps/proxy/text', 'Azure DevOps/caFile/text',
    'Models/reviewModel/model', 'Models/quickModel/model', 'Models/deepModel/model', 'Reviews/language/choice', 'Reviews/afterReview/choice', 'Reviews/report/choice', 'Reviews/progress/choice',
    'Terminal UI/panel/choice', 'Diagnostics/debug/choice']);
  assert.deepEqual([rowsOf(before).token.saved, rowsOf(before).token.value, rowsOf(before).reviewModel.value, rowsOf(before).language.value, rowsOf(before).afterReview.value], [false, 'not set', 'not set', 'en', 'preview']);
  // A mode's models are a list: no entry yet, how many passes one model named alone becomes, and how many there may be.
  assert.deepEqual(['reviewModel', 'quickModel', 'deepModel'].map(id => { const { label, value, current, entries, usual, most } = rowsOf(before)[id]; return [label, value, current, entries, usual, most]; }),
    [['Review models', 'not set', '', [], 2, 4], ['Quick models', 'off', '', [], 1, 4], ['Deep models', 'off', '', [], 2, 4]]);
  assert.deepEqual(before.rows.filter(row => row.entries !== undefined || row.usual !== undefined || row.most !== undefined).map(row => row.id), ['reviewModel', 'quickModel', 'deepModel'], 'Only they are lists.');
  // A row offers exactly the values its setting accepts, and only posting without a preview is confirmed.
  const offered = id => rowsOf(before)[id].choices.map(choice => choice.value).sort();
  assert.deepEqual([offered('afterReview'), offered('panel'), offered('report'), offered('progress'), offered('debug')], [[...AFTER_REVIEW].sort(), [...TERMINAL_PANEL].sort(), ['full', 'receipt'], ['off', 'on'], ['off', 'on']]);
  assert.deepEqual(before.rows.flatMap(row => (row.choices ?? []).filter(choice => choice.confirm).map(choice => `${row.id}=${choice.value}`)), ['afterReview=publish']);
  assert.ok(!before.rows.some(row => /shell|verifyTls|tls/i.test(row.id)), 'What weakens a review\'s isolation is not offered.');

  const d = dialogs(f, ['https://dev.azure.com/fixture/project/_git/repo/pullrequest/1', '', FAKE_PAT, 'fixture/model', '', true]);
  await d.setup.open();
  assert.equal(d.left(), 0);
  assert.deepEqual(d.shown.map(item => `${item.kind}: ${item.title}`), ['prompt: Azure DevOps organization', 'prompt: Proxy for Azure DevOps (optional)', 'secret: Personal access token',
    'select: Model for /pr-review', 'select: Variant of fixture/model', 'confirm: Save AZPR\'s settings?', 'alert: AZPR is set up']);
  assert.match(d.shown[2].description, /^Create one at https:\/\/dev\.azure\.com\/fixture\/_usersSettings\/tokens with the scopes Code \(Read\) and Pull Request Threads \(Read & write\)\./);
  assert.match(d.shown.at(-1).message, /^Check access to a pull request, then review it:\n\n\/pr-check <PR URL>/, 'The first setup was loaded: no restart is asked for.');
  // One request asked Azure DevOps whether the token works, before anything was written.
  assert.deepEqual(f.azure.state.calls.map(call => [call.route, call.path, call.query]), [['access', '/fixture/_apis/git/pullrequests', { $top: '1', 'api-version': '7.1' }]]);

  const saved = JSON.parse(await readFile(f.path, 'utf8'));
  assert.deepEqual(saved.azure, { organization: 'fixture', pat: '', patFile: tokenFile, concurrency: 6, callTimeoutSeconds: 120, archiveMegabytes: 100, proxy: '', caFile: '', verifyTls: true });
  // One model was asked for, and what the dialog said it would become is what was written: two passes of
  // /pr-review and one of /pr-quick, in a new file of this version; /pr-deep is off.
  assert.match(d.shown.find(item => item.kind === 'confirm').message, /\nModel: fixture\/model \(two passes of \/pr-review, one of \/pr-quick\)\n/);
  assert.equal(saved.version, 3);
  assert.deepEqual(saved.models, { review: { reviewers: ['fixture/model', 'fixture/model'], rater: '' }, quick: { reviewers: ['fixture/model'], rater: '' }, deep: { reviewers: [], rater: '' } });
  assert.deepEqual(withMissingSettings(saved).added, [], 'The file names every setting.');
  assert.equal(await readFile(tokenFile, 'utf8'), FAKE_PAT, 'The token file holds the token alone.');
  assert.deepEqual([await mode(tokenFile), await mode(f.path), await mode(join(environment.XDG_CONFIG_HOME, 'azpr')), await mode(join(f.root, 'private config'))], [0o600, 0o600, 0o700, 0o700]);
  assert.deepEqual((await readdir(join(environment.XDG_CONFIG_HOME, 'azpr'))), ['pat-fixture'], 'No temporary file is left beside the token.');

  // Nothing was loaded before, so the settings are in use now: the review commands are the real ones.
  assert.ok(f.agents.has('azpr-review-reviewer'));
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR [a-f0-9]{8}\] STARTED/);
  const after = await f.rpc.handlers.status({});
  // A row has room for a few words: each model without its provider, with its number of passes. A dialog starts from the list as text.
  assert.deepEqual([after.state, after.problem, after.organization, rowsOf(after).token.saved, rowsOf(after).token.value, rowsOf(after).reviewModel.value, rowsOf(after).quickModel.value, rowsOf(after).deepModel.value],
    ['ready', '', 'fixture', true, 'saved', 'model ×2', 'model', 'off']);
  assert.deepEqual(['reviewModel', 'quickModel', 'deepModel'].map(id => [rowsOf(after)[id].current, rowsOf(after)[id].entries]),
    [['fixture/model*2', ['fixture/model', 'fixture/model']], ['fixture/model*1', ['fixture/model']], ['', []]]);
  assert.ok(rowsOf(after).token.description.endsWith(` The saved token is in ${tokenFile}.`), 'The token\'s dialog says where the saved token is.');
  assert.match(after.settingsFileShown, /^…\/private config\/settings\.json$/);
  // What the list says beside a row whose name does not: what each model is used for, and what makes a deep model one.
  assert.equal(after.settingsReference, 'the README\'s section "All settings and defaults" (https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2#all-settings-and-defaults)');
  assert.deepEqual([rowsOf(after).reviewModel.hint, rowsOf(after).quickModel.hint, rowsOf(after).deepModel.hint], ['for /pr-review', 'for /pr-quick', 'for /pr-deep'], 'Short: the list shows it between a name and a value.');
  assert.deepEqual([rowsOf(after).deepModel.title, rowsOf(after).deepModel.prompt, rowsOf(after).deepModel.variantPrompt], ['Model for /pr-deep', 'Stronger than the review model, or a higher variant', 'A higher variant reasons longer']);
  assert.deepEqual([rowsOf(after).organization.hint, rowsOf(after).reviewModel.prompt, rowsOf(after).reviewModel.variantPrompt, rowsOf(after).language.hint], [undefined, undefined, undefined, undefined]);
  for (const text of [d.said(), JSON.stringify(f.notices), JSON.stringify(after), await readFile(f.path, 'utf8')]) assert.ok(!text.includes(FAKE_PAT), 'The token is in the token file and nowhere else.');
});

test('the default PAT file is no saved token unless settings name it: the dialogs ask for a token, which gets a file of its own', async t => {
  const f = await fixture(t), environment = environmentOf(f), handMade = join(environment.XDG_CONFIG_HOME, 'azpr', 'pat'), tokenFile = join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-fixture');
  // Made by hand before any settings existed, as the quickstart for setup with options has it.
  await mkdir(join(environment.XDG_CONFIG_HOME, 'azpr'), { recursive: true, mode: 0o700 });
  await writeFile(handMade, NEW_TOKEN, { mode: 0o600 });
  t.after(await f.setup({ environment }));
  // No settings name it, so it is no saved token of theirs: every settings file a person has may use that file.
  const before = rowsOf(await f.rpc.handlers.status({})).token;
  assert.deepEqual([before.saved, before.value], [false, 'not set']);
  assert.ok(!before.description.includes(handMade));
  assert.deepEqual(await f.rpc.handlers.check({ organization: 'fixture' }), { ok: false, fix: 'token', problem: 'No token is saved for an organization yet.' });
  assert.equal(f.azure.state.calls.length, 0, 'The token in the file was sent nowhere.');
  const d = dialogs(f, ['fixture', '', FAKE_PAT, 'fixture/model', '', true]);
  await d.setup.open();
  assert.equal(d.left(), 0);
  const asked = d.shown.find(item => item.kind === 'secret');
  assert.ok(asked.optional === false && !/Leave it empty/.test(asked.description), 'Keeping a saved token is not offered.');
  assert.deepEqual([await readFile(tokenFile, 'utf8'), await mode(tokenFile), JSON.parse(await readFile(f.path, 'utf8')).azure.patFile], [FAKE_PAT, 0o600, tokenFile]);
  assert.equal(await readFile(handMade, 'utf8'), NEW_TOKEN, 'The file a person made is left as it is: another settings file may name it.');
  assert.deepEqual([rowsOf(await f.rpc.handlers.status({})).token.saved, rowsOf(await f.rpc.handlers.status({})).token.value], [true, 'saved']);
});

test('settings files that share the directory of the default PAT file get a token file each, named for their organization', async t => {
  // Two settings files of one person (plugin options name them), for two organizations; both first setups run.
  const f = await fixture(t), environment = environmentOf(f);
  const g = await fixture(t);
  t.after(await f.setup({ environment }));
  t.after(await g.setup({ environment }));
  const first = await f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT });
  const second = await g.rpc.handlers.save({ changes: { organization: 'elsewhere', model: 'fixture/model' }, token: NEW_TOKEN });
  assert.deepEqual([first.ok, second.ok], [true, true]);
  const named = async fixture => { const { organization, patFile } = JSON.parse(await readFile(fixture.path, 'utf8')).azure; return [organization, patFile, await readFile(patFile, 'utf8')]; };
  assert.deepEqual(await named(f), ['fixture', join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-fixture'), FAKE_PAT], 'The second setup did not write the first one\'s token file.');
  assert.deepEqual(await named(g), ['elsewhere', join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-elsewhere'), NEW_TOKEN]);
  assert.deepEqual(await f.rpc.handlers.check({ organization: 'fixture' }), { ok: true, organization: 'fixture' }, 'Each still sends its own token to its own organization.');
  assert.deepEqual((await readdir(join(environment.XDG_CONFIG_HOME, 'azpr'))).sort(), ['pat-elsewhere', 'pat-fixture']);

  // A name is no proof of whose file it is. Settings for "fixture" that a person pointed at a file called pat-other:
  const theirs = join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-other');
  await writeFile(theirs, FAKE_PAT, { mode: 0o600 });
  const k = await fixture(t);
  await saveSetup(k.context, k.path, parseSetupArguments(`--organization fixture --model fixture/model --pat-file "${theirs}"`), environment);
  // A first setup for the organization "other" makes a file that did not exist, and leaves that one alone.
  const m = await fixture(t);
  t.after(await m.setup({ environment }));
  assert.equal((await m.rpc.handlers.save({ changes: { organization: 'other', model: 'fixture/model' }, token: NEW_TOKEN })).ok, true);
  assert.deepEqual(await named(m), ['other', join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-other-2'), NEW_TOKEN]);
  assert.deepEqual(await named(k), ['fixture', theirs, FAKE_PAT], 'The file other settings name was not written.');
});

/** Run `work` while a file whose path `matches` cannot be removed: its result, and how often that was tried. */
async function withFailingUnlink(t, matches, work) {
  let failed = 0;
  const restore = replaced(t, fsPromises, 'unlink', unlink => async path => {
    if (matches(String(path))) { failed++; throw Object.assign(new Error('EIO: i/o error, unlink'), { code: 'EIO' }); }
    return unlink(path);
  });
  try { return { result: await work(), failed }; } finally { restore(); }
}

test('settings that were written stay written when the cleanup after them fails: the token they name is not taken away', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  t.after(await f.setup({ environment }));
  // The temporary file of the settings cannot be removed any more once the settings are in place.
  const { result, failed } = await withFailingUnlink(t, path => /settings\.json\.[0-9a-f-]+\.tmp$/.test(path),
    () => f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT }));
  assert.equal(failed, 1, 'The cleanup failed after the settings were in place.');
  assert.deepEqual([result.ok, result.status.state], [true, 'ready'], 'What was written is reported as written.');
  const { organization, patFile } = JSON.parse(await readFile(f.path, 'utf8')).azure;
  assert.deepEqual([organization, await readFile(patFile, 'utf8')], ['fixture', FAKE_PAT], 'The token the settings name is where they say.');
  assert.ok(f.agents.has('azpr-review-reviewer'));
});

test('a token that was replaced stays reported as replaced when the cleanup after it fails', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  await saveSetup(f.context, f.path, f.args);
  t.after(await f.setup({ environment }));
  // The temporary file of the token cannot be removed (or looked for) any more once the token is in place.
  const { result, failed } = await withFailingUnlink(t, path => path.startsWith(`${f.pat}.`) && path.endsWith('.tmp'),
    () => f.rpc.handlers.save({ token: NEW_TOKEN, organization: 'fixture', changes: { language: 'ja' } }));
  assert.equal(failed, 1);
  assert.deepEqual([result.ok, result.status.state], [true, 'restart'], 'The token was replaced and the settings were written: that is what is reported.');
  assert.deepEqual([await readFile(f.pat, 'utf8'), JSON.parse(await readFile(f.path, 'utf8')).outputLanguage], [NEW_TOKEN, 'ja']);
});

test('two first setups for one organization get a file each, and one that fails takes only its own away', async t => {
  const a = await fixture(t), environment = environmentOf(a), directory = join(environment.XDG_CONFIG_HOME, 'azpr');
  const b = await fixture(t);
  let other;
  // While the first has made its token file and is about to write its settings, the second saves (its settings
  // file is another one, and so is its lock); then the first one's settings file turns out to have changed.
  t.after(await a.setup({ environment, settingsPrepared: async () => {
    other = await b.rpc.handlers.save({ changes: { organization: 'shared', model: 'fixture/model' }, token: NEW_TOKEN });
    await writeFile(a.path, '{}', { mode: 0o600 });
  } }));
  t.after(await b.setup({ environment }));
  const mine = await a.rpc.handlers.save({ changes: { organization: 'shared', model: 'fixture/model' }, token: FAKE_PAT });
  assert.deepEqual(mine, { ok: false, fix: '', problem: 'Settings changed during setup; retry after reviewing the file.' });
  assert.equal(other.ok, true);
  const { organization, patFile } = JSON.parse(await readFile(b.path, 'utf8')).azure;
  assert.deepEqual([organization, patFile, await readFile(patFile, 'utf8')], ['shared', join(directory, 'pat-shared-2'), NEW_TOKEN], 'The second setup\'s token is where its settings say.');
  assert.deepEqual(await readdir(directory), ['pat-shared-2'], 'The first took away the file it had made, and nothing else.');
});

test('a token file that settings name for no organization, or the default PAT file, is never written: the token gets a file of its own', async t => {
  // Settings that name a token file but no organization, as a person may have left them: in this version's
  // layout, and in that of 0.4.x, which this version refuses: such a file takes neither a token nor an
  // organization, nothing is written for it, and no token is sent for it.
  for (const version of [3, 2]) {
    const f = await fixture(t), environment = environmentOf(f);
    await writeSettingsFile(f, JSON.stringify({ version, azure: { patFile: f.pat } }));
    t.after(await f.setup({ environment }));
    if (version === 2) {
      const refused = await f.rpc.handlers.status({});
      assert.deepEqual([refused.state, refused.editable, refused.fileProblem, rowsOf(refused).token.saved, rowsOf(refused).token.bound], ['required', false, EARLIER_SETTINGS, false, false]);
      for (const input of [{ changes: { organization: 'fixture', model: 'fixture/model' }, token: NEW_TOKEN }, { changes: { organization: 'fixture', model: 'fixture/model' } }, { token: NEW_TOKEN, organization: 'fixture' }]) {
        assert.deepEqual(await f.rpc.handlers.save(input), { ok: false, problem: EARLIER_SETTINGS }, JSON.stringify(Object.keys(input)));
      }
      for (const input of [{ organization: 'fixture' }, { organization: 'fixture', token: NEW_TOKEN }]) assert.deepEqual(await f.rpc.handlers.check(input), { ok: false, fix: '', problem: EARLIER_SETTINGS });
      // The dialogs say that the file needs repair, and ask nothing.
      const d = dialogs(f, []);
      await d.setup.open();
      assert.deepEqual(d.shown.map(item => [item.kind, item.title]), [['alert', 'AZPR\'s settings file needs repair']]);
      assert.deepEqual([await readFile(f.path, 'utf8'), await readFile(f.pat, 'utf8'), f.azure.state.calls.length, f.agents.size], [JSON.stringify({ version, azure: { patFile: f.pat } }), FAKE_PAT, 0, 0]);
      await assert.rejects(lstat(join(f.root, 'pat-fixture')), { code: 'ENOENT' }, 'And no token file was made.');
      continue;
    }
    const start = await readFile(f.path, 'utf8');
    const first = await f.rpc.handlers.status({});
    assert.deepEqual([first.state, first.editable, Object.hasOwn(first, 'migration')], ['required', true, false], `version ${version}`);
    const row = rowsOf(first).token;
    assert.deepEqual([row.saved, row.value], [false, 'saved without an organization']);
    assert.ok(row.description.endsWith(` The token in ${f.pat} was saved without an organization and is not used; the token you enter gets a file of its own.`));
    // Naming an organization does not make that token the organization's: it needs one of its own, saved with it.
    assert.deepEqual([row.bound, await f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' } })],
      [true, { ok: false, problem: 'The token these settings name was saved without an organization. An organization needs a token of its own: enter it together with the organization.' }]);
    assert.deepEqual(await f.rpc.handlers.check({ organization: 'fixture' }), { ok: false, fix: 'token', problem: 'No token is saved for an organization yet.' });
    assert.equal(f.azure.state.calls.length, 0);
    assert.equal(await readFile(f.path, 'utf8'), start, 'Nothing was saved.');
    await assert.rejects(lstat(join(f.root, 'pat-fixture')), { code: 'ENOENT' }, 'And no token file was made.');
    f.azure.state.pat = NEW_TOKEN;
    const d = dialogs(f, ['fixture', '', NEW_TOKEN, 'fixture/model', '', true]);
    await d.setup.open();
    assert.equal(d.left(), 0);
    assert.equal(await readFile(f.pat, 'utf8'), FAKE_PAT, 'What the dialog said is what happened: that file was not written.');
    const written = JSON.parse(await readFile(f.path, 'utf8')), saved = written.azure;
    assert.deepEqual([saved.patFile, await readFile(saved.patFile, 'utf8'), await mode(saved.patFile)], [join(f.root, 'pat-fixture'), NEW_TOKEN, 0o600]);
    assert.match(d.shown.at(-1).message, /\/pr-setup shows and changes these settings\.$/, 'No earlier token of these settings is left behind: nothing more is said.');
    // The first setup completed the file, and it is in use.
    assert.deepEqual([written.version, written.models.review.reviewers, written.models.quick.reviewers, f.agents.has('azpr-review-reviewer')], [3, ['fixture/model', 'fixture/model'], ['fixture/model'], true], `version ${version}`);
  }

  // Settings as setup with options leaves them: they name the default PAT file, which every settings file may use.
  const g = await fixture(t), shared = environmentOf(g), common = join(shared.XDG_CONFIG_HOME, 'azpr', 'pat');
  await mkdir(join(shared.XDG_CONFIG_HOME, 'azpr'), { recursive: true, mode: 0o700 });
  await writeFile(common, FAKE_PAT, { mode: 0o600 });
  await saveSetup(g.context, g.path, parseSetupArguments('--organization fixture --model fixture/model'), shared);
  assert.equal(JSON.parse(await readFile(g.path, 'utf8')).azure.patFile, common);
  t.after(await g.setup({ environment: shared }));
  const rotated = await g.rpc.handlers.save({ token: NEW_TOKEN, organization: 'fixture' });
  assert.deepEqual([rotated.ok, rotated.note], [true, `The earlier token is still in ${common}. Delete that file if you no longer need it.`]);
  const now = JSON.parse(await readFile(g.path, 'utf8')).azure;
  assert.deepEqual([now.patFile, await readFile(now.patFile, 'utf8'), await readFile(common, 'utf8')], [join(shared.XDG_CONFIG_HOME, 'azpr', 'pat-fixture'), NEW_TOKEN, FAKE_PAT]);
  // From then on the file is these settings' own for this organization: the next token replaces it.
  const again = await g.rpc.handlers.save({ token: `${NEW_TOKEN}3`, organization: 'fixture' });
  assert.deepEqual([again.ok, again.note, await readFile(now.patFile, 'utf8'), JSON.parse(await readFile(g.path, 'utf8')).azure.patFile], [true, undefined, `${NEW_TOKEN}3`, now.patFile]);
});

test('a settings file removed while AZPR runs: setup starts again, and what it saves waits for a restart', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  await saveSetup(f.context, f.path, f.args);
  t.after(await f.setup({ environment }));
  assert.equal((await f.rpc.handlers.status({})).state, 'ready');
  await rm(f.path);
  const gone = await f.rpc.handlers.status({});
  assert.deepEqual([gone.state, gone.problem, gone.editable, gone.organization], ['required', '', true, '']);
  const d = dialogs(f, ['fixture', '', FAKE_PAT, 'fixture/model', '', true]);
  await d.setup.open();
  assert.equal(d.left(), 0);
  assert.equal(d.shown.at(-1).message, 'The settings are saved.\n\nRestart the OpenCode service (opencode service restart), then run /pr-check <PR URL>.');
  assert.equal((await f.rpc.handlers.status({})).state, 'restart', 'The runtime keeps the settings it read.');
});

test('a saved token is kept only with the saved way to Azure DevOps: a proxy typed in a first setup asks for the token', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  // Settings that name an organization and a token file but no model: setup is required, and a token is saved.
  await writeSettingsFile(f, JSON.stringify({ version: 3, azure: { organization: 'fixture', pat: '', patFile: f.pat } }));
  t.after(await f.setup({ environment }));
  const before = await f.rpc.handlers.status({});
  assert.deepEqual([before.state, rowsOf(before).token.saved], ['required', true]);
  const d = dialogs(f, ['fixture', 'http://proxy.example:8080', '', '', FAKE_PAT, 'fixture/model', '', true]);
  await d.setup.open();
  assert.equal(d.left(), 0);
  assert.deepEqual(d.shown.filter(item => item.kind === 'secret').map(item => [item.optional, item.problem]), [[true, ''],
    [true, 'The saved token is checked only through the saved proxy and with the saved CA certificate file. Enter the token to check it with the ones given here.']]);
  assert.equal(f.azure.state.calls.length, 1, 'Only the token that was entered was sent, through the proxy that was entered with it.');
  assert.equal(JSON.parse(await readFile(f.path, 'utf8')).azure.proxy, 'http://proxy.example:8080');
  assert.ok(f.agents.has('azpr-review-reviewer'), 'This save made the settings usable: they are loaded.');
});

test('the access check tells a refused token, an unknown organization and a network that needs a proxy or a CA file apart, and asks once', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  let network = 'direct';
  const seen = [];
  const fetch = (url, init) => {
    seen.push({ url: String(url), proxy: init.proxy, ca: init.tls?.ca?.length });
    const refuse = code => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code } }));
    if (network === 'refused') return refuse('ECONNREFUSED');
    if (network === 'certificate') return refuse('SELF_SIGNED_CERT_IN_CHAIN');
    if (network === 'proxy-login') return Promise.resolve(new Response('', { status: 407 }));
    if (network === 'gateway') return Promise.resolve(new Response('<html>blocked</html>', { status: 403, headers: { 'content-type': 'text/html' } }));
    if (network === 'busy') return Promise.resolve(new Response(azureError(503, 'ServiceUnavailableException', 'Busy.').body, { status: 503, headers: { 'content-type': 'application/json', ...AZURE_HEADERS } }));
    if (network === 'forbidden') return Promise.resolve(new Response(azureError(403, 'GitNeedsPermissionException', 'TF401019').body, { status: 403, headers: { 'content-type': 'application/json', ...AZURE_HEADERS } }));
    return f.azure.fetch(url, init);
  };
  t.after(await f.setup({ environment, fetch }));
  const check = input => f.rpc.handlers.check(input);
  assert.deepEqual(await check({ organization: 'fixture', token: FAKE_PAT }), { ok: true, organization: 'fixture' });
  assert.deepEqual(await check({ organization: 'https://dev.azure.com/fixture/project', token: `  ${FAKE_PAT}\n` }), { ok: true, organization: 'fixture' }, 'A URL names the organization, and blanks around a pasted token are not part of it.');
  assert.deepEqual(await check({ organization: 'fixture', token: NEW_TOKEN }),
    { ok: false, fix: 'token', problem: 'Azure DevOps did not accept this token for the organization "fixture" (HTTP 203). It may be mistyped or expired, or belong to another organization.' });
  assert.deepEqual(await check({ organization: 'elsewhere', token: FAKE_PAT }), { ok: false, fix: 'organization', problem: 'Azure DevOps knows no organization named "elsewhere" (HTTP 404).' });
  assert.deepEqual(await check({ organization: 'fixture', token: 'short' }), { ok: false, fix: 'token', problem: 'That is not one token of 20 to 1024 printable characters.' });
  // What setup takes as a token is what it can replace later: a token with quotes around it, or other signs in it, is refused.
  const sentBefore = f.azure.state.calls.length;
  for (const token of [`"${FAKE_PAT}"`, `'${FAKE_PAT}'`, `${FAKE_PAT}.signature`, `Bearer:${FAKE_PAT}`, `PAT=${FAKE_PAT}`]) {
    const refused = await check({ organization: 'fixture', token });
    assert.deepEqual(refused, { ok: false, fix: 'token', problem: 'That is not an Azure DevOps token: it has characters other than letters, digits, "-" and "_" (quotes around it, perhaps).' });
    assert.deepEqual(await f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token }),
      { ok: false, problem: 'The token is not an Azure DevOps token: it has characters other than letters, digits, "-" and "_" (quotes around it, perhaps).' });
  }
  assert.equal(f.azure.state.calls.length, sentBefore, 'Nothing was sent for them, and nothing saved.');
  await assert.rejects(lstat(f.path), { code: 'ENOENT' });
  assert.deepEqual(await check({ organization: 'not a name', token: FAKE_PAT }), { ok: false, fix: '', problem: 'Use your Azure DevOps organization name (the <org> in https://dev.azure.com/<org>), or the URL of one of its pull requests.' });
  assert.deepEqual(await check({ organization: 'fixture' }), { ok: false, fix: 'token', problem: 'No token is saved for an organization yet.' });
  const asked = seen.length;
  for (const [situation, expected] of [
    ['refused', { fix: 'proxy', problem: 'Azure DevOps could not be reached (ECONNREFUSED). This network may need a proxy.' }],
    ['certificate', { fix: 'caFile', problem: 'The TLS certificate of the connection was not accepted (SELF_SIGNED_CERT_IN_CHAIN). A proxy that inspects HTTPS needs its root CA certificate.' }],
    ['proxy-login', { fix: 'proxy', problem: 'The proxy asks for a user name and password (HTTP 407).' }],
    ['gateway', { fix: 'proxy', problem: 'A proxy or gateway answered instead of Azure DevOps (HTTP 403).' }],
    ['busy', { fix: '', problem: 'Azure DevOps answered with an error (HTTP 503). Try again in a moment.' }],
    ['forbidden', { fix: 'token', problem: 'Azure DevOps accepted the token but did not let it list pull requests (HTTP 403). It needs the scopes Code (Read) and Pull Request Threads (Read & write).' }],
  ]) {
    network = situation;
    assert.deepEqual(await check({ organization: 'fixture', token: FAKE_PAT }), { ok: false, ...expected }, situation);
  }
  assert.equal(seen.length, asked + 6, 'A person is waiting: every check is one request, also where a read would be tried again.');
  // The proxy and the CA file that were just entered are the ones used, and a proxy's password is in no answer.
  network = 'refused';
  const through = await check({ organization: 'fixture', token: FAKE_PAT, proxy: 'http://user:pw-secret@proxy.example:8080' });
  assert.deepEqual(through, { ok: false, fix: 'proxy', problem: 'Azure DevOps could not be reached (ECONNREFUSED). Check the proxy http://proxy.example:8080 (with credentials).' });
  assert.equal(seen.at(-1).proxy, 'http://user:pw-secret@proxy.example:8080');
  assert.deepEqual(await check({ organization: 'fixture', token: FAKE_PAT, proxy: 'proxy.example:8080' }),
    { ok: false, fix: '', problem: 'azure.proxy must be empty or a proxy URL such as http://proxy.example.com:8080, optionally with percent-encoded credentials (http://user:password@host:port), without a path, query or fragment.' });
  assert.deepEqual(await check({ organization: 'fixture', token: FAKE_PAT, caFile: join(f.root, 'missing.pem') }), { ok: false, fix: '', problem: 'azure.caFile could not be read (ENOENT).' });
  // What is given is text. Anything else is refused before anything is asked, not read as an answer that is empty or absent.
  network = 'direct';
  const before = seen.length;
  for (const input of [{ organization: null, token: FAKE_PAT }, { organization: 'fixture', token: 7 }, { organization: 'fixture', token: [FAKE_PAT] },
    { organization: 'fixture', token: FAKE_PAT, proxy: false }, { organization: 'fixture', token: FAKE_PAT, caFile: { path: 'x' } }]) {
    assert.deepEqual(await check(input), { ok: false, fix: '', problem: 'Setup takes each answer as text.' }, JSON.stringify(input));
  }
  assert.equal(seen.length, before, 'Nothing was sent for them.');
  assert.ok(!JSON.stringify(f.notices).includes(FAKE_PAT) && f.notices.length === 0, 'A check tells the conversation nothing.');
});

test('answers are checked without being saved; a saved proxy\'s user name and password never leave the server part', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  t.after(await f.setup({ environment }));
  const { validate, save, status } = f.rpc.handlers;
  assert.deepEqual(await validate({ changes: { organization: 'https://fixture.visualstudio.com/DefaultCollection/project' } }), { ok: true, values: { organization: 'fixture' }, shown: { organization: 'fixture' } });
  assert.deepEqual(await validate({ changes: { proxy: ' none ' } }), { ok: true, values: { proxy: '' }, shown: { proxy: 'none' } });
  // A proxy's user name and password are in no answer, also not those of a proxy that was just typed: nothing
  // comes back for it but how it may be shown, and the dialog keeps what was typed.
  assert.deepEqual(await validate({ changes: { proxy: 'http://user:pw-secret@proxy.example:8080' } }),
    { ok: true, values: {}, shown: { proxy: 'http://proxy.example:8080 (with credentials)' } });
  assert.deepEqual(await validate({ changes: { organization: 'fixture', proxy: ' http://user:pw-secret@proxy.example:8080 ' } }),
    { ok: true, values: { organization: 'fixture' }, shown: { organization: 'fixture', proxy: 'http://proxy.example:8080 (with credentials)' } });
  assert.deepEqual(await validate({ changes: { proxy: ' http://proxy.example:8080 ' } }), { ok: true, values: { proxy: 'http://proxy.example:8080' }, shown: { proxy: 'http://proxy.example:8080' } });
  for (const [changes, problem] of [
    [{ organization: 'https://example.com/fixture' }, /^Only dev\.azure\.com and <organization>\.visualstudio\.com URLs name an organization\.$/],
    [{ organization: '' }, /^Use your Azure DevOps organization name/],
    [{ proxy: 'socks5://proxy.example:1080' }, /^azure\.proxy must be empty or a proxy URL/],
    [{ caFile: 'relative.pem' }, /^The CA certificate file must be an absolute path\.$/],
    [{ caFile: f.pat }, /^azure\.caFile contains no PEM certificate/],
    [{ caFile: '/dev/zero' }, /^azure\.caFile could not be read \(not a regular file\)\.$/],
    [{ caFile: f.root }, /^azure\.caFile could not be read \(not a regular file\)\.$/],
    [{ model: 'Fixture Model' }, /^The model: select an actual provider\/model ID/],
    [{ model: 'fixture/absent' }, /^The selected model is unavailable in OpenCode\./],
    [{ model: 'fixture/model#persistent' }, /^AZPR cannot use the variant persistent: /],
    [{ language: 'Traditional Chinese' }, /^outputLanguage must be a language tag/],
    [{ afterReview: 'always' }, /^After a review must be one of: preview, none, publish\.$/],
    [{ shell: 'inherit' }, /^Setup does not know one of the settings it was given\.$/],
    [{ token: FAKE_PAT }, /^Setup does not know one of the settings it was given\.$/],
    [{ __proto__: null, constructor: 'x' }, /^Setup does not know one of the settings it was given\.$/],
  ]) {
    const result = await validate({ changes });
    assert.equal(result.ok, false, JSON.stringify(changes));
    assert.match(result.problem, problem, JSON.stringify(changes));
    assert.ok(!Object.values(changes).some(value => value && result.problem.includes(value)), 'A refused answer is not quoted.');
  }
  assert.deepEqual(await validate({}), { ok: false, fix: '', problem: 'Setup was given no settings to change.' });
  // An answer is text. Anything else is refused, not read as an empty answer (which would clear a proxy).
  for (const answer of [0, null, true, ['http://proxy.example:8080'], { url: 'x' }]) {
    assert.deepEqual(await validate({ changes: { proxy: answer } }), { ok: false, fix: '', problem: 'Setup takes each setting as text.' });
  }
  for (const input of [null, 'changes', 7, [], { changes: [] }, { changes: 'proxy' }]) assert.equal((await validate(input)).ok, false);
  await assert.rejects(lstat(f.path), { code: 'ENOENT' }, 'Checking answers writes nothing.');

  // With a proxy that has a password saved, the dialog starts with the proxy alone; left as it is, it stands for the saved one.
  assert.equal((await save({ changes: { organization: 'fixture', model: 'fixture/model', proxy: 'http://user:pw-secret@proxy.example:8080' }, token: FAKE_PAT })).ok, true);
  const row = rowsOf(await status({})).proxy;
  assert.deepEqual([row.value, row.current], ['http://proxy.example:8080 (with credentials)', 'http://proxy.example:8080']);
  assert.match(row.description, /The saved proxy has a user name and password, which are not shown: leave the URL as it is to keep them\.$/);
  assert.deepEqual(await validate({ changes: { proxy: 'http://proxy.example:8080' } }), { ok: true, values: { proxy: 'http://proxy.example:8080' }, shown: { proxy: 'http://proxy.example:8080 (with credentials)' } });
  assert.equal((await save({ changes: { proxy: 'http://proxy.example:8080' } })).ok, true);
  assert.equal(JSON.parse(await readFile(f.path, 'utf8')).azure.proxy, 'http://user:pw-secret@proxy.example:8080', 'Unchanged in the dialog: the saved proxy with its password stays.');
  assert.equal((await save({ changes: { proxy: 'http://other.example:3128' } })).ok, true);
  assert.equal(JSON.parse(await readFile(f.path, 'utf8')).azure.proxy, 'http://other.example:3128');
  assert.ok(!JSON.stringify([await status({}), await validate({ changes: { proxy: 'http://other.example:3128' } })]).includes('pw-secret'));
});

test('one setting is saved at a time from the list; settings in use wait for a restart, and say so', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  await saveSetup(f.context, f.path, f.args);
  const initial = await readFile(f.path, 'utf8');
  t.after(await f.setup({ environment }));
  const { save, status } = f.rpc.handlers;
  assert.equal((await status({})).state, 'ready');
  // Choosing the value a setting already has writes nothing, and nothing waits for a restart.
  const unchanged = await save({ changes: { language: 'en', afterReview: 'preview' } });
  assert.deepEqual([unchanged.ok, unchanged.status.state, await readFile(f.path, 'utf8')], [true, 'ready', initial]);
  const value = async id => rowsOf(await status({}))[id].value;
  for (const [changes, id, shown, read] of [
    [{ language: 'zh-TW' }, 'language', 'zh-TW', raw => raw.outputLanguage],
    [{ afterReview: 'none' }, 'afterReview', 'none', raw => raw.afterReview],
    [{ report: 'full' }, 'report', 'full', raw => raw.returnReport],
    [{ progress: 'off' }, 'progress', 'off', raw => raw.progressNotices],
    [{ panel: 'manual' }, 'panel', 'manual', raw => raw.terminalPanel],
    [{ debug: 'on' }, 'debug', 'on', raw => raw.debug],
    // A mode's models: one model named alone is that mode's usual number of passes, and `off` leaves /pr-quick or /pr-deep off.
    [{ deepModel: 'fixture/model#high' }, 'deepModel', 'model#high ×2', raw => raw.models.deep],
    [{ quickModel: 'off' }, 'quickModel', 'off', raw => raw.models.quick],
    [{ reviewModel: 'fixture/model#high' }, 'reviewModel', 'model#high ×2', raw => raw.models.review],
  ]) {
    const result = await save({ changes });
    assert.equal(result.ok, true, JSON.stringify(changes));
    assert.equal(result.status.state, 'restart', 'The runtime read the settings once; what is saved now waits for a restart.');
    assert.equal(await value(id), shown);
    assert.ok(read(JSON.parse(await readFile(f.path, 'utf8'))) !== undefined);
  }
  const saved = JSON.parse(await readFile(f.path, 'utf8'));
  assert.deepEqual([saved.outputLanguage, saved.afterReview, saved.returnReport, saved.progressNotices, saved.terminalPanel, saved.debug],
    ['zh-TW', { review: 'none', deep: 'none', quick: 'none' }, 'full', false, 'manual', { enabled: true, directory: '', keepRuns: 20 }]);
  assert.deepEqual(saved.models, { review: { reviewers: ['fixture/model#high', 'fixture/model#high'], rater: '' },
    deep: { reviewers: ['fixture/model#high', 'fixture/model#high'], rater: '' }, quick: { reviewers: [], rater: '' } });
  // Everything setup does not ask for is as it was, and the file is still owner-only and complete.
  const untouched = ({ models, outputLanguage, afterReview, returnReport, progressNotices, terminalPanel, debug, ...rest }) => rest;
  assert.deepEqual(untouched(saved), untouched(JSON.parse(initial)));
  assert.equal(await mode(f.path), 0o600);
  // The runtime still has the settings it read: it refuses new runs until the restart, as for any changed file.
  assert.match(await checkReport(f), /settings\.json changed since OpenCode loaded it\. Restart the OpenCode service/);
  // A value that differs between the modes is shown as that; a list of several models as its models in their order.
  await writeFile(f.path, JSON.stringify({ ...saved, afterReview: { quick: 'none', review: 'preview', deep: 'publish' }, models: { ...saved.models, review: { reviewers: ['fixture/model', 'fixture/model#high', 'fixture/model#high', 'fixture/model'] } } }));
  assert.deepEqual([await value('afterReview'), await value('reviewModel')], ['differs by mode', 'model + model#high ×2 + model'], 'The list has room for a few words; the file has each value.');
  assert.deepEqual([rowsOf(await status({})).afterReview.current, rowsOf(await status({})).reviewModel.current], ['', 'fixture/model*1,fixture/model#high*2,fixture/model*1'], 'A dialog starts from no choice, or from the list as it is.');
  // Passes are counted by the whole reference: two providers' models of one name are two models, shown with their providers.
  await writeFile(f.path, JSON.stringify({ ...saved, models: { ...saved.models, review: { reviewers: ['first/opus', 'second/opus', 'second/opus', 'fixture/model'] } } }));
  assert.equal(await value('reviewModel'), 'first/opus + second/opus ×2 + model');
  const refused = await save({ changes: { language: 'no such language' } });
  assert.deepEqual([refused.ok, refused.problem], [false, 'outputLanguage must be a language tag such as en, zh-TW, zh-CN, or ja (not a language name or instruction).']);
});

test('a mode\'s models are given as text: a model alone is the mode\'s usual passes, MODEL*N that many, and commas a list of at most four passes', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  // Two models that can review, one of them with variants, and two that cannot.
  f.context.model.list = async () => ({ data: [{ providerID: 'fixture', id: 'model', enabled: true, capabilities: { tools: true }, variants: [{ id: 'high' }, { id: 'persistent' }] },
    { providerID: 'fixture', id: 'other', enabled: true, capabilities: { tools: true } },
    { providerID: 'fixture', id: 'chat', enabled: true, capabilities: { tools: false } }, { providerID: 'fixture', id: 'retired', enabled: false, capabilities: { tools: true } }] });
  await saveSetup(f.context, f.path, f.args);
  // A rating that is switched off, and one that another model does: a list of models says nothing about who rates.
  const start = JSON.parse(await readFile(f.path, 'utf8'));
  Object.assign(start.models, { review: { ...start.models.review, rater: false }, deep: { reviewers: [], rater: 'fixture/other' } });
  await writeFile(f.path, settingsText(start), { mode: 0o600 });
  const initial = await readFile(f.path, 'utf8');
  t.after(await f.setup({ environment }));
  const { validate, save, status } = f.rpc.handlers;
  const A = 'fixture/model', B = 'fixture/other';
  // What an answer becomes: the list as text again, with every model's number of passes, and the few words a row shows; or what is wrong with it.
  const read = async (id, answer) => { const result = await validate({ changes: { [id]: answer } }); return result.ok ? [result.values[id], result.shown[id]] : result.problem; };
  for (const [id, answer, list, shown] of [
    // One model named alone: the usual number of passes of its mode.
    ['reviewModel', A, `${A}*2`, 'model ×2'], ['deepModel', A, `${A}*2`, 'model ×2'], ['quickModel', A, `${A}*1`, 'model'],
    ['reviewModel', `${A}#high`, `${A}#high*2`, 'model#high ×2'], ['quickModel', ` ${B} `, `${B}*1`, 'other'], ['deepModel', `${A}#default`, `${A}#default*2`, 'model#default ×2'],
    // With a number: that many passes, also exactly one where two are usual.
    ['reviewModel', `${A}*1`, `${A}*1`, 'model'], ['reviewModel', `${A}*3`, `${A}*3`, 'model ×3'], ['reviewModel', `${A}*4`, `${A}*4`, 'model ×4'], ['reviewModel', ` ${A} * 2 `, `${A}*2`, 'model ×2'],
    ['quickModel', `${A}*2`, `${A}*2`, 'model ×2'], ['deepModel', `${A}#high*1`, `${A}#high*1`, 'model#high'],
    // Several entries: one pass each unless a number says more, in the order of the passes; a model may come back later.
    ['reviewModel', `${A},${B}`, `${A}*1,${B}*1`, 'model + other'], ['reviewModel', `${A}*2,${B}`, `${A}*2,${B}*1`, 'model ×2 + other'],
    ['reviewModel', `${B}, ${A}*2 ,${B}`, `${B}*1,${A}*2,${B}*1`, 'other + model ×2 + other'], ['reviewModel', `${A},${A}`, `${A}*2`, 'model ×2'],
    ['quickModel', `${A},${A}#high,${A}`, `${A}*1,${A}#high*1,${A}*1`, 'model + model#high + model'], ['deepModel', `${A}*2,${B}*2`, `${A}*2,${B}*2`, 'model ×2 + other ×2'],
    ['deepModel', `${B},${A},${B},${A}`, `${B}*1,${A}*1,${B}*1,${A}*1`, 'other + model + other + model'],
    // /pr-quick and /pr-deep may be off: by either word, in any letters, or by an empty answer.
    ...['off', 'none', ' OFF ', 'None', '', '  '].flatMap(answer => [['quickModel', answer, '', 'off'], ['deepModel', answer, '', 'off']]),
  ]) assert.deepEqual(await read(id, answer), [list, shown], `${id}: ${JSON.stringify(answer)}`);
  const NO_MODEL = ': select an actual provider/model ID from opencode models, optionally with a variant as provider/model#variant; do not use a display name or placeholder.';
  const NO_COUNT = ': after the star comes the number of passes, 1 to 4.';
  const PERSISTENT = 'OpenCode then writes messages of its own into a review session, which AZPR does not accept there. Choose another variant.';
  for (const [id, answer, problem] of [
    // /pr-review cannot be off: it needs a model.
    ['reviewModel', 'off', `The model${NO_MODEL}`], ['reviewModel', 'none', `The model${NO_MODEL}`], ['reviewModel', '', `The model${NO_MODEL}`],
    // At most four passes in all, however they are written.
    ['reviewModel', `${A}*5`, 'Review models take at most 4 passes in all.'], ['reviewModel', `${A}*10`, 'Review models take at most 4 passes in all.'],
    ['quickModel', `${A}*3,${B}*2`, 'Quick models take at most 4 passes in all.'], ['deepModel', `${A},${B},${A},${B},${A}`, 'Deep models take at most 4 passes in all.'],
    // A number of passes is a number from 1; what is wrong in a list is said by the entry's place.
    ...['*0', '*', '*two', '*1.5', '*-1', '*100', '*1 2'].map(count => ['reviewModel', `${A}${count}`, `The model${NO_COUNT}`]),
    ['deepModel', `${A},${B}*0`, `Entry 2${NO_COUNT}`], ['quickModel', `${A}*x,${B}`, `Entry 1${NO_COUNT}`],
    // What is no model ID: a display name, a placeholder, an entry left empty, a list separated by blanks, a second star.
    ['reviewModel', 'Fixture Model', `The model${NO_MODEL}`], ['reviewModel', 'REPLACE_PROVIDER/REPLACE_MODEL', `The model${NO_MODEL}`], ['reviewModel', `${A} ${B}`, `The model${NO_MODEL}`],
    ['reviewModel', `${A}**2`, `The model${NO_MODEL}`], ['reviewModel', '*2', `The model${NO_MODEL}`], ['quickModel', `off,${A}`, `Entry 1${NO_MODEL}`],
    ['reviewModel', `${A},Fixture Model`, `Entry 2${NO_MODEL}`], ['reviewModel', `${A},`, `Entry 2${NO_MODEL}`], ['reviewModel', `,${A}`, `Entry 1${NO_MODEL}`], ['deepModel', `${A},,${B}`, `Entry 2${NO_MODEL}`],
    // A model OpenCode does not offer, offers without tools, or without that variant; in a list, which model it is.
    ['reviewModel', 'fixture/absent', 'The selected model is unavailable in OpenCode. Choose an enabled ID from opencode models.'],
    ['quickModel', 'fixture/retired*2', 'The selected model is unavailable in OpenCode. Choose an enabled ID from opencode models.'],
    ['deepModel', 'fixture/chat', 'The selected model must support tools.'], ['reviewModel', `${A}#missing`, 'The selected model does not offer that variant.'], ['reviewModel', `${B}#high*2`, 'The selected model does not offer that variant.'],
    // The place is that of the model's first entry, counted over the passes: a repeated model takes a place of its own.
    ['reviewModel', `${A},fixture/absent`, 'The selected model is unavailable in OpenCode (entry 2 of the list). Choose an enabled ID from opencode models.'],
    ['reviewModel', `fixture/absent,${A}`, 'The selected model is unavailable in OpenCode (entry 1 of the list). Choose an enabled ID from opencode models.'],
    ['reviewModel', `${A},${A},fixture/absent`, 'The selected model is unavailable in OpenCode (entry 3 of the list). Choose an enabled ID from opencode models.'],
    ['quickModel', `${A}*2,fixture/chat`, 'The selected model must support tools (entry 3 of the list).'], ['deepModel', `${B},${A}#missing`, 'The selected model does not offer that variant (entry 2 of the list).'],
    // A variant that no private session can run with, whatever model it is named for.
    ['reviewModel', `${A}#persistent`, `AZPR cannot use the variant persistent: ${PERSISTENT}`], ['deepModel', `${B},${A}#persistent`, `AZPR cannot use the variant persistent (entry 2 of the list): ${PERSISTENT}`],
    ['quickModel', 'fixture/absent#persistent', `AZPR cannot use the variant persistent: ${PERSISTENT}`],
  ]) {
    assert.equal(await read(id, answer), problem, `${id}: ${JSON.stringify(answer)}`);
  }
  assert.equal(await readFile(f.path, 'utf8'), initial, 'Checking answers writes nothing.');
  // Nor does a save that names a variant no session can run with, from the dialog or by an option, whatever else it brings.
  const token = await readFile(f.pat, 'utf8'), refused = `AZPR cannot use the variant persistent: ${PERSISTENT}`;
  for (const id of ['model', 'reviewModel', 'quickModel', 'deepModel']) {
    assert.deepEqual(await save({ changes: { language: 'ja', [id]: `${A}#persistent` }, token: `${FAKE_PAT}2` }), { ok: false, fix: '', problem: refused }, id);
  }
  for (const options of [{ ...f.args, '--replace': true, '--model': `${A}#persistent` }, ...['--review-model', '--quick-model', '--deep-model'].map(option => ({ '--language': 'ja', [option]: `${A}#persistent` }))]) {
    await assert.rejects(saveSetup(f.context, f.path, options, environment), { message: `[AZPR] ${refused}` }, Object.keys(options).at(-1));
  }
  assert.deepEqual([await readFile(f.path, 'utf8'), await readFile(f.pat, 'utf8')], [initial, token], 'The settings and the token file stay as they were.');

  // Saved, a list is one entry per pass in the settings; who rates in that mode stays as it was.
  const first = await save({ changes: { reviewModel: `${A}*2,${B}`, quickModel: B, deepModel: `${B},${A}#high` } });
  assert.deepEqual([first.ok, first.status.state], [true, 'restart']);
  const saved = JSON.parse(await readFile(f.path, 'utf8'));
  assert.deepEqual(saved.models, { review: { reviewers: [A, A, B], rater: false }, quick: { reviewers: [B], rater: '' }, deep: { reviewers: [B, `${A}#high`], rater: 'fixture/other' } });
  assert.deepEqual({ ...saved, models: start.models }, start, 'Nothing else changed.');
  // A row shows the list in a few words, and gives it as the text a dialog or an option starts from, with its
  // entries, how many passes one model named alone becomes, and how many there may be.
  const rows = rowsOf(await status({}));
  assert.deepEqual(['reviewModel', 'quickModel', 'deepModel'].map(id => [rows[id].value, rows[id].current, rows[id].entries, rows[id].usual, rows[id].most]), [
    ['model ×2 + other', `${A}*2,${B}*1`, [A, A, B], 2, MAX_REVIEWERS], ['other', `${B}*1`, [B], 1, MAX_REVIEWERS], ['other + model#high', `${B}*1,${A}#high*1`, [B, `${A}#high`], 2, MAX_REVIEWERS]]);
  // And which variants a dialog leaves out.
  assert.deepEqual(['reviewModel', 'quickModel', 'deepModel', 'language'].map(id => rows[id].unusableVariants), [['persistent'], ['persistent'], ['persistent'], undefined]);
  // That text is an answer that leaves the list as it is: also a single pass where two are usual stays one.
  assert.equal((await save({ changes: { reviewModel: `${A}*1` } })).ok, true);
  const single = rowsOf(await status({})).reviewModel;
  assert.deepEqual([single.value, single.current, single.entries], ['model', `${A}*1`, [A]]);
  const before = await readFile(f.path, 'utf8');
  for (const id of ['reviewModel', 'quickModel', 'deepModel']) {
    const row = rowsOf(await status({}))[id];
    assert.deepEqual(await read(id, row.current), [row.current, row.value], id);
    assert.equal((await save({ changes: { [id]: row.current } })).ok, true, id);
  }
  assert.equal(await readFile(f.path, 'utf8'), before, 'Given back as it was shown, every list is the list it was.');
  // Off is an empty list; /pr-review refuses it and keeps its models.
  assert.equal((await save({ changes: { quickModel: 'off', deepModel: 'none' } })).ok, true);
  assert.deepEqual(await save({ changes: { reviewModel: 'off' } }), { ok: false, fix: '', problem: `The model${NO_MODEL}` });
  const off = JSON.parse(await readFile(f.path, 'utf8')).models;
  assert.deepEqual(off, { review: { reviewers: [A], rater: false }, quick: { reviewers: [], rater: '' }, deep: { reviewers: [], rater: 'fixture/other' } });
  assert.deepEqual(['quickModel', 'deepModel'].map(id => rowsOf(first.status)[id].optional), [{ label: 'Off', description: '/pr-quick stays off' }, { label: 'Off', description: '/pr-deep stays off' }]);
  assert.equal(rowsOf(first.status).reviewModel.optional, undefined, 'A dialog offers "Off" only where the mode may be off.');
  const rowsOff = rowsOf(await status({}));
  assert.deepEqual(['quickModel', 'deepModel'].map(id => [rowsOff[id].value, rowsOff[id].current, rowsOff[id].entries]), [['off', '', []], ['off', '', []]]);
  // The options of /pr-setup take the same text, since an option and a dialog are the same row.
  await saveSetup(f.context, f.path, { '--review-model': `${B},${A}*3`, '--quick-model': A, '--deep-model': `${A}*1` }, environment);
  assert.deepEqual(JSON.parse(await readFile(f.path, 'utf8')).models, { review: { reviewers: [B, A, A, A], rater: false }, quick: { reviewers: [A], rater: '' }, deep: { reviewers: [A], rater: 'fixture/other' } });
  await assert.rejects(saveSetup(f.context, f.path, { '--review-model': `${B},${A}*4` }, environment), { message: '[AZPR] Review models take at most 4 passes in all.' });
  await assert.rejects(saveSetup(f.context, f.path, { '--review-model': 'off' }, environment), { message: `[AZPR] The model${NO_MODEL}` });
});

test('a first setup names one model: two review passes and one quick pass of it; /pr-deep and who rates stay as they are', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  // Settings a person began by hand: /pr-deep and the ratings are decided, the organization and the review models are not.
  const begun = { version: 3, models: { review: { rater: false }, deep: { reviewers: ['fixture/model#high', 'fixture/other', 'fixture/model#high'], rater: 'fixture/other' }, quick: { reviewers: ['fixture/other', 'fixture/other'], rater: false } } };
  await writeSettingsFile(f, JSON.stringify(begun));
  t.after(await f.setup({ environment }));
  const before = await f.rpc.handlers.status({});
  assert.deepEqual([before.state, before.editable, rowsOf(before).reviewModel.value, rowsOf(before).quickModel.value, rowsOf(before).deepModel.value], ['required', true, 'not set', 'other ×2', 'model#high + other + model#high']);
  // What the dialogs save: the one model, which stands for the review and the quick models.
  const saved = await f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT });
  assert.deepEqual([saved.ok, saved.status.state], [true, 'ready']);
  const written = JSON.parse(await readFile(f.path, 'utf8'));
  assert.equal(written.version, 3);
  assert.deepEqual(written.models, { review: { rater: false, reviewers: ['fixture/model', 'fixture/model'] }, deep: begun.models.deep, quick: { reviewers: ['fixture/model'], rater: false } });
  assert.deepEqual([rowsOf(saved.status).reviewModel.value, rowsOf(saved.status).quickModel.value, rowsOf(saved.status).deepModel.value], ['model ×2', 'model', 'model#high + other + model#high']);
  // The runtime that was loaded reads the lists the same way: a role per pass, and no rating where it is switched off.
  assert.deepEqual([...f.agents.keys()].filter(name => /-(?:reviewer[b-d]?|rating)$/.test(name)).sort(),
    ['azpr-deep-rating', 'azpr-deep-reviewer', 'azpr-deep-reviewerb', 'azpr-deep-reviewerc', 'azpr-quick-reviewer', 'azpr-review-reviewer', 'azpr-review-reviewerb']);
  // The one model is a model, checked like every other answer: neither mode is switched off with it.
  for (const answer of ['off', 'none', '', 'fixture/model*5', 'fixture/absent', 'Fixture Model']) {
    assert.equal((await f.rpc.handlers.validate({ changes: { model: answer } })).ok, false, JSON.stringify(answer));
  }
});

test('what setup reports as waiting for a restart is what the runtime refuses new runs for, whoever changed it', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  await saveSetup(f.context, f.path, f.args);
  const initial = await readFile(f.path, 'utf8');
  t.after(await f.setup({ environment }));
  const state = async () => (await f.rpc.handlers.status({})).state;
  assert.equal(await state(), 'ready');
  // Another instance of AZPR, another process or a person replaces the PAT file: this runtime has the token it read.
  await writeFile(f.pat, NEW_TOKEN, { mode: 0o600 });
  assert.equal(await state(), 'restart');
  await writeFile(f.pat, `${FAKE_PAT}\n`, { mode: 0o600 });
  assert.equal(await state(), 'ready', 'The token the runtime read, again: nothing waits.');
  // A PAT file that can no longer be used is no longer what was loaded either.
  await chmod(f.pat, 0o644);
  assert.equal(await state(), 'restart');
  await chmod(f.pat, 0o600);
  assert.equal(await state(), 'ready');
  // Any other text of the settings file is refused by the preflight, also one with the same values.
  await writeFile(f.path, `${initial}\n`, { mode: 0o600 });
  assert.equal(await state(), 'restart');
  assert.match(await checkReport(f), /settings\.json changed since OpenCode loaded it\. Restart the OpenCode service/, 'The runtime says the same.');
  await writeFile(f.path, initial, { mode: 0o600 });
  assert.equal(await state(), 'ready');
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR [a-f0-9]{8}\] STARTED/);
});

test('two setups that save at the same moment never leave the organization of one with the token of the other', async t => {
  const f = await fixture(t), environment = environmentOf(f), tokenFile = join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-fixture');
  // One settings file, loaded by OpenCode for two project directories: each has a server part of its own.
  const g = await fixture(t);
  g.context.options.settingsFile = f.path;
  let other;
  // The second setup saves while the first has written its token and is about to write its settings.
  t.after(await f.setup({ environment, settingsPrepared: async () => {
    other = await g.rpc.handlers.save({ changes: { organization: 'elsewhere', model: 'fixture/model' }, token: NEW_TOKEN });
  } }));
  t.after(await g.setup({ environment }));
  const mine = await f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT });
  assert.equal(mine.ok, true);
  assert.deepEqual(other, { ok: false, fix: '', problem: 'Another setup is active, or its lock was left behind (if none is running, delete settings.json.setup.lock beside the settings file). No settings changed.' });
  // The organization and the token in the file that the same settings name.
  const pair = async () => { const { organization, patFile } = JSON.parse(await readFile(f.path, 'utf8')).azure; return [organization, await readFile(patFile, 'utf8')]; };
  assert.deepEqual(await pair(), ['fixture', FAKE_PAT], 'The refused setup wrote neither file, so the token is the one of this organization.');
  // The first setup's settings are in use where it ran. The other project directory found none and did not make
  // these usable: there they wait for the restart, also after its own save, which replaces both files together.
  assert.deepEqual([(await f.rpc.handlers.status({})).state, (await g.rpc.handlers.status({})).state], ['ready', 'restart']);
  const again = await g.rpc.handlers.save({ changes: { organization: 'elsewhere', model: 'fixture/model' }, token: NEW_TOKEN });
  assert.deepEqual([again.ok, again.status.state], [true, 'restart']);
  assert.deepEqual(await pair(), ['elsewhere', NEW_TOKEN]);
  assert.equal(await readFile(tokenFile, 'utf8'), FAKE_PAT, 'The first organization\'s token is still in its file.');
  assert.equal((await f.rpc.handlers.status({})).state, 'restart', 'The runtime that was loaded has another organization than the settings now.');
  assert.equal(g.agents.size, 0);
});

test('another organization\'s token gets a file of its own, and the settings switch organization and token in one write', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  await saveSetup(f.context, f.path, f.args);
  let prepared;
  t.after(await f.setup({ environment, settingsPrepared: () => prepared?.() }));
  const { save, check, status } = f.rpc.handlers;
  const azure = async () => JSON.parse(await readFile(f.path, 'utf8')).azure;
  const other = join(f.root, 'pat-elsewhere');
  // Another organization does not inherit the saved token: it needs one of its own, saved with it.
  assert.deepEqual(await save({ changes: { organization: 'elsewhere' } }),
    { ok: false, problem: 'The saved token was saved for the organization "fixture". Another organization needs a token of its own: enter it together with the organization.' });
  // Also while the token file cannot be used: the settings still name it, and it may be usable again later.
  await chmod(f.pat, 0o644);
  const unusable = rowsOf(await status({})).token;
  assert.deepEqual([unusable.saved, unusable.value, unusable.bound], [false, 'cannot be used', true]);
  assert.deepEqual(await save({ changes: { organization: 'elsewhere' } }),
    { ok: false, problem: 'The saved token was saved for the organization "fixture". Another organization needs a token of its own: enter it together with the organization.' });
  await chmod(f.pat, 0o600);
  assert.deepEqual([(await azure()).organization, rowsOf(await status({})).token.bound], ['fixture', true]);
  assert.equal((await save({ changes: { organization: 'FIXTURE' } })).ok, true, 'The same organization in other letters keeps its token.');
  assert.equal((await save({ changes: { organization: 'fixture' } })).ok, true);
  // Should the settings not be written, the organization and its token are as they were: the other organization's
  // token never touched the file of this one, and the file made for it is taken away again.
  const current = await readFile(f.path, 'utf8');
  prepared = () => writeFile(f.path, `${current}\n`);
  assert.deepEqual(await save({ changes: { organization: 'elsewhere' }, token: NEW_TOKEN }), { ok: false, fix: '', problem: 'Settings changed during setup; retry after reviewing the file.' });
  prepared = undefined;
  assert.deepEqual([(await azure()).organization, (await azure()).patFile, await readFile(f.pat, 'utf8')], ['fixture', f.pat, FAKE_PAT]);
  await assert.rejects(lstat(other), { code: 'ENOENT' });
  assert.deepEqual(await check({ organization: 'fixture' }), { ok: true, organization: 'fixture' }, 'The saved token is still the one of its organization.');
  // Saved together: the token in a file beside the earlier one, named for the organization, and the settings name it.
  const both = await save({ changes: { organization: 'elsewhere' }, token: NEW_TOKEN });
  assert.deepEqual([both.ok, both.status.organization, both.note], [true, 'elsewhere', `The token of "fixture" is still in ${f.pat}. Delete that file if you no longer need it.`]);
  assert.deepEqual([(await azure()).organization, (await azure()).patFile, await readFile(other, 'utf8'), await mode(other)], ['elsewhere', other, NEW_TOKEN, 0o600]);
  assert.equal(await readFile(f.pat, 'utf8'), FAKE_PAT, 'The earlier organization\'s token file was not written.');
  assert.ok(rowsOf(await status({})).token.description.endsWith(` The saved token is in ${other}.`));
  // A check without a token reads the organization and the file the same settings name: the new pair.
  f.azure.state.org = 'elsewhere';
  f.azure.state.pat = NEW_TOKEN;
  const sent = f.azure.state.calls.length;
  assert.deepEqual(await check({ organization: 'fixture' }), { ok: false, fix: 'token', problem: 'The saved token was saved for the organization "elsewhere". Enter a token of "fixture".' });
  assert.equal(f.azure.state.calls.length, sent);
  assert.deepEqual(await check({ organization: 'elsewhere' }), { ok: true, organization: 'elsewhere' });
  // A new token of the same organization replaces its file; going back to the first one gets a file of that name.
  const rotated = await save({ token: `${NEW_TOKEN}2`, organization: 'elsewhere' });
  assert.deepEqual([rotated.ok, rotated.note, await readFile(other, 'utf8'), (await azure()).patFile], [true, undefined, `${NEW_TOKEN}2`, other]);
  const back = await save({ changes: { organization: 'fixture' }, token: FAKE_PAT });
  assert.deepEqual([back.ok, back.note, (await azure()).patFile, await readFile(join(f.root, 'pat-fixture'), 'utf8'), await readFile(other, 'utf8')],
    [true, `The token of "elsewhere" is still in ${other}. Delete that file if you no longer need it.`, join(f.root, 'pat-fixture'), FAKE_PAT, `${NEW_TOKEN}2`]);
  for (const text of [JSON.stringify([both, rotated, back]), JSON.stringify(f.notices), await readFile(f.path, 'utf8')]) assert.ok(!text.includes(NEW_TOKEN) && !text.includes(FAKE_PAT));
});

test('the settings are compared once more under the lock, before the token is written: what changed while the answers were checked keeps both files as they are', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  await saveSetup(f.context, f.path, f.args);
  t.after(await f.setup({ environment }));
  const edited = `${await readFile(f.path, 'utf8')}\n`, models = f.context.model.list;
  // An editor saves the settings while setup asks OpenCode for its models: after setup read them, before the lock.
  f.context.model.list = async () => { await writeFile(f.path, edited); return models(); };
  const { ino } = await lstat(f.pat);
  assert.deepEqual(await f.rpc.handlers.save({ token: NEW_TOKEN, organization: 'fixture', changes: { reviewModel: 'fixture/model#high' } }),
    { ok: false, fix: '', problem: 'Settings changed during setup; retry after reviewing the file.' }, 'The save stops before it writes anything.');
  assert.equal(await readFile(f.path, 'utf8'), edited, 'What the editor saved is not overwritten.');
  assert.deepEqual([await readFile(f.pat, 'utf8'), (await lstat(f.pat)).ino], [FAKE_PAT, ino], 'The token file was not written: the settings that name it were no longer the ones that were checked.');
});

test('the name of a new token file is taken in one step: a file that appears under it right before is left as it is, and the next number is taken', async t => {
  const f = await fixture(t), environment = environmentOf(f), directory = join(environment.XDG_CONFIG_HOME, 'azpr'), name = join(directory, 'pat-fixture');
  t.after(await f.setup({ environment }));
  // Another setup makes its file in the last moment before this one's call that gives its own file that name.
  const theirs = `${NEW_TOKEN}-of-another-setup`;
  let appeared = 0;
  const racing = call => async (from, to, ...rest) => {
    if (String(to) === name && !appeared++) await writeFile(name, theirs, { mode: 0o600, flag: 'wx' });
    return call(from, to, ...rest);
  };
  const restore = ['link', 'rename', 'copyFile'].map(call => replaced(t, fsPromises, call, racing));
  let result;
  try { result = await f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT }); } finally { restore.forEach(put => put()); }
  assert.ok(appeared, 'The other file appeared right before the name was taken.');
  assert.equal(await readFile(name, 'utf8'), theirs, 'The other setup\'s token file was not overwritten.');
  assert.equal(result.ok, true);
  const { patFile } = JSON.parse(await readFile(f.path, 'utf8')).azure;
  assert.deepEqual([patFile, await readFile(patFile, 'utf8'), await mode(patFile)], [`${name}-2`, FAKE_PAT, 0o600]);
  assert.deepEqual((await readdir(directory)).sort(), ['pat-fixture', 'pat-fixture-2']);
});

test('a host without a method that AZPR registers with leaves AZPR unregistered, with an error that names the method', async t => {
  const setups = ['command.list', 'command.transform'], runtimes = ['agent.transform', 'agent.get', 'session.hook', 'tool.hook', 'tool.transform'];
  // Setup needs its two before a first setup and with usable settings; the runtime needs the others once settings are usable.
  for (const [usable, methods, purpose] of [[false, setups, 'AZPR setup'], [true, setups, 'AZPR setup'], [true, runtimes, 'AZPR registration']]) {
    for (const method of methods) {
      const f = await fixture(t), [domain, name] = method.split('.'), at = `${method}, ${usable ? 'usable settings' : 'no settings'}`;
      if (usable) await saveSetup(f.context, f.path, f.args);
      delete f.context[domain][name];
      const outcome = await f.setup({ environment: environmentOf(f) }).then(cleanup => { t.after(cleanup); return 'registered'; }, error => error.message);
      assert.equal(outcome, `[AZPR] OpenCode does not provide ${method}; ${purpose} is unavailable.`, at);
      assert.deepEqual([[...f.commands.keys()], [...f.agents.keys()], f.hooks.length, (await f.context.tool.list()).length ?? 0, f.rpc.handlers], [[], [], 0, 0, null], `Nothing of AZPR's is registered: ${at}`);
    }
  }
});

test('settings that name an organization but no token have none, whatever the default PAT file holds', async t => {
  const f = await fixture(t), environment = environmentOf(f), common = join(environment.XDG_CONFIG_HOME, 'azpr', 'pat');
  // The default PAT file may be the token of other settings, for another organization.
  await mkdir(join(environment.XDG_CONFIG_HOME, 'azpr'), { recursive: true, mode: 0o700 });
  await writeFile(common, NEW_TOKEN, { mode: 0o600 });
  await writeSettingsFile(f, JSON.stringify({ version: 3, azure: { organization: 'fixture' } }));
  t.after(await f.setup({ environment }));
  const before = await f.rpc.handlers.status({});
  assert.deepEqual([before.state, rowsOf(before).token.saved, rowsOf(before).token.value], ['required', false, 'not set']);
  assert.deepEqual(await f.rpc.handlers.check({ organization: 'fixture' }), { ok: false, fix: 'token', problem: 'No token is saved yet.' });
  assert.equal(f.azure.state.calls.length, 0, 'The token in the default file was sent nowhere.');
  const d = dialogs(f, ['fixture', '', FAKE_PAT, 'fixture/model', '', true]);
  await d.setup.open();
  assert.equal(d.left(), 0);
  assert.equal(d.shown.find(item => item.kind === 'secret').optional, false, 'There is no saved token to keep.');
  const saved = JSON.parse(await readFile(f.path, 'utf8')).azure;
  assert.deepEqual([saved.pat, saved.patFile, await readFile(saved.patFile, 'utf8')], ['', join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-fixture'), FAKE_PAT]);
  assert.equal(await readFile(common, 'utf8'), NEW_TOKEN);
  assert.ok(f.agents.has('azpr-review-reviewer'));
});

test('a new token replaces the token file in one step and owner-only; a path that is not the user\'s own regular file is refused', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  await saveSetup(f.context, f.path, f.args);
  let prepared;
  t.after(await f.setup({ environment, settingsPrepared: () => prepared?.() }));
  const { status, check } = f.rpc.handlers;
  // A token is saved for the organization it was checked for.
  const save = input => f.rpc.handlers.save(input.token === undefined || input.organization !== undefined ? input : { ...input, organization: 'fixture' });
  const before = await readFile(f.path, 'utf8');
  const result = await save({ token: ` ${NEW_TOKEN}\n` });
  assert.deepEqual([result.ok, result.status.state], [true, 'restart']);
  assert.equal(await readFile(f.pat, 'utf8'), NEW_TOKEN);
  assert.equal(await mode(f.pat), 0o600);
  assert.equal(await readFile(f.path, 'utf8'), before, 'The settings already name this token file: they are not rewritten.');
  // The same token again changes nothing: no file is written, and nothing new waits for a restart.
  const written = (await lstat(f.pat)).ino;
  assert.equal((await save({ token: NEW_TOKEN })).ok, true);
  assert.equal((await lstat(f.pat)).ino, written, 'The token file was not replaced by an identical one.');
  assert.deepEqual((await readdir(f.root)).filter(name => name.includes('.tmp')), []);
  // The saved token is the one a check without a token uses, and it goes only to the organization it was saved for.
  f.azure.state.pat = NEW_TOKEN;
  assert.deepEqual(await check({ organization: 'fixture' }), { ok: true, organization: 'fixture' });
  assert.deepEqual(await check({ organization: 'FIXTURE' }), { ok: true, organization: 'FIXTURE' }, 'Organization names differ by case only in writing.');
  const sent = f.azure.state.calls.length;
  assert.deepEqual(await check({ organization: 'elsewhere' }), { ok: false, fix: 'token', problem: 'The saved token was saved for the organization "fixture". Enter a token of "elsewhere".' });
  assert.equal(f.azure.state.calls.length, sent, 'Nothing was sent: the saved token never goes to another organization.');
  // Nor another way than the saved settings send it: a proxy and a CA file that the caller chooses could read it.
  const certificate = join(f.root, 'ca.pem');
  await writeFile(certificate, TEST_CA);
  for (const network of [{ proxy: 'http://proxy.example:8080' }, { caFile: certificate }, { proxy: 'http://proxy.example:8080', caFile: certificate }]) {
    assert.deepEqual(await check({ organization: 'fixture', ...network }), { ok: false, fix: 'token',
      problem: 'The saved token is checked only through the saved proxy and with the saved CA certificate file. Enter the token to check it with the ones given here.' }, JSON.stringify(Object.keys(network)));
  }
  assert.equal(f.azure.state.calls.length, sent, 'Nothing was sent for them either.');
  assert.deepEqual(await check({ organization: 'fixture', proxy: '', caFile: 'none' }), { ok: true, organization: 'fixture' }, 'The saved ones, named again, are the saved ones.');
  // A token file that is unusable is said to be so.
  await chmod(f.pat, 0o644);
  assert.deepEqual(await check({ organization: 'fixture' }), { ok: false, fix: 'token', problem: 'The saved token cannot be used: its file could not be used (group or others may access it; run chmod 600 on it).' });
  await chmod(f.pat, 0o600);
  for (const [token, problem] of [['short', 'The token is not one token of 20 to 1024 printable characters.'], ['two words 0123456789abcdefghij', 'The token is not one token of 20 to 1024 printable characters.'],
    ['REPLACE_WITH_YOUR_TOKEN_0123456789', 'The token is still a placeholder.']]) {
    assert.deepEqual(await save({ token }), { ok: false, problem });
  }
  for (const token of [null, 7, [FAKE_PAT], { token: FAKE_PAT }]) assert.deepEqual(await save({ token }), { ok: false, fix: '', problem: 'Setup takes each answer as text.' });
  assert.equal(await readFile(f.pat, 'utf8'), NEW_TOKEN, 'A refused token changes nothing.');
  // The token and the settings are written under one lock: while another setup holds it, neither changes.
  await writeFile(`${f.path}.setup.lock`, '');
  assert.deepEqual(await save({ token: FAKE_PAT, changes: { language: 'ja' } }), { ok: false, fix: '',
    problem: 'Another setup is active, or its lock was left behind (if none is running, delete settings.json.setup.lock beside the settings file). No settings changed.' });
  await rm(`${f.path}.setup.lock`);
  assert.equal(await readFile(f.pat, 'utf8'), NEW_TOKEN, 'The token file was not touched without the lock.');
  // The lock keeps AZPR's writers apart, not an editor. Should the settings file change in the moment between
  // the token and the settings, the answer says that the token was saved.
  const current = await readFile(f.path, 'utf8');
  prepared = () => writeFile(f.path, `${current}\n`);
  assert.deepEqual(await save({ token: FAKE_PAT, changes: { language: 'ja' } }), { ok: false, fix: '',
    problem: 'The token was saved, but the settings were not: Settings changed during setup; retry after reviewing the file.' });
  prepared = undefined;
  assert.equal(await readFile(f.pat, 'utf8'), FAKE_PAT);
  assert.equal(await readFile(f.path, 'utf8'), `${current}\n`, 'What the editor saved is not overwritten.');
  assert.deepEqual((await readdir(join(f.root, 'private config'))).sort(), ['settings.json'], 'Neither a lock nor a temporary file is left.');
  assert.equal((await save({ token: NEW_TOKEN })).ok, true);
  // A token names its organization: without one, or for another than the settings name, it is not saved.
  assert.deepEqual(await f.rpc.handlers.save({ token: FAKE_PAT }), { ok: false, problem: 'A token is saved for an organization: name the one it was checked for.' });
  assert.deepEqual(await f.rpc.handlers.save({ token: FAKE_PAT, organization: 'elsewhere' }),
    { ok: false, problem: 'The token was checked for the organization "elsewhere", but the settings name "fixture" now. Nothing was saved; run /pr-setup again.' });
  assert.deepEqual(await f.rpc.handlers.save({ token: FAKE_PAT, organization: 7 }), { ok: false, fix: '', problem: 'Setup takes each answer as text.' });
  // The token file is replaced only where it is a regular file of the user's own, in a directory no one else can write to.
  const elsewhere = join(f.root, 'elsewhere');
  await writeFile(elsewhere, 'not a token', { mode: 0o600 });
  await rm(f.pat);
  await symlink(elsewhere, f.pat);
  assert.deepEqual(await save({ token: FAKE_PAT }), { ok: false, fix: '', problem: 'The token file must be a regular file owned by you, without hard links; it was left as it is.' });
  assert.equal(await readFile(elsewhere, 'utf8'), 'not a token', 'Nothing is written through a symbolic link.');
  await rm(f.pat);
  // Settings can name any path: a file that holds something other than one token is not replaced. One token is
  // one word of letters, digits, "-" and "_" that is as long as a token; one line of JSON, a KEY=VALUE pair, a
  // path, an address or a short word is something else.
  for (const content of ['-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----\n', 'two words', 'x'.repeat(5000),
    '{"name":"real-package","version":"1.0.0"}', 'AZURE_DEVOPS_PAT=0123456789abcdefghijklmnop', '/home/someone/.ssh/id_ed25519.backup', 'https://dev.azure.com/fixture/project',
    'someone@example.com:0123456789abcdef', 'production\n', '22.14.0']) {
    await writeFile(f.pat, content, { mode: 0o600 });
    assert.deepEqual(await save({ token: FAKE_PAT }), { ok: false, fix: '', problem: 'The file that azure.patFile names holds something other than one token; it was left as it is. Name another file there, or remove this one.' }, content.slice(0, 20));
    assert.equal(await readFile(f.pat, 'utf8'), content);
  }
  // An empty file, or one that holds a token that is of no use any more (an expired one, a placeholder), is one:
  // it is replaced, owner-only.
  for (const content of ['', 'expired0123456789abcdefghijklmnopqrstuvwxyz0123456789\n', 'REPLACE_WITH_YOUR_TOKEN_0123456789']) {
    await writeFile(f.pat, content, { mode: 0o644 });
    assert.equal((await save({ token: NEW_TOKEN })).ok, true);
    assert.deepEqual([await readFile(f.pat, 'utf8'), await mode(f.pat)], [NEW_TOKEN, 0o600]);
  }
  await rm(f.pat);
  await chmod(f.root, 0o777);
  try { assert.deepEqual(await save({ token: FAKE_PAT }), { ok: false, fix: '', problem: 'The directory of the token file must be a directory owned by you, not a symbolic link or writable by other users.' }); }
  finally { await chmod(f.root, 0o700); }
  await assert.rejects(lstat(f.pat), { code: 'ENOENT' });
  // A settings file that keeps the token in itself (azure.pat) gets a token file instead, and names it.
  await writeFile(f.path, JSON.stringify({ ...JSON.parse(before), azure: { ...JSON.parse(before).azure, pat: FAKE_PAT, patFile: '' } }), { mode: 0o600 });
  assert.deepEqual([rowsOf(await status({})).token.value, rowsOf(await status({})).token.saved], ['in the settings file', true]);
  assert.equal((await save({ token: NEW_TOKEN })).ok, true);
  const moved = JSON.parse(await readFile(f.path, 'utf8')).azure;
  assert.deepEqual([moved.pat, moved.patFile], ['', join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-fixture')]);
  assert.equal(await readFile(moved.patFile, 'utf8'), NEW_TOKEN);
  for (const text of [JSON.stringify(await status({})), JSON.stringify(f.notices), await readFile(f.path, 'utf8')]) assert.ok(!text.includes(NEW_TOKEN) && !text.includes(FAKE_PAT));
});

test('a settings file setup cannot change is reported, never rewritten', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  await writeSettingsFile(f, '{"version":3,"azure":{"pat":"PRIVATE_TOKEN_0123456789abcdef",}');
  const broken = await readFile(f.path, 'utf8');
  t.after(await f.setup({ environment }));
  const { status, validate, check, save } = f.rpc.handlers;
  // A file whose groups are not objects, whose list of models is none, or of a version setup does not know, is the
  // same case, and so are settings of 0.4.x, also with such a group in them; a symbolic link is not followed.
  for (const [content, problem] of [[broken, 'settings.json must be a JSON object without duplicate keys; repair it manually before setup.'],
    ['{"version":3,"models":[]}', '"models" in the settings file is not a JSON object.'],
    ['{"version":3,"azure":"fixture"}', '"azure" in the settings file is not a JSON object.'], ['{"version":3,"debug":true}', '"debug" in the settings file is not a JSON object.'],
    ['{"version":3,"afterReview":"preview"}', '"afterReview" in the settings file is not a JSON object.'],
    ['{"version":3,"models":{"review":"fixture/model"}}', '"models.review" in the settings file is not a JSON object.'],
    ['{"version":3,"models":{"review":{"reviewers":"fixture/model"}}}', '"models.review.reviewers" in the settings file is not a list.'],
    ['{"version":3,"models":{"deep":{"reviewers":{"0":"fixture/model"}}}}', '"models.deep.reviewers" in the settings file is not a list.'],
    ['{"version":4}', 'Setup supports only version-3 settings.'], ['{"version":1}', 'Setup supports only version-3 settings.'], ['{"version":"3"}', 'Setup supports only version-3 settings.'],
    ['{}', 'Setup supports only version-3 settings.'],
    ...[JSON.stringify(legacyMinimal(f)), '{"version":2}', '{"version":2,"azure":"fixture"}', '{"version":2,"models":[],"afterReview":"preview","debug":true}', '{"version":2,"models":{"review":"fixture/model"}}'].map(content => [content, EARLIER_SETTINGS])]) {
    await writeFile(f.path, content);
    const now = await status({});
    assert.ok(!JSON.stringify(now).includes('PRIVATE_TOKEN'));
    assert.deepEqual([now.state, now.editable, now.fileProblem, now.migration], ['required', false, problem, undefined], content);
    for (const answer of [await validate({ changes: { language: 'ja' } }), await check({ organization: 'fixture', token: FAKE_PAT }), await save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT })]) {
      assert.deepEqual([answer.ok, answer.problem], [false, problem], content);
    }
    // The dialogs only say so, with the problem.
    const told = dialogs(f, []);
    await told.setup.open();
    assert.deepEqual(told.shown.map(item => [item.kind, item.title, item.message]), [['alert', 'AZPR\'s settings file needs repair', `${problem}\n\n${f.path}\n\nRepair it by hand, then run /pr-setup again.`]], content);
    assert.equal(await readFile(f.path, 'utf8'), content);
  }
  assert.equal(f.azure.state.calls.length, 0, 'No token was sent for a file that cannot be changed.');
  await assert.rejects(lstat(join(environment.XDG_CONFIG_HOME, 'azpr')), { code: 'ENOENT' }, 'And none was saved.');
  // Settings of this version that only lack their values can be changed: a first setup fills them in.
  await writeFile(f.path, '{"version":3}');
  const empty = await status({});
  assert.deepEqual([empty.state, empty.editable, empty.fileProblem], ['required', true, '']);
  await rm(f.path);
  await symlink(f.pat, f.path);
  assert.deepEqual([(await status({})).editable, (await status({})).fileProblem], [false, 'Setup refuses a symbolic link for settings.json.']);
});

test('/pr-setup alone tells the terminal UI to ask; options change one setting each without --replace', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  t.after(await f.setup({ environment }));
  // Before any settings exist, a single setting has nothing to change.
  assert.equal(await f.invoke('pr-setup', '--language zh-TW'), '[AZPR] There are no settings yet. Supply --organization and --model, or run /pr-setup alone in OpenCode\'s terminal UI. Use /pr-setup --help.');
  await f.invoke('pr-setup', '');
  assert.deepEqual(f.notices.at(-1).metadata, { azpr: { setup: true } }, 'The notice of /pr-setup alone is marked: the terminal UI opens its dialogs.');
  await f.invoke('pr-setup', '   ');
  assert.deepEqual(f.notices.at(-1).metadata, { azpr: { setup: true } });
  await f.invoke('pr-setup', '--help');
  assert.equal(f.notices.at(-1).metadata, undefined, '--help only explains.');
  assert.match(f.notices.at(-1).text, /One setting of existing settings is changed without --replace: --proxy URL\|none, --ca-file PATH\|none, --review-model MODELS, --quick-model MODELS\|off, --deep-model MODELS\|off, --language [^,]+, --after-review preview\|none\|publish, --report receipt\|full, --progress on\|off, --panel auto\|manual, --debug on\|off\./);
  // What one model named for a first setup becomes, how a mode's passes and a variant are written, what a deep
  // model is for, and where every setting is described: the README is long.
  assert.match(f.notices.at(-1).text, /\. The selected model reviews twice in \/pr-review and once in \/pr-quick\. Deep remains unchanged \(off for a new profile\)\. /);
  assert.match(f.notices.at(-1).text, /A model takes a variant as PROVIDER\/MODEL#VARIANT\. MODELS is a mode's review passes in order: PROVIDER\/MODEL alone means that mode's usual number of passes of one model \(review 2, deep 2, quick 1\); MODEL\*N sets the number \(MODEL\*1 is one pass\), and entries separated by commas run different models, one pass each, at most 4 passes in all \(A,B or A\*2,B\)\. The first entry also merges repeated findings, plans the comments and rates the severities\. --deep-model sets the models of \/pr-deep, which runs the same review: choose a stronger model than the review model, the same model with a higher variant, or more passes\. Every setting is described in the README's section "All settings and defaults" \(https:\/\/github\.com\/WTLAIB\/opencode-azure-devops-pr-review-v2#all-settings-and-defaults\)\.\n/);
  assert.match(await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}" --language ja --deep-model fixture/model#high`),
    /^\[AZPR\] SETTINGS SAVED\nSettings: .+\nOrganization: fixture; PAT file: .+\nChanged: Deep models, Output language\nAZPR has loaded them: run \/pr-check <PR URL>\./);
  assert.equal(f.notices.at(-1).metadata, undefined);
  const read = async () => JSON.parse(await readFile(f.path, 'utf8'));
  // What the guide says is what is written: two review passes and one quick pass of the model, and two deep passes of the one named for /pr-deep.
  assert.deepEqual([(await read()).outputLanguage, (await read()).models], ['ja', { review: { reviewers: ['fixture/model', 'fixture/model'], rater: '' },
    quick: { reviewers: ['fixture/model'], rater: '' }, deep: { reviewers: ['fixture/model#high', 'fixture/model#high'], rater: '' } }]);
  assert.equal(await f.invoke('pr-setup', '--language zh-TW --after-review none --proxy http://user:pw-secret@proxy.example:8080'),
    `[AZPR] SETTINGS SAVED\nSettings: ${f.path}\nChanged: Proxy, Output language, After a review\nTo load them, restart the OpenCode service (in a terminal: opencode service restart; if you run opencode serve yourself, restart that process), then run /pr-check <PR URL>. No model or Azure request was made. Existing reviews keep their original settings.`);
  assert.deepEqual([(await read()).outputLanguage, (await read()).afterReview, (await read()).azure.proxy], ['zh-TW', { review: 'none', deep: 'none', quick: 'none' }, 'http://user:pw-secret@proxy.example:8080']);
  assert.match(await f.invoke('pr-setup', '--proxy none --deep-model off --quick-model off --debug on --progress off --panel manual --report full'), /\nChanged: Proxy, Quick models, Deep models, Report in the conversation, Progress notices, Review panel, Debug records\n/);
  const now = await read();
  assert.deepEqual([now.azure.proxy, now.models.deep.reviewers, now.models.quick.reviewers, now.debug.enabled, now.progressNotices, now.terminalPanel, now.returnReport], ['', [], [], true, false, 'manual', 'full']);
  // A mode's passes as an option: a number of them, and a list in quotes where it has blanks.
  assert.match(await f.invoke('pr-setup', '--review-model fixture/model*3 --quick-model "fixture/model#high, fixture/model" --deep-model fixture/model*1'), /\nChanged: Review models, Quick models, Deep models\n/);
  assert.deepEqual([(await read()).models.review.reviewers, (await read()).models.quick.reviewers, (await read()).models.deep.reviewers],
    [['fixture/model', 'fixture/model', 'fixture/model'], ['fixture/model#high', 'fixture/model'], ['fixture/model']]);
  const unchanged = await readFile(f.path, 'utf8');
  for (const [options, problem] of [
    ['--language "Traditional Chinese"', /^\[AZPR\] outputLanguage must be a language tag/], ['--after-review always', /^\[AZPR\] After a review must be one of: preview, none, publish\.$/],
    ['--review-model fixture/absent', /^\[AZPR\] The selected model is unavailable/], ['--ca-file relative.pem', /^\[AZPR\] The CA certificate file must be an absolute path\.$/],
    ['--review-model off', /^\[AZPR\] The model: select an actual provider\/model ID/], ['--review-model fixture/model*5', /^\[AZPR\] Review models take at most 4 passes in all\.$/],
    ['--quick-model fixture/model,fixture/absent', /^\[AZPR\] The selected model is unavailable in OpenCode \(entry 2 of the list\)\./], ['--deep-model fixture/model*0', /^\[AZPR\] The model: after the star comes the number of passes, 1 to 4\.$/],
    ['--proxy ftp://proxy.example', /^\[AZPR\] azure\.proxy must be empty or a proxy URL/], ['--debug maybe', /^\[AZPR\] Debug records must be one of: on, off\.$/],
    ['--organization other', /^\[AZPR\] Supply --organization and --model/], ['--organization other --model fixture/model', /^\[AZPR\] Settings already exist\. Add --replace/],
    ['--token abc', /^\[AZPR\] Unknown or repeated setup option\./], ['--language', /^\[AZPR\] A setup option needs a value\./], ['--language en --language ja', /^\[AZPR\] Unknown or repeated setup option\./],
  ]) assert.match(await f.invoke('pr-setup', options), problem, options);
  assert.equal(await readFile(f.path, 'utf8'), unchanged, 'A refused option changes nothing.');
  assert.ok(!JSON.stringify(f.notices).includes('pw-secret'), 'A proxy\'s password is in no notice.');
});

test('a process that found no usable settings loads nothing by itself: settings another process saved wait for a restart', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  const cleanup = await f.setup({ environment });
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR\] SETUP REQUIRED\n/);
  // Settings that still cannot be used are named with their problem of now, not the one found at load.
  await writeSettingsFile(f, '{"version":3,"models":{"review":{"reviewers":["fixture/model","fixture/model"]}},"azure":{"organization":"fixture","pat":"","patFile":""}}');
  assert.match(await f.invoke('pr-review', f.azure.prUrl()), /^\[AZPR\] SETUP REQUIRED\n.*cannot be used: azure\.pat must be an Azure DevOps personal access token/);
  // Settings that are switched off are said to be, not that there is no file.
  await writeFile(f.path, JSON.stringify({ ...minimalSettings(f), enabled: false }), { mode: 0o600 });
  assert.ok((await f.invoke('pr-review', f.azure.prUrl())).startsWith(`[AZPR] SETUP REQUIRED\nNo review or Azure request was started. Settings at ${f.path} cannot be used: AZPR is switched off in them (enabled: false). Run /pr-setup `));
  // So are settings of 0.4.x that someone puts there meanwhile: they are not what was found at load either, and this version refuses them.
  await writeFile(f.path, JSON.stringify(legacyMinimal(f)), { mode: 0o600 });
  // /pr-setup alone and --help say what the file is now beside what was found at load: every option they list would answer with it.
  for (const text of ['', '--help']) {
    assert.ok((await f.invoke('pr-setup', text)).startsWith(`[AZPR] SETUP REQUIRED\nSettings: ${f.path}\nProblem when OpenCode loaded AZPR: there is no settings file yet.\nProblem now: ${EARLIER_SETTINGS}\n\nIn OpenCode's terminal UI, `), text);
  }
  assert.equal(await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}" --replace`), `[AZPR] ${EARLIER_SETTINGS}`);
  assert.equal(await f.invoke('pr-review', f.azure.prUrl()), `[AZPR] SETUP REQUIRED\nNo review or Azure request was started. Settings at ${f.path} cannot be used: ${EARLIER_SETTINGS} Run /pr-setup (in the terminal UI it asks in dialogs; --help shows the options); repair an existing settings file if necessary, then restart the OpenCode service (in a terminal: opencode service restart; if you run opencode serve yourself, restart that process).`);
  await rm(f.path);
  // Another OpenCode process (or the same one, for another project directory) completes a first setup, or
  // someone writes the file: this process read no settings and reads none now. A restart loads them, as always.
  await saveSetup(f.context, f.path, f.args);
  assert.equal(await f.invoke('pr-check', f.azure.prUrl()),
    `[AZPR] RESTART REQUIRED\nNo review or Azure request was started. The settings at ${f.path} can be used now, but AZPR found no usable settings when OpenCode loaded it for this project directory, and these were saved elsewhere: by a setup in another project directory or another OpenCode process, or by hand. To load them, restart the OpenCode service (in a terminal: opencode service restart; if you run opencode serve yourself, restart that process).`);
  assert.equal(f.agents.size, 0);
  // Setup says the same: there are settings, and they wait for the restart. It gives no hint that AZPR is not set up.
  assert.equal((await f.rpc.handlers.status({})).state, 'restart');
  const d = dialogs(f, [undefined]);
  await d.setup.hint();
  await d.setup.open();
  assert.deepEqual([d.toasts.length, d.shown.map(item => `${item.kind}: ${item.title}`)], [0, ['select: AZPR settings · restart needed']]);
  // What this process's own setup saves now does not make them its to load: something else made them usable.
  const changed = await f.rpc.handlers.save({ changes: { language: 'ja' } });
  assert.deepEqual([changed.ok, changed.status.state], [true, 'restart']);
  assert.equal((await f.rpc.handlers.save({ changes: {} })).status.state, 'restart', 'A save that changes nothing loads nothing either.');
  assert.match(await f.invoke('pr-setup', '--language en'), /^\[AZPR\] SETTINGS SAVED\nSettings: .+\nChanged: Output language\nTo load them, restart the OpenCode service \(in a terminal: opencode service restart; if you run opencode serve yourself, restart that process\), then run \/pr-check <PR URL>\. No model or Azure request was made\.$/);
  assert.match(await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}" --replace`), /\nTo load them, restart the OpenCode service /);
  assert.equal(f.agents.size, 0);
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR\] RESTART REQUIRED\n/);
  assert.equal(f.azure.state.calls.length, 0);
  await cleanup();
  t.after(await f.setup({ environment }));
  assert.ok(f.agents.has('azpr-review-reviewer'), 'After the restart the settings are in use.');
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR [a-f0-9]{8}\] STARTED/);
});

test('a host call that fails while a first setup is loaded leaves the settings saved and the commands that say so', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  t.after(await f.setup({ environment }));
  const original = f.context.command.list;
  f.context.command.list = async () => { throw new Error('socket closed: host detail'); };
  const receipt = await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`);
  f.context.command.list = original;
  assert.match(receipt, /^\[AZPR\] SETTINGS SAVED\n[\s\S]*\nAZPR could not load them: OpenCode did not answer while AZPR replaced its commands\. Repair that, then restart the OpenCode service /);
  assert.ok(!receipt.includes('host detail'), 'The host\'s error text is not passed on.');
  assert.equal(f.agents.size, 0);
  // The commands that say so were taken away for the load, and the host could not tell which names are free:
  // none is registered on a guess (it would replace a command that may be another plugin's by now).
  assert.deepEqual([...f.commands.keys()], ['pr-setup']);
  // The next /pr-setup finds the host answering again and puts them back.
  assert.match(await f.invoke('pr-setup', '--help'), /^\[AZPR\] SETUP/);
  assert.deepEqual([...f.commands.keys()].sort(), ['pr-setup', ...Object.keys(COMMANDS)].sort());
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR\] RESTART REQUIRED\n[\s\S]*are saved, but AZPR could not load them: OpenCode did not answer while AZPR replaced its commands\./);
  // The settings are this setup's own: its next save tries again.
  const saved = await f.rpc.handlers.save({ changes: { language: 'ja' } });
  assert.deepEqual([saved.ok, saved.status.state], [true, 'ready']);
  assert.ok(f.agents.has('azpr-review-reviewer'));
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR [a-f0-9]{8}\] STARTED/);
});

test('a review command name that another plugin took meanwhile stays its own when a first setup cannot be loaded', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  t.after(await f.setup({ environment }));
  // Another plugin registers /pr-review after AZPR registered the commands that only say "setup required".
  let ran = 0;
  const theirs = { name: 'pr-review', description: 'Another plugin\'s review', async execute() { ran++; } };
  f.commands.set('pr-review', theirs);
  const receipt = await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`);
  assert.match(receipt, /\nAZPR could not load them: Reserved command name conflict: pr-review Repair that, then restart the OpenCode service /);
  assert.equal(f.commands.get('pr-review'), theirs, 'The command that stood in the way was not replaced.');
  await f.commands.get('pr-review').execute({ sessionID: 'origin', prompt: { text: '' } });
  assert.equal(ran, 1);
  // The other review commands say what is wrong, as before.
  assert.deepEqual([...f.commands.keys()].sort(), ['pr-setup', ...Object.keys(COMMANDS)].sort());
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR\] RESTART REQUIRED\n[\s\S]*Reserved command name conflict: pr-review/);
  assert.equal(f.agents.size, 0);
  // Once that plugin is gone, setup's next save loads the settings, and the command is AZPR's.
  f.commands.delete('pr-review');
  assert.match(await f.invoke('pr-setup', '--language en'), /\nAZPR has loaded them: run \/pr-check <PR URL>\./);
  assert.match(await f.invoke('pr-review', '--help'), /^\[AZPR\] \/pr-review <Azure DevOps PR URL>/);

  // Also while AZPR starts without settings: between its look at the commands and its own registration.
  const starting = await fixture(t);
  const register = starting.context.rpc.register;
  starting.context.rpc.register = async (...inputs) => { starting.commands.set('pr-deep', { ...theirs, name: 'pr-deep' }); return register(...inputs); };
  t.after(await starting.setup({ environment: environmentOf(starting) }));
  assert.equal(starting.commands.get('pr-deep').description, 'Another plugin\'s review', 'The command registered meanwhile was not replaced.');
  assert.equal(starting.commands.get('pr-review').description, 'AZPR is not ready here; run /pr-setup to see what it needs');
  assert.deepEqual([...starting.commands.keys()].sort(), ['pr-setup', ...Object.keys(COMMANDS)].sort());

  // A plugin can take the name at any moment, also after AZPR looked and before the runtime does: what is
  // listed is read again before the commands that say so come back.
  const late = await fixture(t);
  t.after(await late.setup({ environment: environmentOf(late) }));
  const original = late.context.command.list;
  let lists = 0;
  late.context.command.list = async () => {
    // The first list is setup's, once its own commands are gone; the second is the runtime's.
    if (++lists === 2) late.commands.set('pr-comment', { ...theirs, name: 'pr-comment' });
    return original();
  };
  assert.match(await late.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${late.pat}"`), /\nAZPR could not load them: Reserved command name conflict: pr-comment /);
  assert.equal(late.commands.get('pr-comment').description, 'Another plugin\'s review', 'The command that arrived late was not replaced either.');
  assert.deepEqual([...late.commands.keys()].sort(), ['pr-setup', ...Object.keys(COMMANDS)].sort());
  assert.equal(late.commands.get('pr-review').description, 'AZPR is not ready here; run /pr-setup to see what it needs');

  // And where the host cannot say which names are taken after the load failed, none is registered on what was
  // known before: the next /pr-setup looks again.
  const silent = await fixture(t);
  t.after(await silent.setup({ environment: environmentOf(silent) }));
  silent.commands.set('pr-review', theirs);
  const listed = silent.context.command.list;
  let asked = 0;
  // Setup's look and the runtime's are answered; the look after the failure is not.
  silent.context.command.list = async () => { if (++asked > 2) throw new Error('host went away'); return listed(); };
  assert.match(await silent.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${silent.pat}"`), /\nAZPR could not load them: Reserved command name conflict: pr-review /);
  assert.deepEqual([...silent.commands.keys()].sort(), ['pr-review', 'pr-setup'], 'Nothing was registered on a guess.');
  assert.equal(silent.commands.get('pr-review'), theirs);
  silent.context.command.list = listed;
  assert.match(await silent.invoke('pr-setup', '--help'), /^\[AZPR\] SETUP/);
  assert.deepEqual([...silent.commands.keys()].sort(), ['pr-setup', ...Object.keys(COMMANDS)].sort(), 'The commands that say what is missing are back');
  assert.equal(silent.commands.get('pr-review'), theirs, 'except under the name that is another plugin\'s.');
});

test('settings that replaced the ones this setup saved are not loaded by its next save: they wait for the restart', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  t.after(await f.setup({ environment }));
  // This setup's first save makes the settings usable, but loading them fails (another plugin has a command name).
  const original = f.context.command.list;
  f.context.command.list = async () => ({ data: [...(await original()).data, { name: 'pr-review', description: 'Another plugin\'s review' }] });
  assert.match(await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`), /\nAZPR could not load them: Reserved command name conflict: pr-review /);
  f.context.command.list = original;
  // Another process then replaces the settings file, with settings this setup never saw.
  const theirs = { ...JSON.parse(await readFile(f.path, 'utf8')), shell: 'ask', afterReview: { review: 'publish', deep: 'publish', quick: 'publish' } };
  await writeFile(f.path, settingsText(theirs), { mode: 0o600 });
  // A save of this setup on top of them does not make them its own: they are not loaded.
  assert.match(await f.invoke('pr-setup', '--language ja'), /\nChanged: Output language\nTo load them, restart the OpenCode service /);
  const saved = await f.rpc.handlers.save({ changes: { report: 'full' } });
  assert.deepEqual([saved.ok, saved.status.state, f.agents.size], [true, 'restart', 0]);
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR\] RESTART REQUIRED\n.*can be used now, but AZPR found no usable settings when OpenCode loaded it for this project directory/);

  // The token is part of what a setup saved: another one in the file these settings name, written by something
  // else after a load that failed, is not loaded by this setup's next save either.
  const h = await fixture(t), own = environmentOf(h);
  t.after(await h.setup({ environment: own }));
  const before = h.context.command.list;
  h.context.command.list = async () => ({ data: [...(await before()).data, { name: 'pr-review', description: 'Another plugin\'s review' }] });
  const first = await h.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT });
  assert.deepEqual([first.ok, first.status.state], [true, 'restart']);
  h.context.command.list = before;
  await writeFile(JSON.parse(await readFile(h.path, 'utf8')).azure.patFile, NEW_TOKEN, { mode: 0o600 });
  const next = await h.rpc.handlers.save({ changes: { language: 'ja' } });
  assert.deepEqual([next.ok, next.status.state, h.agents.size], [true, 'restart', 0], 'The settings text is this setup\'s, the token is not.');

  // Nor is anything this setup's to load while its save leaves the settings unusable: here they name a token
  // file that is not there, and this setup changes one setting.
  const k = await fixture(t), bare = environmentOf(k);
  await mkdir(join(k.root, 'private config'), { mode: 0o700 });
  const missing = join(k.root, 'token to come');
  await writeFile(k.path, settingsText(withMissingSettings({ version: 3, models: { review: { reviewers: ['fixture/model', 'fixture/model'] } }, azure: { organization: 'fixture', pat: '', patFile: missing } }).settings), { mode: 0o600 });
  t.after(await k.setup({ environment: bare }));
  const changed = await k.rpc.handlers.save({ changes: { language: 'ja' } });
  assert.deepEqual([changed.ok, changed.status.state], [true, 'required']);
  // Someone else then puts the token there, which makes them usable; a save of this setup changes nothing about whose they are.
  await writeFile(missing, FAKE_PAT, { mode: 0o600 });
  const later = await k.rpc.handlers.save({ changes: { language: 'ja' } });
  const again = await k.rpc.handlers.save({ changes: { report: 'full' } });
  assert.deepEqual([later.status.state, again.status.state, k.agents.size], ['restart', 'restart', 0]);

  // Whether the settings could be used and which token goes with them is said from one look at the token file:
  // a token that someone else puts there right after that look is not this setup's, whatever it saves.
  const once = await fixture(t), single = environmentOf(once);
  await mkdir(join(once.root, 'private config'), { mode: 0o700 });
  const awaited = join(once.root, 'token that arrives');
  await writeFile(once.path, settingsText(withMissingSettings({ version: 3, models: { review: { reviewers: ['fixture/model', 'fixture/model'] } }, azure: { organization: 'fixture', pat: '', patFile: awaited } }).settings), { mode: 0o600 });
  t.after(await once.setup({ environment: single }));
  let looks = 0, arrived = false, outcome;
  const restore = replaced(t, fsPromises, 'open', open => async (file, ...rest) => {
    if (String(file) !== awaited || arrived) return open(file, ...rest);
    looks++;
    // The look finds no token; the other writer's token is there a moment later.
    try { return await open(file, ...rest); }
    finally { arrived = true; await writeFile(awaited, FAKE_PAT, { mode: 0o600 }); }
  });
  try { outcome = await once.rpc.handlers.save({ changes: { language: 'ja' } }); } finally { restore(); }
  assert.deepEqual([looks, outcome.ok, outcome.status.state, once.agents.size], [1, true, 'restart', 0]);

  // Settings that are switched off while this setup's save is being loaded load nothing, and that is no load.
  const off = await fixture(t), quiet = environmentOf(off);
  t.after(await off.setup({ environment: quiet }));
  const asked = off.context.command.list;
  let switched = false;
  off.context.command.list = async () => {
    if (!switched && await readFile(off.path, 'utf8').then(() => true, () => false)) {
      switched = true;
      await writeFile(off.path, settingsText({ ...JSON.parse(await readFile(off.path, 'utf8')), enabled: false }), { mode: 0o600 });
    }
    return asked();
  };
  const answer = await off.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${off.pat}"`);
  off.context.command.list = asked;
  assert.equal(switched, true);
  assert.match(answer, /\nTo load them, restart the OpenCode service /);
  assert.deepEqual([off.agents.size, (await off.rpc.handlers.status({})).state], [0, 'restart'], 'Nothing was loaded, and setup does not say that anything is ready.');
  assert.deepEqual([...off.commands.keys()].sort(), ['pr-setup', ...Object.keys(COMMANDS)].sort());

  // Or written in the moment this setup's own save ends: what a save leaves is what it wrote, not what a later
  // look at the token file finds.
  const r = await fixture(t), raced = environmentOf(r);
  t.after(await r.setup({ environment: raced, settingsPrepared: async () => {
    // This setup has made its token file and is writing its settings; another writer replaces the token.
    await writeFile(join(raced.XDG_CONFIG_HOME, 'azpr', 'pat-fixture'), NEW_TOKEN, { mode: 0o600 });
  } }));
  const mine = await r.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT });
  assert.deepEqual([mine.ok, mine.status.state, r.agents.size], [true, 'restart', 0], 'The token in the file is not the one this setup saved: nothing is loaded.');
  assert.match(await r.invoke('pr-check', r.azure.prUrl()), /^\[AZPR\] RESTART REQUIRED\n/);

  // Also when they take the file's place in the moment between this setup's save and the load of what it saved.
  const g = await fixture(t), shared = environmentOf(g);
  t.after(await g.setup({ environment: shared }));
  const list = g.context.command.list;
  let swapped = false;
  g.context.command.list = async () => {
    // Asked once the commands that say "setup required" are gone, right before the runtime reads the settings.
    if (!swapped && await readFile(g.path, 'utf8').then(() => true, () => false)) {
      swapped = true;
      await writeFile(g.path, settingsText({ ...JSON.parse(await readFile(g.path, 'utf8')), shell: 'ask' }), { mode: 0o600 });
    }
    return list();
  };
  const receipt = await g.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${g.pat}"`);
  g.context.command.list = list;
  assert.equal(swapped, true);
  assert.match(receipt, /\nTo load them, restart the OpenCode service /);
  assert.equal(g.agents.size, 0, 'What the runtime read was not this setup\'s text: it was unloaded again.');
  assert.deepEqual([...g.commands.keys()].sort(), ['pr-setup', ...Object.keys(COMMANDS)].sort(), 'The commands that say so are back.');
  assert.match(await g.invoke('pr-check', g.azure.prUrl()), /^\[AZPR\] RESTART REQUIRED\n/);
});

test('one setup saves at a time, whichever way it comes in, until the load that follows it has ended', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  t.after(await f.setup({ environment }));
  const list = f.context.command.list;
  let held, release;
  // The load of the first setup waits on the host; meanwhile other saves arrive.
  f.context.command.list = async () => { if (!held) { held = new Promise(resolve => { release = resolve; }); await held; } return list(); };
  const first = f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT });
  for (let turn = 0; turn < 200 && !release; turn++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(typeof release, 'function', 'The first save is loading what it saved.');
  const text = await readFile(f.path, 'utf8');
  assert.equal(await f.invoke('pr-setup', '--language ja'), '[AZPR] Another setup is active.');
  assert.deepEqual(await f.rpc.handlers.save({ changes: { language: 'ja' } }), { ok: false, problem: 'Another setup is being saved.' });
  assert.equal(await readFile(f.path, 'utf8'), text, 'None of them changed what is being loaded.');
  release();
  const saved = await first;
  f.context.command.list = list;
  assert.deepEqual([saved.ok, saved.status.state, f.agents.has('azpr-review-reviewer')], [true, 'ready', true], 'The first setup is loaded as it was saved.');
  // Afterwards the next save has its turn; the settings are in use by then, so it waits for the restart.
  assert.match(await f.invoke('pr-setup', '--language ja'), /\nChanged: Output language\nTo load them, restart the OpenCode service /);
  assert.equal((await f.rpc.handlers.status({})).state, 'restart');
});

test('a token that arrives while /pr-setup --replace checks the model is not that setup\'s own', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  // Settings that are complete but name a token file that is not there: no usable settings when AZPR is loaded.
  await saveSetup(f.context, f.path, f.args);
  await rm(f.pat);
  t.after(await f.setup({ environment }));
  assert.equal((await f.rpc.handlers.status({})).state, 'required');
  const models = f.context.model.list;
  // Another writer supplies the token after this save looked at the file and before it checks it once more.
  f.context.model.list = async () => { await writeFile(f.pat, NEW_TOKEN, { mode: 0o600 }); return models(); };
  const receipt = await f.invoke('pr-setup', '--organization fixture --model fixture/model --replace');
  f.context.model.list = models;
  assert.match(receipt, /^\[AZPR\] SETTINGS SAVED\n[\s\S]*\nTo load them, restart the OpenCode service /);
  assert.deepEqual([f.agents.size, (await f.rpc.handlers.status({})).state], [0, 'restart'], 'The token is someone else\'s: it waits for the restart.');
});

test('putting the commands that say "setup required" back never comes after a load it did not see', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  t.after(await f.setup({ environment }));
  const list = f.context.command.list;
  // A first setup is saved, but the host does not answer while it is loaded: no command is left but /pr-setup.
  f.context.command.list = async () => { throw new Error('host away'); };
  await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`);
  assert.deepEqual([...f.commands.keys()], ['pr-setup']);
  // The host answers again, slowly. /pr-setup --help asks it which names are taken, to put the commands back;
  let answer, asked = 0;
  f.context.command.list = async () => { if (++asked === 1) await new Promise(resolve => { answer = resolve; }); return list(); };
  const help = f.commands.get('pr-setup').execute({ sessionID: 'origin', prompt: { text: '--help' } });
  for (let turn = 0; turn < 200 && !answer; turn++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(typeof answer, 'function');
  // meanwhile a save of the same setup tries the load again.
  const saving = f.rpc.handlers.save({ changes: { language: 'ja' } });
  for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve));
  answer();
  const [saved] = await Promise.all([saving, help]);
  f.context.command.list = list;
  assert.deepEqual([saved.ok, saved.status.state, f.agents.has('azpr-review-reviewer')], [true, 'ready', true]);
  assert.match(await f.invoke('pr-review', '--help'), /^\[AZPR\] \/pr-review <Azure DevOps PR URL>/, 'The review command is the runtime\'s, not one that says "setup required".');
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR [a-f0-9]{8}\] STARTED/);
});

test('a /pr-setup that runs while a first setup is being loaded puts no command in the way of the load', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  t.after(await f.setup({ environment }));
  const list = f.context.command.list;
  let help;
  f.context.command.list = async () => {
    // Asked while the commands that say "setup required" are away for the load: another /pr-setup runs right then.
    if (!help) {
      help = f.commands.get('pr-setup').execute({ sessionID: 'other', prompt: { text: '--help' } });
      for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve));
    }
    return list();
  };
  await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`);
  await help;
  f.context.command.list = list;
  assert.ok(f.reports.some(report => /\nAZPR has loaded them: run \/pr-check <PR URL>\./.test(report)), f.reports.join('\n---\n'));
  assert.ok(f.agents.has('azpr-review-reviewer'));
  assert.match(await f.invoke('pr-review', '--help'), /^\[AZPR\] \/pr-review <Azure DevOps PR URL>/, 'The review command is the runtime\'s.');
});

test('a first setup that cannot be loaded is saved and says why; a host without the RPC keeps the options', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  delete f.context.rpc;
  const cleanup = await f.setup({ environment });
  assert.equal(f.rpc.handlers, null, 'No RPC is registered where the host has none.');
  // Another plugin took a review command's name after AZPR was loaded: the runtime refuses to load beside it.
  const original = f.context.command.list;
  f.context.command.list = async () => ({ data: [...(await original()).data, { name: 'pr-review' }] });
  const receipt = await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`);
  assert.match(receipt, /^\[AZPR\] SETTINGS SAVED\nSettings: .+\nOrganization: fixture; PAT file: .+\nAZPR could not load them: Reserved command name conflict: pr-review Repair that, then restart the OpenCode service /);
  assert.equal(f.agents.size, 0);
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR\] RESTART REQUIRED\n[\s\S]*Reserved command name conflict: pr-review/, 'The commands that say so are back.');
  f.context.command.list = original;
  // The settings are fine by now, and a review command says what stands in the way; setup itself tries again.
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR\] RESTART REQUIRED\n.*are saved, but AZPR could not load them: Reserved command name conflict: pr-review Repair that, then restart/);
  assert.equal(f.agents.size, 0);
  assert.match(await f.invoke('pr-setup', '--language en'), /^\[AZPR\] SETTINGS SAVED\nSettings: .+\nChanged: Output language\nAZPR has loaded them: run \/pr-check <PR URL>\./);
  assert.ok(f.agents.has('azpr-review-reviewer'));
  assert.match(await f.invoke('pr-check', f.azure.prUrl()), /^\[AZPR [a-f0-9]{8}\] STARTED/);
  await cleanup();
  assert.equal(f.commands.size, 0);
  // After it was unloaded, a save that was still under way loads nothing.
  const late = await fixture(t);
  const unload = await late.setup({ environment: environmentOf(late) });
  const save = late.rpc.handlers.save;
  await unload();
  const result = await save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT });
  assert.deepEqual([result.ok, result.status.state, late.agents.size, late.commands.size], [true, 'restart', 0, 0]);
});

// ------------------------------------------------------------------ settings of AZPR 0.4.x (settings version 2)
// Settings as AZPR 0.4.6 left them: three models for /pr-review, /pr-deep off, one quick reviewer, and every
// other setting of that version, several of them not at their defaults. This version neither reads nor changes them.
const legacySettings = (f, change = {}) => ({
  $schema: './settings.schema.json', version: 2,
  models: { _help: { functional: 'Finds defects in what the change does.', risk: 'Finds risks around the change.', verifier: 'Checks every finding.' },
    review: { functional: 'fixture/model', risk: 'fixture/model#high', verifier: 'fixture/verifier', rater: '' },
    deep: { functional: '', risk: '', verifier: '', rater: '' }, quick: { reviewer: 'fixture/model#high' } },
  enabled: true, returnReport: 'full', debug: { enabled: false, directory: '', keepRuns: 5 }, outputLanguage: 'zh-TW', runTimeoutSeconds: null, shell: 'deny',
  progressNotices: false, deletePrivateSessions: true, terminalPanel: 'manual', afterReview: { quick: 'none', review: 'preview', deep: 'preview' },
  azure: { organization: 'fixture', pat: '', patFile: f.pat, concurrency: 4, callTimeoutSeconds: 120, archiveMegabytes: 100, proxy: '', caFile: '', verifyTls: true },
  workflow: { shardFiles: 30, shardFindings: 15, parallelSessions: 8, repairAttempts: 2, stageRetries: 1, stageIdleSeconds: 600 },
  ...change });
/** What every review command says while such settings are there and none were usable at load: the one message, as for any file that cannot be used. */
const REFUSED = f => `[AZPR] SETUP REQUIRED\nNo review or Azure request was started. Settings at ${f.path} cannot be used: ${EARLIER_SETTINGS} ` +
  'Run /pr-setup (in the terminal UI it asks in dialogs; --help shows the options); repair an existing settings file if necessary, then restart the OpenCode service (in a terminal: opencode service restart; if you run opencode serve yourself, restart that process).';
/** What /pr-setup alone and --help say of them: the guide of a setup, with the message as the problem. */
const REFUSED_GUIDE = f => `[AZPR] SETUP REQUIRED\nSettings: ${f.path}\nProblem when OpenCode loaded AZPR: ${EARLIER_SETTINGS}\n\nIn OpenCode's terminal UI, /pr-setup alone asks `;
/** The options of /pr-setup, of a first setup and of one setting each: none of them rewrites such settings. */
const OPTIONS = f => ['--language ja', '--review-model fixture/model', '--quick-model off', '--deep-model fixture/model', '--proxy none', '--ca-file none', '--after-review publish', '--report full',
  '--progress off', '--panel manual', '--debug on', '--language ja --debug on', `--organization fixture --model fixture/model --pat-file "${f.pat}"`,
  `--organization fixture --model fixture/model --pat-file "${f.pat}" --replace`, '--organization other --model fixture/model --replace --language ja'];
/** A fixture whose settings file holds these settings of 0.4.x, as text. */
async function outdated(t, make = legacySettings) {
  const f = await fixture(t);
  const legacy = make(f), text = settingsText(legacy);
  await writeSettingsFile(f, text);
  return { f, environment: environmentOf(f), text };
}

test('settings of AZPR 0.4.x are neither used nor touched: the commands say that this version does not read them, and loading AZPR completes nothing', async t => {
  const f = await fixture(t), environment = environmentOf(f), directory = join(f.root, 'private config');
  await mkdir(directory, { mode: 0o700 });
  // Nothing such settings name is used either: the token file is opened by `readPatFile` alone, and every open of it is counted.
  let tokenOpens = 0;
  replaced(t, fsPromises, 'open', open => async (file, ...rest) => { if (String(file) === f.pat) tokenOpens++; return open(file, ...rest); });
  assert.match(EARLIER_SETTINGS, /^settings\.json is from AZPR 0\.4\.x \(settings version 2\), which this version does not read or change\. Update it with AZPR 0\.6\.1, whose \/pr-setup shows the update and writes it, or move the file away and run \/pr-setup to set AZPR up anew\.$/);
  // As 0.4.6 left them, and as 0.4.1's /pr-setup wrote them (what it asked for and nothing else): 0.4.x could use both.
  for (const legacy of [legacySettings(f), legacyMinimal(f)]) {
    // As a person keeps the file: their own indentation, and a mode other users can read.
    const text = JSON.stringify(legacy, null, 4);
    await writeFile(f.path, text);
    await chmod(f.path, 0o644);
    const before = await lstat(f.path);
    const cleanup = await f.setup({ environment });
    try {
      // No usable settings: every review command only says so, and nothing of the runtime is there.
      assert.deepEqual([...f.commands.keys()], ['pr-setup', ...Object.keys(COMMANDS)]);
      assert.deepEqual([f.agents.size, f.hooks.map(hook => hook.name), await f.context.tool.list()], [0, ['prompt'], []]);
      for (const name of Object.keys(COMMANDS)) {
        assert.equal(f.commands.get(name).description, 'AZPR is not ready here; run /pr-setup to see what it needs');
        assert.equal(await f.invoke(name, f.azure.prUrl()), REFUSED(f), name);
      }
      const status = await f.rpc.handlers.status({});
      assert.deepEqual([status.state, status.problem, status.editable, status.fileProblem, Object.hasOwn(status, 'migration')], ['required', EARLIER_SETTINGS, false, EARLIER_SETTINGS, false]);
      // The file is the file it was: this version has settings it does not name, but they belong to another
      // layout, and the completion at load, also called by itself, adds none of them.
      const after = await lstat(f.path);
      assert.equal(await readFile(f.path, 'utf8'), text);
      assert.deepEqual([after.ino, after.mode & 0o777, after.mtimeMs, after.size], [before.ino, 0o644, before.mtimeMs, before.size], 'It was neither replaced nor written to.');
      assert.ok(withMissingSettings(legacy).added.length > 0);
      assert.deepEqual(await addMissingSettings(f.path), { added: [] });
      assert.deepEqual(await addMissingSettings(f.path, { waitMs: 0, prepared: () => assert.fail('Nothing is prepared for such a file.') }), { added: [] });
      assert.equal(await readFile(f.path, 'utf8'), text);
      assert.equal((await lstat(f.path)).ino, before.ino);
      assert.deepEqual(await readdir(directory), ['settings.json'], 'No lock or temporary file was made.');
      assert.equal(f.azure.state.calls.length, 0);
      // The token file they name was not opened: not at load, not for a command, the status or /pr-setup.
      assert.equal(legacy.azure.patFile, f.pat);
      assert.match(await f.invoke('pr-setup', '--help'), /^\[AZPR\] SETUP REQUIRED\n/);
      assert.equal(tokenOpens, 0, 'The token file that the refused settings name was never opened.');
    } finally { await cleanup(); }
    assert.equal(f.commands.size, 0);
  }
  // Switched off, such settings are left alone like any others: nothing is registered, also not /pr-setup.
  const off = JSON.stringify({ ...legacySettings(f), enabled: false });
  await writeFile(f.path, off);
  const disabled = await f.setup({ environment });
  assert.deepEqual([f.commands.size, f.agents.size, f.rpc.handlers, await readFile(f.path, 'utf8')], [0, 0, null, off]);
  assert.equal(tokenOpens, 0, 'Nor for settings of 0.4.x that are switched off.');
  await disabled();
  // Settings of this version that name the same file are what opens it: the count above is of opens that happen.
  await writeFile(f.path, JSON.stringify(minimalSettings(f)), { mode: 0o600 });
  t.after(await f.setup({ environment }));
  assert.ok(tokenOpens > 0 && f.agents.size > 0, 'Usable settings read their token file.');
  assert.ok(f.reports.every(report => !report.includes(FAKE_PAT)));
});

test('/pr-setup alone and --help show the guide with the message for settings of 0.4.x; no option changes such settings', async t => {
  const { f, environment, text } = await outdated(t);
  t.after(await f.setup({ environment }));
  const shown = await f.invoke('pr-setup', '');
  assert.deepEqual(f.notices.at(-1).metadata, { azpr: { setup: true } }, 'In the terminal UI the dialogs open for this notice, as for every /pr-setup alone.');
  assert.ok(shown.startsWith(REFUSED_GUIDE(f)), shown);
  assert.doesNotMatch(shown, /SETTINGS UPDATE|--migrate|What changes/);
  // --help says the same and asks the terminal UI for nothing.
  assert.equal(await f.invoke('pr-setup', '--help'), shown);
  assert.equal(f.notices.at(-1).metadata, undefined);
  assert.equal(await f.invoke('pr-setup', '  '), shown);
  // No option changes these settings, also not those of a first setup or --replace: each says why, and writes nothing.
  for (const options of OPTIONS(f)) {
    assert.equal(await f.invoke('pr-setup', options), `[AZPR] ${EARLIER_SETTINGS}`, options);
    assert.equal(await readFile(f.path, 'utf8'), text, options);
  }
  // And --migrate, which confirmed the update in 0.5.0 to 0.6.1, is no option.
  for (const options of ['--migrate 0123456789ab', '--migrate']) assert.equal(await f.invoke('pr-setup', options), '[AZPR] Unknown or repeated setup option. Use /pr-setup --help. Never put the PAT itself in a command.', options);
  assert.equal(await readFile(f.path, 'utf8'), text, 'Nothing was written for any of them.');
  assert.deepEqual([await readFile(f.pat, 'utf8'), await readdir(join(f.root, 'private config'))], [FAKE_PAT, ['settings.json']], 'Nor the token, a lock or a file beside the settings.');
  assert.deepEqual([f.agents.size, f.azure.state.calls.length, await f.invoke('pr-review', f.azure.prUrl())], [0, 0, REFUSED(f)]);
  assert.ok(f.reports.every(report => !report.includes(FAKE_PAT)));
});

test('the dialogs\' server part lists nothing to change for settings of 0.4.x, and checks, sends and saves nothing for them', async t => {
  const { f, environment, text } = await outdated(t);
  // The token file as it is before anything is asked of setup: what follows may not write, replace or touch it.
  const tokenFile = await lstat(f.pat);
  t.after(await f.setup({ environment }));
  const { status, validate, check, save } = f.rpc.handlers;
  const refused = await status({});
  assert.deepEqual([refused.version, refused.state, refused.problem, refused.editable, refused.fileProblem, refused.settingsFile, Object.hasOwn(refused, 'migration')],
    [1, 'required', EARLIER_SETTINGS, false, EARLIER_SETTINGS, f.path, false]);
  // The rows are those of no settings at all: nothing of the file is read into them, not its organization, its
  // language (zh-TW) or one of its models.
  assert.deepEqual([refused.organization, rowsOf(refused).language.value, rowsOf(refused).token.saved, rowsOf(refused).token.value], ['', 'en', false, 'not set']);
  assert.deepEqual(['reviewModel', 'quickModel', 'deepModel'].map(id => { const { value, current, entries } = rowsOf(refused)[id]; return [value, current, entries]; }),
    [['not set', '', []], ['off', '', []], ['off', '', []]]);
  assert.ok(!JSON.stringify(refused).includes('fixture/'), 'No model of the file is anywhere in the answer.');
  // Nothing is checked, sent or saved for such settings: not a setting, not a first setup, not a token.
  const REFUSAL = { ok: false, problem: EARLIER_SETTINGS };
  for (const changes of [{ language: 'ja' }, { reviewModel: 'fixture/model' }, { deepModel: 'off' }, { organization: 'fixture', model: 'fixture/model' }, {}]) {
    assert.deepEqual(await validate({ changes }), REFUSAL, JSON.stringify(changes));
    assert.deepEqual(await save({ changes }), REFUSAL, JSON.stringify(changes));
  }
  for (const input of [{}, { token: NEW_TOKEN, organization: 'fixture' }, { changes: { organization: 'fixture', model: 'fixture/model' }, token: NEW_TOKEN }, { changes: { organization: 'other' }, token: NEW_TOKEN }]) {
    assert.deepEqual(await save(input), REFUSAL, JSON.stringify(Object.keys(input)));
  }
  for (const input of [{}, { organization: 'fixture' }, { organization: 'fixture', token: FAKE_PAT }, { organization: 'fixture', token: FAKE_PAT, proxy: 'http://proxy.example:8080' }]) {
    assert.deepEqual(await check(input), { ok: false, fix: '', problem: EARLIER_SETTINGS }, JSON.stringify(Object.keys(input)));
  }
  // An answer that is no text is refused as that, before the file is looked at.
  assert.deepEqual([await save({ token: 7 }), await check({ organization: 7 })], Array(2).fill({ ok: false, fix: '', problem: 'Setup takes each answer as text.' }));
  const tokenAfter = await lstat(f.pat);
  assert.equal(await readFile(f.path, 'utf8'), text, 'Nothing was written for any of them');
  assert.deepEqual([await readFile(f.pat, 'utf8'), tokenAfter.ino, tokenAfter.mtimeMs, tokenAfter.ctimeMs, await readdir(join(f.root, 'private config'))],
    [FAKE_PAT, tokenFile.ino, tokenFile.mtimeMs, tokenFile.ctimeMs, ['settings.json']], 'also not the token, a lock or a file beside the settings.');
  await assert.rejects(lstat(join(environment.XDG_CONFIG_HOME, 'azpr')), { code: 'ENOENT' });
  assert.deepEqual([f.azure.state.calls.length, f.agents.size, f.notices.length], [0, 0, 0]);
});

test('every settings file of 0.4.x, whatever else is in it, is refused with the one message, shows nothing of itself, and is changed by nothing', async t => {
  const { f, environment } = await outdated(t);
  t.after(await f.setup({ environment }));
  const { status, validate, check, save } = f.rpc.handlers;
  const complete = legacySettings(f), SECRET_NAME = 'PRIVATE_TOKEN_0123456789abcdefghijklmnopqrstuvwxyz';
  for (const legacy of [
    { version: 2 },
    { ...complete, shel: 'ask' }, { ...complete, [SECRET_NAME]: '' }, { ...complete, mcp: { concurrency: 2 } },
    { ...complete, outputLanguage: 'Traditional Chinese', afterReview: { quick: 'publish', review: 'publish', deep: 'publish' } },
    { ...complete, azure: { ...complete.azure, concurrency: 99 } }, { ...complete, azure: 'fixture' }, { ...complete, debug: { directory: 'trace' } }, { ...complete, models: [] },
    // Values in a model's place that are none, a token kept in the file, a proxy's user name and password.
    { ...complete, models: { ...complete.models, review: { ...complete.models.review, rater: 'Fixture Rater', verifier: 'PRIVATE_VALUE_0123456789' } } },
    { ...complete, models: { ...complete.models, review: { ...complete.models.review, functional: FAKE_PAT } , quick: { reviewer: 'Quick Model' } } },
    { ...complete, azure: { ...complete.azure, pat: FAKE_PAT, patFile: '', proxy: 'http://user:pw-secret@proxy.example:8080' } },
    // A group that names reviewers already, as this version writes one.
    { ...complete, models: { review: { reviewers: ['fixture/model', 'fixture/model'] }, quick: { reviewers: ['fixture/model'] } } },
  ]) {
    const text = JSON.stringify(legacy), name = text.slice(0, 60);
    await writeFile(f.path, text, { mode: 0o600 });
    // Not read at all: the review commands give the one message, whatever else the file holds.
    assert.equal(await f.invoke('pr-review', f.azure.prUrl()), REFUSED(f), name);
    const answer = await status({});
    assert.deepEqual([answer.state, answer.editable, answer.fileProblem, Object.hasOwn(answer, 'migration')], ['required', false, EARLIER_SETTINGS, false], name);
    const shown = await f.invoke('pr-setup', '');
    assert.ok(shown.startsWith(REFUSED_GUIDE(f)), name);
    for (const said of [JSON.stringify(answer), shown, ...f.reports]) assert.doesNotMatch(said, /PRIVATE_|Fixture Rater|Quick Model|fixture-pat|pw-secret/, 'What is shown holds nothing of the file.');
    // Changed by nothing: no option, no answer of the dialogs, no completion at load.
    for (const options of ['--language ja', '--review-model fixture/model', `--organization fixture --model fixture/model --pat-file "${f.pat}"`, `--organization fixture --model fixture/model --pat-file "${f.pat}" --replace`]) {
      assert.equal(await f.invoke('pr-setup', options), `[AZPR] ${EARLIER_SETTINGS}`, `${name}: ${options}`);
    }
    for (const input of [{ changes: { language: 'ja' } }, { changes: { organization: 'fixture', model: 'fixture/model' }, token: NEW_TOKEN }, { token: NEW_TOKEN, organization: 'fixture' }]) {
      assert.deepEqual(await save(input), { ok: false, problem: EARLIER_SETTINGS }, name);
    }
    assert.deepEqual([await validate({ changes: { language: 'ja' } }), await check({ organization: 'fixture' })], [{ ok: false, problem: EARLIER_SETTINGS }, { ok: false, fix: '', problem: EARLIER_SETTINGS }], name);
    assert.deepEqual(await addMissingSettings(f.path), { added: [] }, name);
    assert.deepEqual([await readFile(f.path, 'utf8'), await readFile(f.pat, 'utf8'), f.azure.state.calls.length, f.agents.size], [text, FAKE_PAT, 0, 0], name);
  }
  // A text that is no JSON object with unique keys is no settings file of any version: it is repaired by hand, as always.
  for (const text of ['{"version":2,"version":2}', '[{"version":2}]', '{"version":2,']) {
    await writeFile(f.path, text, { mode: 0o600 });
    const answer = await status({});
    assert.deepEqual([answer.state, answer.editable, answer.fileProblem, answer.migration], ['required', false, 'settings.json must be a JSON object without duplicate keys; repair it manually before setup.', undefined], text);
    assert.match(await f.invoke('pr-setup', '--language ja'), /^\[AZPR\] settings\.json must be a JSON object without duplicate keys; repair it manually before setup\.$/, text);
    assert.equal(await readFile(f.path, 'utf8'), text);
  }
  assert.ok(f.reports.every(report => !report.includes(SECRET_NAME) && !report.includes(FAKE_PAT)));
});

test('settings of 0.4.x behind a symbolic link or with a second name are refused as they are, and nothing is written to their target', async t => {
  // Settings that a link names (a dotfiles directory, say): the runtime reads through it, so the review commands
  // know the settings to be of 0.4.x. Setup refuses such a file as it is, and writes nothing to its target.
  const { f, environment, text } = await outdated(t), real = join(f.root, 'dotfiles.json');
  await writeFile(real, text, { mode: 0o600 });
  await rm(f.path);
  await symlink(real, f.path);
  t.after(await f.setup({ environment }));
  assert.equal(await f.invoke('pr-review', f.azure.prUrl()), REFUSED(f));
  const linked = await f.rpc.handlers.status({});
  assert.deepEqual([linked.editable, linked.fileProblem], [false, 'Setup refuses a symbolic link for settings.json.']);
  assert.deepEqual(await f.rpc.handlers.save({ changes: { language: 'ja' } }), { ok: false, problem: 'Setup refuses a symbolic link for settings.json.' });
  assert.equal(await f.invoke('pr-setup', '--language ja'), '[AZPR] Setup refuses a symbolic link for settings.json.');
  assert.deepEqual(await addMissingSettings(f.path), { added: [] });
  assert.deepEqual([await readFile(real, 'utf8'), (await lstat(f.path)).isSymbolicLink(), (await readdir(join(f.root, 'private config'))).sort()], [text, true, ['settings.json']]);
  // The same for a file that has a second name elsewhere.
  await rm(f.path);
  await fsPromises.link(real, f.path);
  const named = await f.rpc.handlers.status({});
  assert.deepEqual([named.editable, named.fileProblem], [false, 'Setup requires a regular settings file owned by you, without hard links.']);
  assert.equal(await f.invoke('pr-setup', '--language ja'), '[AZPR] Setup requires a regular settings file owned by you, without hard links.');
  assert.deepEqual([await readFile(real, 'utf8'), (await lstat(real)).nlink, f.agents.size], [text, 2, 0]);
});

test('settings of 0.4.x that take the place of settings in use: the runtime keeps what it read, and setup changes nothing', async t => {
  // A process whose settings are in use, and settings of 0.4.x that take their place (a backup put back, say).
  const h = await fixture(t), own = environmentOf(h);
  await saveSetup(h.context, h.path, h.args);
  t.after(await h.setup({ environment: own }));
  assert.equal((await h.rpc.handlers.status({})).state, 'ready');
  const text = settingsText(legacySettings(h));
  await writeFile(h.path, text, { mode: 0o600 });
  const refused = await h.rpc.handlers.status({});
  assert.deepEqual([refused.state, refused.problem, refused.editable, refused.fileProblem, Object.hasOwn(refused, 'migration')], ['restart', '', false, EARLIER_SETTINGS, false]);
  assert.deepEqual(await h.rpc.handlers.save({ changes: { language: 'ja' } }), { ok: false, problem: EARLIER_SETTINGS });
  assert.equal(await h.invoke('pr-setup', '--language ja'), `[AZPR] ${EARLIER_SETTINGS}`);
  assert.equal(await h.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${h.pat}" --replace`), `[AZPR] ${EARLIER_SETTINGS}`);
  // The guide of a process whose own settings are in use names no problem of the load, and says what the file is now.
  for (const options of ['', '--help']) assert.ok((await h.invoke('pr-setup', options)).startsWith(`[AZPR] SETUP\nSettings: ${h.path}\nProblem now: ${EARLIER_SETTINGS}\n\nIn OpenCode's terminal UI, `), options);
  assert.equal(await readFile(h.path, 'utf8'), text);
  // The runtime refuses new runs over a settings file that changed since it read it, as for any change.
  await h.invoke('pr-check', h.azure.prUrl());
  for (let attempt = 0; attempt < 200 && !h.reports.some(report => /settings\.json changed since OpenCode loaded it/.test(report)); attempt++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.match(h.reports.at(-1), /settings\.json changed since OpenCode loaded it\. Restart the OpenCode service/);
  assert.equal(h.azure.state.calls.length, 0);
});

// What stands in a model's place and is no model ID is named, never returned: a token that was pasted into the
// wrong place is in no answer of the server part, neither in a row's value, its current text nor its entries, for
// settings of 0.4.x (which are not read into rows at all) and of this version alike.
test('a token pasted where a model goes is named, never returned: also not in a row of the dialogs\' server part', async t => {
  /** The rows of a status answer that hold the token, with the fields it is in. */
  const echoed = status => status.rows.filter(row => JSON.stringify(row).includes(FAKE_PAT)).map(row => [row.id, Object.keys(row).filter(key => JSON.stringify(row[key]).includes(FAKE_PAT))]);
  // Settings of 0.4.x: the token where the first reviewer's model goes, and the quick reviewer's.
  const old = await outdated(t, f => legacySettings(f, { models: { review: { functional: FAKE_PAT, risk: 'fixture/model#high', verifier: 'fixture/verifier', rater: '' }, quick: { reviewer: FAKE_PAT } } }));
  t.after(await old.f.setup({ environment: old.environment }));
  const offered = await old.f.rpc.handlers.status({});
  // Such settings are refused with the one message, and no notice shows the token.
  assert.deepEqual([offered.editable, offered.fileProblem], [false, EARLIER_SETTINGS]);
  for (const notice of [await old.f.invoke('pr-setup', ''), await old.f.invoke('pr-review', old.f.azure.prUrl())]) assert.ok(!notice.includes(FAKE_PAT));
  // Settings of this version: the token as an entry of the review models.
  const now = await fixture(t);
  await writeSettingsFile(now, JSON.stringify({ version: 3, models: { review: { reviewers: [FAKE_PAT, 'fixture/model'] } }, azure: { organization: 'fixture', pat: '', patFile: now.pat } }));
  t.after(await now.setup({ environment: environmentOf(now) }));
  for (const notice of [await now.invoke('pr-setup', '--help'), await now.invoke('pr-review', now.azure.prUrl())]) assert.ok(!notice.includes(FAKE_PAT));
  const listed = await now.rpc.handlers.status({});
  assert.deepEqual({ outdated: echoed(offered), current: echoed(listed) }, { outdated: [], current: [] }, 'Rows of the status answer hold the token.');
});

test('a settings file of another user is not replaced when AZPR loads', async t => {
  const f = await fixture(t), minimal = JSON.stringify(minimalSettings(f)), user = process.getuid();
  await writeSettingsFile(f, minimal);
  const mocked = t.mock.method(process, 'getuid', () => user + 1);
  const foreign = await addMissingSettings(f.path);
  mocked.mock.restore();
  // The directory is another user's here as well, which has a message of its own: this one is the file's.
  assert.deepEqual([foreign.added, foreign.problem], [[], 'Setup requires a regular settings file owned by you, without hard links.'], 'The file\'s owner was not looked at.');
  assert.equal(await readFile(f.path, 'utf8'), minimal);
  assert.ok((await addMissingSettings(f.path)).added.length > 0, 'The same file is completed for the user who owns it.');
});

test('the settings file is replaced as a whole, by a load and by /pr-setup: who has it open still reads the old text', async t => {
  const f = await fixture(t), minimal = JSON.stringify(minimalSettings(f));
  await writeSettingsFile(f, minimal);
  const writers = { 'a load': () => addMissingSettings(f.path), '/pr-setup': () => saveSetup(f.context, f.path, { ...f.args, '--replace': true, '--organization': 'changed' }) };
  for (const [writer, write] of Object.entries(writers)) {
    const before = await readFile(f.path, 'utf8'), reader = await fsPromises.open(f.path, 'r');
    try {
      await write();
      assert.notEqual(await readFile(f.path, 'utf8'), before, `${writer} wrote the file`);
      assert.equal(await reader.readFile('utf8'), before, `${writer} wrote into the file that was there instead of putting a whole one in its place`);
    } finally { await reader.close(); }
  }
});

// The hooks of tools and permissions, which the fixture's host takes without a record of them.
function admissionHooksOf(f) {
  const registered = [];
  const hook = domain => async (name, callback) => { const entry = { name: `${domain}:${name}`, callback }; registered.push(entry); return { dispose() { registered.splice(registered.indexOf(entry), 1); } }; };
  f.context.tool.hook = hook('tool');
  f.context.permission = { hook: hook('permission') };
  return () => registered.map(entry => entry.name);
}

test('switched off, the server part registers no tool, and nothing else either', async t => {
  const f = await fixture(t), admission = admissionHooksOf(f);
  await writeSettingsFile(f, JSON.stringify({ ...minimalSettings(f), enabled: false }));
  t.after(await f.setup());
  assert.deepEqual(await f.context.tool.list(), [], 'A process that is switched off registered a tool.');
  assert.deepEqual([[...f.commands.keys()], [...f.agents.keys()], f.hooks, admission(), f.rpc.handlers], [[], [], [], [], null]);
});

test('a process without usable settings registers no hook for tools or permissions: these come with the runtime', async t => {
  const f = await fixture(t), admission = admissionHooksOf(f), environment = environmentOf(f);
  for (const text of ['{ "version": 3, ', JSON.stringify(legacyMinimal(f))]) {
    await writeSettingsFile(f, text);
    const unload = await f.setup({ environment });
    assert.deepEqual(admission(), [], `An admission hook without the runtime, with the settings ${text}`);
    await unload();
  }
  await rm(f.path);
  t.after(await f.setup({ environment }));
  assert.deepEqual(admission(), [], 'An admission hook without the runtime, before a first setup.');
  assert.match(await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`), /AZPR has loaded them/);
  assert.ok(admission().includes('tool:execute.before') && admission().includes('permission:evaluate'), 'The runtime brings them.');
});


test('every notice of the runtime is steered and wakes no session: STARTED, progress, reports and receipts', async t => {
  // The runtime's own fixture: it keeps each notice as the host was given it.
  const { fixture: runtimeFixture } = await import('./runtime-fixture.mjs');
  const f = await runtimeFixture(t, { settings(s) { s.progressNotices = true; } });
  assert.match(await f.command('pr-check'), /\] READY/);
  const receipt = await f.command();
  assert.match(receipt, /\] COMPLETE/);
  assert.match(await f.command('pr-comment', /^\[AZPR ([a-f0-9]{8})\]/.exec(receipt)[1]), /\] PREVIEW/);
  for (const kind of [/\] STARTED/, /\] PROGRESS/, /\] READY/, /\] COMPLETE/, /\] PREVIEW/]) assert.ok(f.notices.some(notice => kind.test(notice.text)), `No notice of the kind ${kind}.`);
  const first = text => text.split('\n')[0];
  assert.deepEqual(f.notices.filter(notice => notice.resume !== false).map(notice => first(notice.text)), [], 'A notice of the runtime wakes the session it is left in.');
  assert.deepEqual(f.notices.filter(notice => notice.delivery !== 'steer').map(notice => first(notice.text)), [], 'A notice of the runtime is queued: a turn of the session\'s model for each.');
});

// Settings that are complete, but name a token file that is not there: another writer puts it there right after the
// first look at it. Returns whether that happened, once `work` is done.
async function tokenArrives(t, f, work) {
  const awaited = join(f.root, 'token that arrives');
  await writeSettingsFile(f, settingsText(withMissingSettings({ ...minimalSettings(f), azure: { organization: 'fixture', pat: '', patFile: awaited } }).settings));
  t.after(await f.setup({ environment: environmentOf(f) }));
  let arrived = false;
  const restore = replaced(t, fsPromises, 'open', open => async (file, ...rest) => {
    if (String(file) !== awaited || arrived) return open(file, ...rest);
    try { return await open(file, ...rest); }
    finally { arrived = true; await writeFile(awaited, FAKE_PAT, { mode: 0o600 }); }
  });
  try { await work(); } finally { restore(); }
  return arrived;
}

test('a save that writes nothing makes no settings its own, also where they become usable during it', async t => {
  const f = await fixture(t);
  let saved, before;
  assert.equal(await tokenArrives(t, f, async () => { before = await readFile(f.path, 'utf8'); saved = await f.rpc.handlers.save({ changes: {} }); }), true);
  assert.equal(await readFile(f.path, 'utf8'), before, 'The save wrote nothing.');
  assert.deepEqual([saved.ok, saved.status.state, f.agents.size], [true, 'restart', 0], 'A save that wrote nothing loaded settings that another writer made usable.');
});

test('/pr-setup with options says from one look at the token file whether the settings could be used and which token they had', async t => {
  const f = await fixture(t);
  let receipt;
  assert.equal(await tokenArrives(t, f, async () => { receipt = await f.invoke('pr-setup', '--language ja'); }), true);
  assert.match(receipt, /\nChanged: Output language\nTo load them, restart the OpenCode service /, 'A token that arrived after the look counted as this setup\'s own.');
  assert.equal(f.agents.size, 0);
});

// Another writer replaces the settings text the moment a setup has put its own in place.
function settingsReplaced(t, f) {
  const seen = { replaced: false };
  seen.restore = replaced(t, fsPromises, 'link', link => async (from, to) => {
    await link(from, to);
    if (String(to) !== f.path) return;
    seen.replaced = true;
    await writeFile(f.path, settingsText({ ...JSON.parse(await readFile(f.path, 'utf8')), shell: 'ask' }), { mode: 0o600 });
  });
  return seen;
}

test('a first save goes by the settings text it wrote, not by what the file holds after it, whichever way it comes in', async t => {
  const ways = {
    'the dialogs\' save': f => f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT }),
    '/pr-setup with options': f => f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`),
  };
  for (const [way, save] of Object.entries(ways)) {
    const f = await fixture(t);
    t.after(await f.setup({ environment: environmentOf(f) }));
    const other = settingsReplaced(t, f);
    try { await save(f); } finally { other.restore(); }
    assert.deepEqual([other.replaced, JSON.parse(await readFile(f.path, 'utf8')).shell], [true, 'ask'], way);
    assert.deepEqual([f.agents.size, (await f.rpc.handlers.status({})).state], [0, 'restart'], `${way} took another writer's settings for its own.`);
  }
});

test('settings or a token that took the place of the saved ones before the load are not loaded even for a moment', async t => {
  const token = environment => join(environment.XDG_CONFIG_HOME, 'azpr', 'pat-fixture');
  for (const what of ['settings', 'token']) {
    const f = await fixture(t), environment = environmentOf(f), transform = f.context.agent.transform;
    let loads = 0;
    f.context.agent.transform = async callback => { loads++; return transform(callback); };
    t.after(await f.setup({ environment, ...(what === 'token' ? { settingsPrepared: () => writeFile(token(environment), NEW_TOKEN, { mode: 0o600 }) } : {}) }));
    const other = what === 'settings' ? settingsReplaced(t, f) : undefined;
    let saved;
    try { saved = await f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT }); } finally { other?.restore(); }
    assert.deepEqual([saved.ok, saved.status.state], [true, 'restart'], what);
    if (what === 'token') assert.equal(await readFile(token(environment), 'utf8'), NEW_TOKEN);
    assert.equal(loads, 0, `Another writer's ${what} were loaded before they were compared.`);
  }
});

test('/pr-setup with options keeps its turn until the load that follows it has ended', async t => {
  const f = await fixture(t);
  t.after(await f.setup({ environment: environmentOf(f) }));
  const list = f.context.command.list;
  let reached, release;
  const loading = new Promise(resolve => { reached = resolve; }), held = new Promise(resolve => { release = resolve; });
  f.context.command.list = async () => { reached('loading'); await held; return list(); };
  const first = f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`);
  assert.equal(await Promise.race([loading, first]), 'loading');
  const text = await readFile(f.path, 'utf8');
  // A save that is refused ends at once. One that got the turn would wait for the held load: it is let go then, so
  // that this fails by what is asserted.
  const letGo = setTimeout(release, 2000);
  const second = await f.rpc.handlers.save({ changes: { language: 'ja' } });
  const third = await f.invoke('pr-setup', '--language ja');
  const during = await readFile(f.path, 'utf8');
  clearTimeout(letGo);
  release();
  const receipt = await first;
  assert.deepEqual([second, third], [{ ok: false, problem: 'Another setup is being saved.' }, '[AZPR] Another setup is active.'], 'Another save had the turn during the load.');
  assert.equal(during, text, 'What is being loaded was changed.');
  assert.match(receipt, /\nAZPR has loaded them: run \/pr-check <PR URL>\./);
});

test('a load of the plugin waits for the one that writes the settings file, and completes it afterwards', async t => {
  const f = await fixture(t), lock = `${f.path}.setup.lock`;
  await writeSettingsFile(f, JSON.stringify(minimalSettings(f)));
  await writeFile(lock, '');
  // The other writer is done right after this load found its lock.
  let found = 0;
  const restore = replaced(t, fsPromises, 'open', open => async (file, ...rest) => {
    if (String(file) !== lock || found) return open(file, ...rest);
    try { return await open(file, ...rest); } finally { found++; await rm(lock); }
  });
  try { t.after(await f.setup()); } finally { restore(); }
  assert.equal(found, 1);
  assert.deepEqual(withMissingSettings(JSON.parse(await readFile(f.path, 'utf8'))).added, [], 'The load gave way at once to the one that wrote.');
  assert.match(await checkReport(f), /\| Settings \| ok \| \d+ setting\(s\) the settings file left out were added to it when AZPR loaded/);
});

// Complete settings with these values under `azure`, in use from the start.
async function loadedWith(t, f, azure) {
  await writeSettingsFile(f, settingsText(withMissingSettings({ ...minimalSettings(f), azure: { organization: 'fixture', pat: '', patFile: '', ...azure } }).settings));
  t.after(await f.setup({ environment: environmentOf(f) }));
}

test('/pr-setup with options never writes the PAT file: a first setup, a replacement and a single option leave it as the person made it', async t => {
  const f = await fixture(t), environment = environmentOf(f);
  // As an editor saves it: with a final newline, which the token is read without.
  await writeFile(f.pat, `${FAKE_PAT}\n`, { mode: 0o600 });
  const look = async () => { const { ino, mtimeNs } = await lstat(f.pat, { bigint: true }); return { text: await readFile(f.pat, 'utf8'), ino, mtimeNs }; };
  const before = await look();
  for (const [what, options] of [['a first setup', f.args], ['--replace that names the file', { ...f.args, '--replace': true }],
    ['--replace that keeps the file', { '--organization': 'elsewhere', '--model': 'fixture/model', '--replace': true }], ['a single option', { '--language': 'ja' }]]) {
    assert.equal((await saveSetup(f.context, f.path, options, environment)).patFile, f.pat, what);
    assert.deepEqual(await look(), before, `${what} wrote the person's PAT file.`);
  }
});

test('/pr-setup --replace with another --pat-file leaves the earlier PAT file where it is', async t => {
  const f = await fixture(t), other = join(f.root, 'other pat file');
  await writeFile(other, NEW_TOKEN, { mode: 0o600 });
  await saveSetup(f.context, f.path, f.args);
  await saveSetup(f.context, f.path, { ...f.args, '--pat-file': other, '--replace': true });
  assert.equal(JSON.parse(await readFile(f.path, 'utf8')).azure.patFile, other);
  assert.equal(await readFile(f.pat, 'utf8').catch(error => error.code), FAKE_PAT, 'The earlier PAT file was taken away or changed.');
});

test('a token that the settings hold themselves does not pass to another organization either', async t => {
  const f = await fixture(t);
  await loadedWith(t, f, { pat: FAKE_PAT });
  const before = await readFile(f.path, 'utf8');
  assert.deepEqual(await f.rpc.handlers.save({ changes: { organization: 'elsewhere' } }),
    { ok: false, problem: 'The saved token was saved for the organization "fixture". Another organization needs a token of its own: enter it together with the organization.' });
  assert.equal(await readFile(f.path, 'utf8'), before);
});

test('a token that comes with another organization is refused when it was checked for a different one', async t => {
  const f = await fixture(t);
  await loadedWith(t, f, { patFile: f.pat });
  const before = await readFile(f.path, 'utf8'), files = await readdir(f.root);
  assert.deepEqual(await f.rpc.handlers.save({ changes: { organization: 'elsewhere' }, token: NEW_TOKEN, organization: 'fixture' }),
    { ok: false, problem: 'The token was checked for the organization "fixture", but the settings name "elsewhere" now. Nothing was saved; run /pr-setup again.' });
  assert.deepEqual([await readFile(f.path, 'utf8'), await readFile(f.pat, 'utf8'), await readdir(f.root)], [before, FAKE_PAT, files], 'A refused token was written.');
});

test('a new token also replaces a token file that others may read, which is owner-only afterwards', async t => {
  const f = await fixture(t);
  await loadedWith(t, f, { patFile: f.pat });
  await chmod(f.pat, 0o644);
  assert.equal((await f.rpc.handlers.save({ token: NEW_TOKEN, organization: 'fixture' })).ok, true);
  assert.deepEqual([JSON.parse(await readFile(f.path, 'utf8')).azure.patFile, await readFile(f.pat, 'utf8'), await mode(f.pat)], [f.pat, NEW_TOKEN, 0o600],
    'The exposed token file was left as it was.');
});

test('/pr-setup alone is marked for the dialogs also while usable settings are loaded', async t => {
  const f = await fixture(t);
  await loadedWith(t, f, { patFile: f.pat });
  assert.equal((await f.rpc.handlers.status({})).state, 'ready');
  await f.invoke('pr-setup', '');
  assert.deepEqual(f.notices.at(-1).metadata, { azpr: { setup: true } });
});

test('the notice of a refused /pr-setup option is not marked: no dialog opens over what it says', async t => {
  const f = await fixture(t);
  t.after(await f.setup({ environment: environmentOf(f) }));
  for (const [options, problem] of [['--language zh-TW', /^\[AZPR\] There are no settings yet\./], ['--token abc', /^\[AZPR\] Unknown or repeated setup option\./], ['--language', /^\[AZPR\] A setup option needs a value\./]]) {
    assert.match(await f.invoke('pr-setup', options), problem);
    assert.equal(f.notices.at(-1).metadata, undefined, `The refusal of ${options} was marked.`);
  }
});

test('the check of the saved token uses the one the settings hold themselves when they name no token file', async t => {
  const f = await fixture(t);
  await loadedWith(t, f, { pat: NEW_TOKEN });
  f.azure.state.pat = NEW_TOKEN;
  assert.equal(rowsOf(await f.rpc.handlers.status({})).token.saved, true);
  assert.deepEqual(await f.rpc.handlers.check({ organization: 'fixture' }), { ok: true, organization: 'fixture' });
  assert.equal(f.azure.state.calls.length, 1);
});

test('the saved token is the one in the token file where the settings also hold one themselves', async t => {
  const f = await fixture(t);
  await loadedWith(t, f, { pat: NEW_TOKEN, patFile: f.pat });
  assert.ok(rowsOf(await f.rpc.handlers.status({})).token.description.endsWith(` The saved token is in ${f.pat}.`));
  // The fake service accepts the token of the file alone.
  f.azure.state.pat = FAKE_PAT;
  assert.deepEqual(await f.rpc.handlers.check({ organization: 'fixture' }), { ok: true, organization: 'fixture' }, 'The check sent the token of azure.pat.');
});

test('the settings never name another organization with the earlier token file, also not between two writes of one save', async t => {
  const f = await fixture(t), pairs = [];
  await loadedWith(t, f, { patFile: f.pat });
  // Every text that is put in the place of the settings file, by whichever call.
  const watch = name => replaced(t, fsPromises, name, original => async (from, to, ...rest) => {
    const result = await original(from, to, ...rest);
    if (String(to) === f.path) { const { organization, patFile } = JSON.parse(await readFile(f.path, 'utf8')).azure; pairs.push([organization, patFile]); }
    return result;
  });
  const restore = ['link', 'rename'].map(watch);
  try { assert.equal((await f.rpc.handlers.save({ changes: { organization: 'elsewhere' }, token: NEW_TOKEN })).ok, true); } finally { restore.forEach(put => put()); }
  assert.deepEqual(pairs, [['elsewhere', join(f.root, 'pat-elsewhere')]], 'Organization and token file were not switched in one write.');
});

/** The fixture with settings that are saved and loaded: its organization is "fixture", its token FAKE_PAT in `f.pat`. */
async function loadedFixture(t, extra = {}) {
  const f = await fixture(t);
  await saveSetup(f.context, f.path, f.args);
  t.after(await f.setup({ environment: environmentOf(f), ...extra }));
  return f;
}

test('a new token file that was made stays, and the save is reported as done, when its temporary file cannot be removed', async t => {
  const f = await fixture(t);
  t.after(await f.setup({ environment: environmentOf(f) }));
  const { result, failed } = await withFailingUnlink(t, path => /\/azpr\/pat\.[0-9a-f-]+\.tmp$/.test(path),
    () => f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT }));
  assert.equal(failed, 1, 'The cleanup failed after the token file was made.');
  assert.deepEqual([result.ok, result.problem, result.status?.state], [true, undefined, 'ready'], 'A token file that was made was reported as failed.');
  const { organization, patFile } = JSON.parse(await readFile(f.path, 'utf8')).azure;
  assert.deepEqual([organization, await readFile(patFile, 'utf8')], ['fixture', FAKE_PAT]);
});

test('a save is reported as done when the setup lock cannot be removed after it', async t => {
  const f = await fixture(t);
  t.after(await f.setup({ environment: environmentOf(f) }));
  const { result, failed } = await withFailingUnlink(t, path => path === `${f.path}.setup.lock`,
    () => f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT }));
  assert.equal(failed, 1, 'The lock could not be removed.');
  assert.deepEqual([result.ok, result.problem, result.status?.state], [true, undefined, 'ready'], 'A save that took place was reported as failed for its lock.');
  const { organization, patFile } = JSON.parse(await readFile(f.path, 'utf8')).azure;
  assert.deepEqual([organization, await readFile(patFile, 'utf8')], ['fixture', FAKE_PAT]);
});

test('whoever reads the settings and the token file they name at any step of a save has the token of that organization', async t => {
  const f = await loadedFixture(t), pairs = new Set();
  const look = async () => {
    const { organization, patFile } = JSON.parse(await readFile(f.path, 'utf8')).azure;
    pairs.add(`${organization}: ${await readFile(patFile, 'utf8').catch(error => error.code)}`);
  };
  // Before and after everything the save does to a file.
  const restore = ['open', 'link', 'rename', 'unlink'].map(name => replaced(t, fsPromises, name, original => async (...args) => {
    await look();
    try { return await original(...args); } finally { await look(); }
  }));
  try { assert.equal((await f.rpc.handlers.save({ changes: { organization: 'elsewhere' }, token: NEW_TOKEN })).ok, true); }
  finally { restore.forEach(put => put()); }
  assert.deepEqual([...pairs], [`fixture: ${FAKE_PAT}`, `elsewhere: ${NEW_TOKEN}`], 'A reader during the save had one organization with the token of another.');
});

test('another organization and the name of its token file are put into the settings file by one write', async t => {
  const f = await loadedFixture(t), writes = [];
  const restore = replaced(t, fsPromises, 'rename', rename => async (from, to) => {
    await rename(from, to);
    if (String(to) === f.path) writes.push(JSON.parse(await readFile(f.path, 'utf8')).azure);
  });
  try { assert.equal((await f.rpc.handlers.save({ changes: { organization: 'elsewhere' }, token: NEW_TOKEN })).ok, true); } finally { restore(); }
  assert.deepEqual(writes.map(azure => [azure.organization, azure.patFile]), [['elsewhere', join(f.root, 'pat-elsewhere')]], 'The settings file was not written exactly once, with both.');
});

test('an access check that gets no answer in time says so, and offers the proxy', async t => {
  // A network that never answers: the request ends only when the check gives it up.
  const fetch = (_url, init) => new Promise((_resolve, reject) => { init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }); });
  const f = await fixture(t);
  t.after(await f.setup({ environment: environmentOf(f), fetch, checkTimeoutMs: 20 }));
  const { check } = f.rpc.handlers;
  assert.deepEqual(await check({ organization: 'fixture', token: FAKE_PAT }),
    { ok: false, fix: 'proxy', problem: 'Azure DevOps did not answer within 20 seconds. This network may need a proxy.' });
  assert.deepEqual(await check({ organization: 'fixture', token: FAKE_PAT, proxy: 'http://proxy.example:8080' }),
    { ok: false, fix: 'proxy', problem: 'Azure DevOps did not answer within 20 seconds.' }, 'With a proxy, none is suggested.');
});

test('/pr-setup takes the options of a first setup and one for each row of the dialogs, and no other', async t => {
  const f = await loadedFixture(t);
  // An option has to be written somewhere in the source to be taken: each word there that looks like one is tried.
  const words = [...new Set((await readFile(new URL('../src/setup.mjs', import.meta.url), 'utf8')).match(/--[a-z][a-z-]*/g))];
  const taken = words.filter(word => {
    try { return parseSetupArguments(word) !== null; } catch (error) { return !error.message.includes('Unknown or repeated setup option'); }
  });
  const listed = (await f.invoke('pr-setup', '--help')).match(/ is changed without --replace: (.+?)\. A model takes /)[1].match(/--[a-z-]+/g);
  assert.deepEqual(taken.sort(), ['--organization', '--model', '--pat-file', '--replace', ...listed].sort(), 'An option is taken that no row has.');
  const rows = (await f.rpc.handlers.status({})).rows.filter(row => !['organization', 'token'].includes(row.id));
  assert.equal(listed.length, rows.length, 'Every other row has its option.');
});

test('the dialogs\' server part checks and saves no setting that is not one of its rows', async t => {
  const f = await loadedFixture(t), { status, validate, save } = f.rpc.handlers;
  const before = await readFile(f.path, 'utf8'), rows = (await status({})).rows.map(row => row.id);
  const names = value => value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).flatMap(([name, inner]) => [name, ...names(inner)]) : [];
  const others = [...new Set(names(JSON.parse(before)))].filter(name => !rows.includes(name));
  for (const name of ['concurrency', 'callTimeoutSeconds', 'archiveMegabytes', 'verifyTls', 'patFile', 'enabled']) assert.ok(others.includes(name), name);
  for (const name of others) for (const [method, handler] of Object.entries({ validate, save })) {
    assert.deepEqual(await handler({ changes: { [name]: '7' } }), { ok: false, fix: '', problem: 'Setup does not know one of the settings it was given.' }, `${method} took ${name}, which is no row`);
  }
  assert.equal(await readFile(f.path, 'utf8'), before);
});

test('an option of /pr-setup takes and refuses the same answers as the dialog of its row, and saves the same', async t => {
  const f = await loadedFixture(t), base = await readFile(f.path, 'utf8'), ca = join(f.root, 'ca.pem');
  await writeFile(ca, TEST_CA);
  const words = ['on', 'off', 'yes', 'no', 'true', 'false', 'ON', 'Off', '1', '0', ' on ', '', 'none'], models = ['fixture/model', 'fixture/model*3', 'fixture/model*5', 'fixture/absent', ...words];
  const table = { proxy: ['--proxy', ['http://proxy.example:8080', 'proxy.example', ...words]], caFile: ['--ca-file', [ca, 'relative.pem', ...words]],
    reviewModel: ['--review-model', models], quickModel: ['--quick-model', models], deepModel: ['--deep-model', models], language: ['--language', ['ja', 'Traditional Chinese', ...words]],
    afterReview: ['--after-review', ['publish', 'Publish', ...words]], report: ['--report', ['full', 'Full', ...words]], progress: ['--progress', words], panel: ['--panel', ['manual', 'auto', ...words]], debug: ['--debug', words] };
  assert.deepEqual(Object.keys(table), (await f.rpc.handlers.status({})).rows.map(row => row.id).filter(id => !['organization', 'token'].includes(id)), 'Every row with an option of its own is tried.');
  // What each way leaves in the settings file, or says instead.
  const outcome = async work => {
    await writeFile(f.path, base);
    const problem = await work();
    return problem ?? await readFile(f.path, 'utf8');
  };
  for (const [id, [flag, answers]] of Object.entries(table)) for (const answer of answers) {
    const dialog = await outcome(async () => (await f.rpc.handlers.save({ changes: { [id]: answer } })).problem);
    const option = await outcome(() => saveSetup(f.context, f.path, parseSetupArguments(`${flag} "${answer}"`)).then(() => undefined, error => error.message.replace('[AZPR] ', '')));
    assert.equal(option, dialog, `${flag} "${answer}" is not what the dialog of ${id} makes of it`);
  }
});

test('a token file is replaced as a whole: who has it open still reads the old token', async t => {
  const f = await loadedFixture(t), reader = await fsPromises.open(f.pat, 'r');
  try {
    assert.equal((await f.rpc.handlers.save({ token: NEW_TOKEN, organization: 'fixture' })).ok, true);
    assert.equal(await readFile(f.pat, 'utf8'), NEW_TOKEN);
    assert.equal(await reader.readFile('utf8'), FAKE_PAT, 'The token was written into the file that was there instead of putting a whole one in its place.');
  } finally { await reader.close(); }
});

test('a token file that others could read is owner-only once its token is replaced', async t => {
  const f = await loadedFixture(t);
  for (const [open, token] of [[0o644, NEW_TOKEN], [0o640, FAKE_PAT]]) {
    await chmod(f.pat, open);
    assert.equal((await f.rpc.handlers.save({ token, organization: 'fixture' })).ok, true);
    assert.deepEqual([await readFile(f.pat, 'utf8'), await mode(f.pat)], [token, 0o600], 'The new token file kept the mode of the old one.');
  }
});

test('a token file of another user is not replaced', async t => {
  const f = await loadedFixture(t);
  // Only this file looks foreign: its directory and the settings file stay the user's own.
  let looked = 0;
  const restore = replaced(t, fsPromises, 'lstat', lstat => async (path, ...rest) => {
    const info = await lstat(path, ...rest);
    if (String(path) === f.pat) { looked++; info.uid += 1; }
    return info;
  });
  let result;
  try { result = await f.rpc.handlers.save({ token: NEW_TOKEN, organization: 'fixture' }); } finally { restore(); }
  assert.ok(looked > 0);
  assert.deepEqual([result.ok, result.problem], [false, 'The token file must be a regular file owned by you, without hard links; it was left as it is.'], 'The token file\'s owner was not looked at.');
  assert.equal(await readFile(f.pat, 'utf8'), FAKE_PAT);
});

const foreignCommand = name => ({ name, description: 'Another plugin\'s command', async execute() {} });
const everyCommand = ['pr-setup', ...Object.keys(COMMANDS)].sort();
/**
 * How long something that must not happen is given to happen: a whole first setup of another AZPR, from its start to
 * its load, and a token check. That is more of the same work than what is looked for would need.
 */
async function yardstick(t) {
  const other = await fixture(t);
  t.after(await other.setup({ environment: environmentOf(other) }));
  const saved = await other.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT });
  assert.deepEqual([saved.ok, saved.status.state], [true, 'ready']);
  assert.equal((await other.rpc.handlers.check({ organization: 'fixture' })).ok, true);
}
/** Start AZPR while the host lists its commands once and then no more; returns what lets it answer again. */
async function unlisted(t, f, second = () => {}) {
  const list = f.context.command.list;
  let asked = 0;
  f.context.command.list = async () => { if (++asked > 1) { second(); throw new Error('host away'); } return list(); };
  t.after(await f.setup({ environment: environmentOf(f) }));
  assert.ok(asked > 1, 'The commands were listed again right before registering them.');
  return () => { f.context.command.list = list; };
}
/** A first setup that is saved while the host does not list its commands: nothing is loaded, and only /pr-setup is left. */
async function unloadedSetup(t, f) {
  t.after(await f.setup({ environment: environmentOf(f) }));
  const list = f.context.command.list;
  f.context.command.list = async () => { throw new Error('host away'); };
  await f.invoke('pr-setup', `--organization fixture --model fixture/model --pat-file "${f.pat}"`);
  assert.deepEqual([...f.commands.keys()], ['pr-setup']);
  return list;
}

test('where the commands cannot be listed while AZPR starts, none but /pr-setup is registered, and the next /pr-setup tries again', async t => {
  const f = await fixture(t), theirs = foreignCommand('pr-deep');
  const answers = await unlisted(t, f, () => f.commands.set('pr-deep', theirs));
  assert.deepEqual([...f.commands.keys()].sort(), ['pr-deep', 'pr-setup'], 'A command was registered on a guess.');
  assert.equal(f.commands.get('pr-deep'), theirs, 'Another plugin\'s command was replaced.');
  answers();
  await f.invoke('pr-setup', '--help');
  assert.deepEqual([...f.commands.keys()].sort(), everyCommand);
  assert.equal(f.commands.get('pr-deep'), theirs);
});

test('a save in the dialogs that loads nothing puts back the commands that could not be registered earlier', async t => {
  // Settings that stay unusable after the save: the token file they name is not there.
  const unusable = await fixture(t);
  await writeSettingsFile(unusable, settingsText(withMissingSettings({ ...minimalSettings(unusable), azure: { organization: 'fixture', pat: '', patFile: join(unusable.root, 'no token') } }).settings));
  // Settings that another process saved: they wait for the restart.
  const elsewhere = await fixture(t);
  const back = {};
  for (const [f, state, arrange] of [[unusable, 'required', () => {}], [elsewhere, 'restart', () => saveSetup(elsewhere.context, elsewhere.path, elsewhere.args)]]) {
    const answers = await unlisted(t, f);
    assert.deepEqual([...f.commands.keys()], ['pr-setup']);
    answers();
    await arrange();
    const saved = await f.rpc.handlers.save({ changes: { language: 'ja' } });
    assert.deepEqual([saved.ok, saved.status.state, f.agents.size], [true, state, 0]);
    back[state] = [...f.commands.keys()].sort();
  }
  assert.deepEqual(back, { required: everyCommand, restart: everyCommand }, 'A save did not try again.');
});

test('a load waits until the commands that say "setup required" are back: it asks the host for nothing before', async t => {
  const f = await fixture(t), list = await unloadedSetup(t, f);
  let answer, asked = 0;
  const asking = new Promise(reached => {
    f.context.command.list = async () => { if (++asked === 1) await new Promise(resolve => { answer = resolve; reached(); }); return list(); };
  });
  const help = f.commands.get('pr-setup').execute({ sessionID: 'origin', prompt: { text: '--help' } });
  await asking;
  const saving = f.rpc.handlers.save({ changes: { language: 'ja' } });
  await yardstick(t);
  const before = asked, written = JSON.parse(await readFile(f.path, 'utf8')).outputLanguage;
  answer();
  const [saved] = await Promise.all([saving, help]);
  assert.equal(written, 'ja', 'The save had written its settings, and only its load was left.');
  assert.equal(before, 1, 'The load ran while the commands were being put back.');
  assert.deepEqual([saved.ok, saved.status.state], [true, 'ready']);
});

test('the commands that say what is missing never come back by a list that is older than a load', async t => {
  const f = await fixture(t), list = await unloadedSetup(t, f), theirs = foreignCommand('pr-review');
  let answer, asked = 0;
  const asking = new Promise(reached => {
    f.context.command.list = async () => {
      const turn = ++asked;
      // During the load, whose first look this is, another plugin takes a name; the look after the load failed is not answered.
      if (turn === 2) f.commands.set('pr-review', theirs);
      if (turn > 3) throw new Error('host away');
      const listed = await list();
      // The list for putting the commands back is as old as the question.
      if (turn === 1) await new Promise(resolve => { answer = resolve; reached(); });
      return listed;
    };
  });
  const help = f.commands.get('pr-setup').execute({ sessionID: 'origin', prompt: { text: '--help' } });
  await asking;
  const saving = f.rpc.handlers.save({ changes: { language: 'ja' } });
  await yardstick(t);
  answer();
  const [saved] = await Promise.all([saving, help]);
  assert.deepEqual([saved.ok, saved.status.state, asked], [true, 'restart', 4], 'The load failed, and could not list the commands after it.');
  assert.equal(f.commands.get('pr-review'), theirs, 'Another plugin\'s command was replaced by a list older than the load.');
  f.context.command.list = list;
  await f.invoke('pr-setup', '--help');
  assert.deepEqual([[...f.commands.keys()].sort(), f.commands.get('pr-review')], [everyCommand, theirs]);
});

test('an error that is not AZPR\'s own is not passed on in an answer of the dialogs\' server part', async t => {
  const f = await fixture(t), detail = 'EIO: /home/someone/secret-detail';
  t.after(await f.setup({ environment: environmentOf(f), settingsPrepared: () => { throw new Error(detail); } }));
  assert.deepEqual(await f.rpc.handlers.save({ changes: { organization: 'fixture', model: 'fixture/model' }, token: FAKE_PAT }),
    { ok: false, fix: '', problem: 'The settings could not be saved; nothing was changed. Check the file permissions of the settings directory.' });
  await assert.rejects(lstat(f.path), { code: 'ENOENT' });
});

test('a token that the settings hold themselves is said to be there and is in no answer', async t => {
  const f = await fixture(t);
  await writeSettingsFile(f, JSON.stringify({ ...minimalSettings(f), azure: { organization: 'fixture', pat: FAKE_PAT, patFile: '' } }));
  t.after(await f.setup({ environment: environmentOf(f) }));
  const { status, save } = f.rpc.handlers, listed = await status({});
  assert.deepEqual([listed.state, rowsOf(listed).token.saved, rowsOf(listed).token.value], ['ready', true, 'in the settings file']);
  const saved = await save({ changes: { language: 'ja' } });
  assert.equal(saved.ok, true);
  assert.equal(JSON.parse(await readFile(f.path, 'utf8')).azure.pat, FAKE_PAT);
  for (const [what, answer] of Object.entries({ status: listed, save: saved })) assert.ok(!JSON.stringify(answer).includes(FAKE_PAT), `The ${what} answer holds the token.`);
});

test('a check that Azure DevOps does not answer in time names the proxy as what to enter', async t => {
  const f = await fixture(t);
  t.after(await f.setup({ environment: environmentOf(f), checkTimeoutMs: 20, fetch: () => new Promise(() => {}) }));
  const direct = await f.rpc.handlers.check({ organization: 'fixture', token: FAKE_PAT });
  const through = await f.rpc.handlers.check({ organization: 'fixture', token: FAKE_PAT, proxy: 'http://proxy.example:8080' });
  assert.match(direct.problem, /^Azure DevOps did not answer within \d+ seconds\. This network may need a proxy\.$/);
  assert.match(through.problem, /^Azure DevOps did not answer within \d+ seconds\.$/);
  assert.deepEqual([direct.ok, direct.fix, through.ok, through.fix], [false, 'proxy', false, 'proxy']);
});

test('setup asks Azure DevOps one thing at a time: a second token check is sent when the first has ended', async t => {
  const f = await fixture(t);
  let release, sent = 0;
  const held = new Promise(resolve => { release = resolve; });
  let first;
  const reached = new Promise(resolve => { first = resolve; });
  const fetch = async (url, init) => { if (++sent === 1) { first(); await held; } return f.azure.fetch(url, init); };
  t.after(await f.setup({ environment: environmentOf(f), fetch }));
  const check = () => f.rpc.handlers.check({ organization: 'fixture', token: FAKE_PAT });
  const one = check();
  await reached;
  const two = check();
  await yardstick(t);
  const during = sent;
  release();
  assert.deepEqual(await Promise.all([one, two]), [{ ok: true, organization: 'fixture' }, { ok: true, organization: 'fixture' }]);
  assert.deepEqual([during, sent], [1, 2], 'The second check was sent while the first was under way.');
});

test('a token check does not wait for the Azure DevOps requests of what runs with the settings in use', async t => {
  const f = await fixture(t);
  await writeSettingsFile(f, JSON.stringify({ ...minimalSettings(f), azure: { ...minimalSettings(f).azure, concurrency: 1 } }));
  let release, holding, signal;
  const held = new Promise(resolve => { release = resolve; }), reached = new Promise(resolve => { holding = resolve; });
  // The first request of /pr-check takes the one slot of the runtime's queue, until that queue gives it up.
  const fetch = async (url, init) => { if (!signal && String(url).includes('/repositories/')) { signal = init.signal; holding(); await held; } return f.azure.fetch(url, init); };
  t.after(await f.setup({ environment: environmentOf(f), fetch, azureTimeoutMs: 5000 }));
  const report = checkReport(f);
  await reached;
  const checked = await f.rpc.handlers.check({ organization: 'fixture', token: FAKE_PAT });
  const givenUp = signal.aborted;
  release();
  await report;
  assert.deepEqual(checked, { ok: true, organization: 'fixture' });
  assert.equal(givenUp, false, 'The check was sent only after the runtime\'s request had ended.');
});
