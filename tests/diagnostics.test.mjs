import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, readdir, readFile, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createDiagnostics, pruneDebugRuns, createStageTiming, collectToolObservations, diagnosticResponse, diagnosticToolError, createReadMetrics, phaseTimings } from '../src/diagnostics.mjs';

test('first stream delay is local to the request, optional and frozen when the prompt ends', () => {
  let now = 0;
  const timing = createStageTiming(() => now);
  timing.streamStarted();
  now = 5; timing.modelRequest();
  now = 8; timing.streamStarted();
  now = 9; timing.streamStarted();
  now = 15; timing.modelRequest();
  now = 19; timing.promptSettled('returned');
  timing.streamStarted();
  assert.deepEqual(timing.finish().modelRounds.map(r => r.firstStreamMs), [3, null]);
});

test('phase timing counts overlapping sessions once in the span and never treats unknown tool time as zero', () => {
  const stage = (name, start, end, active) => ({ stage: name, startedAt: new Date(start).toISOString(), endedAt: new Date(end).toISOString(),
    durationMs: end - start, modelRequests: 1, timing: { toolActiveMs: active, modelRounds: [{ outsideToolMs: active === null ? null : end - start - active }] } });
  const rows = [stage('reviewerb', 5, 25, 5), stage('reviewer', 0, 20, 10), stage('dedupe', 26, 30, null)];
  const phases = phaseTimings(rows);
  assert.deepEqual(phases.reviewers, { sessions: 2, spanMs: 25, requests: 2, sessionSumMs: 40, toolSumMs: 15, outsideToolSumMs: 25,
    lastEnding: { stage: 'reviewerb', stageNumber: 1, requests: 1, durationMs: 20, toolMs: 5, outsideToolMs: 15 } });
  assert.equal(phases.dedupe.lastEnding.stageNumber, 3);
  assert.equal(phases.dedupe.outsideToolSumMs, null);
  assert.equal(phases.dedupe.toolSumMs, null);
  assert.deepEqual(phaseTimings([]), {});
  assert.equal(phaseTimings([{ stage: 'rating', startedAt: rows[0].startedAt }]).rating.spanMs, null);
});

test('read metrics separate session repeats from independent passes, count UTF-8 and retain no values', () => {
  const run = createReadMetrics(), a = run.session('a'), sibling = run.session('a'), b = run.session('b');
  const diff = 'azpr_read_diff', file = 'azpr_read_file';
  const result = { text: '測', reads: [{ version: 'head-secret', path: '/secret' }] };
  a.request();
  a.read(diff, { fromHunk: '', context: ' ' }, result);
  a.read(diff, { fromHunk: 1 }, result);
  a.read(diff, { context: 0 }, result);
  a.read(file, {}, result);
  a.read(file, { startLine: 2 }, result);
  a.read(file, { startLine: 2, endLine: 2 }, result);
  a.read(file, { startLine: 2, startColumn: 4 }, result);
  a.read(file, {}, { ...result, reads: [{ ...result.reads[0], version: 'base-secret' }] });
  a.read(file, {}, { ...result, reads: [] });
  a.request();
  a.read(diff, {}, result);
  a.request();
  a.read(diff, {}, result);
  a.read(diff, {}, { ...result, text: '文' });
  a.request();
  assert.deepEqual(a.summary(), { reads: 11, bytes: 33, repeatedReads: 3, repeatedBytes: 9, readRounds: 3, diffRounds: 3,
    repeatOnlyRounds: 1, replayBytesIfRetained: 24 + 27 });
  sibling.request();
  sibling.read(diff, {}, result);
  assert.equal(sibling.summary().repeatedReads, 0);
  assert.equal(run.summary().crossPassReads, 0);
  b.request();
  b.read(diff, {}, result);
  b.read(diff, {}, result);
  assert.deepEqual(run.summary(), { crossPassReads: 1, crossPassBytes: 3 });
  assert.doesNotMatch(JSON.stringify([a.summary(), b.summary(), run.summary()]), /secret|測|文|[a-f0-9]{64}/);
});

test('original tool error summaries exclude inputs, result bodies and nested provider data', () => {
  const error = Object.assign(new Error('Original execution failure'), { type: 'tool-error', status: 503,
    response: { body: 'PRIVATE_PROVIDER_BODY' }, headers: { authorization: 'PRIVATE_HEADER' } });
  assert.deepEqual(diagnosticToolError({ tool: 'arbitrary_operation', status: 'error', error,
    input: { token: '<PRIVATE_INPUT>' }, result: { output: 'PRIVATE_RESULT' } }), {
    tool: 'arbitrary_operation', source: 'execution',
    error: { name: 'Error', type: 'tool-error', message: 'Original execution failure', status: 503 },
  });
  assert.deepEqual(diagnosticToolError({ tool: 'arbitrary_operation', status: 'completed',
    result: { isError: true, content: [{ type: 'text', text: 'PRIVATE_RESULT' }] } }), {
    tool: 'arbitrary_operation', source: 'result-flag',
  });
});

test('V2 execution timing records error outcomes without source content or call IDs', () => {
  let now = 0; const timing = createStageTiming(() => now);
  timing.promptStarted(); timing.modelRequest(); now = 2; timing.toolStarted('private-id', 'custom_read');
  now = 6; timing.toolEnded('private-id', 'error');
  now = 7; timing.toolEnded('private-id', 'completed');
  now = 8; timing.promptSettled('returned'); now = 10;
  const result = timing.finish();
  assert.equal(result.unfinishedTools, 0); assert.equal(result.toolActiveMs, 4);
  assert.equal(result.lastToolToResponseMs, 2);
  assert.equal(result.toolCalls[0].outcome, 'error');
  assert.doesNotMatch(JSON.stringify(result), /private-id/);
});

test('timing ignores unknown and invalid outcomes without inventing a terminal event', () => {
  let now = 0; const timing = createStageTiming(() => now);
  timing.promptStarted(); now = 3; timing.toolStarted('known', 'custom_read');
  now = 5; timing.toolEnded('known', 'unsupported'); timing.toolEnded('unknown', 'error');
  now = 7; timing.promptSettled('interrupted'); now = 10; timing.toolEnded('known', 'error');
  const result = timing.finish();
  assert.equal(result.unfinishedTools, 1); assert.equal(result.toolActiveMs, null);
  assert.equal(result.toolCalls[0].outcome, null);
});

test('V2 tool observations count overlapping outcomes without logging arguments or certifying source', () => {
  const result = collectToolObservations({
    toolCalls: new Map(['a', 'b', 'c', 'd', 'e'].map(id => [id, 'PRIVATE_TOOL_NAME'])),
    returnedTools: new Set(['a', 'c', 'd']),
    terminalTools: new Map([['a', 'completed'], ['b', 'error'], ['c', 'completed'], ['d', 'completed']]),
    failedTools: new Set(['b']), reportedToolErrors: new Set(['b', 'c']), truncatedTools: new Set(['c', 'd']),
    arguments: 'PRIVATE_ARGUMENTS', output: 'PRIVATE_SOURCE',
  });
  assert.deepEqual(result, {
    registered: 5, afterHook: 4, hostCompleted: 3, hostErrors: 1, reportedErrors: 2,
    truncated: 2, observedErrors: 2, unverifiedResults: 1, withoutOutcome: 1,
    evidenceValidity: 'not-assessed', recoveredReads: null,
  });
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|rejectedSubmissions/);
});

test('V2 response diagnostics retain visible text and model/error identity but omit provider bodies', () => {
  const result = diagnosticResponse({
    info: { id: 'msg_fixture', model: { providerID: 'fixture', id: 'model' }, finish: 'error',
      error: { type: 'api_error', message: 'Visible failure', status: 403, response: { body: 'PRIVATE_BODY' } },
      headers: { authorization: 'PRIVATE_HEADER' }, structured: { ignored: 'PRIVATE_NATIVE' } },
    parts: [{ type: 'text', text: 'Visible answer' }, { type: 'reasoning', text: 'PRIVATE_REASONING' }, { type: 'tool', output: 'PRIVATE_TOOL' }],
  });
  assert.deepEqual(result, {
    messageID: 'msg_fixture', model: 'model', provider: 'fixture', finish: 'error',
    error: { type: 'api_error', message: 'Visible failure', status: 403 }, text: 'Visible answer', textCharacters: 14,
  });
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|structured/);
});

test('stage timing separates overlapping tool intervals from model request windows',()=>{
  let now=0;const timing=createStageTiming(()=>now);
  now=2;timing.promptStarted();now=4;timing.modelRequest();
  now=10;timing.toolStarted('private-call-a','custom_read');
  now=14;timing.toolStarted('private-call-b','custom_read');
  now=20;timing.toolEnded('private-call-a');now=24;timing.toolEnded('private-call-b');
  now=30;timing.modelRequest();now=60;timing.promptSettled('returned');now=65;
  const result=timing.finish();
  assert.equal(result.promptMs,58);assert.equal(result.toolActiveMs,14);
  assert.equal(result.lastToolToResponseMs,36);assert.equal(result.responseProcessingMs,5);
  assert.deepEqual(result.modelRounds.map(r=>[r.durationMs,r.toolActiveMs,r.outsideToolMs,r.endReason]),
    [[26,14,12,'next-request'],[30,0,30,'returned']]);
  assert.deepEqual(result.toolCalls.map(t=>t.durationMs),[10,10]);
  assert.doesNotMatch(JSON.stringify(result),/private-call/);
});
test('stage timing leaves unmatched tools unknown on interruption and ignores late completions',()=>{
  let now=0;const timing=createStageTiming(()=>now);
  timing.promptStarted();timing.modelRequest();
  now=2;timing.toolStarted('read','custom_read');now=12;timing.promptSettled('interrupted');now=20;
  const result=timing.finish();
  assert.equal(result.promptMs,12);assert.equal(result.responseProcessingMs,8);
  assert.equal(result.toolActiveMs,null);assert.equal(result.unfinishedTools,1);
  assert.equal(result.toolCalls[0].durationMs,null);
  assert.equal(result.lastToolToResponseMs,null);
  assert.equal(result.modelRounds[0].outsideToolMs,null);
  assert.equal(result.modelRounds[0].endReason,'interrupted');
  now=30;timing.toolEnded('read');timing.modelRequest();
  assert.deepEqual(timing.finish(),result);
});
test('stage timing counts each tool once and does not invent a last read for tool-free stages',()=>{
  let now=0;const timing=createStageTiming(()=>now);
  timing.promptStarted();timing.modelRequest();now=2;timing.toolStarted('a','read');
  now=3;timing.toolStarted('a','read');now=7;timing.toolEnded('a');
  now=8;timing.toolEnded('a');now=9;timing.promptSettled('rejected');
  const result=timing.finish();assert.equal(result.toolActiveMs,5);assert.equal(result.toolCalls.length,1);
  const empty=createStageTiming(()=>now);empty.promptStarted();empty.modelRequest();
  now=10;empty.promptSettled('returned');const repaired=empty.finish();
  assert.equal(repaired.toolActiveMs,0);assert.equal(repaired.lastToolToResponseMs,null);
  assert.deepEqual(repaired.toolCalls,[]);assert.equal(repaired.modelRounds.length,1);
});
test('stage timing records an early stage stop without fabricating a prompt response',()=>{
  let now=0;const timing=createStageTiming(()=>now);now=5;
  const result=timing.finish();assert.equal(result.elapsedMs,5);
  assert.equal(result.promptMs,null);assert.equal(result.responseProcessingMs,null);
  assert.equal(result.responseOutcome,null);assert.deepEqual(result.modelRounds,[]);
});

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'azpr-debug-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory };
}
const run = { id: '01234567', mode: 'review', profile: 'review', origin: 'ses_test' };
const settings = { debug: { enabled: true, directory: '.azpr-v2-debug' }, outputLanguage: 'zh-TW', returnReport: 'receipt' };
test('debug off makes no files or directories', async t => {
  const context = await fixture(t);
  const log = await createDiagnostics({ ...settings, debug: { enabled: false, directory: '.azpr-v2-debug' } }, context, run);
  await log.write('input.json', { private: 'source' });
  assert.equal(log.directory, ''); assert.deepEqual(await readdir(context.directory), []);
});
test('default V2 debug storage stays isolated from other integration directories', async t => {
  const context = await fixture(t);
  const source = new URL('../src/diagnostics.mjs', import.meta.url).href;
  const input = { ...settings, debug: { enabled: true, directory: '' } };
  const code = `import { createDiagnostics } from ${JSON.stringify(source)}; const log = await createDiagnostics(${JSON.stringify(input)}, ${JSON.stringify(context)}, ${JSON.stringify(run)}); process.stdout.write(log.directory);`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    encoding: 'utf8', env: { ...process.env, XDG_STATE_HOME: context.directory },
  });
  assert.equal(child.status, 0, child.stderr);
  assert.ok(child.stdout.startsWith(join(context.directory, 'opencode', 'azpr-v2-debug') + '/'));
  assert.deepEqual(await readdir(join(context.directory, 'opencode')), ['azpr-v2-debug']);
});

test('project diagnostics are private, ignored by Git, unique, and never overwrite files', async t => {
  const context = await fixture(t);
  assert.equal(spawnSync('git', ['init', '-q', context.directory]).status, 0);
  const log = await createDiagnostics(settings, context, run);
  assert.equal(log.warnings.length, 0);
  const metadata = JSON.parse(await readFile(join(log.directory, 'run.json'), 'utf8'));
  assert.equal(metadata.outputTransport, 'json-text');
  assert.equal(Object.hasOwn(metadata, 'structuredOutput'), false);
  await log.write('report.md', 'Private report');
  assert.equal((await stat(log.directory)).mode & 0o777, 0o700);
  assert.equal((await stat(join(log.directory, 'report.md'))).mode & 0o777, 0o600);
  assert.equal(spawnSync('git', ['check-ignore', join(log.directory, 'report.md')], { cwd: context.directory }).status, 0);
  await log.write('report.md', 'Do not overwrite');
  assert.equal(await readFile(join(log.directory, 'report.md'), 'utf8'), 'Private report');
  assert.match(log.warnings.join(), /Could not save/);
  const next = await createDiagnostics(settings, context, run);
  assert.notEqual(next.directory, log.directory);
  await log.write('../escape.md', 'no');
  assert.match(log.warnings.join(), /escape/);
});
test('symlink paths are refused without writing to their destination', async t => {
  const context = await fixture(t), destination = await fixture(t);
  await symlink(destination.directory, join(context.directory, 'link'));
  const log = await createDiagnostics({ ...settings, debug: { enabled: true, directory: 'link/child' } }, context, run);
  assert.equal(log.directory, ''); assert.ok(log.warnings.length);
  assert.deepEqual(await readdir(destination.directory), []);
});
test('an unwritable debug target produces a warning, not an exception or overwrite', async t => {
  const context = await fixture(t);
  await writeFile(join(context.directory, '.azpr-v2-debug'), 'Existing user file');
  const log = await createDiagnostics(settings, context, run);
  assert.ok(log.warnings.length); assert.equal(log.directory, '');
  assert.equal(await readFile(join(context.directory, '.azpr-v2-debug'), 'utf8'), 'Existing user file');
});

test('only the newest debug.keepRuns AZPR run directories are kept; active and foreign ones are left alone', async t => {
  const context = await fixture(t);
  const root = join(context.directory, '.azpr-v2-debug');
  const make = async (id, suffix, minutesAgo, marker = true) => {
    const directory = join(root, `${id}-${suffix}`);
    await mkdir(directory, { recursive: true });
    if (marker) await writeFile(join(directory, '.gitignore'), '*\n');
    await writeFile(join(directory, 'run.json'), '{}');
    const at = (Date.now() - minutesAgo * 60000) / 1000;
    await utimes(join(directory, 'run.json'), at, at);
    return directory;
  };
  const oldest = await make('aaaaaaaa', 'Abc123', 50), active = await make('bbbbbbbb', 'Abc123', 40), older = await make('cccccccc', 'Abc123', 30);
  const foreign = await make('dddddddd', 'Abc123', 60, false), other = join(root, 'notes');
  await mkdir(other);
  await make('eeeeeeee', 'Abc123', 20);
  const log = await createDiagnostics({ ...settings, debug: { enabled: true, directory: '.azpr-v2-debug', keepRuns: 2 } }, context, run, new Set(['bbbbbbbb']));
  const left = await readdir(root);
  assert.ok(left.includes(log.directory.split('/').at(-1)), 'The new run is kept.');
  assert.ok(left.includes('eeeeeeee-Abc123'), 'The newest earlier run is kept.');
  for (const removed of [oldest, older]) await assert.rejects(stat(removed));
  for (const kept of [active, foreign, other]) await stat(kept);
  assert.match(await readFile(join(log.directory, 'run.json'), 'utf8'), /Only the newest 2 run directories are kept/);
  assert.deepEqual(await pruneDebugRuns(root, 0), [], '0 keeps everything.');
});

test('the record of an answer holds no headers of the provider\'s failed response, wherever the host\'s error carries them', () => {
  const headers = { 'x-request-id': 'PRIVATE_HEADER' };
  const result = diagnosticResponse({
    info: { id: 'msg_fixture', model: { providerID: 'fixture', id: 'model' }, finish: 'error',
      error: { type: 'api_error', message: 'Visible failure', status: 403, headers, responseHeaders: headers, response: { headers, body: 'PRIVATE_BODY' } } },
    parts: [],
  });
  assert.deepEqual(result.error, { type: 'api_error', message: 'Visible failure', status: 403 }, 'Of an error only its type, message and status are recorded.');
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
});
