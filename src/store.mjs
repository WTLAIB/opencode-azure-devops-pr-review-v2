/**
 * Durable private state: completed reviews (with plans and publication
 * ledgers), their comment data, undelivered receipts, the reviewer sessions
 * kept from unfinished runs, publication attempts per PR and the records of
 * runs under way.
 *
 * Reviews survive an OpenCode restart so /pr-comment works afterwards in the
 * original conversation. The newest `limit` reviews are kept; older ones and
 * orphaned data are removed. Several OpenCode processes may share this
 * directory, so cleanup only touches clearly stale or evicted entries.
 */
import { createHash, randomUUID } from 'node:crypto';
import { constants as fsConstants, readFileSync } from 'node:fs';
import { chmod, link, mkdir, open, readdir, readFile, rename, rm, stat, writeFile, lstat } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { deepFreeze } from './config.mjs';

export const REVIEW_LIMIT = 20;
const METRICS_LIMIT = 20;
/** A boot ID as Linux writes it (`/proc/sys/kernel/random/boot_id`): a UUID in lower case. */
export const BOOT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RECEIPT_LIMIT = 50;
const STALE_DATA_MS = 24 * 60 * 60 * 1000;
const FORMAT = 1;
// What a publication does not change of its review: the review's result, what its sessions read and the plan it posts.
// Everything else is written anew by every save, a field that a later version adds too. `commentEvidence` is not one of
// them: a planner's tool call that ends late still adds to it.
const FIXED = new Set(['snapshot', 'final', 'toolText', 'plan', 'provenance']);
const ATTEMPT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
// Marks a record of sessions that should be gone and could not be deleted. Run and review IDs are hexadecimal.
const RETRY = 'retry';
// The records of runs under way (`runs/`): a run's own (`<id>.json`), and one that a later process claimed to deal
// with it (`<id>.claim.<claimant>.json`, the claimant's identity as base64url-encoded JSON). Anything else there,
// such as the temporary file of a write, is no record.
const RUN_FORMAT = 1;
// What a file system without hard links answers to `link`.
const NO_HARD_LINKS = ['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV'];
const REVIEW_FILE = /^[a-f0-9]{8}\.json$/;
const RUN_NAME = /^([a-f0-9]{8})\.json$/, CLAIM_NAME = /^([a-f0-9]{8})\.claim\.([A-Za-z0-9_-]+)\.json$/;

// The start time of a process (field 22 of /proc/<pid>/stat, in clock ticks since the boot), or undefined where
// the system does not say it. The process's name, field 2, can hold blanks and parentheses: the fields after it
// follow its last ")".
function startOf(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    const start = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
    return /^\d+$/.test(start ?? '') ? start : undefined;
  } catch { return undefined; }
}

/**
 * What tells this process from any other: its pid, the machine's host name and, on Linux, its start time and the
 * boot. A record of a run carries it, so that a later process can tell whether the run's process has ended.
 */
export function processIdentity() {
  const identity = { pid: process.pid, host: hostname() };
  const start = startOf(process.pid);
  if (start) identity.start = start;
  try {
    const boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
    if (BOOT_ID.test(boot)) identity.boot = boot;
  } catch { /* Not Linux: the pid is all there is. */ }
  return identity;
}

/**
 * Whether the process an identity names has ended, as far as this machine can say: 'ended' where its pid is not
 * there, or where the identity has a boot or a start time and the pid's differ (a process of an earlier boot, or
 * a pid another process took since); 'running' where the pid is there and nothing else can be compared, or all of
 * it matches; 'unknown' where it cannot be told (an identity of another form, or a pid that is there whose start
 * time cannot be read). `current` is this process's identity. Only an identity of this machine means anything here.
 */
export function processState(identity, current = processIdentity()) {
  if (!identity || !Number.isSafeInteger(identity.pid) || identity.pid <= 0) return 'unknown';
  if (typeof identity.boot === 'string' && typeof current.boot === 'string' && identity.boot !== current.boot) return 'ended';
  try { process.kill(identity.pid, 0); }
  catch (error) { if (error?.code === 'ESRCH') return 'ended'; if (error?.code !== 'EPERM') return 'unknown'; }
  if (identity.start === undefined) return 'running';
  const start = startOf(identity.pid);
  return start === undefined ? 'unknown' : start === identity.start ? 'running' : 'ended';
}

const text = value => typeof value === 'string' && value.length > 0;
// A run's record as this version writes it, or null: what a later process may act on (delete sessions, deliver a
// receipt) is only what such a record says.
function validRun(value, id) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.format !== RUN_FORMAT || value.run !== id) return null;
  const place = value.place, owner = value.process;
  if (!text(value.mode) || !text(value.conversation) || !text(value.receiptSession) || !place || typeof place !== 'object' || !text(place.directory)) return null;
  if (!owner || typeof owner !== 'object' || !Number.isSafeInteger(owner.pid) || !text(owner.host)) return null;
  // A stage as the writer writes it: a session and its role, a label and a status that are text where they are there,
  // and an attempt after the first.
  const stage = item => item && typeof item === 'object' && !Array.isArray(item) && text(item.sessionID) && text(item.role)
    && (item.label === undefined || text(item.label)) && (item.status === undefined || text(item.status))
    && (item.attempt === undefined || (Number.isSafeInteger(item.attempt) && item.attempt > 1));
  if (!Array.isArray(value.stages) || !value.stages.every(stage)) return null;
  if (value.review !== undefined && !(typeof value.review === 'string' && /^[a-f0-9]{8}$/.test(value.review))) return null;
  return value;
}

export function stateRoot(env = process.env) {
  const base = isAbsolute(env.XDG_STATE_HOME ?? '') ? env.XDG_STATE_HOME : join(homedir(), '.local', 'state');
  return join(base, 'opencode', 'azpr-v2');
}

const ofThisUser = info => { const uid = process.getuid?.(); return uid === undefined || info.uid === uid; };
const checksum = value => createHash('sha256').update(value).digest('hex');
const inside = (root, path) => { const rel = relative(root, path); return rel && !rel.startsWith('..') && !isAbsolute(rel); };

/**
 * Plain JSON form of a review; Sets and Maps become arrays. `closingSessions`
 * (sessions whose deletion was asked for and never answered) is written only
 * when there are any.
 */
export function serializeReview(review) {
  const { data, reportSessions, closingSessions, publication, ...rest } = review;
  return { ...rest, reportSessions: [...(reportSessions ?? [])], ...(closingSessions?.size ? { closingSessions: [...closingSessions] } : {}),
    publication: [...(publication ?? new Map())], dataDirectory: review.dataDirectory ?? null };
}

export function deserializeReview(value) {
  return { ...value, reportSessions: new Set(value.reportSessions ?? []), ...(value.closingSessions ? { closingSessions: new Set(value.closingSessions) } : {}),
    publication: new Map(value.publication ?? []) };
}

/**
 * Run `work(texts)` for a command that saves one review many times (a publication saves it twice for each comment).
 * A save given `texts` makes the text of the `FIXED` fields once. A text stands only for the very value it was made
 * of: a field that was replaced is written anew, and the value is frozen, so that code that changes it in place
 * throws instead of having an earlier text saved. The texts are dropped when `work` ends, however it ends.
 */
export async function withTexts(work) {
  const texts = { kept: new Map() };
  try { return await work(texts); } finally { texts.kept = null; }
}

// A field of a review with its value, as JSON in the body, which the checksum is of (`plain`), and as it stands in
// the file, where the body is a string (`escaped`); null where JSON leaves the field out.
function fieldText(key, value, texts) {
  const earlier = texts.kept?.get(key);
  if (earlier && earlier.value === value) return earlier;
  const json = JSON.stringify(value);
  if (json === undefined) return null;
  const text = `${JSON.stringify(key)}:${json}`;
  const field = { value, plain: Buffer.from(text), escaped: Buffer.from(JSON.stringify(text).slice(1, -1)) };
  if (texts.kept && FIXED.has(key)) {
    if (value !== null && typeof value === 'object') deepFreeze(value);
    texts.kept.set(key, field);
  }
  return field;
}

/** The file of a saved review, byte for byte as a save without `texts` writes it. */
function reviewFile(review, texts) {
  const hash = createHash('sha256').update('{'), pieces = [], comma = Buffer.from(',');
  for (const [key, value] of Object.entries(serializeReview(review))) {
    const field = fieldText(key, value, texts);
    if (!field) continue;
    if (pieces.length) { hash.update(comma); pieces.push(comma); }
    hash.update(field.plain); pieces.push(field.escaped);
  }
  const head = `{"format":${FORMAT},"sha256":"${hash.update('}').digest('hex')}","body":"{`;
  return Buffer.concat([Buffer.from(head), ...pieces, Buffer.from('}"}')]);
}

/**
 * Writes of saved reviews, one at a time per review and in the order asked,
 * so two writes of one record never overlap and an earlier write never lands
 * after a later one. `write(id, action)` queues an action (a save or a
 * removal) and returns its result; a failed action does not stop the next.
 * `latest(id, save)` asks for a save that reads the review only when it
 * starts: a request joins such a save while it waits in the queue, and once it
 * has started, so has already read the review, the next request gets a save of
 * its own after it. Either way a request is carried by a save that starts
 * after it, and the record ends with the latest state asked for.
 */
export function createReviewWrites() {
  const tails = new Map(), waiting = new Map();
  function write(id, action) {
    const result = (tails.get(id) ?? Promise.resolve()).then(action);
    const settled = result.then(() => {}, () => {});
    tails.set(id, settled);
    void settled.then(() => { if (tails.get(id) === settled) tails.delete(id); });
    return result;
  }
  function latest(id, save) {
    if (!waiting.has(id)) waiting.set(id, write(id, () => { waiting.delete(id); return save(); }));
    return waiting.get(id);
  }
  return { write, latest };
}

/**
 * A directory of AZPR's own state: a directory of this user that no one else can write to, so that nothing someone
 * else put there is taken for one of AZPR's records. The state directory itself may be reached through a symbolic
 * link that a person made; what AZPR creates in it may not be one. A directory of this user that others could
 * write to loses that permission, and one whose file system keeps no modes is refused, like anything else.
 */
export async function privateDirectory(path, { link = false } = {}) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const look = () => (link ? stat(path) : lstat(path));
  const own = info => info.isDirectory() && ofThisUser(info);
  let info = await look();
  if (!own(info)) throw new Error(`${path} is not a directory of this user.`);
  if (!(info.mode & 0o022)) return;
  await chmod(path, info.mode & 0o755);
  // A file system that keeps no modes (a CIFS mount without Unix extensions, say) leaves them as they were: there the
  // directory is not AZPR's own, and its files would not be read as AZPR's either.
  info = await look();
  if (!own(info) || (info.mode & 0o022)) throw new Error(`${path} stays writable by others: its file system keeps no modes.`);
}

/**
 * The text of a file of AZPR's own: a regular file of this user that no one else can write to. Where the directory
 * was once open to others, a file someone else put there is not taken for one of AZPR's records (`ENOTOWN`).
 */
async function readOwn(path) {
  // Checked and read through one open file, which is no link and does not wait for a writer (a pipe): what is read
  // is what was checked.
  let handle;
  try { handle = await open(path, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK); }
  catch (error) { if (error?.code === 'ELOOP') throw Object.assign(new Error(`${path} is not a file of AZPR's own.`), { code: 'ENOTOWN' }); throw error; }
  try {
    const info = await handle.stat();
    if (!info.isFile() || !ofThisUser(info) || (info.mode & 0o022)) throw Object.assign(new Error(`${path} is not a file of AZPR's own.`), { code: 'ENOTOWN' });
    return await handle.readFile('utf8');
  } finally { await handle.close(); }
}

async function writeAtomic(path, content) {
  const temporary = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, content, { mode: 0o600 });
  await rename(temporary, path);
}

// One file per command, with no shared index to lose in a concurrent write.
// An automatic comment step replaces its own review's summary in place.
export async function savePerformance(root, summary, signal) {
  const dir = join(root, 'metrics');
  await privateDirectory(dir);
  const key = `azpr-${Date.parse(summary.endedAt)}-${summary.id}.json`;
  const owned = /^azpr-\d{13}-[a-f0-9]{8}\.json$/;
  if (!owned.test(key)) throw new Error('Invalid performance record name.');
  const temporary = join(dir, `.azpr-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(summary, null, 2) + '\n', { mode: 0o600, flag: 'wx', signal });
    signal?.throwIfAborted();
    await rename(temporary, join(dir, key));
  } catch (error) {
    if (error.code !== 'EEXIST') await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  // All writers use the same total order, even for simultaneous completions.
  const records = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (owned.test(entry.name)) records.push(entry.name);
    // A process may have exited between the write and the rename.
    else if (/^\.azpr-[a-f0-9-]{36}\.tmp$/.test(entry.name)) {
      const path = join(dir, entry.name);
      const file = await lstat(path).catch(() => null);
      if (file && Date.now() - file.mtimeMs > STALE_DATA_MS) await rm(path, { force: true });
    }
  }
  for (const old of records.sort().reverse().slice(METRICS_LIMIT)) await rm(join(dir, old), { force: true });
}

/**
 * `onRemove(review)` runs before an evicted or removed review's files are
 * deleted, to delete its reviewer sessions: the review's record is what names
 * them, so it stays until they are dealt with, and a process that ends
 * meanwhile finds the review again. When it returns false (sessions that are
 * still there could not be put on record elsewhere) the review stays for a
 * later attempt; its errors are ignored. `linkedRoot` lets the root be reached
 * through a link a person made; a root of a name that others can predict is
 * not followed through one.
 */
export async function createReviewStore({ root = stateRoot(), limit = REVIEW_LIMIT, now = () => Date.now(), onRemove, linkedRoot = true } = {}) {
  const dirs = { reviews: join(root, 'reviews'), data: join(root, 'data'), receipts: join(root, 'receipts'), sessions: join(root, 'sessions'), attempts: join(root, 'attempts'), runs: join(root, 'runs') };
  await privateDirectory(root, { link: linkedRoot });
  for (const directory of [dirs.reviews, dirs.data, dirs.receipts, dirs.sessions, dirs.attempts]) await privateDirectory(directory);
  // A file made owner-only must read back so: on a file system that shows files with modes of its own (a CIFS mount
  // without Unix extensions, say), no record written here would be read as AZPR's after a restart.
  // A directory that takes no file now says nothing of modes: its writes fail on their own, and receipts say so.
  const probe = join(dirs.sessions, `.probe-${process.pid}-${Date.now()}`);
  const made = await writeFile(probe, '', { mode: 0o600, flag: 'wx' }).then(() => true, () => false);
  if (made) {
    try {
      const info = await lstat(probe);
      if (!info.isFile() || !ofThisUser(info) || (info.mode & 0o022)) throw new Error(`files in ${root} stay writable by others: its file system keeps no modes.`);
    } finally { await rm(probe, { force: true }).catch(() => {}); }
  }
  // The records of runs are new in 0.5.5: where their directory cannot be made, or is not AZPR's own, the rest of the
  // store works as it did, no record of a run is read or written, and each run says that it could not be kept on
  // record.
  const runsUsable = await privateDirectory(dirs.runs).then(() => true, () => false);
  const usableRuns = () => { if (!runsUsable) throw new Error('The directory of run records is not AZPR\'s own, or cannot be made.'); };

  // A saved review from the text of its file, or null where that text is no saved review.
  function parseReview(raw) {
    try {
      const envelope = JSON.parse(raw);
      if (envelope?.format !== FORMAT || typeof envelope.body !== 'string' || checksum(envelope.body) !== envelope.sha256) return null;
      const review = deserializeReview(JSON.parse(envelope.body));
      return typeof review.id === 'string' && typeof review.origin === 'string' ? review : null;
    } catch { return null; }
  }
  async function readReview(file) {
    try { return parseReview(await readOwn(join(dirs.reviews, file))); } catch { return null; }
  }

  const reviewFiles = async () => (await readdir(dirs.reviews)).filter(name => REVIEW_FILE.test(name));
  async function listReviews(files) {
    const reviews = (await Promise.all(files.map(readReview))).filter(Boolean);
    return reviews.sort((a, b) => String(a.completedAt ?? '').localeCompare(String(b.completedAt ?? '')));
  }

  // One record of sessions per key: written, replaced in its place, or removed by an empty list.
  async function recordSessions(key, sessionIDs) {
    const own = (await readdir(dirs.sessions)).filter(name => name.endsWith(`-${key}.json`)).sort();
    const record = own.at(-1) ?? `${new Date(now()).toISOString().replace(/[:.]/g, '-')}-${key}.json`;
    for (const other of own.slice(0, -1)) await rm(join(dirs.sessions, other), { force: true });
    if (sessionIDs.length) await writeAtomic(join(dirs.sessions, record), JSON.stringify(sessionIDs));
    else await rm(join(dirs.sessions, record), { force: true });
  }

  // A record's name ends with its ID; the ID of a record of sessions still to be deleted starts with RETRY.
  const idOf = name => name.slice(name.lastIndexOf('-') + 1, -'.json'.length);
  const isRetry = name => idOf(name).startsWith(RETRY);

  const runFile = name => join(dirs.runs, name);
  const runText = record => JSON.stringify({ ...record, format: RUN_FORMAT });
  const runs = {
    /**
     * Make a run's record, only where no file of its name exists: false where one does (another process's run of
     * that ID). The record is there whole or not at all.
     */
    async create(record) {
      usableRuns();
      const path = runFile(`${record.run}.json`), temporary = `${path}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(temporary, runText(record), { mode: 0o600 });
      try { await link(temporary, path); return true; }
      catch (error) {
        if (error?.code === 'EEXIST') return false;
        // A file system without hard links: created exclusively all the same, though not in one step.
        if (!NO_HARD_LINKS.includes(error?.code)) throw error;
        try { await writeFile(path, runText(record), { mode: 0o600, flag: 'wx' }); return true; }
        catch (again) { if (again?.code === 'EEXIST') return false; throw again; }
      } finally { await rm(temporary, { force: true }).catch(() => { /* The record is made or not; a temporary file left over is no record. */ }); }
    },
    /** Replace a run's own record in one step. */
    write: async record => { usableRuns(); return writeAtomic(runFile(`${record.run}.json`), runText(record)); },
    /** Remove a run's own record, or a claim by its name. */
    remove: async name => { usableRuns(); return rm(runFile(/^[a-f0-9]{8}$/.test(name) ? `${name}.json` : name), { force: true }); },
    /**
     * Every record and claim, oldest name first: { name, id, record, claimant? }. `record` is null where the
     * file is no record of this version (malformed, of another format, unreadable); `claimant` is the identity a
     * claim's name carries, null where it cannot be read. Throws where the directory cannot be read.
     */
    async list() {
      usableRuns();
      const found = [];
      for (const name of (await readdir(dirs.runs)).sort()) {
        const match = RUN_NAME.exec(name) ?? CLAIM_NAME.exec(name);
        if (!match) continue;
        let record = null, claimant;
        try { record = validRun(JSON.parse(await readOwn(runFile(name))), match[1]); } catch { record = null; }
        if (match[2] !== undefined) {
          try { claimant = JSON.parse(Buffer.from(match[2], 'base64url').toString('utf8')); } catch { claimant = null; }
          if (!claimant || typeof claimant !== 'object' || Array.isArray(claimant)) claimant = null;
        }
        found.push({ name, id: match[1], record, ...(match[2] !== undefined ? { claimant } : {}) });
      }
      return found;
    },
    /**
     * Claim a record or a claim for `claimant` by renaming it to a name that carries that identity: the new name,
     * or null where another process renamed it first. Of two that rename the same file, one succeeds.
     */
    async claim(name, claimant) {
      usableRuns();
      const id = (RUN_NAME.exec(name) ?? CLAIM_NAME.exec(name))?.[1];
      if (!id) return null;
      const target = `${id}.claim.${Buffer.from(JSON.stringify(claimant)).toString('base64url')}.json`;
      try { await rename(runFile(name), runFile(target)); return target; }
      catch (error) { if (error?.code === 'ENOENT') return null; throw error; }
    },
    /** The record a claim holds now, or null where it is no record of this version. Throws where it cannot be read. */
    async read(name) {
      usableRuns();
      const id = (RUN_NAME.exec(name) ?? CLAIM_NAME.exec(name))?.[1];
      if (!id) return null;
      const raw = await readOwn(runFile(name));
      try { return validRun(JSON.parse(raw), id); } catch { return null; }
    },
    /**
     * Give a claim up: its record gets the run's own name again, for a later load, unless a record of that name is
     * there meanwhile (a run of the same ID), which is not replaced: the claim then stays.
     */
    release: async name => {
      usableRuns();
      const id = CLAIM_NAME.exec(name)?.[1];
      if (!id) return;
      const target = runFile(`${id}.json`);
      try { await link(runFile(name), target); }
      catch (error) {
        if (error?.code === 'EEXIST' || !NO_HARD_LINKS.includes(error?.code)) throw error;
        // A file system without hard links: the name is free by a look, and taken by a rename.
        if (await lstat(target).then(() => true, () => false)) throw Object.assign(new Error(`${target} exists.`), { code: 'EEXIST' });
        await rename(runFile(name), target);
        return;
      }
      await rm(runFile(name), { force: true });
    },
  };

  /** Remove a review and its data, after `onRemove`; false when `onRemove` kept it. */
  async function removeReview(review) {
    let settled = true;
    try { settled = (await onRemove?.(review)) !== false; } catch { /* Cleanup never fails an eviction. */ }
    if (!settled) return false;
    await rm(join(dirs.reviews, `${review.id}.json`), { force: true });
    if (review.dataDirectory && inside(dirs.data, review.dataDirectory)) await rm(review.dataDirectory, { recursive: true, force: true });
    return true;
  }

  return {
    root, dirs, runs,
    /**
     * Saved reviews, oldest first; reviews beyond the limit are evicted. One that cannot be removed holds back none
     * of the others: a later load finds its record again, or `sweep` its data where the record is gone.
     */
    async load() {
      const reviews = await listReviews(await reviewFiles().catch(() => []));
      const evicted = reviews.slice(0, Math.max(0, reviews.length - limit));
      for (const review of evicted) await removeReview(review).catch(() => {});
      return reviews.slice(evicted.length);
    },
    /** Save a review. With `texts` (`withTexts`) the same bytes are written, and what does not change is made into text once. */
    async save(review, texts) {
      const file = join(dirs.reviews, `${review.id}.json`);
      if (texts) return writeAtomic(file, reviewFile(review, texts));
      const body = JSON.stringify(serializeReview(review));
      await writeAtomic(file, JSON.stringify({ format: FORMAT, sha256: checksum(body), body }));
    },
    /**
     * Remove the oldest reviews on disk beyond the limit; returns the IDs of those it removed with their data.
     * `inUse(id)` names reviews a command is working on, which stay. So does one that cannot be removed, and the
     * ones after it go all the same. One whose record went and whose data did not is not among the IDs: `sweep`
     * removes such data later.
     */
    async enforceLimit(inUse = () => false) {
      const files = await reviewFiles().catch(() => []);
      // No more files than the limit hold no more reviews than that either: none has to be read.
      if (files.length <= limit) return [];
      const reviews = await listReviews(files);
      const evicted = [];
      for (const review of reviews.slice(0, Math.max(0, reviews.length - limit))) {
        if (!inUse(review.id) && await removeReview(review).catch(() => false)) evicted.push(review.id);
      }
      return evicted;
    },
    remove: removeReview,
    /**
     * Delete stale unreferenced data. `loaded` are reviews that `load` has just returned: what one of them names is
     * referenced while its file is there, and where nothing else is stale, no review is read again.
     */
    async sweep(loaded = []) {
      const files = await reviewFiles().catch(() => null);
      if (!files) return [];
      const present = new Set(files);
      const known = new Set(loaded.filter(review => present.has(`${review.id}.json`)).map(review => review.dataDirectory));
      const stale = async path => now() - (await stat(path)).mtimeMs >= STALE_DATA_MS;
      const candidates = [];
      for (const name of await readdir(dirs.data).catch(() => [])) {
        const path = join(dirs.data, name);
        if (!known.has(path) && await stale(path).catch(() => false)) candidates.push(path);
      }
      if (!candidates.length) return [];
      // What a review names is referenced whether or not its file is one of AZPR's own (such a review is not loaded,
      // but a failed inventory says nothing of its data); where a review's file or the directory cannot be read at
      // all, no data is taken for unreferenced.
      // Only a regular file is opened: an entry of another kind (a link, a pipe) leaves the whole sweep for later.
      // The files are listed again here, as late as can be: a review that another process saved since the first list
      // names data that is in use.
      const referenced = new Set();
      try {
        for (const name of await reviewFiles()) {
          let raw;
          try {
            if (!(await lstat(join(dirs.reviews, name))).isFile()) return [];
            raw = await readFile(join(dirs.reviews, name), 'utf8');
          } catch (error) { if (error?.code === 'ENOENT') continue; throw error; }
          const directory = parseReview(raw)?.dataDirectory;
          if (directory) referenced.add(directory);
        }
      } catch { return []; }
      const removed = [];
      for (const path of candidates) {
        try {
          if (referenced.has(path) || !await stale(path)) continue;
          await rm(path, { recursive: true, force: true });
          removed.push(path);
        } catch { /* Another process may own or remove it. */ }
      }
      return removed;
    },
    /**
     * Remember the reviewer sessions a run that left no saved review keeps
     * on purpose, such as the one holding its draft; the newest `limit` runs
     * keep theirs. A run has one record: a later call replaces its earlier
     * one and keeps its place in the order, and an empty list removes it.
     */
    keepSessions: (runId, sessionIDs) => recordSessions(runId, sessionIDs),
    /**
     * Remember sessions that are still to be deleted, under the ID of the
     * run or review they belonged to: those a cleanup is about to delete,
     * then those it could not delete. They are due at every pass
     * (`expiredSessions`) and do not count against the limit. One record per
     * ID, replaced by a later call and removed by an empty list.
     */
    retrySessions: (id, sessionIDs) => recordSessions(`${RETRY}${id}`, sessionIDs),
    /**
     * The sessions that are due to go, one entry per run or review, as
     * { runId, sessionIDs, kept }: those still to be deleted, due at every
     * pass, and the kept sessions of runs beyond the newest `limit` (`kept`),
     * oldest first. A run with both has one entry, so that what is left of it
     * is recorded once. `inUse(runId)` names runs whose command has not
     * ended: their own cleanup deals with their sessions, so both of their
     * records are left out, whatever their age. The records stay: the caller
     * deletes the sessions, records what is left (`retrySessions`) and only
     * then removes a kept record (`keepSessions`). A record whose text is
     * no list names nothing and is removed; one that cannot be read now (or
     * is no file of AZPR's own) is left for a later pass.
     */
    async expiredSessions(inUse = () => false) {
      const files = (await readdir(dirs.sessions)).filter(name => name.endsWith('.json')).sort();
      // Each record is read once: the sessions it names, null where it names nothing (one whose text is no list is
      // removed), undefined where it cannot be read now (or is no file of AZPR's own).
      const read = new Map();
      const look = async name => {
        if (!read.has(name)) {
          let ids;
          try {
            try { ids = JSON.parse(await readOwn(join(dirs.sessions, name))); } catch (error) { if (error instanceof SyntaxError) ids = null; else throw error; }
            if (Array.isArray(ids)) ids = ids.filter(id => typeof id === 'string');
            else { await rm(join(dirs.sessions, name), { force: true }); ids = null; }
          } catch (error) { ids = error?.code === 'ENOENT' ? null : undefined; }
          read.set(name, ids);
        }
        return read.get(name);
      };
      // The kept records that count toward the limit are records: where one of them cannot be read now, which are the
      // oldest is not known, and none of them is due this time.
      const kept = [];
      let uncertain = false;
      for (const name of files.filter(name => !isRetry(name))) {
        const ids = await look(name);
        if (ids === undefined) uncertain = true; else if (ids !== null) kept.push(name);
      }
      const due = new Map(), unreadable = new Set(files.filter(name => !isRetry(name) && read.get(name) === undefined).map(idOf));
      for (const name of [...files.filter(isRetry), ...(uncertain ? [] : kept.slice(0, Math.max(0, kept.length - limit)))]) {
        const retry = isRetry(name), runId = retry ? idOf(name).slice(RETRY.length) : idOf(name);
        if (inUse(runId)) continue;
        // A record that cannot be read now is left for a later pass, with every other record of its run: what is left
        // of a run is recorded under its key, which would replace the record that could not be read.
        const ids = await look(name);
        if (ids === undefined) { unreadable.add(runId); continue; }
        if (ids === null) continue;
        const entry = due.get(runId) ?? { runId, sessionIDs: [], kept: false };
        for (const id of ids) if (!entry.sessionIDs.includes(id)) entry.sessionIDs.push(id);
        if (!retry) entry.kept = true;
        due.set(runId, entry);
      }
      return [...due.values()].filter(entry => !unreadable.has(entry.runId));
    },
    /** Whether the saved reviews and the records of sessions can be read at all (a read of each that fails says nothing). */
    async readable() {
      try { await readdir(dirs.reviews); await readdir(dirs.sessions); return true; } catch { return false; }
    },
    /**
     * A saved review as its file holds it now, or null where it is not saved. Throws where the file cannot be read
     * or holds no saved review of that ID.
     */
    async saved(id) {
      let raw;
      try { raw = await readOwn(join(dirs.reviews, `${id}.json`)); }
      catch (error) { if (error?.code === 'ENOENT') return null; throw error; }
      const review = parseReview(raw);
      if (!review || review.id !== id) throw new Error(`The saved review ${id} cannot be read.`);
      return review;
    },
    /**
     * What owns sessions, read from disk for a decision that deletes: the saved reviews of `reviewIds` (null for one
     * that is not saved) and every record of sessions, as { key, retry, ids }. Throws where any of them cannot be
     * read, or a saved review's file is no saved review; a record of sessions that is no list names nothing, as the
     * pass that removes it says.
     */
    async owners(reviewIds) {
      const reviews = new Map();
      for (const id of reviewIds) reviews.set(id, await this.saved(id));
      const records = [];
      for (const name of (await readdir(dirs.sessions)).filter(file => file.endsWith('.json')).sort()) {
        let raw;
        try { raw = await readOwn(join(dirs.sessions, name)); }
        catch (error) { if (error?.code === 'ENOENT') continue; throw error; }
        let ids; try { ids = JSON.parse(raw); } catch { ids = null; }
        records.push({ key: isRetry(name) ? idOf(name).slice(RETRY.length) : idOf(name), retry: isRetry(name), ids: Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [] });
      }
      return { reviews, records };
    },
    /** Every session the records name, as { kept, due }: kept on purpose by an unfinished run, and still to be deleted. */
    async recordedSessions() {
      const kept = [], due = [];
      for (const name of (await readdir(dirs.sessions).catch(() => [])).filter(file => file.endsWith('.json'))) {
        try {
          const ids = JSON.parse(await readOwn(join(dirs.sessions, name)));
          if (Array.isArray(ids)) (isRetry(name) ? due : kept).push(...ids.filter(id => typeof id === 'string'));
        } catch { /* An unreadable record names nothing. */ }
      }
      return { kept, due };
    },
    /**
     * Thread-creation attempts of one PR, keyed by comment marker and shared by
     * every review: an attempt is recorded before its request is sent and its
     * outcome after; the thread of an item found on the PR is recorded as
     * created too, so a comment deleted there is recognized. Writes re-read the
     * file and throw on failure, so a caller can refuse to send what it could
     * not record. This is not a lock between processes: two processes
     * publishing the same PR at once can both send. Entries older than 90 days
     * are dropped.
     */
    async attempts(prKey) {
      const file = join(dirs.attempts, `${checksum(prKey).slice(0, 32)}.json`);
      const read = async () => {
        let raw;
        try { raw = await readFile(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
        const value = JSON.parse(raw);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The publication attempt record is not valid JSON.');
        return Object.fromEntries(Object.entries(value).filter(([, entry]) => now() - Date.parse(entry?.at) < ATTEMPT_RETENTION_MS));
      };
      let entries = await read();
      const update = async change => {
        const current = await read();
        change(current);
        await writeAtomic(file, JSON.stringify(current));
        entries = current;
      };
      return {
        get: marker => entries[marker],
        set: (marker, entry) => update(current => { current[marker] = entry; }),
        remove: markers => update(current => { for (const marker of markers) delete current[marker]; }),
      };
    },
    /** Last-resort receipt file when the conversation notice cannot be queued. */
    async writeReceipt(runId, text) {
      const file = join(dirs.receipts, `${new Date(now()).toISOString().replace(/[:.]/g, '-')}-${runId}.md`);
      await writeFile(file, text, { mode: 0o600 });
      const files = (await readdir(dirs.receipts)).sort();
      for (const old of files.slice(0, Math.max(0, files.length - RECEIPT_LIMIT))) await rm(join(dirs.receipts, old), { force: true });
      return file;
    },
  };
}
