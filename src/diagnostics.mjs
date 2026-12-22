// Compact performance counters and separate, opt-in debug records.
// Never keep a transcript of private reasoning or tool traffic.
import { appendFile, mkdir, mkdtemp, lstat, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { join, resolve, parse, relative, isAbsolute } from 'node:path';
import { visibleText } from './output.mjs';
import { usageTotals } from './host.mjs';

/**
 * Value-free observations; counts can overlap and never establish source truth.
 * @typedef {object} ToolObservations
 * @property {number} registered Authorized ordinary before-hook calls.
 * @property {number} afterHook Legacy name: terminal outcomes from V2 after hooks or namespaced executor exceptions.
 * @property {number} hostCompleted
 * @property {number} hostErrors
 * @property {number} reportedErrors
 * @property {number} truncated
 * @property {number} observedErrors Deduplicated execution/result errors.
 * @property {number} unverifiedResults Observed outcomes without error/truncation flags.
 * @property {number} withoutOutcome Registered calls without a returned/terminal outcome.
 * @property {'not-assessed'} evidenceValidity
 * @property {null} recoveredReads
 */

/** Summarize an attempt grant after revocation; retain no IDs, names or bodies.
 * @param {import('./runtime.mjs').Grant} grant
 * @returns {ToolObservations}
 */
export function collectToolObservations(grant) {
  const observedErrors = new Set([...grant.failedTools, ...grant.reportedToolErrors]);
  const observed = new Set([...grant.returnedTools, ...grant.terminalTools.keys()]);
  return {
    registered: grant.toolCalls.size,
    afterHook: observed.size,
    hostCompleted: [...grant.terminalTools.values()].filter(status => status === 'completed').length,
    hostErrors: grant.failedTools.size,
    reportedErrors: grant.reportedToolErrors.size,
    truncated: grant.truncatedTools.size,
    observedErrors: observedErrors.size,
    unverifiedResults: [...observed].filter(id => !observedErrors.has(id) && !grant.truncatedTools.has(id)).length,
    withoutOutcome: [...grant.toolCalls.keys()].filter(id => !observed.has(id)).length,
    evidenceValidity: 'not-assessed', recoveredReads: null,
  };
}

// Capture the public execution error before interruption can replace it with an
// aborted-tool outcome. Opt-in diagnostics only; never copy arguments, result
// bodies, nested provider data, headers or reasoning into this summary.
export function diagnosticToolError(event) {
  const error = Object.fromEntries(['name', 'type', 'message', 'status']
    .flatMap(key => ['string', 'number'].includes(typeof event.error?.[key]) ? [[key, event.error[key]]] : []));
  return { tool: event.tool, source: event.status === 'error' ? 'execution' : 'result-flag',
    ...(Object.keys(error).length ? { error } : {}) };
}

// One tracker per measured run. Only counts and byte totals leave it. A read here
// measures what the tool returned, never what a turn may cite as evidence.
export function createReadMetrics() {
  const passes = new Map();
  let crossPassReads = 0, crossPassBytes = 0;
  return {
    summary: () => ({ crossPassReads, crossPassBytes }),
    session(pass) {
      const seen = new Set();
      const counts = { reads: 0, bytes: 0, repeatedReads: 0, repeatedBytes: 0, readRounds: 0, diffRounds: 0, replayBytesIfRetained: 0 };
      let newRounds = 0, round = 0, lastRead = -1, lastDiff = -1, lastNew = -1, previouslySent = 0;
      return {
        request() {
          // Count another copy only after the first request that could have
          // carried this output. Host truncation and provider caching can differ.
          counts.replayBytesIfRetained += previouslySent;
          previouslySent = counts.bytes;
          round++;
        },
        read(name, input, { reads, text }) {
          if (!reads?.length) return;
          // Include the resolved commits and paths as well as the window. Equal
          // text from two revisions or a different requested range is no repeat.
          const diff = name === 'azpr_read_diff';
          // Validated optional arguments may have been omitted as null or "".
          const value = (number, fallback) => Number.isInteger(number) ? number : fallback;
          const window = diff ? [value(input.context), value(input.fromHunk, 1)]
            : [value(input.startLine, 1), value(input.endLine), value(input.startColumn, 1)];
          const key = createHash('sha256').update(JSON.stringify([name, reads, window])).update(text).digest('hex');
          const bytes = Buffer.byteLength(text);
          counts.reads++;
          counts.bytes += bytes;
          if (diff && lastDiff !== round) { counts.diffRounds++; lastDiff = round; }
          if (lastRead !== round) { counts.readRounds++; lastRead = round; }
          if (seen.has(key)) {
            counts.repeatedReads++;
            counts.repeatedBytes += bytes;
          } else {
            if (lastNew !== round) { newRounds++; lastNew = round; }
            seen.add(key);
            const prior = passes.get(key);
            if (!prior) passes.set(key, new Set([pass]));
            else if (!prior.has(pass)) {
              prior.add(pass);
              crossPassReads++;
              crossPassBytes += bytes;
            }
          }
        },
        summary: () => ({ ...counts, repeatOnlyRounds: counts.readRounds - newRounds }),
      };
    },
  };
}

// The sum of parallel sessions is work, not elapsed time. A missing end or
// unfinished tool leaves that measurement unknown, including in the totals.
export function phaseTimings(stages) {
  const groups = new Map();
  for (const stage of stages) {
    const phase = stage.stage.startsWith('reviewer') ? 'reviewers' : stage.stage;
    if (!groups.has(phase)) groups.set(phase, []);
    groups.get(phase).push(stage);
  }
  const sum = values => values.every(Number.isFinite) ? Math.round(values.reduce((a, b) => a + b, 0) * 1000) / 1000 : null;
  const outside = stage => stage.timing && stage.timing.modelRounds.length === stage.modelRequests
    ? sum(stage.timing.modelRounds.map(round => round.outsideToolMs)) : null;
  return Object.fromEntries([...groups].map(([phase, rows]) => {
    const start = rows.reduce((ms, row) => Math.min(ms, Date.parse(row.startedAt)), Infinity);
    const end = rows.reduce((ms, row) => Math.max(ms, Date.parse(row.endedAt)), -Infinity);
    const last = rows.find(row => Date.parse(row.endedAt) === end);
    return [phase, { sessions: rows.length, spanMs: end >= start ? end - start : null,
      sessionSumMs: sum(rows.map(row => row.durationMs)), requests: sum(rows.map(row => row.modelRequests)),
      toolSumMs: sum(rows.map(row => row.timing?.toolActiveMs)), outsideToolSumMs: sum(rows.map(outside)),
      lastEnding: last ? { stage: last.stage, stageNumber: stages.indexOf(last) + 1, durationMs: last.durationMs, requests: last.modelRequests,
        outsideToolMs: outside(last), toolMs: last.timing?.toolActiveMs ?? null } : null }];
  }));
}

// Project only counters and runtime-assigned fields. A stage also holds private
// text, errors and session IDs. Never serialize the stage, grant or timing log here.
export function performanceSummary(run, status, endedAt = new Date().toISOString()) {
  const reads = run.readMetrics.summary();
  const fields = ['reads', 'bytes', 'repeatedReads', 'repeatedBytes', 'readRounds', 'diffRounds', 'repeatOnlyRounds', 'replayBytesIfRetained'];
  for (const field of fields) reads[field] = run.stages.reduce((sum, row) => sum + (row.readMetrics?.[field] ?? 0), 0);
  const tokens = rows => {
    const measured = rows.filter(row => row.measuredTokens);
    const count = measured.reduce((n, row) => n + row.measuredTokens.requests, 0);
    return { requestsWithUsage: count, tokens: count ? usageTotals(measured.map(row => row.measuredTokens)) : null };
  };
  const phases = phaseTimings(run.stages);
  for (const [name, phase] of Object.entries(phases)) {
    const rows = run.stages.filter(row => name === 'reviewers' ? row.stage.startsWith('reviewer') : row.stage === name);
    const delays = rows.flatMap(row => row.timing?.modelRounds.map(round => round.firstStreamMs) ?? []).filter(Number.isFinite);
    const total = delays.reduce((sum, ms) => sum + ms, 0);
    Object.assign(phase, tokens(rows), { streamsObserved: delays.length,
      meanFirstStreamMs: delays.length ? Math.round(1000 * total / delays.length) / 1000 : null });
  }
  return { id: run.id, mode: run.mode, status, startedAt: run.startedAt, endedAt,
    durationMs: Math.max(0, Date.parse(endedAt) - Date.parse(run.startedAt)),
    requests: run.stages.reduce((n, row) => n + row.modelRequests, 0), ...tokens(run.stages),
    readMetrics: reads, phaseTimings: phases };
}

// Local execution observations, not provider inference/queue time or Azure server time.
// Keep only tool names and offsets: no call IDs, arguments, output or reasoning.
export function createStageTiming(clock = () => performance.now()) {
  const start = clock(), requests = [], tools = new Map(), firstStream = new Map();
  let promptStart = null, response = null, responseOutcome = null, saved;
  const now = () => Math.max(0, clock() - start);
  const ms = value => Math.round(value * 1000) / 1000;
  const open = () => saved === undefined && response === null;
  function activeBetween(from, to) {
    const intervals = [];
    for (const tool of tools.values()) {
      if (tool.startMs >= to) continue;
      if (tool.endMs === null) return null; // Missing after-hook is unknown, not zero.
      const a = Math.max(from, tool.startMs), b = Math.min(to, tool.endMs);
      if (b > a) intervals.push([a, b]);
    }
    intervals.sort((a, b) => a[0] - b[0]);
    let total = 0, end = from;
    for (const [a, b] of intervals) { total += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); }
    return total;
  }
  return {
    promptStarted() { if (open() && promptStart === null) promptStart = now(); },
    modelRequest() { if (open()) requests.push(now()); },
    streamStarted() {
      if (open() && requests.length && !firstStream.has(requests.length)) firstStream.set(requests.length, now());
    },
    toolStarted(id, tool) {
      if (open() && !tools.has(id)) tools.set(id, { tool, startMs: now(), endMs: null, outcome: null });
    },
    toolEnded(id, outcome = 'completed') {
      const tool = tools.get(id);
      if (open() && tool && tool.endMs === null && ['completed', 'error'].includes(outcome)) {
        tool.endMs = now(); tool.outcome = outcome;
      }
    },
    promptSettled(outcome) { if (open()) { response = now(); responseOutcome = outcome; } },
    finish() {
      if (saved) return saved;
      const end = now(), requestEnd = response ?? end, rows = [...tools.values()];
      const active = activeBetween(0, requestEnd), unfinishedTools = rows.filter(t => t.endMs === null).length;
      saved = {
        elapsedMs: ms(end), responseOutcome,
        promptMs: promptStart === null || response === null ? null : ms(response - promptStart),
        responseProcessingMs: response === null ? null : ms(end - response),
        toolActiveMs: unfinishedTools || active === null ? null : ms(active), unfinishedTools,
        lastToolToResponseMs: responseOutcome !== 'returned' || !rows.length || unfinishedTools ? null
          : ms(Math.max(0, response - rows.reduce((last, t) => Math.max(last, t.endMs), 0))),
        toolCalls: rows.map(t => ({ tool: t.tool, outcome: t.outcome, startMs: ms(t.startMs), endMs: t.endMs === null ? null : ms(t.endMs),
          durationMs: t.endMs === null ? null : ms(t.endMs - t.startMs) })),
        modelRounds: requests.map((startMs, index) => {
          const endMs = requests[index + 1] ?? requestEnd, active = activeBetween(startMs, endMs);
          return { startMs: ms(startMs), endMs: ms(endMs), durationMs: ms(endMs - startMs),
            firstStreamMs: firstStream.has(index + 1) ? ms(firstStream.get(index + 1) - startMs) : null,
            toolActiveMs: active === null ? null : ms(active),
            outsideToolMs: active === null ? null : ms(Math.max(0, endMs - startMs - active)),
            endReason: index + 1 < requests.length ? 'next-request' : responseOutcome ?? 'stage-stop' };
        }),
      };
      return saved;
    },
  };
}

async function ensureDirectory(path) {
  const root = parse(path).root;
  let current = root;
  for (const segment of relative(root, path).split(/[\\/]/).filter(Boolean)) {
    current = join(current, segment);
    try { await mkdir(current, { mode: 0o700 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    const info = await lstat(current);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Unsafe debug directory.');
  }
}

/**
 * Delete run directories beyond the newest `keep` (0 keeps all). Only
 * directories AZPR created (`<run id>-XXXXXX`, owned by this user, with the
 * `.gitignore` written at creation) are considered, never an active run's.
 * Runs are ordered by their run.json, written once when the run starts.
 */
export async function pruneDebugRuns(root, keep, active = new Set()) {
  if (!keep) return [];
  const runs = [];
  for (const name of await readdir(root).catch(() => [])) {
    const match = /^([a-f0-9]{8})-[A-Za-z0-9]{6}$/.exec(name);
    if (!match) continue;
    const path = join(root, name);
    try {
      const info = await lstat(path);
      if (!info.isDirectory() || info.uid !== process.getuid?.()) continue;
      await lstat(join(path, '.gitignore'));
      const started = await lstat(join(path, 'run.json')).then(file => file.mtimeMs, () => info.mtimeMs);
      runs.push({ id: match[1], path, started });
    } catch { /* Not an AZPR run directory. */ }
  }
  runs.sort((a, b) => b.started - a.started);
  const removed = [];
  for (const old of runs.slice(keep)) {
    if (active.has(old.id)) continue;
    try { await rm(old.path, { recursive: true, force: true }); removed.push(old.path); } catch { /* Another process may own it. */ }
  }
  return removed;
}

export async function createDiagnostics(settings, context, run, active = new Set()) {
  const log = { directory: '', warnings: [], write: async () => {}, append: async () => {} };
  if (!settings.debug.enabled) return log;
  try {
    const stateHome = isAbsolute(process.env.XDG_STATE_HOME ?? '') ? process.env.XDG_STATE_HOME : join(homedir(), '.local', 'state');
    const requested = settings.debug.directory;
    if (requested && !isAbsolute(requested) && !context.directory) throw new Error('Project directory unavailable.');
    const root = requested ? resolve(context.directory ?? '.', requested) : join(stateHome, 'opencode', 'azpr-v2-debug');
    await ensureDirectory(root);
    // Unique directory and exclusive files: never overwrite existing user data.
    const directory = await mkdtemp(join(root, `${run.id}-`));
    await writeFile(join(directory, '.gitignore'), '*\n', { flag: 'wx', mode: 0o600 });
    log.directory = directory;
    // Line-oriented logs (for example every runtime Azure call) grow during a run.
    log.append = async (name, line) => {
      try {
        if (!/^[a-zA-Z0-9.-]+$/.test(name)) throw new Error('Invalid diagnostic filename.');
        await appendFile(join(directory, name), line.endsWith('\n') ? line : line + '\n', { mode: 0o600 });
      } catch { if (!log.warnings.includes(`Could not append ${name}.`)) log.warnings.push(`Could not append ${name}.`); }
    };
    log.write = async (name, value) => {
      try {
        if (!/^[a-zA-Z0-9.-]+$/.test(name)) throw new Error('Invalid diagnostic filename.');
        await writeFile(join(directory, name), typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      } catch { log.warnings.push(`Could not save ${name}; inspect the OpenCode session instead.`); }
    };
    await log.write('run.json', { id: run.id, origin: run.origin, mode: run.mode, profile: run.profile, sourceReview: run.review?.id,
      startedAt: new Date().toISOString(), project: context.directory, outputLanguage: settings.outputLanguage,
      returnReport: settings.returnReport, outputTransport: 'json-text',
      runTimeoutSeconds: settings.runTimeoutSeconds, shell: settings.shell,
      // Never the PAT.
      azure: settings.azure && { organization: settings.azure.organization, concurrency: settings.azure.concurrency, callTimeoutSeconds: settings.azure.callTimeoutSeconds, archiveMegabytes: settings.azure.archiveMegabytes },
      workflow: settings.workflow,
      privacy: `Private review data. May contain source, PR details, model IDs, or secrets echoed by the model. Do not upload or commit. ${settings.debug.keepRuns ? `Only the newest ${settings.debug.keepRuns} run directories are kept (debug.keepRuns).` : 'No automatic cleanup (debug.keepRuns is 0).'}` });
    await pruneDebugRuns(root, settings.debug.keepRuns, active);
  } catch { log.warnings.push('Debug logging could not start; no diagnostic data was intentionally written. Inspect the OpenCode session instead.'); }
  return log;
}

export function diagnosticResponse(response) {
  const raw = visibleText(response);
  // Only select public answer/error fields; omit reasoning, tool inputs/outputs,
  // HTTP headers, provider options, and environment/configuration contents.
  const error = response?.info?.error;
  return {
    messageID: response?.info?.id, model: response?.info?.model?.id, provider: response?.info?.model?.providerID,
    finish: response?.info?.finish,
    error: error ? { type: error.type, message: String(error.message ?? ''), status: error.status } : undefined,
    text: raw, textCharacters: raw.length,
    ...(response?.retriedSteps ? { retriedSteps: response.retriedSteps } : {}),
  };
}
