// Offline stand-in for the Azure DevOps Services REST API (api-version 7.1):
// pull request, iterations, iteration changes, commits, threads, items
// (including a repository zip) and the organization's pull request list. The same
// handler serves in-process tests (as a fetch function) and exact-host
// fixtures (as a loopback HTTP server).
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';

/** The git blob ID of a file's content, as Azure DevOps writes it in a change entry: in upper case. */
export function blobId(content) {
  const bytes = Buffer.from(content);
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex').toUpperCase();
}

/** A minimal zip writer (deflated entries, CRC left at zero) for repository archives. */
export function zipFiles(entries) {
  const locals = [], directory = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const nameBytes = Buffer.from(name, 'utf8'), data = Buffer.from(content), packed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed);
    directory.push(central, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directorySize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...directory, end]);
}

export const FAKE_PAT = 'fixture-pat-0123456789abcdefghijklmnopqrstuvwxyz';
// Azure DevOps marks every response it serves with X-TFS-ProcessId; AZPR tells a proxy's own answer apart by its absence.
export const AZURE_HEADERS = Object.freeze({ 'x-tfs-processid': '00000000-0000-0000-0000-00000000f1c7' });
const json = (status, value, headers = {}) => ({ status, headers: { 'content-type': 'application/json; charset=utf-8', ...AZURE_HEADERS, ...headers }, body: JSON.stringify(value) });
export const azureError = (status, typeKey, message) => json(status, { $id: '1', innerException: null, message, typeName: `Microsoft.TeamFoundation.${typeKey}, Microsoft.TeamFoundation`, typeKey, errorCode: 0, eventId: 3000 });

export function fakeAzure(options = {}) {
  const state = {
    org: options.org ?? 'org', project: options.project ?? 'proj', repo: options.repo ?? 'repo', prId: options.prId ?? 123,
    projectId: 'pid', repositoryId: 'rid', pat: options.pat ?? FAKE_PAT,
    head: options.head ?? 'b'.repeat(40), base: options.base ?? 'a'.repeat(40), target: options.target ?? 'c'.repeat(40), status: options.status ?? 'active',
    iteration: 1, files: options.files ?? ['/src/Main.java'], binary: new Set(options.binary ?? []),
    // Per-path change types ({ changeType: 'delete' | 'add' | 'rename', originalPath }) and "version:path" items that do not exist.
    changes: options.changes ?? {}, missing: new Set(options.missing ?? []),
    sources: options.sources ?? {}, threads: [], nextThread: 1000, calls: [], fail: {}, afterVersions: null, snapshotTaken: false,
    // What the iteration changes list with $compareTo answers: the paths changed between two iterations.
    delta: options.delta ?? [],
    // Earlier iterations as they were when a later push came (`push`): each with its commits, its files and their
    // change types. Without one, an earlier iteration is listed with the latest one's commits and files, as before.
    past: {}, targetRef: options.targetRef ?? 'refs/heads/main',
    // The source commits in the order they were pushed, and those whose push rewrote history (a rebase, a force
    // push): no commit pushed before such a one is in its history.
    lineage: [options.head ?? 'b'.repeat(40)], rewrites: new Set(),
    commits: options.commits ?? [{ commitId: options.head ?? 'b'.repeat(40), comment: 'Fixture change' }],
  };
  const pr = () => ({
    pullRequestId: state.prId, status: state.status, title: 'Fixture PR', description: 'Fixture description', isDraft: false,
    repository: { id: state.repositoryId, name: state.repo, project: { id: state.projectId, name: state.project } },
    lastMergeSourceCommit: { commitId: state.head }, lastMergeTargetCommit: { commitId: state.target },
    sourceRefName: 'refs/heads/feature', targetRefName: state.targetRef, supportsIterations: true,
  });
  /** An iteration as Azure DevOps lists it now: an earlier one as it was when the next push came, the latest one from the state. */
  const iterationAt = id => (id < state.iteration && state.past[id] ? state.past[id] : state);
  const iterations = () => Array.from({ length: state.iteration }, (_, index) => {
    const at = iterationAt(index + 1);
    return { id: index + 1, reason: index ? 'push' : 'create', sourceRefCommit: { commitId: at.head }, targetRefCommit: { commitId: at.target }, commonRefCommit: { commitId: at.base } };
  });
  const source = (path, version) => state.sources[`${version}:${path}`] ?? state.sources[path] ?? `fixture code\nsecond line of ${path}\n`;
  /** A file's bytes at a commit as the items route serves them. */
  const bytesOf = (path, version) => {
    const raw = source(path, version);
    return state.binary.has(path) ? Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]) : raw instanceof Uint8Array ? Buffer.from(raw) : Buffer.from(raw, 'utf8');
  };
  /**
   * An entry of a change list as Azure DevOps writes it (measured on a test PR): the blob at the later commit as
   * `objectId` and the one at the earlier commit as `originalObjectId`, both in upper case; an added file has only
   * the first; a deleted one has no path of its own: its path is `originalPath`, and it has only the second.
   */
  const changeEntry = (number, path, change, later, earlier) => {
    const changeType = change?.changeType ?? 'edit', types = changeType.split(/[\s,]+/), from = change?.originalPath;
    const numbers = { changeTrackingId: number, changeId: number };
    if (types.includes('delete')) return { ...numbers, item: { originalObjectId: blobId(bytesOf(path, earlier)) }, changeType, originalPath: path };
    return { ...numbers, item: { objectId: blobId(bytesOf(path, later)), ...(types.includes('add') ? {} : { originalObjectId: blobId(bytesOf(from ?? path, earlier)) }), path }, changeType, ...(from ? { originalPath: from } : {}) };
  };
  /** What changed between two iterations whose files are on record, by the files' content at their source commits. */
  const between = (from, to) => {
    const a = iterationAt(from), b = iterationAt(to), same = path => Buffer.compare(bytesOf(path, a.head), bytesOf(path, b.head)) === 0;
    const listed = b.files.flatMap(path => (!a.files.includes(path) ? [[path, b.changes[path] ?? { changeType: 'add' }]] : same(path) ? [] : [[path, { changeType: 'edit' }]]));
    const left = a.files.filter(path => !b.files.includes(path) && !Object.values(b.changes).some(change => change?.originalPath === path)).map(path => [path, { changeType: 'edit' }]);
    return [...listed, ...left];
  };
  // A push after the snapshot: the versions change, and a new head is a new iteration unless the test names one.
  const moved = () => {
    if (!state.snapshotTaken || !state.afterVersions) return;
    const next = state.afterVersions;
    state.afterVersions = null;
    Object.assign(state, next.head && next.head !== state.head && next.iteration === undefined ? { iteration: state.iteration + 1 } : {}, next);
  };

  const routes = [
    // Setup's access check: at most one pull request of the organization, whatever its project.
    ['access', 'GET', /^\/([^/]+)\/_apis\/git\/pullrequests$/i, () => json(200, { value: [pr()], count: 1 })],
    ['pr', 'GET', /^\/([^/]+)\/([^/]+)\/_apis\/git\/repositories\/([^/]+)\/pullRequests\/(\d+)$/i, () => { moved(); return json(200, pr()); }],
    ['iterations', 'GET', /^\/([^/]+)\/([^/]+)\/_apis\/git\/repositories\/([^/]+)\/pullRequests\/(\d+)\/iterations$/i, () => { moved(); return json(200, { value: iterations(), count: state.iteration }); }],
    ['changes', 'GET', /^\/([^/]+)\/([^/]+)\/_apis\/git\/repositories\/([^/]+)\/pullRequests\/(\d+)\/iterations\/(\d+)\/changes$/i, request => {
      const top = Math.min(Number(request.query.get('$top') ?? 100), 2000), skip = Number(request.query.get('$skip') ?? 0);
      const iteration = Number(request.pathname.split('/').at(-2)), compareTo = Number(request.query.get('$compareTo'));
      if (compareTo && !state.delta.length && state.past[compareTo]) {
        // Computed from the two iterations as they are on record, unless a test scripts the answer (`delta`).
        const all = between(compareTo, iteration), more = skip + top < all.length;
        const entries = all.slice(skip, skip + top).map(([path, change], index) => changeEntry(skip + index + 1, path, change, iterationAt(iteration).head, iterationAt(compareTo).head));
        return json(200, { changeEntries: entries, ...(more ? { nextSkip: skip + top, nextTop: top } : {}) });
      }
      if (compareTo) {
        // An entry is a path, or { path, originalPath, changeType } for a rename.
        const entries = state.delta.slice(skip, skip + top).map((entry, index) => {
          const { path, originalPath, changeType = 'edit' } = typeof entry === 'string' ? { path: entry } : entry;
          return { changeTrackingId: skip + index + 1, changeId: skip + index + 1, item: { objectId: 'e'.repeat(40), path }, changeType, ...(originalPath ? { originalPath } : {}) };
        });
        const more = skip + top < state.delta.length;
        return json(200, { changeEntries: entries, ...(more ? { nextSkip: skip + top, nextTop: top } : {}) });
      }
      const at = iterationAt(iteration);
      const entries = at.files.slice(skip, skip + top).map((path, index) => changeEntry(skip + index + 1, path, at.changes[path], at.head, at.base));
      const more = skip + top < at.files.length;
      if (!more && at === state) state.snapshotTaken = true;
      return json(200, { changeEntries: entries, ...(more ? { nextSkip: skip + top, nextTop: top } : {}) });
    }],
    // How two commits compare (measured both ways on Azure DevOps Services): where one is in the other's history,
    // the earlier one is the common commit, whichever end it is; the target is ahead by the commits between them
    // and behind by none where the base is the earlier one, and behind by them and ahead by none the other way
    // round. A commit that does not exist is a 404 of its own.
    ['compare', 'GET', /^\/([^/]+)\/([^/]+)\/_apis\/git\/repositories\/([^/]+)\/diffs\/commits$/i, request => {
      const base = request.query.get('baseVersion'), target = request.query.get('targetVersion');
      const others = new Set([state.base, state.target, ...Object.values(state.past).flatMap(item => [item.base, item.target])]);
      for (const commit of [base, target]) {
        if (!state.lineage.includes(commit) && !others.has(commit)) return azureError(404, 'GitCommitDoesNotExistException', `TF401175:The version descriptor <Commit: ${commit}> could not be resolved to a version in the repository ${state.repo}`);
      }
      const from = state.lineage.indexOf(base), to = state.lineage.indexOf(target);
      // One history from the earlier to the later of the two: no push between them rewrote it.
      const unbroken = (earlier, later) => earlier >= 0 && later >= earlier && !state.lineage.slice(earlier + 1, later + 1).some(commit => state.rewrites.has(commit));
      const answer = { allChangesIncluded: true, baseCommit: base, changeCounts: {}, changes: [], targetCommit: target };
      if (unbroken(from, to)) return json(200, { ...answer, aheadCount: to - from, behindCount: 0, commonCommit: base });
      if (unbroken(to, from)) return json(200, { ...answer, aheadCount: 0, behindCount: from - to, commonCommit: target });
      return json(200, { ...answer, aheadCount: 1, behindCount: 1, commonCommit: iterationAt(Math.max(1, from + 1)).base });
    }],
    ['commits', 'GET', /^\/([^/]+)\/([^/]+)\/_apis\/git\/repositories\/([^/]+)\/pullRequests\/(\d+)\/commits$/i, () =>
      json(200, { value: state.commits, count: state.commits.length })],
    ['threads', 'GET', /^\/([^/]+)\/([^/]+)\/_apis\/git\/repositories\/([^/]+)\/pullRequests\/(\d+)\/threads$/i, () =>
      json(200, { value: state.threads.filter(thread => !thread.deleted), count: state.threads.length })],
    ['createThread', 'POST', /^\/([^/]+)\/([^/]+)\/_apis\/git\/repositories\/([^/]+)\/pullRequests\/(\d+)\/threads$/i, request => {
      const body = JSON.parse(request.body);
      const thread = { id: state.nextThread++, status: 'active', isDeleted: false, publishedDate: new Date().toISOString(),
        comments: body.comments.map((comment, index) => ({ id: index + 1, parentCommentId: 0, content: comment.content, commentType: 'text', author: { displayName: 'AZPR fixture' } })),
        threadContext: body.threadContext ?? null,
        pullRequestThreadContext: body.threadContext ? { changeTrackingId: state.files.indexOf(body.threadContext.filePath) + 1, iterationContext: { firstComparingIteration: state.iteration, secondComparingIteration: state.iteration } } : null };
      state.threads.push(thread);
      return json(200, thread);
    }],
    ['items', 'GET', /^\/([^/]+)\/([^/]+)\/_apis\/git\/repositories\/([^/]+)\/items$/i, request => {
      const path = request.query.get('path'), scope = request.query.get('scopePath'), version = request.query.get('versionDescriptor.version');
      if (request.query.get('$format') === 'zip') {
        const paths = new Set([...state.files, ...Object.keys(state.sources).flatMap(key => key.includes(':') ? (key.startsWith(`${version}:`) ? [key.slice(version.length + 1)] : []) : [key])]);
        const entries = [...paths].sort().map(file => [file.replace(/^\//, ''), state.binary.has(file) ? Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]) : source(file, version)]);
        const bytes = zipFiles(entries);
        return { status: 200, headers: { 'content-type': 'application/zip', 'content-length': String(bytes.length), ...AZURE_HEADERS }, body: bytes };
      }
      if (path) {
        if (state.missing.has(`${version}:${path}`) || (!state.files.includes(path) && !Object.hasOwn(state.sources, path) && !Object.hasOwn(state.sources, `${version}:${path}`))) {
          return azureError(404, 'GitItemNotFoundException', `TF401174: The item '${path}' could not be found in the repository 'repo' at the version specified by '${version}'.`);
        }
        // A source is text, or bytes as they are (a file that is no UTF-8, say).
        const bytes = bytesOf(path, version);
        return { status: 200, headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes.length), ...AZURE_HEADERS }, body: bytes };
      }
      const prefix = scope === '/' ? '/' : `${scope}/`;
      const children = new Map();
      for (const file of state.files.filter(file => file.startsWith(prefix))) {
        const rest = file.slice(prefix.length).split('/');
        const recursive = /full/i.test(request.query.get('recursionLevel') ?? '');
        if (rest.length === 1 || recursive) children.set(file, { path: file, isFolder: false, gitObjectType: 'blob' });
        if (rest.length > 1) children.set(prefix + rest[0], { path: prefix + rest[0], isFolder: true, gitObjectType: 'tree' });
      }
      return json(200, { value: [{ path: scope, isFolder: true, gitObjectType: 'tree' }, ...children.values()], count: children.size + 1 });
    }],
  ];

  /** One request: { method, url, headers, body } -> { status, headers, body } or a never-settling promise. */
  async function handle({ method, url, headers, body }) {
    const parsed = new URL(url);
    const auth = headers.authorization ?? headers.Authorization;
    const route = routes.find(([, verb, pattern]) => verb === method && pattern.test(parsed.pathname));
    const call = { method, route: route?.[0] ?? 'unknown', path: decodeURIComponent(parsed.pathname), query: Object.fromEntries(parsed.searchParams), ...(body ? { body: JSON.parse(body) } : {}) };
    state.calls.push(call);
    if (auth !== `Basic ${Buffer.from(':' + state.pat).toString('base64')}`) {
      return { status: 203, headers: { 'content-type': 'text/html; charset=utf-8', ...AZURE_HEADERS }, body: '<!DOCTYPE html><html><body>Sign in</body></html>' };
    }
    if (parsed.searchParams.get('api-version') !== '7.1') return azureError(400, 'VssVersionOutOfRangeException', 'Unexpected api-version in the fixture.');
    if (!route) return azureError(404, 'NotFoundException', 'Unknown fixture route.');
    const [org] = parsed.pathname.split('/').filter(Boolean);
    if (org.toLowerCase() !== state.org.toLowerCase()) return azureError(404, 'AccountNotFoundException', 'Unknown organization.');
    const failure = state.fail[route[0]];
    if (typeof failure === 'function') {
      const replaced = await failure(call, state);
      if (replaced !== undefined) return replaced;
    }
    return route[3]({ query: parsed.searchParams, body, pathname: parsed.pathname });
  }

  async function fetch(url, init = {}) {
    const signal = init.signal;
    if (signal?.aborted) throw signal.reason;
    const pending = handle({ method: init.method ?? 'GET', url: String(url), headers: init.headers ?? {}, body: init.body });
    const response = await (signal ? Promise.race([pending, new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))]) : pending);
    return new Response(response.status === 204 ? null : response.body, { status: response.status, headers: response.headers });
  }

  /** Node http handler for exact-host fixtures. */
  async function serve(request, response) {
    let body = '';
    for await (const chunk of request) body += chunk;
    const result = await handle({ method: request.method, url: `http://fixture${request.url}`, headers: request.headers, body: body || undefined });
    response.writeHead(result.status, result.headers);
    response.end(result.body);
  }

  /**
   * A push to the PR: the iteration that was the latest stays on record as it was, with the content its files had,
   * and a new one begins. `next` names the new source commit (`head`) and what else changes: `base`, `target`,
   * `files`, `changes`, `missing`, and `sources`, the content at the new commit (a path, or `version:path`). A file
   * that this push's `sources` does not name keeps the content it had at the commit before, however a test gave
   * it: for every commit (a path) or for that commit alone (`version:path`). `rewrite: true` is a rebase or a force
   * push: the commits pushed before are not in the new one's history.
   */
  function push({ head, sources = {}, rewrite = false, ...next }) {
    const was = { head: state.head, base: state.base, target: state.target, files: [...state.files], changes: structuredClone(state.changes) };
    // What the files held at the commits of the iteration that ends here stays what it was. A file is known by
    // the PR's list, by an earlier path of a change, or by content a test gave it (for every commit, or for the
    // commit that was the latest).
    const known = new Set([...state.files, ...Object.values(state.changes).map(change => change?.originalPath).filter(Boolean), ...Object.keys(state.sources).filter(key => key.startsWith('/')),
      ...Object.keys(state.sources).filter(key => key.startsWith(`${was.head}:`)).map(key => key.slice(was.head.length + 1))]);
    for (const path of known) for (const version of [was.head, was.base]) state.sources[`${version}:${path}`] ??= source(path, version);
    state.past[state.iteration] = was;
    Object.assign(state.sources, sources);
    // A file that this push does not name keeps the content it had at the commit before. What decides is what this
    // push names, not what the state holds: content given for every commit when the fixture was made, or by an
    // earlier push, would otherwise come back at the new commit in place of what the commit before held.
    for (const path of known) if (!Object.hasOwn(sources, `${head}:${path}`) && !Object.hasOwn(sources, path)) state.sources[`${head}:${path}`] = state.sources[`${was.head}:${path}`];
    Object.assign(state, next, { head, iteration: state.iteration + 1 });
    if (next.missing) state.missing = new Set(next.missing);
    state.lineage.push(head);
    if (rewrite) state.rewrites.add(head);
    state.snapshotTaken = false;
    return state.iteration;
  }

  return {
    state, fetch, serve, handle, push,
    prUrl: () => `https://dev.azure.com/${state.org}/${state.project}/_git/${state.repo}/pullrequest/${state.prId}`,
    snapshot: () => ({ head: state.head, base: state.base, files: state.files }),
    callsTo: route => state.calls.filter(call => call.route === route),
  };
}

/** A tool registry that re-applies plugin transforms to fresh definitions, like OpenCode V2. */
export function toolRegistry(extra = []) {
  const transforms = [];
  let current = new Map();
  const rebuild = () => {
    const tools = new Map(extra.map(tool => [tool.id, { ...tool, options: { ...tool.options } }]));
    const editor = {
      list: () => [...tools.values()],
      get: id => tools.get(id),
      add(tool) { tools.set(tool.name, { ...tool, id: tool.name }); },
      update(id, update) { const tool = tools.get(id); if (tool) update(tool); },
      remove(id) { tools.delete(id); },
    };
    for (const transform of transforms) transform(editor);
    current = tools;
  };
  rebuild();
  return {
    async transform(fn) { transforms.push(fn); rebuild(); return { dispose() { transforms.splice(transforms.indexOf(fn), 1); rebuild(); } }; },
    async list() { return [...current.values()].map(({ execute: _execute, ...rest }) => rest); },
    tool: id => current.get(id),
    // Like OpenCode 2.0.22, only codemode:false tools are offered to models directly.
    names: () => [...current.values()].filter(tool => tool.options?.codemode === false).map(tool => tool.id),
    rebuild,
  };
}
