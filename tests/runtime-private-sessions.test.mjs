// The runtime's tests, in parts (tests/runtime-*.test.mjs). This part: what a private session is told, its turns, and the requests and tools that are open during them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, rm, readdir } from 'node:fs/promises';
import cryptoModule from 'node:crypto';
import { join } from 'node:path';
import { COMMAND_NAMES } from '../src/config.mjs';
import { TESTED_HOST_VERSION } from '../src/host.mjs';
import { createReviewStore } from '../src/store.mjs';
import { fakeAzure } from './fake-azure.mjs';
import {
  COMPLETE, LEAN_SYSTEM, PLACE_SOURCES, clone, defaultAnswer, deferred, fixture, instructionLoad, interruptedReceipts, leftRun,
  ownFinding, placeSystem, quickSettings, reviewId, savedReview, stageRecords, unplacedAnswer
} from './runtime-fixture.mjs';
import { replaced } from './replaced.mjs';
import { partialAnswer } from './runtime-fixture.mjs';
import { COMMANDS } from '../src/config.mjs';

test('a private role gets AZPR\'s instructions and the host\'s date and environment; what the host collects for the conversation\'s place stays out, and its own load of instruction files ends no turn', async t => {
  const load = instructionLoad();
  // The update of a source that changed is a `system` message of the session, and in a request a system message
  // of its text, without an ID; a system message that changes the model's effort holds no text and is none.
  const update = { id: 'msg_update', type: 'system', text: 'The instructions changed:\nInstructions from: /work/AGENTS.md\nCHANGED RULES', metadata: { notice: 'instructions' } }, effort = { role: 'system', content: [{ type: 'effort', effort: 'high', previous: 'low' }] };
  const messages = () => [{ id: 'msg_prompt', role: 'user', content: 'PROMPT', metadata: { azprGrant: 'nonce' } }, { id: 'msg_step', role: 'assistant', content: [] },
    { id: load.id, role: 'user', content: load.text, metadata: clone(load.metadata) }, { role: 'system', content: [{ type: 'text', text: update.text }] }, effort];
  const frames = [];
  let own;
  const f = await fixture(t, { files: ['/src/Main.java'],
    async during({ session, role, turn, emit, invoke }) {
      if (role !== 'azpr-review-reviewer' || turn) return;
      // The reviewer read a file of the local project with the native read tool: the host leaves the instruction
      // file near it in the session, and the turn's next request holds it, with an update of a file that changed.
      await invoke(session, 'read', { path: 'sub/note.txt' });
      session.history.push(clone(load), clone(update));
      own = session.history[0].id;
      const frame = options => ({ sessionID: session.id, agent: role, model: clone(session.model), system: placeSystem(), messages: [...f.project(session.history), effort], tools: { read: {}, azpr_read_file: {}, shell: {} }, ...(options ? { options } : {}) });
      frames.push(await emit('session', 'context', frame()));
      await emit('session', 'model.request', { sessionID: session.id, agent: role, model: clone(session.model), kind: 'primary' });
      // An option of that name means nothing to another provider: the parts are what such a request sends.
      frames.push(await emit('session', 'context', frame({ maxTokens: 1, claudeCodeInstructions: 'COPIED FROM SOMEWHERE' })));
    } });
  const receipt = await f.command();
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete, 1\/1 file\(s\) in every pass; verification none\n/, receipt);
  assert.doesNotMatch(receipt, /another message during this turn|Retry notice/, 'The host\'s own message ended no turn and cost no new session.');
  assert.equal(f.sessionsFor('azpr-review-reviewer').length, 1);
  const [frame, copied] = frames;
  assert.deepEqual(frame.system.map(part => part.text), LEAN_SYSTEM, 'Only the date and the environment are left of the instructions part.');
  assert.deepEqual(frame.messages.filter(message => message.role !== 'assistant').map(message => message.id ?? message.content[0].type), [own, 'effort'], 'Neither the loaded instruction file nor the update reaches the model; the prompt and the change of effort do.');
  assert.deepEqual([copied.system.map(part => part.text), copied.options], [LEAN_SYSTEM, { maxTokens: 1, claudeCodeInstructions: 'COPIED FROM SOMEWHERE' }]);
  const [stage] = (await stageRecords(receipt)).filter(record => record.role === 'azpr-review-reviewer');
  assert.deepEqual([stage.requestObservations.placeInstructions, stage.requestObservations.placeInstructionsNotToldApart, stage.requestObservations.instructionLoads, stage.requestObservations.instructionUpdates],
    [['core/mcp-guidance', 'core/instructions'], 1, 1, 1], 'The record names what was left out, and counts the one request that went out as it was: the fixture\'s own, which has no such parts.');
  // A session without such parts says so in its record, and nothing of it is changed.
  const [other] = (await stageRecords(receipt)).filter(record => record.role === 'azpr-review-reviewerb');
  assert.deepEqual([other.requestObservations.placeInstructions, other.requestObservations.placeInstructionsNotToldApart, other.requestObservations.instructionLoads], [undefined, 1, undefined]);
  // An ordinary session keeps all of it.
  const ordinary = await f.emit('session', 'context', { sessionID: 'ordinary', agent: 'build', model: { providerID: 'fixture', id: 'x' }, system: placeSystem(), messages: messages(), tools: { read: {}, azpr_read_file: {} } });
  assert.deepEqual([ordinary.system, ordinary.messages, Object.keys(ordinary.tools)], [placeSystem(), messages(), ['read']]);
});

// OpenCode's Claude Code provider does not send the system parts: before a plugin's hook runs, and before the
// part that names the model is added, its own hook has left what it made of the instructions part in the
// request's options, and hands the model that.
test('for the Claude Code provider the sources are left out only where its option holds what they give, and the option is emptied with them', async t => {
  const given = `${PLACE_SOURCES[0].text}\n\n${PLACE_SOURCES[1].text}`, facts = PLACE_SOURCES.slice(2);
  const frames = {};
  let asked = 0, listed, halfway;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.models.review.reviewers = ['claude-agent/haiku', 'fixture/review-b']; },
    async during({ session, role, turn, emit }) {
      if (role !== 'azpr-review-reviewer' || turn) return;
      assert.equal(session.model.providerID, 'claude-agent');
      const frame = (options, sources) => ({ sessionID: session.id, agent: role, model: clone(session.model), system: placeSystem(sources), messages: f.project(session.history), tools: { read: {} }, ...(options ? { options } : {}) });
      for (const [name, options, sources] of [
        ['as the provider writes it', { maxTokens: 1, claudeCodeAgent: 'ROLE', claudeCodeInstructions: given }],
        ['written another way', { claudeCodeAgent: 'ROLE', claudeCodeInstructions: `# Your Model\n\n${given}` }],
        ['with one source more than the parts have now', { claudeCodeInstructions: `EARLIER SOURCE\n\n${given}` }],
        ['with a part of what the parts give', { claudeCodeInstructions: PLACE_SOURCES[1].text }],
        ['missing', { claudeCodeAgent: 'ROLE' }], ['no options at all', undefined], ['not a text', { claudeCodeInstructions: ['x'] }],
        ['nothing to leave out, and an empty option', { claudeCodeInstructions: '' }, facts],
        ['nothing to leave out, but an option that holds something', { claudeCodeInstructions: 'LOCAL RULES OF AN EARLIER HOOK' }, facts],
        // What the option holds is right, but it cannot be emptied, or it would have to be asked for: the parts
        // and the option stay as they are, the request goes on and is counted.
        ['in options that cannot be written', Object.freeze({ maxTokens: 1, claudeCodeInstructions: given })],
        ['behind an accessor', Object.defineProperty({ maxTokens: 1 }, 'claudeCodeInstructions', { enumerable: true, get() { asked++; return given; } })],
        // An object of a module's exports says that the option can be written, and takes no value.
        ['in options that only say they can be written', await import(`data:text/javascript,export const maxTokens = 1, claudeCodeInstructions = ${JSON.stringify(given)};`)],
      ]) {
        const before = clone(frame(options && { ...options }, sources));
        // Counted from here: what the hook asks of the option, not what this test read to keep a copy.
        asked = 0;
        frames[name] = { before, after: await emit('session', 'context', frame(options, sources)) };
      }
      // The two writes are made together or not at all. Here the event is an object of a module's exports, whose
      // places say they can be written and take no value: the option, which could be emptied, is put back.
      globalThis.azprTestFrame = frame({ maxTokens: 1, claudeCodeInstructions: given });
      const exported = await import('data:text/javascript,const frame = globalThis.azprTestFrame; export const sessionID = frame.sessionID, agent = frame.agent, model = frame.model, system = frame.system, messages = frame.messages, tools = frame.tools, options = frame.options;');
      delete globalThis.azprTestFrame;
      await emit('session', 'context', exported);
      halfway = [exported.options.claudeCodeInstructions, exported.system.map(part => part.text)];
      // A list of tools that another plugin froze cannot be changed: the request goes on with it as it is.
      listed = await emit('session', 'context', { ...frame({ maxTokens: 1, claudeCodeInstructions: given }), tools: Object.freeze({ read: {}, edit: {}, azpr_read_file: {} }) });
    } });
  const receipt = await f.command();
  assert.match(receipt, /\] COMPLETE/, receipt);
  const told = frames['as the provider writes it'].after;
  assert.deepEqual([told.system.map(part => part.text), told.options], [LEAN_SYSTEM, { maxTokens: 1, claudeCodeAgent: 'ROLE', claudeCodeInstructions: '' }], 'The parts lose the sources, and so does what the provider hands the model.');
  for (const name of ['written another way', 'with one source more than the parts have now', 'with a part of what the parts give', 'missing', 'no options at all', 'not a text', 'nothing to leave out, but an option that holds something',
    'in options that cannot be written', 'in options that only say they can be written']) {
    const options = frames[name].after.options;
    assert.deepEqual([frames[name].after.system, options && { ...options }], [frames[name].before.system, frames[name].before.options], `${name}: the parts and the option stay as they are`);
  }
  assert.deepEqual([frames['behind an accessor'].after.system, asked], [frames['behind an accessor'].before.system, 0], 'An option behind an accessor is not asked for, and nothing is left out.');
  assert.deepEqual([Object.keys(listed.tools), listed.system.map(part => part.text)], [['read', 'edit', 'azpr_read_file'], LEAN_SYSTEM], 'The request with a list of tools that cannot be changed went on.');
  const plain = frames['nothing to leave out, and an empty option'];
  assert.deepEqual([plain.after.system, plain.after.options], [plain.before.system, plain.before.options], 'Nothing to change.');
  const [stage] = (await stageRecords(receipt)).filter(record => record.role === 'azpr-review-reviewer');
  assert.deepEqual(halfway, [given, placeSystem().map(part => part.text)], 'Where the parts took no new value, the option holds what it held.');
  // Eleven of the fourteen requests above, and the fixture's own, which has neither parts nor the option.
  assert.deepEqual([stage.requestObservations.placeInstructions, stage.requestObservations.placeInstructionsNotToldApart], [['core/mcp-guidance', 'core/instructions'], 12]);
});

test('a place of a request that cannot be written, or a list in it that cannot be changed, leaves the request as it is there; the request goes on and the stage\'s record counts it', async t => {
  // OpenCode hands the hook a plain object whose places can be written. A hook before AZPR's may have made one
  // of them something else. Each place is read once, from its descriptor; a change is made only where it can be
  // made whole, and nothing of the request's own is called.
  const load = instructionLoad(), update = { id: 'msg_update', type: 'system', text: 'The instructions changed:\nInstructions from: /work/AGENTS.md\nCHANGED RULES', metadata: { notice: 'instructions' } };
  const holding = messages => messages.filter(message => JSON.stringify(message).includes('NESTED RULES') || JSON.stringify(message).includes('CHANGED RULES')).length;
  const seen = {};
  let asked = 0, first, second, f;
  f = await fixture(t, { files: ['/src/Main.java'], async during({ session, role, turn, emit, invoke }) {
    // Both passes: each position has a role of its own.
    if (!role.startsWith('azpr-review-reviewer') || turn) return;
    if (first !== undefined && session.id !== first) {
      // The other pass's session, with one such request and no other: parts that cannot be replaced.
      if (second !== undefined) return;
      second = session.id;
      const event = { sessionID: session.id, agent: role, model: clone(session.model), messages: f.project(session.history), options: { maxTokens: 1 }, tools: { read: {} } };
      await emit('session', 'context', Object.defineProperty(event, 'system', { value: placeSystem(), enumerable: true, writable: false, configurable: true }));
      return;
    }
    first = session.id;
    await invoke(session, 'read', { path: 'sub/note.txt' });
    session.history.push(clone(load), clone(update));
    const request = () => ({ sessionID: session.id, agent: role, model: clone(session.model), system: placeSystem(), messages: f.project(session.history), options: { maxTokens: 1 }, tools: { read: {}, edit: {} } });
    const fixed = name => { const event = request(); return Object.defineProperty(event, name, { value: event[name], enumerable: true, writable: false, configurable: true }); };
    const lazy = name => { const event = request(), held = event[name]; return Object.defineProperty(event, name, { enumerable: true, configurable: true, get() { asked++; return held; } }); };
    const watched = () => new Proxy({ read: {}, edit: {} }, new Proxy({}, { get() { asked++; return undefined; } }));
    const revoked = () => { const made = Proxy.revocable({ edit: {} }, {}); made.revoke(); return made.proxy; };
    seen.plain = await emit('session', 'context', request());
    seen.messages = await emit('session', 'context', fixed('messages'));
    seen.system = await emit('session', 'context', fixed('system'));
    seen.whole = await emit('session', 'context', Object.freeze(request()));
    // Parts in a place that a hook made unlisted: it could be written, and is not the host's any more.
    const hidden = request();
    seen.hidden = await emit('session', 'context', Object.defineProperty(hidden, 'system', { value: hidden.system, writable: true, configurable: true, enumerable: false }));
    for (const name of ['messages', 'system', 'tools', 'options']) seen[`lazy ${name}`] = await emit('session', 'context', lazy(name));
    seen.watched = await emit('session', 'context', { ...request(), tools: watched() });
    seen.revoked = await emit('session', 'context', { ...request(), tools: revoked() });
    seen.frozenTools = await emit('session', 'context', { ...request(), tools: Object.freeze({ read: {}, edit: {} }) });
  } });
  const receipt = await f.command();
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete, 1\/1 file\(s\) in every pass; verification none\n/);
  const texts = event => event.system.map(part => part.text), FULL = placeSystem().map(part => part.text);
  // As the host builds it: what it wrote of instructions is gone, the parts are lean, the tool this role may not call is gone.
  assert.deepEqual([holding(seen.plain.messages), texts(seen.plain), Object.keys(seen.plain.tools)], [0, LEAN_SYSTEM, ['read']]);
  // The messages cannot be replaced: they stay as they are, whole, and the rest of the request is changed as ever.
  assert.deepEqual([holding(seen.messages.messages), texts(seen.messages), Object.keys(seen.messages.tools)], [2, LEAN_SYSTEM, ['read']]);
  // The parts cannot be replaced: they stay, and the messages are still gone.
  assert.deepEqual([holding(seen.system.messages), texts(seen.system)], [0, FULL]);
  // Nothing of the event can be replaced: only the list of tools, which is changed where it stands, differs.
  assert.deepEqual([holding(seen.whole.messages), texts(seen.whole), Object.keys(seen.whole.tools)], [2, FULL, ['read']]);
  assert.deepEqual([holding(seen.hidden.messages), texts(seen.hidden)], [0, FULL], 'Parts in a place that is not listed stay as they are.');
  // A place behind an accessor is not asked, and holds nothing for this hook: the request goes on as it is there.
  assert.equal(asked, 0, 'Nothing of a request\'s own was called.');
  // A list of tools that answers for another object, or cannot be changed, keeps its tools; the request goes on.
  assert.deepEqual([Object.keys(seen.frozenTools.tools), texts(seen.frozenTools)], [['read', 'edit'], LEAN_SYSTEM]);
  const record = (await stageRecords(receipt)).find(stage => stage.sessionID === first).requestObservations;
  // Counted once each: the fixture's own request, which has no parts to tell apart; the three whose messages
  // could not be replaced or read (fixed, frozen as a whole, behind an accessor); the three more whose parts
  // could not (fixed, behind an accessor, in a place that is not listed). And for the tools: behind an accessor,
  // answering for another object twice, and in a list that cannot be changed.
  assert.deepEqual([record.placeInstructionsNotToldApart, record.toolsLeftListed, record.instructionLoads, record.instructionUpdates], [7, 4, 1, 1]);
  // Only what was written is recorded as left out: the session whose one such request could not take new parts
  // names no source, and counts that request beside its own.
  const other = (await stageRecords(receipt)).find(stage => stage.sessionID === second).requestObservations;
  assert.deepEqual([other.placeInstructions, other.placeInstructionsNotToldApart], [undefined, 2]);
});

test('what the host wrote of instructions counts as taken out of a request only once the messages without it were written', async t => {
  const load = instructionLoad(), update = { id: 'msg_update', type: 'system', text: 'The instructions changed:\nInstructions from: /work/AGENTS.md\nCHANGED RULES', metadata: { notice: 'instructions' } };
  const written = {
    'a place that can be written': [event => event, true],
    'a place that cannot be written': [event => Object.defineProperty(event, 'messages', { value: event.messages, enumerable: true, writable: false, configurable: true }), false],
    // An object of a module's exports says that its places can be written, and takes no value.
    'a place that only says it can be written': [async event => {
      globalThis.azprTestMessages = event;
      try { return await import('data:text/javascript,const frame = globalThis.azprTestMessages; export const sessionID = frame.sessionID, agent = frame.agent, model = frame.model, system = frame.system, messages = frame.messages, tools = frame.tools;'); }
      finally { delete globalThis.azprTestMessages; }
    }, false],
  };
  for (const [name, [made, taken]] of Object.entries(written)) {
    let held;
    const f = await fixture(t, { files: ['/src/Main.java'], settings: quickSettings, async during({ session, role, turn, emit, invoke }) {
      if (role !== 'azpr-quick-reviewer' || turn) return;
      await invoke(session, 'read', { path: 'sub/note.txt' });
      session.history.push(clone(load), clone(update));
      // The only request of this session that holds them: its own went out before they were there.
      const event = await made({ sessionID: session.id, agent: role, model: clone(session.model), system: placeSystem(), messages: f.project(session.history), tools: { read: {} } });
      await emit('session', 'context', event);
      held = ['NESTED RULES', 'CHANGED RULES'].filter(text => JSON.stringify(event.messages).includes(text)).length;
    } });
    const receipt = await f.command('pr-quick');
    assert.match(receipt, /\] COMPLETE; coverage complete; /, name);
    const record = (await stageRecords(receipt)).find(stage => stage.role === 'azpr-quick-reviewer').requestObservations;
    assert.equal(held, taken ? 0 : 2, `${name}: what the request holds of them`);
    assert.deepEqual([record.instructionLoads, record.instructionUpdates], taken ? [1, 1] : [undefined, undefined], `${name}: the record counts as taken out what the request lost, and nothing it still holds`);
  }
});

test('the context hook changes a request in its system parts, messages, tools and the Claude provider\'s option, and nowhere else', async t => {
  // What a request holds as OpenCode hands it over, and the same with further fields, plain and nested.
  const tool = name => ({ description: `The tool ${name}`, inputSchema: { type: 'object', properties: {} } });
  const given = `${PLACE_SOURCES[0].text}\n\n${PLACE_SOURCES[1].text}`;
  const further = () => ({ temperature: 1, topP: 0.9, topK: 40, maxOutputTokens: 32000, toolChoice: 'auto', headers: { 'x-fixture': 'one' }, metadata: { nested: { list: [1, 2] } }, request: { settings: { effort: 'high' }, body: { stop: ['x'] } } });
  const options = () => ({ maxTokens: 1, claudeCodeAgent: 'ROLE', claudeCodeInstructions: given, thinking: { type: 'enabled', budget: 1000 } });
  const looked = [];
  const look = async (name, emit, base) => {
    for (const [form, extra] of [['as OpenCode hands it over', {}], ['with further fields', further()]]) {
      const event = { ...base(), system: placeSystem(), tools: Object.fromEntries(['read', 'edit', 'azpr_read_file'].map(id => [id, tool(id)])), options: options(), ...extra };
      const before = clone(event);
      await emit('session', 'context', event);
      looked.push([`${name}, ${form}`, before, event]);
    }
  };
  let planned = false;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.models.review.reviewers = ['claude-agent/haiku', 'fixture/review-b']; },
    async during({ session, role, turn, emit }) {
      const base = () => ({ sessionID: session.id, agent: role, model: clone(session.model), messages: f.project(session.history) });
      if (turn) return;
      if (role === 'azpr-review-reviewer') await look('a reviewer on the Claude provider', emit, base);
      if (role === 'azpr-review-reviewerb') await look('a reviewer on another provider', emit, base);
      if (role !== 'azpr-review-comment-plan' || planned) return;
      planned = true;
      // Eleven more steps of the turn: the request after them is told to finish without tools.
      for (let step = 0; step < 11; step++) {
        await emit('session', 'context', { ...base(), system: [], tools: {} });
        await emit('session', 'model.request', { sessionID: session.id, agent: role, model: clone(session.model), kind: 'primary' });
      }
      await look('a planning session that is told to finish', emit, base);
    } });
  assert.match(await f.command(), COMPLETE);
  assert.match(await f.command('pr-comment', ''), /\] PREVIEW/);
  await look('an ordinary session', f.emit, () => ({ sessionID: 'ordinary', agent: 'build', model: { providerID: 'claude-agent', id: 'haiku', variant: 'high' }, messages: [{ id: 'msg_1', role: 'user', content: [{ type: 'text', text: 'Hello.' }] }] }));
  assert.equal(looked.length, 8, 'Each kind of session had its two requests.');
  for (const [name, before, after] of looked) {
    // The hook was at work in this request: a tool that is not the session's was taken out of it.
    assert.ok(Object.keys(after.tools).length < 3, `${name}: the tools were looked at`);
    const emptied = /on the Claude provider|told to finish/.test(name);
    assert.equal(after.options.claudeCodeInstructions, emptied ? '' : given, `${name}: the option is the Claude provider's alone`);
    const rest = ({ system: _system, messages: _messages, tools: _tools, options: { claudeCodeInstructions: _option, ...others }, ...event }) => ({ ...event, options: others });
    assert.deepEqual(rest(after), rest(before), `${name}: every other field is as it was, and none was added`);
    assert.deepEqual(after.messages, before.messages, `${name}: messages that hold nothing the host wrote of instructions stay as they were`);
    for (const id of Object.keys(after.tools)) assert.deepEqual(after.tools[id], before.tools[id], `${name}: a tool that stays listed is as it was`);
  }
});

test('a response with nothing to see that OpenCode follows up by itself costs no new session and no correction turn; three in a row fail the session, which is tried once more', async t => {
  const reviewer = answers => ({ role, session }) => role === 'azpr-review-reviewer' ? answers(session) : undefined;
  // The model is asked again in the same execution, with the host's own words in the request, and answers.
  for (const empties of [[[]], [[{ type: 'text', text: ' \n' }], [{ type: 'reasoning', text: 'PRIVATE_REASONING' }]]]) {
    const f = await fixture(t, { files: ['/src/Main.java'], answer: reviewer(() => ({ $empty: empties })) });
    const receipt = await f.command();
    assert.match(receipt, COMPLETE, receipt);
    const [session, ...more] = f.sessionsFor('azpr-review-reviewer');
    assert.deepEqual([more.length, f.calls.filter(call => call.kind === 'prompt' && call.sessionID === session.id).length], [0, 1], 'One session, and AZPR prompted it once.');
    assert.deepEqual(session.history.map(message => message.type), ['user', 'assistant', ...empties.flatMap(() => ['assistant', 'synthetic']), 'assistant', 'idle'], 'After the message whose tools read the file.');
    const stage = (await stageRecords(receipt)).find(item => item.sessionID === session.id);
    assert.deepEqual([stage.status, stage.attempt, stage.failureClass], ['COMPLETE', 1, undefined]);
    assert.doesNotMatch(receipt, /another message|PRIVATE_REASONING/);
  }
  // What the host asks takes nothing from AZPR's own corrections and stands for none: with none allowed the answer after
  // it counts, and one that cannot be used is corrected in the same session, where the same can happen again.
  const none = await fixture(t, { files: ['/src/Main.java'], settings: s => { s.workflow.repairAttempts = 0; }, answer: reviewer(() => ({ $empty: [[]] })) });
  assert.match(await none.command(), COMPLETE);
  assert.deepEqual(none.sessionsFor('azpr-review-reviewer').map(session => session.history.filter(message => message.type === 'user').length), [1]);
  const turns = new Map();
  const corrected = await fixture(t, { files: ['/src/Main.java'], answer: reviewer(session => { turns.set(session.id, (turns.get(session.id) ?? 0) + 1); return { $empty: [[]], ...(turns.get(session.id) === 1 ? { answer: 'No JSON here.' } : {}) }; }) });
  const repaired = await corrected.command();
  assert.match(repaired, COMPLETE, repaired);
  assert.deepEqual(corrected.sessionsFor('azpr-review-reviewer').map(session => session.history.map(message => message.type).join(' ')), ['user assistant assistant synthetic assistant idle user assistant synthetic assistant idle']);
  assert.match(repaired, /\n- azpr-review-reviewer \[reviewer 1 of 2\]: COMPLETE; [^\n]*repair-turns=1/, repaired);
  // The host gives up after the third one: that execution failed, and the stage is tried once more in a new session.
  let first;
  const g = await fixture(t, { files: ['/src/Main.java'], answer: reviewer(session => { first ??= session.id; return session.id === first ? { $empty: [[], [], []] } : undefined; }) });
  const receipt = await g.command();
  assert.match(receipt, COMPLETE, receipt);
  assert.match(receipt, /\n- azpr-review-reviewer \[reviewer 1 of 2\]: FAILED; [^\n]*failure=transient; error=\[AZPR\] Reviewer execution did not finish successfully \(session=failed; terminal=failed; assistantResponses=4; finish=stop\)/);
  assert.equal(g.sessionsFor('azpr-review-reviewer').length, 2);
});

test('what the host wrote of instructions is taken out of a request where it is as the host builds it; what another hook changed goes out as it is and is counted; a message that only looks like a load is someone else\'s', async t => {
  const load = instructionLoad(), update = { id: 'msg_update', type: 'system', text: 'The instructions changed:\nInstructions from: /work/AGENTS.md\nCHANGED RULES', metadata: { notice: 'instructions' } };
  const FOREIGN = /azpr-review-reviewer \[reviewer 1 of 2\]: FAILED; [^\n]*failure=transient; error=\[AZPR\] The session received another message during this turn/;
  // In the first session only: where a stage runs again, its new session gets no such message.
  const once = run => { let first; return input => { if (input.role !== 'azpr-review-reviewer') return; first ??= input.session.id; if (input.session.id === first) return run(input); }; };
  const read = { path: 'sub/note.txt' };
  // The host left such a message in the turn: an update, or a load after the session's own native read. It is the
  // host's doing and ends no turn. A message without the host's list of paths is someone else's, and so is one
  // of the load's form in a session that did not read natively.
  for (const [name, message, reads, result] of [['a load after a native read', load, true, COMPLETE], ['an update', update, false, COMPLETE],
    ['a notice without the paths', { id: 'msg_notice', type: 'synthetic', text: 'Instructions from: /work/sub/AGENTS.md\nNESTED RULES' }, true, FOREIGN], ['a load without a native read', load, false, FOREIGN]]) {
    const f = await fixture(t, { files: ['/src/Main.java'], during: once(async ({ session, turn, invoke }) => { if (turn) return; if (reads) await invoke(session, 'read', read); session.history.push(clone(message)); }) });
    assert.match(await f.command(), result, name);
  }
  // A request as OpenCode builds it from the session, and what a hook that ran before AZPR's may have made of it.
  let f;
  const request = (session, role, change = messages => messages) => ({ sessionID: session.id, agent: role, model: clone(session.model), system: placeSystem(), messages: change(f.project(session.history)), tools: {} });
  const holding = result => result.messages.filter(message => JSON.stringify(message).includes('NESTED RULES') || JSON.stringify(message).includes('CHANGED RULES')).length;
  const run = async (changes, { turn: when = 0, answer } = {}) => {
    const seen = [];
    f = await fixture(t, { files: ['/src/Main.java'], ...(answer ? { answer } : {}), during: once(async ({ session, role, turn, emit, invoke }) => {
      if (!turn) { await invoke(session, 'read', read); session.history.push(clone(load), clone(update)); }
      if (turn !== when) return;
      for (const change of changes) {
        try { seen.push(holding(await emit('session', 'context', request(session, role, change)))); }
        catch (error) { seen.push(error.message); }
      }
    }) });
    const receipt = await f.command();
    return { receipt, seen, record: (await stageRecords(receipt)).find(record => record.role === 'azpr-review-reviewer').requestObservations };
  };
  const prompt = messages => messages.findLast(message => message.role === 'user' && message.metadata?.azprGrant);
  // The fixture's own request of the turn has no parts to tell apart and is counted once, here as everywhere.
  const counted = await run([undefined]);
  assert.match(counted.receipt, COMPLETE);
  assert.deepEqual([counted.seen, counted.record.instructionLoads, counted.record.instructionUpdates, counted.record.placeInstructionsNotToldApart], [[0], 1, 1, 1]);
  // Taken out, both of them: as the host built the request; with the update twice; where a hook dropped them or
  // added a message of its own. A request is not refused for what a hook made of it otherwise: one whose prompt
  // a hook dropped or repeated goes out too.
  for (const [name, change] of [['the update twice', messages => messages.flatMap(message => message.role === 'system' ? [message, clone(message)] : [message])],
    ['neither among the messages', messages => messages.filter(message => message.id !== load.id && message.role !== 'system')],
    ['a user message that a hook added', messages => [...messages, { role: 'user', content: 'added by a hook' }]],
    ['the turn\'s prompt dropped', messages => messages.filter(message => message !== prompt(messages))], ['the turn\'s prompt twice', messages => [...messages, clone(prompt(messages))]]]) {
    const sent = await run([change, change]);
    assert.match(sent.receipt, COMPLETE, name);
    assert.deepEqual([sent.seen, sent.record.placeInstructionsNotToldApart], [[0, 0], 1], name);
  }
  // Not the host's message as the host builds it: it stays as it is, since it may hold what is not the host's,
  // and the request goes out. Where the message still has the load's ID, the record counts the request; where
  // nothing says what it is, nothing is counted. The request that the host builds next is as always.
  const joined = messages => messages.map(message => message.id === load.id ? { ...message, content: [{ type: 'text', text: `The command ended: exit 0\n\n${load.text}` }] } : message);
  for (const [name, change, held, notToldApart] of [
    ['something joined to the load', joined, 1, 2],
    ['the load\'s text as a string', messages => messages.map(message => message.id === load.id ? { ...message, content: load.text } : message), 1, 2],
    ['the load\'s text in two parts', messages => messages.map(message => message.id === load.id ? { ...message, content: [{ type: 'text', text: load.text.slice(0, 9) }, { type: 'text', text: load.text.slice(9) }] } : message), 1, 2],
    ['the load as another role', messages => messages.map(message => message.id === load.id ? { ...message, role: 'assistant' } : message), 1, 2],
    ['the load under another ID', messages => messages.map(message => message.id === load.id ? { ...message, id: 'msg_renamed' } : message), 1, 1],
    ['the load joined to the prompt', messages => messages.filter(message => message.id !== load.id).map(message => message === prompt(messages) ? { ...message, content: [{ type: 'text', text: `${message.content[0].text}\n\n${load.text}` }] } : message), 1, 1],
    ['the update written as a plain string', messages => messages.map(message => message.role === 'system' ? { role: 'system', content: update.text } : message), 1, 1],
    ['the update with a mark of another hook', messages => messages.map(message => message.role === 'system' ? { ...message, metadata: { plugin: 'other' } } : message), 1, 1],
  ]) {
    const kept = await run([change, undefined]);
    assert.match(kept.receipt, COMPLETE, name);
    assert.deepEqual([kept.seen, kept.record.placeInstructionsNotToldApart], [[held, 0], notToldApart], name);
  }
  // The same in a later turn of the session: the load stands before the correction's prompt, and is taken out of
  // that turn's request as well.
  const later = await run([undefined, joined], { turn: 1, answer: input => input.role === 'azpr-review-reviewer' && !input.turn ? 'Not the JSON that was asked for.' : undefined });
  assert.match(later.receipt, COMPLETE);
  assert.deepEqual([later.seen, later.record.placeInstructionsNotToldApart], [[0, 1], 3]);
  // AZPR's own prompt is the session's message of a person's type: whatever another hook wrote on it in a request,
  // it is no load, and the model gets it.
  let kept;
  const k = await fixture(t, { files: ['/src/Main.java'], during: once(async ({ session, role, turn, emit }) => {
    if (turn) return;
    const own = session.history.findLast(message => message.type === 'user');
    const result = await emit('session', 'context', { sessionID: session.id, agent: role, model: clone(session.model), system: [], tools: {},
      messages: k.project(session.history).map(message => message.id === own.id ? { ...message, metadata: { ...message.metadata, instruction: { paths: ['/work/AGENTS.md'] } } } : message) });
    kept = result.messages.some(message => message.id === own.id);
  }) });
  assert.match(await k.command(), COMPLETE);
  assert.equal(kept, true);
});

const outcome = async run => { try { await run(); return 'ran'; } catch (error) { return error.message; } };

test('a private session gets a model request and a tool only while a turn of it is open', async t => {
  const refused = [];
  let reads;
  const f = await fixture(t, { files: ['/src/Main.java'],
    // The first reviewer's first answer needs a correction, so its session has a second turn.
    answer(input) { return input.role === 'azpr-review-reviewer' && input.turn === 0 ? 'Not the JSON that was asked for.' : undefined; },
    // Between the two turns the host does something in the session by itself, as when a background command that
    // ended wakes it: a request, a tool call through the host, and a call of AZPR's tool itself.
    async admitting({ session, role, turn, emit, invoke }) {
      if (role !== 'azpr-review-reviewer' || turn !== 1) return;
      refused.push(await outcome(() => emit('session', 'context', { sessionID: session.id, agent: role, model: clone(session.model), system: [], messages: [], tools: {} })));
      refused.push(await outcome(() => invoke(session, 'azpr_read_file', { path: '/src/Other.java', version: 'head' })));
      refused.push(await outcome(() => f.registry.tool('azpr_read_file').execute({ path: '/src/Other.java', version: 'head' }, { sessionID: session.id, agent: role })));
      reads = f.azure.callsTo('items').length;
    } });
  const receipt = await f.command();
  assert.match(receipt, /\] COMPLETE/, receipt);
  assert.deepEqual(refused, ['[AZPR] No reviewer turn is open in this session; a request the host starts by itself is not authorized.', '[AZPR] Review tool authorization expired.',
    '[AZPR] AZPR tools are available only to an active AZPR reviewer session.']);
  assert.equal(f.azure.callsTo('items').filter(call => /Other\.java/.test(JSON.stringify(call.query))).length, 0, 'Nothing was read for the session between its turns.');
  assert.ok(reads >= 1);
  // The second turn runs as always: the prompt that is admitted opens it.
  const [stage] = (await stageRecords(receipt)).filter(record => record.role === 'azpr-review-reviewer');
  assert.deepEqual([stage.status, stage.repairs?.length, stage.sessionReads], ['COMPLETE', 1, 1]);
});

test('input that reaches a session while it goes idle is part of its turn; what the host starts after the turn\'s marker gets no request and no tool', async t => {
  const azure = fakeAzure({ files: ['/src/Main.java'], sources: { '/src/Extra.java': 'extra\n', '/src/Unasked.java': 'unasked\n', '/src/Late.java': 'late\n' } });
  const frame = (session, role) => ({ sessionID: session.id, agent: role, model: clone(session.model), system: [], messages: f.project(session.history), tools: {} });
  const request = (session, role) => ({ sessionID: session.id, agent: role, model: clone(session.model), kind: 'primary' });
  const seen = { resting: [], woken: [] };
  let f, answer;
  f = await fixture(t, { azure, settings: quickSettings,
    answer(input) { if (input.role === 'azpr-quick-reviewer') answer = JSON.stringify(defaultAnswer(input)); return undefined; },
    // The notice of a background command reaches the session in the moment it goes idle: OpenCode goes on in the
    // same execution, so the model is asked again, may read a file, and answers once more before the marker. The
    // session's messages hold no marker after the prompt yet, so all of it is the turn's.
    async resting({ session, role, emit, invoke, model, next }) {
      if (role !== 'azpr-quick-reviewer') return;
      seen.resting.push(await outcome(() => emit('session', 'context', frame(session, role))));
      seen.resting.push(await outcome(() => emit('session', 'model.request', request(session, role))));
      // The model's next message asks for a tool call, which is that message's.
      session.step = undefined;
      seen.resting.push(await outcome(() => invoke(session, 'azpr_read_file', { path: '/src/Extra.java', version: 'head' })));
      // A call that names no message of the session reads its file and is credited to no turn.
      seen.resting.push(await outcome(() => f.registry.tool('azpr_read_file').execute({ path: '/src/Unasked.java', version: 'head' }, { sessionID: session.id, agent: role })));
      session.history.push({ id: next(), type: 'assistant', agent: role, model, finish: 'stop', time: { created: 3, completed: 4 }, content: [{ type: 'text', text: answer }] });
    },
    // The same notice a moment later: the execution has ended and left its marker, and OpenCode starts another one
    // by itself, which the wait for the session covers too.
    async woken({ session, role, emit, invoke }) {
      if (role !== 'azpr-quick-reviewer') return;
      seen.woken.push(await outcome(() => emit('session', 'context', frame(session, role))));
      seen.woken.push(await outcome(() => emit('session', 'model.request', request(session, role))));
      seen.woken.push(await outcome(() => invoke(session, 'azpr_read_file', { path: '/src/Late.java', version: 'head' })));
      seen.woken.push(await outcome(() => f.registry.tool('azpr_read_file').execute({ path: '/src/Late.java', version: 'head' }, { sessionID: session.id, agent: role })));
      // Asked a second time, the answer is the same without another look at the session.
      seen.woken.push(await outcome(() => emit('session', 'context', frame(session, role))));
      // A retry is a request too: the host's proposal to send one again is turned down.
      const retry = await emit('session', 'retry', { sessionID: session.id, agent: role, model: clone(session.model), error: { type: 'provider.transport' }, attempt: 2, decision: { retry: true, delay: 5 } });
      seen.woken.push(retry.decision);
    } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  const closed = '[AZPR] No reviewer turn is open in this session; a request the host starts by itself is not authorized.';
  assert.deepEqual(seen.resting, ['ran', 'ran', 'ran', 'ran']);
  assert.deepEqual(seen.woken, [closed, '[AZPR] Model request has no authorized primary context.', '[AZPR] Review tool authorization expired.',
    '[AZPR] AZPR tools are available only to an active AZPR reviewer session.', closed, { retry: false }]);
  const read = path => azure.callsTo('items').filter(call => JSON.stringify(call.query).includes(path)).length;
  assert.deepEqual([read('Extra.java') > 0, read('Unasked.java') > 0, read('Late.java')], [true, true, 0], 'What the turn read was read; nothing was read after it.');
  const [stage] = await stageRecords(receipt);
  // Two reads count for the session, the assigned file and the one read while the turn went on: each was asked
  // for by an assistant message of the turn. The one that named no message does not count. The session's messages
  // were looked at before each request of the open turn: its own two, and the first one after the marker, which
  // closed the grant, so that the second needed no look.
  assert.deepEqual([stage.status, stage.sessionReads, stage.modelRequests], ['COMPLETE', 2, 2]);
  assert.deepEqual([stage.requestObservations.turnChecks, stage.requestObservations.refusedOutsideTurn], [3, 2]);
  assert.deepEqual(stage.requestObservations.retries.at(-1), { attempt: 2, proposed: true, allowed: false });
});

test('a turn ends at a step the host interrupted or a person declined: what the host starts afterwards gets no request, no retry and no tool, and the pass fails as interrupted', async t => {
  // The step's message carries the host's own error, or one that came first in that step (a finish reason the host
  // did not know); either way the declined call says what ended the step.
  for (const [name, declined] of [['interrupted', true], ['another error first', { error: { type: 'provider.invalid-output', message: 'unknown finish' } }]]) {
    const azure = fakeAzure({ files: ['/src/Main.java'], sources: { '/src/Late.java': 'late\n' } });
    const seen = [];
    let f;
    f = await fixture(t, { azure, settings: quickSettings,
      answer(input) { return input.role === 'azpr-quick-reviewer' ? { $declined: declined } : undefined; },
      // The notice of a background command woke the session as the declined step ended: OpenCode starts another
      // execution at once, no marker standing after the prompt. That execution is not the turn's.
      async declined({ session, role, emit, invoke, next }) {
        if (role !== 'azpr-quick-reviewer') return;
        session.history.push({ id: next(), type: 'synthetic', text: '<background-result kind="shell" id="sh_1" state="completed">done</background-result>' });
        const frame = { sessionID: session.id, agent: role, model: clone(session.model), system: [], messages: f.project(session.history), tools: {} };
        seen.push(await outcome(() => emit('session', 'context', frame)));
        seen.push(await outcome(() => emit('session', 'model.request', { sessionID: session.id, agent: role, model: clone(session.model), kind: 'primary' })));
        const retry = await emit('session', 'retry', { sessionID: session.id, agent: role, model: clone(session.model), error: { type: 'provider.transport' }, attempt: 2, decision: { retry: true, delay: 5 } });
        seen.push(retry.decision);
        // A step of that execution asks for AZPR's tool and a native one; AZPR's tool is also called directly.
        session.step = undefined;
        seen.push(await outcome(() => invoke(session, 'azpr_read_file', { path: '/src/Late.java', version: 'head' })));
        seen.push(await outcome(() => invoke(session, 'read', { filePath: 'notes.txt' })));
        seen.push(await outcome(() => f.registry.tool('azpr_read_file').execute({ path: '/src/Late.java', version: 'head' }, { sessionID: session.id, agent: role })));
        // Its request was refused, so that execution failed and left its marker.
        session.history.push({ id: next(), type: 'idle', outcome: 'failed' });
        session.outcome = 'failed';
      } });
    const receipt = await f.command('pr-quick');
    assert.match(receipt, /^- azpr-quick-reviewer: FAILED; session=ses_[A-Za-z0-9_]+; model=[^;]+; failure=permanent; error=\[AZPR\] Reviewer execution did not finish successfully \(session=failed; terminal=interrupted; assistantResponses=\d; finish=\w+\)\.$/m, `${name}\n${receipt}`);
    assert.equal([...receipt.matchAll(/^- azpr-quick-reviewer/gm)].length, 1, `${name}: a declined pass is not tried again.`);
    assert.deepEqual(seen, ['[AZPR] No reviewer turn is open in this session; a request the host starts by itself is not authorized.', '[AZPR] Model request has no authorized primary context.',
      { retry: false }, '[AZPR] Review tool authorization expired.', '[AZPR] Review tool authorization expired.', '[AZPR] AZPR tools are available only to an active AZPR reviewer session.'], name);
    assert.equal(azure.callsTo('items').filter(call => JSON.stringify(call.query).includes('Late.java')).length, 0, `${name}: nothing was read after the declined step.`);
    const [stage] = await stageRecords(receipt);
    assert.deepEqual([stage.status, stage.failureClass, stage.execution.terminalOutcome, stage.execution.interrupted, stage.modelRequests, stage.requestObservations.refusedOutsideTurn],
      ['FAILED', 'permanent', 'interrupted', true, 1, 1], name);
  }
});

test('a correction turn that a person\'s decline ended leaves the answer before it standing', async t => {
  // One pass over one file: its answer has one finding that passes and one without a location. In the correction
  // turn a person declines a shell request without a message.
  const f = await fixture(t, { settings: quickSettings, answer(input) {
    if (input.role !== 'azpr-quick-reviewer') return undefined;
    if (input.turn) return { $declined: true };
    return unplacedAnswer(input);
  } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/, receipt);
  assert.match(receipt, /\n- azpr-quick-reviewer: COMPLETE; session=[^;\n]+; model=fixture\/quick-reviewer; repair-turns=1;[^\n]*repair=failed:permanent\n/, receipt);
  assert.equal(f.sessionsFor('azpr-quick-reviewer').length, 1, 'No new session: the answer before the declined turn is the review.');
  const saved = await savedReview(f, reviewId(receipt));
  assert.deepEqual(saved.final.dispositions.map(row => [row.id, row.status]), [['F-1', 'REPORTED'], ['F-2', 'NEEDS_INFO']]);
  const [stage] = await stageRecords(receipt);
  assert.deepEqual([stage.repairFailure.turn, stage.repairFailure.failureClass], [1, 'permanent']);
  assert.match(stage.repairFailure.error, /terminal=interrupted/);
});

test('a hook that cannot be registered fails the load like any other, also one for the requests built outside a turn', async t => {
  // OpenCode registers a hook under any name and never runs one it does not know: a registration that fails is no
  // sign of a host without that hook, and requests built outside a turn would keep AZPR's tools unnoticed.
  for (const name of ['session:compaction', 'session:generate', 'session:context']) {
    await assert.rejects(fixture(t, { hookFailure: name }), new RegExp(`Fixture cannot register ${name}`), name);
  }
});

test('a request is the turn\'s only on the word of the session\'s own messages: where they cannot be read, or do not hold the turn\'s prompt, it is refused', async t => {
  const refused = stage => [stage.status, stage.modelRequests, stage.requestObservations.turnChecks, stage.requestObservations.refusedOutsideTurn];
  // The first look at a session's messages fails, in the first session of the pass only: its request is refused,
  // the turn fails, and the pass runs again in a new session, where the messages can be read.
  let failed;
  const f = await fixture(t, { settings: quickSettings, reading(session) { if (session.agent === 'azpr-quick-reviewer' && !failed) { failed = session.id; throw new Error('Fixture cannot read the session'); } } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  const [first, second] = (await stageRecords(receipt)).filter(record => record.role === 'azpr-quick-reviewer');
  // The record says that the turn could not be read, which is not the same as a request that was none of a turn's.
  const UNREAD = '[AZPR] The messages of this session could not be read, so its request cannot be taken for a reviewer turn\'s and is not authorized.';
  assert.deepEqual([first.sessionID, ...refused(first), first.requestObservations.turnUnreadable, first.attempt], [failed, 'FAILED', 0, 1, undefined, 1, 1]);
  assert.deepEqual([...refused(second), second.requestObservations.turnUnreadable, second.attempt], ['COMPLETE', 1, 1, undefined, undefined, 2]);
  assert.equal(f.sessions.get(failed).failure, UNREAD);
  // The host had begun an execution by itself when the correction's prompt was admitted (the notice of a background
  // command woke the session): its request was built before the prompt became a message, and is not the turn's. It
  // is refused, and the turn's own request, which holds the prompt, goes through.
  let early;
  const e = await fixture(t, { settings: quickSettings, answer: input => input.role === 'azpr-quick-reviewer' && !input.turn ? 'Not the JSON that was asked for.' : undefined,
    async admitted({ session, role, turn, emit, invoke }) {
      if (role !== 'azpr-quick-reviewer' || turn !== 1) return;
      early = [await outcome(() => emit('session', 'context', { sessionID: session.id, agent: role, model: clone(session.model), system: [], messages: e.project(session.history), tools: {} })),
        // What follows a request needs a request of this turn that was found to be the turn's: there is none yet.
        await outcome(() => emit('session', 'model.request', { sessionID: session.id, agent: role, model: clone(session.model), kind: 'primary' })),
        await outcome(() => invoke(session, 'azpr_read_file', { path: '/src/Main.java', version: 'head' })),
        await outcome(() => e.registry.tool('azpr_read_file').execute({ path: '/src/Main.java', version: 'head' }, { sessionID: session.id, agent: role, messageID: session.step })),
        (await emit('session', 'retry', { sessionID: session.id, agent: role, model: clone(session.model), error: { type: 'provider.transport' }, attempt: 2, decision: { retry: true, delay: 5 } })).decision];
    } });
  const corrected = await e.command('pr-quick');
  assert.match(corrected, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  assert.deepEqual(early, ['[AZPR] No reviewer turn is open in this session; a request the host starts by itself is not authorized.', '[AZPR] Model request has no authorized primary context.',
    '[AZPR] Review tool authorization expired.', '[AZPR] AZPR tools are available only to an active AZPR reviewer session.', { retry: false }]);
  const [stage] = (await stageRecords(corrected)).filter(record => record.role === 'azpr-quick-reviewer');
  assert.deepEqual([...refused(stage), stage.repairs.length], ['COMPLETE', 2, 3, 1, 1]);
  // A look that fails in the middle of a turn ends what an earlier request of the turn allowed: the request is
  // refused, and until a request of the turn is looked at again the session gets no tool and no retry either.
  let unreadable = false;
  const midway = [];
  const m = await fixture(t, { settings: quickSettings, reading() { if (unreadable) throw new Error('Fixture cannot read the session'); },
    async during({ session, role, turn, emit }) {
      if (role !== 'azpr-quick-reviewer' || turn) return;
      const frame = () => ({ sessionID: session.id, agent: role, model: clone(session.model), system: [], messages: m.project(session.history), tools: {} });
      const tool = () => m.registry.tool('azpr_read_file').execute({ path: '/src/Main.java', version: 'head' }, { sessionID: session.id, agent: role });
      const retry = async () => (await emit('session', 'retry', { sessionID: session.id, agent: role, model: clone(session.model), error: { type: 'provider.transport' }, attempt: 2, decision: { retry: true, delay: 5 } })).decision.retry;
      midway.push(await outcome(tool), await retry());
      unreadable = true;
      midway.push(await outcome(() => emit('session', 'context', frame())));
      unreadable = false;
      midway.push(await outcome(tool), await retry());
      midway.push(await outcome(() => emit('session', 'context', frame())), await outcome(tool), await retry());
      // The same for a request that is refused before the turn is looked at: one for another model than the session's.
      midway.push(await outcome(() => emit('session', 'context', { ...frame(), model: { providerID: 'fixture', id: 'another-model' } })), await outcome(tool), await retry());
      midway.push(await outcome(() => emit('session', 'context', frame())), await outcome(tool), await retry());
    } });
  assert.match(await m.command('pr-quick'), /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  const NO_TOOL = '[AZPR] AZPR tools are available only to an active AZPR reviewer session.';
  assert.deepEqual(midway.slice(0, 8), ['ran', true, UNREAD, NO_TOOL, false, 'ran', 'ran', true]);
  assert.match(midway[8], /^\[AZPR\] /);
  assert.deepEqual(midway.slice(9), [NO_TOOL, false, 'ran', 'ran', true]);
  // The prompt is known among the session's messages by the nonce it was sent with, not by what the prompt hook
  // says of it: a host whose hook does not name the message works like any other.
  const g = await fixture(t, { settings: quickSettings, promptID: false });
  const unnamed = await g.command('pr-quick');
  assert.match(unnamed, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  assert.deepEqual((await stageRecords(unnamed)).filter(record => record.role === 'azpr-quick-reviewer').map(refused), [['COMPLETE', 1, 1, undefined]]);
});

test('what a session read is what the turns read whose answers were taken, by the assistant messages that asked for the calls', async t => {
  // One pass over one file. Its first answer has a finding in a file the session did not read, which the runtime
  // asks it to correct. In the correction turn the session reads that file with AZPR's tool, which returns its
  // source each time: what differs is whether that read counts for an answer.
  const azure = fakeAzure({ files: ['/src/Main.java'], sources: { '/src/Other.java': 'other\nsecond line\n' } });
  const run = async how => {
    let returned;
    const f = await fixture(t, { azure, settings: quickSettings,
      answer(input) {
        if (input.role !== 'azpr-quick-reviewer') return undefined;
        if (input.turn && how === 'the turn fails') return { $provider: 401 };
        return { ...defaultAnswer(input), findings: [ownFinding(input, '/src/Main.java'), ownFinding(input, '/src/Other.java', 'medium', 2)] };
      },
      dispatching: ({ role, turn }) => !(how === 'the host ran no hook for the request' && role === 'azpr-quick-reviewer' && turn === 1),
      async during({ session, role, turn, invoke }) {
        if (role !== 'azpr-quick-reviewer' || turn !== 1) return;
        const read = { path: '/src/Other.java', version: 'head' };
        // A call that names the assistant message of the turn before, whose answer was taken already.
        returned = how === 'asked by a message of the turn before'
          ? await f.registry.tool('azpr_read_file').execute(read, { sessionID: session.id, agent: role, messageID: session.history.find(message => message.type === 'assistant').id })
          : await invoke(session, 'azpr_read_file', read);
      } });
    const receipt = await f.command('pr-quick');
    const [stage] = (await stageRecords(receipt)).filter(record => record.role === 'azpr-quick-reviewer');
    // The tool returned the file's source to the session in the correction turn, whatever became of the turn.
    assert.match(returned.output, /2 \| second line/, how);
    return { receipt, stage, statuses: (await savedReview(f, reviewId(receipt))).final.dispositions.map(row => row.status) };
  };
  // The correction turn succeeds and its answer is the one that stands: its read counts, and the finding is reported.
  const corrected = await run('the turn succeeds');
  assert.deepEqual([corrected.stage.status, corrected.stage.repairs.length, corrected.stage.repairFailure, corrected.stage.sessionReads, corrected.statuses], ['COMPLETE', 1, undefined, 2, ['REPORTED', 'REPORTED']]);
  // The correction turn fails after the same read: the answer before it stands, and the read, which was made
  // after that answer was given, does not count.
  const kept = await run('the turn fails');
  assert.match(kept.receipt, /\n- azpr-quick-reviewer: COMPLETE; [^\n]*repair=failed:permanent\n/);
  assert.deepEqual([kept.stage.sessionReads, kept.statuses], [1, ['REPORTED', 'NEEDS_INFO']]);
  // The correction turn succeeds, and the read was asked for by a message that is none of that turn: it counts
  // for no answer, neither the one that was taken before nor this one, so the session is asked once more, and
  // the finding stays what it was.
  const other = await run('asked by a message of the turn before');
  assert.deepEqual([other.stage.status, other.stage.repairs.length, other.stage.repairFailure, other.stage.sessionReads, other.statuses], ['COMPLETE', 2, undefined, 1, ['REPORTED', 'NEEDS_INFO']]);
  // The correction turn answers, but the host ran no hook for its request: such an answer is not taken, and
  // nothing of that turn is kept, its read no more than its answer.
  const unannounced = await run('the host ran no hook for the request');
  assert.match(unannounced.receipt, /\n- azpr-quick-reviewer: COMPLETE; [^\n]*repair=failed:/);
  assert.match(unannounced.stage.repairFailure.error, /Required V2 prompt\/context hooks were not observed/);
  assert.deepEqual([unannounced.stage.sessionReads, unannounced.statuses], [1, ['REPORTED', 'NEEDS_INFO']]);
});

test('a message that asks the model to continue an interrupted answer is never the host\'s', async t => {
  // OpenCode before 2.3.0 queued such a message after a stream that broke; the hosts AZPR supports retry the step and
  // queue nothing. The message is known by its text alone, which anyone can post into a session: whatever version a
  // host says it is, it is someone else's message, also where the step before it failed marked, and also where AZPR
  // allowed the host's retry and a request of the turn saw that failure marked.
  const posted = { type: 'synthetic', text: 'The previous response was interrupted. Continue from where you left off without repeating completed content.' };
  for (const [label, cut, allowed] of [['a marked step and no retry AZPR allowed', { hook: false, clear: false, posted }, false], ['a retry AZPR allowed', { posted }, true]]) {
    const answer = input => input.role === 'azpr-quick-reviewer' ? { $cuts: [cut] } : undefined;
    for (const version of ['2.2.7', '2.4.1', TESTED_HOST_VERSION, '0.0.0-dev', null]) {
      const current = await fixture(t, { settings: quickSettings, version, answer });
      assert.equal(current.context.app.version, version ?? undefined);
      const refused = await current.command('pr-quick');
      // The message is posted in every session of the reviewer, so the new session that a transient failure is
      // tried again in is refused like the first: no attempt may take it for the host's.
      const attempts = (await stageRecords(refused)).filter(record => record.role === 'azpr-quick-reviewer');
      assert.deepEqual(attempts.map(record => [record.status, record.failureClass, /^\[AZPR\] The session received another message during this turn/.test(record.error)]),
        [['FAILED', 'transient', true], ['FAILED', 'transient', true]], `${label}, ${version}`);
      assert.equal(refused.match(/\n- azpr-quick-reviewer: FAILED; [^\n]*failure=transient; error=\[AZPR\] The session received another message during this turn/g)?.length, 2, `${label}, ${version}`);
      // Each shape is the one it is called: without a retry AZPR allowed nothing was recorded, and with one the
      // request that followed it saw the failed step marked, in either attempt.
      assert.deepEqual(attempts.map(record => [record.requestObservations.retries.filter(retry => retry.allowed).length, record.requestObservations.retriedMarks?.length ?? 0]),
        allowed ? [[1, 1], [1, 1]] : [[0, 0], [0, 0]], `${label}, ${version}`);
    }
  }
});

test('a file that a reviewer reads in several windows is one observation, saved by the first of them', async t => {
  // AZPR's tool returns a window and keeps the whole file for comment planning. The file is the same in every
  // window: saving it again would read and check the stored value each time, for nothing.
  const pages = async f => (await readdir(f.stateDirectory, { recursive: true })).filter(name => name.endsWith('.rows.jsonl')).map(name => join(f.stateDirectory, name));
  let saved, after, whole, together;
  const state = async () => [await pages(f), await Promise.all(saved.map(file => readFile(file, 'utf8')))];
  // How often the text of a file is hashed for a put: twice for each save that is begun (by the run's record of
  // what it has put, and by the store), before either makes one of two puts of a value.
  const OTHER = 'other\nsecond line\n';
  let hashed = 0;
  const restore = replaced(t, cryptoModule, 'createHash', original => (...args) => {
    const hash = original(...args), update = hash.update.bind(hash);
    hash.update = (value, ...rest) => { if (value === OTHER) hashed++; return update(value, ...rest); };
    return hash;
  });
  const f = await fixture(t, { azure: fakeAzure({ files: ['/src/Main.java'], sources: { '/src/Other.java': 'other\nsecond line\n' } }), settings: quickSettings,
    async during({ session, role, turn, invoke }) {
      if (role !== 'azpr-quick-reviewer' || turn) return;
      // Two windows of another file that are read at the same moment share one save.
      const both = await Promise.all([1, 2].map(line => invoke(session, 'azpr_read_file', { path: '/src/Other.java', version: 'head', startLine: line, endLine: line })));
      together = [both.map(result => /\| (other|second line)/.exec(result.output)?.[1]), (await pages(f)).length, hashed];
      restore();
      await Promise.all((await pages(f)).map(file => rm(file)));
      const first = await invoke(session, 'azpr_read_file', { path: '/src/Main.java', version: 'head', startLine: 1, endLine: 1 });
      saved = await pages(f);
      // What a second save would put right, if there were one.
      await Promise.all(saved.map(file => writeFile(file, 'not the pages\n')));
      const second = await invoke(session, 'azpr_read_file', { path: '/src/Main.java', version: 'head', startLine: 2, endLine: 2 });
      after = [...await state(), first.output === second.output];
    },
    // The fixture's reviewer has read the whole file by the time it answers.
    async answer(input) { if (input.role === 'azpr-quick-reviewer' && !input.turn) whole = await state(); } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/);
  assert.deepEqual(together, [['other', 'second line'], 1, 2], 'Each window returned its lines, and the file was saved by one put: its text was hashed for one.');
  assert.equal(saved.length, 1, 'The first window saved the file.');
  assert.deepEqual(after, [saved, ['not the pages\n'], false], 'The second window saved nothing again.');
  assert.deepEqual(whole, [saved, ['not the pages\n']], 'Nor did the read of the whole file after it.');
  assert.deepEqual((await savedReview(f, reviewId(receipt))).toolText.map(item => item.input.path).sort(), ['/src/Main.java', '/src/Other.java']);
});

test('a prompt the host admits after the call that sent it has ended opens no turn', async t => {
  // One pass over one file: its answer has a finding without a location, so the session is sent a correction. The
  // host is slow with that prompt, and the inactivity watchdog stops the stage meanwhile; the answer before stands.
  // Nothing the host could observe says that the call has ended, so the host answers by a timer that is due after
  // the watchdog's: timers run in the order they are due, each with everything it started before the next.
  for (const slow of ['before the prompt hook', 'while the prompt hook reads the session', 'between a request\'s preparation and its dispatch']) {
    let held, requests = 0, late;
    const refused = [];
    const hold = () => new Promise(resolve => setTimeout(resolve, 700));
    const f = await fixture(t, { settings: quickSettings, stageIdleMs: 400,
      answer(input) {
        if (input.role !== 'azpr-quick-reviewer') return undefined;
        return unplacedAnswer(input);
      },
      async admitting({ session, role, turn }) {
        if (role !== 'azpr-quick-reviewer' || turn !== 1) return;
        if (slow === 'before the prompt hook') await hold(); else if (slow.startsWith('while')) held = session.id;
      },
      async getting(sessionID) { if (held === sessionID) { held = undefined; await hold(); } },
      // The prompt was admitted in time and its first request prepared; the host is slow before it sends it.
      async prepared({ session, role, turn }) { if (slow.startsWith('between') && role === 'azpr-quick-reviewer' && turn === 1) { late = session; await hold(); } },
      refused({ role, turn, error }) { refused.push([role, turn, error.message]); },
      during({ role, turn }) { if (role === 'azpr-quick-reviewer' && turn === 1) requests++; } });
    const receipt = await f.command('pr-quick');
    assert.match(receipt, /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/, slow);
    assert.match(receipt, /\n- azpr-quick-reviewer: COMPLETE; [^\n]*repair=failed:idle\n/, slow);
    assert.doesNotMatch(receipt, /Cancellation warning/, slow);
    // Before the hook ran, the prompt is no longer the one that is waited for. Inside the hook, the read of the
    // session ends with the stage, so that the stage's interruption does not wait for a host that stalls.
    assert.deepEqual(refused, slow.startsWith('between') ? [] : [['azpr-quick-reviewer', 1, slow === 'before the prompt hook'
      ? '[AZPR] Only the exact plugin-started reviewer input is authorized.'
      : '[AZPR] Stage inactivity watchdog stopped this stage: no activity for 0.4 s after the prompt was sent (workflow.stageIdleSeconds).']], slow);
    // A request that was prepared while the turn was open is not sent once the turn has closed.
    if (slow.startsWith('between')) assert.equal(late.failure, '[AZPR] Model request has no authorized primary context.');
    const [stage] = await stageRecords(receipt);
    assert.deepEqual([stage.modelRequests, requests, stage.repairFailure.turn, stage.repairFailure.failureClass], [1, 0, 1, 'idle'], slow);
  }
});

test('a stage that is stopped does not wait for a host that stalls while a request reads the session\'s messages', async t => {
  // The host never answers the read that the first request's preparation makes, until the test ends.
  const stalled = deferred();
  t.after(() => stalled.resolve());
  let first;
  const f = await fixture(t, { files: ['/src/Main.java'], settings: quickSettings, stageIdleMs: 400,
    async reading(session) { if (first || session.agent !== 'azpr-quick-reviewer') return; first = session; await stalled.promise; } });
  const receipt = await f.command('pr-quick');
  assert.match(first.failure ?? 'The request is still being prepared.', /^\[AZPR\] .* is not authorized\.$/,
    'The read ended with the stage, and its request was refused, while the host still held the answer back.');
  assert.doesNotMatch(receipt, /Cancellation warning/, 'The stage\'s session settled when it was interrupted.');
  assert.match(receipt, /\] COMPLETE; coverage complete; /, 'The pass ran again in a new session.');
  const passes = (await stageRecords(receipt)).filter(stage => stage.role === 'azpr-quick-reviewer');
  assert.deepEqual(passes.map(stage => [stage.sessionID === first.id, stage.attempt, stage.status, stage.failureClass, stage.modelRequests]), [[true, 1, 'FAILED', 'idle', 0], [false, 2, 'COMPLETE', undefined, 1]]);
});

test('a command of AZPR\'s that arrives as an ordinary prompt is stopped before a model gets it, and the conversation is told', async t => {
  const f = await fixture(t);
  // Every slash command AZPR has: the runtime's, /pr-setup and the terminal part's /pr-panel.
  assert.deepEqual(COMMAND_NAMES, ['pr-check', 'pr-review', 'pr-deep', 'pr-quick', 'pr-stop', 'pr-comment', 'pr-setup', 'pr-panel']);
  for (const text of ['/pr-review https://dev.azure.com/o/p/_git/r/pullrequest/1 focus on auth', '/pr-check', '/pr-comment --publish', '/pr-setup', '/pr-panel', '/pr-deep x', '/pr-quick\nx', '/pr-stop\t1a2b3c4d']) {
    await assert.rejects(f.emit('session', 'prompt', { sessionID: 'ordinary', prompt: { text } }), /was sent as an ordinary prompt, not as a command; it was not passed to a model/, text);
  }
  const told = f.notices.filter(n => n.sessionID === 'ordinary').map(n => n.text);
  assert.deepEqual(told.map(text => /^\[AZPR\] \/(pr-[a-z]+) reached OpenCode as an ordinary prompt, not as a command, so AZPR stopped it: nothing ran and no model received it\./.exec(text)?.[1]),
    ['pr-review', 'pr-check', 'pr-comment', 'pr-setup', 'pr-panel', 'pr-deep', 'pr-quick', 'pr-stop']);
  // Anything else stays the person's own prompt: a question about a command, a longer name, a name AZPR does not
  // have, and a command that does not begin the text, as OpenCode's prompt box takes none that does not: an
  // indented example (a code block in Markdown) with a question after it, or one after a blank line.
  for (const text of ['Hello.', 'What does /pr-review do?', '/pr-reviewer please', '/pr-unknown x', 'see /pr-review', '/pr-review-notes',
    '    /pr-check https://dev.azure.com/o/p/_git/r/pullrequest/1\n\nWhat does this command check?', '  /pr-comment --publish', '\n/pr-review x', '\t/pr-check']) {
    await f.emit('session', 'prompt', { sessionID: 'ordinary', prompt: { text } });
  }
  assert.equal(f.notices.filter(n => n.sessionID === 'ordinary').length, 8);
});

test('a command of AZPR\'s that arrives as a prompt is stopped whoever sent it, the model of another conversation included', async t => {
  // What the host knows of the conversation, and what the prompt's event says of its sender.
  const conversations = { ses_person: {}, ses_child: { parentID: 'ses_other' }, ses_started: { agent: 'general', title: 'Started by a model', metadata: { source: 'session', sessionID: 'ses_other' } } };
  const senders = [{}, { metadata: { source: 'session', sessionID: 'ses_other' } }, { metadata: { azprGrant: 'made up' } }, { agent: 'general', delivery: 'queue', messageID: 'msg_sent' }];
  const f = await fixture(t, { conversation: id => ({ id, location: { directory: '/work' }, ...conversations[id] }) });
  for (const sessionID of Object.keys(conversations)) {
    for (const [index, sender] of senders.entries()) {
      const sent = text => f.emit('session', 'prompt', { sessionID, prompt: { text }, ...sender }), name = `${sessionID}, ${JSON.stringify(sender)}`;
      await assert.rejects(sent(`/pr-review ${f.azure.prUrl()}`), /was sent as an ordinary prompt, not as a command; it was not passed to a model/, name);
      assert.equal(f.notices.filter(notice => notice.sessionID === sessionID && /reached OpenCode as an ordinary prompt/.test(notice.text)).length, index + 1, `${name}: the conversation is told`);
      await sent('What does /pr-review do?');
    }
  }
  assert.deepEqual(f.calls.filter(call => ['create', 'prompt'].includes(call.kind)), [], 'No private session was started.');
});

test('nothing but a command starts a private session: not a load, a prompt, a request or an event, nor a command that is refused or needs no model', async t => {
  const f = await fixture(t, { files: ['/src/Main.java'] });
  const review = reviewId(await f.command());
  assert.ok(f.calls.some(call => call.kind === 'create'), 'The command did.');
  await f.cleanup();
  // What an earlier process left: a saved review without its comments, and a review and its comments cut short.
  const store = await createReviewStore({ root: f.stateDirectory });
  await store.runs.create(leftRun(f.directory, 'aaaa0001'));
  await store.runs.create(leftRun(f.directory, 'aaaa0002', { mode: 'comment', review, publishes: false, stages: [{ sessionID: 'ses_left_plan', role: 'azpr-review-comment-plan', status: 'RUNNING' }] }));
  const g = await fixture(t, { directory: f.directory, azure: f.azure, settings: s => { s.afterReview = { quick: 'preview', review: 'preview', deep: 'preview' }; } });
  // A session that was created or prompted, and a run that says it has started and would create one (a check creates none).
  const started = () => [...g.calls.filter(call => ['create', 'prompt'].includes(call.kind)).map(call => call.title ?? call.text), ...g.notices.map(notice => notice.text).filter(text => /\] STARTED \/pr-(?!check)/.test(text))];
  await g.waitFor(() => interruptedReceipts(g).length === 2);
  assert.deepEqual(started(), [], 'A load that found them started nothing.');
  const ordinary = { sessionID: 'ordinary', agent: 'build', model: { providerID: 'fixture', id: 'x' } }, url = f.azure.prUrl();
  for (const text of ['Hello.', `Please review ${url}`, 'Now preview the comments.']) await g.emit('session', 'prompt', { sessionID: 'ordinary', prompt: { text } });
  await assert.rejects(g.emit('session', 'prompt', { sessionID: 'ordinary', prompt: { text: `/pr-review ${url}` } }), /ordinary prompt/);
  await assert.rejects(g.emit('session', 'prompt', { sessionID: 'ordinary', prompt: { text: `Review ${url}`, agents: [{ id: 'azpr-review-reviewer' }] } }), /cannot be mentioned or delegated/);
  await assert.rejects(g.emit('session', 'prompt', { sessionID: 'ses_left_aaaa0001', prompt: { text: 'Go on.' } }), /Only the exact plugin-started reviewer input/);
  for (const name of ['context', 'compaction', 'generate']) await g.emit('session', name, { ...ordinary, system: [], messages: [{ role: 'user', content: `/pr-review ${url}` }], tools: { read: {} } });
  for (const kind of ['primary', 'compaction', 'generate']) await g.emit('session', 'model.request', { ...ordinary, kind });
  await g.emit('session', 'retry', { ...ordinary, attempt: 2, error: { type: 'provider.transport' }, decision: { retry: true, delay: 0 } });
  await g.invoke({ id: 'ordinary', agent: 'build', model: ordinary.model, history: [] }, 'read', { path: 'notes.md' });
  for (const type of ['session.idle', 'session.renamed', 'session.deleted']) g.publish({ type, data: { sessionID: 'ordinary', title: 'Another name' } });
  assert.deepEqual(started(), [], 'Nor did an ordinary conversation\'s prompts, requests and tools.');
  const answered = (name, text, origin) => g.command(name, text, origin).catch(error => error.message);
  for (const [name, text, said, origin] of [['pr-review', '', /URL/], ['pr-review', 'the open pull request', /URL/], ['pr-quick', url, /models\.quick/], ['pr-review', url, /not a reviewer session/, 'ses_left_aaaa0001'],
    ['pr-comment', 'ffffffff', /No completed review is available/], ['pr-comment', '--preview', /Usage: /], ['pr-stop', '', /No active review/], ['pr-review', '--help', /pr-review/], ['pr-comment', '--list', /Reviews saved for this conversation/], ['pr-check', url, /\] READY/]]) {
    assert.match(String(await answered(name, text, origin)), said, `/${name} ${text}`);
    assert.deepEqual(started(), [], `/${name} ${text} started none.`);
  }
  // An unload waits for what a load began.
  await g.cleanup();
  assert.deepEqual(started(), [], 'Nothing was started in the background either.');
});

test('system parts that cannot be told apart go out as they are, and the stage\'s record counts each such request', async t => {
  const unmarked = () => placeSystem().map(({ metadata, ...part }) => part);
  const edited = () => placeSystem().map(part => part.metadata ? { ...part, text: `${part.text}\n\nADDED BY A HOOK` } : part);
  const sent = {};
  let session;
  const f = await fixture(t, { files: ['/src/Main.java'], async during({ session: current, role, turn, emit }) {
    if (role !== 'azpr-review-reviewer' || turn) return;
    session = current.id;
    for (const [name, system] of Object.entries({ unmarked: unmarked(), edited: edited() })) {
      sent[name] = (await emit('session', 'context', { sessionID: current.id, agent: role, model: clone(current.model), system, messages: f.project(current.history), tools: { read: {} } })).system;
    }
  } });
  const receipt = await f.command();
  assert.deepEqual(sent.unmarked, unmarked(), 'Parts without the host\'s list of sources were changed.');
  assert.deepEqual(sent.edited, edited(), 'Parts whose text is not what the sources give were changed.');
  const { requestObservations } = (await stageRecords(receipt)).find(stage => stage.sessionID === session);
  // The two above, and the fixture's own request, which has no such parts.
  assert.deepEqual([requestObservations.placeInstructions, requestObservations.placeInstructionsNotToldApart], [undefined, 3]);
});

test('a tool that could not be taken out of a request\'s list is refused where it is called', async t => {
  const called = {};
  let listed, session;
  const f = await fixture(t, { files: ['/src/Main.java'], async during({ session: current, role, turn, emit, invoke }) {
    if (role !== 'azpr-review-reviewer' || turn) return;
    session = current.id;
    const event = await emit('session', 'context', { sessionID: current.id, agent: role, model: clone(current.model), system: placeSystem(), messages: f.project(current.history), tools: Object.freeze({ read: {}, edit: {} }) });
    listed = Object.keys(event.tools);
    for (const tool of ['edit', 'read']) called[tool] = await invoke(current, tool, {}).then(() => 'ran', error => error.message);
  } });
  const receipt = await f.command();
  assert.deepEqual(listed, ['read', 'edit'], 'The request went out with the tool in its list.');
  assert.equal((await stageRecords(receipt)).find(stage => stage.sessionID === session).requestObservations.toolsLeftListed, 1);
  assert.equal(called.edit, '[AZPR] edit is not available to this private reviewer.', 'A tool that stayed listed was let through.');
  assert.equal(called.read, 'ran');
});

const CLOSED_TURN = '[AZPR] No reviewer turn is open in this session; a request the host starts by itself is not authorized.';
const NO_TOOL_ANSWER = '[AZPR] AZPR tools are available only to an active AZPR reviewer session.';
const QUICK_COMPLETE = /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/;
const hookFrame = (f, session, more = {}) => ({ sessionID: session.id, agent: session.agent, model: clone(session.model), system: [], messages: f.project(session.history), tools: {}, ...more });
const quickReviewerStage = async receipt => (await stageRecords(receipt)).find(record => record.role === 'azpr-quick-reviewer');

test('a command of AZPR\'s that arrives as a prompt in a private session is refused like any other input there, and leaves no notice in it', async t => {
  const refused = [];
  let reviewer;
  const f = await fixture(t, { settings: quickSettings, async during({ session, role, turn, emit }) {
    if (role !== 'azpr-quick-reviewer' || turn) return;
    reviewer = session.id;
    refused.push(await outcome(() => emit('session', 'prompt', { sessionID: session.id, prompt: { text: '/pr-review x' } })));
  } });
  assert.match(await f.command('pr-quick'), QUICK_COMPLETE);
  // Once its stage has ended, the session is as private as before.
  refused.push(await outcome(() => f.emit('session', 'prompt', { sessionID: reviewer, prompt: { text: '/pr-check' } })));
  const only = '[AZPR] Only the exact plugin-started reviewer input is authorized.';
  assert.deepEqual(refused, [only, only]);
  assert.deepEqual(f.notices.filter(notice => /reached OpenCode as an ordinary prompt/.test(notice.text)), [], 'A notice was left for a reviewer\'s model.');
});

test('what the host wrote of instructions is taken out of a request for the Claude Code provider also where its option is not what the sources give', async t => {
  const load = instructionLoad(), update = { id: 'msg_update', type: 'system', text: 'The instructions changed:\nInstructions from: /work/AGENTS.md\nCHANGED RULES', metadata: { notice: 'instructions' } };
  const given = `${PLACE_SOURCES[0].text}\n\n${PLACE_SOURCES[1].text}`, held = {};
  const f = await fixture(t, { settings: s => { s.models.quick.reviewers = ['claude-agent/haiku']; }, async during({ session, role, turn, emit, invoke }) {
    if (role !== 'azpr-quick-reviewer' || turn) return;
    await invoke(session, 'read', { path: 'sub/note.txt' });
    session.history.push(clone(load), clone(update));
    for (const [name, options] of Object.entries({ 'as the sources give it': { claudeCodeInstructions: given }, 'written another way': { claudeCodeInstructions: `# Your Model\n\n${given}` }, missing: { claudeCodeAgent: 'ROLE' } })) {
      const event = await emit('session', 'context', hookFrame(f, session, { system: placeSystem(), options }));
      held[name] = [/NESTED RULES|CHANGED RULES/.test(JSON.stringify(event.messages)), event.system.length === 3 && event.system[2].text.includes('LOCAL RULES')];
    }
  } });
  assert.match(await f.command('pr-quick'), QUICK_COMPLETE);
  // Whether the messages still hold what the host wrote, and whether the parts still hold the place's sources.
  assert.deepEqual(held, { 'as the sources give it': [false, false], 'written another way': [false, true], missing: [false, true] });
});

test('options behind an accessor are not asked for in a request for the Claude Code provider: its parts stay as they are, and it goes on and is counted', async t => {
  const given = `${PLACE_SOURCES[0].text}\n\n${PLACE_SOURCES[1].text}`, options = { claudeCodeInstructions: given };
  let asked = 0, ended, sent;
  const f = await fixture(t, { settings: s => { s.models.quick.reviewers = ['claude-agent/haiku']; }, async during({ session, role, turn, emit }) {
    if (role !== 'azpr-quick-reviewer' || turn) return;
    const event = Object.defineProperty(hookFrame(f, session, { system: placeSystem() }), 'options', { enumerable: true, configurable: true, get() { asked++; return options; } });
    ended = await outcome(() => emit('session', 'context', event));
    sent = event.system;
    // The turn goes on with a request as the host builds it, so that this test's own assertions say what went wrong.
    await emit('session', 'context', hookFrame(f, session));
  } });
  const receipt = await f.command('pr-quick');
  assert.equal(asked, 0, 'The options\' accessor was called.');
  assert.deepEqual([ended, sent, options], ['ran', placeSystem(), { claudeCodeInstructions: given }]);
  // This request, and the two without any parts: the fixture's own and the one after this.
  assert.equal((await quickReviewerStage(receipt)).requestObservations.placeInstructionsNotToldApart, 3);
});

test('a request\'s session, agent and model are read as the host reads them: behind an accessor or inherited, they count', async t => {
  const ended = {};
  const f = await fixture(t, { settings: quickSettings, async during({ session, role, turn, emit }) {
    if (role !== 'azpr-quick-reviewer' || turn) return;
    const lazy = (name, value) => Object.defineProperty(hookFrame(f, session), name, { enumerable: true, configurable: true, get: () => value });
    const { sessionID, agent, model, ...rest } = hookFrame(f, session);
    ended.sessionID = await outcome(() => emit('session', 'context', lazy('sessionID', sessionID)));
    ended.agent = await outcome(() => emit('session', 'context', lazy('agent', agent)));
    ended.model = await outcome(() => emit('session', 'context', lazy('model', model)));
    ended.inherited = await outcome(() => emit('session', 'context', Object.assign(Object.create({ sessionID, agent, model }), rest)));
    ended.another = await outcome(() => emit('session', 'context', lazy('model', { providerID: 'fixture', id: 'another-model' })));
    await emit('session', 'context', hookFrame(f, session));
  } });
  await f.command('pr-quick');
  assert.deepEqual(ended, { sessionID: 'ran', agent: 'ran', model: 'ran', inherited: 'ran', another: '[AZPR] Model mismatch; no fallback or manual reviewer model switching.' });
});

test('a follow-up turn that a person\'s decline ended leaves the answer before it standing', async t => {
  const f = await fixture(t, { settings: quickSettings, answer(input) {
    if (input.role !== 'azpr-quick-reviewer') return undefined;
    return input.turn ? { $declined: true } : partialAnswer(input.packet, [ownFinding(input, '/src/Main.java')]);
  } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, /\n- azpr-quick-reviewer: PARTIAL; [^\n]*follow-up=failed:permanent/, receipt);
  assert.equal(f.sessionsFor('azpr-quick-reviewer').length, 1, 'No new session: the answer before the declined turn is the review.');
  assert.deepEqual((await savedReview(f, reviewId(receipt))).final.dispositions.map(row => [row.id, row.status]), [['F-1', 'REPORTED']]);
});

test('a turn is opened by the admission of its prompt, not by the call that sends it', async t => {
  let early;
  const f = await fixture(t, { settings: quickSettings, answer: input => input.role === 'azpr-quick-reviewer' && !input.turn ? 'Not the JSON that was asked for.' : undefined,
    // The correction's prompt was sent, and the host has not run the prompt hook for it yet.
    async admitting({ session, role, turn, emit }) {
      if (role === 'azpr-quick-reviewer' && turn === 1) early = await outcome(() => emit('session', 'context', hookFrame(f, session)));
    } });
  const receipt = await f.command('pr-quick');
  assert.match(receipt, QUICK_COMPLETE);
  const { turnChecks, refusedOutsideTurn } = (await quickReviewerStage(receipt)).requestObservations;
  // The session's messages were looked at for the two turns' own requests alone: a closed grant needs no look.
  assert.deepEqual([early, refusedOutsideTurn, turnChecks], [CLOSED_TURN, 1, 2], 'The turn was open before its prompt was admitted.');
});

test('the turn\'s prompt is known by its nonce where the prompt hook\'s event names another message', async t => {
  // The prompt's message and the host's answer to the call that sent it have one ID; the hook's event said another.
  const own = id => id.replace(/^msg_(\d+)$/, 'msg_own_$1');
  let renamed = 0;
  const f = await fixture(t, { settings: quickSettings, reading(session) {
    for (const message of session.history) if (message.type === 'user' && own(message.id) !== message.id) { message.id = own(message.id); renamed++; }
  } });
  const send = f.context.session.prompt;
  f.context.session.prompt = async input => { const sent = await send(input); return { ...sent, id: own(sent.id) }; };
  const receipt = await f.command('pr-quick');
  assert.ok(renamed);
  const passes = (await stageRecords(receipt)).filter(record => record.role === 'azpr-quick-reviewer');
  assert.deepEqual(passes.map(stage => [stage.status, stage.requestObservations.refusedOutsideTurn]), [['COMPLETE', undefined]], 'The turn\'s own request was refused.');
  assert.match(receipt, QUICK_COMPLETE);
});

test('a message with the text of the turn\'s prompt and without its nonce opens no turn again', async t => {
  let late;
  const f = await fixture(t, { settings: quickSettings, async woken({ session, role, emit }) {
    if (role !== 'azpr-quick-reviewer') return;
    const { text } = session.history.find(message => message.type === 'user');
    session.history.push({ id: 'msg_again', type: 'user', text });
    late = await outcome(() => emit('session', 'context', hookFrame(f, session)));
  } });
  await f.command('pr-quick');
  assert.equal(late, CLOSED_TURN);
});

test('a request is refused where the host answers the read of the session\'s messages with something that is no list', async t => {
  const f = await fixture(t, { settings: quickSettings }), read = f.context.session.context;
  for (const [name, answer] of [['an object', { data: 'no list' }], ['nothing', undefined]]) {
    let first;
    // The first read of the pass's first session, which its request makes; every other one is answered as ever.
    f.context.session.context = async input => {
      if (first || f.sessions.get(input.sessionID)?.agent !== 'azpr-quick-reviewer') return read(input);
      first = input.sessionID;
      return answer;
    };
    const receipt = await f.command('pr-quick');
    const stage = await quickReviewerStage(receipt);
    assert.equal(f.sessions.get(first).failure, '[AZPR] The messages of this session could not be read, so its request cannot be taken for a reviewer turn\'s and is not authorized.', name);
    assert.deepEqual([stage.sessionID, stage.status, stage.modelRequests, stage.requestObservations.turnUnreadable], [first, 'FAILED', 0, 1], name);
  }
});

test('a request refused because the turn\'s prompt is no longer among the messages ends what an earlier request of the turn allowed', async t => {
  const seen = [];
  const f = await fixture(t, { settings: quickSettings, async during({ session, role, turn, emit }) {
    if (role !== 'azpr-quick-reviewer' || turn) return;
    const look = async () => seen.push([await outcome(() => emit('session', 'context', hookFrame(f, session))),
      await outcome(() => f.registry.tool('azpr_read_file').execute({ path: '/src/Main.java', version: 'head' }, { sessionID: session.id, agent: role })),
      (await emit('session', 'retry', { sessionID: session.id, agent: role, model: clone(session.model), error: { type: 'provider.transport' }, attempt: 2, decision: { retry: true, delay: 5 } })).decision.retry]);
    const messages = [...session.history];
    await look();
    session.history.splice(0, session.history.length, ...messages.filter(message => message.type !== 'user'));
    await look();
    session.history.splice(0, session.history.length, ...messages);
    await look();
  } });
  assert.match(await f.command('pr-quick'), QUICK_COMPLETE);
  assert.deepEqual(seen, [['ran', 'ran', true], [CLOSED_TURN, NO_TOOL_ANSWER, false], ['ran', 'ran', true]]);
});


test('every command that the runtime registers is one of the names that are stopped as text, beside those of the setup and of the terminal part', async t => {
  assert.deepEqual([...COMMAND_NAMES].sort(), [...Object.keys(COMMANDS), 'pr-setup', 'pr-panel'].sort(), 'A command of the runtime is missing from the names, or a name belongs to no command.');
  const f = await fixture(t), registered = [...f.commands.keys()];
  assert.ok(registered.includes('pr-review'));
  assert.deepEqual(registered.filter(name => !COMMAND_NAMES.includes(name)), [], 'These commands are registered and would reach a model as text.');
});

test('the URL of a PR that a person sends without a command is their own prompt, alone or with a question', async t => {
  const f = await fixture(t), url = f.azure.prUrl(), refused = [];
  for (const text of [url, `${url}\n`, `${url}?_a=files`, `${url} What does this PR change?`, `${url}\n\nPlease review it.`, `Review ${url}`]) {
    await f.emit('session', 'prompt', { sessionID: 'ordinary', prompt: { text } }).catch(() => refused.push(text));
  }
  assert.deepEqual(refused, [], 'These texts are no command of AZPR\'s and were refused.');
  assert.deepEqual(f.notices.filter(notice => notice.sessionID === 'ordinary'), [], 'Nothing is said about them.');
});

test('every prompt of a run has a nonce of its own: no two turns share one, in one session or in two', async t => {
  const prompts = [];
  // Each reviewer's first answer has a finding without a location, so that its session has a correction turn.
  const f = await fixture(t, { files: ['/src/Main.java'], answer: input => input.role.includes('reviewer') && !input.turn ? unplacedAnswer(input) : undefined,
    during({ session, turn }) { prompts.push({ session: session.id, turn, nonce: session.history.findLast(message => message.type === 'user').metadata.azprGrant }); } });
  assert.match(await f.command(), COMPLETE);
  for (const turn of [0, 1]) assert.ok(new Set(prompts.filter(prompt => prompt.turn === turn).map(prompt => prompt.session)).size >= 2, `Two sessions have a turn ${turn}.`);
  assert.equal(prompts.length, f.prompts().length);
  assert.ok(prompts.every(prompt => typeof prompt.nonce === 'string' && prompt.nonce));
  assert.equal(new Set(prompts.map(prompt => prompt.nonce)).size, prompts.length, `Two prompts of the run share a nonce: ${JSON.stringify(prompts)}`);
});
