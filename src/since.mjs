/**
 * A review of what changed since an earlier review (`--since`): which earlier review a run builds on, where no such
 * review is made, which files are reviewed now, and where each earlier finding was reported and stands now. Everything
 * here is decided from Azure DevOps' own lists, the earlier review's record and the files' bytes. No model is asked
 * here, and nothing made here goes into a reviewer's input. What became of the findings is asked of the source by a
 * stage of its own (fix-check.mjs), which works from what is settled here.
 *
 * R is the earlier review, X the commit it reviewed, B_X its base and i_X its iteration; Y, B_Y and i_Y are those of
 * the snapshot the run read. L_X and L_Y are the PR's change lists of the two iterations, each against its own
 * common commit.
 */
import { madeSince, namesEarlier, roundOf, sinceRecord } from './attribution.mjs';
import { listingOf, noSuchFile, text } from './azure.mjs';
import { reviewMethod } from './comments.mjs';
import { raterState, roleFor, stageModel } from './config.mjs';
import { rangeMapper } from './diff.mjs';
import { CHECK_STATES, isObject } from './output.mjs';

const short = sha => String(sha).slice(0, 12);

// ------------------------------------------------------------------ fingerprints and lists

const BLOB = /^[0-9a-f]{40}$/i;
const CHANGE_TYPES = new Set(['add', 'edit', 'delete', 'rename']);
const typesOf = file => new Set(Array.isArray(file?.changeType) ? file.changeType : []);
const sameSet = (a, b) => a.size === b.size && [...a].every(item => b.has(item));

/**
 * Whether two entries of change lists (`listedFiles` in azure.mjs) say the same of a file, so that its diff is byte
 * for byte the one that was reviewed: the same path, compared exactly; the same set of change types, all of them
 * among add, edit, delete and rename; the same earlier path, or none in both; and the same blob IDs. An entry has
 * the sides its types give it (a deleted file has no head side, an added one no base side): on a side it has, both
 * entries hold an ID of 40 hexadecimal digits, equal as written; on a side it lacks, neither holds one. A path that
 * a list gives twice has no fingerprint in that list, and neither has an entry without a type or without a side.
 */
export function sameFingerprint(a, b) {
  if (!a || !b || a.repeated || b.repeated || !text(a.path) || a.path !== b.path) return false;
  const types = typesOf(a);
  if (!types.size || !sameSet(types, typesOf(b)) || [...types].some(type => !CHANGE_TYPES.has(type))) return false;
  if ((a.originalPath ?? null) !== (b.originalPath ?? null)) return false;
  const sides = { head: !types.has('delete'), base: !types.has('add') };
  if (!sides.head && !sides.base) return false;
  return ['head', 'base'].every(side => sides[side]
    ? typeof a[side] === 'string' && BLOB.test(a[side]) && a[side] === b[side]
    : a[side] === undefined && b[side] === undefined);
}

/** Whether a change list gives a path in two entries: it does not say which of them the file is, so `--since` builds on no such list, and nothing it decides can depend on the order of the two. */
const listsTwice = files => [...files.values()].some(file => file.repeated);

/**
 * Whether a change list as Azure DevOps lists it now (`listed`, by path) is the list a review saved with its
 * snapshot (`saved`, its `changes`): the same paths, each with its change types and earlier path. The order is not
 * compared: a list read in several pages comes in another order than the same list read at once.
 */
export function sameList(saved, listed) {
  if (saved.length !== listed.size) return false;
  const seen = new Set();
  return saved.every(file => {
    const now = listed.get(file?.path);
    if (!now || seen.has(file.path)) return false;
    seen.add(file.path);
    return sameSet(typesOf(file), typesOf(now)) && (file.originalPath ?? null) === (now.originalPath ?? null);
  });
}

/**
 * Which files of L_Y a `--since` run assigns to its reviewers and which it carries. A file is carried where all of
 * this holds: it is in L_X with the same fingerprint; Azure DevOps' comparison of the two iterations, where there is
 * one (`named`: every path its entries name, in any path field), names neither its path nor its earlier path; the
 * lists give no reason to doubt which file its path holds (`replacedFiles`, with the comparison's `renames`), so that
 * a finding whose lines are not known for that reason stands on a file that is reviewed now wherever L_Y holds its
 * path; and the earlier review covered it in every pass (`covered`). Every other file is reviewed now. Both lists in
 * the order of `listY`.
 * @param {{listX: Map<string, object>, listY: Map<string, object>, named?: Set<string>|null, renames?: string[][], covered: (path: string) => boolean}} input
 */
export function reviewScope({ listX, listY, named = null, renames = [], covered }) {
  const reviewed = [], carried = [], replaced = replacedFiles({ listX, listY, renames });
  for (const [path, file] of listY) {
    const unchanged = sameFingerprint(listX.get(path), file)
      && !(named && (named.has(path) || (file.originalPath && named.has(file.originalPath))))
      && !replaced(path)
      && covered(path) === true;
    (unchanged ? carried : reviewed).push(path);
  }
  return { reviewed, carried };
}

// ------------------------------------------------------------------ the earlier review

// The number of an ID, which is a text of that form: 0 for anything else, also for a value that would read like one.
const idNumber = id => { const match = typeof id === 'string' ? /^F-([1-9]\d*)$/.exec(id) : null; return match ? Number(match[1]) : 0; };

/** What a mode's rating is by the settings: null where it is off, else the model that rates (named, or the first reviewer model). */
const raterNow = (settings, mode) => (raterState(settings, mode) === 'off' ? null : stageModel(settings, roleFor(mode, 'rating')) || null);
/** What a review's record says of its rating, in the same terms; undefined where it does not say. */
function raterOf(method) {
  const rating = method?.rating;
  if (!isObject(rating)) return undefined;
  if (rating.state === 'off') return null;
  return ['named', 'first'].includes(rating.state) && text(rating.model) ? rating.model : undefined;
}

/**
 * The earlier review a `--since` run builds on, among the completed reviews a process holds (`reviews`, of any
 * conversation): the one completed last (equal times: the greater ID) among those of this pipeline, of the same PR
 * (organization, repository ID and PR number of the snapshots), of the same mode, made with the reviewer list the
 * settings hold for that mode now (entry for entry, variants included), with the rating the settings give now (off
 * in both, or the same model in both, whether the settings name it or it is the first reviewer model) and in the
 * same output language. A record that lacks one of these facts is no candidate. null where there is none. Whether
 * the one chosen can be built on is asked afterwards (`prepareSince`, `unfit`: also whether its record holds its
 * files and its findings at all); an older one is never tried in its place.
 */
export function earlierReview(reviews, { snapshot, profile, settings }) {
  const same = (a, b) => text(a) && text(b) && a.toLowerCase() === b.toLowerCase();
  const reviewers = settings.models[profile].reviewers, rater = raterNow(settings, profile);
  let chosen = null;
  for (const review of reviews) {
    const earlier = review?.snapshot, method = review?.method;
    if (review?.status !== 'COMPLETE' || reviewMethod(review) !== 'reviewers' || review.profile !== profile) continue;
    if (!isObject(earlier)) continue;
    if (!same(earlier.organization, snapshot.organization) || !same(String(earlier.repositoryId ?? ''), String(snapshot.repositoryId ?? '')) || !Number.isSafeInteger(earlier.prId) || earlier.prId !== snapshot.prId) continue;
    if (!Array.isArray(method.requested) || method.requested.length !== reviewers.length || !method.requested.every((model, index) => model === reviewers[index])) continue;
    const rated = raterOf(method);
    if (rated === undefined || rated !== rater) continue;
    if (!text(review.outputLanguage) || review.outputLanguage !== settings.outputLanguage) continue;
    if (!text(review.completedAt) || !text(review.id)) continue;
    if (!chosen || review.completedAt > chosen.completedAt || (review.completedAt === chosen.completedAt && review.id > chosen.id)) chosen = review;
  }
  return chosen;
}

/**
 * What a run takes of the earlier review it builds on, copied when that review is chosen, before anything else is
 * awaited: the run works from this copy, whatever becomes of the review meanwhile (an adjustment, a preview, a
 * publication, an eviction), reads nothing of it afterwards and never writes its record. `comments` is what the
 * review knows of comments on the PR (`postedRows` in comments.mjs), copied at the same moment: what is posted for
 * it afterwards the run does not know.
 */
export function earlierCopy(review, comments) {
  const final = review.final ?? {};
  return structuredClone({
    id: review.id, snapshot: review.snapshot, method: review.method,
    final: { dispositions: final.dispositions, coverageSummary: final.coverageSummary ?? null, fileCoverage: final.fileCoverage ?? null },
    adjustments: isObject(review.adjustments) ? review.adjustments : null,
    models: (review.provenance?.stages ?? []).map(stage => stage?.model).filter(text),
    comments: comments ?? null,
  });
}

/** A review's record of which files each pass reviewed, where it has one in the form 0.5.11 and later write. */
function passFiles(earlier) {
  const passes = earlier.final?.fileCoverage?.passes;
  return Array.isArray(passes) && passes.length > 0 && passes.every(pass => Array.isArray(pass?.files)) ? passes.map(pass => new Set(pass.files)) : null;
}

// ------------------------------------------------------------------ where no review is made

/**
 * Why a `--since` run reviews nothing: one of the cases below, the first that applies, in plain words with the
 * command that reviews the whole PR. Thrown before any model session; the run ends as a review that could not start
 * ends (`INCOMPLETE` with this reason), no review is saved and the earlier one stays what it was. Its text holds
 * only what the runtime validated: review IDs, commit SHAs, iteration numbers, counts, and the PR URL and comment
 * flag the person typed.
 */
export class SinceRefusal extends Error {
  constructor(code, found, { request, mode, earlier }) {
    const whole = `/pr-${mode} ${request.prUrl}${request.flag ? ` ${request.flag}` : ''}`;
    super(`--since reviewed nothing: ${found} ${earlier ? `Review ${earlier.id} stays as it is. ` : ''}To review the whole PR: ${whole}`);
    this.name = 'SinceRefusal';
    this.since = code;
  }
}

/** Why an earlier review cannot be built on (its own record); '' where it can. A review's receipt asks it of that review too. */
export function unfit(earlier) {
  const snapshot = earlier.snapshot, summary = earlier.final.coverageSummary;
  // What every review of this pipeline holds. The record chosen is the latest of its kind, whatever it holds: one
  // without these is refused here, and no older review is built on in its place.
  if (!Array.isArray(snapshot.files) || !Array.isArray(snapshot.changes) || !Array.isArray(earlier.final.dispositions)) return 'its record does not hold its changed files and its findings';
  const files = snapshot.files.length;
  if (snapshot.filesComplete !== true) return 'its list of the changed files was incomplete';
  if (snapshot.baseKind !== 'merge-base') return 'Azure DevOps reported no merge base for it, so it compared the PR with the tip of the target branch';
  if (!text(snapshot.targetRef)) return 'its record names no target branch';
  // A review saved before 0.5.11 does not say which file each pass reviewed: it serves only where every pass reviewed every file.
  if (!passFiles(earlier) && !(summary?.complete === true && summary.files === files && summary.reviewedOnce === files && summary.reviewedByAll === files)) {
    return 'it was saved by an AZPR before 0.5.11, which did not record which files each pass reviewed, and it does not say that every pass reviewed every file';
  }
  return '';
}

// ------------------------------------------------------------------ requests before the first session

// How many files, or comparisons of iterations, are asked for at a time before the sessions: fewer than Azure DevOps
// calls run at once by default (`azure.concurrency`), so that another conversation's command does not wait for them all.
const LANES = 4;
/**
 * What `work` answers for each item, in the items' order: they are taken in that order, `LANES` at a time. Once one
 * failed no further item is taken, and when those under way have ended the failure of the first in order is thrown:
 * the one that taking them one after another would have met.
 */
async function inLanes(items, work) {
  const answers = [], failures = new Map();
  let next = 0;
  const lane = async () => {
    while (next < items.length && !failures.size) {
      const index = next++;
      try { answers[index] = await work(items[index]); } catch (error) { failures.set(index, error); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(items.length, LANES) }, lane));
  if (failures.size) throw failures.get(Math.min(...failures.keys()));
  return answers;
}

// What may wait for its second reader, in characters of one byte each: 16 MB, which holds both versions of 200
// source files of 40 KB, or one version of the largest file that is read (10 MB). It is held while the sessions run, for each
// `--since` review under way, so it is well below what a run's own cache of files may hold (azure.mjs).
const SHARED_CHARACTERS = 16 * 1024 * 1024;
/**
 * One reading of a file's bytes for the two that need them: `first`, which places the earlier findings before the
 * sessions, and `second`, which asks after them whether code is as it was (`sameCode`). Each asks once for a file at a
 * commit (`rangeMapper`). What `first` read is held until `second` takes it; a file that would exceed the limit is not
 * held, and `second` reads it again.
 */
function sharedReads(read) {
  const held = new Map(), keyOf = (path, version) => `${version}\n${path}`, sizeOf = file => file.latin1?.length ?? 0;
  let characters = 0;
  return {
    async first(path, version) {
      const file = await read(path, version);
      if (characters + sizeOf(file) <= SHARED_CHARACTERS) { held.set(keyOf(path, version), file); characters += sizeOf(file); }
      return file;
    },
    async second(path, version) {
      const key = keyOf(path, version), file = held.get(key);
      if (!file) return read(path, version);
      held.delete(key); characters -= sizeOf(file);
      return file;
    },
  };
}

// ------------------------------------------------------------------ carried findings

// A location as the review check accepted it (`checkLocation` in review-work.mjs): no side is HEAD.
// The path runs up to the colon, or to its last character that is no blank (its first one may be a blank). A lazy path
// would look for the end of the text from each blank of a long run, which costs the run's square.
export const LOCATION = /^(?:(head|base):)?(\/[^:\n]+(?=:)|\/[^:\n](?:[^:\n]*[^:\s])?)(?::(\d+)(?:-(\d+))?)?\s*$/;

/** The earlier paths that the entries of a path give in a list (null for an entry that names none); empty where the list has no entry of it. */
const earlierPaths = (list, path) => {
  const file = list.get(path);
  return file ? new Set([file.originalPath ?? null, ...(file.also ?? [])]) : new Set();
};
/** Every path that is, in a list, the earlier path of an entry of another path. */
const renamedFrom = list => new Set([...list.values()].flatMap(file => [file.originalPath ?? null, ...(file.also ?? [])]).filter(text));
const NO_EARLIER_PATH = new Set([null]);

/**
 * Whether Azure DevOps' lists give a reason to doubt that a path holds at Y the file it held at X, as a function
 * of the path: the entries of that path in the two lists do not agree on an earlier path (a list without an entry
 * of it names none); the path is, in L_Y and not in L_X, the earlier path of an entry of another path; or an entry
 * of the comparison of the two iterations names the path in one of its path fields and another path in another
 * (`renames`: for each such entry, the paths it names). What stands at that path at Y, if anything does, is then
 * not shown to be that file: lines there that equal a finding's are not shown to be the finding's, and a file that
 * L_Y holds there is reviewed now. This is asked before the fingerprints and the line mapper, and neither undoes
 * it: which file a path holds is Azure DevOps' word, and where it says nothing of the kind, the path is the file.
 */
export function replacedFiles({ listX, listY, renames = [] }) {
  const fromX = renamedFrom(listX), fromY = renamedFrom(listY);
  const renamed = new Set(renames.filter(paths => new Set(paths).size > 1).flat());
  return path => {
    const was = earlierPaths(listX, path), is = earlierPaths(listY, path);
    return !sameSet(was.size ? was : NO_EARLIER_PATH, is.size ? is : NO_EARLIER_PATH) || (fromY.has(path) && !fromX.has(path)) || renamed.has(path);
  };
}

/**
 * The entry of a list whose path on the base side (its earlier path where it has one) is `path`; null where none or
 * several are. A path that several entries give stands for each of them: for the earlier path each names (`also`),
 * or its own path where one names none, whatever the change type of the entry that came first, since the list keeps
 * no other's. So the answer does not depend on the order a list gives its entries in.
 */
function baseEntry(list, path) {
  const sides = file => (file.repeated ? [file.originalPath, ...(file.also ?? [])].map(earlier => earlier ?? file.path)
    : typesOf(file).has('add') ? [] : [file.originalPath ?? file.path]);
  const found = [...list.values()].filter(file => sides(file).includes(path));
  return found.length === 1 ? found[0] : null;
}

/**
 * Where a reviewer last reported a finding of the earlier review, which is where its check compares from: the review,
 * its commit and the finding's place there. A review of 0.8.0 or later says it of each finding it builds on
 * (`origin`). One that AZPR 0.6.0 to 0.7.2 made with `--since` named, for a finding it carried, the review before it
 * and the place there where that was another (`carried`): no earlier one is on record. Any other finding was reported
 * in the earlier review itself. Each value is taken by its form, and only from a record whose version has it.
 */
function originOf(row, earlier) {
  const said = { 2: row.carried, 3: row.origin }[earlier.method?.version], named = namesEarlier(said);
  return { review: named ? said.review : earlier.id, commit: named ? said.commit : earlier.snapshot.head, location: named && text(said.location) ? said.location : row.finding.location };
}

/**
 * Whether another check of a finding could still settle what became of it, with nothing pushed since: a "cannot tell",
 * but for one that stands because the comparison with what the reviewers reported is open (`compare`), which a check
 * of the finding alone does not make.
 */
export const undecided = check => check.state === 'unclear' && check.code !== 'compare';

/**
 * What is known of an earlier finding at Y without looking at the source; null where a check has to. With nothing
 * pushed since the earlier review, what that review says of it stands (`review` names the one that found it), but for
 * a "cannot tell" that a check of the finding could still settle (`undecided`). And a finding that was reported at Y
 * itself is still there: nothing changed since.
 */
function knownState(row, origin, { earlier, head }) {
  const check = earlier.method?.version === 3 && isObject(row.check) ? row.check : null;
  const stands = check && CHECK_STATES.includes(check.state) && check.state !== 'fixed' && !undecided(check);
  if (stands && head === earlier.snapshot.head) return { ...check, review: text(check.review) ? check.review : earlier.id };
  return origin.commit === head ? { state: 'open', code: 'same-commit' } : null;
}

/**
 * Every row of the earlier review as the new one starts from it, before any session.
 * - A REPORTED finding is kept, whatever became of its lines. It says which review it was carried from (`carried`,
 *   with its place there where that is another than now), where it was last reported (`origin`), and what is known of
 *   it without a check (`check`, `knownState`). At the commit of the earlier review it also keeps that the comparison
 *   with what the reviewers reported there did not settle whether it was one of those (`unsettled`, `settleChecks`).
 * - Its place at Y is known (`placed`) where its lines are shown to be the same lines there. A HEAD finding's are
 *   where the lists give no reason to doubt which file its path holds (`replacedFiles`, asked first: neither equal
 *   fingerprints nor the mapper undo it) and its file has the same fingerprint in L_X and L_Y, or its range, read as
 *   bytes at X and at Y under the saved path, maps to lines that are unchanged, consecutive and the same occurrence
 *   (`map`, a `rangeMapper` from X to Y). A BASE finding's are where the base (`base`: B_Y) or its file's fingerprint
 *   is the earlier review's. Otherwise its place is the file alone, without lines, which carries no inline comment.
 *   Where Y is the commit it was reported at and not the earlier review's (a push took the PR back to it), its place is
 *   the one it was reported at (`origin`), wherever it stood since: the same commit has the same lines. A finding that
 *   was reported at BASE stands there only where the base is known to be the one the PR had then (`baseThen`), and is
 *   followed like any other where it is not.
 * - A MERGED row stays an alias of the finding it was merged into where that one is kept, and is retired with it
 *   otherwise (`merged`). Retired too: a NEEDS_INFO row (`needs-info`), and a REPORTED one whose location names no
 *   file (`location`), which no review saves.
 * `inline` is decided anew against L_Y by the review check's rule. A read that fails for another reason than a
 * missing, binary or too large file rejects: no place is given up because a read failed. Which failure is a missing
 * file is the mapper's word (`map`; a run gives it Azure DevOps' own for an item that is not there).
 * The mapper is asked about several files at a time (`inLanes`), and about the findings of one file one after another.
 * @param {{earlier: object, head: string, base: string, baseThen?: string|null, listX: Map<string, object>, listY: Map<string, object>, renames?: string[][], changes: object[], map: Function}} input `head` and `base` are Y and B_Y; `baseThen` is the base when the PR was at Y before
 * @returns {Promise<{rows: object[], retired: object[], placed: Map<string, string>}>} the kept rows in the earlier review's order, what was retired, and by ID where the findings stand at Y whose lines are shown unchanged
 */
export async function carryFindings({ earlier, head, base, baseThen = null, listX, listY, renames = [], changes, map }) {
  const changeOf = new Map(changes.map(change => [change.path, change]));
  const decided = new Map(), placed = new Map(), replaced = replacedFiles({ listX, listY, renames });
  const retire = (row, reason, more = {}) => ({ retired: { id: row.id, review: earlier.id, status: row.status, reason, ...more } });
  const rows = earlier.final.dispositions, parts = location => LOCATION.exec(String(location ?? '').trim());
  // The reported findings in the rows' order, each to place or with what was decided of it without a place; and by path
  // those of them whose lines only the file's bytes show, the paths in the order in which the findings first need them.
  const places = [], unread = new Map();
  for (const row of rows) {
    if (row?.status !== 'REPORTED') continue;
    if (!isObject(row.finding) || !parts(row.finding.location)) { places.push({ row, decision: retire(row, 'location', retiredText(row.finding)) }); continue; }
    const was = row.finding.location, origin = originOf(row, earlier), known = knownState(row, origin, { earlier, head });
    const then = origin.commit === head && head !== earlier.snapshot.head ? parts(origin.location) : null;
    const back = then !== null && (then[1] !== 'base' || base === baseThen), from = back ? origin.location : was;
    const match = parts(from), side = match[1] ?? 'head', path = match[2], file = `${match[1] ? `${match[1]}:` : ''}${path}`;
    const start = match[3] ? Number(match[3]) : null, end = match[4] ? Number(match[4]) : start;
    const place = { row, was, origin, known, side, path, file, start, end, lines: null };
    places.push(place);
    // Its lines now, null where they are not shown to be the same, undefined where the bytes have to say it.
    const linesNow = () => {
      if (!start) return null;
      if (back) return from;
      if (side === 'base') return base === earlier.snapshot.base || sameFingerprint(baseEntry(listX, path), baseEntry(listY, path)) ? was : null;
      if (replaced(path)) return null;
      if (sameFingerprint(listX.get(path), listY.get(path))) return was;
      return undefined;
    };
    place.lines = linesNow();
    if (place.lines !== undefined) continue;
    if (!unread.has(path)) unread.set(path, []);
    unread.get(path).push(place);
  }
  await inLanes([...unread.values()], async group => {
    for (const place of group) {
      const { was, path, file, start, end } = place, mapped = await map(path, start, end);
      place.lines = mapped.problem ? null
        : mapped.start === start && mapped.end === end ? was : `${file}:${mapped.start}${mapped.end === mapped.start ? '' : `-${mapped.end}`}`;
    }
  });
  // Each is decided in its turn, in the rows' order.
  for (const { row, decision, was, origin, known, side, path, file, lines } of places) {
    if (decision) { decided.set(row.id, decision); continue; }
    const location = lines ?? file;
    if (lines) placed.set(row.id, lines);
    const { check, origin: said, unsettled, ...kept } = row;
    decided.set(row.id, { carried: { ...kept, finding: { ...row.finding, location },
      inline: Boolean(lines) && side === 'head' && changeOf.has(path) && !changeOf.get(path).changeType?.includes('delete'),
      carried: { review: earlier.id, commit: earlier.snapshot.head, ...(location === was ? {} : { location: was }) }, origin, ...(known ? { check: known } : {}), ...(unsettled === true && head === earlier.snapshot.head ? { unsettled } : {}) } });
  }
  for (const row of rows) {
    if (row?.status === 'REPORTED') continue;
    if (row?.status === 'MERGED' && decided.get(row.mergedInto)?.carried) decided.set(row.id, { carried: { ...row } });
    else decided.set(row.id, row?.status === 'MERGED' ? retire(row, 'merged', text(row.mergedInto) ? { into: row.mergedInto } : {}) : retire(row, 'needs-info'));
  }
  return { rows: rows.map(row => decided.get(row.id)?.carried).filter(Boolean), retired: rows.map(row => decided.get(row.id)?.retired).filter(Boolean), placed };
}

/** What a retired finding leaves on record of itself: its level, its place in the review that is built on, and its summary. */
export const retiredText = (finding, location = finding?.location) => ({ ...(text(finding?.severity) ? { severity: finding.severity } : {}),
  ...(text(location) ? { location } : {}), ...(text(finding?.summary) ? { summary: finding.summary } : {}) });

// ------------------------------------------------------------------ what a person can deal with

// The lines around a finding's own that have to be as they were too, on each side of them.
const AROUND = 3;
/**
 * A file's text between lines that no file has (its bytes are one character each, none above 0xFF), as many on each
 * side as are looked at around a finding: a range near the file's beginning or end is found at another commit only
 * where it stands as near to the file's beginning or end there. A last line without a line break gets the one of two
 * characters: after a carriage return, which is a character of that line, the other would be read as one with it.
 */
function framed(file) {
  if (file.binary || file.tooLarge) return file;
  const edge = '\u2191\n'.repeat(AROUND);
  return { latin1: `${edge}${file.latin1}${file.latin1 === '' || file.latin1.endsWith('\n') ? '' : '\r\n'}${edge}` };
}

/**
 * Whether the lines that a location names at Y are the lines they were at X, as a function of that location. They are
 * only where all of this is shown: they are lines of a HEAD file; the lists give no reason to doubt which file its path
 * holds (`replacedFiles`); and they stand at X with the same three lines on each side of them, or as near to the
 * file's beginning or end (`rangeMapper` from Y to X over the files' bytes, `framed`; of a text that stands more than
 * once in the file it is the same occurrence). With `reviewed` it is also asked that every pass of the earlier review
 * reviewed that file, which that review listed (`covered`): then what is found there now is there to be found before.
 * Whatever does not show it, a read that fails too, answers false; `stopped` says whether a read failed because the run
 * was, which alone rejects.
 */
export function sameCode({ X, Y, listX, listY, renames = [], covered, read, stopped = () => false }) {
  const replaced = replacedFiles({ listX, listY, renames });
  const map = rangeMapper(async (path, version) => framed(await read(path, version)), Y, X, { missing: noSuchFile });
  return async (location, { reviewed = false } = {}) => {
    const [, side = 'head', path, start, end = start] = LOCATION.exec(String(location ?? '').trim()) ?? [];
    if (!start || side !== 'head' || replaced(path) || (reviewed && !(listX.has(path) && covered(path)))) return false;
    if (sameFingerprint(listX.get(path), listY.get(path))) return true;
    try {
      // Between its added lines, a file's line n is line n + AROUND: the range and what is around it begin at `start`.
      return !(await map(path, Number(start), Number(end) + 2 * AROUND)).problem;
    } catch (error) {
      if (stopped()) throw error;
      return false;
    }
  };
}

/**
 * Marks the findings that stand on code which the commits since the earlier review left as it was: `unchangedCode` on
 * their rows, with this review's commit. What the mark is for: a new finding there was there to be found before, so
 * a person decides whether it belongs to this PR's work (`wrapUp` in wrap-up.mjs).
 * - A new finding gets it where the test holds for its own place and for that of every report of this run that was merged
 *   into it (`same`, `reviewed`): the mark does not depend on which of them stays.
 * - A finding of the earlier review keeps it only where that review tested it (`marked`: the commit of a review that did,
 *   else null, since AZPR 0.8.0 copies what it does not know) and its lines are the same still: the test holds where the
 *   program found them again at Y (`placed`: a place that the check or a reviewer named instead says nothing of them), and
 *   for every report merged into it now. Once lost it does not come back.
 * With nothing pushed (`same` is null) no mark is made: nothing tells which code this round changed.
 */
export async function markUnchangedCode(rows, fresh, { marked, head, same, placed }) {
  await Promise.all(rows.map(async row => {
    const had = Boolean(marked) && row.unchangedCode === marked;
    delete row.unchangedCode;
    if (row.status !== 'REPORTED' || (row.carried ? !had : !same)) return;
    const places = fresh.filter(report => report === row || (report.status === 'MERGED' && report.mergedInto === row.id)).map(report => (report.finding ?? report.mergedFinding).location);
    if (row.carried && same) places.push(placed.get(row.id));
    const shown = await Promise.all(places.map(place => (same ? same(place, { reviewed: !row.carried }) : false)));
    if (shown.every(Boolean)) row.unchangedCode = head;
  }));
}

/**
 * The comments on the PR all of whose findings the chain of `--since` reviews found fixed, by thread: `comments` are
 * the rows a review was given (`method.since.comments`), `retired` everything that left the findings along the chain.
 * A finding that was merged into another one is fixed with it. A thread of which any row names a finding that is not
 * known to be fixed, or none, is left out.
 */
export function fixedComments(comments, retired) {
  const left = new Map(retired.map(row => [row.id, row]));
  const fixed = id => {
    const seen = new Set();
    let row = left.get(id);
    while (row?.reason === 'merged' && !seen.has(row.id)) { seen.add(row.id); row = left.get(row.into); }
    return row?.reason === 'fixed';
  };
  const threads = new Map();
  for (const { marker, thread, findings } of comments) {
    const entry = threads.get(thread) ?? { thread, markers: new Set(), findings: new Set(), fixed: true };
    entry.markers.add(marker);
    for (const id of findings) entry.findings.add(id);
    entry.fixed &&= findings.length > 0 && findings.every(fixed);
    threads.set(thread, entry);
  }
  return [...threads.values()].filter(entry => entry.fixed).map(({ thread, markers, findings }) => ({ thread, markers: [...markers], findings: [...findings] }));
}

// ------------------------------------------------------------------ one run

/**
 * Everything a `--since` run settles before its sessions: that the earlier review can be built on (or why no review
 * is made, `SinceRefusal`), which files are reviewed now and which are carried, and for each earlier finding where
 * it was reported, where it stands now and whether a check has to say what became of it. `earlier` is the copy of
 * the review the runtime chose (`earlierCopy`), or null where it found none.
 *
 * The cases in which no review is made, in this order (the first that applies is the reason):
 *  1. no earlier review to build on;
 *  2. the earlier review cannot serve (`unfit`);
 *  3. the PR names no target branch, or another one than the earlier review's;
 *  4. the snapshot cannot be built on: its file list is not whole or gives a path in two entries, it has no merge
 *     base, or its head is not the source commit that the record of its own iteration names;
 *  5. the iterations do not fit: i_Y is earlier than i_X; i_Y is i_X and Y or B_Y is not the earlier review's; or
 *     Azure DevOps no longer has iteration i_X as the earlier review saw it;
 *  6. Y is not X, and Azure DevOps does not have X any more, or does not name X and Y as the two ends of its
 *     comparison of the two commits. X need not be in Y's history: a rebase or a force push may have replaced it, and
 *     nothing here is decided from history, only from the two iterations' lists and the files' bytes at X and Y;
 *  7. L_X as Azure DevOps lists it now is not whole, gives a path in two entries, or is not the list the earlier
 *     review saved;
 *  8. i_Y is later than i_X and Azure DevOps' comparison of the two iterations is not whole;
 *  9. a path of L_X, or one that a finding the earlier review reports is on at HEAD, is no path of L_Y because its
 *     file was renamed: L_Y or that comparison names it together with another path that L_Y has, and not as L_X had it;
 * 10. Y is X, no file is left to review and no finding is left to check (`knownState`).
 * Where i_Y is i_X no request is made for 5 to 9: L_X is the snapshot's own list. A list is whole only where its
 * pages continued each other to a plain end (`iterationChanges` in azure.mjs). A request that fails is none of
 * these cases: it rejects as any Azure DevOps failure before the sessions does, and the command can be run again.
 * Every read names the iteration or the commits it is about, so a push during the run changes none of them.
 * One request can fail without that: what changed since a commit before X at which a finding was reported is a help
 * for its check (`origins`), which goes on without it.
 * @param {{azure: object}} ctx
 * @param {object} run
 * @param {{request: object, mode: string, snapshot: object, earlier: object|null}} input
 */
export async function prepareSince({ azure }, run, { request, mode, snapshot, earlier }) {
  const refuse = (code, found) => { throw new SinceRefusal(code, found, { request, mode, earlier }); };
  if (!earlier) {
    refuse('no-review', `this OpenCode process holds no saved /pr-${mode} review of this PR that was made with the reviewer models, the rating and the output language the settings name now.`);
  }
  const unfitness = unfit(earlier);
  if (unfitness) refuse('earlier', `review ${earlier.id} cannot be built on: ${unfitness}.`);
  const R = earlier.snapshot, X = R.head, iX = R.iteration, Y = snapshot.head, iY = snapshot.iteration;
  if (!text(snapshot.targetRef)) refuse('target', 'the PR names no target branch.');
  if (snapshot.targetRef !== R.targetRef) refuse('target', `the PR's target branch is not the one review ${earlier.id} was made against.`);
  const listing = listingOf(snapshot);
  if (!listing || snapshot.filesComplete !== true || !listing.plain) refuse('snapshot', 'Azure DevOps\' list of the PR\'s changed files is not complete, so nothing shows which files stayed as they were.');
  if (listsTwice(listing.files)) refuse('snapshot', 'Azure DevOps lists a path twice among the PR\'s changed files, so nothing shows which of the two entries its file is.');
  if (snapshot.baseKind !== 'merge-base') refuse('snapshot', 'Azure DevOps reports no merge base for the PR.');
  if (!Number.isInteger(iY) || listing.iterations.find(item => item.id === iY)?.source !== Y) refuse('snapshot', 'the PR\'s latest iteration does not name the commit the PR is at, so its list of changed files may be of another commit.');
  if (!Number.isInteger(iX) || iY < iX) refuse('iterations', `review ${earlier.id} reviewed ${Number.isInteger(iX) ? `iteration ${iX} of the PR, which is later than its latest one now (${iY})` : 'no iteration that its record names'}.`);
  if (iY === iX && (Y !== X || snapshot.base !== R.base)) refuse('iterations', `iteration ${iX} of the PR no longer has the commits review ${earlier.id} reviewed (${short(X)} against ${short(R.base)}).`);
  const record = listing.iterations.find(item => item.id === iX);
  if (!record || record.source !== X || record.common !== R.base) refuse('iterations', `Azure DevOps no longer lists iteration ${iX} of the PR with the commits review ${earlier.id} reviewed (${short(X)} against ${short(R.base)}).`);
  const later = iY > iX;
  if (Y !== X) {
    const compared = await azure.commitsCompared(run, snapshot, X, Y);
    if (compared.missing || compared.base !== X || compared.target !== Y) {
      refuse('history', `Azure DevOps gives no comparison of the commit review ${earlier.id} reviewed (${short(X)}) with the PR's source now (${short(Y)}), as where a force push replaced that commit and Azure DevOps no longer has it.`);
    }
  }
  const listX = later ? await azure.iterationList(run, snapshot, iX) : { files: listing.files, plain: listing.plain };
  if (!listX.plain) refuse('list', `Azure DevOps' list of the files of iteration ${iX}, which review ${earlier.id} reviewed, is not complete now.`);
  if (listsTwice(listX.files)) refuse('list', `Azure DevOps lists a path twice among the files of iteration ${iX}, which review ${earlier.id} reviewed, so nothing shows which of the two entries its file is.`);
  if (!sameList(R.changes, listX.files)) refuse('list', `Azure DevOps lists other changed files for iteration ${iX} now than review ${earlier.id} saved.`);
  const compared = later ? await azure.changesBetween(run, snapshot, iX, iY) : null;
  if (compared && !(compared.complete === true && compared.plain === true)) refuse('comparison', `Azure DevOps' comparison of iterations ${iX} and ${iY} of the PR is not complete.`);
  // The files of the earlier review that are no longer among the PR's changed files, and for a rename those that a
  // finding of it is on: such a file can have left in an earlier round. For one that was renamed no review is made: what
  // is known of it stands at its old path, a reviewer files the same problem at the new one, and the duplicate check,
  // which compares the reports of one file, would leave both. A file that is as the earlier review saw it took nothing
  // over since: Azure DevOps names such files as renamed from one another too.
  const outside = path => !listing.files.has(path), left = [...listX.files.keys()].filter(outside);
  const holding = earlier.final.dispositions.filter(row => row?.status === 'REPORTED').map(row => LOCATION.exec(String(row.finding?.location ?? '').trim()));
  const gone = new Set([...left, ...holding.filter(match => match && match[1] !== 'base').map(match => match[2]).filter(outside)]);
  const took = path => !outside(path) && !sameFingerprint(listX.files.get(path), listing.files.get(path));
  const renamed = new Set();
  for (const paths of [...(compared?.renames ?? []), ...[...listing.files.values()].filter(file => text(file.originalPath)).map(file => [file.path, file.originalPath])]) {
    for (const path of paths) if (gone.has(path) && paths.some(other => other !== path && took(other))) renamed.add(path);
  }
  if (renamed.size) refuse('renamed', `${renamed.size} file${renamed.size === 1 ? '' : 's'} that review ${earlier.id} lists or has a finding on ${renamed.size === 1 ? 'was' : 'were'} renamed since.`);
  const passes = passFiles(earlier), reviewers = earlier.method.requested.length;
  // A record without the files of each pass passed the check above: every pass reviewed every file.
  const covered = path => (passes ? passes.length === reviewers && passes.every(files => files.has(path)) : true);
  // Any other one left with its change (taken back, or an added file deleted again). That can break a file that did not
  // change, and no reviewer is given what is not in the PR: no file is carried then, and every file is reviewed again.
  const scope = reviewScope({ listX: listX.files, listY: listing.files, named: compared ? new Set(compared.named) : null, renames: compared?.renames ?? [], covered: path => !left.length && covered(path) });
  const settled = row => row?.status !== 'REPORTED' || !isObject(row.finding) || knownState(row, originOf(row, earlier), { earlier, head: Y }) !== null;
  if (Y === X && !scope.reviewed.length && earlier.final.dispositions.every(settled)) refuse('nothing', `nothing changed since review ${earlier.id} (the PR is still at ${short(X)}), and that review reviewed every file in every pass.`);

  // A file is gone only where Azure DevOps says that no item is at its path in that commit: any other read that
  // fails (a 404 for the repository or the commit among them) ends the run, and no place is given up for it.
  const reads = sharedReads((path, version) => azure.fileBytes(run, snapshot, path, version));
  const map = rangeMapper(reads.first, X, Y, { missing: noSuchFile });
  // The iterations before this one whose source was a commit, and the PR's merge base then (null where they do not say one).
  const recordsOf = commit => listing.iterations.filter(item => item.source === commit && item.id < iY);
  const baseAt = commit => { const bases = new Set(recordsOf(commit).map(item => item.common)); return bases.size === 1 ? [...bases][0] : null; };
  const { rows, retired, placed } = await carryFindings({ earlier, head: Y, base: snapshot.base, baseThen: baseAt(Y), listX: listX.files, listY: listing.files, renames: compared?.renames ?? [], changes: snapshot.changes, map });
  // The commits the findings to check were reported at, each with the base then and every entry of what changed since,
  // as far as Azure DevOps says it.
  const commits = [...new Set(rows.filter(row => row.status === 'REPORTED' && !row.check).map(row => row.origin.commit))];
  const origins = new Map(await inLanes(commits, async commit => {
    const iteration = Math.max(0, ...recordsOf(commit).map(item => item.id));
    const changed = commit === X ? compared : iteration ? await azure.changesBetween(run, snapshot, iteration, iY).catch(error => {
      if (run.active === false) throw error;
      return null;
    }) : null;
    return [commit, { commit, base: baseAt(commit), changes: changed?.entries ?? [], complete: changed?.complete === true && changed.plain === true }];
  }));
  // What the earlier review says of the chain before it: only a review made with `--since` itself says anything, and
  // each value is taken by its form, as every reader of that record takes it.
  const before = madeSince(earlier.method) && isObject(earlier.method.since) ? earlier.method.since : null;
  const retiredBefore = Array.isArray(before?.retired) ? before.retired : [];
  // The chain's numbers: every ID a review of the chain used, also for a row that was merged, needs information or
  // was retired. One at a time: a list of any length is no list of arguments.
  let lastId = Number.isSafeInteger(before?.lastId) && before.lastId > 0 ? before.lastId : 0;
  for (const row of [...earlier.final.dispositions, ...retiredBefore]) lastId = Math.max(lastId, idNumber(row?.id));
  const keep = new Set(scope.carried);
  // A gap stands until each of its answer's files was assigned again: it is carried with the files that still are.
  const gaps = (earlier.final.fileCoverage?.gaps ?? []).flatMap(entry => {
    const files = (Array.isArray(entry?.files) ? entry.files : []).filter(path => keep.has(path));
    return files.length && Array.isArray(entry.gaps) && entry.gaps.length ? [{ ...entry, files, review: text(entry.review) ? entry.review : earlier.id }] : [];
  });
  // A person's adjustments stay with the findings that are kept, and are none where none is left for them.
  const reportedIds = new Set(rows.filter(row => row.status === 'REPORTED').map(row => row.id));
  const excluded = (Array.isArray(earlier.adjustments?.excluded) ? earlier.adjustments.excluded : []).filter(id => reportedIds.has(id));
  const severity = Object.fromEntries(Object.entries(isObject(earlier.adjustments?.severity) ? earlier.adjustments.severity : {}).filter(([id]) => reportedIds.has(id)));
  const adjustments = excluded.length || Object.keys(severity).length ? { excluded, severity, carried: earlier.id } : null;
  // What the earlier review knew of comments on the PR (`postedRows` in comments.mjs): every row of a publication
  // ledger with its marker, its thread and the findings its item named, once. Also a row of a finding that is not
  // carried: its comment may still be on the PR, and no new comment may take its marker.
  const rowsSeen = new Set();
  const comments = earlier.comments
    .filter(row => { const key = JSON.stringify(row); return rowsSeen.has(key) ? false : Boolean(rowsSeen.add(key)); });
  // Which round of the chain this is, by the earlier review's own record alone: a push makes the next one.
  const { number, atLeast } = roundOf(earlier);
  const same = Y === X ? null : sameCode({ X, Y, listX: listX.files, listY: listing.files, renames: compared?.renames ?? [], covered,
    read: reads.second, stopped: () => run.active === false });
  return {
    review: earlier.id, commit: X, iteration: iX, round: Y === X ? number : number + 1, roundAtLeast: atLeast, same, marked: sinceRecord(earlier.method)?.round ? X : null, reviewed: scope.reviewed, carried: scope.carried, left: left.length,
    rows, placed, origins, retired: [...retiredBefore, ...retired], lastId, gaps, adjustments,
    models: [...new Set([...earlier.models, ...(Array.isArray(before?.models) ? before.models : [])])],
    comments,
  };
}
