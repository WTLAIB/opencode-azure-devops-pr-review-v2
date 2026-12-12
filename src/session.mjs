/** OpenCode V2 session transport. No provider, Azure or HTTP client. */
import { isDeepStrictEqual } from 'node:util';
import { FOREIGN_MESSAGE_TYPES, OUTPUT_LIMIT_ERROR, OUTPUT_LIMIT_FINISH, USED_UP_LIMITS, endsExecution, isHostContinuation, hostInstructions, recordOf, requireMethods } from './host.mjs';

const pendingAdmissions = new WeakMap();
const textValue = value => typeof value === 'string' && value.length > 0;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function sessionApi(context, methods) {
  requireMethods(context, methods.map(method => `session.${method}`), 'the review session transport');
  return context.session;
}

function aborted(signal) {
  if (signal?.aborted) throw signal.reason ?? new Error('[AZPR] Session operation cancelled.');
}

// OpenCode's Promise adapter ignored request options, signals included, in its calls of the host's endpoints through
// 2.4.1; from 2.4.2 on they honour a `signal` in an options object given as their second argument (`{ signal }`).
// AZPR passes none: it races locally, and keeps pending admissions so that cleanup waits for a delayed prompt.
function cancellable(operation, signal) {
  aborted(signal);
  const promise = Promise.resolve().then(() => { aborted(signal); return operation(); });
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const onAbort = () => settle(reject, signal.reason ?? new Error('[AZPR] Session operation cancelled.'));
    const settle = (finish, value) => {
      signal.removeEventListener('abort', onAbort);
      finish(value);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(value => settle(resolve, value), error => settle(reject, error));
    if (signal.aborted) onAbort();
  });
}

function admission(context, sessionID, operation) {
  let sessions = pendingAdmissions.get(context);
  if (!sessions) pendingAdmissions.set(context, sessions = new Map());
  let pending = sessions.get(sessionID);
  if (!pending) sessions.set(sessionID, pending = new Set());
  const promise = Promise.resolve().then(operation);
  pending.add(promise);
  const done = () => {
    pending.delete(promise);
    if (!pending.size && sessions.get(sessionID) === pending) sessions.delete(sessionID);
  };
  promise.then(done, done);
  return promise;
}

function modelRef(value) {
  if (record(value) && textValue(value.providerID) && textValue(value.id)) {
    return { providerID: value.providerID, id: value.id, ...(value.variant === undefined ? {} : { variant: value.variant }) };
  }
  if (typeof value === 'string') {
    const hash = value.indexOf('#'), base = hash < 0 ? value : value.slice(0, hash), slash = base.indexOf('/');
    if (slash > 0 && slash < base.length - 1 && hash !== value.length - 1) {
      return { providerID: base.slice(0, slash), id: base.slice(slash + 1), ...(hash < 0 ? {} : { variant: value.slice(hash + 1) }) };
    }
  }
  throw new Error('[AZPR] A V2 provider/model reference is required.');
}

function sameModel(actual, expected) {
  return actual?.providerID === expected.providerID && actual?.id === expected.id &&
    (actual?.variant ?? 'default') === (expected.variant ?? 'default');
}

/**
 * The conversation's location, which a child session would inherit. Undefined
 * when the host reports none; the host then uses the location this plugin
 * instance serves.
 */
async function conversationLocation(api, origin, signal) {
  const conversation = recordOf(await cancellable(() => api.get({ sessionID: origin }), signal).catch(() => null));
  const directory = conversation?.location?.directory;
  if (!textValue(directory)) return undefined;
  const workspaceID = conversation.location.workspaceID;
  return { directory, ...(workspaceID === undefined || workspaceID === null ? {} : { workspaceID }) };
}

/**
 * Create a session of its own with its agent and model already bound, at the
 * conversation's location. It is deliberately not a child of the conversation:
 * OpenCode 2.3.0 and later hand every answer of a child session to its parent
 * and wake the parent's own model with it. `metadata` marks the session as
 * AZPR's for tools that list sessions. A cancellation can overtake the host:
 * the session may still be created after this call gave up, and nothing else
 * would know it. `onLate` then receives it, when it is the session this call
 * asked for, so that the caller can delete it.
 */
export async function createReviewSession(context, { origin, title, role, model, permissions, metadata, signal, onLate }) {
  const api = sessionApi(context, ['create', 'get']);
  if (!textValue(origin) || !textValue(role) || !textValue(title)) throw new Error('[AZPR] Incomplete review session identity.');
  const selectedModel = modelRef(model);
  const location = await conversationLocation(api, origin, signal);
  const requested = made => record(made) && textValue(made.id) && made.id !== origin && (made.parentID ?? null) === null &&
    made.agent === role && sameModel(made.model, selectedModel) &&
    (location === undefined || !record(made.location) || made.location.directory === location.directory);
  let creating, made;
  try {
    made = await cancellable(() => (creating = Promise.resolve(api.create({
      title, agent: role, model: selectedModel,
      ...(location === undefined ? {} : { location }),
      ...(metadata === undefined ? {} : { metadata }),
      ...(permissions === undefined ? {} : { permissions }),
    }))), signal);
  } catch (error) {
    if (onLate) creating?.then(late => { if (requested(late)) onLate(late); }).catch(() => {});
    throw error;
  }
  if (!requested(made)) throw new Error('[AZPR] OpenCode V2 did not create the requested independent reviewer session.');
  return made;
}

function normalizeAnswer(message, sessionID) {
  return {
    info: {
      id: message.id, sessionID, role: 'assistant', agent: message.agent,
      model: message.model, finish: message.finish,
      ...(message.error === undefined ? {} : { error: message.error }),
      time: message.time,
    },
    // Provider reasoning and previous tool turns never become final output.
    parts: message.content.filter(part => part?.type === 'text')
      .map(part => ({ type: 'text', text: part.text })),
  };
}

function responseError(message, response, execution) {
  const error = new Error(message);
  if (response) error.response = response;
  if (execution) error.execution = execution;
  return error;
}

// Bounded host metadata only; provider bodies can contain private request data.
function providerFailure(final, assistants) {
  const error = final?.error;
  if (typeof error?.type !== 'string' || !error.type.startsWith('provider.')) return undefined;
  const exhausted = Object.hasOwn(USED_UP_LIMITS, error.type);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : undefined;
  if (status === undefined && !exhausted) return undefined;
  return { ...(status === undefined ? {} : { status }), ...(exhausted ? { exhausted: error.type } : {}),
    toolCallsObserved: assistants.reduce((count, message) => count +
      (Array.isArray(message.content) ? message.content.filter(part => part?.type === 'tool').length : 0), 0) };
}

// A step that ended with an error: its assistant message carries the error, finished so and was completed.
const erroredStep = message => message?.type === 'assistant' && Boolean(message.error) && message.finish === 'error' && Number.isFinite(message.time?.completed);
// The host's mark on such a message, that it retries the step (OpenCode 2.3.0 and later).
const retryMarked = message => Number.isInteger(message.retry?.attempt) && message.retry.attempt >= 1;
// That very failure: the message and the time it was completed, which a step the host starts again under the same
// ID changes.
const failureKey = message => `${message.id}\u0000${message.time.completed}`;

/**
 * What a session's message shows, while a request of its turn is prepared, of a step the host retries: an errored
 * step that carries the host's retry mark names that failure (a key, `retriedSteps` below), and anything else
 * nothing (null). OpenCode prepares the retried attempt's request (its `context` hook) before that attempt's step
 * starts, and from 2.4.5 the host clears the mark only when it does.
 */
export function retryEvidence(message) {
  return erroredStep(message) && retryMarked(message) && typeof message.id === 'string' && message.id.length > 0 ? failureKey(message) : null;
}

/**
 * Errored assistant messages of steps the host retried by itself after an
 * interrupted stream (OpenCode 2.3.0 and later): each is directly followed by
 * the assistant message of the retried step, and carries the host's retry mark.
 * OpenCode 2.3.0 through 2.4.4 keep that mark; from 2.4.5 the host clears it once
 * the retried step starts. So a message without the mark counts only where the
 * caller saw that very failure marked (`failures`: keys of `retryEvidence`, which
 * the caller records while it prepares a request of this turn after a retry it
 * allowed).
 * The retry is sent with what the step had finished (its tool calls that ran and
 * what came before them) and without the output the interruption cut off, so the
 * answer is the final message alone and nothing of these messages is joined to it.
 */
function retriedSteps(turn, enabled, failures) {
  const retried = new Set();
  if (!enabled) return retried;
  turn.forEach((message, index) => {
    if (erroredStep(message) && turn[index + 1]?.type === 'assistant' &&
        (retryMarked(message) || (typeof message.id === 'string' && failures instanceof Set && failures.has(failureKey(message))))) retried.add(message);
  });
  return retried;
}

/**
 * The answers of a turn that the host continued after an interrupted stream (OpenCode through 2.2.x): a chain is
 * one or more errored text-only assistant messages that the host marked for retry, each directly followed by
 * the host's continuation message, and then the first complete text answer (`last`). A turn can hold several:
 * the notice of this session's own background command can wake the model once more before the session goes
 * idle, and that stream can break and be continued as well. Every completed chain is recognised, wherever it
 * stands; its continuation messages are the host's (`synthetic`) and its fragments are excused (`recovered`).
 * The fragments of a chain are one answer only together with the answer that ended them (`chains`). Fragments
 * that no complete answer follows are no recovery, and neither they nor their continuation messages are excused.
 */
function continuedText(turn, enabled) {
  const recovered = new Set(), synthetic = new Set(), chains = [];
  if (!enabled) return { recovered, synthetic, chains };
  const steps = turn.slice(0, -1);
  const text = message => message?.type === 'assistant' && Array.isArray(message.content) &&
    message.content.every(part => ['text', 'reasoning'].includes(part?.type)) &&
    message.content.some(part => part?.type === 'text' && textValue(part.text)) && Number.isFinite(message.time?.completed);
  const fragment = message => text(message) && message.finish === 'error' && Boolean(message.error) && Number.isInteger(message.retry?.attempt) && message.retry.attempt >= 1;
  for (let index = 0; index < steps.length; index++) {
    const fragments = [], notes = [];
    let at = index;
    while (fragment(steps[at]) && isHostContinuation(steps[at + 1], steps[at])) { fragments.push(steps[at]); notes.push(steps[at + 1]); at += 2; }
    if (!fragments.length) continue;
    const last = steps[at];
    // The fragments are gone through once, whether an answer ends them or not: a chain that begins inside them
    // ends where this one does.
    index = at;
    if (!text(last) || last.finish !== 'stop' || last.error) { index = at - 1; continue; }
    for (const message of fragments) recovered.add(message);
    for (const message of notes) synthetic.add(message);
    chains.push({ fragments, last });
  }
  return { recovered, synthetic, chains };
}

/**
 * Asked to continue an interrupted answer, a model sometimes starts over
 * instead. A later fragment that opens exactly like the first one is such a
 * restart: only the text from that fragment on is the answer.
 */
export function restartIndex(texts) {
  const opening = (texts[0] ?? '').trimStart().slice(0, 16);
  if (opening.length < 8) return 0;
  for (let index = texts.length - 1; index > 0; index--) {
    if (texts[index].trimStart().startsWith(opening)) return index;
  }
  return 0;
}

// How the host says that a background command ended: completed (whatever its exit code), cancelled or in error.
const SHELL_ENDED = Object.freeze(['completed', 'cancelled', 'error']);

/**
 * The host's notices that a background command of this session has ended (shell under `shell: "ask"` or
 * `"inherit"`). A shell call that goes on in the background says so in its tool part (`state.metadata`: `status`
 * "running" and a `shellID`; a call that ended in the foreground names no shell), and when the command ends the
 * host writes one synthetic message whose metadata names that shell and how it ended (`source` "shell",
 * `shellID`, `state`), which it hands to the model like a late tool result (OpenCode 2.3.0 to the tested version). Each
 * such shell reports once. A second notice for it, a notice before its call, one for a shell this session did
 * not start (a command a person ran with `!`, another session's) and one without the host's marks are someone
 * else's messages.
 */
function ownShellNotices(messages) {
  const pending = new Set(), notices = new Set();
  for (const message of messages) {
    if (message?.type === 'assistant' && Array.isArray(message.content)) {
      for (const part of message.content) {
        const reported = part?.type === 'tool' && part.name === 'shell' ? part.state?.metadata : undefined;
        if (reported?.status === 'running' && textValue(reported.shellID)) pending.add(reported.shellID);
      }
    } else if (message?.type === 'synthetic' && message.metadata?.source === 'shell' && SHELL_ENDED.includes(message.metadata.state) &&
        pending.delete(message.metadata.shellID)) notices.add(message);
  }
  return notices;
}

// OpenCode opens a compaction's message before it asks for the summary, so a compaction it attempted in a turn, which
// AZPR refuses, shows among the turn's messages: its status is read here, for a turn that failed and for one that
// reached the output limit alike. A background summary (OpenCode 2.1.4 and later) publishes nothing.
const compactionIn = turn => {
  const compaction = turn.filter(message => message?.type === 'compaction').at(-1);
  return compaction && (['running', 'completed', 'failed'].includes(compaction.status) ? compaction.status : 'unknown');
};

/**
 * Classify a failed stage for the runtime's retry policy.
 * - overflow: the host attempted compaction in the failed turn (context full) or
 *   the provider rejected size. A refused background summary (OpenCode's
 *   `compaction.background`, on by default from 2.3.1 on; before that
 *   `experimental.background_compaction`) is not evidence: the turn went on, so
 *   its own failure decides.
 * - output-limit: a response of the failed turn reached the model's output limit
 *   (`outputLimit`), and nothing else ended the turn after it (`requestReview`).
 *   The same input is likely to reach it again, so it is not tried again in a
 *   new session; where the session has no usable answer, a shard of several
 *   files is split. A compaction attempted in the turn, a person's interrupt, a
 *   used-up provider limit and an HTTP status say more about the turn and come
 *   first.
 * - transient: interrupted streams, provider 408/409/425/429/5xx, missing idle,
 *   unexpected host messages.
 * - permanent: everything else (authentication, bad request, a used-up usage or
 *   spend limit, whatever its HTTP status, cancellation).
 */
export function classifyFailure(error) {
  const execution = error?.execution;
  if (execution?.compaction) return 'overflow';
  if (execution?.interrupted || execution?.provider?.exhausted) return 'permanent';
  const status = execution?.provider?.status;
  if (status === 413) return 'overflow';
  if ([408, 409, 425, 429].includes(status) || (status >= 500 && status <= 599)) return 'transient';
  if (status >= 400 && status < 500) return 'permanent';
  if (error?.outputLimit || execution?.outputLimit) return 'output-limit';
  if (execution && ['failed', 'unknown', 'missing-idle'].includes(execution.terminalOutcome)) return 'transient';
  if (error?.contextChanged || error?.transient) return 'transient';
  return 'permanent';
}

/** Failures that splitting the work answers: a context that overflowed, or a response that reached the output limit. */
export const splitsWork = failureClass => failureClass === 'overflow' || failureClass === 'output-limit';

/**
 * Admit exactly one literal prompt, await idle, then read authoritative context.
 * Works for the first prompt and for follow-up repair prompts in the same
 * session: only the turn after this admitted prompt is examined.
 *
 * A turn is the admitted prompt and what follows it up to the end of the execution that takes it: the first idle
 * marker after it, or a step the host ended by an interrupt (`endsExecution` in host.mjs), whichever comes first. A
 * prompt becomes a message of the session only in the execution that takes it, so that end is the end of the
 * execution that had the prompt, and says how the turn ended. The turn's answer is the last assistant message
 * before it. A turn that ended at such a step (a person stopped it, or declined one of its tool calls without a
 * message, which leaves no marker) fails as interrupted, whatever follows that step: a marker after it may be
 * another execution's, and what the host did after it is no part of the turn.
 *
 * Two kinds of messages the host writes by itself are no one else's input and no step of the turn. What it
 * wrote of instructions (`hostInstructions`): its updates, and the instruction files it loaded after a native
 * read of this session; the caller takes them out of the session's requests where it can identify them, and
 * nothing is asked here about what a model was shown. And the notice that a background command of this
 * session ended (`ownShellNotices`). Anyone else's message fails the request, as before, wherever the model of
 * this turn was sent it: after the prompt, and between the turn before and the prompt (`since` is that turn's
 * prompt, and what stands before a session's first prompt counts too). A turn that did not succeed fails by its
 * own outcome first, which decides whether it is tried again; a response of the turn that reached the model's output
 * limit is its own outcome too (`outputLimit`).
 *
 * What follows the turn's idle marker is no part of it: a command that ended later woke the session, and what
 * the host did then neither changes the answer nor how the turn ended. `settled` is called once the host reports
 * the session idle, before anything else is awaited, so that the caller can close what it opened for the turn.
 * The answer names its turn for the caller: the prompt (`prompt`), the assistant messages of the turn, whose
 * tool calls are the turn's (`assistants`), and the notices of this session's commands that were looked at
 * (`notices`).
 */
export async function requestReview(context, { sessionID, text, role, model, metadata, signal, allowHostContinuations = false, retriedFailures, since, settled }) {
  const api = sessionApi(context, ['prompt', 'wait', 'context', 'get']);
  if (!textValue(sessionID) || !textValue(text) || !textValue(role)) throw new Error('[AZPR] A session, role and literal prompt are required.');
  const selectedModel = modelRef(model);
  aborted(signal);
  const admitted = await cancellable(() => admission(context, sessionID,
    () => api.prompt({ sessionID, text, ...(metadata === undefined ? {} : { metadata }), delivery: 'steer', resume: true })), signal);
  if (!record(admitted) || !textValue(admitted.id) || admitted.sessionID !== sessionID || admitted.type !== 'user' ||
      admitted.payload?.text !== text || !isDeepStrictEqual(admitted.payload?.metadata, metadata) || admitted.delivery !== 'steer' ||
      ['files', 'agents', 'skills'].some(key => admitted.payload?.[key]?.length)) {
    throw new Error('[AZPR] OpenCode V2 did not admit the exact literal review prompt.');
  }
  await cancellable(() => api.wait({ sessionID }), signal);
  settled?.();
  // The session's messages are read last: nothing is awaited between that reading and the decision, so what
  // the decision rests on is the session as it stood then.
  const session = await cancellable(() => api.get({ sessionID }), signal);
  const messages = await cancellable(() => api.context({ sessionID }), signal);
  if (!Array.isArray(messages) || session?.id !== sessionID) throw new Error('[AZPR] Invalid OpenCode V2 session context.');
  const indexes = messages.flatMap((message, index) => message?.id === admitted.id ? [index] : []);
  if (indexes.length !== 1) {
    // What is known is only that the prompt is not there exactly once. A person may have taken it back in that
    // session (OpenCode 2.4.2's terminal UI: Esc twice before the model answered; /undo), which removes it from the
    // session's messages once OpenCode carries the take-back out, or a compaction may have removed it.
    // Whatever the cause, nothing of this turn is accepted, and it is not retried.
    throw new Error('[AZPR] The admitted prompt is absent or ambiguous in the session context: it is not among the session\'s messages exactly once. It may have been taken back in that session or removed by a compaction. No output of this turn was accepted.');
  }
  const prompt = messages[indexes[0]];
  if (prompt.type !== 'user' || prompt.text !== text || !isDeepStrictEqual(prompt.metadata, metadata) || ['files', 'agents', 'skills'].some(key => prompt[key]?.length)) {
    throw new Error('[AZPR] The projected prompt differs from the admitted literal input.');
  }
  const changed = message => Object.assign(new Error(message), { contextChanged: true });
  const after = messages.slice(indexes[0] + 1);
  const notices = ownShellNotices(messages);
  // What the host wrote of instructions into the session by itself (its updates, and the instruction files it
  // loaded after a native read of this session), and its notices of this session's own commands, are no input
  // of anyone else's: neither is a step.
  const written = hostInstructions(messages), loaded = new Set(written.loads), updated = new Set(written.updates);
  const own = message => loaded.has(message) || updated.has(message) || notices.has(message);
  const steps = after.filter(message => !own(message));
  const end = steps.findIndex(endsExecution);
  const turn = end < 0 ? steps : steps.slice(0, end + 1);
  // The turn ended at a step the host interrupted: that step, not a marker, is its end.
  const cut = end >= 0 && steps[end].type !== 'idle';
  // What reached the session since the turn before was sent to this turn's model with the rest: from that turn's
  // idle marker on, or from the session's beginning. Where that turn is no longer where the session's messages had
  // it, this turn fails for it, but only after its own outcome has been looked at, which decides whether it is tried
  // again.
  let from = 0, lost = false;
  if (since !== undefined) {
    const before = messages.findIndex(message => message?.id === since);
    const ended = before < 0 ? -1 : messages.findIndex((message, index) => index > before && message?.type === 'idle');
    if (ended < 0 || ended > indexes[0]) lost = true;
    else from = ended + 1;
  }
  const between = messages.slice(from, indexes[0]).filter(message => !own(message));
  // Either way the host recovers an interrupted stream; both need the caller's consent. The continuation of the
  // earlier protocol is a message known by its text alone, so the caller consents to it only for a host that
  // writes one (`'steps'` is a host that retries the step and queues nothing).
  const retried = retriedSteps(turn, Boolean(allowHostContinuations), retriedFailures);
  const continuation = continuedText(turn.filter(message => !retried.has(message)), allowHostContinuations === true);
  const terminal = turn.at(-1);
  const assistants = turn.filter(message => message?.type === 'assistant');
  const final = assistants.at(-1);
  const answer = final && Array.isArray(final.content) ? normalizeAnswer(final, sessionID) : undefined;
  // A response of the turn that reached the model's output limit is the turn's own outcome: its answer is not whole,
  // whatever came after it, and the same input is likely to reach the limit again. In a turn that did not succeed,
  // the limit says how the turn ended only where its last response is such a one and the turn's marker records no
  // other failure, and `classifyFailure` puts first what says more (a compaction, a person's interrupt, a used-up
  // limit, an HTTP status). Where a later response ended the turn otherwise (a provider's error, a broken stream, a
  // filter), or its marker records another failure (a request after the cut response that was refused or could not be
  // made), that says how it ended, as before. The error names the cut response either way.
  const cuts = assistants.filter(message => message?.finish === OUTPUT_LIMIT_FINISH).length;
  const limit = cuts ? 'A response of this turn reached the model\'s output limit (finish=length). ' : '';
  // The turn's own end says how it ended: its marker, or the step the host interrupted. The session's outcome is the
  // one its latest marker recorded, which can be a later execution's, or an earlier one's where nothing ends the
  // turn yet.
  const marked = end >= 0;
  if (terminal?.type !== 'idle' || terminal.outcome !== 'succeeded') {
    const outcome = value => ['succeeded', 'failed', 'interrupted'].includes(value) ? value : 'unknown';
    const finish = ['stop', 'tool-calls', 'length', 'content-filter', 'error', 'cancelled'].includes(final?.finish) ? final.finish : 'unknown';
    const execution = { sessionOutcome: outcome(session.outcome),
      terminalOutcome: terminal?.type === 'idle' ? outcome(terminal.outcome) : cut ? 'interrupted' : 'missing-idle',
      assistantResponses: assistants.length, lastFinish: finish,
      interrupted: cut || (!marked && session.outcome === 'interrupted') || terminal?.outcome === 'interrupted' || final?.error?.type === 'aborted' };
    const compaction = compactionIn(turn);
    if (compaction) execution.compaction = compaction;
    const provider = !execution.interrupted && providerFailure(final, assistants);
    if (provider) execution.provider = provider;
    const recorded = terminal?.type === 'idle' ? terminal.error : undefined;
    if (final?.finish === OUTPUT_LIMIT_FINISH && (!recorded || recorded.type === OUTPUT_LIMIT_ERROR)) execution.outputLimit = true;
    if (cuts) execution.outputLimitResponses = cuts;
    const hint = provider?.exhausted
      ? ` ${USED_UP_LIMITS[provider.exhausted]} (${provider.exhausted}), so a new session would fail the same way and is not started. Choose another model in the settings or wait until the limit resets.`
      : [401, 403].includes(provider?.status) ? ' Check provider access and the role\'s tool permissions.' : '';
    const detail = provider
      ? `Model provider request failed (${provider.status ? `HTTP ${provider.status}; ` : ''}${provider.toolCallsObserved} tool calls observed).${hint} `
      : '';
    throw responseError(`[AZPR] ${limit}${detail}Reviewer execution did not finish successfully (session=${execution.sessionOutcome}; terminal=${execution.terminalOutcome}; assistantResponses=${assistants.length}; finish=${finish}).`, answer, execution);
  }
  // A turn that reached the output limit fails for it, as one that did not succeed fails by its outcome: before the
  // turn before is looked at, and before anyone else's messages. A compaction attempted in the turn makes it overflow,
  // as it does where the turn failed (`classifyFailure`).
  if (cuts) {
    const compaction = compactionIn(turn);
    throw Object.assign(responseError(`[AZPR] ${limit}No output of the turn was accepted.`, answer), { outputLimit: true,
      ...(compaction ? { execution: { compaction, outputLimit: true } } : {}) });
  }
  if (lost) throw changed('[AZPR] The turn before this one is no longer where the session\'s messages had it; no output was accepted.');
  // Someone else's message ends it: before the prompt, in the turn or after it. A turn that did not succeed has
  // failed by its own outcome above.
  if ([...between, ...steps].some(message => FOREIGN_MESSAGE_TYPES.includes(message?.type) && !continuation.synthetic.has(message))) {
    throw changed('[AZPR] The session received another message during this turn; its output cannot be assigned to the authorized request.');
  }
  if (session.agent !== role || !sameModel(session.model, selectedModel) ||
      assistants.some(message => message.agent !== role || !sameModel(message.model, selectedModel))) {
    throw responseError('[AZPR] Reviewer agent or model binding changed; no output was accepted.', answer);
  }
  if (!final || turn.at(-2) !== final || !Array.isArray(final.content) || !Number.isFinite(final.time?.completed) ||
      assistants.some(message => !continuation.recovered.has(message) && !retried.has(message) && (message.error || !Number.isFinite(message.time?.completed) ||
        !['stop', 'tool-calls'].includes(message.finish)))) {
    const error = responseError('[AZPR] The session has no complete, successful final assistant response.', answer);
    error.transient = true;
    throw error;
  }
  if (final.finish !== 'stop' || final.content.some(part => part?.type === 'tool')) {
    throw responseError('[AZPR] Reviewer output did not end with a final text response.', answer);
  }
  if (answer.parts.some(part => typeof part.text !== 'string')) throw new Error('[AZPR] Invalid reviewer text content.');
  // The fragments of an interrupted answer belong to the answer that ended them. Where the model answered once
  // more afterwards (a notice of its own command woke it), that later answer stands alone: nothing is joined to
  // it. Every stream the host recovered in the turn is counted either way.
  if (continuation.recovered.size) {
    const pieces = chain => [...chain.fragments, chain.last].map(message => normalizeAnswer(message, sessionID));
    const textsOf = fragments => fragments.map(fragment => fragment.parts.map(part => part.text).join(''));
    const own = continuation.chains.find(chain => chain.last === final);
    const fragments = own ? pieces(own) : [];
    if (fragments.some(fragment => fragment.parts.some(part => typeof part.text !== 'string'))) throw new Error('[AZPR] Invalid continued reviewer text.');
    const texts = textsOf(fragments);
    const restartedAt = restartIndex(texts);
    // Keep literal boundaries; the output parser decides whether this is usable.
    if (own) answer.parts = [{ type: 'text', text: texts.slice(restartedAt).join('') }];
    // How many of the turn's continued answers the model began anew, the one that stands or an earlier one.
    const restarts = continuation.chains.filter(chain => restartIndex(textsOf(pieces(chain))) > 0).length;
    answer.continuation = { count: continuation.recovered.size, fragments, ...(restartedAt ? { restartedAt } : {}), ...(restarts ? { restarts } : {}) };
  }
  if (retried.size) answer.retriedSteps = retried.size;
  // The instruction files the host loaded in this turn, up to its marker.
  const loads = after.slice(0, after.indexOf(terminal)).filter(message => loaded.has(message)).length;
  if (loads) answer.instructionLoads = loads;
  // The prompt of this turn, for the caller's next one in this session (`since`).
  answer.prompt = admitted.id;
  // The notices of this session's own commands that this turn looked at, also those that arrived before its
  // prompt: by ID, since the turn after this one looks at what follows this turn's marker again.
  answer.notices = messages.slice(from).filter(message => notices.has(message)).map(message => message.id).filter(id => typeof id === 'string');
  // The assistant messages of the turn: what their tool calls read is what this turn's answer was given after.
  answer.assistants = assistants.map(message => message.id).filter(id => typeof id === 'string');
  aborted(signal);
  return answer;
}

/** Acceptance of interrupt alone is not settlement; wait also covers idle no-op. */
export async function interruptSession(context, { sessionID, signal }) {
  const api = sessionApi(context, ['interrupt', 'wait']);
  if (!textValue(sessionID)) throw new Error('[AZPR] A reviewer session is required for cancellation.');
  const pending = pendingAdmissions.get(context)?.get(sessionID);
  if (pending?.size) await cancellable(() => Promise.allSettled([...pending]), signal);
  const result = await cancellable(() => api.interrupt({ sessionID, resume: false }), signal);
  if (!record(result) || typeof result.interrupted !== 'boolean') throw new Error('[AZPR] OpenCode V2 interruption was not acknowledged.');
  await cancellable(() => api.wait({ sessionID }), signal);
  return { interrupted: result.interrupted, settled: true };
}

/**
 * Leave report data in the session's inbox without starting a formatting or ordinary-agent model call.
 * `steer` decides what happens when that session's own model runs next: the host hands every steered item
 * that waits to the model at once, together with the prompt that woke it, while it gives each queued item
 * a turn of its own (one model request per notice, each with the whole conversation).
 * `metadata` is stored with the notice for clients that read it (the terminal panel); no model sees it,
 * and a call without it carries none.
 */
export async function appendReport(context, { sessionID, text, signal, metadata }) {
  const api = sessionApi(context, ['synthetic']);
  if (!textValue(sessionID) || !textValue(text)) throw new Error('[AZPR] Report destination and text are required.');
  const result = await cancellable(() => api.synthetic({
    sessionID, text, description: text,
    ...(metadata ? { metadata } : {}),
    delivery: 'steer', resume: false,
  }), signal);
  if (!record(result) || !textValue(result.id) || result.sessionID !== sessionID || result.type !== 'synthetic' ||
      result.payload?.text !== text || result.delivery !== 'steer') {
    throw new Error('[AZPR] OpenCode V2 did not acknowledge the report.');
  }
  return { queued: true, id: result.id };
}
