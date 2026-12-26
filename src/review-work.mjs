/**
 * Review orchestration: a runtime-owned snapshot, sharded reviewer passes, the
 * runtime's own checks of each finding's form and source, a duplicate check of
 * what different sessions reported in one file, a severity rating and a
 * deterministic final version recheck; with --since, beside the passes, a check
 * of what became of the earlier review's findings (fix-check.mjs). Every mode
 * runs this pipeline with its own list of models: pass i of every shard runs
 * with entry i. No stage verifies a finding: the runtime never judges whether a
 * defect is real.
 */
import { ROLES, reviewerRoles, roleFor, stageModel, raterState } from './config.mjs';
import { searchLimitation, stageName } from './attribution.mjs';
import { listedWhole, openThreads, threadPlaces } from './azure.mjs';
import { evaluateInitial, evaluateDuplicates, evaluateRatings, duplicateRepairPrompt, ratingRepairPrompt, reviewRepairPrompt, reviewFollowUpPrompt, syntaxProblem, locationPath, FINDING_FIELDS } from './output.mjs';
import { applyChecks, batchLabel, batchRunner, checkRunner, checkTasks, hasLines, settleChecks } from './fix-check.mjs';
import { splitsWork } from './session.mjs';
import { prepareSince, undecided, fixedComments, markUnchangedCode, LOCATION } from './since.mjs';

export { locationPath };
const text = value => typeof value === 'string' && value.trim().length > 0;
/**
 * How a reviewer session is named in notices, titles and receipts: which reviewer it is (its pass, when a mode has
 * several) and which part of the changed files it reviews (its shard, when there are several; a split part adds a
 * letter), such as "reviewer 1 of 2, part 3 of 7" or "part 3a of 7".
 */
const sessionLabel = task => [task.passes > 1 ? `reviewer ${task.pass + 1} of ${task.passes}` : '',
  task.count > 1 || task.part ? `part ${task.index + 1}${task.part ?? ''} of ${task.count}` : ''].filter(Boolean).join(', ');
/** The reviewer session a finding comes from, as the record names it: its shard and, with several passes, its pass. */
const sessionOf = task => `${task.index + 1}/${task.count}${task.part ?? ''}${task.passes > 1 ? ` pass ${task.pass + 1}` : ''}`;

/** Sorted paths keep a directory's files in the same shard. */
export function shardFiles(files, size) {
  if (!files.length) return [[]];
  const sorted = [...files].sort();
  const shards = [];
  for (let index = 0; index < sorted.length; index += size) shards.push(sorted.slice(index, index + size));
  return shards;
}

/** Run tasks with bounded parallelism; results keep the task order. */
export async function runPool(tasks, limit, worker) {
  const results = new Array(tasks.length);
  let next = 0;
  const lane = async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await worker(tasks[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, tasks.length)) }, lane));
  return results;
}

/** The snapshot fields every model stage receives. Large lists are packed. */
export async function snapshotForModel(snapshot, store) {
  const { files, changes, description, commits, snapshotWarnings, iteration, ...rest } = snapshot;
  return { ...rest, fileCount: files.length, files: await store.pack(files), description: await store.pack(description ?? '', 4000),
    commits: await store.pack(commits ?? [], 8000) };
}

/** The PR snapshot every review starts from, with its warnings. */
async function prepareSnapshot(ctx, run, request) {
  const { azure, progress } = ctx;
  const store = await ctx.dataFor(run);
  // A review made with `--since` also needs what the snapshot was built from (the files' fingerprints, the
  // iterations' records): no other run builds or keeps that.
  const snapshot = await azure.snapshot(run, request.target, { listing: Boolean(request.since) });
  run.snapshot = snapshot;
  const warnings = [...(snapshot.snapshotWarnings ?? [])];
  if (snapshot.status !== 'active') warnings.push(`The PR status is ${snapshot.status}.`);
  if (!snapshot.filesComplete) warnings.push('Azure DevOps returned an incomplete changed-file list; reviewers were asked to find the remaining paths, which are not verified as complete.');
  progress(run, `PR #${snapshot.prId} at ${snapshot.head.slice(0, 10)}: ${snapshot.files.length} changed file(s)${snapshot.filesComplete ? '' : ' (partial list)'}.`);
  // A partial list asks reviewers to find the remaining paths; a complete empty one leaves nothing to review.
  if (!snapshot.files.length && snapshot.filesComplete) throw new Error(`PR #${snapshot.prId} has no changed files in its latest iteration; there is nothing to review.`);
  return { store, snapshot, warnings, modelSnapshot: await snapshotForModel(snapshot, store) };
}

/**
 * One reviewer session per task (a pass of a shard); a task that fills its
 * model context is split in half and both halves run, as parts of the same
 * pass. `handlerFor(task)` returns the stage handler that accepts answers.
 * Findings are numbered by each answer on its own (F-1, F-2, …): the runtime
 * gives the review's IDs once every pass has answered.
 */
function reviewRunner(ctx, run, request, { snapshot, modelSnapshot, handlerFor }) {
  const { runStage, progress, settings } = ctx;
  const changes = new Map(snapshot.changes.map(change => [change.path, change]));
  async function reviewTask(task) {
    const payload = {
      prUrl: request.prUrl, userContext: request.userContext, outputLanguage: settings.outputLanguage, snapshot: modelSnapshot,
      assignment: { shard: `${task.index + 1}/${task.count}${task.part ?? ''}`, files: task.files, changes: task.files.map(path => changes.get(path)).filter(Boolean),
        firstFindingId: `${LOCAL_PREFIX}-${task.base ?? 1}`, discoverFiles: !snapshot.filesComplete },
    };
    try {
      const result = await runStage(run, task.role, payload, handlerFor(task), { label: sessionLabel(task) });
      return { task, result };
    } catch (error) {
      if (!run.active) throw error;
      if (splitsWork(error?.failureClass) && task.files.length > 1) {
        const middle = Math.ceil(task.files.length / 2);
        const reached = error.failureClass === 'output-limit' ? 'reached the model\'s output limit in its answer' : 'reached its context limit';
        progress(run, `${stageName(ROLES[task.role].label, sessionLabel(task))} ${reached} on ${task.files.length} files; splitting that part in two.`);
        const halves = [task.files.slice(0, middle), task.files.slice(middle)].map((files, half) => ({ ...task, files, part: `${task.part ?? ''}${half ? 'b' : 'a'}` }));
        return { children: halves };
      }
      return { task, error };
    }
  }
  return reviewTask;
}

/**
 * The pool of a review's reviewer sessions and of those that check earlier findings, and after them that of the
 * sessions that rate the severities. A split releases its slot. Both children join the same FIFO as the other tasks,
 * even if all but one lane had already finished. The outcomes are in the order they ended: whoever makes something of
 * them orders them (`byPass`).
 */
async function runSplittingPool(run, tasks, limit, worker) {
  const queue = [...tasks], outcomes = [];
  let next = 0, active = 0, failure;
  await new Promise((resolve, reject) => {
    async function execute(task) {
      active++;
      try {
        const outcome = await worker(task);
        if (outcome.children) queue.push(...outcome.children);
        else outcomes.push(outcome);
      } catch (error) {
        failure ??= error || new Error('Review task failed.');
      } finally {
        active--;
        pump();
      }
    }
    function pump() {
      if (!run.active) failure ??= new Error(run.reason || 'Review stopped.');
      while (run.active && !failure && active < limit && next < queue.length) void execute(queue[next++]);
      // On cancellation wait for active workers to return before leaving the pool.
      if (!active) {
        if (failure) reject(failure);
        else resolve();
      }
    }
    pump();
  });
  return outcomes;
}
/**
 * The order of the pool's outcomes, whatever the order in which they ended: the reviewers' by pass, shard and part of
 * a split shard, those of the check of earlier findings and of the rating by batch and part.
 */
const byPass = ({ task: a }, { task: b }) => a.pass - b.pass || a.index - b.index || (a.part < b.part ? -1 : a.part > b.part ? 1 : 0);

/**
 * Deterministic final version recheck. A changed source commit changes no status: it is recorded (`moved`) and the
 * review stays a review of the snapshot's commit.
 */
async function finalRecheck(ctx, run, snapshot, warnings) {
  let freshness;
  try {
    const now = await ctx.azure.versions(run, snapshot);
    freshness = { ...now, checkedAt: new Date().toISOString() };
    if (now.base && now.base !== snapshot.base) warnings.push(`The PR base moved during the review (${snapshot.base.slice(0, 10)} → ${now.base.slice(0, 10)}). Findings describe the PR source compared with the reviewed base.`);
    if (now.status !== 'active') warnings.push(`The PR is now ${now.status}.`);
  } catch (error) {
    if (!run.active) throw error;
    freshness = { error: String(error?.message ?? error) };
    warnings.push(`The final version recheck failed (${freshness.error}); publication re-checks the source commit before posting.`);
  }
  return { freshness, moved: Boolean(freshness.head && freshness.head !== snapshot.head) };
}

/**
 * What the final recheck saw of a PR whose source moved during the review: the reviewed commit and the one seen then,
 * with their iterations, and what Azure DevOps lists as changed between the two iterations, matched with the reported
 * findings (`findings`: their IDs, by every listed path and the earlier path of a rename). The list is advice for a
 * person: a list that cannot be read is said so (`listError`), and nothing else depends on it, no model's input either.
 */
async function describeMove(ctx, run, snapshot, freshness, reported) {
  const move = { reviewed: snapshot.head, current: freshness.head, reviewedIteration: snapshot.iteration ?? null, currentIteration: freshness.iteration ?? null, checkedAt: freshness.checkedAt };
  try {
    const listed = await ctx.azure.changesBetween(run, snapshot, move.reviewedIteration, move.currentIteration);
    const paths = new Set(listed.named);
    Object.assign(move, { files: listed.files.map(file => file.path), complete: listed.complete,
      findings: reported.filter(row => paths.has(locationPath(row.finding?.location))).map(row => row.id) });
  } catch (error) {
    if (!run.active) throw error;
    move.listError = String(error?.message ?? error).slice(0, 300);
  }
  return move;
}

/**
 * The comments on the PR that a person can close: those all of whose findings the reviews of the chain found fixed
 * (`fixedComments`) and whose thread AZPR opened with their marker and nobody closed (`openThreads`), each by its thread
 * and its findings, with what its link needs (`threadPlaces`). The PR's threads are read once, and only where there is
 * such a comment. Only on record, for a person: threads that cannot be read are said so (`error`), and nothing else
 * depends on them.
 */
async function openComments(ctx, run, snapshot, { comments, retired }) {
  const settled = fixedComments(comments, retired);
  if (!settled.length) return undefined;
  try {
    const threads = await ctx.azure.threads(run, snapshot), open = openThreads(threads);
    const place = threadPlaces(threads, new Set(snapshot.changes.filter(change => !change.changeType?.includes('delete')).map(change => change.path)));
    const rows = settled.filter(({ thread, markers }) => markers.some(marker => open.get(thread)?.has(marker))).map(({ thread, findings }) => ({ thread, findings, ...place(thread) }));
    return rows.length ? { threads: rows } : undefined;
  } catch (error) {
    if (!run.active) throw error;
    return { error: String(error?.message ?? error).slice(0, 300) };
  }
}

// ------------------------------------------------------------------ findings and their checks

// The prefix of finding IDs: an answer numbers its own findings F-1, F-2, …, and the review's IDs use it too.
const LOCAL_PREFIX = 'F';
const lineCount = source => {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines.length;
};
export const REPORTED_REASON = 'Reported by its reviewer, which checked it against the source it read; it passed the runtime\'s format and source checks. No separate verification ran.';

/**
 * Check a finding's location against the reviewed commits: the file
 * exists at that version, the lines are in range and this session's own tools
 * showed that file's content. Only form and source are checked, never whether
 * the defect is real. `repairable` problems go back to the reviewer; `inline`
 * says whether the location is on a changed HEAD file.
 * @param {object} finding
 * @param {{snapshot: object, azure: object, run: object, reads?: Set<string>}} context
 */
export async function checkLocation(finding, { snapshot, azure, run, reads }) {
  const match = LOCATION.exec(String(finding.location ?? '').trim());
  if (!match) return { problem: `location ${JSON.stringify(finding.location ?? '')} must be head:/path:line or head:/path:start-end (base: only for content that exists only in BASE).`, repairable: true };
  const side = match[1] ?? 'head', path = match[2], start = match[3] ? Number(match[3]) : null, end = match[4] ? Number(match[4]) : start;
  const version = side === 'base' ? snapshot.base : snapshot.head, label = side.toUpperCase();
  const change = (snapshot.changes ?? []).find(item => item.path === path);
  let file;
  try { file = await azure.readFile(run, snapshot, path, version); }
  catch (error) {
    if (!run.active) throw error;
    if (error?.kind !== 'not-found') return { problem: `the runtime could not check ${path} at ${label} (${String(error?.message ?? error).slice(0, 200)}).`, repairable: false };
    const renamed = (snapshot.changes ?? []).find(item => item.originalPath === path)?.path;
    const hint = side === 'head' && change?.changeType?.includes('delete') ? ` It is deleted in this PR: use base:${path}:<line> for the removed content, or locate the finding at the HEAD code it affects.`
      : side === 'head' && renamed ? ` It was renamed to ${renamed} in HEAD.`
        : side === 'base' && change?.originalPath ? ` Its BASE path is ${change.originalPath}.`
          : side === 'base' && change?.changeType?.includes('add') ? ' It is added in this PR: use head:.' : '';
    return { problem: `${path} does not exist at ${label}.${hint}`, repairable: true };
  }
  if (file.binary || file.tooLarge) {
    return { problem: `${path} is ${file.binary ? 'a binary file' : 'larger than AZPR reads'} at ${label}, so its lines cannot be read: locate the finding at the readable code or configuration that supports it, or move it to report.`, repairable: true };
  }
  if (!start) return { problem: `location ${finding.location} needs a line or line range.`, repairable: true };
  const lines = lineCount(file.text);
  if (end < start || end > lines) return { problem: `lines ${start}${end === start ? '' : `-${end}`} are outside ${path} at ${label}, which has ${lines} line(s).`, repairable: true };
  if (!reads?.has(`${version}\n${path}`)) {
    return { problem: `this session did not read ${path} at ${label} with azpr_read_diff or azpr_read_file; read it and confirm the location, or move the concern to report.`, repairable: true };
  }
  return { ok: true, inline: side === 'head' && Boolean(change) && !change.changeType?.includes('delete') };
}


/**
 * A parsed reviewer answer is usable only with a findings array and at least
 * one reviewed file or accepted finding. Uses the answer's own IDs, which key
 * `invalid` and `checks`.
 */
export function usableAnswer(result, files) {
  if (!result?.structured || result.envelope?.findings !== true) return false;
  const reviewed = result.envelope?.coverage ? result.coverage.files.filter(path => files.includes(path)) : [];
  const accepted = result.findings.filter(finding => !result.invalid?.[finding.id]?.length && result.checks?.[finding.id]?.ok).length;
  return reviewed.length > 0 || accepted > 0;
}

/**
 * Accept one reviewer answer: the review contract with a required location,
 * plus the runtime's location and source checks. Field and location problems
 * get correction turns; what is still wrong afterwards is NEEDS_INFO.
 * `usable` follows usableAnswer. A usable PARTIAL answer with nothing to repair
 * that names unfinished work (gaps or assigned files not reviewed) also gets a
 * `followUp`: the runtime may ask the same session once to continue.
 */
export async function evaluateReview(answer, { task, snapshot, azure, run, reads }) {
  const { result, issues } = evaluateInitial(answer, { prefix: LOCAL_PREFIX, assigned: task.files, inventory: snapshot.files, filesComplete: snapshot.filesComplete });
  // A plain object, so the stage record shows each finding's check.
  const checks = {};
  for (const finding of result.findings) {
    if (!Object.hasOwn(result.invalid, finding.id)) checks[finding.id] = await checkLocation(finding, { snapshot, azure, run, reads });
  }
  const all = [...issues, ...Object.entries(checks).filter(([, check]) => check.repairable).map(([id, check]) => `${id}: ${check.problem}`)];
  const checked = { ...result, checks };
  const usable = usableAnswer(checked, task.files);
  const uncovered = task.files.filter(path => !result.coverage.files.includes(path));
  const unfinished = result.status === 'PARTIAL' && (result.coverage.gaps.length > 0 || uncovered.length > 0);
  return { result: checked, issues: all, usable,
    repairPrompt: all.length ? reviewRepairPrompt(all, { parseOnly: !result.structured && syntaxProblem(all) }) : undefined,
    ...(usable && !all.length && unfinished ? { followUp: { prompt: reviewFollowUpPrompt({ gaps: result.coverage.gaps, uncovered }), gaps: result.coverage.gaps, uncovered } } : {}) };
}

// Records identical in every field, character for character (their fields are trimmed when an answer is read):
// whitespace inside quoted code can tell two places apart, so it is not normalized.
const findingKey = finding => JSON.stringify(FINDING_FIELDS.filter(key => key !== 'id').map(key => String(finding?.[key] ?? '')));
const findingOnly = finding => Object.fromEntries(FINDING_FIELDS.filter(key => key !== 'id' && Object.hasOwn(finding, key)).map(key => [key, finding[key]]));

/** The fields of a finding whose text may name another finding of its answer. */
const PROSE_FIELDS = ['summary', 'evidence', 'counterevidence', 'suggestion'];
// An ID as a text names it: not inside a name (a letter, digit or hyphen before or after it, also across a run of
// underscores), but where Markdown emphasis wraps it in underscores (_F-1_).
const ID_TOKEN = new RegExp(`(?<![A-Za-z0-9-])(?<![A-Za-z0-9-]_+)${LOCAL_PREFIX}-[1-9]\\d*(?![A-Za-z0-9-])(?!_+[A-Za-z0-9-])`, 'g');
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
// For asking whether a text holds any finding ID where a reference could stand (`renameReferences` with this).
const ANY_ID = Object.freeze({ size: 1, has: () => true, get: () => '\u0000' });

/**
 * What an answer's text says of its own findings, by the IDs the answer gave them, with the review's IDs of those
 * findings (`ids`: the answer's ID -> the review's). Code stays as written: a fenced block (from a line that opens
 * with three or more backticks or tildes to a line of at least as many of the same and nothing else, or to the
 * end of the text), an inline code span (from a run of backticks to the next run of the same length; without
 * one, to the end of its paragraph), and an ID written directly between quotes, which is a literal and no
 * reference. Other IDs, and text without IDs of the answer, are left as they are.
 */
export function renameReferences(text, ids) {
  if (typeof text !== 'string' || !ids?.size) return text;
  const prose = part => part.replace(ID_TOKEN, (token, offset, whole) => {
    const before = whole[offset - 1], after = whole[offset + token.length];
    return !ids.has(token) || ((before === '"' || before === "'") && after === before) ? token : ids.get(token);
  });
  const spans = part => {
    let out = '', at = 0;
    // A backtick a backslash escapes opens no span.
    const opener = /(?<!\\)`+/g;
    for (let match; (match = opener.exec(part));) {
      const closer = new RegExp('(?<!`)' + match[0] + '(?!`)', 'g');
      closer.lastIndex = match.index + match[0].length;
      const end = closer.exec(part), stop = end ? end.index + end[0].length : part.length;
      out += prose(part.slice(at, match.index)) + part.slice(match.index, stop);
      at = opener.lastIndex = stop;
    }
    return out + prose(part.slice(at));
  };
  const out = [];
  let paragraph = [], fence = null;
  const flush = () => { if (paragraph.length) out.push(spans(paragraph.join('\n'))); paragraph = []; };
  for (const line of text.split('\n')) {
    if (fence) {
      out.push(line);
      if (fence.test(line)) fence = null;
      continue;
    }
    // A fence line is read without its carriage return (CRLF text); the line itself stays as it is.
    const open = FENCE.exec(line.replace(/\r$/, ''));
    // A fence of backticks has no backtick in its info string; one that does is inline code.
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
      flush();
      out.push(line);
      fence = new RegExp(`^ {0,3}${open[1][0]}{${open[1].length},}[ \\t]*\\r?$`);
      continue;
    }
    if (!line.trim()) { flush(); out.push(line); continue; }
    paragraph.push(line);
  }
  flush();
  return out.join('\n');
}

/**
 * The merges of a duplicate check, with a carried finding kept wherever the check merged one with new findings,
 * whichever of them the model named as the one that stays: the others of its group are merged into it, the one the
 * model kept with the reason it gave for the carried one. A check never joins two carried findings (they are
 * findings of one source), so a group holds at most one.
 */
function keepCarried(merges, carried) {
  if (!carried.size) return merges;
  const groups = new Map();
  for (const merge of merges) groups.set(merge.mergedInto, [...(groups.get(merge.mergedInto) ?? []), merge]);
  return [...groups].flatMap(([kept, rows]) => {
    const own = rows.find(row => carried.has(row.id));
    if (!own || carried.has(kept)) return rows;
    return [{ id: kept, mergedInto: own.id, reason: own.reason }, ...rows.filter(row => row !== own).map(row => ({ ...row, mergedInto: own.id }))];
  });
}

/**
 * The order in which a review numbers its findings: by side (HEAD first), path
 * and lines, then by where each was reported (pass, shard, part of a split
 * shard, place in its answer). Nothing here depends on which session finished
 * first or on the IDs a model wrote. A finding without a usable location comes
 * after those with one.
 */
function placeKey(entry) {
  const match = LOCATION.exec(String(entry.finding.location ?? '').trim());
  const start = match?.[3] ? Number(match[3]) : 0;
  return { located: match ? 0 : 1, side: match?.[1] === 'base' ? 1 : 0, path: match?.[2] ?? '', start, end: match?.[4] ? Number(match[4]) : start };
}
function byPlaceAndSource(a, b) {
  const x = placeKey(a), y = placeKey(b);
  return x.located - y.located || x.side - y.side || (x.path < y.path ? -1 : x.path > y.path ? 1 : 0) || x.start - y.start || x.end - y.end ||
    a.task.pass - b.task.pass || a.task.index - b.task.index || ((a.task.part ?? '') < (b.task.part ?? '') ? -1 : (a.task.part ?? '') > (b.task.part ?? '') ? 1 : 0) || a.position - b.position;
}

/**
 * The findings a duplicate check compares: those still reported on one side of
 * one file, where two of them come from different reviewer sessions (a finding
 * that stands for identical records of several sessions shares each of them). Groups
 * are sorted by side and path and keep the findings in the review's order, so a
 * check's input is the same whatever order the sessions finished in.
 * @param {{id: string, status: string, finding?: object, sessions: string[]}[]} dispositions
 */
export function duplicateGroups(dispositions) {
  const groups = new Map();
  for (const entry of dispositions) {
    if (entry.status !== 'REPORTED') continue;
    const match = LOCATION.exec(String(entry.finding.location ?? '').trim());
    if (!match) continue;
    const side = match[1] ?? 'head', key = `${side}\n${match[2]}`;
    if (!groups.has(key)) groups.set(key, { side, path: match[2], items: [] });
    groups.get(key).items.push(entry);
  }
  // Worth a check only where two findings could be merged at all: two that share no session.
  const comparable = items => items.some((a, index) => items.slice(index + 1).some(b => !a.sessions.some(session => b.sessions.includes(session))));
  return [...groups.entries()].filter(([, group]) => comparable(group.items))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, group]) => group);
}

/** Of a person's adjustments, those of the findings that are still there; nothing where none is left. */
function adjustmentsOf({ excluded, severity, carried }, ids) {
  const kept = { excluded: excluded.filter(id => ids.has(id)), severity: Object.fromEntries(Object.entries(severity).filter(([id]) => ids.has(id))), carried };
  return kept.excluded.length || Object.keys(kept.severity).length ? { carriedAdjustments: kept } : {};
}

/** Findings one severity-rating session receives: it reads the code of each. */
const RATING_BATCH = 8;
const RATING_DESCRIPTION_CHARACTERS = 4000;
const RATING_TARGET_BASE = 'Azure DevOps reported no merge base, so BASE is the tip of the target branch: besides what this pull request changes, BASE and HEAD can differ in what that branch changed since.';
// How much of the list of changed files a rating session is given, in characters of its JSON.
const RATING_FILES_CHARACTERS = 12000;
// What a rating session sees of a finding: its text and its place, never a level, a count or where it came from.
const RATED_FIELDS = Object.freeze(['summary', 'location', 'evidence', 'counterevidence', 'suggestion']);

/**
 * The changed files for a rating session: their paths and kinds of change, as many as fit. They stand in the input
 * itself, since the role has no tool that opens a private file: that directory holds levels too.
 */
function filesForRating({ changes, filesComplete }) {
  const changedFiles = [];
  let characters = 0;
  for (const { path, changeType, originalPath } of changes) {
    const entry = { path, changeType, ...(originalPath ? { originalPath } : {}) };
    characters += JSON.stringify(entry).length + 1;
    if (characters > RATING_FILES_CHARACTERS) break;
    changedFiles.push(entry);
  }
  const leftOut = changes.length - changedFiles.length;
  return { changedFiles, changedFilesComplete: filesComplete && !leftOut, ...(leftOut ? { changedFilesLeftOut: leftOut } : {}) };
}

/**
 * Severity rating: sessions that read the PR's repository rate the findings
 * that are still reported by what the code shows, without being told the level
 * their reviewer gave them, so that the findings of different reviewers are
 * levelled on one scale. A batch whose session fills its context, or whose
 * answer reaches the output limit, is split in two. It runs with
 * models.<mode>.rater, or with the first reviewer model where that is empty;
 * rater: false switches it off. A finding the rating does not cover, and every
 * finding of a failed session, keeps its reviewer's severity, which the record
 * keeps in any case (`reviewerSeverity`), with the rating's reason where the
 * level changed (`ratingReason`). Returns what the method description
 * says of the rating; `basis` tells it from one that knew the texts alone, as
 * reviews saved before 0.10.0 have.
 */
async function rateSeverities(ctx, run, { snapshot, dispositions, warnings }) {
  const { progress, settings } = ctx;
  const rater = roleFor(run.profile, 'rating');
  const state = raterState(settings, run.profile);
  if (state === 'off' || !stageModel(settings, rater)) return { state: 'off', sessions: 0, failed: 0, rated: 0, kept: 0 };
  const rated = dispositions.filter(row => row.status === 'REPORTED');
  const outcome = { state, model: stageModel(settings, rater), basis: 'source', sessions: 0, failed: 0, rated: 0, kept: 0 };
  if (!rated.length) return outcome;
  const count = Math.ceil(rated.length / RATING_BATCH);
  const batches = Array.from({ length: count }, (_, index) => ({ role: rater, rows: rated.slice(index * RATING_BATCH, (index + 1) * RATING_BATCH), index, count }));
  progress(run, `Severity rating: ${rated.length} finding(s) in ${count} session(s).`);
  const description = text(snapshot.description) ? snapshot.description : '';
  const change = { title: snapshot.title ?? '', description: description.length > RATING_DESCRIPTION_CHARACTERS
    ? `${description.slice(0, RATING_DESCRIPTION_CHARACTERS)} […]` : description,
  // The reviewers know this from their snapshot; without it, what the target branch added since reads as removed here.
  ...(snapshot.baseKind === 'target' ? { base: RATING_TARGET_BASE } : {}) };
  const files = filesForRating(snapshot);
  const outcomes = await runSplittingPool(run, batches, settings.workflow.parallelSessions, batchRunner(ctx, run, ({ rows }) => {
    const ids = rows.map(row => row.id);
    return {
      payload: { outputLanguage: settings.outputLanguage, change,
        assignment: { kind: 'rating', findingIds: ids,
          findings: rows.map(row => ({ id: row.id, ...Object.fromEntries(RATED_FIELDS.filter(key => Object.hasOwn(row.finding, key)).map(key => [key, row.finding[key]])) })), ...files } },
      handler: {
        splittable: ids.length > 1,
        evaluate(answer) {
          const { result, issues } = evaluateRatings(answer, { ids });
          // Usable where it rated something: its valid ratings stand if a correction turn fails.
          return { result, issues, usable: result.structured && result.ratings.length > 0,
            repairPrompt: issues.length ? ratingRepairPrompt(issues, { parseOnly: !result.structured && syntaxProblem(issues) }) : undefined };
        },
      },
    };
  }));
  if (!run.active) throw new Error(run.reason || 'Review stopped.');
  // The sessions whose outcome counts: the two halves of a batch that was split, not the session that was given up.
  outcome.sessions = outcomes.length;
  for (const { task, result, error } of outcomes.sort(byPass)) {
    // Each batch says which it is, so that two batches that fail alike are two warnings, not one.
    const batch = batchLabel(task), items = task.rows;
    if (!result) {
      outcome.failed++;
      outcome.kept += items.length;
      warnings.push(`${stageName('The severity rating', batch)} failed (${error?.message ?? 'unknown error'}); its ${items.length} finding(s) keep their reviewer's severity.`);
      continue;
    }
    const byId = new Map(result.ratings.map(row => [row.id, row]));
    for (const item of items) {
      const row = byId.get(item.id);
      if (!row) { outcome.kept++; continue; }
      outcome.rated++;
      item.finding = { ...item.finding, severity: row.severity };
      item.ratedSeverity = row.severity;
      // Why the level is another than the reviewer's, for the report alone: on the row and never in the finding,
      // whose fields the duplicate check, the fix check and comment planning are handed.
      if (row.severity !== item.reviewerSeverity && row.reason) item.ratingReason = row.reason;
    }
    warnings.push(...result.warnings.map(message => `${stageName('Severity rating', batch)}: ${message}`));
  }
  return outcome;
}

/**
 * One review. Each entry of the mode's model list is a pass: an independent
 * reviewer session per shard that covers functional and failure focus and
 * checks its own findings against the source. The runtime then checks each
 * finding's form and source (REPORTED, or NEEDS_INFO), numbers the findings in
 * a fixed order, removes records identical in every field, has a duplicate
 * check merge repeated reports of one defect, and has the findings rated.
 * Status, coverage and method are reported separately: a parsed answer without
 * a usable review never makes a commentable COMPLETE, zero findings never hide
 * files that were not reviewed, and a pass that fails leaves the others' work.
 *
 * A review of what changed since an earlier one (`request.since`) runs the same stages on the files that
 * `prepareSince` in since.mjs settles (or it says why no review is made): those whose diff is not the one the earlier
 * review reviewed, or all where one left the PR, given to its reviewers as any files are. What became of the earlier
 * review's findings is checked in sessions of its own in the same pool (fix-check.mjs). An earlier finding keeps its
 * ID and level; new findings are numbered after the highest number the chain of reviews has used. All earlier
 * findings, also those the check calls fixed, take part in the duplicate check as findings of one source, where the
 * earlier one stays: a new finding that repeats one says that it is still there. Only then do the fixed ones leave.
 * They are not rated again. No reviewer, duplicate check or rating is told any of this: no input of those stages
 * differs in form from that of a review of those files.
 * @param {object} ctx { azure, runStage, progress, settings, dataFor, earlier }; `earlier(snapshot)` gives the copy
 *   of the earlier review a `--since` run builds on, or null
 * @param {object} run
 * @param {object} request parsed /pr-review arguments
 */
export async function runReview(ctx, run, request) {
  const { azure, runStage, progress, settings } = ctx;
  const { store, snapshot, warnings, modelSnapshot } = await prepareSnapshot(ctx, run, request);
  // The earlier review is chosen once, when the snapshot is read, and copied before anything else is awaited.
  const since = request.since ? await prepareSince(ctx, run, { request, mode: run.profile, snapshot, earlier: ctx.earlier(snapshot) }) : null;
  const checks = since ? checkTasks(since, roleFor(run.profile, 'fix-check')) : [], asked = checks.reduce((sum, task) => sum + task.rows.length, 0);
  if (since) {
    progress(run, `Since review ${since.review} of ${since.commit.slice(0, 10)}: ${since.reviewed.length} file(s) are reviewed now and ${since.carried.length} are carried. ` +
      (since.left ? `${since.left} of that review's files left the PR, so every file is reviewed again. ` : '') +
      (asked ? `${asked} earlier finding(s) are checked in ${checks.length} session(s), to say which are fixed.` : 'No earlier finding has to be checked.'));
  }
  // Without files to review now (a merge of the target that touched no file of the PR, say) no reviewer runs.
  const shards = since && !since.reviewed.length ? [] : shardFiles(since ? since.reviewed : snapshot.files, settings.workflow.shardFiles);
  const roles = reviewerRoles(settings, run.profile), passes = roles.length;
  // One pool for every pass of every shard and the check of earlier findings: the session limit holds for the
  // review, not per pass.
  // A shard's sessions number their findings in a range of the shard's own (F-1001, F-2001, …), apart from the
  // review's IDs, which the runtime gives once every pass has answered and then puts where an answer's text names
  // one of its own findings. Every pass of a shard gets the same range, so that no pass's input differs from
  // another's.
  const tasks = roles.flatMap((role, pass) => shards.map((files, index) => ({ role, pass, passes, files, index, count: shards.length, base: (index + 1) * 1000 + 1 })));
  // In the words of the sessions' names: reviewers (passes) and parts of the changed files (shards).
  const files = since ? 'the files reviewed now' : 'the changed files';
  const who = passes > 1 ? `${passes} independent reviewers` : 'one reviewer', what = shards.length > 1 ? `each of ${shards.length} parts of ${files}` : files;
  progress(run, tasks.length ? `Review: ${tasks.length} session(s), ${who} for ${what}; no separate verification follows.`
    : 'Review: no file is reviewed now, so no reviewer runs; the review is made of what is carried.');
  const reviewTask = reviewRunner(ctx, run, request, { snapshot, modelSnapshot, handlerFor: task => ({
    evaluate: (answer, _previous, session) => evaluateReview(answer, { task, snapshot, azure, run, reads: session?.reads }),
    // Only a shard of several files can be split: one of one file keeps an answer it gave before its context overflowed.
    splittable: task.files.length > 1,
  }) });
  const checkTask = since && checkRunner(ctx, run, { snapshot, store, placed: since.placed, locate: (finding, reads) => checkLocation(finding, { snapshot, azure, run, reads }) });
  const ended = await runSplittingPool(run, [...checks, ...tasks], settings.workflow.parallelSessions, task => (task.check ? checkTask(task) : reviewTask(task)));
  if (!run.active) throw new Error(run.reason || 'Review stopped.');
  const outcomes = ended.filter(({ task }) => !task.check).sort(byPass), checked = ended.filter(({ task }) => task.check).sort(byPass);
  // Of the sessions that failed for good, for the receipt: the models whose context a single file filled, which leaves
  // nothing to split, in the passes' order and not in that of the moments the sessions ended; and whether another failed.
  const failures = outcomes.filter(outcome => !outcome.result), full = failures.filter(({ task, error }) => error?.execution?.compaction && task.files.length === 1);
  if (failures.length) run.reviewerFailures = { full: [...new Set(full.map(({ task }) => stageModel(settings, task.role).replace(/#.*$/, '')))], other: failures.length > full.length };
  // Why a check of earlier findings gave no answer: for the receipt, and no warning of the review, since those are
  // given to the comment planner, which is told nothing of a check.
  const unanswered = checked.filter(({ result }) => !result?.checks.some(check => !check.code));
  if (unanswered.length) run.checkFailures = [...new Set(unanswered.map(({ error }) => error?.message || 'no usable answer'))];
  if (tasks.length && !outcomes.some(outcome => outcome.result)) throw new Error(`Every review session failed: ${[...new Set(outcomes.map(outcome => outcome.error?.message).filter(Boolean))].slice(0, 3).join(' | ')}`);

  const collected = [], reports = [], answerReports = [], answerGaps = [], initialReports = [], unusableTexts = [], discovered = new Set();
  // Per pass: the assigned paths a usable answer reported as reviewed. Retries, follow-ups and the parts of a
  // split shard belong to their pass; a path counts once per pass however often it is named.
  const reviewedBy = roles.map(() => new Set());
  const coverage = Object.fromEntries(roles.map(role => [role, { assigned: 0, covered: 0, failedFiles: [], gaps: [] }]));
  // Per pass, the shard sessions whose outcome its coverage rests on: a split shard counts its two halves, not the
  // session that overflowed, and a session retried after a transient failure counts once. The stage records and the
  // receipt list every session that ran.
  const passRecords = roles.map((role, pass) => ({ pass: pass + 1, model: stageModel(settings, role), sessions: 0, failed: 0 }));
  let usable = 0, failedSessions = 0, reviewerGaps = false;
  for (const { task, result, error } of outcomes) {
    const label = sessionLabel(task), named = stageName('The review session', label), entry = coverage[task.role], record = passRecords[task.pass];
    entry.assigned += task.files.length;
    record.sessions++;
    if (!result) {
      failedSessions++; record.failed++;
      entry.failedFiles.push(...task.files);
      warnings.push(`${named} failed (${error?.message ?? 'unknown error'}); its ${task.files.length || 'unknown'} file(s) were not reviewed${passes > 1 ? ' in this pass' : ''}.`);
      continue;
    }
    const isUsable = usableAnswer(result, task.files);
    const reviewed = result.envelope?.coverage ? [...new Set(result.coverage.files.filter(path => task.files.includes(path)))] : [];
    if (!isUsable) {
      failedSessions++; record.failed++;
      entry.failedFiles.push(...task.files);
      warnings.push(`${named} returned no usable review (${result.structured ? 'no reviewed file or usable finding' : 'no structured answer'}); its ${task.files.length} file(s) count as not reviewed${passes > 1 ? ' in this pass' : ''}.`);
      if (text(result.report)) unusableTexts.push({ session: sessionOf(task), label, text: result.report });
    } else {
      usable++;
      for (const path of reviewed) reviewedBy[task.pass].add(path);
      entry.covered += reviewed.length;
      answerGaps.push({ role: task.role, session: sessionOf(task), gaps: result.coverage.gaps, pass: task.pass + 1, files: task.files });
      if (result.coverage.gaps.length) reviewerGaps = true;
      for (const path of result.additionalFiles) discovered.add(path);
      if (text(result.report)) answerReports.push({ session: sessionOf(task), label, text: result.report });
    }
    // The session that reported a finding is recorded by the runtime, never derived from IDs. The checks are
    // keyed by the answer's own IDs, which stay with the finding (`localId`).
    const session = sessionOf(task);
    result.findings.forEach((finding, position) => {
      const problems = result.invalid?.[finding.id] ?? [], check = result.checks?.[finding.id];
      const verdict = !isUsable ? { status: 'NEEDS_INFO', reason: 'The finding comes from a reviewer answer that was not usable. [Runtime: not eligible for comments.]' }
        : problems.length ? { status: 'NEEDS_INFO', reason: `The finding is ${problems.join('; ')} after the correction turns. [Runtime: not eligible for comments.]` }
          : !check?.ok ? { status: 'NEEDS_INFO', reason: `The location check failed: ${check?.problem ?? 'it was not checked.'} [Runtime: not eligible for comments.]` }
            : { status: 'REPORTED', reason: REPORTED_REASON, inline: check.inline };
      // An ID the parser had to give a finding (none, a malformed or a repeated one) is no ID the answer's text uses.
      collected.push({ ...verdict, finding: findingOnly(finding), localId: finding.id, suppliedId: finding.generatedId ? undefined : finding.id, task, session, position });
    });
    initialReports.push({ role: task.role, shard: `${task.index + 1}/${task.count}${task.part ?? ''}`, ...(passes > 1 ? { pass: task.pass + 1 } : {}), files: task.files.length, status: result.status,
      structured: result.structured, usable: isUsable, report: result.report, gaps: result.coverage.gaps, warnings: result.warnings });
    warnings.push(...result.warnings.map(message => `${stageName('Review', label)}: ${message}`));
  }

  // The review's IDs, in a fixed order, before anything is merged.
  collected.sort(byPlaceAndSource);
  // A review that builds on an earlier one is made of what is carried and of this run's own findings. It is built
  // where a reviewer of this run gave a usable review, or none was needed; where none did, nothing is carried,
  // whatever the check of the earlier findings said: the result is this run's alone, is not saved, and the earlier
  // review stays what it was.
  const building = Boolean(since) && (usable > 0 || !tasks.length);
  const carriedRows = building ? since.rows : [];
  if (building) applyChecks(carriedRows, checked);
  const carriedIds = new Set(carriedRows.filter(row => row.status === 'REPORTED').map(row => row.id));
  // New findings are numbered after the highest number the chain of reviews has used: no ID names two findings.
  const offset = since ? since.lastId : 0, idOf = index => `${LOCAL_PREFIX}-${offset + index + 1}`;
  // The carried rows first, in the earlier review's order, then this run's own (`fresh`). The fixed ones are among
  // them until the new findings have been compared with them.
  const findings = [], compared = [...carriedRows], fresh = [];
  // Where an answer's text names one of its own findings by an ID the answer gave it, the review names that
  // finding by its review ID: in the finding fields, the notes and the gaps. Code stays as written
  // (`renameReferences`), and the answer's own ID stays on record (`localId`). Until the merges are settled a text
  // names the ID its finding was given; once they are, it names the finding that stays, which is what the rating,
  // the comments and every reader see.
  const ownIds = new Map();
  collected.forEach((entry, index) => {
    if (!ownIds.has(entry.session)) ownIds.set(entry.session, new Map());
    const ids = ownIds.get(entry.session);
    if (entry.suppliedId && !ids.has(entry.suppliedId)) ids.set(entry.suppliedId, idOf(index));
  });
  const named = (session, survivorOf = id => id) => new Map([...(ownIds.get(session) ?? [])].map(([own, id]) => [own, survivorOf(id)]));
  const proseOf = (finding, ids) => Object.fromEntries(Object.entries(finding).map(([key, value]) => [key, PROSE_FIELDS.includes(key) ? renameReferences(value, ids) : value]));
  // Records identical in every field are duplicates, where what their texts name is the same: a finding that
  // names itself names itself in each copy, and texts that name different other findings differ, for the
  // duplicate check to decide about.
  const keys = new Map();
  collected.forEach((entry, index) => {
    const id = idOf(index), finding = proseOf(entry.finding, named(entry.session));
    // In the key, a reference reads as what it names, apart from any text that only looks like an ID.
    const self = new Map([...named(entry.session)].map(([own, review]) => [own, review === id ? '\u0000itself' : `\u0000${review}`]));
    keys.set(id, findingKey(proseOf(entry.finding, self)));
    const row = { id, status: entry.status, reason: entry.reason,
      ...(entry.status === 'REPORTED' ? { finding, inline: entry.inline, reviewerSeverity: finding.severity } : { partialFinding: finding }),
      shard: entry.session, pass: entry.task.pass + 1, localId: entry.localId, sessions: [entry.session] };
    fresh.push(row);
    compared.push(row);
  });
  // Only records identical in every field are duplicates; findings on the same lines stay separate. The first in
  // the review's order stays, and it stands for the sessions that reported the same record as a usable finding.
  const kept = new Map();
  let duplicates = 0;
  // In the duplicate check carried findings are findings of one source, under a label of a session's form that no
  // session of this run has: part 1 of the run's parts, of a pass one beyond its passes. `standsFor` is what each
  // carried finding stands for in this run: that source, and the sessions whose record repeats it exactly.
  const carriedSource = `1/${shards.length || 1} pass ${passes + 1}`;
  const standsFor = new Map([...carriedIds].map(id => [id, [carriedSource]]));
  // A new record that repeats a carried finding is that finding once more, and the carried one stays. The runtime
  // takes it for a repeat only where it is identical in every field as each is written (its level compared with the
  // one the carried finding's reviewer gave), where its text holds no finding ID in a place a reference could stand
  // (a saved text does not say which of its IDs were references, so texts that hold one are never matched by their
  // letters) and where one carried finding matches. A carried finding has one place for this: the lines it has now,
  // or where it has none, those it had last, in the earlier review or at its last report. The same words at another
  // place are another record, since a session files one finding per place that needs its own correction. Every other
  // repeat is the duplicate check's.
  const linesOf = row => [row.finding.location, row.carried.location, row.origin.location].find(hasLines);
  const carriedTexts = new Map();
  for (const row of carriedRows) {
    if (row.status !== 'REPORTED') continue;
    const key = findingKey({ ...row.finding, location: linesOf(row), severity: row.reviewerSeverity });
    carriedTexts.set(key, [...(carriedTexts.get(key) ?? []), row]);
  }
  const namesNoFinding = finding => PROSE_FIELDS.every(key => renameReferences(finding[key], ANY_ID) === finding[key]);
  if (carriedTexts.size) collected.forEach((entry, index) => {
    const same = carriedTexts.get(findingKey(entry.finding)) ?? [], row = fresh[index];
    if (same.length !== 1 || !namesNoFinding(entry.finding)) return;
    const [first] = same;
    // A record that needs information reports nothing again: it is no alias of a finding that may leave.
    if (row.status !== 'REPORTED' && first.check.state === 'fixed') return;
    if (row.status === 'REPORTED') {
      standsFor.get(first.id).push(...row.sessions);
      first.alsoReported = [...(first.alsoReported ?? []), { id: row.id, sessions: row.sessions, severity: row.reviewerSeverity }];
    }
    Object.assign(row, { status: 'MERGED', mergedInto: first.id, reason: `Identical in every field to ${first.id}. [Runtime: exact duplicate.]`, mergedFinding: row.finding ?? row.partialFinding });
    delete row.finding; delete row.inline; delete row.partialFinding;
    duplicates++;
  });
  for (const status of ['REPORTED', 'NEEDS_INFO']) for (const entry of fresh.filter(row => row.status === status)) {
    const key = keys.get(entry.id);
    if (!kept.has(key)) { kept.set(key, entry); continue; }
    const first = kept.get(key);
    if (status === 'REPORTED' && first.status === 'REPORTED') first.sessions = [...new Set([...first.sessions, ...entry.sessions])];
    Object.assign(entry, { status: 'MERGED', mergedInto: first.id, reason: `Identical in every field to ${first.id}. [Runtime: exact duplicate.]`, mergedFinding: entry.finding ?? entry.partialFinding });
    delete entry.finding; delete entry.inline; delete entry.partialFinding;
    duplicates++;
  }
  if (duplicates) warnings.push(`Removed ${duplicates} exact duplicate finding(s); findings that differ in any field are kept.`);

  // The duplicate check: what different sessions reported on one side of one file is compared by the first
  // reviewer model. It only merges, and never two findings of one session; a failed check keeps every finding.
  // The label stands for the carried findings in the check alone: it is never recorded as a session that ran.
  const groups = duplicateGroups(carriedIds.size ? compared.map(row => (standsFor.has(row.id) ? { ...row, sessions: standsFor.get(row.id) } : row)) : compared);
  const duplicateCheck = { groups: groups.length, failed: 0, merged: 0, refused: 0 };
  // The findings of which the check did not settle whether they repeat another: those of a check that failed, and
  // those a merge names that was not applied.
  const unsettled = new Set();
  // A group is what was reported on one side of one file, named as a location names that side (base:/a.ts).
  const place = group => `${group.side === 'base' ? 'base:' : ''}${group.path}`;
  if (groups.length) {
    progress(run, `Duplicate check: ${groups.length} group(s) of findings from more than one reviewer session, in ${new Set(groups.map(group => group.path)).size} file(s).`);
    const checker = roleFor(run.profile, 'dedupe');
    const compares = await runPool(groups.map((group, index) => ({ group, index, count: groups.length })), settings.workflow.parallelSessions, async task => {
      const ids = task.group.items.map(item => item.id);
      const sessions = Object.fromEntries(task.group.items.map(item => [item.id, item.sessions]));
      const candidates = task.group.items.map(({ id, sessions: reportedBy, finding }) => ({ ...finding, id, session: reportedBy.join(' + ') }));
      try {
        // Preparing the input is part of the check: a write that fails costs this file's check, not the review.
        const payload = {
          prUrl: request.prUrl, userContext: request.userContext, outputLanguage: settings.outputLanguage, snapshot: modelSnapshot,
          assignment: { kind: 'duplicates', file: task.group.path, side: task.group.side, findingIds: ids, findings: await store.pack(candidates, 40000) },
        };
        const result = await runStage(run, checker, payload, {
          evaluate(answer) {
            const { result, issues } = evaluateDuplicates(answer, { ids, sessions });
            // Usable where it decided something: its valid merges stand if a correction turn fails.
            return { result, issues, usable: result.structured && result.decided === true,
              repairPrompt: issues.length ? duplicateRepairPrompt(issues, { parseOnly: !result.structured && syntaxProblem(issues) }) : undefined };
          },
        }, { label: task.count > 1 ? `group ${task.index + 1} of ${task.count}` : '' });
        return { ...task, result };
      } catch (error) {
        if (!run.active) throw error;
        return { ...task, error };
      }
    });
    if (!run.active) throw new Error(run.reason || 'Review stopped.');
    const byId = new Map(compared.map(row => [row.id, row]));
    for (const { group, result, error } of compares) {
      for (const id of result?.decided === true ? result.leftOut ?? [] : group.items.map(item => item.id)) unsettled.add(id);
      if (!result) {
        duplicateCheck.failed++;
        warnings.push(`The duplicate check of ${place(group)} failed (${error?.message ?? 'unknown error'}); its ${group.items.length} findings stay reported and may include duplicates.`);
        continue;
      }
      // An answer without usable JSON, or without a list of merges, also after the correction turns, decided
      // nothing: a failed check, whose findings all stay as they are.
      const decided = result.structured !== false && result.decided === true;
      if (!decided) duplicateCheck.failed++;
      duplicateCheck.refused += result.refused ?? 0;
      for (const merge of decided ? keepCarried(result.merges, carriedIds) : []) {
        const entry = byId.get(merge.id), target = byId.get(merge.mergedInto);
        // No merge removes a carried finding, whatever a check answered.
        if (entry?.status !== 'REPORTED' || target?.status !== 'REPORTED' || carriedIds.has(entry.id)) continue;
        // A carried finding keeps the sessions its own review recorded; what this run reported of it is listed with it.
        if (!carriedIds.has(target.id)) target.sessions = [...new Set([...target.sessions, ...entry.sessions])];
        // What the kept finding stands for: each merged report with its session and the level its reviewer gave it.
        target.alsoReported = [...(target.alsoReported ?? []), { id: entry.id, sessions: entry.sessions, severity: entry.reviewerSeverity }, ...(entry.alsoReported ?? [])];
        Object.assign(entry, { status: 'MERGED', mergedInto: target.id, reason: `${merge.reason} [Runtime: merged by the duplicate check of independent reviewer sessions.]`, mergedFinding: entry.finding });
        delete entry.finding; delete entry.inline; delete entry.alsoReported;
        duplicateCheck.merged++;
      }
      if (text(result.report)) reports.push(`### Duplicate check: ${place(group)}\n\n${result.report}`);
      warnings.push(...result.warnings.map(message => `Duplicate check of ${place(group)}: ${message}`));
    }
    progress(run, `Duplicate check finished: ${duplicateCheck.merged} finding(s) merged into another session's finding.`);
  }
  // A record merged as an exact duplicate into a finding the duplicate check merged in turn names the finding that
  // stays, so that every merged ID leads to one that a person can see, adjust and comment on.
  const byIdAll = new Map(compared.map(row => [row.id, row]));
  for (const row of compared) {
    if (row.status !== 'MERGED') continue;
    const seen = new Set([row.id]);
    let target = byIdAll.get(row.mergedInto);
    while (target?.status === 'MERGED' && !seen.has(target.id)) { seen.add(target.id); target = byIdAll.get(target.mergedInto); }
    if (target && target.id !== row.mergedInto) row.mergedInto = target.id;
  }
  // The merges are settled: a text that names a finding that was merged names the finding that stays, the one a
  // person can see, adjust and exclude.
  const survivorOf = id => byIdAll.get(id)?.status === 'MERGED' ? byIdAll.get(id).mergedInto : id;
  collected.forEach((entry, index) => {
    const id = idOf(index), row = byIdAll.get(id), finding = proseOf(entry.finding, named(entry.session, survivorOf));
    for (const key of ['finding', 'partialFinding', 'mergedFinding']) if (row[key]) row[key] = finding;
    findings.push({ ...finding, id, origin: entry.task.role });
  });
  // What each earlier finding is now. One was reported again where a usable finding of this run was merged into it
  // or repeats it in every field: that is on its record (`alsoReported`), and the first in the review's order speaks.
  const again = new Map();
  for (const row of carriedRows) {
    const repeats = new Set((row.alsoReported ?? []).map(report => report.id)), index = fresh.findIndex(entry => repeats.has(entry.id));
    if (index >= 0) again.set(row.id, { id: fresh[index].id, finding: fresh[index].mergedFinding, inline: collected[index].inline });
  }
  const settled = settleChecks(carriedRows, { again, unsettled, placed: since?.placed, now: { review: run.id, commit: snapshot.head } });
  const dispositions = [...settled.rows, ...fresh], stays = settled.rows.filter(row => row.status === 'REPORTED');
  if (building) await markUnchangedCode(dispositions, fresh, { marked: since.marked, head: snapshot.head, same: since.same, placed: since.placed });
  const reportOf = ({ session, label, text: body }) => {
    const value = renameReferences(body, named(session, survivorOf));
    // A heading that says which session wrote it, such as "Reviewer 1 of 2, part 3 of 7".
    return label ? `### ${label[0].toUpperCase()}${label.slice(1)}\n\n${value}` : value;
  };
  reports.unshift(...answerReports.map(reportOf));
  // Which file each pass reviewed and which answer named which gaps, for the record: the report names the files that
  // the passes' lists leave out, and nothing else a person or a model is shown is made of it. The files are in the
  // snapshot's order and the answers in the tasks' order, so the record does not depend on which session finished first.
  // What is carried counts for every pass: the earlier review covered those files in each of them. Its gap entries
  // stand with the files of theirs that are still carried, and coverage is incomplete while one stands.
  if (building) {
    for (const reviewed of reviewedBy) for (const path of since.carried) reviewed.add(path);
    for (const entry of since.gaps) {
      coverage[roles[entry.pass - 1]]?.gaps.push(...entry.gaps);
      reviewerGaps = true;
    }
  }
  const fileCoverage = { passes: reviewedBy.map((reviewed, pass) => ({ pass: pass + 1, files: snapshot.files.filter(path => reviewed.has(path)) })), gaps: building ? [...since.gaps] : [] };
  for (const { role, session, gaps, pass, files } of answerGaps) {
    const texts = gaps.map(gap => renameReferences(gap, named(session, survivorOf)));
    coverage[role].gaps.push(...texts);
    if (texts.length) fileCoverage.gaps.push({ pass, session, files: [...files], gaps: texts });
  }

  // Only this run's findings are rated: a carried finding keeps the level its review gave it.
  const rating = await rateSeverities(ctx, run, { snapshot, dispositions: fresh, warnings });

  const search = searchLimitation(run, settings);
  if (search) warnings.push(search);
  if (discovered.size) warnings.push(`Reviewers reported ${discovered.size} changed path(s) missing from Azure's list: ${[...discovered].slice(0, 20).join(', ')}${discovered.size > 20 ? ', ...' : ''}`);
  // Two numbers, of the changed files Azure listed: reviewed in at least one pass, and reviewed in every pass.
  const reviewedOnce = snapshot.files.filter(path => reviewedBy.some(set => set.has(path))).length;
  const reviewedByAll = snapshot.files.filter(path => reviewedBy.every(set => set.has(path))).length;
  // Of the files this run was to review, those that a pass of it reviewed: with the carried ones they are the
  // first number above. A file that no pass of this run reviewed is none of them, whatever it was assigned to.
  const reviewedNow = building ? since.reviewed.filter(path => reviewedBy.some(set => set.has(path))).length : 0;
  const unreviewedFiles = snapshot.files.length - reviewedOnce;
  const reasons = [...(failedSessions && unreviewedFiles ? ['shard-failed'] : []), ...(snapshot.filesComplete ? [] : ['partial-file-list']), ...(reviewerGaps ? ['reviewer-gaps'] : [])];
  const coverageSummary = { complete: !unreviewedFiles && !reasons.length, unreviewedFiles, filesComplete: snapshot.filesComplete, reasons,
    files: snapshot.files.length, passes, reviewedOnce, reviewedByAll, failedSessions };
  const reported = dispositions.filter(row => row.status === 'REPORTED').length;
  const became = Object.fromEntries(['open', 'partly', 'unclear'].map(state => [state, stays.filter(row => row.check.state === state).length]));
  became.fixed = settled.retired.filter(row => row.reason === 'fixed').length;
  if (building && carriedIds.size) progress(run, `Earlier findings: ${became.open} still there, ${became.partly} partly fixed, ${became.unclear} cannot tell, ${became.fixed} fixed.`);
  progress(run, `Review finished: ${reported} reported finding(s)${building ? `, ${stays.length} of them from the earlier review` : ''}, ${dispositions.filter(row => row.status === 'NEEDS_INFO').length} need more information; ${reviewedOnce}/${snapshot.files.length} file(s) reviewed${passes > 1 ? `, ${reviewedByAll}/${snapshot.files.length} by every reviewer` : ''}.`);
  if (since && !building) warnings.push(`This run was to review what changed since review ${since.review}; no session of it gave a usable review, so nothing of that review was carried and it stays as it is.`);

  const retired = building ? [...since.retired, ...settled.retired] : [];
  const fixedOnPr = building ? await openComments(ctx, run, snapshot, { comments: since.comments, retired }) : undefined;
  const { freshness, moved } = await finalRecheck(ctx, run, snapshot, warnings);
  // Only on record, for the report and a person: the review's warnings are input to comment planning, and what changed
  // after the reviewed commit was reviewed by nobody.
  const sourceMoved = moved ? await describeMove(ctx, run, snapshot, freshness, dispositions.filter(row => row.status === 'REPORTED')) : undefined;
  // A review made of what is carried alone is complete without a session: nothing was left to review.
  const status = usable || building ? 'COMPLETE' : 'PARTIAL';
  return {
    status, snapshot, freshness, ...(sourceMoved ? { sourceMoved } : {}), listWhole: listedWhole(snapshot), ...(fixedOnPr ? { openComments: fixedOnPr } : {}), dispositions, newFindings: [], findings,
    report: reports.join('\n\n'),
    reviewWarnings: [...new Set(warnings)],
    coverage, coverageSummary, fileCoverage, discoveredFiles: [...discovered], initialReports, verification: 'none',
    // How the findings were produced, for every later reader of the record: which models were asked for, what each
    // pass did, and whether the duplicate check and the rating ran.
    // A review that builds on an earlier one says so (version 3, `since`): the earlier review and its commit, which
    // round of its chain it is, the counts, what its earlier findings became (`findings`) and how they were checked (`check`), the highest finding
    // number of the chain, what left the findings along it, the models of the reviews it builds on and what it was
    // given of comments. After it is saved, nothing is read from the earlier review.
    method: { kind: 'reviewers', version: building ? 3 : 1, requested: [...settings.models[run.profile].reviewers], passes: passRecords, duplicateCheck, rating,
      ...(building ? { since: { review: since.review, commit: since.commit, iteration: since.iteration, round: since.round, ...(since.roundAtLeast ? { roundAtLeast: true } : {}),
        files: { reviewed: reviewedNow, carried: since.carried.length },
        findings: { ...became, new: fresh.filter(row => row.status === 'REPORTED').length },
        check: { findings: asked, sessions: checked.length, failed: unanswered.length, undecided: stays.filter(row => undecided(row.check)).length },
        lastId: offset + collected.length, retired, models: since.models, comments: since.comments } } : {}) },
    // A person's adjustments of the earlier review, for its findings that are still there: the runtime puts them on
    // the new review's record.
    ...(building && since.adjustments ? adjustmentsOf(since.adjustments, new Set(stays.map(row => row.id))) : {}),
    initialObservations: status === 'COMPLETE' ? [] : findings,
    unstructuredInitials: unusableTexts.map(reportOf),
    shards: { initial: shards.length, passes, duplicateChecks: groups.length, ratings: rating.sessions },
  };
}
