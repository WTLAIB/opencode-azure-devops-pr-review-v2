// Offline stand-in for the Azure DevOps Services REST API (api-version 7.1):
// pull request, iterations, iteration changes, commits, threads, items
// (including a repository zip) and the organization's pull request list. The same
// handler serves in-process tests (as a fetch function) and exact-host
// fixtures (as a loopback HTTP server).
import { Buffer } from 'node:buffer';
import { deflateRawSync } from 'node:zlib';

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
    commits: options.commits ?? [{ commitId: options.head ?? 'b'.repeat(40), comment: 'Fixture change' }],
  };
  const pr = () => ({
    pullRequestId: state.prId, status: state.status, title: 'Fixture PR', description: 'Fixture description', isDraft: false,
    repository: { id: state.repositoryId, name: state.repo, project: { id: state.projectId, name: state.project } },
    lastMergeSourceCommit: { commitId: state.head }, lastMergeTargetCommit: { commitId: state.target },
    sourceRefName: 'refs/heads/feature', targetRefName: 'refs/heads/main', supportsIterations: true,
  });
  const iterations = () => Array.from({ length: state.iteration }, (_, index) => ({ id: index + 1, reason: index ? 'push' : 'create',
    sourceRefCommit: { commitId: state.head }, targetRefCommit: { commitId: state.target }, commonRefCommit: { commitId: state.base } }));
  const source = (path, version) => state.sources[`${version}:${path}`] ?? state.sources[path] ?? `fixture code\nsecond line of ${path}\n`;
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
      if (request.query.get('$compareTo')) {
        // An entry is a path, or { path, originalPath, changeType } for a rename.
        const entries = state.delta.slice(skip, skip + top).map((entry, index) => {
          const { path, originalPath, changeType = 'edit' } = typeof entry === 'string' ? { path: entry } : entry;
          return { changeTrackingId: skip + index + 1, changeId: skip + index + 1, item: { objectId: 'e'.repeat(40), path }, changeType, ...(originalPath ? { originalPath } : {}) };
        });
        const more = skip + top < state.delta.length;
        return json(200, { changeEntries: entries, ...(more ? { nextSkip: skip + top, nextTop: top } : {}) });
      }
      const entries = state.files.slice(skip, skip + top).map((path, index) => ({ changeTrackingId: skip + index + 1, changeId: skip + index + 1, item: { objectId: 'f'.repeat(40), path },
        changeType: state.changes[path]?.changeType ?? 'edit', ...(state.changes[path]?.originalPath ? { originalPath: state.changes[path].originalPath } : {}) }));
      const more = skip + top < state.files.length;
      if (!more) state.snapshotTaken = true;
      return json(200, { changeEntries: entries, ...(more ? { nextSkip: skip + top, nextTop: top } : {}) });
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
        const raw = source(path, version);
        const bytes = state.binary.has(path) ? Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]) : raw instanceof Uint8Array ? Buffer.from(raw) : Buffer.from(raw, 'utf8');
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
    return route[3]({ query: parsed.searchParams, body });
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

  return {
    state, fetch, serve, handle,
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
