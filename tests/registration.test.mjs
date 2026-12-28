import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setupAzurePrReview } from '../src/runtime.mjs';
import { PROMPTS } from '../src/config.mjs';
import { fakeAzure, toolRegistry, FAKE_PAT } from './fake-azure.mjs';
import { REVIEW_TOOL_NAMES } from '../src/review-tools.mjs';

const copy = value => structuredClone(value);
async function fixture(t, existingCommands = []) {
  const directory = await mkdtemp(join(tmpdir(), 'azpr-v2-registration-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const raw = JSON.parse(await readFile(new URL('../config/settings.example.json', import.meta.url), 'utf8'));
  // Two passes of two models: the example becomes a valid file once the review models, the organization and the PAT are set.
  raw.models.review = { reviewers: ['fixture/first', 'fixture/second'], rater: '' };
  raw.azure = { ...raw.azure, organization: 'example', pat: FAKE_PAT };
  await writeFile(join(directory, 'settings.json'), JSON.stringify(raw));
  await mkdir(join(directory, 'prompts'));
  await Promise.all(PROMPTS.map(async name => writeFile(join(directory, 'prompts', name + '.md'),
    await readFile(new URL(`../src/prompts/${name}.md`, import.meta.url), 'utf8'))));
  const agents = new Map([['build', { id: 'build', name: 'Build', permissions: [{ action: 'only-build', resource: '*', effect: 'allow' }] }]]);
  const commands = new Map(existingCommands.map(command => [command.name, command]));
  const calls = { transforms: 0, reviewSessions: 0, agents: [], reports: [] };
  const azure = fakeAzure({ org: 'example', project: 'project', repo: 'repository', prId: 1 });
  const tools = toolRegistry();
  const registration = () => ({ dispose: async () => {} });
  const context = {
    location: { directory },
    model: { list: async () => ({ data: [] }) },
    agent: {
      get: async ({ agentID }) => { calls.agents.push(agentID); return { data: copy(agents.get(agentID)) }; },
      transform: async callback => {
        calls.transforms++;
        callback({
          get: id => agents.get(id),
          update: (id, update) => {
            if (!agents.has(id)) agents.set(id, { id, name: id, request: { settings: {}, headers: {}, body: {} }, mode: 'primary', hidden: false,
              permissions: [{ action: '*', resource: '*', effect: 'allow' }, { action: 'read', resource: '*.env', effect: 'ask' }] });
            update(agents.get(id));
          },
        });
        return registration();
      },
    },
    command: {
      list: async () => ({ data: [...commands.values()].map(({ name, description }) => ({ name, description })) }),
      transform: async callback => { callback({ add: command => commands.set(command.name, command) }); return registration(); },
    },
    session: {
      hook: async () => registration(),
      create: async () => {
        calls.reviewSessions++;
        throw new Error('No model session expected in registration tests.');
      },
      prompt: async () => { throw new Error('No model prompt expected.'); },
      wait: async () => {}, context: async () => [], get: async () => ({}),
      interrupt: async () => ({ interrupted: false }),
      synthetic: async input => {
        calls.reports.push(input.text);
        return { id: 'queued', sessionID: input.sessionID, type: 'synthetic', payload: { text: input.text }, delivery: input.delivery };
      },
    },
    tool: { hook: async () => registration(), transform: tools.transform, list: tools.list },
  };
  return { context, directory, raw, agents, commands, calls, azure,
    setup: () => setupAzurePrReview(context, directory, { stateDirectory: join(directory, 'state'), fetch: azure.fetch }),
    invoke: async name => {
      const before = calls.reports.length;
      await commands.get(name).execute({ sessionID: 'origin', prompt: { text: azure.prUrl() }, delivery: 'queue' });
      while (!calls.reports.slice(before).some(text => /^\[AZPR [a-f0-9]{8}\] [A-Z_]+(?:;|\n|$)/.test(text))) await new Promise(resolve => setImmediate(resolve));
      return calls.reports.slice(before).find(text => /^\[AZPR [a-f0-9]{8}\] [A-Z_]+(?:;|\n|$)/.test(text));
    },
  };
}

test('registration preserves an existing reserved command before registering agents or hooks', async t => {
  const original = { name: 'pr-review', description: 'User-owned command', execute: async () => {} };
  const f = await fixture(t, [original]);
  await assert.rejects(f.setup(), /Reserved command name conflict/);
  assert.equal(f.calls.transforms, 0);
  assert.equal(f.commands.get('pr-review'), original);
  assert.deepEqual([...f.agents.keys()], ['build']);
});

test('post-config global permissions are preserved and all private definitions are pinned', async t => {
  const f = await fixture(t);
  const build = copy(f.agents.get('build'));
  t.after(await f.setup());
  const global = { action: 'fixture_mcp_*', resource: '*', effect: 'deny' };
  for (const [role, agent] of f.agents) if (role.startsWith('azpr-')) agent.permissions.push(copy(global));
  const receipt = await f.invoke('pr-review');
  assert.match(receipt, /unavailable in the host catalog/);
  // Every role of the profile is pinned before first use: each pass's reviewer, the duplicate check, the rating and the planner.
  for (const stage of ['reviewer', 'reviewerb', 'dedupe', 'rating', 'comment-plan']) assert.ok(f.calls.agents.includes(`azpr-review-${stage}`), stage);
  assert.equal(f.calls.agents.some(role => /^azpr-review-(reviewerc|reviewerd|functional|risk|verifier|comment-plan-verified)$/.test(role)), false, 'Only roles that the settings give a model exist, and none that was retired.');
  assert.equal(f.calls.reviewSessions, 0);
  for (const [role, agent] of f.agents) if (role.startsWith('azpr-')) {
    assert.deepEqual(agent.permissions.at(-1), global);
    assert.equal(agent.permissions.some(rule => rule.action === 'only-build'), false);
  }
  assert.deepEqual(f.agents.get('build'), build);
});

test('the deterministic source check needs no model session', async t => {
  const f = await fixture(t);
  f.context.model.list = async () => ({ data: ['first', 'second'].map(id => ({ providerID: 'fixture', id, enabled: true, capabilities: { tools: true } })) });
  t.after(await f.setup());
  const receipt = await f.invoke('pr-check');
  assert.match(receipt, /\] READY/);
  assert.match(receipt, /HEAD source read \| ok/);
  assert.equal(f.calls.reviewSessions, 0);
  assert.deepEqual(new Set(f.azure.state.calls.map(call => call.route)), new Set(['pr', 'iterations', 'changes', 'commits', 'items', 'threads']));
  assert.ok(f.azure.state.calls.every(call => call.method === 'GET'), '/pr-check never writes.');
});

test('post-config cannot replace protected role fields or native restrictions before first pin', async t => {
  const alterations = [
    agent => { agent.model.id = 'different'; },
    agent => { agent.system += '\nforeign instructions'; },
    agent => { agent.hidden = false; },
    agent => { agent.steps = 1; },
    agent => { agent.request.settings.timeout = 1; },
    agent => { agent.permissions.find(rule => rule.action === 'execute').effect = 'allow'; },
  ];
  for (const alter of alterations) {
    const f = await fixture(t);
    t.after(await f.setup());
    alter(f.agents.get('azpr-review-reviewerb'));
    assert.match(await f.invoke('pr-check'), /Host configuration changed private agent azpr-review-reviewerb/);
    assert.equal(f.calls.reviewSessions, 0);
  }
});

test('later host permission changes fail existing role fingerprints before creating a reviewer', async t => {
  const f = await fixture(t);
  t.after(await f.setup());
  await f.invoke('pr-check');
  f.context.model.list = async () => ({ data: ['first', 'second'].map(id => ({ providerID: 'fixture', id, enabled: true, capabilities: { tools: true } })) });
  for (const role of ['azpr-review-reviewer', 'azpr-review-reviewerb']) f.agents.get(role).permissions.push({ action: 'fixture_mcp_read', resource: '*', effect: 'deny' });
  const receipt = await f.invoke('pr-review');
  assert.equal(f.calls.reviewSessions, 0);
  assert.match(receipt, /Private reviewer configuration changed/);
});

test('AZPR tools are registered once and a foreign tool with the same name is refused', async t => {
  const f = await fixture(t);
  t.after(await f.setup());
  const registered = await f.context.tool.list();
  assert.deepEqual(registered.map(tool => tool.name).sort(), ['azpr_find_files', 'azpr_list_files', 'azpr_pr_threads', 'azpr_read_diff', 'azpr_read_file', 'azpr_search_code']);
  assert.ok(registered.every(tool => tool.options?.codemode === false), 'Direct tools, not CodeMode.');
  const g = await fixture(t);
  await g.context.tool.transform(editor => editor.add({ name: 'azpr_read_file', description: 'other plugin', input: {}, execute: async () => ({}) }));
  await assert.rejects(g.setup(), /Tool name conflict: azpr_read_file/);
});

test('a later reserved-command shadow fails before session creation', async t => {
  const f = await fixture(t);
  t.after(await f.setup());
  f.commands.set('pr-review', { name: 'pr-review', description: 'Late user command', execute: async () => {} });
  assert.match(await f.invoke('pr-check'), /missing or shadowed/);
  assert.equal(f.azure.state.calls.length, 0);
});

const twoModels = async () => ({ data: ['first', 'second'].map(id => ({ providerID: 'fixture', id, enabled: true, capabilities: { tools: true } })) });

test('after the first use a change of any field of a private definition is refused before a session is created, not only one of its permissions', async t => {
  const alterations = {
    model: agent => { agent.model.id = 'different'; },
    system: agent => { agent.system += '\nforeign instructions'; },
    hidden: agent => { agent.hidden = false; },
    steps: agent => { agent.steps = 1; },
    request: agent => { agent.request.settings.timeout = 1; },
  };
  const used = [];
  for (const [field, alter] of Object.entries(alterations)) {
    const f = await fixture(t);
    f.context.model.list = twoModels;
    t.after(await f.setup());
    assert.match(await f.invoke('pr-check'), /\] READY/, `${field}: the definitions are pinned as they were registered.`);
    for (const role of ['azpr-review-reviewer', 'azpr-review-reviewerb']) alter(f.agents.get(role));
    const receipt = await f.invoke('pr-review');
    if (f.calls.reviewSessions || !receipt.includes('Private reviewer configuration changed')) used.push(field);
  }
  assert.deepEqual(used, [], 'A session was created with a definition whose field changed after the first use.');
});

test('a private definition that changes after its role has run a session is refused for the role\'s next session, in the same run and in a later one', async t => {
  const { fixture: runtimeFixture } = await import('./runtime-fixture.mjs');
  const role = 'azpr-quick-reviewer';
  // Two shards, one after the other: the definition changes while the first one's session runs.
  const f = await runtimeFixture(t, { files: ['/src/A.java', '/src/B.java'],
    settings: settings => { settings.models.quick.reviewers = ['fixture/quick-reviewer']; Object.assign(settings.workflow, { shardFiles: 1, parallelSessions: 1 }); },
    during: ({ role: running }) => { if (running === role) f.agents.get(role).system += '\nforeign instructions'; } });
  const first = await f.command('pr-quick');
  const created = () => f.calls.filter(call => call.kind === 'create' && call.agent === role).length;
  assert.equal(created(), 1, 'The second shard got a session with the changed definition.');
  assert.match(first, /coverage incomplete, 1\/2 file\(s\) reviewed/, 'The shard whose session was refused is unreviewed.');
  const second = await f.command('pr-quick');
  assert.equal(created(), 1, 'A later run got a session with the changed definition.');
  assert.match(second, /Private reviewer configuration changed/);
});

test('every private role is compared with its registration before the first pin, not only the reviewers', async t => {
  const listed = await fixture(t);
  t.after(await listed.setup());
  const roles = [...listed.agents.keys()].filter(role => role.startsWith('azpr-review-'));
  for (const stage of ['reviewer', 'reviewerb', 'dedupe', 'rating', 'fix-check', 'comment-plan']) assert.ok(roles.includes(`azpr-review-${stage}`), stage);
  const pinned = [];
  for (const role of roles) {
    const f = await fixture(t);
    t.after(await f.setup());
    f.agents.get(role).system += '\nforeign instructions';
    if (!(await f.invoke('pr-check')).includes(`Host configuration changed private agent ${role};`)) pinned.push(role);
  }
  assert.deepEqual(pinned, [], 'An altered definition of these roles was pinned as the right one.');
});


test('AZPR\'s tools only read: no call of one writes to Azure DevOps, also not with an argument that its definition does not name', async t => {
  const { fixture: runtimeFixture, quickSettings } = await import('./runtime-fixture.mjs');
  // Every argument that the tools' code looks at, whether a definition names it or not.
  const source = await readFile(new URL('../src/review-tools.mjs', import.meta.url), 'utf8');
  const looked = [...new Set([...source.matchAll(/\bargs\.(\w+)/g)].map(match => match[1]))];
  const given = { azpr_read_diff: { path: '/src/Main.java' }, azpr_read_file: { path: '/src/Main.java' }, azpr_search_code: { query: 'fixture' }, azpr_find_files: { pattern: '*.java' }, azpr_list_files: { path: '/' }, azpr_pr_threads: {} };
  assert.deepEqual(Object.keys(given).sort(), [...REVIEW_TOOL_NAMES].sort());
  const answered = [];
  const f = await runtimeFixture(t, { files: ['/src/Main.java'], settings: quickSettings, async during({ session, role, turn, invoke }) {
    if (role !== 'azpr-quick-reviewer' || turn) return;
    for (const [name, args] of Object.entries(given)) {
      const declared = Object.keys(f.registry.tool(name).input.properties), others = looked.filter(key => !declared.includes(key));
      for (const more of [{}, Object.fromEntries(others.map(key => [key, 'text of a model']))]) {
        if ((await invoke(session, name, { ...args, ...more })).output) answered.push(name);
      }
    }
  } });
  await f.command('pr-quick');
  assert.deepEqual(answered, Object.keys(given).flatMap(name => [name, name]), 'Every call returned its answer.');
  assert.deepEqual(f.azure.state.calls.filter(call => call.method !== 'GET').map(call => `${call.method} ${call.path}`), [], 'A tool wrote to Azure DevOps.');
  assert.deepEqual(f.azure.state.threads, []);
});
