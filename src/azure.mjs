/**
 * Deterministic Azure DevOps access through the Azure DevOps Services REST API.
 *
 * Every call pins api-version 7.1, the latest released version of each
 * resource AZPR uses (pull requests, iterations, iteration changes, commits,
 * threads and items). The runtime and the reviewers' AZPR tools share this client, so PR
 * identity, commit SHAs, the changed-file inventory, version rechecks, file
 * reads, existing threads and comment creation are code paths with verifiable
 * results. The organization and its PAT come from AZPR's own settings; the PAT
 * is sent only to that organization's REST endpoint and never logged.
 */
import { Buffer } from 'node:buffer';
import { rootCertificates } from 'node:tls';

export const API_VERSION = '7.1';
export const DEFAULT_BASE_URL = 'https://dev.azure.com';
export const MARKER_PATTERN = /<!-- azpr-comment:[a-f0-9]{32} -->/g;
const READ_RETRIES = 2;
const MAX_RETRY_AFTER_MS = 60000;
const CHANGE_PAGE = 2000;           // The maximum $top of iteration changes.
const MAX_CHANGE_PAGES = 100;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024; // default of azure.archiveMegabytes
const FILE_CACHE_CHARACTERS = 64 * 1024 * 1024;
const DESCRIPTION_LIMIT = 8000;
const COMMIT_LIMIT = 100;           // Commits of a PR shown to reviewers.
const COMMIT_MESSAGE_LIMIT = 600;

export class AzureError extends Error {
  /**
   * @param {string} message
   * @param {{kind?: string, status?: number, code?: string, transient?: boolean, uncertain?: boolean, retryAfterMs?: number, hint?: string, cause?: unknown}} [details]
   */
  constructor(message, { kind = 'unexpected', status, code, transient = false, uncertain = false, retryAfterMs, hint, cause } = {}) {
    super(message);
    this.name = 'AzureError';
    this.kind = kind;
    if (status !== undefined) this.status = status;
    if (code) this.code = code;
    this.transient = transient;
    this.uncertain = uncertain;
    if (retryAfterMs !== undefined) this.retryAfterMs = retryAfterMs;
    // What the user can change, appended once the final attempt has failed.
    if (hint) this.hint = hint;
    if (cause) this.cause = cause;
  }
}

const sha = value => typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value);
export const text = value => typeof value === 'string' && value.trim().length > 0;
const clean = value => String(value ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500);
const commitOf = value => (sha(value) ? value.toLowerCase() : null);
export const normalizePath = path => (path.startsWith('/') ? path : '/' + path);
export const isCommitSha = sha;
export const pause = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  const stop = () => { clearTimeout(timer); reject(signal.reason ?? new Error('Cancelled.')); };
  signal?.addEventListener('abort', stop, { once: true });
});

/** An organization name as given, or the organization of an HTTPS dev.azure.com/<org>/… or <org>.visualstudio.com URL. */
export function organizationName(raw) {
  if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw.trim())) return raw;
  let url;
  try { url = new URL(raw.trim()); } catch { url = null; }
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('[AZPR] Use an organization name, or an HTTPS Azure DevOps URL without credentials or a custom port.');
  }
  if (url.hostname.toLowerCase() === 'dev.azure.com') {
    try { return decodeURIComponent(url.pathname.split('/').filter(Boolean)[0] ?? ''); } catch { return ''; }
  }
  if (/^[a-z0-9-]+\.visualstudio\.com$/i.test(url.hostname)) return url.hostname.split('.')[0];
  throw new Error('[AZPR] Only dev.azure.com and <organization>.visualstudio.com URLs name an organization.');
}

/**
 * Parse an Azure DevOps Services PR URL. Only cloud URLs are supported; the
 * REST client always talks to dev.azure.com/<organization>.
 */
export function parsePullRequestUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error('[AZPR] The first argument must be an absolute HTTPS Azure DevOps PR URL.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('[AZPR] Use an HTTPS Azure DevOps PR URL without credentials or a custom port.');
  }
  let parts;
  try { parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); }
  catch { throw new Error('[AZPR] The PR URL path is not valid percent-encoding.'); }
  let organization;
  if (url.hostname.toLowerCase() === 'dev.azure.com') organization = parts.shift();
  else if (/^[a-z0-9-]+\.visualstudio\.com$/i.test(url.hostname)) {
    organization = url.hostname.split('.')[0];
    if (parts[0]?.toLowerCase() === 'defaultcollection') parts.shift();
  } else {
    throw new Error('[AZPR] Only dev.azure.com and <organization>.visualstudio.com PR URLs are supported.');
  }
  const [project, gitMarker, repository, pullMarker, id, ...rest] = parts;
  if (!text(organization) || !text(project) || gitMarker !== '_git' || !text(repository) ||
      pullMarker?.toLowerCase() !== 'pullrequest' || !/^[1-9][0-9]*$/.test(id ?? '') || rest.length ||
      [organization, project, repository].some(value => /[\x00-\x1f\x7f]/.test(value))) {
    throw new Error('[AZPR] Use a PR URL shaped like https://dev.azure.com/<org>/<project>/_git/<repo>/pullrequest/<id>.');
  }
  return { organization, project, repository, pullRequestId: Number(id), url: url.href };
}

/** A name as a part of a web address: whatever an address, a command line or Markdown could read as its own is encoded, and half of a character, which no address can hold, replaced. */
const webPart = value => encodeURIComponent(value.toWellFormed()).replace(/[!'()*]/g, sign => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);
/**
 * The page of a PR, made of the identity that its URL named (`parsePullRequestUrl`) and never of the typed address,
 * which can hold more than that: a query, a fragment, another host's form.
 */
export const pullRequestPage = ({ organization, project, repository, pullRequestId }) =>
  `https://dev.azure.com/${webPart(organization)}/${webPart(project)}/_git/${webPart(repository)}/pullrequest/${pullRequestId}`;
/**
 * That page at one of the PR's threads, by its ID and what `threadPlaces` says of it. Azure DevOps documents no such
 * address; these are the ones that its own pages write. With `path` it is the Files tab, which opens that file and
 * chooses the thread by its ID. Without one it is the overview, which scrolls once, by the heights it expects the
 * comments above to have, and can stop short of a thread below long ones; `posted` is what it names a comment by, and
 * the comment so named brings itself into view as it is drawn.
 */
export const threadPage = (target, { thread, path, posted }) => `${pullRequestPage(target)}?${
  path ? `_a=files&path=${path.split('/').map(webPart).join('/')}&` : ''}discussionId=${thread}${posted ? `#${posted}` : ''}`;

/** Lowercase identity used for locks and comment fingerprints. */
export function targetKey(target) {
  return JSON.stringify([target.organization, target.project, target.repository, target.pullRequestId]
    .map(value => typeof value === 'string' ? value.toLowerCase() : value));
}

/**
 * A REST base URL other than dev.azure.com is accepted only for loopback test
 * servers, so a mistaken override can never send the PAT to another host. All
 * of 127.0.0.0/8 is loopback: OpenCode (2.2.4, 2.3.0) adds 127.0.0.1, localhost and ::1
 * to NO_PROXY, and Bun then bypasses even an explicit proxy, so a proxied test
 * server needs another loopback address.
 */
export function restBaseUrl(override) {
  if (override === undefined || override === null || override === '') return DEFAULT_BASE_URL;
  let url;
  try { url = new URL(override); } catch { throw new Error('[AZPR] The Azure DevOps test base URL is not a valid URL.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
      !(url.hostname === 'localhost' || url.hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(url.hostname))) {
    throw new Error('[AZPR] An Azure DevOps base URL override must be a loopback test server.');
  }
  return url.href.replace(/\/+$/, '');
}

const CHANGE_FLAGS = [[1, 'add'], [2, 'edit'], [4, 'encoding'], [8, 'rename'], [16, 'delete'], [32, 'undelete'],
  [64, 'branch'], [128, 'merge'], [256, 'lock'], [512, 'rollback'], [1024, 'sourceRename'], [2048, 'targetRename'], [4096, 'property']];
/** VersionControlChangeType as a list of names (REST returns "edit" or "rename, edit"). */
export function changeTypes(value) {
  if (typeof value === 'number') return CHANGE_FLAGS.filter(([bit]) => value & bit).map(([, name]) => name);
  if (typeof value === 'string') return value.split(/[\s,]+/).filter(Boolean).map(name => name.toLowerCase());
  return [];
}
const PR_STATUS = { 0: 'notSet', 1: 'active', 2: 'abandoned', 3: 'completed' };
export const prStatus = value => typeof value === 'number' ? PR_STATUS[value] ?? 'unknown'
  : typeof value === 'string' ? value.toLowerCase() : 'unknown';

/** The newest iteration; iterations are numbered from 1 per push. */
export function latestIteration(iterations) {
  return iterations.filter(item => Number.isInteger(item?.id))
    .reduce((latest, item) => (!latest || item.id > latest.id ? item : latest), null);
}

/**
 * Head and base as Azure DevOps diffs the PR: the latest iteration's source
 * commit against its common (merge-base) commit. The target tip is used only
 * when Azure reports no merge base.
 */
export function prVersions(pr, iterations) {
  const latest = latestIteration(iterations);
  const head = latest?.sourceRefCommit?.commitId ?? pr?.lastMergeSourceCommit?.commitId;
  const mergeBase = latest?.commonRefCommit?.commitId;
  const targetTip = pr?.lastMergeTargetCommit?.commitId ?? latest?.targetRefCommit?.commitId;
  const base = sha(mergeBase) ? mergeBase : targetTip;
  return {
    head: commitOf(head),
    base: commitOf(base),
    baseKind: sha(mergeBase) ? 'merge-base' : 'target',
    iteration: latest?.id ?? null,
    status: prStatus(pr?.status),
  };
}

/** What an entry of a change list says of a file: its path, change type and earlier path; null for a folder or an entry without a path. */
function listedFile(entry) {
  const item = entry?.item ?? {};
  const raw = text(item.path) ? item.path : text(entry?.originalPath) ? entry.originalPath : null;
  if (!raw || item.isFolder === true || item.gitObjectType === 'tree') return null;
  const path = normalizePath(raw);
  const original = text(entry.originalPath) ? normalizePath(entry.originalPath) : text(item.originalPath) ? normalizePath(item.originalPath) : null;
  return { path, changeType: changeTypes(entry.changeType), ...(original && original !== path ? { originalPath: original } : {}) };
}

/** The files of an iteration's change list by path (folders left out), each with its change type and earlier path. */
export function changedFiles(changes) {
  const files = new Map();
  for (const entry of changes) {
    const file = listedFile(entry);
    if (file && !files.has(file.path)) files.set(file.path, file);
  }
  return files;
}

/**
 * The files of a change list as `changedFiles` gives them, each with what tells its diff from another diff of that
 * path (`sameFingerprint` in since.mjs): the blob IDs Azure DevOps lists for the file at the iteration's source
 * commit (`head`) and at its common commit (`base`), as they are written. A path that two entries give is marked
 * (`repeated`): the list does not say which of them the file is, and what it keeps of the further entries is the
 * earlier path each names (`also`; null for one that names none).
 */
export function listedFiles(changes) {
  const files = new Map();
  for (const entry of changes) {
    const file = listedFile(entry);
    if (!file) continue;
    if (files.has(file.path)) {
      const first = files.get(file.path);
      first.repeated = true;
      (first.also ??= []).push(file.originalPath ?? null);
      continue;
    }
    const item = entry.item ?? {};
    files.set(file.path, { ...file, ...(typeof item.objectId === 'string' ? { head: item.objectId } : {}), ...(typeof item.originalObjectId === 'string' ? { base: item.originalObjectId } : {}) });
  }
  return files;
}

const entryPaths = entry => [...new Set([entry?.item?.path, entry?.originalPath, entry?.item?.originalPath].filter(text).map(normalizePath))];
/** Every path that the entries of a change list name, in any of their path fields (folders among them). */
export const namedPaths = changes => [...new Set(changes.flatMap(entryPaths))];
/** For each entry of a change list that names more than one path (a rename): the paths it names. */
export const renamedPaths = changes => changes.map(entryPaths).filter(paths => paths.length > 1);

/**
 * Whether a page of a change list names no further page: `nextSkip` and `nextTop` both absent, as Azure DevOps
 * answers a list's last page, or both zero, as its REST reference describes it.
 */
export const endsPlainly = page => (page?.nextSkip === undefined && page?.nextTop === undefined) || (page?.nextSkip === 0 && page?.nextTop === 0);

// What a snapshot was built from that no model input is made of: `snapshotForModel` hands a snapshot's own fields to
// every model stage, so these facts are kept beside the snapshot, never in it, and are not saved with a review.
const LISTINGS = new WeakMap();
/**
 * Of a snapshot that `buildSnapshot` returned for a run that asked for it (`listing`: a review made with `--since`):
 * the files of the change list it was built from with their blob IDs (`listedFiles`), whether that list's pages
 * continued each other to a plain end (`plain`, as `iterationChanges` says it), and each iteration's record as it
 * was listed then (`iterations`: its ID, source commit and common commit). null for any other object, and for the
 * snapshot of every other run, which builds and keeps none of it.
 */
export const listingOf = snapshot => LISTINGS.get(snapshot) ?? null;
// The snapshots whose list of the changed files is shown to be whole, kept beside them for the same reason.
const WHOLE = new WeakSet();
/**
 * Whether the change list that a snapshot was built from is shown to be whole: it is one iteration's, was not cut at the
 * page limit and its pages continued each other to a plain end (`iterationChanges`). `filesComplete`, which the
 * snapshot itself holds, says only that it was not cut. A list that Azure DevOps ends early without a word is taken
 * for whole.
 */
export const listedWhole = snapshot => WHOLE.has(snapshot);

/**
 * Build the runtime-owned snapshot from the PR, its iterations and the latest iteration's changes. With `listing`,
 * what it was built from is kept beside it (`listingOf`).
 */
export function buildSnapshot({ pr, iterations, changes, complete, plain, commits }, target, { listing = false } = {}) {
  if (pr === null || typeof pr !== 'object' || Array.isArray(pr)) throw new AzureError('Azure DevOps returned no pull request object.');
  const prId = Number(pr.pullRequestId);
  if (prId !== target.pullRequestId) throw new AzureError(`Azure DevOps returned PR ${pr.pullRequestId ?? 'unknown'} instead of ${target.pullRequestId}.`);
  const versions = prVersions(pr, iterations);
  if (!versions.head || !versions.base) {
    throw new AzureError('The PR has no source/base commit yet. Wait until Azure DevOps finishes evaluating the PR, then retry.', { kind: 'not-ready' });
  }
  const warnings = [];
  const merged = pr.lastMergeSourceCommit?.commitId;
  if (sha(merged) && merged.toLowerCase() !== versions.head) {
    warnings.push(`Azure DevOps has not finished merging the latest push (merge source ${merged.slice(0, 10)}, latest iteration ${versions.head.slice(0, 10)}); the review uses the latest iteration.`);
  }
  if (versions.baseKind !== 'merge-base') warnings.push('Azure DevOps reported no merge base; BASE is the target branch tip, so target-only differences can appear in comparisons.');
  if (pr.hasMultipleMergeBases === true) warnings.push('The PR has multiple merge bases; BASE is the one Azure DevOps reports for the latest iteration.');
  const repository = pr.repository ?? {};
  const files = changedFiles(changes);
  const description = typeof pr.description === 'string' ? pr.description : '';
  // The author's account of each commit; a failed read is a warning, not a failed review.
  if (commits === null) warnings.push('The PR commit list could not be read; reviewers see no commit messages.');
  const commitList = (Array.isArray(commits) ? commits : []).slice(0, COMMIT_LIMIT).flatMap(commit => {
    const message = typeof commit?.comment === 'string' ? commit.comment.trim() : '';
    if (!message) return [];
    const shortened = message.length > COMMIT_MESSAGE_LIMIT || commit.commentTruncated === true;
    return [{ id: sha(commit.commitId) ? commit.commitId.slice(0, 12).toLowerCase() : null, message: shortened ? `${message.slice(0, COMMIT_MESSAGE_LIMIT)} […]` : message }];
  });
  const snapshot = {
    organization: target.organization,
    project: repository.project?.name ?? target.project,
    projectId: repository.project?.id ?? target.project,
    repository: repository.name ?? target.repository,
    repositoryId: repository.id ?? target.repository,
    prId,
    title: typeof pr.title === 'string' ? pr.title : '',
    description: description.length > DESCRIPTION_LIMIT ? description.slice(0, DESCRIPTION_LIMIT) + '\n[description truncated by AZPR]' : description,
    status: versions.status,
    isDraft: pr.isDraft === true,
    sourceRef: pr.sourceRefName ?? '',
    targetRef: pr.targetRefName ?? '',
    head: versions.head,
    base: versions.base,
    baseKind: versions.baseKind,
    iteration: versions.iteration,
    scope: 'pr',
    files: [...files.keys()],
    changes: [...files.values()],
    commits: commitList,
    filesComplete: complete === true,
    snapshotWarnings: warnings,
  };
  if (complete === true && plain === true && Number.isInteger(versions.iteration)) WHOLE.add(snapshot);
  if (!listing) return snapshot;
  LISTINGS.set(snapshot, { files: listedFiles(changes), plain: plain === true,
    iterations: iterations.filter(item => Number.isInteger(item?.id))
      .map(item => ({ id: item.id, source: commitOf(item.sourceRefCommit?.commitId), common: commitOf(item.commonRefCommit?.commitId) })) });
  return snapshot;
}

/**
 * Whether an error of the client says that no file is at the path that was asked for, in the commit that was asked
 * for: Azure DevOps' own 404 for an item (TF401174; measured for a file that is not there and for a file in a folder
 * that is not there). A 404 for the repository (TF401019), for the commit (TF401029), or one that names nothing of
 * the kind is none: it says nothing of the file.
 */
export const noSuchFile = error => error?.kind === 'not-found' && error.code === 'GitItemNotFoundException';

/** A thread's live comments, and the one that opened it where that is among them: comment 1, or without such a number the first without a parent. */
function commentsOf(thread) {
  const comments = Array.isArray(thread?.comments) ? thread.comments : [];
  const live = comments.filter(comment => comment?.isDeleted !== true && typeof comment?.content === 'string');
  return { live, opener: comments.some(comment => comment?.id === 1) ? live.find(comment => comment.id === 1) : live.find(comment => !(comment.parentCommentId > 0)) };
}

/**
 * Each AZPR marker in the live comments of live threads, with what `value` takes of the thread and comment that carry
 * it. AZPR opens a thread with the comment that carries its marker, so a thread whose opening comment holds a marker
 * is that marker's, wherever the threads are listed: a reply elsewhere that quotes the comment, marker and all,
 * decides only where no opening comment holds it. A thread has one opener: comment 1, as `deletedThreads` takes it
 * (none where it is gone); where the comments carry no such number, the first live comment without a parent, as
 * `discussionDigest` takes it. Otherwise the first thread listed wins.
 */
function markerPlaces(threads, value) {
  const opened = new Map(), quoted = new Map();
  for (const thread of threads) {
    if (thread?.isDeleted === true) continue;
    const { live, opener } = commentsOf(thread);
    for (const comment of live) {
      const found = comment === opener ? opened : quoted;
      for (const match of comment.content.matchAll(MARKER_PATTERN)) {
        if (!found.has(match[0])) found.set(match[0], value(thread, comment));
      }
    }
  }
  for (const [marker, found] of quoted) if (!opened.has(marker)) opened.set(marker, found);
  return opened;
}

/** Every existing AZPR marker on the PR, mapped to the thread that carries it (`markerPlaces`). */
export const markersInThreads = threads => markerPlaces(threads, thread => thread.id);

/** The AZPR markers each live thread holds in its live comments, by thread: AZPR's comments on the PR, thread by thread. */
export function threadMarkers(threads) {
  const found = new Map();
  for (const thread of threads) {
    if (thread?.isDeleted === true) continue;
    const markers = commentsOf(thread).live.flatMap(comment => [...comment.content.matchAll(MARKER_PATTERN)].map(match => match[0]));
    if (markers.length) found.set(thread.id, new Set(markers));
  }
  return found;
}

/** The text of the live comment that carries each marker, found as markersInThreads finds its thread. */
export const markerTexts = threads => markerPlaces(threads, (thread, comment) => comment.content);

// The states of a thread that nobody closed, as the REST API writes them and as the numbers of its enumeration.
const OPEN_THREAD = new Set(['active', 'pending', 1, 6]);
/**
 * The threads that are still open on the PR and that AZPR opened: neither deleted nor resolved or closed by anyone, and
 * the comment that opened each is still there with its marker. By ID, with the markers of that comment. A reply that
 * quotes a marker makes no thread AZPR's, and a marker that the opening comments of several threads hold says of none
 * of them whose it is: it is left out of all.
 */
export function openThreads(threads) {
  const open = new Map(), holders = new Map();
  for (const thread of threads) {
    if (thread?.isDeleted === true) continue;
    const markers = new Set((commentsOf(thread).opener?.content ?? '').match(MARKER_PATTERN));
    for (const marker of markers) holders.set(marker, (holders.get(marker) ?? 0) + 1);
    if (markers.size && OPEN_THREAD.has(typeof thread?.status === 'string' ? thread.status.toLowerCase() : thread?.status)) open.set(thread.id, markers);
  }
  for (const [id, markers] of open) {
    for (const marker of markers) if (holders.get(marker) > 1) markers.delete(marker);
    if (!markers.size) open.delete(id);
  }
  return open;
}

/**
 * What the address of a thread needs besides its ID (`threadPage`), by that ID: the file it stands on, where that is
 * among `files`, those the PR's Files tab shows (for any other path the tab shows nothing); otherwise the second its
 * opening comment was posted in, as the overview names a comment by it. Comments of one second share that name, and the
 * overview marks them all and stops at one: where another comment on the PR has it too, or no date can be read,
 * nothing is said.
 */
export function threadPlaces(threads, files) {
  const second = comment => (typeof comment?.publishedDate === 'string' ? Math.floor(Date.parse(comment.publishedDate) / 1000) : NaN);
  const byId = new Map(threads.map(thread => [thread?.id, thread])), named = new Map();
  for (const at of threads.flatMap(thread => (Array.isArray(thread?.comments) ? thread.comments : [])).map(second)) named.set(at, (named.get(at) ?? 0) + 1);
  return id => {
    const thread = byId.get(id), path = thread?.threadContext?.filePath, posted = second(commentsOf(thread).opener);
    if (files.has(path)) return { path };
    return posted && named.get(posted) === 1 ? { posted } : {};
  };
}

/**
 * IDs of threads whose first comment, the one AZPR posts when it creates a
 * thread, was deleted on the PR. Azure DevOps keeps listing such a thread
 * (flagged deleted once no comment is left) but drops the deleted comment's
 * content, so its marker is gone and only the thread ID identifies it.
 */
export function deletedThreads(threads) {
  const deleted = new Set();
  for (const thread of threads) {
    const first = Array.isArray(thread?.comments) ? thread.comments.find(comment => comment?.id === 1) : undefined;
    if (Number.isSafeInteger(thread?.id) && (thread.isDeleted === true || first?.isDeleted === true)) deleted.add(thread.id);
  }
  return deleted;
}

/** Git's heuristic: a NUL byte in the first 8000 bytes means binary content. */
export const isBinary = bytes => bytes.subarray(0, 8000).includes(0);

function retryAfterMs(header) {
  if (!header) return undefined;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, MAX_RETRY_AFTER_MS) : undefined;
}

// Fetch error codes; FailedToOpenSocket is Bun's own.
// ERR_PROXY_TUNNEL: the proxy refused the CONNECT tunnel, so nothing reached Azure DevOps.
const NOT_SENT_CODES = /^(?:ECONNREFUSED|FailedToOpenSocket|ENOTFOUND|EAI_AGAIN|ERR_PROXY_TUNNEL)$/;
const UNREACHABLE_CODES = /^(?:ECONNREFUSED|FailedToOpenSocket|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH)$/;
const CERTIFICATE_CODES = /^(?:UNABLE_TO_GET_ISSUER_CERT(?:_LOCALLY)?|UNABLE_TO_VERIFY_LEAF_SIGNATURE|SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT|CERT_[A-Z_]+|ERR_TLS_CERT_ALTNAME_INVALID)$/;
// Azure DevOps marks every response it serves; a proxy's own answer does not carry this header.
const fromAzure = headers => typeof headers?.get === 'function' && headers.get('x-tfs-processid') !== null;

/** PEM certificate blocks of a CA bundle; other text in the file is ignored. */
export const pemCertificates = text => String(text).match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];

/** A proxy as reports and messages show it: scheme, host and port, never credentials. */
export function proxyLabel(proxy) {
  const url = new URL(proxy);
  return `${url.protocol}//${url.hostname}:${url.port || (url.protocol === 'https:' ? '443' : '80')}`;
}

/**
 * Per-request fetch options for azure.proxy, azure.caFile and azure.verifyTls
 * (Bun's fetch; see host.mjs). Extra CA certificates join the built-in roots,
 * because `tls.ca` alone replaces them.
 */
export function fetchTransport({ proxy = '', caCertificates = [], verifyTls = true } = {}) {
  return {
    ...(proxy ? { proxy } : {}),
    ...(!verifyTls ? { tls: { rejectUnauthorized: false } } : caCertificates.length ? { tls: { ca: [...rootCertificates, ...caCertificates] } } : {}),
  };
}

/**
 * Azure DevOps REST client. The PAT is turned into the Basic credential once
 * and never appears in a message, record or error.
 * @param {object} options
 * @param {string} options.organization
 * @param {string} options.pat
 * @param {ReturnType<import('./tool-queue.mjs').createToolQueue>} options.queue
 * @param {ReturnType<typeof fetchTransport>} [options.transport] proxy and TLS options for every request
 */
export function createAzureClient({ organization, pat, baseUrl = DEFAULT_BASE_URL, maxArchiveBytes = MAX_ARCHIVE_BYTES, queue, retryDelayMs = 1000, onCall, fetch: fetchImpl = globalThis.fetch, transport = {} }) {
  const authorization = 'Basic ' + Buffer.from(':' + pat, 'utf8').toString('base64');
  const root = `${restBaseUrl(baseUrl === DEFAULT_BASE_URL ? undefined : baseUrl)}/${encodeURIComponent(organization)}`;
  const proxyName = transport.proxy ? proxyLabel(transport.proxy) : '';

  /** An answer from a proxy or gateway instead of Azure DevOps; `forwarded` is false when it refused the tunnel. */
  function intermediaryFailure(status, label, method, forwarded = true) {
    if (status === 407) {
      return new AzureError(`A proxy refused ${label}: it requires authentication (HTTP 407).`, { kind: 'proxy', status,
        hint: 'Put the proxy user name and password in azure.proxy (http://user:password@host:port, percent-encoded) and restart the OpenCode service (opencode service restart).' });
    }
    // A gateway that already forwarded a write may have delivered it.
    return new AzureError(`A proxy or gateway answered ${label} with HTTP ${status} instead of Azure DevOps (no Azure DevOps response headers).`, {
      kind: 'proxy', status, transient: status === 429 || status >= 500, uncertain: forwarded && method !== 'GET' && status >= 500,
      hint: proxyName ? `Check that the proxy ${proxyName} (azure.proxy) allows dev.azure.com.`
        : 'Check the proxy or firewall between OpenCode and dev.azure.com; set azure.proxy if this network requires one.' });
  }

  function httpFailure(status, body, label, headers, method = 'GET') {
    if (status === 407 || (status >= 400 && !fromAzure(headers))) return intermediaryFailure(status, label, method);
    const code = clean(body?.typeKey || String(body?.typeName ?? '').split(',')[0].split('.').at(-1));
    const detail = clean(body?.message);
    const suffix = `${code ? ` ${code}` : ''}${detail ? `: ${detail}` : ''}`;
    if (status === 203 || status === 401 || (status >= 300 && status < 400)) {
      return new AzureError(`Azure DevOps rejected the PAT for organization "${organization}" (HTTP ${status}). Check that the PAT (azure.pat, or the file named by azure.patFile) is valid, not expired and created for this organization, then restart the OpenCode service (opencode service restart).`, { kind: 'auth', status });
    }
    if (status === 403) return new AzureError(`Azure DevOps refused ${label} (HTTP 403${suffix}). The PAT needs Code (Read) and Pull Request Threads (Read & write) for this organization.`, { kind: 'permission', status, code });
    if (status === 404) return new AzureError(`Azure DevOps could not find ${label} (HTTP 404${suffix}).`, { kind: 'not-found', status, code });
    if (status === 429) return new AzureError(`Azure DevOps throttled ${label} (HTTP 429${suffix}).`, { kind: 'throttled', status, code, transient: true, retryAfterMs: retryAfterMs(headers?.get?.('retry-after')) });
    if (status >= 500) return new AzureError(`Azure DevOps failed ${label} (HTTP ${status}${suffix}).`, { kind: 'server', status, code, transient: true, retryAfterMs: retryAfterMs(headers?.get?.('retry-after')) });
    if (status === 400) return new AzureError(`Azure DevOps rejected ${label} as invalid (HTTP 400${suffix}).`, { kind: 'bad-request', status, code });
    if (status === 409 || status === 412) return new AzureError(`Azure DevOps reported a conflict for ${label} (HTTP ${status}${suffix}).`, { kind: 'conflict', status, code });
    return new AzureError(`Azure DevOps returned HTTP ${status} for ${label}${suffix}.`, { kind: 'unexpected', status, code });
  }

  async function send({ method, url, body, accept, maxBytes = MAX_FILE_BYTES }, label, signal) {
    let response;
    try {
      response = await fetchImpl(url, {
        // Bun's fetch gives up on its own after five to six minutes without data (370 s in Bun
        // 1.4.4); the queue's per-call timeout (azure.callTimeoutSeconds, up to 30 minutes) aborts through
        // `signal` instead. Node's fetch ignores the option.
        method, redirect: 'manual', signal, timeout: false,
        headers: { authorization, accept: accept === 'json' ? 'application/json' : 'application/octet-stream',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        ...transport,
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : error;
      const code = error?.cause?.code ?? error?.code;
      const known = typeof code === 'string' ? code : '';
      // Bun 1.4.4 (OpenCode 2.1.3 and later) rejects with the proxy's status when it refuses the
      // CONNECT tunnel; Bun 1.4.2 returned that answer as a response.
      const tunnelStatus = known === 'ERR_PROXY_TUNNEL' ? error?.status ?? error?.cause?.status : undefined;
      if (Number.isInteger(tunnelStatus) && tunnelStatus >= 400) throw intermediaryFailure(tunnelStatus, label, method, false);
      // A rejected certificate fails the handshake before anything is sent; retrying cannot help.
      if (CERTIFICATE_CODES.test(known)) {
        throw new AzureError(`Azure DevOps ${label} failed: the server's TLS certificate was not accepted (${clean(known)}).`, { kind: 'tls', code: known, cause: error,
          hint: 'If a proxy inspects HTTPS, set azure.caFile to its root CA certificate (PEM) and restart the OpenCode service (opencode service restart).' });
      }
      throw new AzureError(`Azure DevOps ${label} failed: network error${code ? ` (${clean(code)})` : ''}.`, { kind: 'network', transient: true, cause: error,
        uncertain: method !== 'GET' && !NOT_SENT_CODES.test(known),
        ...(UNREACHABLE_CODES.test(known) ? { hint: proxyName ? `Check that the proxy ${proxyName} (azure.proxy) is reachable.`
          : 'If this network reaches dev.azure.com only through a proxy, set azure.proxy.' } : {}) });
    }
    const type = response.headers.get('content-type') ?? '';
    if (response.status < 200 || response.status >= 300 || response.status === 203) {
      let detail;
      try { detail = /json/i.test(type) ? await response.json() : (await response.arrayBuffer(), undefined); } catch { detail = undefined; }
      throw httpFailure(response.status, detail, label, response.headers, method);
    }
    if (accept === 'json') {
      // A sign-in page instead of JSON means the credential was not accepted; a page from elsewhere came from a proxy.
      if (!/json/i.test(type)) {
        await response.arrayBuffer().catch(() => {});
        throw fromAzure(response.headers) ? httpFailure(203, undefined, label) : intermediaryFailure(response.status, label, method);
      }
      try { return await response.json(); }
      catch (error) {
        // The status said that a write was carried out; only what it made is unknown.
        throw new AzureError(`Azure DevOps returned unreadable JSON for ${label}.`, { kind: 'network', transient: true, uncertain: method !== 'GET', cause: error });
      }
    }
    // A page that Azure DevOps did not send is no file: a proxy answered the download itself.
    if (/^\s*(?:text\/html|application\/xhtml\+xml)\s*(?:;|$)/i.test(type) && !fromAzure(response.headers)) {
      await response.body?.cancel?.().catch(() => {});
      throw intermediaryFailure(response.status, label, method);
    }
    const length = Number(response.headers.get('content-length'));
    if (Number.isFinite(length) && length > maxBytes) {
      await response.body?.cancel?.().catch(() => {});
      return { tooLarge: true, size: length };
    }
    // A connection that breaks inside the body is a network error like one that breaks before it. A stop or a
    // timeout needs no word here: the queue has answered the call with it by then, and nothing reads this error.
    const received = reading => reading.catch(error => {
      const code = error?.cause?.code ?? error?.code;
      throw new AzureError(`Azure DevOps ${label} failed: network error${code ? ` (${clean(code)})` : ''}.`, { kind: 'network', transient: true, uncertain: method !== 'GET', cause: error });
    });
    // Stop reading once the limit is passed; a missing or wrong length cannot exhaust memory.
    if (!response.body?.getReader) {
      const bytes = new Uint8Array(await received(response.arrayBuffer()));
      return bytes.length > maxBytes ? { tooLarge: true, size: bytes.length } : { bytes };
    }
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await received(reader.read());
      if (done) break;
      size += value.length;
      if (size > maxBytes) { await reader.cancel().catch(() => {}); return { tooLarge: true, size }; }
      chunks.push(value);
    }
    const joined = Buffer.concat(chunks, size);
    return { bytes: new Uint8Array(joined.buffer, joined.byteOffset, joined.byteLength) };
  }

  /**
   * One REST call through the shared queue. Reads retry transient failures
   * (network, timeout, throttling, 5xx) twice; writes are never repeated
   * because publication resolves uncertainty by reading markers back.
   * `signal` also ends a call that only its caller waits for (a tool call
   * the host stopped); a call whose result several callers share takes none.
   * `retries` is how often a read is repeated: none where a person waits for the answer.
   */
  async function request(run, { method = 'GET', path, query = {}, body, accept = 'json', maxBytes, label, record = {}, signal, retries = READ_RETRIES }) {
    const url = new URL(`${root}/${path}`);
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    url.searchParams.set('api-version', API_VERSION);
    const retry = method === 'GET';
    const stop = signal ? AbortSignal.any([run.controller.signal, signal]) : run.controller.signal;
    for (let attempt = 1; ; attempt++) {
      run.azureCalls = (run.azureCalls ?? 0) + 1;
      const started = performance.now();
      const entry = { method, call: label, ...record, attempt };
      try {
        const value = await queue.run(aborting => send({ method, url, body, accept, maxBytes }, label, aborting), { signal: stop, label: `Azure DevOps ${label}` });
        onCall?.(run, { ...entry, ok: true, durationMs: Math.round(performance.now() - started),
          ...(value?.bytes ? { bytes: value.bytes.length } : value?.tooLarge ? { bytes: value.size, tooLarge: true } : {}) });
        return value;
      } catch (caught) {
        if (stop.aborted) throw caught;
        const error = caught instanceof AzureError ? caught : caught?.timeout
          ? new AzureError(`Azure DevOps ${label} did not finish within the per-call timeout.`, { kind: 'timeout', transient: true, uncertain: method !== 'GET', cause: caught })
          : new AzureError(`Azure DevOps ${label} failed: ${clean(caught?.message ?? caught)}`, { kind: 'unexpected', cause: caught });
        const again = retry && error.transient && attempt <= retries;
        onCall?.(run, { ...entry, ok: false, durationMs: Math.round(performance.now() - started), status: error.status, kind: error.kind,
          error: error.message.slice(0, 300), transient: error.transient, willRetry: again });
        if (again) {
          run.azureRetries = (run.azureRetries ?? 0) + 1;
          await pause(Math.max(retryDelayMs * (attempt === 1 ? 1 : 3), error.retryAfterMs ?? 0), stop);
          continue;
        }
        if (attempt > 1) error.message = `${error.message.replace(/\.$/, '')} after ${attempt} attempts.`;
        if (error.hint) error.message += ` ${error.hint}`;
        throw error;
      }
    }
  }

  const repo = snapshot => `${encodeURIComponent(snapshot.projectId)}/_apis/git/repositories/${encodeURIComponent(snapshot.repositoryId)}`;
  const pullRequest = snapshot => `${repo(snapshot)}/pullRequests/${snapshot.prId}`;

  async function iterations(run, snapshot) {
    const result = await request(run, { path: `${pullRequest(snapshot)}/iterations`, label: 'PR iterations' });
    if (!Array.isArray(result?.value)) throw new AzureError('Azure DevOps returned no iteration list.');
    return result.value;
  }

  /**
   * All changes of one iteration against its merge base, or with `compareTo` against that earlier iteration, paged at
   * the API maximum; every page names the same comparison. `complete` is false only where the list was cut at the
   * page limit. `plain` says more, for a review of what changed since an earlier one, which relies on its lists
   * being whole: every page but the last named the page that continues it (`nextSkip` the number of entries read so
   * far, `nextTop` a whole number above zero, as Azure DevOps answers), every page that another one named held an
   * entry, and the last named no further page (`endsPlainly`). It asks for no other page than `complete` does. What a
   * review without the flag gives its models goes by `complete` alone; that the PR can be wrapped up takes both.
   */
  async function iterationChanges(run, snapshot, iteration, compareTo) {
    const changes = [];
    let skip = 0;
    let plain = true;
    for (let page = 0; page < MAX_CHANGE_PAGES; page++) {
      const result = await request(run, { path: `${pullRequest(snapshot)}/iterations/${iteration}/changes`, query: { $top: CHANGE_PAGE, $skip: skip || undefined, $compareTo: compareTo },
        label: compareTo ? `PR changes since iteration ${compareTo}` : 'PR changes', record: { skip, ...(compareTo ? { compareTo } : {}) } });
      const entries = Array.isArray(result?.changeEntries) ? result.changeEntries : null;
      if (!entries) throw new AzureError('Azure DevOps returned no change list.');
      changes.push(...entries);
      const next = Number(result.nextSkip);
      // A page that the one before it named and that holds nothing continues nothing: the list is not shown whole.
      if (!entries.length || !Number.isInteger(next) || next <= skip) return { changes, complete: true, plain: plain && endsPlainly(result) && (page === 0 || entries.length > 0) };
      if (result.nextSkip !== changes.length || !Number.isInteger(result.nextTop) || result.nextTop < 1) plain = false;
      skip = next;
    }
    return { changes, complete: false, plain: false };
  }

  /** The PR's commits with their messages (newest first); null when they cannot be read. */
  async function pullRequestCommits(run, scope) {
    try {
      const result = await request(run, { path: `${pullRequest(scope)}/commits`, query: { $top: COMMIT_LIMIT }, label: 'PR commits' });
      return Array.isArray(result?.value) ? result.value : null;
    } catch (error) {
      if (run.controller.signal.aborted) throw error;
      return null;
    }
  }

  /** One file at a commit, with what `decode` makes of its bytes; a binary or oversized one says so instead. */
  async function fetchFile(run, snapshot, path, version, decode) {
    const result = await request(run, { path: `${repo(snapshot)}/items`, accept: 'bytes', label: `file ${path}`, record: { path, version: version.slice(0, 12) },
      query: { path, 'versionDescriptor.version': version, 'versionDescriptor.versionType': 'commit', download: false } });
    if (result.tooLarge) return { path, version, tooLarge: true, size: result.size };
    if (isBinary(result.bytes)) return { path, version, binary: true, size: result.bytes.length };
    return { path, version, ...decode(result.bytes), size: result.bytes.length };
  }

  /** Exact bytes of one file at a commit, cached per run. */
  async function readFile(run, snapshot, path, version) {
    const normalized = normalizePath(path);
    const key = `${version}\n${normalized}`;
    const cache = run.fileCache ??= { entries: new Map(), characters: 0 };
    if (cache.entries.has(key)) return cache.entries.get(key);
    const pending = fetchFile(run, snapshot, normalized, version, bytes => ({ text: new TextDecoder('utf-8').decode(bytes) }));
    cache.entries.set(key, pending);
    pending.then(file => {
      cache.characters += file.text?.length ?? 0;
      if (cache.characters > FILE_CACHE_CHARACTERS) { cache.entries.delete(key); cache.characters -= file.text?.length ?? 0; }
    }, () => cache.entries.delete(key));
    return pending;
  }

  return {
    /**
     * Whether Azure DevOps accepts the PAT for this organization and lets it read code: one small read that
     * needs no project (at most one pull request of the organization), for setup. It is sent once, since a
     * person waits for the answer; an AzureError says by its kind what was refused.
     */
    async access(run) {
      const result = await request(run, { path: '_apis/git/pullrequests', query: { $top: 1 }, label: 'pull request list', retries: 0 });
      if (!Array.isArray(result?.value)) throw new AzureError('Azure DevOps returned no pull request list.');
    },
    /**
     * Read the PR, its latest iteration and every changed file into a runtime-owned snapshot. `listing`: also keep
     * what the snapshot was built from beside it (`listingOf`), as a review made with `--since` needs it. `beside`: a
     * caller whose next reads do not need the commit messages starts them there, while the commit list is read. It is
     * handed the snapshot without those messages, and is not called where none can be built. The reads before the
     * commit list stay one after another: each needs what the one before it answered, and the commit list itself
     * waits for them so that nothing is asked for after one of them failed.
     */
    async snapshot(run, target, { listing = false, beside } = {}) {
      const pr = await request(run, { path: `${encodeURIComponent(target.project)}/_apis/git/repositories/${encodeURIComponent(target.repository)}/pullRequests/${target.pullRequestId}`, label: 'PR' });
      const scope = { projectId: pr?.repository?.project?.id ?? target.project, repositoryId: pr?.repository?.id ?? target.repository, prId: target.pullRequestId };
      const all = await iterations(run, scope);
      const latest = latestIteration(all);
      const listed = latest ? await iterationChanges(run, scope, latest.id) : { changes: [], complete: true, plain: true };
      const build = commits => buildSnapshot({ pr, iterations: all, ...listed, commits }, target, { listing });
      const commits = pullRequestCommits(run, scope);
      if (beside) {
        let early;
        try { early = build([]); } catch { /* The build below says it, once the commit list has ended. */ }
        if (early) beside(early);
      }
      return build(await commits);
    },
    /**
     * What Azure DevOps lists as changed between two iterations of the PR (`from` earlier than `to`): the files by
     * path, with `complete` false where the list was cut at its page limit. For a review of what changed since an
     * earlier one also every entry as listed (`entries`: a path that several give stands in each), every path they
     * name in any path field (`named`), the paths of each that names more than one (`renames`) and whether the pages
     * continued each other to a plain end (`plain`).
     */
    async changesBetween(run, snapshot, from, to) {
      if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 1 || to <= from) throw new AzureError('There are no two iterations to compare.');
      const listed = await iterationChanges(run, snapshot, to, from);
      return { files: [...changedFiles(listed.changes).values()], complete: listed.complete, entries: listed.changes.map(listedFile).filter(Boolean), named: namedPaths(listed.changes), renames: renamedPaths(listed.changes), plain: listed.plain };
    },
    /**
     * The change list of one iteration of the PR against its own common commit, as Azure DevOps lists it now: its
     * files with their blob IDs (`listedFiles`) and whether its pages continued each other to a plain end.
     */
    async iterationList(run, snapshot, iteration) {
      if (!Number.isSafeInteger(iteration) || iteration < 1) throw new AzureError('There is no such iteration to list.');
      const listed = await iterationChanges(run, snapshot, iteration);
      return { files: listedFiles(listed.changes), plain: listed.plain };
    },
    /**
     * Whether Azure DevOps has two commits of the repository to compare (`base` to `target`): the two ends its answer
     * names, null for one it does not name; `missing` where it says that a commit does not exist.
     */
    async commitsCompared(run, snapshot, base, target) {
      let result;
      try {
        result = await request(run, { path: `${repo(snapshot)}/diffs/commits`, label: 'commit comparison', record: { base: String(base).slice(0, 12), target: String(target).slice(0, 12) },
          query: { baseVersion: base, baseVersionType: 'commit', targetVersion: target, targetVersionType: 'commit', $top: 1 } });
      } catch (error) {
        if (error?.kind === 'not-found' && error.code === 'GitCommitDoesNotExistException') return { missing: true };
        throw error;
      }
      return { base: commitOf(result?.baseCommit), target: commitOf(result?.targetCommit) };
    },
    /** Fresh status and versions, used for the final recheck and before posting. */
    async versions(run, snapshot) {
      const [pr, all] = await Promise.all([request(run, { path: pullRequest(snapshot), label: 'PR' }), iterations(run, snapshot)]);
      if (Number(pr?.pullRequestId) !== snapshot.prId) throw new AzureError('The fresh PR read returned a different PR.');
      const now = prVersions(pr, all);
      if (!now.head) throw new AzureError('The fresh PR read has no source commit.');
      return now;
    },
    readFile,
    /**
     * A file's bytes at a commit as they are, one character each (`latin1`), for what must compare them exactly: text
     * decoding drops a byte order mark and reads bytes that are no UTF-8 as one replacement character. Not cached;
     * a binary or oversized file says so (`binary`, `tooLarge`).
     */
    async fileBytes(run, snapshot, path, version) {
      return fetchFile(run, snapshot, normalizePath(path), version, bytes => ({ latin1: Buffer.from(bytes).toString('latin1') }));
    },
    /** File text at a commit; binary and oversized files are errors here. */
    async fileContent(run, snapshot, path, version) {
      const file = await readFile(run, snapshot, path, version);
      if (file.binary) throw new AzureError(`${file.path} is a binary file at ${version.slice(0, 12)}.`, { kind: 'binary' });
      if (file.tooLarge) throw new AzureError(`${file.path} is larger than ${MAX_FILE_BYTES / 1048576} MB at ${version.slice(0, 12)}.`, { kind: 'too-large' });
      return file.text;
    },
    /**
     * Folder entries at a commit; a recursive listing is read once per run and
     * shared, so only a listing of one level ends with its caller's `signal`.
     */
    async listItems(run, snapshot, path, version, recursive = false, signal) {
      const scope = normalizePath(path);
      const read = async own => {
        const result = await request(run, { path: `${repo(snapshot)}/items`, label: `folder ${scope}`, record: { path: scope, version: version.slice(0, 12), ...(recursive ? { recursive: true } : {}) },
          query: { scopePath: scope, recursionLevel: recursive ? 'Full' : 'OneLevel', 'versionDescriptor.version': version, 'versionDescriptor.versionType': 'commit' }, signal: own });
        if (!Array.isArray(result?.value)) throw new AzureError('Azure DevOps returned no item list.');
        return result.value;
      };
      if (!recursive) return read(signal);
      const cache = run.listCache ??= new Map(), key = `${version}\n${scope}`;
      if (!cache.has(key)) {
        const pending = read();
        cache.set(key, pending);
        pending.catch(() => cache.delete(key));
      }
      return cache.get(key);
    },
    /** The whole repository at a commit as one zip; `tooLarge` above maxArchiveBytes. */
    async archive(run, snapshot, version) {
      const result = await request(run, { path: `${repo(snapshot)}/items`, accept: 'bytes', maxBytes: maxArchiveBytes, label: 'repository archive', record: { version: version.slice(0, 12) },
        query: { scopePath: '/', recursionLevel: 'Full', $format: 'zip', 'versionDescriptor.version': version, 'versionDescriptor.versionType': 'commit' } });
      return result.tooLarge ? { tooLarge: true, size: result.size } : { bytes: result.bytes };
    },
    /** Every thread on the PR (one call; the API returns all of them). `signal` ends this caller's read early. */
    async threads(run, snapshot, signal) {
      const result = await request(run, { path: `${pullRequest(snapshot)}/threads`, label: 'PR threads', signal });
      if (!Array.isArray(result?.value)) throw new AzureError('Azure DevOps returned no thread list; existing comments could not be checked.');
      return result.value;
    },
    /** Create one thread with exactly the saved content. Never retried. */
    async createThread(run, snapshot, item) {
      const body = { comments: [{ parentCommentId: 0, content: item.content, commentType: 1 }], status: 1 };
      if (item.kind !== 'summary') {
        body.threadContext = { filePath: item.path, rightFileStart: { line: item.startLine, offset: item.startOffset },
          rightFileEnd: { line: item.endLine, offset: item.endOffset } };
      }
      const thread = await request(run, { method: 'POST', path: `${pullRequest(snapshot)}/threads`, body, label: 'thread creation',
        record: { kind: item.kind ?? 'inline', ...(item.path ? { path: item.path, startLine: item.startLine, endLine: item.endLine } : {}), contentCharacters: item.content.length } });
      const threadId = Number(thread?.id);
      if (!Number.isSafeInteger(threadId) || threadId < 1) {
        throw new AzureError('Thread creation returned no thread ID; the comment may or may not exist.', { uncertain: true });
      }
      const returned = Array.isArray(thread.comments) ? thread.comments[0]?.content : undefined;
      return { threadId, contentMatches: returned === undefined ? null : returned === item.content };
    },
  };
}
