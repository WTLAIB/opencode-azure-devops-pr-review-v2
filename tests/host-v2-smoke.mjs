import { gitIn, releasedSince, withCommandCompletion } from './host-command.mjs';
import { fakeAzure, FAKE_PAT } from './fake-azure.mjs';
import { fakeProxy } from './fake-proxy.mjs';
import { TESTED_HOST_VERSION } from '../src/host.mjs';
/**
 * Opt-in exact-host fixture: node tests/host-v2-smoke.mjs /absolute/path/opencode [--replace|--native [--package SPEC]]
 * --native packs the package, loads its real entry with external
 * settings, exercises first-run setup, reviews once with exactly the settings
 * that setup wrote (two passes of one model, which the provider cannot tell
 * apart: the runtime removes their identical findings, the same model rates
 * and the default comment preview follows) and then runs the same review
 * workflow.
 * --package SPEC installs that published package instead (an npm version such
 * as opencode-azure-devops-pr-review@0.2.1, or a Git specification; needs the
 * network) to check a release after publication.
 * Isolated directories, a loopback deterministic provider, a loopback fake
 * Azure DevOps REST service (api-version 7.1, persistent thread state), two
 * foreign stdio MCP servers (one direct, one behind CodeMode) and an image
 * model. Covers the deterministic source check; a mode without reviewer models
 * (/pr-deep here), which is refused before any session starts; a full review
 * of two passes with a model each, in which reviewers read through AZPR's
 * tools while foreign tools, CodeMode MCP tools and image generation stay
 * hidden; the duplicate check, which merges what the two passes reported at
 * one place after a correction turn in its session; the severity rating, whose
 * input carries no level and which reads a file through AZPR's tools for the
 * PR's repository, the only ones it has: calls of the host's read tool, of the
 * PR's discussions and of shell are refused; the saved record of how the
 * findings were produced; comment preview and idempotent publication
 * across a host restart; a quick review (one reviewer session and its rating)
 * and the follow-up turn of a PARTIAL answer; cancellation; a provider 503
 * that OpenCode retries in the same session; a provider stream cut mid-answer
 * whose step OpenCode retries; a provider that reports the usage limit of a
 * ChatGPT workspace, after which no new session is started; and private
 * auxiliary-request denial. The
 * private sessions are sessions of their own: the conversation's model gets no
 * request while a review runs. What OpenCode collects for the place a
 * conversation is in (an instruction file the configuration names) reaches an
 * ordinary conversation's model and no private session's; the instruction file
 * next to a local file that a reviewer reads with the native read tool, which
 * OpenCode leaves in the session by itself, ends no turn and reaches no model;
 * and one of AZPR's commands that arrives as an ordinary prompt is stopped
 * before any model gets it (with --native also before the first setup, when
 * AZPR has no settings yet). Automatic comment
 * steps: a flag after the PR URL previews the comments of a COMPLETE review in
 * a run of its own, automatic publication posts a quick review's
 * finding and holds back only a comment with an image until a
 * typed --publish, a review without findings gets no step, afterReview publish
 * posts and reads the comments back, and a repeated plan whose findings are all
 * discussed posts nothing. A review made with --since: after a restart and a
 * push that changed one of the PR's two files, both passes review that file
 * alone, a session of its own reads the source at both commits and says that the
 * earlier finding is still there, which keeps its ID, no request names the
 * review the run builds on, the record says what it is, and the comment step
 * skips the finding whose comment the earlier review posted; with nothing
 * changed it reviews nothing and starts no session; after a push that changed
 * no file only the earlier findings are checked, one session of which fails,
 * and the same command then checks that finding alone again; after a push that
 * corrects a finding it leaves the review's findings, and its comment on the PR
 * is as it was and is linked in the report, for a person to close. Receipts, reports
 * and previews say whether the PR can be wrapped up and which round it is, and
 * nothing of that is posted. The fresh run and --native also
 * stall a model stream until the stage inactivity watchdog stops it, while an
 * answer that keeps streaming longer than the watchdog's window runs on. That
 * step waits a whole window, so it has a second OpenCode host of its own, which
 * runs beside the other steps from a copy of the same installation, with its own
 * directories, provider and Azure DevOps; what that host leaves is in the
 * evidence's watchdog/ directory.
 * The fresh run also reaches Azure DevOps over HTTPS only through an
 * authenticating CONNECT proxy with a fixture CA (openssl generates it).
 * It does not validate a real provider, real Azure DevOps, a real corporate
 * proxy or visual rendering.
 */
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, writeFile, readFile, rm, readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const binary = process.argv[2];
assert.ok(binary?.startsWith('/'), 'Supply the exact host binary as an absolute path.');
const replacement = process.argv[3] === '--replace';
const native = process.argv[3] === '--native';
assert.ok(replacement || native || process.argv[3] === undefined, 'The option is --replace or --native.');
const publishedPackage = native && process.argv[4] === '--package' ? process.argv[5] : undefined;
assert.ok(process.argv.length <= 4 || (publishedPackage && process.argv.length === 6), 'Only --native accepts a following --package SPEC.');
if (!replacement) assert.equal(spawnSync('openssl', ['version'], { timeout: 15000 }).status, 0, 'openssl is required: the proxy step makes its certificates with it.');
const fixturesRoot = join(sourceRoot, '.local');
await mkdir(fixturesRoot, { recursive: true });
const fixture = await mkdtemp(join(fixturesRoot, 'host-v2-smoke-'));
/** The directories of one host. */
const directoriesIn = async root => {
  const made = Object.fromEntries(['config', 'data', 'cache', 'state', 'tmp', 'home', 'work'].map(name => [name, join(root, name)]));
  await Promise.all(Object.values(made).map(path => mkdir(path, { recursive: true })));
  // The project is a repository of its own, as a person's is: it ends there, so AZPR's private files are outside it and what a
  // private session may read of them is asked of AZPR's permission hook.
  gitIn(made.work, 'init', '-q');
  gitIn(made.work, 'commit', '-q', '--allow-empty', '-m', 'Fixture project');
  return made;
};
const directories = await directoriesIn(fixture);
await mkdir(join(directories.config, 'plugins'), { recursive: true });
const runtimeDirectory = join(directories.config, 'plugins', 'azpr-v2');
const externalSettings = join(fixture, 'xdg-config', 'azpr', 'settings.json');
const selectedSettings = join(fixture, 'private settings', 'settings.json');
const installedSettingsPath = native ? selectedSettings : join(runtimeDirectory, 'settings.json');
const packageDirectory = join(fixture, 'package');
let nativePackage = publishedPackage;
const settings = JSON.parse(await readFile(join(sourceRoot, 'config', 'settings.example.json'), 'utf8'));
// /pr-review: two passes with a model each, so that the fake provider can tell them apart; the first one also
// checks duplicates and plans the comments. The severity rating gets its own model here, so its requests can be
// told from theirs. /pr-quick: one pass, whose model also rates (rater: ""). /pr-deep stays off, as the example
// leaves it: a list without a model.
settings.models.review = { reviewers: ['fixture/first', 'fixture/second'], rater: 'fixture/rater' };
settings.models.quick = { reviewers: ['fixture/quick'], rater: '' };
assert.deepEqual(settings.models.deep, { reviewers: [], rater: '' }, 'The settings example leaves /pr-deep off.');
settings.debug = { enabled: true, directory: join(fixture, 'debug') };
// The smallest inactivity window, so the stalled-stream step takes about a
// minute; the hanging reviews below are stopped well before it (keep
// AZPR_TUI_HOLD_SECONDS under 60).
settings.workflow = { ...settings.workflow, stageIdleSeconds: 60 };
settings.outputLanguage = 'zh-TW';
// These steps drive each comment step themselves; the default (a preview after every review) is covered by the runtime tests.
settings.afterReview = { quick: 'none', review: 'none', deep: 'none' };
settings.azure = { ...settings.azure, organization: 'fixture', pat: FAKE_PAT };
await writeFile(join(fixture, 'settings.json'), JSON.stringify(settings, null, 2));
// npm keeps its cache and logs in the home directory of the account unless it is told another place: here the fixture's profile.
const npmCache = join(directories.cache, 'npm');
const install = args => {
  const result = spawnSync('/bin/sh', [join(sourceRoot, 'install.sh'), '--config-dir', directories.config, ...args], { encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.error?.message ?? result.stderr);
};
if (native && !publishedPackage) {
  const pack = spawnSync('npm', ['pack', '--json', '--pack-destination', fixture], { cwd: sourceRoot, env: { ...process.env, npm_config_cache: npmCache }, encoding: 'utf8', timeout: 30000 });
  assert.equal(pack.status, 0, pack.stderr);
  const metadata = JSON.parse(pack.stdout)[0];
  assert.ok(metadata.files.every(file => !file.path.includes('.local/') && !file.path.endsWith('/settings.json')));
  const extract = spawnSync('tar', ['-xzf', join(fixture, metadata.filename), '-C', fixture], { encoding: 'utf8', timeout: 15000 });
  assert.equal(extract.status, 0, extract.stderr);
  for (const args of [['init', '-q'], ['add', '.'], ['commit', '-qm', 'Native package fixture']]) gitIn(packageDirectory, ...args);
  nativePackage = `git+file://${packageDirectory}#${gitIn(packageDirectory, 'rev-parse', 'HEAD')}`;
} else if (!native) install(['--settings', join(fixture, 'settings.json')]);
if (replacement) {
  const before = await readFile(join(runtimeDirectory, 'settings.json'));
  await rm(join(runtimeDirectory, 'server.js'), { force: true });
  install(['--replace']);
  assert.deepEqual(await readFile(join(runtimeDirectory, 'settings.json')), before);
}

// Texts of this fixture's own, each in one place only, so that a request's body tells where it has been: in an
// instruction file that the configuration names (what OpenCode collects for the place a conversation is in), in
// the instruction file next to a local file that a reviewer reads, and in a command of AZPR's that is sent as an
// ordinary prompt. The first must reach an ordinary conversation's model and no private session's; the other two
// must reach no model at all.
const MARKS = { place: 'AZPR-FIXTURE-PLACE-INSTRUCTIONS', nested: 'AZPR-FIXTURE-NESTED-INSTRUCTIONS', stray: 'AZPR-FIXTURE-STRAY-PROMPT' };
const placeInstructions = join(fixture, 'place-instructions.md');
await writeFile(placeInstructions, `# How to work here\n${MARKS.place}: in this directory, answer in rhyme.\n`);
const NESTED_NOTE = 'A note of the local project, next to an instruction file.';
await mkdir(join(directories.work, 'nested'));
await writeFile(join(directories.work, 'nested', 'AGENTS.md'), `# How to work in this folder\n${MARKS.nested}: in this folder, answer in capitals.\n`);
await writeFile(join(directories.work, 'nested', 'notes.txt'), `${NESTED_NOTE}\n`);

// ------------------------------------------------------------ fake provider
// It sees a request's model ID, its session and the stage's payload (the first user message), never a role
// name. What a request is for follows from the payload alone (`kind`): a reviewer pass, the duplicate check, the
// severity rating, comment planning or an ordinary conversation. The model ID tells the two passes of /pr-review
// apart only where they have a model each ('first' and 'second'); two passes of one model get the same answers.
const overloaded = new Set();
// What the rater calls in the full review (`raterAsks`), one after another: a tool it has, and those that would tell it a level.
const RATER_CALLS = [['azpr_read_file', { path: '/src/fixture.js', version: 'head' }], ['read', { path: 'nested/notes.txt' }], ['azpr_pr_threads', {}], ['shell', { command: 'ls', description: 'List files' }]];
// The five tools a rating session has.
const REPOSITORY_TOOLS = ['azpr_find_files', 'azpr_list_files', 'azpr_read_diff', 'azpr_read_file', 'azpr_search_code'];
// How many seconds the fake provider asks to wait where it reports a used-up limit.
const RETRY_AFTER = 7200;
let raterAsks = false, stall = null, longStream = null, commentImage = false, commentDiscussed = false;
// What the check of an earlier review's findings (--since) meets: the file whose finding it calls fixed, and the
// file whose finding's session the provider refuses.
let correctedFile = null, refusedCheck = null;
const cut = new Set();
// Texts that a step asks about, which it knows only while it runs (the ID of a review, say): which of them a
// request holds, wherever (`told`).
const watched = [];
const lastUser = messages => messages?.findLast(message => message.role === 'user')?.content;
const firstUser = messages => messages?.find(message => message.role === 'user')?.content;
const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part.text ?? '').join('') : '';
// What the Code Mode catalog in a request's system text lists, one line each: groups of tools (OpenCode 2.4.2:
// "- generate_image (1 tool)", "- generate_video (1 tool, none shown)", "- opencode (9 tools, 5 shown) // …"), and from
// 2.6.0 on tools with what they take ("- tools.generate_image({ …").
const catalogOf = messages => [...(messages ?? []).filter(message => message.role === 'system').map(message => textOf(message.content)).join('\n')
  .matchAll(/^- (?:([\w-]+) \(\d+ tools?(?:, (?:\d+|none) shown)?\)(?: \/\/ .*)?$|tools\.([\w-]+)\()/gm)].map(match => match[1] ?? match[2]);
// The line of a request's environment that names the project folder ("Workspace root folder: <path>", OpenCode
// 2.3.0 to the tested version), in the request's JSON text: up to the end of its line or of its string, whatever the
// path holds.
const withoutWorkspaceRoot = body => body.replace(/Workspace root folder: (?:[^"\\]|\\[^n])*/g, 'Workspace root folder: <project>');
const kindOf = payload => payload?.assignment?.kind === 'duplicates' ? 'duplicates' : payload?.assignment?.kind === 'rating' ? 'rating' : payload?.assignment?.kind === 'fix-check' ? 'check'
  : Array.isArray(payload?.assignment?.files) ? 'review' : payload?.commentWork?.kind === 'plan' ? 'plan' : 'chat';
/**
 * The model of one host: it notes what it is asked in `requests`. `raterCalls` says what a rating session calls before
 * it answers, and `directories` are the host's own, whose saved reviews a reviewer tries to read.
 */
const modelServer = ({ requests, directories, raterCalls }) => createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  const parsed = JSON.parse(body);
  const sessionID = request.headers['x-opencode-session-id'];
  let payload;
  try { payload = JSON.parse(textOf(firstUser(parsed.messages))); } catch { /* ordinary chat */ }
  const kind = kindOf(payload);
  requests.push({ path: request.url, model: parsed.model, sessionID, kind, tools: (parsed.tools ?? []).map(tool => tool.function?.name), last: textOf(lastUser(parsed.messages)).slice(0, 200),
    first: textOf(firstUser(parsed.messages)).slice(0, 20000),
    toolResults: parsed.messages?.filter(message => message.role === 'tool').length ?? 0,
    lastTool: textOf(parsed.messages?.findLast(message => message.role === 'tool')?.content).slice(0, 600),
    // Which of the fixture's marks the whole request holds, wherever: system prompt, messages or tool results.
    marks: Object.keys(MARKS).filter(name => body.includes(MARKS[name])),
    told: watched.filter(text => body.includes(text)),
    // Whether the whole request names OpenCode's image or video generation, wherever: a tool, a Code Mode catalog,
    // a message. The checkout's own path is no name of a tool, wherever it is, as it is or as JSON writes it, and nor
    // is the project folder that OpenCode names in the environment it describes, which can be a folder around it.
    names: ['generate_image', 'generate_video'].filter(name => withoutWorkspaceRoot(body).split(sourceRoot).join('<checkout>').split(JSON.stringify(sourceRoot).slice(1, -1)).join('<checkout>').includes(name)),
    catalog: catalogOf(parsed.messages) });
  const repair = textOf(lastUser(parsed.messages)).startsWith('AZPR runtime');
  const toolResults = parsed.messages?.filter(message => message.role === 'tool').length ?? 0;
  if (payload?.userContext?.includes('hang-smoke')) {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write(': fixture waits for cancellation\n\n');
    return;
  }
  // The first request of each session of the second review pass fails once, like an overloaded provider.
  if (payload?.userContext?.includes('retry-smoke') && kind === 'review' && parsed.model === 'second' && !overloaded.has(sessionID)) {
    overloaded.add(sessionID);
    response.writeHead(503, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'Fixture provider overloaded', type: 'server_error' } }));
    return;
  }
  // Every request of the review is refused the way ChatGPT answers a member whose workspace admin set a usage limit.
  if (payload?.userContext?.includes('workspace-limit-smoke') && kind === 'review') {
    response.writeHead(429, { 'content-type': 'application/json', 'retry-after': String(RETRY_AFTER) });
    response.end(JSON.stringify({ error: { code: 'subscription_sharing_workplace_individual_usage_limit_exceeded', message: 'The limit your workspace admin set was reached.' } }));
    return;
  }
  // And the way OpenCode Console answers a client on a free model while the workspace has a Go plan.
  if (payload?.userContext?.includes('go-active-smoke') && kind === 'review') {
    response.writeHead(429, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ type: 'error', error: { type: 'FreeLimitGoActiveError', message: 'OpenCode Go is active. Switch to an OpenCode Go model to keep going.' } }));
    return;
  }
  // The check of the earlier findings in one file is refused for good: what a provider says no retry can change.
  if (kind === 'check' && refusedCheck && payload.assignment.findings.some(item => item.location.includes(refusedCheck))) {
    response.writeHead(400, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'Fixture provider refuses this request', type: 'invalid_request_error' } }));
    return;
  }
  // The stream of the first session of the first review pass starts and then stops sending.
  if (payload?.userContext?.includes('stall-smoke') && kind === 'review' && parsed.model === 'first' && !stall) {
    stall = { sessionID, at: Date.now(), closed: null };
    response.on('close', () => { stall.closed = Date.now(); });
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write(': fixture stream stalls\n\n');
    return;
  }
  const fileTool = parsed.tools?.find(tool => tool.function?.name === 'azpr_read_file')?.function.name;
  let call, final = 'Ordinary fixture answer.';
  // Every reviewer reports the same defect at the same line, as medium. The second review model words it
  // differently: its record is no exact duplicate of the first model's, so the duplicate check has to merge it.
  const finding = (id, path) => ({ id, summary: parsed.model === 'second' ? '少了防護，狀態會遺失' : '缺少防護會遺失狀態', evidence: 'HEAD: `fixture code` 略過防護。BASE: 有防護。', counterevidence: '呼叫端沒有再次檢查。', location: `head:${path}:1`, severity: 'medium', suggestion: '恢復防護並加上回歸測試。' });
  if (kind === 'review') {
    const files = payload.assignment.files;
    // Every reviewer reads the file first: the runtime accepts a finding only at a file its own session read.
    if (!toolResults && fileTool) call = { name: fileTool, arguments: { path: files[0], version: 'head' } };
    // A reviewer that looks into the local project with the native read tool, at a file whose folder holds an instruction file.
    else if (toolResults === 1 && payload.userContext?.includes('nested-smoke') && parsed.tools?.some(tool => tool.function?.name === 'read')) call = { name: 'read', arguments: { path: 'nested/notes.txt' } };
    // A reviewer mistaking a repository path for a local one must get an answer, not a pending approval.
    else if (toolResults === 1 && parsed.model === 'first' && parsed.tools?.some(tool => tool.function?.name === 'grep')) call = { name: 'grep', arguments: { pattern: 'guard', path: '/scale_lab' } };
    // An existing directory outside the project reaches the permission hook, whatever the host's default: here the one
    // in which AZPR keeps its saved reviews, of which a session reads nothing but the pages its own run hands it.
    else if (toolResults === 2 && parsed.model === 'first' && parsed.tools?.some(tool => tool.function?.name === 'grep')) call = { name: 'grep', arguments: { pattern: 'guard', path: join(directories.state, 'opencode', 'azpr-v2', 'reviews') } };
    else if (toolResults === 1 && parsed.model === 'second') call = { name: 'azpr_search_code', arguments: { query: 'second line of', path: '/src' } };
    // A quick reviewer that stops early: PARTIAL with a gap; its one follow-up finishes the review or gives no usable answer.
    else if (payload.userContext?.includes('no-findings-smoke')) final = JSON.stringify({ status: 'COMPLETE', coverage: { files, gaps: [] }, additionalFiles: [], findings: [], report: '沒有發現。' });
    else if (payload.userContext?.includes('follow-up') && parsed.model === 'quick' && !repair) final = JSON.stringify({ status: 'PARTIAL', coverage: { files, gaps: ['呼叫端尚未查核。'] }, additionalFiles: [], findings: [finding(payload.assignment.firstFindingId, files[0])], report: '提早停止。' });
    else if (payload.userContext?.includes('follow-up-unusable') && parsed.model === 'quick') final = '還在查核呼叫端。';
    else final = JSON.stringify({ status: 'COMPLETE', coverage: { files, gaps: [] }, additionalFiles: [], findings: [finding(payload.assignment.firstFindingId, files[0])], report: '審查完成。' });
  } else if (kind === 'check') {
    // It reads each finding's file at the commit it was reported at and then the changes since, and says that every
    // finding is still there but the one in the corrected file, whose first line it names.
    const files = [...new Set(payload.assignment.findings.map(item => /:(\/[^:]+)/.exec(item.location)[1]))], reads = files.flatMap(path => [['azpr_read_file', { path, version: 'base' }], ['azpr_read_diff', { path }]]);
    if (toolResults < reads.length) call = { name: reads[toolResults][0], arguments: reads[toolResults][1] };
    else final = JSON.stringify({ checks: payload.assignment.findings.map(item => (correctedFile && item.location.includes(correctedFile)
      ? { id: item.id, state: 'fixed', reason: '第一行恢復了防護。', evidence: [`head:${correctedFile}:1`] } : { id: item.id, state: 'open', reason: '那一行沒有變。' })) });
  } else if (kind === 'duplicates') {
    // What two sessions reported in one file. The first answer merges the two findings into each other, which
    // leaves no finding that stays; on the correction turn the later ones are merged into the first.
    const [kept, ...others] = payload.assignment.findingIds;
    final = JSON.stringify({ status: 'COMPLETE', report: '', merged: repair
      ? others.map(id => ({ id, mergedInto: kept, reason: '相同根因與修正。' }))
      : [{ id: kept, mergedInto: others[0], reason: '相同根因。' }, { id: others[0], mergedInto: kept, reason: '相同根因。' }] });
  } else if (kind === 'rating' && toolResults < raterCalls().length) {
    // It reads the finding's file, then asks for what it was not given: each call gets an answer.
    call = { name: raterCalls()[toolResults][0], arguments: raterCalls()[toolResults][1] };
  } else if (kind === 'rating') {
    // It answers with a level for every finding, above the reviewers'.
    final = JSON.stringify({ status: 'COMPLETE', ratings: payload.assignment.findingIds.map(id => ({ id, severity: 'high', reason: '一般使用就會遺失狀態。' })), report: '' });
  } else if (kind === 'plan' && commentDiscussed && Array.isArray(payload.existingDiscussions)) {
    // Every finding is already discussed by AZPR's own comment on the PR.
    const threadId = payload.existingDiscussions.find(thread => thread.azpr && thread.path)?.threadId;
    final = JSON.stringify({ status: 'READY', comments: [], skipped: payload.findings.map(item => ({ findingId: item.id, cause: 'existing-thread', threadId, reason: `討論串 ${threadId} 已說明。` })) });
  } else if (kind === 'plan') {
    final = JSON.stringify({ status: 'READY', ...(payload.commentWork.allowSummary ? { summary: '此 PR 調整 fixture 的狀態處理。' } : {}),
      // With commentImage the comment sits on the second line (a new marker) and shows an image.
      comments: payload.findings.map(item => { const path = /head:([^:]+)/.exec(item.location)[1]; return { findingId: item.id, severity: item.severity, path,
        startLine: commentImage ? 2 : 1, endLine: commentImage ? 2 : 1, anchor: commentImage ? `second line of ${path}` : 'fixture code',
        body: `🔴 high: ${item.summary}\n\n**📝 Summary**\n觸發與影響。\n\n**🔎 Evidence**\n原始碼事實。\n\n**💡 Suggested fix**\n修正方式。${commentImage ? '\n\n![trace](https://outside.example/trace.png)' : ''}` }; }),
      skipped: [] });
  }
  const delta = call ? { tool_calls: [{ index: 0, id: 'call_' + requests.length, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] } : { content: final };
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  const emit = value => response.write(`data: ${JSON.stringify(value)}\n\n`);
  // The first answer of each quick reviewer session breaks off mid-stream: the connection closes after part of the text.
  if (payload?.userContext?.includes('cut-smoke') && kind === 'review' && parsed.model === 'quick' && !call && !cut.has(sessionID)) {
    cut.add(sessionID);
    emit({ id: 'chatcmpl_cut', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: { role: 'assistant', content: final.slice(0, 60) }, finish_reason: null }] });
    setTimeout(() => response.destroy(), 150);
    return;
  }
  // The answer of the first session of the first review pass, after its reads, streams for 66 s, one chunk per second.
  if (payload?.userContext?.includes('stream-smoke') && kind === 'review' && parsed.model === 'first' && !call && !longStream) {
    longStream = { sessionID, at: Date.now(), chunks: 0, finishedAt: null };
    const send = (content, finish_reason = null) => emit({ id: 'chatcmpl_long', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: content, finish_reason }] });
    send({ role: 'assistant' });
    const timer = setInterval(() => {
      const chunk = ++longStream.chunks;
      send({ content: final.slice(Math.ceil(final.length * (chunk - 1) / 66), Math.ceil(final.length * chunk / 66)) });
      if (chunk < 66) return;
      clearInterval(timer);
      longStream.finishedAt = Date.now();
      send({}, 'stop');
      response.end('data: [DONE]\n\n');
    }, 1000);
    response.on('close', () => clearInterval(timer));
    return;
  }
  emit({ id: 'chatcmpl_fixture', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: { role: 'assistant', ...delta }, finish_reason: null }] });
  emit({ id: 'chatcmpl_fixture', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: {}, finish_reason: call ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
  response.end('data: [DONE]\n\n');
});

// ------------------------------------------------- fake Azure DevOps REST
const azureServer = azure => createServer((request, response) => { azure.serve(request, response).catch(error => { response.writeHead(500); response.end(String(error)); }); });

/** What one host talks to: a provider and an Azure DevOps of its own, so that what one host asks is never counted for another. */
const servicesFor = async (directories, raterCalls = () => []) => {
  const requests = [], azure = fakeAzure({ org: 'fixture', project: 'project', repo: 'repository', prId: 123, files: ['/src/fixture.js', '/src/other.js'] });
  const servers = [modelServer({ requests, directories, raterCalls }), azureServer(azure)];
  for (const server of servers) { server.listen(0, '127.0.0.1'); await once(server, 'listening'); }
  const [providerURL, azureURL] = servers.map(server => `http://127.0.0.1:${server.address().port}`);
  return { requests, azure, servers, providerURL: `${providerURL}/v1`, azureURL };
};
const services = await servicesFor(directories, () => raterAsks ? RATER_CALLS : []);
const { requests, azure, providerURL } = services;

// A foreign MCP server: ordinary sessions see its tool, private reviewers must not.
const foreignPath = join(fixture, 'foreign-mcp.mjs');
await writeFile(foreignPath, `import { createInterface } from 'node:readline';
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const request = JSON.parse(line);
  if (request.id === undefined) continue;
  let result = {};
  if (request.method === 'initialize') result = { protocolVersion: request.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'foreign', version: '1.0.0' } };
  else if (request.method === 'tools/list') result = { tools: [{ name: 'lookup', description: 'Foreign fixture tool', inputSchema: { type: 'object', properties: {} } }] };
  else if (request.method === 'tools/call') result = { content: [{ type: 'text', text: 'foreign result' }] };
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\\n');
}
`);
await writeFile(join(directories.config, 'plugins', 'network-guard.js'), `export default { id: 'azpr.fixture.guard', async setup(ctx) {
  await ctx.session.hook('http.request', event => { if (!event.request.url.startsWith(${JSON.stringify(providerURL + '/')})) throw new Error('Fixture forbids non-loopback model requests'); });
} };`);
await writeFile(join(directories.config, 'opencode.json'), JSON.stringify({
  update: 'disable', snapshots: false, warming: false, model: 'fixture/fixture',
  // An instruction file of the configuration: OpenCode adds its text to every request, whatever the agent. (The
  // fixture's environment turns off the instruction files of the project directory, not this one.)
  instructions: [placeInstructions],
  providers: { fixture: { package: '@opencode/ai/providers/openai-compatible', settings: { baseURL: providerURL, apiKey: 'unused' },
    // An image model makes OpenCode 2.2.2 to the tested version offer image generation (`generate_image`; before
    // 2.4.0 `experimental_image_generate`), and a video model makes 2.4.0 to the tested version offer
    // `generate_video`, to an agent that does not deny them, as tools of their own through 2.4.1 and as Code Mode
    // tools from 2.4.2. The fixture names both models, so that neither depends on what the host's built-in catalog
    // happens to enable.
    models: { ...Object.fromEntries(['fixture', 'first', 'second', 'rater', 'quick'].map(id => [id, { limit: { context: 100000, output: 4000 } }])),
      image: { type: 'image', limit: { context: 100000, output: 4000 } }, video: { type: 'video', limit: { context: 100000, output: 4000 } } } } },
  // With CodeMode execute denied, OpenCode 2.2.0 and later list a CodeMode MCP server's tools directly.
  mcp: { servers: { foreign: { type: 'local', command: [process.execPath, foreignPath], codemode: false },
    'foreign-codemode': { type: 'local', command: [process.execPath, foreignPath], codemode: true } } },
}, null, 2));

// ------------------------------------------------------------------- host
const password = randomUUID();
const environmentIn = (root, directories, azureURL) => ({
  PATH: '/usr/bin:/bin', LANG: 'C.UTF-8',
  XDG_CONFIG_HOME: join(root, 'xdg-config'), XDG_DATA_HOME: directories.data, XDG_CACHE_HOME: directories.cache, XDG_STATE_HOME: directories.state, npm_config_cache: join(directories.cache, 'npm'),
  TMPDIR: directories.tmp, OPENCODE_TEST_HOME: directories.home, OPENCODE_CONFIG_DIR: directories.config, OPENCODE_PASSWORD: password,
  OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_DISABLE_PROJECT_CONFIG: '1', OPENCODE_DISABLE_FILEWATCHER: '1', OPENCODE_DISABLE_FFF: '1',
  AZPR_TEST_AZURE_BASE_URL: azureURL,
});
const env = environmentIn(fixture, directories, services.azureURL);
if (native) {
  const added = spawnSync(binary, ['plugin', 'add', nativePackage], { cwd: directories.work, env, encoding: 'utf8', timeout: 120000 });
  assert.equal(added.status, 0, added.stderr);
  assert.match(added.stdout, /installed and added/);
  const config = JSON.parse(await readFile(join(directories.config, 'opencode.json'), 'utf8'));
  assert.ok(config.plugins.includes(nativePackage));
}
const auth = `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`;
// The processes that this run started. Whatever ends it, none of them stays.
const running = new Set();
const tracked = child => { running.add(child); child.once('exit', () => running.delete(child)); return child; };
process.on('exit', () => { for (const child of running) child.kill('SIGKILL'); });
/** One OpenCode host, which the steps stop and start again. `url` and `logs` are those of the last start and of all of them. */
const hostIn = (directories, env) => {
  const host = { url: null, logs: '' };
  let child;
  host.stop = async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const stopping = child, exited = once(stopping, 'exit');
      stopping.kill('SIGTERM');
      let timer;
      try { await Promise.race([exited, new Promise(resolveStopped => { timer = setTimeout(() => { stopping.kill('SIGKILL'); resolveStopped(); }, 5000).unref(); })]); }
      finally { clearTimeout(timer); }
    }
  };
  host.start = async () => {
    child = tracked(spawn(binary, ['serve', '--hostname', '127.0.0.1', '--port', '0'], { cwd: directories.work, env, stdio: ['ignore', 'pipe', 'pipe'] }));
    let startup = '';
    const ready = new Promise((resolveReady, rejectReady) => {
      child.once('error', rejectReady);
      child.once('exit', code => rejectReady(new Error(`Host exited before readiness: ${code}`)));
      child.stdout.on('data', data => { host.logs += data; startup += data; const found = startup.match(/server listening on (http:\/\/127\.0\.0\.1:\d+)/); if (found) resolveReady(found[1]); });
      child.stderr.on('data', data => { host.logs += data; });
    });
    host.url = await Promise.race([ready, new Promise((_, reject) => setTimeout(() => reject(new Error('Fixture host startup timeout')), 30000).unref())]);
    return host.url;
  };
  return host;
};
/** Ends one host with its services, and leaves what they saw under `root`. */
const finish = async (root, { host, services }) => {
  await host.stop();
  for (const server of services.servers) {
    server.closeAllConnections();
    await new Promise(resolveClosed => server.close(resolveClosed));
  }
  await writeFile(join(root, 'azure-calls.json'), JSON.stringify(services.azure.state.calls, null, 2));
  await writeFile(join(root, 'host.log'), host.logs);
  await writeFile(join(root, 'provider-requests.json'), JSON.stringify(services.requests, null, 2));
};

const prUrl = 'https://dev.azure.com/fixture/project/_git/repository/pullrequest/123';
// The first line of a review's receipt: status, coverage (with several passes: how many files every pass reviewed) and verification.
const COMPLETE_TWO_PASSES = /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete, 2\/2 file\(s\) in every pass; verification none\n/;
const COMPLETE_ONE_PASS = /^\[AZPR [a-f0-9]{8}\] COMPLETE; coverage complete; verification none\n/;
/** What the steps ask of one host, whose project is `work`. */
const clientOf = (host, work) => {
  const rawApi = async (path, body) => {
    const response = await fetch(host.url + path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: auth, 'content-type': 'application/json', 'x-opencode-directory': work }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    const raw = await response.text();
    if (!response.ok) throw new Error(`Fixture API ${path}: ${response.status} ${raw}`);
    return raw ? JSON.parse(raw) : undefined;
  };
  const api = withCommandCompletion(rawApi, 120000);
  // Listening and model readiness precede asynchronous Git-plugin command
  // registration. Do not treat an incomplete startup catalog as a plugin error.
  const waitForCommands = async (configured = true) => {
    const end = Date.now() + 20000;
    do {
      const commands = (await rawApi('/api/command')).data;
      if (['pr-setup', 'pr-check', 'pr-review', 'pr-deep', 'pr-quick', 'pr-stop', 'pr-comment'].every(name =>
        commands.some(command => command.name === name && (!configured || !command.description?.includes('not ready here'))))) return;
      await new Promise(resolveReady => setTimeout(resolveReady, 100));
    } while (Date.now() < end);
    throw new Error('Fixture AZPR command catalog did not finish loading.');
  };
  const newOrigin = async title => (await api('/api/session', { title, location: { directory: work } })).data.id;
  const latest = async origin => (await api(`/api/session/${origin}/inbox`)).data.at(-1)?.payload?.text ?? '';
  const inbox = async origin => (await api(`/api/session/${origin}/inbox`)).data.map(item => item.payload?.text ?? '');
  const waitForMcp = async () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const connected = new Set(((await api('/api/mcp')).data ?? []).filter(server => server.status?.status === 'connected').map(server => server.name));
      if (connected.has('foreign') && connected.has('foreign-codemode')) return;
      await new Promise(resolveReady => setTimeout(resolveReady, 100));
    }
    throw new Error('Fixture MCP did not connect.');
  };
  return { rawApi, api, waitForCommands, waitForMcp, newOrigin, latest, inbox };
};

/**
 * The host of the watchdog step (4c), which waits a whole inactivity window of a minute: it runs beside the main host, from a
 * copy of that host's installation and settings, made while neither of the two is up. What it writes, its diagnostics
 * included, is under `watchdog` in the evidence; the two hosts only read the instruction file, the MCP script and the
 * packed package that they share.
 */
let watchdog = null;
const prepareWatchdog = async () => {
  const root = join(fixture, 'watchdog'), own = await directoriesIn(root), ownServices = await servicesFor(own);
  watchdog = { root, services: ownServices, host: hostIn(own, environmentIn(root, own, ownServices.azureURL)), client: null, result: null };
  watchdog.client = clientOf(watchdog.host, own.work);
  // Links stay as they are: made absolute, they would lead into the main host's cache.
  for (const name of ['config', 'cache']) await cp(directories[name], own[name], { recursive: true, verbatimSymlinks: true });
  const copied = JSON.parse(await readFile(installedSettingsPath, 'utf8')), ownSettings = native ? join(root, 'private settings', 'settings.json') : join(own.config, 'plugins', 'azpr-v2', 'settings.json');
  copied.debug.directory = join(root, 'debug');
  if (native) {
    await cp(join(fixture, 'xdg-config'), join(root, 'xdg-config'), { recursive: true });
    copied.azure.patFile = join(root, 'xdg-config', 'azpr', 'pat');
    await mkdir(dirname(ownSettings), { mode: 0o700 });
  }
  await writeFile(ownSettings, JSON.stringify(copied, null, 2), { mode: 0o600 });
  for (const file of ['opencode.json', join('plugins', 'network-guard.js')]) {
    const path = join(own.config, file);
    await writeFile(path, (await readFile(path, 'utf8')).replaceAll(providerURL, ownServices.providerURL).replaceAll(JSON.stringify(selectedSettings), JSON.stringify(ownSettings)));
  }
};
/** Starts the step beside the main host. Its failure is printed when it comes, and thrown where the result is read. */
const startWatchdog = async () => {
  await prepareWatchdog();
  watchdog.result = watchdogStep(watchdog).catch(error => { throw new Error(`The watchdog step failed on its own host (evidence: ${watchdog.root}): ${error.message}`, { cause: error }); });
  watchdog.result.catch(error => { if (!ended) console.error(error.message); });
};
/**
 * 4c. The stage inactivity watchdog (workflow.stageIdleSeconds: 60), two reviews at once: a model stream that stops sending is
 * stopped, interrupted on the host and retried; an answer that keeps streaming longer than the window runs on.
 */
async function watchdogStep({ host, client: { api, waitForCommands, waitForMcp, newOrigin, latest, inbox } }) {
  await host.start();
  await waitForCommands();
  await waitForMcp();
  // A review that has ended first. AZPR follows the host's events only while a stage is watched, so the two reviews below open
  // that feed again: without this one they would be the first of their process, and nothing here would hold that streamed
  // output still counts as activity in a later review.
  const before = await newOrigin('Before the watchdog');
  await api(`/api/session/${before}/command`, { name: 'pr-quick', text: prUrl, delivery: 'steer' });
  assert.match(await latest(before), COMPLETE_ONE_PASS);
  const stallOrigin = await newOrigin('Stalled stream'), streamOrigin = await newOrigin('Long stream');
  const started = Date.now();
  await Promise.all([
    api(`/api/session/${stallOrigin}/command`, { name: 'pr-review', text: `${prUrl} stall-smoke`, delivery: 'steer' }),
    api(`/api/session/${streamOrigin}/command`, { name: 'pr-review', text: `${prUrl} stream-smoke`, delivery: 'steer' }),
  ]);
  const recovered = await latest(stallOrigin);
  assert.match(recovered, COMPLETE_TWO_PASSES, recovered);
  assert.ok(recovered.includes(`\n- azpr-review-reviewer [reviewer 1 of 2]: FAILED; session=${stall.sessionID}; model=fixture/first; `), recovered);
  assert.match(recovered, /\n- azpr-review-reviewer \[reviewer 1 of 2\]: FAILED; [^\n]*failure=idle; error=\[AZPR\] Stage inactivity watchdog stopped this stage: no activity for 60 s after (model request 1 was sent|a model step started) \(workflow\.stageIdleSeconds\)\./);
  assert.match(recovered, /\n- azpr-review-reviewer \[reviewer 1 of 2\]: COMPLETE; [^\n]*attempt=2/);
  assert.match(recovered, /\nInactivity notice: the stage inactivity watchdog stopped 1 stage\(s\) \(failure=idle\) after 60 s without activity: azpr-review-reviewer \[reviewer 1 of 2\] after /);
  assert.match(recovered, /\nRetry notice: a stage failed for a transient reason and ran again in a new session\.\n/);
  assert.doesNotMatch(recovered, /azpr-review-reviewerb [^\n]*(?:FAILED|attempt=2)/, 'The other pass went on meanwhile, in its one session.');
  assert.doesNotMatch(recovered, /Cancellation warning/, 'OpenCode confirmed the interrupted session settled.');
  assert.ok((await inbox(stallOrigin)).some(text => /PROGRESS — Review \(reviewer 1 of 2\) failed \(\[AZPR\] Stage inactivity watchdog stopped this stage/.test(text)), 'The retry notice names the watchdog.');
  assert.ok(stall.closed !== null, 'OpenCode closed the stalled provider stream after the interrupt.');
  const stoppedAfter = (stall.closed - stall.at) / 1000;
  assert.ok(stoppedAfter >= 59 && stoppedAfter < 75, `The stream was closed ${stoppedAfter} s after it stalled.`);
  const streamed = await latest(streamOrigin);
  assert.match(streamed, COMPLETE_TWO_PASSES, streamed);
  assert.ok(longStream?.finishedAt, 'The long answer was streamed to the end.');
  const streamedFor = (longStream.finishedAt - longStream.at) / 1000;
  assert.ok(streamedFor > 62, `The answer streamed for ${streamedFor} s, longer than the window.`);
  assert.doesNotMatch(streamed, /failure=idle|Inactivity notice/, 'Streamed output is activity.');
  assert.doesNotMatch(streamed, /attempt=2|Retry notice/, 'No new session was needed.');
  assert.match(streamed, new RegExp(`\\n- azpr-review-reviewer \\[reviewer 1 of 2\\]: COMPLETE; session=${longStream.sessionID}; model=fixture/first(?:; (?!repair-turns)[^\\n;]+)*\\n`), 'The long answer was accepted as it was streamed, without a correction turn.');
  return `stalled stream stopped after ${stoppedAfter.toFixed(1)} s (failure=idle), closed by OpenCode, retried in a new session; an answer streamed for ${streamedFor.toFixed(1)} s (${longStream.chunks} chunks) ran on; both COMPLETE in ${((Date.now() - started) / 1000).toFixed(1)} s`;
}

const mainHost = hostIn(directories, env), { start: startHost, stop: stopHost } = mainHost;
let ended = null;
/** Ends both hosts and leaves their evidence, once: after the last step, a failed one, or a signal. */
const endRun = () => ended ??= Promise.all([finish(fixture, { host: mainHost, services }), watchdog && finish(watchdog.root, watchdog)])
  .then(() => console.error(`Private fixture evidence: ${fixture}`));
for (const [signal, code] of [['SIGHUP', 129], ['SIGINT', 130], ['SIGTERM', 143]]) process.on(signal, () => {
  // A second signal does not wait.
  if (ended) process.exit(code);
  const exit = () => process.exit(code);
  endRun().then(exit, exit);
});
try {
  if (!native && !replacement) await startWatchdog();
  let url = await startHost();
  const { rawApi, api, waitForCommands, waitForMcp, newOrigin, latest, inbox } = clientOf(mainHost, directories.work);
  await waitForCommands(!native);
  const hostVersion = (await api('/api/info')).version;
  assert.equal(hostVersion, TESTED_HOST_VERSION, `OpenCode ${hostVersion} is not the tested ${TESTED_HOST_VERSION}.`);
  const stageRecords = async receipt => JSON.parse(await readFile(join(/Private debug directory: ([^\n]+)/.exec(receipt)[1], 'result.json'), 'utf8')).stages;
  // A completed review as AZPR saved it: the record says how its findings were produced.
  const savedReview = async id => JSON.parse(JSON.parse(await readFile(join(directories.state, 'opencode', 'azpr-v2', 'reviews', `${id}.json`), 'utf8')).body);
  // The report a review left in the session its receipt names.
  const reportOf = async receipt => {
    const [, id] = /\[AZPR ([a-f0-9]{8})\]/.exec(receipt), holder = /\nReport delivery: report queued to session=(ses_\w+)\.\n/.exec(receipt)?.[1];
    assert.ok(holder, receipt);
    return (await inbox(holder)).find(text => text.startsWith(`# AZPR ${id} — COMPLETE\n\n`)) ?? '';
  };
  const RECEIPT = /^\[AZPR [a-f0-9]{8}\] [A-Z_]+(?:;|\n|$)/;
  // What a review's receipt says of its status, in one text for every mode.
  const STATUS = '\nStatus: COMPLETE means at least one review session produced a usable result. A REPORTED finding was checked by its reviewer against the source and by the runtime for form and source only; nothing verified it separately. A finding that failed the runtime\'s checks, or that comes from an answer that was not usable, is NEEDS_INFO. Coverage says whether every changed file was reviewed, and with several passes how many files every pass reviewed. PARTIAL means no session produced a usable result. A review whose PR source moved while it ran says so at the top of its report and describes the commit it reviewed. None of these approves the PR.\n';
  // A review's receipt, found by its STARTED notice (which names the passes): a comment step it hands on may already have notices after it.
  const reviewReceipt = async (origin, name) => {
    const texts = await inbox(origin);
    const prefix = texts.findLast(text => text.includes(`] STARTED /${name} (`)).split(']')[0] + ']';
    return texts.find(text => text.startsWith(prefix) && RECEIPT.test(text));
  };
  // The comment step a COMPLETE review hands on: its own run's STARTED notice and receipt, or the notice that it was skipped.
  const commentStep = async (origin, receipt) => {
    const review = /\[AZPR ([a-f0-9]{8})\]/.exec(receipt)[1];
    const end = Date.now() + 120000;
    do {
      const texts = await inbox(origin);
      const later = texts.slice(texts.indexOf(receipt) + 1);
      const skipped = later.find(text => text.startsWith(`[AZPR ${review}] Automatic `));
      if (skipped) return { skipped };
      const started = later.find(text => /\] STARTED \/pr-comment /.test(text));
      const done = started && later.find(text => text.startsWith(started.split(']')[0] + ']') && RECEIPT.test(text));
      if (done) return { started, receipt: done };
      await new Promise(resolveLater => setTimeout(resolveLater, 50));
    } while (Date.now() < end);
    throw new Error('Fixture timed out waiting for the automatic comment step.');
  };
  // The private roles of settings with two review passes and one quick pass, both with a rating: one reviewer role
  // per entry of a mode's list, and none for /pr-deep, whose list is empty.
  const PRIVATE_ROLES = ['azpr-quick-comment-plan', 'azpr-quick-dedupe', 'azpr-quick-fix-check', 'azpr-quick-rating', 'azpr-quick-reviewer', 'azpr-review-comment-plan',
    'azpr-review-dedupe', 'azpr-review-fix-check', 'azpr-review-rating', 'azpr-review-reviewer', 'azpr-review-reviewerb'];
  const privateRoles = async () => (await rawApi('/api/agent')).data.map(agent => agent.name).filter(name => name.startsWith('azpr-')).sort();
  // One of AZPR's commands, sent to a session as an ordinary prompt: refused, with one notice there and no message.
  const refusedPrompt = async session => {
    const response = await fetch(`${url}/api/session/${session}/prompt`, { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json', 'x-opencode-directory': directories.work },
      body: JSON.stringify({ text: `/pr-check ${prUrl} ${MARKS.stray}` }), signal: AbortSignal.timeout(60000) });
    // OpenCode answers a prompt that a plugin's hook refused with a general error (2.4.1: HTTP 500, UnknownError,
    // "Check server logs"): the reason is in the notice AZPR leaves in the conversation.
    const text = await response.text();
    assert.equal(response.ok, false, `OpenCode did not refuse the prompt: ${response.status} ${text}`);
    await rawApi(`/api/experimental/session/${session}/wait`, {});
    const notices = await inbox(session);
    assert.ok(notices.length === 1 && notices[0].startsWith('[AZPR] /pr-check reached OpenCode as an ordinary prompt, not as a command, so AZPR stopped it: nothing ran and no model received it.'), JSON.stringify(notices));
    const messages = (await rawApi(`/api/session/${session}/context`)).data;
    assert.ok(Array.isArray(messages), `The conversation's messages were not answered as a list: ${JSON.stringify(messages)?.slice(0, 200)}`);
    assert.deepEqual(messages.filter(message => message.type === 'user').map(message => message.text), [], 'The refused prompt is no message of the conversation, so no later request holds it either.');
  };
  let nativeSetup;
  if (native) {
    const origin = (await rawApi('/api/session', { title: 'Native setup', location: { directory: directories.work } })).data.id;
    const invoke = async (name, text) => {
      await rawApi(`/api/session/${origin}/command`, { name, text, delivery: 'steer' });
      return (await rawApi(`/api/session/${origin}/inbox`)).data.at(-1)?.payload?.text ?? '';
    };
    assert.deepEqual(await privateRoles(), []);
    assert.match(await invoke('pr-check', prUrl), /SETUP REQUIRED/);
    // Before a first setup the review commands only say that AZPR is not ready, and one that reaches OpenCode
    // as an ordinary prompt (the terminal UI submitted it before it had loaded the commands) would give a model
    // the PR URL and the context all the same: AZPR refuses it without settings too, and says so there.
    await refusedPrompt(await newOrigin('Command sent as a prompt before setup'));
    assert.equal(requests.length, 0, 'No model was asked before a first setup, not even for a title.');
    assert.match(await invoke('pr-setup', '--help'), /--organization[\s\S]*--model[\s\S]*--pat-file/);
    // Without --pat-file, setup uses the default PAT file under XDG_CONFIG_HOME; --organization also takes a PR URL.
    const patFile = join(fixture, 'xdg-config', 'azpr', 'pat');
    assert.ok((await invoke('pr-setup', `--organization ${prUrl} --model fixture/fixture`))
      .startsWith(`[AZPR] No --pat-file was given, and the default PAT file ${patFile} could not be used (not found).`));
    await mkdir(dirname(patFile), { recursive: true, mode: 0o700 });
    await writeFile(patFile, FAKE_PAT, { mode: 0o600 });
    assert.match(await invoke('pr-setup', '--organization fixture --model fixture/missing'), /unavailable/);
    await assert.rejects(stat(externalSettings), { code: 'ENOENT' });
    const saved = await invoke('pr-setup', `--organization ${prUrl} --model fixture/fixture`);
    // A first setup is loaded at once: nothing was in use before it, so this is the one time the settings are read.
    assert.equal(saved, `[AZPR] SETTINGS SAVED\nSettings: ${externalSettings}\nOrganization: fixture; PAT file: ${patFile}\nAZPR has loaded them: run /pr-check <PR URL>. No model or Azure request was made.`);
    const initial = JSON.parse(await readFile(externalSettings, 'utf8'));
    assert.equal((await stat(externalSettings)).mode & 0o777, 0o600);
    // One model named for a first setup: two review passes and one quick pass of it, the first reviewer model
    // rating (rater: ""), and /pr-deep left off. The file is in this version's layout.
    assert.equal(initial.version, 3);
    assert.deepEqual(initial.models, { review: { reviewers: ['fixture/fixture', 'fixture/fixture'], rater: '' },
      quick: { reviewers: ['fixture/fixture'], rater: '' }, deep: { reviewers: [], rater: '' } });
    // The file names every setting from the start, those setup does not ask for at their defaults.
    assert.deepEqual([initial.terminalPanel, initial.afterReview, initial.workflow.shardFiles], ['auto', { quick: 'preview', review: 'preview', deep: 'preview' }, 25]);
    assert.equal(initial.azure.pat, '');
    assert.equal(initial.azure.patFile, patFile);
    // Without a restart the private roles are registered and the review commands are the real ones.
    for (let attempt = 0; attempt < 50 && !(await privateRoles()).length; attempt++) await new Promise(resolveReady => setTimeout(resolveReady, 100));
    assert.deepEqual(await privateRoles(), PRIVATE_ROLES, 'The first setup loaded the runtime with the roles of the lists it wrote.');
    assert.ok((await rawApi('/api/command')).data.filter(command => command.name.startsWith('pr-')).every(command => !/not ready here/.test(command.description ?? '')));
    assert.match(await invoke('pr-review', '--help'), /^\[AZPR\] \/pr-review <Azure DevOps PR URL>/, 'The review command itself answers.');
    assert.equal(requests.length, 0);
    assert.equal(azure.state.calls.length, 0);
    // A review with exactly what setup wrote, without a restart: two passes of one model, which nothing tells
    // apart by its model ID. Both report the same finding in the same words, so the runtime removes the exact
    // duplicate and no duplicate check is asked; the first reviewer model rates; and the default comment step
    // follows, a preview that posts nothing.
    const firstOrigin = await newOrigin('First review');
    await api(`/api/session/${firstOrigin}/command`, { name: 'pr-review', text: prUrl, delivery: 'steer' });
    const firstReceipt = await reviewReceipt(firstOrigin, 'pr-review');
    const firstReview = /\[AZPR ([a-f0-9]{8})\]/.exec(firstReceipt)[1];
    assert.ok((await inbox(firstOrigin)).includes(`[AZPR ${firstReview}] STARTED /pr-review (2 passes: fixture/fixture, fixture/fixture). Work continues in this OpenCode process; the result will return to this conversation. After a COMPLETE review it previews the comments automatically (afterReview.review: preview); nothing is posted. Stop with /pr-stop ${firstReview}.`),
      'The start notice names the passes and the comment step that follows.');
    assert.match(firstReceipt, COMPLETE_TWO_PASSES, firstReceipt);
    assert.match(firstReceipt, /^- azpr-review-reviewer \[reviewer 1 of 2\]: COMPLETE; session=ses_\w+; model=fixture\/fixture$/m, firstReceipt);
    assert.match(firstReceipt, /^- azpr-review-reviewerb \[reviewer 2 of 2\]: COMPLETE; session=ses_\w+; model=fixture\/fixture$/m, firstReceipt);
    assert.match(firstReceipt, /^- azpr-review-rating: COMPLETE; session=ses_\w+; model=fixture\/fixture$/m, firstReceipt);
    assert.doesNotMatch(firstReceipt, /azpr-review-dedupe|Repair notice|Retry notice/, 'Identical records need no duplicate check.');
    assert.ok(firstReceipt.includes(STATUS), firstReceipt);
    assert.match(firstReceipt, /\n\*\*Automatic preview\*\* \(`afterReview\.review: preview`\): AZPR now plans a comment preview as a separate command with its own receipt; nothing is posted\./, firstReceipt);
    const firstPreview = await commentStep(firstOrigin, firstReceipt);
    assert.match(firstPreview.started ?? '', new RegExp(`STARTED /pr-comment \\(automatic preview after review ${firstReview} completed; afterReview\\.review: preview\\)`), JSON.stringify(firstPreview));
    assert.match(firstPreview.receipt, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] PREVIEW; source review=${firstReview}\\nActed on review ${firstReview} \\(/pr-review\\) of PR #123 in project/repository\\.\\nStarted automatically after review ${firstReview} completed \\(afterReview\\.review: preview\\)\\.\\n`), firstPreview.receipt);
    assert.match(firstPreview.receipt, /\nInline comments prepared: 1\n/, firstPreview.receipt);
    // The level is the rating's (the reviewers said medium), and the comment says how the review was made, in the settings' language.
    assert.match(firstPreview.receipt, /\n🔴 high: [^\n]+\n\n\*\*📝 Summary\*\*/, firstPreview.receipt);
    assert.ok(firstPreview.receipt.includes('\n🤖 AI-generated review; not human review or approval. Review method: findings checked by their reviewer against the source, no separate verification. Models: `fixture/fixture`\n'), firstPreview.receipt);
    assert.equal(azure.callsTo('createThread').length, 0, 'A preview posts nothing.');
    // Every request ran in a private session of its own, on the one model: two reviewer sessions (a file read and
    // the answer each), one rating request, then comment planning.
    assert.ok(requests.every(request => request.model === 'fixture' && request.sessionID !== firstOrigin && request.sessionID !== origin), JSON.stringify(requests.map(request => [request.model, request.kind])));
    const firstKinds = kind => requests.filter(request => request.kind === kind);
    assert.deepEqual([firstKinds('review').length, new Set(firstKinds('review').map(request => request.sessionID)).size, firstKinds('duplicates').length, firstKinds('rating').length, firstKinds('plan').length > 0],
      [4, 2, 0, 1, true], JSON.stringify(requests.map(request => [request.kind, request.sessionID])));
    assert.deepEqual([...firstKinds('rating')[0].tools].sort(), REPOSITORY_TOOLS, 'The rating session is offered AZPR\'s tools for the PR\'s repository alone.');
    // The saved record says how the findings were produced: the two passes, no duplicate check (the two records
    // were identical, which the runtime settles itself) and the rating by the first reviewer model.
    const firstRecord = await savedReview(firstReview);
    assert.equal(firstRecord.verification, 'none');
    assert.deepEqual(firstRecord.method, { kind: 'reviewers', version: 1, requested: ['fixture/fixture', 'fixture/fixture'],
      passes: [{ pass: 1, model: 'fixture/fixture', sessions: 1, failed: 0 }, { pass: 2, model: 'fixture/fixture', sessions: 1, failed: 0 }],
      duplicateCheck: { groups: 0, failed: 0, merged: 0, refused: 0 },
      rating: { state: 'first', model: 'fixture/fixture', basis: 'source', sessions: 1, failed: 0, rated: 1, kept: 0 } });
    assert.deepEqual(firstRecord.final.dispositions.map(row => [row.id, row.status, row.mergedInto ?? null, row.sessions, row.reason]),
      [['F-1', 'REPORTED', null, ['1/1 pass 1', '1/1 pass 2'], 'Reported by its reviewer, which checked it against the source it read; it passed the runtime\'s format and source checks. No separate verification ran.'],
        ['F-2', 'MERGED', 'F-1', ['1/1 pass 2'], 'Identical in every field to F-1. [Runtime: exact duplicate.]']]);
    assert.deepEqual([firstRecord.final.dispositions[0].reviewerSeverity, firstRecord.final.dispositions[0].ratedSeverity, firstRecord.final.dispositions[0].finding.severity], ['medium', 'high', 'high']);
    const requestsAfterFirst = requests.length;
    // The copy OpenCode installed (under its package cache) holds no settings.
    const installedCopies = (await readdir(directories.cache, { recursive: true }))
      .filter(path => path.includes('node_modules') && path.endsWith(join('src', 'setup.mjs')))
      .map(path => join(directories.cache, dirname(dirname(path))));
    assert.ok(installedCopies.length > 0, 'OpenCode installed the AZPR package under its cache.');
    for (const copy of [packageDirectory, ...installedCopies]) await assert.rejects(stat(join(copy, 'src', 'settings.json')), { code: 'ENOENT' });
    // Use the workflow fixture's models (one per review pass, a rater of its own) and diagnostics after
    // proving that setup saves the one selected model as the lists of each mode and no secret.
    await stopHost();
    assert.equal(requests.length, requestsAfterFirst, 'Nothing asked a model after the first review and its preview.');
    settings.azure = { ...settings.azure, pat: '', patFile };
    await mkdir(dirname(selectedSettings), { mode: 0o700 });
    await writeFile(selectedSettings, JSON.stringify(settings, null, 2), { mode: 0o600 });
    await rm(externalSettings);
    const config = JSON.parse(await readFile(join(directories.config, 'opencode.json'), 'utf8'));
    config.plugins = config.plugins.map(plugin => plugin === nativePackage ? { package: nativePackage, options: { settingsFile: selectedSettings } } : plugin);
    await writeFile(join(directories.config, 'opencode.json'), JSON.stringify(config, null, 2));
    await startWatchdog();
    url = await startHost();
    await waitForCommands();
    nativeSetup = `${publishedPackage ? `CLI plugin add ${publishedPackage}` : 'npm pack plus CLI plugin add from an isolated Git commit'}; missing config blocks reviews, and a command sent as an ordinary prompt is refused before setup too; setup validates model and private PAT file without network calls and is loaded without a restart, uses the default XDG PAT file and takes the organization from a PR URL; it writes the model as two review passes and one quick pass, and a review with exactly those settings completes (identical findings of the two passes removed by the runtime, rating by the same model, the default preview after it); default XDG and explicit options.settingsFile both work; external mode-600 settings survive restart; installed package holds no settings or PAT`;
  }
  await waitForMcp();
  assert.deepEqual(await privateRoles(), PRIVATE_ROLES, 'One reviewer role per entry of a mode\'s list, the check of an earlier review\'s findings, the duplicate check, the rating and comment planning; none for /pr-deep, which is off.');
  const results = nativeSetup ? { nativeSetup } : {};

  // 1. Deterministic source check: no model request.
  const checkOrigin = await newOrigin('Check');
  const beforeCheck = requests.length;
  await api(`/api/session/${checkOrigin}/command`, { name: 'pr-check', text: prUrl, delivery: 'steer' });
  const check = await latest(checkOrigin);
  assert.match(check, /\] READY/, check);
  assert.equal(requests.length, beforeCheck, '/pr-check must not call a model.');
  assert.ok(check.includes(`| AZPR | ok | Running ${native ? nativePackage : 'a local source installation'}`), check);
  // What each mode runs with: its passes in order and the model that rates; a mode without a model is off.
  for (const row of ['| Review models | ok | 2 passes: fixture/first, fixture/second; severity rating by fixture/rater. |',
    '| Deep models | ok | Not set: /pr-deep stays off until models.deep.reviewers names at least one model (stronger models than models.review.reviewers, or more passes). |',
    '| Quick models | ok | 1 pass: fixture/quick; severity rating by fixture/quick (the first reviewer model). |']) assert.ok(check.includes(`\n${row}\n`), check);
  assert.ok(check.includes('\n\nModels checked: reviewers[0], reviewers[1], rater (profile review). Also checked for /pr-quick: reviewers[0] (profile quick).\n'), check);
  results.check = 'READY without model requests; names the running installation and the models of each mode';
  // 1b. A mode whose list names no model is off: its command is refused at once, with the reason, and starts
  //     nothing: no notice, no session, no model or Azure DevOps request.
  const offOrigin = await newOrigin('Deep is off');
  const sessionsBeforeOff = new Set((await rawApi('/api/session')).data.map(session => session.id));
  assert.ok(sessionsBeforeOff.has(offOrigin), 'The session list shows a session created a moment ago.');
  const callsBeforeOff = azure.state.calls.length;
  const refusal = await fetch(`${url}/api/session/${offOrigin}/command`, { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json', 'x-opencode-directory': directories.work },
    body: JSON.stringify({ name: 'pr-deep', text: prUrl, delivery: 'steer' }), signal: AbortSignal.timeout(60000) });
  const refusalText = await refusal.text();
  // OpenCode answers a command that throws with its error (2.3.0 to the tested version: `CommandExecutionError`, which
  // OpenCode's protocol answers with HTTP 500; the step checks the error and that the answer is no success).
  assert.equal(refusal.ok, false, refusalText);
  assert.deepEqual(JSON.parse(refusalText), { _tag: 'CommandExecutionError', command: 'pr-deep',
    message: '[AZPR] /pr-deep is off: models.deep.reviewers names no model. Name at least one with /pr-setup or in the settings file (stronger than those of models.review, or more passes), then restart the OpenCode service (opencode service restart). No fallback to the models of another mode.' }, `${refusal.status} ${refusalText}`);
  assert.deepEqual(await inbox(offOrigin), [], 'A refused command leaves no notice.');
  assert.deepEqual((await rawApi('/api/session')).data.map(session => session.id).filter(id => !sessionsBeforeOff.has(id)), [], 'A refused command starts no session.');
  assert.equal(requests.length, beforeCheck, 'A refused command asks no model.');
  assert.equal(azure.state.calls.length, callsBeforeOff, 'A refused command makes no Azure DevOps request.');
  results.modeOff = '/pr-deep without reviewer models is refused with the reason; no notice, session, model or Azure DevOps request';
  // A conversation nobody named: its first command with a PR names it after that PR, since an AZPR command never
  // makes the conversation's own model run, which is what names a conversation otherwise. One that has a name keeps it.
  const unnamed = (await api('/api/session', { location: { directory: directories.work } })).data.id;
  assert.ok(!(await rawApi(`/api/session/${unnamed}`)).data.title, 'OpenCode leaves a new conversation without a title.');
  await api(`/api/session/${unnamed}/command`, { name: 'pr-check', text: prUrl, delivery: 'steer' });
  const unnamedCheck = await latest(unnamed);
  assert.match(unnamedCheck, /\] READY/);
  let named;
  for (const end = Date.now() + 10000; !(named = (await rawApi(`/api/session/${unnamed}`)).data.title) && Date.now() < end;) await new Promise(resolveWait => setTimeout(resolveWait, 100));
  assert.equal(named, 'AZPR: PR #123 (repository)');
  assert.equal((await rawApi(`/api/session/${checkOrigin}`)).data.title, 'Check', 'A conversation that has a name keeps it.');
  assert.equal(requests.length, beforeCheck, 'Naming a conversation asks no model.');
  // OpenCode has no rename that applies only to an unnamed conversation, so AZPR watches the renames the host
  // reports and lets a name that anyone else gave stand. That depends on this host reporting them to a plugin:
  // the run's debug record says that AZPR's own rename came back in the feed, and that a named one was left alone.
  const nameRecord = async receipt => {
    const directory = /Private debug directory: ([^\n]+)/.exec(receipt)?.[1];
    assert.ok(directory, 'The check\'s receipt names its debug directory.');
    for (const end = Date.now() + 10000; Date.now() < end;) {
      try { return JSON.parse(await readFile(join(directory, 'conversation-name.json'), 'utf8')); } catch { await new Promise(resolveWait => setTimeout(resolveWait, 100)); }
    }
    return undefined;
  };
  assert.deepEqual(await nameRecord(unnamedCheck), { outcome: 'named', title: 'AZPR: PR #123 (repository)' }, 'The host reported AZPR\'s rename of the conversation.');
  assert.deepEqual(await nameRecord(check), { outcome: 'kept' });
  results.title = 'an unnamed conversation is named after the PR, and the host reports the rename; a named one keeps its name';
  if (native && !publishedPackage) {
    // A second AZPR entry (the same package without its commit): OpenCode runs the first and lists the second as a duplicate.
    const configPath = join(directories.config, 'opencode.json');
    const original = await readFile(configPath, 'utf8');
    const second = `git+file://${packageDirectory}`;
    await writeFile(configPath, JSON.stringify({ ...JSON.parse(original), plugins: [...JSON.parse(original).plugins, second] }, null, 2));
    await stopHost();
    url = await startHost();
    await waitForCommands();
    let duplicate;
    for (const end = Date.now() + 60000; !(duplicate = (await rawApi('/api/plugin')).data.find(plugin => plugin.source?.target === second))?.state?.error;) {
      if (Date.now() > end) throw new Error(`Fixture second AZPR entry was not listed: ${JSON.stringify(duplicate)}`);
      await new Promise(resolveWait => setTimeout(resolveWait, 250));
    }
    assert.equal(duplicate.state.status, 'failed');
    assert.match(duplicate.state.error, /Duplicate plugin ID: azpr/);
    const duplicateOrigin = await newOrigin('Duplicate entry');
    await api(`/api/session/${duplicateOrigin}/command`, { name: 'pr-check', text: prUrl, delivery: 'steer' });
    const warned = await latest(duplicateOrigin);
    assert.match(warned, /\] READY/, warned);
    // /pr-check cuts a row's text at 300 characters, and the package's path is as long as this checkout's: compare what the row can hold.
    assert.ok(warned.includes(`| AZPR | WARNING | ${`Another AZPR entry is configured but not running; keep one (see Upgrading in the README). Running ${nativePackage}; not running: git+file://`.slice(0, 300)}`), warned);
    await writeFile(configPath, original);
    await stopHost();
    url = await startHost();
    await waitForCommands();
    results.duplicateEntry = 'a second AZPR entry stays unloaded (Duplicate plugin ID) and /pr-check warns';
  }

  // 2. Full review: two passes with a model each, the duplicate check with a correction turn, the severity
  //    rating, and hidden shell.
  const reviewOrigin = await newOrigin('Review');
  const beforeReview = requests.length, callsBeforeReview = azure.state.calls.length;
  raterAsks = true;
  await api(`/api/session/${reviewOrigin}/command`, { name: 'pr-review', text: `${prUrl} 重點檢查狀態處理`, delivery: 'steer' });
  const receipt = await latest(reviewOrigin);
  raterAsks = false;
  assert.match(receipt, COMPLETE_TWO_PASSES, receipt);
  const reviewID = /\[AZPR ([a-f0-9]{8})\]/.exec(receipt)[1];
  // One line per stage: the two passes (in the order their sessions were created), then the duplicate check,
  // which runs with the first reviewer model and needed one correction turn, then the rating on its own model.
  assert.match(receipt, /^- azpr-review-reviewer \[reviewer 1 of 2\]: COMPLETE; session=ses_\w+; model=fixture\/first; observed-tool-errors=2$/m, receipt);
  assert.match(receipt, /^- azpr-review-reviewerb \[reviewer 2 of 2\]: COMPLETE; session=ses_\w+; model=fixture\/second$/m, receipt);
  assert.match(receipt, /\n- azpr-review-dedupe: COMPLETE; session=ses_\w+; model=fixture\/first; repair-turns=1\n- azpr-review-rating: COMPLETE; session=ses_\w+; model=fixture\/rater; blocked-native-tools=3\n\nRepair notice: some answers did not meet the output contract and the same session was asked to correct them\./, receipt);
  assert.equal(receipt.match(/repair-turns=/g).length, 1, 'Only the duplicate check needed a correction turn.');
  assert.doesNotMatch(receipt, /attempt=2|Retry notice|follow-up=/, receipt);
  assert.ok(receipt.includes(STATUS), receipt);
  const notices = await inbox(reviewOrigin);
  assert.ok(notices.includes(`[AZPR ${reviewID}] STARTED /pr-review (2 passes: fixture/first, fixture/second). Work continues in this OpenCode process; the result will return to this conversation. Stop with /pr-stop ${reviewID}.`), 'The start notice names the passes and their models.');
  assert.ok(notices.some(text => /PROGRESS — PR #123 at bbbbbbbbbb: 2 changed file/.test(text)), 'Progress notices reach the conversation.');
  for (const message of ['Review: 2 session(s), 2 independent reviewers for the changed files; no separate verification follows.',
    'Duplicate check: 1 group(s) of findings from more than one reviewer session, in 1 file(s).', 'Duplicate check finished: 1 finding(s) merged into another session\'s finding.',
    'Severity rating: 1 finding(s) in 1 session(s).', 'Review finished: 1 reported finding(s), 0 need more information; 2/2 file(s) reviewed, 2/2 by every reviewer.']) {
    assert.ok(notices.includes(`[AZPR ${reviewID}] PROGRESS — ${message}`), message);
  }
  // What the provider was asked during the review, by the stage each request belongs to and by model.
  const during = requests.slice(beforeReview);
  const reviewRequests = during.filter(request => request.kind === 'review'), duplicateRequests = during.filter(request => request.kind === 'duplicates');
  assert.deepEqual([...new Set(during.map(request => `${request.kind} ${request.model}`))].sort(), ['duplicates first', 'rating rater', 'review first', 'review second'],
    'The passes run with their own models, the duplicate check with the first reviewer model and the rating with the rater.');
  assert.equal(new Set(reviewRequests.map(request => request.sessionID)).size, 2, 'One reviewer session per pass of the one shard.');
  // Reviewers and the duplicate check have AZPR's tools; nothing else that could act or leave the project.
  const toolRequests = [...reviewRequests, ...duplicateRequests];
  assert.equal(toolRequests.length, 9, 'Two passes (four and three requests) and the duplicate check with its correction turn.');
  // Exactly the allowlist: whatever tool a host adds (generate_video in OpenCode 2.4.0, the next one later) stays out
  // without being named here.
  const PRIVATE_TOOLS = ['azpr_find_files', 'azpr_list_files', 'azpr_pr_threads', 'azpr_read_diff', 'azpr_read_file', 'azpr_search_code', 'glob', 'grep', 'read'];
  for (const request of toolRequests) assert.deepEqual([...request.tools].sort(), PRIVATE_TOOLS, 'A private reviewer is offered exactly its allowlist.');
  assert.ok(azure.callsTo('items').some(call => call.query['versionDescriptor.version'] === 'b'.repeat(40)), 'A reviewer read HEAD through azpr_read_file.');
  assert.ok(reviewRequests.some(request => request.model === 'second' && /^2 match\(es\) for "second line of" in 2 file\(s\)[\s\S]*\/src\/fixture\.js:2: second line of \/src\/fixture\.js/.test(request.lastTool)),
    'A reviewer searched file contents at HEAD through azpr_search_code.');
  assert.equal(azure.state.calls.slice(callsBeforeReview).filter(call => call.route === 'items' && call.query.$format === 'zip').length, 1, 'Content search reads one repository archive per run and commit.');
  const afterGrep = count => reviewRequests.find(request => request.model === 'first' && request.toolResults === count)?.lastTool ?? '';
  // Depending on the host, OpenCode reports that the path does not exist (2.0.32 did) or asks, which AZPR refuses with guidance.
  assert.match(afterGrep(2), /outside the local OpenCode project|Search path does not exist: \/scale_lab/, 'A native grep on a repository path gets an answer instead of waiting for approval.');
  assert.match(afterGrep(3), /outside the local OpenCode project/, 'A native grep of AZPR\'s saved reviews, outside the project, is refused with guidance instead of waiting for approval.');
  assert.equal((await api('/api/permission/request')).data?.length ?? 0, 0, 'No private session waits for an approval.');
  // The duplicate check: one session, asked about the two findings the passes reported in one file. Its first
  // answer named no finding that stays, so the same session was asked to correct it.
  assert.equal(new Set(duplicateRequests.map(request => request.sessionID)).size, 1, 'The correction turn stays in the duplicate check\'s session.');
  assert.equal(duplicateRequests.length, 2, 'The duplicate check\'s answer and its correction.');
  assert.ok(/"kind":"duplicates","file":"\/src\/fixture\.js","side":"head","findingIds":\["F-1","F-2"\]/.test(duplicateRequests[0].first) && /"session":"1\/1 pass 1"/.test(duplicateRequests[0].first) && /"session":"1\/1 pass 2"/.test(duplicateRequests[0].first),
    'The duplicate check gets the findings of one file with the session that reported each.');
  assert.ok(!duplicateRequests[0].last.startsWith('AZPR runtime'));
  assert.ok(duplicateRequests[1].last.startsWith('AZPR runtime: your duplicate check needs correction.\n- F-1: the merges form a cycle; keep one of these findings and merge the others into it.\n- F-2: the merges form a cycle;'), duplicateRequests[1].last);
  // The severity rating: one session on its own model, with AZPR's tools for the PR's repository and no level in its
  // input. It read the finding's file at the reviewed commit; what it was not offered it did not get either.
  const ratingRequests = during.filter(request => request.model === 'rater');
  assert.deepEqual([ratingRequests.length, new Set(ratingRequests.map(request => request.sessionID)).size], [RATER_CALLS.length + 1, 1], 'One rating session for the finding that is still reported: a request per call, and its answer.');
  for (const request of ratingRequests) assert.deepEqual([...request.tools].sort(), REPOSITORY_TOOLS, 'A rating session is offered AZPR\'s tools for the PR\'s repository alone.');
  const rated = RATER_CALLS.map((_, index) => ratingRequests.find(request => request.toolResults === index + 1).lastTool);
  assert.match(rated[0], /^\/src\/fixture\.js at HEAD \(PR source\) b{12} — lines 1-2 of 2\.\n[^\n]*\n\n1 \| fixture code\n/, 'The rating read the file as it is at the reviewed commit.');
  for (const [index, [name]] of RATER_CALLS.entries()) if (index) assert.match(rated[index], new RegExp(`${name} is not available to this private reviewer`), `${name}: ${rated[index]}`);
  assert.ok(!/"severity"/.test(ratingRequests[0].first) && /"kind":"rating"/.test(ratingRequests[0].first), 'The rating input carries finding text without a level.');
  assert.ok(/"findingIds":\["F-1"\]/.test(ratingRequests[0].first) && !/prUrl|userContext|"snapshot"|pass 1|pass 2/.test(ratingRequests[0].first), 'The rating input names the one finding, and neither the PR nor where the finding came from.');
  const reviewCalls = azure.state.calls.slice(callsBeforeReview);
  assert.ok(reviewCalls.filter(call => call.route === 'changes').length >= 1, 'The runtime reads the change list itself.');
  assert.ok(reviewCalls.filter(call => call.route === 'pr').length >= 2, 'The runtime reads the PR for the snapshot and rechecks its versions when the review ends.');
  assert.ok(azure.state.calls.every(call => call.query['api-version'] === '7.1'), 'Every REST call pins api-version 7.1.');
  const saved = await readdir(join(directories.state, 'opencode', 'azpr-v2', 'reviews'));
  assert.ok(saved.includes(`${reviewID}.json`), 'Completed reviews are persisted.');
  // The saved record says how the findings were produced, which every later reader of the review goes by: no
  // separate verification, the two passes, one duplicate check that merged one finding, and one rating.
  const record = await savedReview(reviewID);
  assert.equal(record.verification, 'none');
  assert.deepEqual(record.method, { kind: 'reviewers', version: 1, requested: ['fixture/first', 'fixture/second'],
    passes: [{ pass: 1, model: 'fixture/first', sessions: 1, failed: 0 }, { pass: 2, model: 'fixture/second', sessions: 1, failed: 0 }],
    duplicateCheck: { groups: 1, failed: 0, merged: 1, refused: 0 },
    rating: { state: 'named', model: 'fixture/rater', basis: 'source', sessions: 1, failed: 0, rated: 1, kept: 0 } });
  // The finding of the first pass stays and stands for both sessions; the second pass's is merged into it. The
  // rating raised the level, and the record keeps the one each reviewer gave.
  assert.deepEqual(record.final.dispositions.map(row => [row.id, row.status, row.mergedInto ?? null, row.sessions]),
    [['F-1', 'REPORTED', null, ['1/1 pass 1', '1/1 pass 2']], ['F-2', 'MERGED', 'F-1', ['1/1 pass 2']]]);
  const [kept, merged] = record.final.dispositions;
  assert.deepEqual([kept.finding.summary, kept.finding.severity, kept.reviewerSeverity, kept.ratedSeverity, kept.alsoReported], ['缺少防護會遺失狀態', 'high', 'medium', 'high', [{ id: 'F-2', sessions: ['1/1 pass 2'], severity: 'medium' }]]);
  assert.deepEqual([merged.mergedFinding.summary, merged.reason], ['少了防護，狀態會遺失', '相同根因與修正。 [Runtime: merged by the duplicate check of independent reviewer sessions.]']);
  // The report in the review session: no separate verification, the coverage with both numbers, the level in
  // effect next to the reviewer's own, and what the duplicate check merged. (Its sentences about the method are
  // written from the record's `method`, which is compared above; the unit tests hold their wording.)
  const report = await reportOf(receipt);
  assert.ok(report.includes('\n\n**每則回報的發現僅由提出它的審查者依原始碼查證。**\n\n**覆蓋範圍:** 完整 — 已審查 2/2 個變更檔, 2/2 個在全部 2 次審查中皆已審查\n\n## PR Review Summary\n\n'), report);
  assert.ok(report.includes('\n\n### F-1 — 缺少防護會遺失狀態 (high; 審查者: medium)\n\n'), report);
  assert.ok(report.includes('\n- **F-2 — MERGED → F-1:** 相同根因與修正。 [Runtime: merged by the duplicate check of independent reviewer sessions.]'), report);
  const reviewStages = await stageRecords(receipt);
  assert.deepEqual([reviewStages.slice(0, 2).map(stage => stage.role).sort(), ...reviewStages.slice(2).map(stage => stage.role)], [['azpr-review-reviewer', 'azpr-review-reviewerb'], 'azpr-review-dedupe', 'azpr-review-rating'],
    'Four sessions: the two passes, the duplicate check and the rating.');
  assert.ok(reviewStages.every(stage => stage.tokens?.requests?.length === stage.modelRequests && stage.tokens.input >= stage.modelRequests),
    'Debug stage records keep the token usage the host reported for every model request.');
  assert.deepEqual(reviewStages.map(stage => [stage.role, stage.modelRequests]).sort(), [['azpr-review-dedupe', 2], ['azpr-review-rating', RATER_CALLS.length + 1], ['azpr-review-reviewer', 4], ['azpr-review-reviewerb', 3]]);
  assert.ok(reviewStages.filter(stage => stage.stage.startsWith('reviewer')).every(stage => stage.sessionReads >= 1), 'The runtime recorded what each reviewer session read: a finding counts only at a file its own session read.');
  assert.deepEqual(reviewStages.find(stage => stage.role === 'azpr-review-dedupe').repairs.map(repair => repair.issues.length), [2], 'One correction turn, for the two merges that named no finding that stays.');
  // What OpenCode collects for the place a conversation is in was left out of every stage's requests, the rating's
  // too. This rests on a field the host marks as experimental (the sources of a
  // request's instructions part): a host that changes it leaves the requests as they were, and each stage's record
  // then counts the requests that could not be told apart.
  for (const stage of reviewStages) {
    assert.ok(stage.requestObservations.placeInstructions?.includes('core/instructions'), `The record of ${stage.role} names the instruction files among what its requests were sent without: ${JSON.stringify(stage.requestObservations)}`);
    assert.equal(stage.requestObservations.placeInstructionsNotToldApart, undefined, `Every request of ${stage.role} could be told apart: ${JSON.stringify(stage.requestObservations)}`);
    // Before every request of a private session its messages are read, and the request is the turn's only while
    // no idle marker follows the turn's prompt: every request here was looked at so and found to be its turn's
    // (the prompt is among the session's messages by then, known by the nonce it was sent with, and the marker
    // comes when the execution has ended), and none was refused. What a reviewer's own tool calls read is
    // credited by the assistant message that asked for each call, which OpenCode names to the tool: the check of
    // `sessionReads` above holds that.
    assert.deepEqual([stage.requestObservations.turnChecks, stage.requestObservations.refusedOutsideTurn], [stage.requestObservations.authorizedPrimary, undefined], JSON.stringify(stage.requestObservations));
  }
  results.placeInstructions = `left out of every private request (${[...new Set(reviewStages.flatMap(stage => stage.requestObservations.placeInstructions))].sort().join(', ')}); an ordinary conversation keeps them`;
  // The private sessions are sessions of their own: OpenCode 2.3.0 and later hand every answer of a child session to
  // its parent and wake the parent's own model with it. The conversation's model was asked nothing while the review
  // ran, and each session is placed where the conversation is and names its run, role and conversation.
  assert.ok(during.every(request => request.sessionID !== reviewOrigin && request.model !== 'fixture'), "The conversation's own model received no request during the review.");
  const conversation = (await api(`/api/session/${reviewOrigin}`)).data;
  for (const stage of reviewStages) {
    const session = (await api(`/api/session/${stage.sessionID}`)).data;
    assert.equal(session.parentID ?? null, null, 'A private session has no parent.');
    assert.equal(session.location.directory, conversation.location.directory, "A private session is created at the conversation's location.");
    assert.deepEqual(session.metadata, { azpr: { run: reviewID, role: stage.role, conversation: reviewOrigin } }, 'A private session names its run, role and conversation.');
  }
  results.privateSessions = `${reviewStages.length} private sessions of their own (no parent, the conversation's location, AZPR metadata); the conversation's model received no request during the review`;
  results.review = 'COMPLETE with two passes on two models, the duplicate check merging their finding after a correction turn, the rating on its own model with the PR\'s repository to read and nothing else, hidden shell and a persisted review that states its method';

  // 3. Preview, then publication, then a restart and an idempotent re-run.
  const beforePreview = requests.length;
  await api(`/api/session/${reviewOrigin}/command`, { name: 'pr-comment', text: '', delivery: 'steer' });
  const preview = await latest(reviewOrigin);
  assert.match(preview, /\] PREVIEW/, preview);
  // The first reviewer model plans the comments. The summary and the comment say how the review was made and name
  // the models of its stages, and the comment's level is the rating's.
  assert.deepEqual([...new Set(requests.slice(beforePreview).map(request => `${request.kind} ${request.model}`))], ['plan first'], 'The first reviewer model planned the comments.');
  const disclosure = 'AI 審查，非人工審查或核准。審查方式：發現由審查者依原始碼自行查證，沒有另外的驗證。模型： `fixture/first`, `fixture/second`, `fixture/rater`';
  // Before what would be posted the preview says whether the PR can be wrapped up, as the review's receipt did.
  const wrapUpNote = 'cannot be wrapped up yet; round 1; commit ' + (await savedReview(reviewID)).snapshot.head.slice(0, 12) + '. In the way: 1 high (F-1). Not in the way: nothing.';
  assert.ok(receipt.includes(`\nWrap-up notice: ${wrapUpNote} Fix what is in the way and push, then run /pr-review --since in this conversation. A finding you will not fix can be left out`), receipt);
  assert.ok(preview.includes(`\n<azpr_comment_data>\nWrap-up note: ${wrapUpNote}\n\n🤖 ${disclosure}\n\n## PR Review Summary\n\n`), preview);
  assert.ok(preview.includes('\n\nInline comments prepared: 1\n\n### F-1 — `/src/fixture.js:1-1`\n\n🔴 high: 缺少防護會遺失狀態\n\n'), preview);
  assert.ok(preview.includes(`\n\n---\n${disclosure}\n\n<!-- azpr-comment:`), preview);
  assert.equal(azure.state.threads.length, 0);
  await api(`/api/session/${reviewOrigin}/command`, { name: 'pr-comment', text: `${reviewID} --publish`, delivery: 'steer' });
  const posted = await latest(reviewOrigin);
  assert.match(posted, /\] POSTED/, posted);
  const created = azure.state.threads;
  assert.equal(created.length, 2, 'One summary and one inline comment.');
  assert.ok(created.every(thread => /<!-- azpr-comment:[a-f0-9]{32} -->$/.test(thread.comments[0].content)));
  assert.ok(created.some(thread => thread.threadContext?.filePath === '/src/fixture.js'));
  assert.ok(created.every(thread => !/wrapped up|Wrap-up/.test(thread.comments[0].content)), 'Nothing of wrapping the PR up is posted.');
  await stopHost();
  url = await startHost();
  await waitForCommands();
  await waitForMcp();
  const beforeRepublish = requests.length;
  const writesBefore = azure.callsTo('createThread').length;
  await api(`/api/session/${reviewOrigin}/command`, { name: 'pr-comment', text: '--publish', delivery: 'steer' });
  const republished = await latest(reviewOrigin);
  assert.match(republished, /\] POSTED/, republished);
  assert.match(republished, /ALREADY_PRESENT/);
  assert.equal(azure.callsTo('createThread').length, writesBefore, 'No duplicate comments after a restart.');
  assert.equal(requests.length, beforeRepublish, 'Re-publishing a saved plan needs no model.');
  // Someone deletes the inline comment: as in Azure DevOps the thread stays listed, flagged deleted, without content.
  Object.assign(created.find(thread => thread.threadContext), { isDeleted: true, comments: [{ id: 1, isDeleted: true, commentType: 'text' }] });
  await api(`/api/session/${reviewOrigin}/command`, { name: 'pr-comment', text: '--publish', delivery: 'steer' });
  const afterDelete = await latest(reviewOrigin);
  assert.match(afterDelete, /\] POSTED/, afterDelete);
  assert.match(afterDelete, /\(`\/src\/fixture\.js:\d+`\): DELETED; thread=\d+/, afterDelete);
  assert.equal(azure.callsTo('createThread').length, writesBefore, 'A comment deleted on the PR is not posted again.');
  results.comments = 'PREVIEW, POSTED, restart, re-run ALREADY_PRESENT without duplicates, a deleted comment DELETED and not posted again';

  // 3b. Quick review: one pass, so one reviewer session and no duplicate check; its model also rates
  //     (rater: ""), in a session of its own. The comment preview names the method.
  const quickOrigin = await newOrigin('Quick');
  const beforeQuick = requests.length;
  await api(`/api/session/${quickOrigin}/command`, { name: 'pr-quick', text: prUrl, delivery: 'steer' });
  const quickReceipt = await latest(quickOrigin);
  const quickID = /\[AZPR ([a-f0-9]{8})\]/.exec(quickReceipt)[1];
  assert.match(quickReceipt, new RegExp(`^\\[AZPR ${quickID}\\] COMPLETE; coverage complete; verification none\\n- azpr-quick-reviewer: COMPLETE; session=ses_\\w+; model=fixture/quick\\n- azpr-quick-rating: COMPLETE; session=ses_\\w+; model=fixture/quick\\n\\n`), quickReceipt);
  assert.ok(quickReceipt.includes(STATUS), 'Every mode\'s receipt says the same of its status.');
  assert.ok((await inbox(quickOrigin)).includes(`[AZPR ${quickID}] STARTED /pr-quick (1 pass: fixture/quick). Work continues in this OpenCode process; the result will return to this conversation. Stop with /pr-stop ${quickID}.`), 'The start notice names the one pass.');
  const quickRequests = requests.slice(beforeQuick);
  assert.deepEqual(quickRequests.map(request => request.kind), ['review', 'review', 'rating'], 'The reviewer\'s file read and answer, then one rating request.');
  assert.equal(new Set(quickRequests.filter(request => request.kind === 'review').map(request => request.sessionID)).size, 1, 'One reviewer session for the one shard.');
  assert.ok(quickRequests.every(request => !request.tools.includes('shell') && !request.tools.some(name => /foreign|lookup/.test(name)) &&
    !request.tools.includes('generate_image')), 'The quick sessions see only their tools.');
  const [quickRating] = quickRequests.filter(request => request.kind === 'rating');
  assert.deepEqual([...quickRating.tools].sort(), REPOSITORY_TOOLS, 'The rating session is offered AZPR\'s tools for the PR\'s repository alone.');
  assert.ok(!quickRequests.slice(0, 2).some(request => request.sessionID === quickRating.sessionID) && !/"severity"/.test(quickRating.first), 'The rating is a session of its own, and its input carries no level.');
  const quickStages = await stageRecords(quickReceipt);
  assert.deepEqual(quickStages.map(stage => stage.role), ['azpr-quick-reviewer', 'azpr-quick-rating']);
  assert.ok(quickStages[0].sessionReads >= 1, 'The runtime recorded what the quick session read.');
  const quickRecord = await savedReview(quickID);
  assert.deepEqual([quickRecord.profile, quickRecord.verification, quickRecord.method], ['quick', 'none', { kind: 'reviewers', version: 1, requested: ['fixture/quick'],
    passes: [{ pass: 1, model: 'fixture/quick', sessions: 1, failed: 0 }], duplicateCheck: { groups: 0, failed: 0, merged: 0, refused: 0 },
    rating: { state: 'first', model: 'fixture/quick', basis: 'source', sessions: 1, failed: 0, rated: 1, kept: 0 } }]);
  await api(`/api/session/${quickOrigin}/command`, { name: 'pr-comment', text: '', delivery: 'steer' });
  const quickPreview = await latest(quickOrigin);
  assert.match(quickPreview, /\] PREVIEW; source review=/, quickPreview);
  assert.match(quickPreview, /🤖 AI 審查，非人工審查或核准。審查方式：發現由審查者依原始碼自行查證，沒有另外的驗證。模型： `fixture\/quick`\n/);
  // The reviewer said medium; the level in the comment is the rating's.
  assert.match(quickPreview, /🔴 high: [^\n]+\n\n\*\*📝 Summary\*\*/);
  assert.ok(requests.slice(beforeQuick).every(request => request.model === 'quick'), 'The quick reviewer model planned the comments.');
  results.quick = 'COMPLETE with one reviewer session and its rating by the same model, no duplicate check; PREVIEW names the method';

  // 3c. A reviewer's answer that is PARTIAL with unfinished work gets one follow-up in the same session;
  //     a follow-up without a usable answer keeps the answer it followed.
  for (const [context, outcome] of [['follow-up-smoke', 'completed'], ['follow-up-unusable-smoke', 'unusable']]) {
    const origin = await newOrigin(`Quick follow-up ${outcome}`);
    const before = requests.length;
    await api(`/api/session/${origin}/command`, { name: 'pr-quick', text: `${prUrl} ${context}`, delivery: 'steer' });
    const receipt = await latest(origin);
    assert.match(receipt, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] COMPLETE; coverage ${outcome === 'completed' ? 'complete' : 'incomplete'}; verification none\\n`), receipt);
    // A follow-up that answered prose gets its correction turn, which answers prose too: the receipt names both.
    assert.match(receipt, new RegExp(`^- azpr-quick-reviewer: ${outcome === 'completed' ? 'COMPLETE' : 'PARTIAL'};[^\\n]*follow-up=${outcome}${outcome === 'unusable' ? '; repair=failed:unusable' : ''}$`, 'm'), receipt);
    assert.match(receipt, /\nFollow-up notice: a session answered PARTIAL and named unfinished work, so the same session was asked once to continue \(follow-up=completed, still-partial, unusable or failed\)\. A follow-up that failed or gave no usable answer kept the answer it followed\.\n/, receipt);
    const followRequests = requests.slice(before).filter(request => request.kind === 'review');
    assert.equal(new Set(followRequests.map(request => request.sessionID)).size, 1, 'The follow-up stays in the same session.');
    assert.equal(followRequests.filter(request => request.last.startsWith('AZPR runtime: your answer is PARTIAL')).length, 1, 'One follow-up prompt.');
    const stages = await stageRecords(receipt);
    // The finding of the answer that stands is rated like any other.
    assert.deepEqual(stages.map(record => record.role), ['azpr-quick-reviewer', 'azpr-quick-rating']);
    const [stage] = stages;
    assert.equal(stage.followUp.outcome, outcome);
    assert.equal(stage.result.findings.length, 1, 'The finding survives the follow-up.');
    if (outcome === 'unusable') {
      assert.equal(stage.result.report, '提早停止。', 'The answer the follow-up followed stands.');
      assert.deepEqual([stage.repairFailure.turn, stage.repairFailure.failureClass], [2, 'unusable']);
    }
  }
  results.quickFollowUp = 'PARTIAL, then one follow-up in the same session: COMPLETE, or the earlier answer kept when the follow-up is unusable';

  // 3c2. A reviewer looks into the local project with the native read tool, and the file's folder holds an
  //      instruction file: OpenCode (2.3.0 and later; from 2.3.1 also for CLAUDE.md) then leaves that file's text in
  //      the session, as a message of its own in the middle of the turn. AZPR keeps it from the model, so the
  //      message is no one's input: the turn goes on, and no new session is needed.
  const nestedOrigin = await newOrigin('Quick with a local read');
  const beforeNested = requests.length;
  await api(`/api/session/${nestedOrigin}/command`, { name: 'pr-quick', text: `${prUrl} nested-smoke`, delivery: 'steer' });
  const nestedReceipt = await latest(nestedOrigin);
  assert.match(nestedReceipt, COMPLETE_ONE_PASS, nestedReceipt);
  assert.match(nestedReceipt, /\n- azpr-quick-reviewer: COMPLETE; session=ses_\w+; model=fixture\/quick\n- azpr-quick-rating: COMPLETE; session=ses_\w+; model=fixture\/quick\n\n/, nestedReceipt);
  assert.doesNotMatch(nestedReceipt, /another message during this turn|attempt=2|Retry notice/, 'The instruction file OpenCode loaded ended no turn and cost no new session.');
  const nestedRequests = requests.slice(beforeNested).filter(request => request.kind === 'review');
  assert.deepEqual([nestedRequests.length, new Set(nestedRequests.map(request => request.sessionID)).size], [3, 1], 'One reviewer session: the PR\'s file, the local file, then the answer.');
  assert.ok(nestedRequests[2].lastTool.includes(NESTED_NOTE), `The native read returned the local file: ${nestedRequests[2].lastTool}`);
  // Positive control: the host did leave the instruction file in that session, with its text.
  const nestedMessages = (await rawApi(`/api/session/${nestedRequests[0].sessionID}/context`)).data;
  const loaded = nestedMessages.filter(message => message.type === 'synthetic' && Array.isArray(message.metadata?.instruction?.paths));
  assert.equal(loaded.length, 1, 'OpenCode left one message with the instruction file in the reviewer\'s session.');
  assert.ok(loaded[0].text.includes(MARKS.nested) && loaded[0].metadata.instruction.paths.length === 1 && loaded[0].metadata.instruction.paths[0].endsWith(join('work', 'nested', 'AGENTS.md')), JSON.stringify(loaded[0]).slice(0, 400));
  // AZPR takes such a message for the host's only after the session's own assistant called the native read tool:
  // that call is a part of an assistant message that stands before it.
  assert.ok(nestedMessages.slice(0, nestedMessages.indexOf(loaded[0])).some(message => message.type === 'assistant' && Array.isArray(message.content) && message.content.some(part => part?.type === 'tool' && part.name === 'read')),
    `No assistant message before the loaded file holds a call of the native read tool: ${JSON.stringify(nestedMessages.map(message => [message.type, (message.content ?? []).map?.(part => part?.name ?? part?.type)])).slice(0, 600)}`);
  // It reached no model: the request held it as the user message of that ID and text, which AZPR took out.
  assert.ok(requests.slice(beforeNested).every(request => !request.marks.length), 'Neither that file nor the configured one reached a model.');
  const [nestedStage] = await stageRecords(nestedReceipt);
  assert.deepEqual([nestedStage.requestObservations.instructionLoads, nestedStage.requestObservations.placeInstructionsNotToldApart], [1, undefined],
    `The stage's record counts the message that was kept from the model, and no request that went out as it was: ${JSON.stringify(nestedStage.requestObservations)}`);
  results.nestedInstructions = 'a native read next to an instruction file: OpenCode left that file in the session, AZPR kept it from the model; COMPLETE in one session';

  // 3d. Automatic comment steps from a flag right after the PR URL: a preview in a run of its own;
  //     automatic publication posts a quick review's finding and holds back only a comment with
  //     an image, which a typed --publish posts; a review without findings gets no step.
  const writesBeforeAuto = azure.callsTo('createThread').length;
  const autoOrigin = await newOrigin('Automatic preview');
  await api(`/api/session/${autoOrigin}/command`, { name: 'pr-review', text: `${prUrl} --preview`, delivery: 'steer' });
  const autoReceipt = await reviewReceipt(autoOrigin, 'pr-review');
  assert.match(autoReceipt, COMPLETE_TWO_PASSES, autoReceipt);
  assert.match(autoReceipt, /\*\*自動預覽\*\*（`--preview`）/, autoReceipt);
  const autoReview = /\[AZPR ([a-f0-9]{8})\]/.exec(autoReceipt)[1];
  const autoPreview = await commentStep(autoOrigin, autoReceipt);
  assert.match(autoPreview.started ?? '', new RegExp(`STARTED /pr-comment \\(automatic preview after review ${autoReview} completed; --preview\\)`), JSON.stringify(autoPreview));
  assert.match(autoPreview.receipt, new RegExp(`\\] PREVIEW; source review=${autoReview}\\nActed on [^\\n]+\\nStarted automatically after review ${autoReview} completed \\(--preview\\)\\.\\n`), autoPreview.receipt);
  const quickPublishOrigin = await newOrigin('Automatic quick publication');
  await api(`/api/session/${quickPublishOrigin}/command`, { name: 'pr-quick', text: `${prUrl} --publish`, delivery: 'steer' });
  const quickPublishReceipt = await reviewReceipt(quickPublishOrigin, 'pr-quick');
  // The receipt of every mode states that nothing verified the findings separately, in its first line and in what
  // it says of its status. The comments carry the disclosure.
  assert.match(quickPublishReceipt, COMPLETE_ONE_PASS, quickPublishReceipt);
  assert.ok(quickPublishReceipt.includes(STATUS), quickPublishReceipt);
  assert.match(quickPublishReceipt, /\*\*自動發布\*\*（`--publish`）/, quickPublishReceipt);
  const quickPublished = await commentStep(quickPublishOrigin, quickPublishReceipt);
  // Its markers are those of section 3: the summary is present and the deleted comment stays deleted.
  assert.match(quickPublished.receipt ?? '', /\] POSTED; [^\n]+\nActed on [^\n]+\nStarted automatically [^\n]+\(--publish\)\.\n(?!Automatic publication held back)/, JSON.stringify(quickPublished));
  assert.equal(azure.callsTo('createThread').length, writesBeforeAuto);
  commentImage = true;
  const imageOrigin = await newOrigin('Automatic publication with an image');
  await api(`/api/session/${imageOrigin}/command`, { name: 'pr-review', text: `${prUrl} --publish`, delivery: 'steer' });
  const imageReceipt = await reviewReceipt(imageOrigin, 'pr-review');
  const imaged = await commentStep(imageOrigin, imageReceipt);
  commentImage = false;
  assert.match(imaged.receipt ?? '', /\] POSTED; [^\n]+\nActed on [^\n]+\nStarted automatically [^\n]+\nAutomatic publication held back 1 item\(s\) for a person: the comment for F-1 \(\/src\/fixture\.js:2\) contains an image\. They are not published; after reading the preview, post them with \/pr-comment [a-f0-9]{8} --publish\n/, JSON.stringify(imaged));
  assert.match(imaged.receipt, /Publication \(VERIFIED=1\)/, imaged.receipt);
  assert.equal(azure.callsTo('createThread').length, writesBeforeAuto + 1, 'Only the summary was posted automatically.');
  const imageReview = /\[AZPR ([a-f0-9]{8})\]/.exec(imageReceipt)[1];
  const beforeTyped = requests.length;
  await api(`/api/session/${imageOrigin}/command`, { name: 'pr-comment', text: `${imageReview} --publish`, delivery: 'steer' });
  const typed = await latest(imageOrigin);
  assert.match(typed, /\] POSTED; source review=/, typed);
  assert.match(typed, /Publication \((?=[^)]*VERIFIED=1)(?=[^)]*ALREADY_PRESENT=1)[^)]*\)/, typed);
  assert.equal(azure.callsTo('createThread').length, writesBeforeAuto + 2, 'The typed --publish posted the held comment.');
  assert.equal(requests.length, beforeTyped, 'Posting the saved plan needs no model.');
  const emptyOrigin = await newOrigin('Automatic step without findings');
  await api(`/api/session/${emptyOrigin}/command`, { name: 'pr-quick', text: `${prUrl} --publish no-findings-smoke`, delivery: 'steer' });
  const emptyReceipt = await reviewReceipt(emptyOrigin, 'pr-quick');
  assert.match(emptyReceipt, COMPLETE_ONE_PASS, emptyReceipt);
  assert.doesNotMatch(emptyReceipt, /azpr-quick-rating/, 'Without a reported finding there is nothing to rate.');
  const requestsAfterEmpty = requests.length;
  const empty = await commentStep(emptyOrigin, emptyReceipt);
  assert.match(empty.skipped ?? '', /Automatic publication skipped: the review has no findings to comment on, so nothing was planned or posted and no model was used\./, JSON.stringify(empty));
  assert.equal(requests.length, requestsAfterEmpty, 'No model request follows a review without findings.');
  assert.equal(azure.callsTo('createThread').length, writesBeforeAuto + 2, 'Nothing more was posted.');
  results.automatic = '--preview: COMPLETE review, then its own PREVIEW run; quick --publish with a finding POSTED; --publish with an image in its inline comment: the summary POSTED, that comment held back until a typed --publish posted it; no findings: one notice, no model request';

  // 4. Cancellation of a hanging provider request.
  const cancelOrigin = await newOrigin('Cancel');
  const beforeCancel = requests.length;
  const cancelled = api(`/api/session/${cancelOrigin}/command`, { name: 'pr-review', text: `${prUrl} hang-smoke`, delivery: 'steer' });
  // Both passes reach the provider and hang there.
  for (let attempt = 0; attempt < 200 && requests.length < beforeCancel + 2; attempt++) await new Promise(r => setTimeout(r, 100));
  assert.deepEqual(requests.slice(beforeCancel).map(request => request.model).sort(), ['first', 'second'], 'The hanging review must reach the provider with both passes.');
  await api(`/api/session/${cancelOrigin}/command`, { name: 'pr-stop', text: '', delivery: 'steer' });
  await cancelled;
  const cancelReceipt = (await inbox(cancelOrigin)).find(text => RECEIPT.test(text)) ?? '';
  assert.match(cancelReceipt, /^\[AZPR [a-f0-9]{8}\] CANCELLED; verification none\nReason \(review\): User requested \/pr-stop\.\n/, 'Manual cancellation leaves a CANCELLED receipt.');
  // Both passes had started; each session's line says that it was cancelled.
  for (const [role, label, model] of [['reviewer', 'reviewer 1 of 2', 'first'], ['reviewerb', 'reviewer 2 of 2', 'second']]) {
    assert.match(cancelReceipt, new RegExp(`\\n- azpr-review-${role} \\[${label}\\]: FAILED; session=ses_\\w+; model=fixture/${model}; failure=cancelled; error=User requested /pr-stop\\.\\n`), cancelReceipt);
  }
  assert.doesNotMatch(cancelReceipt, /azpr-review-(?:dedupe|rating)|Report data/, 'Nothing follows the stopped passes.');
  results.cancellation = 'CANCELLED';

  // 4b. A provider 503 is retried by OpenCode in the same session: the host
  // prepares the request again (context, then model.request), so AZPR allows it.
  const retryOrigin = await newOrigin('Provider retry');
  const beforeRetry = requests.length;
  await api(`/api/session/${retryOrigin}/command`, { name: 'pr-review', text: `${prUrl} retry-smoke`, delivery: 'steer' });
  const retried = await latest(retryOrigin);
  assert.match(retried, COMPLETE_TWO_PASSES, retried);
  assert.doesNotMatch(retried, /attempt=2|Retry notice/, 'No new session was needed.');
  const secondRequests = requests.slice(beforeRetry).filter(request => request.model === 'second');
  assert.ok(secondRequests.length >= 2 && secondRequests[0].sessionID === secondRequests[1].sessionID && secondRequests[0].last === secondRequests[1].last, 'OpenCode resent the request in the same session.');
  assert.equal(new Set(secondRequests.map(request => request.sessionID)).size, 1, 'The second pass stayed in its one session.');
  const retriedStage = (await stageRecords(retried)).find(stage => stage.role === 'azpr-review-reviewerb');
  assert.equal(retriedStage.requestObservations.retries.length, 1, JSON.stringify(retriedStage.requestObservations));
  assert.equal(retriedStage.requestObservations.retries[0].allowed, true);
  assert.equal(retriedStage.requestObservations.rejected, 0);
  assert.equal(retriedStage.requestObservations.kinds.primary, retriedStage.requestObservations.authorizedPrimary);
  results.hostRetry = `provider 503 retried in place by OpenCode (retry delay ${retriedStage.requestObservations.retries[0].delayMs ?? 'unknown'} ms); ${retriedStage.requestObservations.authorizedPrimary} authorized primary requests, 0 rejected`;

  // 4b2. A provider stream that breaks off mid-answer: OpenCode (2.3.0 and later) retries that step by itself, in the
  // same session and without the text the break cut off, so AZPR takes the retried answer and starts no new session.
  const cutOrigin = await newOrigin('Stream cut');
  const beforeCut = requests.length;
  await api(`/api/session/${cutOrigin}/command`, { name: 'pr-quick', text: `${prUrl} cut-smoke`, delivery: 'steer' });
  const cutReceipt = await latest(cutOrigin);
  assert.match(cutReceipt, COMPLETE_ONE_PASS, cutReceipt);
  assert.match(cutReceipt, /\n- azpr-quick-reviewer: COMPLETE; session=[^;]+; model=fixture\/quick; step-retries=1\n- azpr-quick-rating: COMPLETE; session=[^;]+; model=fixture\/quick\n/, cutReceipt);
  assert.doesNotMatch(cutReceipt, /attempt=2|Retry notice/, 'No new session was needed.');
  // The reviewer's requests; the rating that follows is a session of its own and one request more.
  const cutRequests = requests.slice(beforeCut).filter(request => request.kind === 'review');
  assert.equal(new Set(cutRequests.map(request => request.sessionID)).size, 1, 'The retried step stays in the same session.');
  assert.deepEqual(requests.slice(beforeCut).map(request => request.kind), ['review', 'review', 'review', 'rating'], 'Nothing but the rating follows the retried answer.');
  assert.ok(requests.slice(beforeCut).every(request => !/previous response was interrupted/i.test(request.last)), 'The retry repeats the step; nothing asks the model to continue.');
  const cutStages = await stageRecords(cutReceipt);
  assert.deepEqual(cutStages.map(stage => stage.role), ['azpr-quick-reviewer', 'azpr-quick-rating']);
  const [cutStage] = cutStages;
  assert.equal(cutStage.hostStepRetries, 1);
  // OpenCode counts a call's attempts from 1, so its first retry is attempt 2.
  assert.deepEqual(cutStage.requestObservations.retries.map(({ attempt, proposed, allowed, usedUp }) => ({ attempt, proposed, allowed, usedUp })), [{ attempt: 2, proposed: true, allowed: true, usedUp: undefined }],
    'AZPR allowed the host\'s one retry of the step: ' + JSON.stringify(cutStage.requestObservations.retries));
  // The request of the retried attempt saw the failure it retries marked, before the retried step started; OpenCode
  // cleared that mark once the step started (from 2.4.5), and the step counts by what AZPR saw.
  // The session's one errored step is that message, wherever OpenCode put something of its own beside it (an update
  // of its date instruction after midnight, say).
  const cutMessages = (await rawApi(`/api/session/${cutStage.sessionID}/context`)).data ?? [];
  const cutSteps = cutMessages.filter(message => message.type === 'assistant' && message.finish === 'error');
  assert.equal(cutSteps.length, 1, 'One step erred: ' + JSON.stringify(cutMessages.map(message => message.type)));
  assert.deepEqual(cutStage.requestObservations.retriedMarks, cutSteps.map(message => message.id), 'AZPR saw the very message of the step OpenCode retried marked.');
  assert.ok(cutSteps.every(message => message.retry === undefined), 'OpenCode cleared its mark on the retried step: ' + JSON.stringify(cutSteps.map(message => message.retry)));
  assert.equal(cutStage.result.findings.length, 1, 'The answer is the retried one, whole.');
  results.streamCut = `a quick answer cut mid-stream was retried by OpenCode in the same session (${cutRequests.length} requests, step-retries=1); COMPLETE without a new session`;

  // 4b3. Two limits that no other attempt gets past, each with a provider error type of its own: the usage limit a
  // ChatGPT workspace's admin set for a member (OpenCode 2.4.0 and later), with the provider's word on how long to
  // wait, and an OpenCode free model that is refused because the workspace has an OpenCode Go plan (2.6.0 and later:
  // an earlier host has no type for it, so that part is left out there). AZPR refuses the retry that OpenCode proposes
  // for the first, starts no new session, names the limit and says what to do.
  const limits = [
    ['workspace-limit-smoke', 'provider.chatgpt-workspace-limit', "ChatGPT reports the usage limit set by the workspace's admin as reached", / and asks to try again after about (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) \(UTC([+-]\d{2}:\d{2})\), so a new session would fail the same way and is not started\. Choose another model in the settings or wait until then\. /],
    ['go-active-smoke', 'provider.go-active', 'OpenCode refuses its free models while an OpenCode Go plan is active', /^[^,]*, so a new session would fail the same way and is not started\. Choose another model in the settings, such as one of OpenCode Go\. /],
  ].filter(([word]) => word !== 'go-active-smoke' || releasedSince(hostVersion, '2.6.0'));
  for (const [word, type, named, advice] of limits) {
    const limitOrigin = await newOrigin(`Used-up limit: ${word}`);
    const beforeLimit = requests.length, startedAt = Date.now();
    // Where the limit is not recognized, OpenCode goes on retrying the refused request for minutes: a second request
    // ends this step at once, with the reason.
    let limitSettled = false;
    const askedAgain = async () => {
      while (!limitSettled) {
        if (requests.length > beforeLimit + 1) throw new Error(`The provider was asked again after it reported the used-up limit (${word}): the retry was not refused (is ${type} still the error type this OpenCode reports?).`);
        await new Promise(resolveLater => setTimeout(resolveLater, 50));
      }
    };
    const limitRun = api(`/api/session/${limitOrigin}/command`, { name: 'pr-quick', text: `${prUrl} ${word}`, delivery: 'steer' });
    limitRun.catch(() => {});
    try { await Promise.race([limitRun, askedAgain()]); } finally { limitSettled = true; }
    const limited = await latest(limitOrigin);
    assert.match(limited, /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\n/, limited);
    const line = /\n- azpr-quick-reviewer: FAILED; session=ses_\w+; model=fixture\/quick; failure=permanent; error=\[AZPR\] Model provider request failed \(HTTP 429; 0 tool calls observed\)\. ([^\n]*)/.exec(limited)?.[1];
    assert.ok(line?.startsWith(`${named} (${type})`), limited);
    assert.match(line, advice);
    const [, minute, offset] = advice.exec(line);
    if (minute) {
      // Two hours after the refusal, which came while this step ran, up to the next minute.
      const ends = Date.parse(`${minute.replace(' ', 'T')}:00${offset}`);
      assert.ok(ends >= startedAt + RETRY_AFTER * 1000 && ends <= Date.now() + RETRY_AFTER * 1000 + 60_000, `The provider asked to wait ${RETRY_AFTER} seconds: ${line}`);
    }
    assert.equal(limited.match(/^- azpr-/gm).length, 1, 'One session, and nothing after it.');
    assert.doesNotMatch(limited, /attempt=2|Retry notice/, 'No new session was started.');
    const limitRequests = requests.slice(beforeLimit);
    assert.deepEqual([limitRequests.length, new Set(limitRequests.map(request => request.sessionID)).size], [1, 1], 'The provider was asked once: OpenCode\'s retry of the request was refused.');
    const [limitStage] = await stageRecords(limited);
    assert.deepEqual([limitStage.failureClass, limitStage.execution?.provider?.exhausted, Boolean(limitStage.execution?.provider?.waitEndsAt), limitStage.requestObservations.retries.map(retry => [retry.allowed, retry.usedUp])],
      ['permanent', type, Boolean(minute), [[false, type]]], JSON.stringify([limitStage.execution, limitStage.requestObservations]));
    if (minute) assert.equal(limitStage.requestObservations.retries[0].proposed, true, 'OpenCode would have asked again.');
  }
  results.usageLimit = `${limits.map(([, type]) => type).join(' and ')}, HTTP 429: one request each and no new session; the receipt names the limit, and until about when to wait where the provider says so`;

  // 5. Private sessions cannot run auxiliary requests; ordinary sessions can.
  const privateSession = reviewRequests.find(request => request.model === 'second').sessionID;
  const beforeAux = requests.length;
  await assert.rejects(api(`/api/session/${privateSession}/generate`, { prompt: 'Unauthorized private generation' }));
  await api(`/api/session/${privateSession}/compact`, {});
  await api(`/api/experimental/session/${privateSession}/wait`, {});
  assert.equal(requests.length, beforeAux, 'Private sessions must not send generate or compaction requests.');
  const ordinary = await newOrigin('Ordinary');
  const generated = await api(`/api/session/${ordinary}/generate`, { prompt: 'Ordinary generation positive control' });
  assert.equal(typeof generated.data.text, 'string');
  // A generation is built outside a turn, with the session's whole tool list: AZPR's tools are not in it either.
  const generation = requests.findLast(request => request.sessionID === ordinary && request.last.includes('Ordinary generation positive control'));
  assert.ok(generation, 'The ordinary generation reached the provider.');
  assert.ok(generation.tools.length > 0 && !generation.tools.some(name => name.startsWith('azpr_')), `An ordinary generation carries no AZPR tool: ${generation.tools.join(', ')}`);
  results.auxiliary = 'private denied, ordinary allowed';

  // Ordinary conversations keep foreign tools and never see AZPR's PAT-backed tools.
  const chat = await newOrigin('Ordinary chat');
  const beforeChat = requests.length;
  await api(`/api/session/${chat}/prompt`, { text: 'Ordinary chat positive control' });
  await api(`/api/experimental/session/${chat}/wait`, {});
  const chatRequest = requests.slice(beforeChat).find(request => request.sessionID === chat);
  assert.ok(chatRequest, 'The ordinary chat reached the provider.');
  assert.ok(chatRequest.tools.some(name => /lookup/.test(name)), 'Ordinary sessions keep foreign MCP tools.');
  // As a tool of its own (through 2.4.1), or as a Code Mode tool (from 2.4.2): an entry of the catalog in the system
  // text, run with `execute`.
  const offered = name => chatRequest.tools.includes(name) || (chatRequest.tools.includes('execute') && chatRequest.catalog.includes(name));
  assert.ok(offered('generate_image'), `Positive control: OpenCode offers image generation to ordinary sessions. Tools: ${chatRequest.tools.join(', ')}; catalog: ${chatRequest.catalog.join(', ')}`);
  assert.ok(offered('generate_video'), `Positive control: OpenCode offers video generation to ordinary sessions. Tools: ${chatRequest.tools.join(', ')}; catalog: ${chatRequest.catalog.join(', ')}`);
  assert.ok(!chatRequest.tools.some(name => name.startsWith('azpr_')), 'Ordinary sessions never see AZPR tools.');
  // Positive control for what the private sessions are spared: OpenCode does add the configured instruction file.
  assert.deepEqual(chatRequest.marks, ['place'], 'An ordinary conversation\'s model gets the instruction file the configuration names.');
  const forms = new Set(['generate_image', 'generate_video'].map(name => chatRequest.tools.includes(name) ? 'tools of their own' : 'Code Mode tools'));
  results.toolScopes = `AZPR tools only in private sessions; foreign MCP tools (direct and CodeMode) and image and video generation (${[...forms].join(' and ')}) only in ordinary sessions`;

  // 5b. One of AZPR's commands that reaches OpenCode as an ordinary prompt, as the terminal UI sends it when it is
  //     submitted before the commands are loaded (opencode --prompt "/pr-check …"). No command ran, and a model
  //     would get the PR URL and the context as text: AZPR stops the prompt, says so in the conversation, and the
  //     command itself works there afterwards.
  const strayOrigin = await newOrigin('Command sent as a prompt');
  const beforeStray = requests.length;
  await refusedPrompt(strayOrigin);
  assert.equal(requests.length, beforeStray, 'No model was asked, not even for a title.');
  await api(`/api/session/${strayOrigin}/command`, { name: 'pr-check', text: prUrl, delivery: 'steer' });
  assert.match(await latest(strayOrigin), /\] READY/, 'The command itself still runs in that conversation.');
  assert.equal(requests.length, beforeStray, '/pr-check asks no model.');
  results.strayCommand = 'an AZPR command sent as an ordinary prompt is refused with a notice in the conversation; no message, no model request; the command then runs there';

  // 6. Actual TUI: the invoking conversation stays the origin and can cancel.
  const tui = tracked(spawn('python3', [join(sourceRoot, 'tests', 'tui-background.py'), binary, url, directories.work, fixture],
    { env: { ...env, AZPR_TUI_HOLD_SECONDS: process.env.AZPR_TUI_HOLD_SECONDS ?? '2' } }));
  let tuiOutput = '';
  tui.stdout.on('data', data => { tuiOutput += data; });
  tui.stderr.on('data', data => { tuiOutput += data; });
  assert.equal((await once(tui, 'exit'))[0], 0, tuiOutput);
  results.tui = 'new and existing sessions cancelled from the same TUI';

  // 6b. afterReview from settings: after a COMPLETE /pr-review, AZPR publishes in a run of its own and
  //     reads the comments back. The PR's threads and publication records start empty, so every item is new.
  await stopHost();
  const settingsText = await readFile(installedSettingsPath, 'utf8');
  await writeFile(installedSettingsPath, JSON.stringify({ ...JSON.parse(settingsText), afterReview: { quick: 'none', review: 'publish', deep: 'none' } }, null, 2));
  azure.state.threads.length = 0;
  await rm(join(directories.state, 'opencode', 'azpr-v2', 'attempts'), { recursive: true, force: true });
  url = await startHost();
  await waitForCommands();
  const settingOrigin = await newOrigin('Automatic publication');
  const writesBeforeSetting = azure.callsTo('createThread').length;
  await api(`/api/session/${settingOrigin}/command`, { name: 'pr-review', text: prUrl, delivery: 'steer' });
  const settingReceipt = await reviewReceipt(settingOrigin, 'pr-review');
  assert.match(settingReceipt, /\*\*自動發布\*\*（`afterReview\.review: publish`）/, settingReceipt);
  const settingPublished = await commentStep(settingOrigin, settingReceipt);
  assert.match(settingPublished.receipt ?? '', /\] POSTED; source review=[a-f0-9]{8}\nActed on [^\n]+\nStarted automatically after review [a-f0-9]{8} completed \(afterReview\.review: publish\)\.\n/, JSON.stringify(settingPublished));
  assert.match(settingPublished.receipt, /Publication \(VERIFIED=2\)/, settingPublished.receipt);
  const settingThreads = azure.state.threads;
  assert.equal(settingThreads.length, 2, 'One summary and one inline comment.');
  assert.ok(settingThreads.every(thread => /<!-- azpr-comment:[a-f0-9]{32} -->$/.test(thread.comments[0].content)));
  assert.equal(azure.callsTo('createThread').length - writesBeforeSetting, 2);
  // The same review again: every finding is already discussed by that comment, so automatic
  // publication has nothing new to post and posts no second summary.
  commentDiscussed = true;
  const repeatOrigin = await newOrigin('Automatic publication again');
  await api(`/api/session/${repeatOrigin}/command`, { name: 'pr-review', text: prUrl, delivery: 'steer' });
  const repeated = await commentStep(repeatOrigin, await reviewReceipt(repeatOrigin, 'pr-review'));
  commentDiscussed = false;
  assert.match(repeated.receipt ?? '', /\] NOTHING_TO_POST; source review=[a-f0-9]{8}\nActed on [^\n]+\nStarted automatically [^\n]+\nAutomatic publication found nothing new to post: every finding is already discussed on the PR \(thread \d+\)\. The plan is saved\.\n/, JSON.stringify(repeated));
  assert.equal(azure.state.threads.length, 2, 'No second summary.');
  assert.equal(azure.callsTo('createThread').length - writesBeforeSetting, 2);
  // Restore the settings; the next restart loads them.
  await writeFile(installedSettingsPath, settingsText);
  results.afterReviewSetting = 'afterReview.review publish: COMPLETE review, then its own comment run POSTED, VERIFIED=2 read back; the same review again with every finding already discussed: NOTHING_TO_POST, no second summary';

  // 6c. A review made with --since. A full review posts its comments; OpenCode is closed, a push changes one of the
  //     PR's two files, and OpenCode starts again, so the review to build on is one this process loaded from disk.
  //     `--since` then reviews the changed file alone, in both passes, and beside them a session of its own checks
  //     the earlier finding against the source: still there, it keeps its ID, and the new ones are numbered after
  //     it. No model is told what the run builds on; the record says it of itself; and the comment step plans
  //     nothing for the earlier finding, whose comment the earlier review posted, and posts the new one. With
  //     nothing changed since, `--since` reviews nothing and starts no session. After a push that changed no file of
  //     the PR no reviewer runs and the earlier findings are checked: the session of one fails, and the same command
  //     checks that one alone again. A push that corrects a finding takes it out of the review's findings, and
  //     nothing is written to its comment.
  await stopHost();
  azure.state.threads.length = 0;
  await rm(join(directories.state, 'opencode', 'azpr-v2', 'attempts'), { recursive: true, force: true });
  url = await startHost();
  await waitForCommands();
  const idOf = text => /\[AZPR ([a-f0-9]{8})\]/.exec(text)[1], short = sha => sha.slice(0, 12);
  const sessionIds = async () => (await rawApi('/api/session')).data.map(session => session.id);
  const savedReviews = async () => (await readdir(join(directories.state, 'opencode', 'azpr-v2', 'reviews'))).sort();
  const inlineThread = path => azure.state.threads.filter(thread => thread.threadContext?.filePath === path).map(thread => thread.id);
  const earlierOrigin = await newOrigin('Review before a push');
  await api(`/api/session/${earlierOrigin}/command`, { name: 'pr-review', text: `${prUrl} --publish`, delivery: 'steer' });
  const earlierReceipt = await reviewReceipt(earlierOrigin, 'pr-review');
  assert.match(earlierReceipt, COMPLETE_TWO_PASSES, earlierReceipt);
  assert.doesNotMatch(earlierReceipt, /Since notice|made with --since/, earlierReceipt);
  const earlierID = idOf(earlierReceipt), earlierHead = azure.state.head;
  const earlierPosted = await commentStep(earlierOrigin, earlierReceipt);
  assert.match(earlierPosted.receipt ?? '', /\] POSTED; [^\n]+\n[^]*\nPublication \(VERIFIED=2\):\n/, JSON.stringify(earlierPosted));
  const postedBefore = azure.state.threads.map(thread => [thread.id, thread.comments[0].content]);
  assert.equal(postedBefore.length, 2, 'The earlier review posted its summary and one inline comment.');
  const [earlierThread] = inlineThread('/src/fixture.js');
  // OpenCode is closed while the push comes: the second line of the second file changes.
  await stopHost();
  const sinceHead = 'd'.repeat(40);
  azure.push({ head: sinceHead, sources: { '/src/other.js': 'fixture code\nsecond line of /src/other.js, changed\n' } });
  url = await startHost();
  await waitForCommands();
  const sinceOrigin = await newOrigin('Review after a push');
  const beforeSince = requests.length;
  watched.push(earlierID, '--since', '/src/other.js');
  await api(`/api/session/${sinceOrigin}/command`, { name: 'pr-review', text: `${prUrl} --since --publish`, delivery: 'steer' });
  const sinceReceipt = await reviewReceipt(sinceOrigin, 'pr-review');
  const sinceID = idOf(sinceReceipt);
  // The receipt: the status and the stages of any review of two passes, one line that names the review it builds on
  // with the two commits and the counts, and what COMPLETE means for such a review.
  assert.match(sinceReceipt, COMPLETE_TWO_PASSES, sinceReceipt);
  assert.match(sinceReceipt, /^- azpr-review-reviewer \[reviewer 1 of 2\]: COMPLETE; session=ses_\w+; model=fixture\/first; observed-tool-errors=2\n- azpr-review-reviewerb \[reviewer 2 of 2\]: COMPLETE; session=ses_\w+; model=fixture\/second\n- azpr-review-dedupe: COMPLETE; session=ses_\w+; model=fixture\/first; repair-turns=1\n- azpr-review-rating: COMPLETE; session=ses_\w+; model=fixture\/rater\n\n/m, sinceReceipt);
  assert.ok(sinceReceipt.includes(`\nSince notice: this review builds on review ${earlierID} (${short(earlierHead)} → ${short(sinceHead)}): 1 file(s) reviewed now, 1 carried; earlier findings: 1 still there, 0 partly fixed, 0 cannot tell, 0 fixed; new findings: 1.\n`), sinceReceipt);
  assert.ok(sinceReceipt.includes(`${STATUS}This review was made with --since: where no file had to be reviewed it is COMPLETE without a reviewer session, and a carried file counts as review ${earlierID} covered it. That an earlier finding is fixed is a model's reading of the code: the check ran no code, AZPR confirmed only that lines it names changed, and a finding it could not settle counts as not fixed.\n`), sinceReceipt);
  // The notices: the start says what the run does with the latest saved review of the PR it took, and the progress
  // what is reviewed now, what is carried and what is checked.
  const sinceNotices = await inbox(sinceOrigin);
  const sinceStarted = sinceNotices.find(text => text.startsWith(`[AZPR ${sinceID}] STARTED /pr-review (2 passes: fixture/first, fixture/second). `));
  assert.ok(sinceStarted?.includes(' It reviews what changed since the latest saved review of PR #123 (repository) and checks which of that review\'s findings are fixed; where it cannot build on that review it reviews nothing and names the command that reviews the whole PR. '), sinceStarted);
  for (const message of ['PR #123 at dddddddddd: 2 changed file(s).',
    `Since review ${earlierID} of ${earlierHead.slice(0, 10)}: 1 file(s) are reviewed now and 1 are carried. 1 earlier finding(s) are checked in 1 session(s), to say which are fixed.`,
    'Review: 2 session(s), 2 independent reviewers for the files reviewed now; no separate verification follows.',
    'Duplicate check: 1 group(s) of findings from more than one reviewer session, in 1 file(s).', 'Duplicate check finished: 1 finding(s) merged into another session\'s finding.',
    'Severity rating: 1 finding(s) in 1 session(s).', 'Earlier findings: 1 still there, 0 partly fixed, 0 cannot tell, 0 fixed.',
    'Review finished: 2 reported finding(s), 1 of them from the earlier review, 0 need more information; 2/2 file(s) reviewed, 2/2 by every reviewer.']) {
    assert.ok(sinceNotices.includes(`[AZPR ${sinceID}] PROGRESS — ${message}`), message);
  }
  // The report opens with the round, what became of the earlier finding, where the new one stands and what is in the
  // way of wrapping the PR up. It lists the earlier finding under the ID it had, marked, and the new one under the next
  // number the two reviews have not used (F-2 was merged into F-1 by the earlier review).
  const sinceReport = await reportOf(sinceReceipt);
  assert.ok(sinceReport.startsWith(`# AZPR ${sinceID} — COMPLETE\n\n**第 2 輪** · 審查至 \`${short(sinceHead)}\`（上一輪 \`${short(earlierHead)}\`，審查 ${earlierID}） · 本次審查 1 個檔案，沿用 1 個\n\n**先前的發現 1 則**\n\n- 未修正 1：F-1（高）\n\n**新發現 1 則**\n\n- 位於本次已變更，或無法確認是否變更的程式碼 1：F-3（高）\n\n**未達結案條件**：高 2（F-1、F-3）。\n\n請修正阻擋項目並推送，再執行 \`/pr-review --since --publish\`。決定不修正的發現，可在留言發布前排除：使用終端面板的「Adjust findings…」，或下方「PR 留言」中的指令。\n\n指令未指定 PR 網址時，審查的是本對話目前 review 所屬的 PR；\`/pr-comment --list\` 會標示是哪一份。此結果依審查紀錄計算得出，不代表核准。\n\n`), sinceReport.slice(0, 700));
  assert.ok(sinceReceipt.includes(`\nWrap-up notice: cannot be wrapped up yet; round 2; commit ${short(sinceHead)}. In the way: 2 high (F-1, F-3). Not in the way: nothing. Fix what is in the way and push, then run /pr-review --since --publish in this conversation once the automatic comment step that follows has ended. `), sinceReceipt);
  assert.ok(sinceReport.includes('\n## 先前的發現\n\n這些狀態為模型閱讀程式碼後的判斷：此項檢查未執行程式，也沒有另外的驗證。對於修正，AZPR 僅確認其指出的行確實有變動。\n\n### 未修正：1 則\n\n- **F-1**（high, `head:/src/fixture.js:1`） — 缺少防護會遺失狀態\n  - 判斷理由：那一行沒有變。\n\n'), sinceReport);
  assert.ok(sinceReport.includes('\n| 🔴 high | F-1 — 缺少防護會遺失狀態 | head:/src/fixture.js:1 |\n| 🔴 high | F-3 — 缺少防護會遺失狀態 | head:/src/other.js:1 |\n'), sinceReport);
  assert.ok(sinceReport.includes(`\n### F-1 — 缺少防護會遺失狀態 (high; 審查者: medium)\n\n**位置:** \`head:/src/fixture.js:1\`\n\n**先前的發現:** 未修正，由 \`${short(earlierHead)}\` 的審查 ${earlierID} 回報。\n`), sinceReport);
  assert.equal(sinceReport.split('**先前的發現:**').length - 1, 1, 'Only the earlier finding is marked.');
  // The comment step the flag asked for: the runtime skips the earlier finding, whose comment the earlier review
  // posted (its publication record names the thread, and the PR has that comment's marker there), and the planner is
  // given the new finding alone. The PR gets that finding's comment and this review's summary, which names the
  // commit the earlier review described and the finding reported new since; the earlier threads stay as they were.
  const sincePosted = await commentStep(sinceOrigin, sinceReceipt);
  assert.equal(sincePosted.started, `[AZPR ${idOf(sincePosted.started ?? '[AZPR 00000000]')}] STARTED /pr-comment (automatic publication after review ${sinceID} completed; --publish). Work continues in this OpenCode process; the result will return to this conversation. It acts on review ${sinceID} (/pr-review) of PR #123 in project/repository. Stop with /pr-stop ${idOf(sincePosted.started ?? '[AZPR 00000000]')}.`);
  assert.match(sincePosted.receipt, new RegExp(`^\\[AZPR [a-f0-9]{8}\\] POSTED; source review=${sinceID}\\nActed on review ${sinceID} \\(/pr-review\\) of PR #123 in project/repository\\.\\nStarted automatically after review ${sinceID} completed \\(--publish\\)\\.\\n`), sincePosted.receipt);
  const [newThread] = inlineThread('/src/other.js'), allThreads = azure.state.threads;
  const summaryThread = allThreads.find(thread => !postedBefore.some(([id]) => id === thread.id) && thread.id !== newThread)?.id;
  assert.equal(allThreads.length, 4, 'One comment for the new finding and one summary were added.');
  assert.ok(sincePosted.receipt.includes(`\n\nSkipped findings:\n- F-1: AZPR's comment for this finding is on the PR (thread ${earlierThread}, by the publication record); it is not planned again and remains in the summary index.\n\nPublication (VERIFIED=2):\n- PR summary: VERIFIED; thread=${summaryThread}\n- F-3 (\`/src/other.js:1\`): VERIFIED; thread=${newThread}\n\n`), sincePosted.receipt);
  assert.ok(sincePosted.receipt.includes(`\n\n審查的來源 commit：\`${short(sinceHead)}\`\n\n自 \`${short(earlierHead)}\` 的審查之後新回報：F-3\n\n`), sincePosted.receipt);
  assert.deepEqual(allThreads.filter(thread => postedBefore.some(([id]) => id === thread.id)).map(thread => [thread.id, thread.comments[0].content]), postedBefore, 'What the earlier review posted is as it was.');
  // Each new comment says how the review's findings were produced: in this review, or in the earlier one it builds on.
  const SINCE_METHOD = 'AI 審查，非人工審查或核准。審查方式：發現由審查者依原始碼自行查證（這次審查，或它沿用的同一個 PR 先前的審查），沒有另外的驗證。';
  assert.deepEqual(allThreads.map(thread => [thread.id, thread.comments[0].content.includes(SINCE_METHOD)]).sort(), [...postedBefore.map(([id]) => [id, false]), [newThread, true], [summaryThread, true]].sort());
  // What the provider was asked: both passes were given the changed file alone, the duplicate check and the rating
  // the new findings alone, and the planner the one finding that has no comment yet.
  const sinceRequests = requests.slice(beforeSince), packetOf = request => JSON.parse(request.first);
  assert.deepEqual([...new Set(sinceRequests.map(request => `${request.kind} ${request.model}`))].sort(), ['check first', 'duplicates first', 'plan first', 'rating rater', 'review first', 'review second']);
  const sinceReviews = sinceRequests.filter(request => request.kind === 'review'), sinceChecks = sinceRequests.filter(request => request.kind === 'check');
  assert.equal(new Set(sinceReviews.map(request => request.sessionID)).size, 2, 'One reviewer session per pass.');
  assert.equal(sinceReviews.length, 7, 'Two passes (four and three requests), as for a review of the whole PR.');
  assert.ok(sinceReviews.every(request => JSON.stringify(packetOf(request).assignment.files) === '["/src/other.js"]'), 'Every pass is given the changed file alone.');
  assert.deepEqual(sinceRequests.filter(request => !['review', 'check'].includes(request.kind)).map(request => [request.kind, packetOf(request).assignment?.findingIds ?? packetOf(request).findings.map(finding => finding.id)]),
    [['duplicates', ['F-3', 'F-4']], ['duplicates', ['F-3', 'F-4']], ['rating', ['F-3']], ['plan', ['F-3']]]);
  // The check: one session, which is told the finding, the commit it was reported at (its tools' BASE) and this one,
  // and what changed between the two. It has the tools that read source and no other, and read both versions.
  assert.deepEqual([sinceChecks.length, new Set(sinceChecks.map(request => request.sessionID)).size], [3, 1]);
  assert.deepEqual([packetOf(sinceChecks[0]).snapshot, packetOf(sinceChecks[0]).assignment.findings.map(item => [item.id, item.location]), packetOf(sinceChecks[0]).assignment.changedFiles, packetOf(sinceChecks[0]).assignment.changedFilesComplete],
    [{ head: sinceHead, base: earlierHead }, [['F-1', 'base:/src/fixture.js:1']], [{ path: '/src/other.js', changeType: ['edit'] }], true]);
  const CHECK_TOOLS = ['azpr_find_files', 'azpr_list_files', 'azpr_read_diff', 'azpr_read_file', 'azpr_search_code', 'glob', 'grep', 'read'];
  assert.ok(sinceChecks.every(request => JSON.stringify([...request.tools].sort()) === JSON.stringify(CHECK_TOOLS)), JSON.stringify(sinceChecks.map(request => request.tools)));
  assert.match(sinceChecks[1].lastTool, new RegExp(`^/src/fixture\\.js at BASE \\(the commit the findings were reported at\\) ${short(earlierHead)}`));
  assert.match(sinceChecks[2].lastTool, new RegExp(`^/src/fixture\\.js — BASE ${short(earlierHead)} → HEAD ${short(sinceHead)} \\(not in the list of files changed between the two\\): no differences between BASE and HEAD\\.`));
  // No model is told what the run builds on: of the texts watched, the run's requests hold the changed file's path
  // (the control) and neither the earlier review's ID nor the flag.
  assert.deepEqual([...new Set(sinceRequests.flatMap(request => request.told))], ['/src/other.js'], JSON.stringify(sinceRequests.filter(request => request.told.some(text => text !== '/src/other.js')).map(request => [request.kind, request.told])));
  // The record says what the review is by itself: its method is version 3 and names the review it builds on, the
  // counts, what the check did, the highest finding number the two reviews used and the comment it was told is on the
  // PR. The earlier review's record stays a review of version 1.
  const sinceSaved = await savedReview(sinceID), earlierMarker = /<!-- azpr-comment:[a-f0-9]{32} -->$/.exec(postedBefore.find(([id]) => id === earlierThread)[1])[0];
  assert.deepEqual([sinceSaved.status, sinceSaved.method.version, sinceSaved.snapshot.head], ['COMPLETE', 3, sinceHead]);
  assert.deepEqual(sinceSaved.method.since, { review: earlierID, commit: earlierHead, iteration: 1, round: 2, files: { reviewed: 1, carried: 1 }, findings: { open: 1, partly: 0, unclear: 0, fixed: 0, new: 1 }, check: { findings: 1, sessions: 1, failed: 0, undecided: 0 }, lastId: 4, retired: [],
    models: ['fixture/first', 'fixture/second', 'fixture/rater'], comments: [{ marker: earlierMarker, thread: earlierThread, findings: ['F-1'] }] });
  assert.deepEqual(sinceSaved.final.dispositions.map(row => [row.id, row.status, row.finding?.location ?? row.mergedInto, row.carried ?? null]), [
    ['F-1', 'REPORTED', 'head:/src/fixture.js:1', { review: earlierID, commit: earlierHead }], ['F-2', 'MERGED', 'F-1', null],
    ['F-3', 'REPORTED', 'head:/src/other.js:1', null], ['F-4', 'MERGED', 'F-3', null]]);
  assert.deepEqual([sinceSaved.final.dispositions[0].check, sinceSaved.final.dispositions[0].origin], [{ state: 'open', reason: '那一行沒有變。' }, { review: earlierID, commit: earlierHead, location: 'head:/src/fixture.js:1' }]);
  assert.equal((await savedReview(earlierID)).method.version, 1);

  // Nothing changed since: no review is made, no session starts, no model is asked and nothing is saved; the reason
  // names the review that stays and the command for the whole PR, with the comment flag that was typed.
  const quietSessions = await sessionIds(), quietRequests = requests.length, quietReviews = await savedReviews(), quietWrites = azure.callsTo('createThread').length;
  await api(`/api/session/${sinceOrigin}/command`, { name: 'pr-review', text: `${prUrl} --since --preview`, delivery: 'steer' });
  const sinceRefused = await latest(sinceOrigin);
  assert.match(sinceRefused, /^\[AZPR [a-f0-9]{8}\] INCOMPLETE; verification none\n/, sinceRefused);
  assert.ok(sinceRefused.includes(`\nReason (review): --since reviewed nothing: nothing changed since review ${sinceID} (the PR is still at ${short(sinceHead)}), and that review reviewed every file in every pass. Review ${sinceID} stays as it is. To review the whole PR: /pr-review ${prUrl} --preview\n`), sinceRefused);
  assert.deepEqual([await sessionIds(), requests.length, await savedReviews(), azure.callsTo('createThread').length], [quietSessions, quietRequests, quietReviews, quietWrites], 'A --since that reviews nothing starts no session, asks no model, saves nothing and posts nothing.');

  // A push that changes no file of the PR: no reviewer runs, and the earlier findings are checked. The two were
  // reported at two commits, so each has a session of its own, and the provider refuses one of them. That finding
  // counts as not fixed, the receipt gives the command that checks it again, and the session that answered holds
  // the report.
  const laterHead = 'e'.repeat(40), since = async (text = '') => {
    const before = [requests.length, new Set(await sessionIds())];
    await api(`/api/session/${sinceOrigin}/command`, { name: 'pr-review', text: `${prUrl} --since${text}`, delivery: 'steer' });
    const receipt = await reviewReceipt(sinceOrigin, 'pr-review'), id = idOf(receipt), asked = requests.slice(before[0]);
    return { receipt, id, saved: await savedReview(id), report: await reportOf(receipt), asked, checks: asked.filter(request => request.kind === 'check'), created: (await sessionIds()).filter(sessionID => !before[1].has(sessionID)).length };
  };
  const statesOf = review => review.saved.final.dispositions.filter(row => row.status === 'REPORTED').map(row => [row.id, row.check?.state ?? 'new', ...(row.check?.code ? [row.check.code] : [])]);
  azure.push({ head: laterHead });
  refusedCheck = '/src/other.js';
  const later = await since();
  refusedCheck = null;
  assert.ok(later.receipt.startsWith(`[AZPR ${later.id}] COMPLETE; coverage complete, 2/2 file(s) in every pass; verification none\n`), later.receipt.slice(0, 500));
  assert.ok(later.receipt.includes(`\nSince notice: this review builds on review ${sinceID} (${short(sinceHead)} → ${short(laterHead)}): 0 file(s) reviewed now, 2 carried; earlier findings: 1 still there, 0 partly fixed, 1 cannot tell, 0 fixed; new findings: 0. 1 of the 2 session(s) that checked the earlier findings failed. To have 1 finding(s) checked again, run /pr-review --since in this conversation; nothing has to be pushed first.\n`), later.receipt);
  assert.match(later.receipt, /^- azpr-review-fix-check \[batch 1 of 2\]: COMPLETE; session=ses_\w+; model=fixture\/first\n- azpr-review-fix-check \[batch 2 of 2\]: FAILED; session=ses_\w+; model=fixture\/first[^\n]*\n\n/m, later.receipt);
  assert.deepEqual([later.created, [...new Set(later.asked.map(request => `${request.kind} ${request.model}`))], azure.callsTo('createThread').length], [2, ['check first'], quietWrites], 'Only the two checks run, and nothing is posted.');
  // Each session is told the commit its finding was reported at: the first review's for F-1, whatever it was carried through.
  assert.deepEqual([...new Set(later.checks.map(request => JSON.stringify([packetOf(request).snapshot.base, packetOf(request).assignment.findingIds])))].sort(), [JSON.stringify([earlierHead, ['F-1']]), JSON.stringify([sinceHead, ['F-3']])].sort());
  assert.deepEqual([later.saved.method.since.round, later.saved.final.listWhole, later.saved.final.openComments], [3, true, undefined]);
  assert.ok(later.report.includes('\n**未達結案條件**：高 2（F-1、F-3）。\n') && later.report.includes('F-3 的檢查沒有結論：執行同一指令會再次檢查，無須先推送。'), later.report.slice(0, 900));
  assert.deepEqual([statesOf(later), later.saved.method.version, later.saved.method.since.review, later.saved.method.since.files, later.saved.method.since.lastId, later.saved.method.passes.map(pass => pass.sessions)],
    [[['F-1', 'open'], ['F-3', 'unclear', 'failed']], 3, sinceID, { reviewed: 0, carried: 2 }, 4, [0, 0]]);
  assert.ok(later.report.includes('\n### 無法判斷（視為未修正）：1 則\n\n- **F-3**（high, `head:/src/other.js:1`） — 缺少防護會遺失狀態\n  - 檢查未完成；再次執行 `--since` 會重新檢查\n\n'), later.report);
  assert.ok(later.report.includes(`本審查沿用 commit ${short(sinceHead)} 的審查 ${sinceID}。本次沒有需要審查的檔案，因此未啟動審查者：2 個變更檔沿用該審查的覆蓋結果。該審查的 2 則發現由 2 個獨立的工作階段檢查，`), later.report);
  const newMarker = /<!-- azpr-comment:[a-f0-9]{32} -->$/.exec(allThreads.find(thread => thread.id === newThread).comments[0].content)[0];
  assert.deepEqual(later.saved.method.since.comments, [{ marker: earlierMarker, thread: earlierThread, findings: ['F-1'] }, { marker: newMarker, thread: newThread, findings: ['F-3'] }]);

  // The same command without a push checks that finding alone, and what was found of the other one stands.
  const settled = await since();
  assert.deepEqual([settled.created, settled.checks.length, packetOf(settled.checks[0]).assignment.findingIds, statesOf(settled)], [1, 3, ['F-3'], [['F-1', 'open'], ['F-3', 'open']]]);
  assert.ok(settled.report.startsWith(`# AZPR ${settled.id} — COMPLETE\n\n**第 3 輪** · 審查至 \`${short(laterHead)}\`，與審查 ${later.id} 相同：其後沒有新的推送 · 本次審查 0 個檔案，沿用 2 個\n\n`), settled.report.slice(0, 400));
  assert.ok(settled.report.includes(`\n- **F-1**（high, \`head:/src/fixture.js:1\`） — 缺少防護會遺失狀態\n  - 判斷理由：那一行沒有變。（沿用審查 ${later.id} 的判斷，其後沒有新的推送）\n`), settled.report);

  // A push that corrects F-1's line: its file is reviewed again and nothing is reported there, the check names the
  // line, and F-1 leaves the findings. Its comment on the PR is as it was, and the preview speaks of what is left. The
  // report links that comment, which nobody closed, for a person to close; F-3's is not named.
  const fixedHead = 'f'.repeat(40), written = () => azure.state.calls.filter(call => call.method !== 'GET').length, untouched = [written(), JSON.stringify(azure.state.threads)];
  azure.push({ head: fixedHead, sources: { '/src/fixture.js': 'fixture code with its guard\nsecond line of /src/fixture.js\n' } });
  correctedFile = '/src/fixture.js';
  const corrected = await since(' --preview no-findings-smoke');
  correctedFile = null;
  assert.ok(corrected.receipt.includes(`\nSince notice: this review builds on review ${settled.id} (${short(laterHead)} → ${short(fixedHead)}): 1 file(s) reviewed now, 1 carried; earlier findings: 1 still there, 0 partly fixed, 0 cannot tell, 1 fixed; new findings: 0.\n`), corrected.receipt);
  assert.deepEqual([corrected.saved.method.since.round, corrected.saved.final.openComments], [4, { threads: [{ thread: earlierThread, findings: ['F-1'], path: '/src/fixture.js' }] }]);
  assert.ok(corrected.receipt.includes(`\nWrap-up notice: cannot be wrapped up yet; round 4; commit ${short(fixedHead)}. In the way: 1 high (F-3). Not in the way: nothing. `) && corrected.receipt.includes(' 1 comment(s) on the PR are still open although every finding they are about was judged fixed: the report links them.\n'), corrected.receipt);
  assert.ok(corrected.report.includes(`PR 上仍有 1 則留言未關閉，但其涉及的發現均已判定為已修正（本輪或更早）。此為模型閱讀程式碼後的判斷，並未執行程式；AZPR 不會自行關閉留言，關閉前請先確認：\n\n- F-1：<${prUrl}?_a=files&path=/src/fixture.js&discussionId=${earlierThread}>\n\n`), corrected.report.slice(0, 1200));
  assert.deepEqual([statesOf(corrected), corrected.saved.method.since.retired.map(row => [row.id, row.reason, row.check?.evidence ?? row.into])], [[['F-3', 'open']], [['F-1', 'fixed', ['head:/src/fixture.js:1']], ['F-2', 'merged', 'F-1']]]);
  assert.ok(corrected.report.includes('\n### 已修正：1 則\n\n- **F-1**（high, `head:/src/fixture.js:1`） — 缺少防護會遺失狀態\n  - 判斷理由：第一行恢復了防護。\n  - 修正位置：`head:/src/fixture.js:1`\n\n'), corrected.report);
  assert.doesNotMatch(corrected.report, /\n### F-1 — /, 'A fixed finding is none of the findings of the report.');
  const correctedPreview = await commentStep(sinceOrigin, corrected.receipt);
  assert.match(correctedPreview.receipt, new RegExp(`\\] (?:PREVIEW|NOTHING_TO_POST); source review=${corrected.id}\\n`), correctedPreview.receipt);
  assert.doesNotMatch(correctedPreview.receipt, /F-1/, 'No text of the preview speaks of the fixed finding.');
  assert.deepEqual([written(), JSON.stringify(azure.state.threads)], untouched, 'Nothing was written to the PR.');
  results.since = `--since after a restart and a push that changed one of two files: both passes reviewed that file alone, a check session read F-1's file at both commits and found it still there, F-3 new, record of version 3, no request names the earlier review; its comment step skipped the earlier finding (thread ${earlierThread} by the publication record) and POSTED the new comment and a summary; nothing changed: INCOMPLETE, no session, no model request; a push that changed no file: two check sessions, one refused by the provider (cannot tell), and the same command checked that finding alone again; a push that corrected F-1: fixed, out of the findings, its open comment linked in the report, nothing written to the PR; each receipt, report and preview says whether the PR can be wrapped up, and the round`;

  // 7. A corporate network: Azure DevOps over HTTPS only through an authenticating
  // CONNECT proxy that re-signs TLS with its own CA (azure.proxy, azure.caFile, azure.verifyTls).
  // OpenCode (2.2.4, 2.3.0) puts 127.0.0.1, localhost and ::1 in NO_PROXY, and Bun then skips even an explicit proxy,
  // so the proxied Azure DevOps fixture listens on 127.0.0.2.
  if (replacement) results.proxy = 'covered by the fresh run';
  else {
    const pki = join(fixture, 'pki');
    await mkdir(pki);
    const openssl = args => { const result = spawnSync('openssl', args, { cwd: pki, encoding: 'utf8', timeout: 30000 }); assert.equal(result.status, 0, result.stderr); };
    openssl(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '2', '-subj', '/CN=AZPR fixture proxy CA',
      '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign']);
    openssl(['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'server.key', '-out', 'server.csr', '-subj', '/CN=127.0.0.2']);
    await writeFile(join(pki, 'server.ext'), 'subjectAltName=IP:127.0.0.2\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n');
    openssl(['x509', '-req', '-in', 'server.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'server.pem', '-days', '2', '-extfile', 'server.ext']);
    const tlsServer = createTlsServer({ key: await readFile(join(pki, 'server.key')), cert: await readFile(join(pki, 'server.pem')) },
      (request, response) => { azure.serve(request, response).catch(error => { response.writeHead(500); response.end(String(error)); }); });
    tlsServer.listen(0, '127.0.0.2');
    await once(tlsServer, 'listening');
    const tunnelTarget = `127.0.0.2:${tlsServer.address().port}`;
    const proxy = await fakeProxy({ credentials: 'azpr:p@ss w0rd' });
    const withCredentials = new URL(proxy.url);
    withCredentials.username = 'azpr';
    withCredentials.password = 'p@ss w0rd';
    const proxyShown = `proxy http://127.0.0.1:${withCredentials.port}`;
    try {
      const base = JSON.parse(await readFile(installedSettingsPath, 'utf8'));
      // Settings are read once, so every variant needs a host restart.
      const checkWith = async network => {
        await stopHost();
        await writeFile(installedSettingsPath, JSON.stringify({ ...base, azure: { ...base.azure, proxy: '', caFile: '', verifyTls: true, ...network } }, null, 2));
        env.AZPR_TEST_AZURE_BASE_URL = `https://${tunnelTarget}`;
        url = await startHost();
        await waitForCommands();
        const origin = await newOrigin('Proxy check');
        await api(`/api/session/${origin}/command`, { name: 'pr-check', text: prUrl, delivery: 'steer' });
        return latest(origin);
      };
      const reached = azure.state.calls.length;
      const ready = await checkWith({ proxy: withCredentials.href, caFile: join(pki, 'ca.pem') });
      assert.match(ready, /\] READY/, ready);
      assert.ok(ready.includes(`${proxyShown} with credentials; 1 extra CA certificate(s) from azure.caFile`), ready);
      assert.ok(!ready.includes('w0rd'), 'Proxy credentials are never shown.');
      const tunnels = proxy.events.filter(event => event.type === 'connect');
      assert.ok(tunnels.length >= 1 && proxy.events.length === tunnels.length, JSON.stringify(proxy.events));
      assert.ok(tunnels.every(event => event.target === tunnelTarget && event.authorization === null &&
        event.proxyAuthorization === `Basic ${Buffer.from('azpr:p@ss w0rd').toString('base64')}`), 'Bun tunnels with percent-decoded proxy credentials; the PAT stays inside TLS.');
      assert.ok(azure.state.calls.length > reached, 'Azure DevOps calls arrived through the tunnel.');

      const beforeUntrusted = azure.state.calls.length;
      const untrusted = await checkWith({ proxy: withCredentials.href });
      assert.match(untrusted, /\] NOT_READY[\s\S]*PR metadata \| FAILED \| Azure DevOps PR failed: the server's TLS certificate was not accepted \([A-Z_]+\)\. If a proxy inspects HTTPS, set azure\.caFile/, untrusted);
      assert.doesNotMatch(untrusted, /after \d attempts/, 'A rejected certificate is not retried.');
      assert.equal(azure.state.calls.length, beforeUntrusted, 'Nothing reaches Azure DevOps over an untrusted connection.');

      const refused = await checkWith({ proxy: proxy.url, caFile: join(pki, 'ca.pem') });
      assert.match(refused, /\] NOT_READY[\s\S]*PR metadata \| FAILED \| A proxy refused PR: it requires authentication \(HTTP 407\)\. Put the proxy user name and password in azure\.proxy/, refused);

      const insecure = await checkWith({ proxy: withCredentials.href, verifyTls: false });
      assert.match(insecure, /\] READY/, insecure);
      assert.match(insecure, /\| TLS verification \| WARNING \| Disabled by azure\.verifyTls: false/);
      results.proxy = `READY through an authenticating CONNECT proxy with azure.caFile (${tunnels.length} tunnel(s)); untrusted certificate NOT_READY without retry; 407 explained; verifyTls false READY with a warning`;
    } finally {
      await proxy.close();
      tlsServer.closeAllConnections();
      await new Promise(resolveClosed => tlsServer.close(resolveClosed));
    }
  }

  // 4c, which ran beside the steps above.
  results.watchdog = watchdog ? await watchdog.result : 'covered by the fresh run';

  // Over the whole run and both hosts: what OpenCode collects for a conversation's place reached no private session (every request
  // that carries a stage's payload), and the two texts that must reach no model reached none.
  const allRequests = [...requests, ...(watchdog?.services.requests ?? [])], allCalls = [...azure.state.calls, ...(watchdog?.services.azure.state.calls ?? [])];
  const privateRequests = allRequests.filter(request => request.kind !== 'chat');
  assert.ok(privateRequests.length > 0 && privateRequests.every(request => !request.marks.length),
    `A private session's request carried a text it must not: ${JSON.stringify(privateRequests.filter(request => request.marks.length).map(request => [request.kind, request.model, request.marks]))}`);
  assert.ok(allRequests.every(request => !request.marks.includes('nested') && !request.marks.includes('stray')),
    `A request carried the nested instruction file or the stray command: ${JSON.stringify(allRequests.filter(request => request.marks.some(mark => mark !== 'place')).map(request => [request.kind, request.model, request.marks]))}`);
  assert.ok(requests.some(request => request.kind === 'chat' && request.marks.includes('place')), 'Positive control: an ordinary conversation did carry the configured instruction file.');
  // No private request names image or video generation anywhere: as a tool, in a Code Mode catalog or in a message.
  // That holds for this fixture's data, which names neither; a real PR may name them, and what keeps a private
  // reviewer from such a tool is its allowlist and the refusal of a call.
  assert.ok(privateRequests.every(request => !request.names.length),
    `A private session's request named image or video generation: ${JSON.stringify(privateRequests.filter(request => request.names.length).map(request => [request.kind, request.model, request.names]))}`);

  console.log(JSON.stringify({ status: 'PASS', installation: native ? 'native' : replacement ? 'replace' : 'fresh', host: hostVersion, providerRequests: allRequests.length, azureCalls: allCalls.length, results, fixture }, null, 2));
} finally {
  await endRun();
}
