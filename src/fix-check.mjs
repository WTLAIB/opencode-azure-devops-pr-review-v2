/**
 * What became of an earlier review's findings (`--since`): a stage of its own, beside the reviewers and unknown to
 * them, reads the source at the commit a finding was reported at and at the PR's commit now, and says of each finding
 * whether it is fixed, partly fixed or still there. The runtime takes a correction only with lines that a comparison
 * of the two versions shows to have changed; what cannot be shown or was not answered is "cannot tell". That a
 * changed line corrects the defect is the model's judgment, which nothing verifies.
 *
 * Y is the PR's commit now and O the commit a finding was reported at (its `origin`, since.mjs).
 */
import { stageName } from './attribution.mjs';
import { noSuchFile, text } from './azure.mjs';
import { ROLES } from './config.mjs';
import { changedLines, splitLines } from './diff.mjs';
import { evaluateFixChecks, fixCheckRepairPrompt, parseRepairPrompt, syntaxProblem } from './output.mjs';
import { splitsWork } from './session.mjs';
import { LOCATION, retiredText } from './since.mjs';

// What one session is given: whole findings, of one origin.
const BATCH_FINDINGS = 20, BATCH_CHARACTERS = 60000;
// What a check is told of a finding: its text and place, never its level, its review or what became of it before.
const TOLD_FIELDS = Object.freeze(['summary', 'evidence', 'counterevidence', 'suggestion']);

/** A finding's place in the words of its check's tools: `base` is O there, and what stood at the PR's merge base then is named by that commit. */
function placeThen(location, base) {
  const match = LOCATION.exec(String(location).trim());
  if (!match) return String(location);
  const place = `${match[2]}${match[3] ? `:${match[3]}${match[4] ? `-${match[4]}` : ''}` : ''}`;
  return match[1] !== 'base' ? `base:${place}` : base ? `${base}:${place}` : `${place} (at the merge base the pull request had then, whose commit is not known)`;
}
const told = (row, base) => ({ id: row.id, location: placeThen(row.origin.location, base),
  ...Object.fromEntries(TOLD_FIELDS.filter(key => text(row.finding[key])).map(key => [key, row.finding[key]])) });

/**
 * The sessions that check the findings nothing is known of yet (REPORTED rows without a `check`): each holds
 * findings of one origin, in the order of their places, as many as fit both limits and at least one.
 * @param {{rows: object[], origins: Map<string, object>}} since what `prepareSince` settled
 * @param {string} role
 */
export function checkTasks({ rows, origins }, role) {
  const place = row => { const match = LOCATION.exec(String(row.origin.location).trim()); return [match?.[2] ?? '', Number(match?.[3] ?? 0)]; };
  const batches = [...origins.values()].flatMap(origin => {
    const asked = rows.filter(row => row.status === 'REPORTED' && !row.check && row.origin.commit === origin.commit)
      .map((row, index) => ({ row, index, at: place(row), characters: JSON.stringify(told(row, origin.base)).length }))
      .sort((a, b) => (a.at[0] < b.at[0] ? -1 : a.at[0] > b.at[0] ? 1 : 0) || a.at[1] - b.at[1] || a.index - b.index);
    const made = [];
    let characters = 0;
    for (const item of asked) {
      if (!made.length || made.at(-1).rows.length >= BATCH_FINDINGS || characters + item.characters > BATCH_CHARACTERS) { made.push({ origin, rows: [] }); characters = 0; }
      made.at(-1).rows.push(item.row);
      characters += item.characters;
    }
    return made;
  });
  return batches.map((batch, index) => ({ check: true, role, ...batch, index, count: batches.length }));
}

/** The two commits as a check's tools name them: HEAD is Y and BASE is O, with what Azure DevOps lists as changed between them. */
const checkSnapshot = (snapshot, origin) => ({ ...snapshot, base: origin.commit, baseKind: 'reported', files: [...new Set(origin.changes.map(file => file.path))], changes: origin.changes, filesComplete: origin.complete });

/** What a check's session is given: the findings' own texts, the two commits and the changed files. Nothing of the PR's texts, the earlier review or this run. */
async function checkPayload(task, { snapshot, store, outputLanguage }) {
  return { outputLanguage, snapshot: { head: snapshot.head, base: task.origin.commit },
    assignment: { kind: 'fix-check', findingIds: task.rows.map(row => row.id), findings: await store.pack(task.rows.map(row => told(row, task.origin.base)), 40000),
      changedFiles: await store.pack(task.origin.changes.map(({ path, changeType, originalPath }) => ({ path, changeType, ...(originalPath ? { originalPath } : {}) }))),
      changedFilesComplete: task.origin.complete } };
}

/**
 * A file's lines at Y (`head`) or at O (`base`), and which of them are new at Y or gone since O by the comparison of
 * its two versions (`changedLines`); null where the two could not be compared, which shows nothing. The other version
 * is the file that the change list pairs it with: a rename's other path, else the same path; a file that the list
 * pairs with several has none. Where no file is at that path (Azure DevOps' own word for it, `noSuchFile`), the lines
 * are new or gone only where the list calls this file added or deleted: a list that is not there says neither. So a
 * file that was only renamed shows no change.
 */
async function comparedSide(side, path, { view, azure, run }) {
  const head = side === 'head';
  const linesOf = async (at, commit) => {
    try {
      const file = await azure.readFile(run, view, at, commit);
      return file.binary || file.tooLarge ? {} : { lines: splitLines(file.text) };
    } catch (error) {
      if (run.active === false) throw error;
      return { gone: noSuchFile(error) };
    }
  };
  const { lines } = await linesOf(path, head ? view.head : view.base);
  // The entries of the list that are this file: a deleted file has no side at Y, an added one none at O.
  const entries = view.changes.filter(entry => !entry.changeType?.includes(head ? 'delete' : 'add') && (head ? entry.path : entry.originalPath ?? entry.path) === path);
  if (!lines || entries.length > 1) return null;
  const [entry] = entries, other = await linesOf(!entry ? path : head ? entry.originalPath ?? path : entry.path, head ? view.base : view.head);
  if (other.lines) return { lines, changed: head ? changedLines(other.lines, lines).added : changedLines(lines, other.lines).removed };
  // Without another version, by the list's word, every line is new, or gone.
  return other.gone && entry?.changeType?.includes(head ? 'add' : 'delete') ? { lines, changed: { has: () => true } } : null;
}

/**
 * Whether lines that a check cites hold a change: `{ place }`, the range as it is kept on record, or `{ problem }`.
 * The range names lines the file has, in a version that this session's own tools showed (`reads`), and one of them
 * holds text and is new at Y (`head:`) or gone since O (`base:`), as `compared(side, path)` says.
 */
async function citedChange(cited, { view, reads, compared }) {
  const match = LOCATION.exec(cited), start = Number(match?.[3] ?? 0), end = Number(match?.[4] ?? start);
  if (!start) return { problem: `${JSON.stringify(cited)} must be head:/path:line or head:/path:start-end, or base: with the same form for lines that are gone` };
  const side = match[1] ?? 'head', path = match[2], place = `${side}:${path}:${start}${end === start ? '' : `-${end}`}`;
  if (!reads?.has(`${side === 'head' ? view.head : view.base}\n${path}`)) return { problem: `this session did not read ${path} at ${side} with azpr_read_diff or azpr_read_file` };
  const file = await compared(side, path);
  if (!file) return { problem: `${path} at ${side} could not be compared with its version at ${side === 'head' ? 'base' : 'head'}` };
  if (end < start || end > file.lines.length) return { problem: `${place} is outside ${path}, which has ${file.lines.length} line(s) at ${side}` };
  for (let line = start; line <= end; line++) if (file.changed.has(line) && file.lines[line - 1].trim()) return { place };
  return { problem: `${place} holds no line that differs between base and head` };
}

/**
 * The stage's handler for one session. An answer is held to its form (`evaluateFixChecks`), a correction to its cited
 * lines (`citedChange`), and the place a check names for what is left, where the finding's own lines are not known
 * (`placed`), to the rule for a finding's location (`locate`). Each problem gets a correction turn. What stays wrong
 * is "cannot tell" (`unverified`: `said` keeps the answer's word; `missing`: no entry could be used), or a finding
 * without lines. Only ranges that hold a change are kept.
 */
function checkHandler(task, { snapshot, placed, azure, run, locate }) {
  const view = checkSnapshot(snapshot, task.origin), ids = task.rows.map(row => row.id);
  return {
    snapshot: view, splittable: ids.length > 1,
    async evaluate(answer, _previous, session) {
      const { result, issues } = evaluateFixChecks(answer, { ids }), checks = [], sides = new Map();
      // A file is compared once per side and answer, however many ranges name it; what could not be read for this
      // answer is read again for the next.
      const compared = (side, path) => {
        const key = `${side}\n${path}`;
        if (!sides.has(key)) sides.set(key, comparedSide(side, path, { view, azure, run }));
        return sides.get(key);
      };
      const byId = new Map(result.checks.map(check => [check.id, check]));
      for (const id of ids) {
        const { evidence = [], location, ...check } = byId.get(id) ?? { id, state: 'unclear', code: 'missing' };
        if (['fixed', 'partly'].includes(check.state)) {
          const looked = [];
          for (const cited of new Set(evidence)) looked.push(await citedChange(cited, { view, reads: session?.reads, compared }));
          const shown = [...new Set(looked.flatMap(found => found.place ?? []))];
          if (!shown.length) {
            issues.push(`${id}: state ${check.state} needs lines that changed; ${[...new Set(looked.map(found => found.problem))].join('; ')}.`);
            checks.push({ id, state: 'unclear', code: 'unverified', said: check.state, reason: check.reason });
            continue;
          }
          check.evidence = shown;
        }
        if (check.state !== 'fixed' && location && !placed.has(id)) {
          const found = /^base:/.test(location) ? { repairable: true } : await locate({ location }, session?.reads);
          if (found.ok) Object.assign(check, { location, inline: found.inline });
          else if (found.repairable) issues.push(`${id}: location ${JSON.stringify(location)} must name lines that exist at head, in a file this session read there.`);
        } else if (['partly', 'open'].includes(check.state) && !placed.has(id)) issues.push(`${id}: state ${check.state} needs "location": the lines at head where what is left stands.`);
        checks.push(check);
      }
      return { result: { status: checks.some(check => check.code) ? 'PARTIAL' : 'COMPLETE', ...result, checks }, issues, usable: checks.some(check => !check.code),
        repairPrompt: !issues.length ? undefined : !result.structured && syntaxProblem(issues) ? parseRepairPrompt(issues) : fixCheckRepairPrompt(issues) };
    },
  };
}

/** The name of a session that works on a batch of findings, or on a part of one that was split; '' for the only one. */
export const batchLabel = task => (task.count > 1 || task.part ? `batch ${task.index + 1}${task.part ?? ''} of ${task.count}` : '');
/**
 * One session per batch of findings (`task.rows`), for the pool the reviewers run in: `{ task, result }`,
 * `{ task, error }` where it failed, which costs these findings that stage's work and nothing else, or `{ children }`:
 * its findings in two halves, where they filled the session's context or its answer reached the output limit.
 * `prepare(task)` gives the session's input and its handler. The last argument is for tasks that hold something else
 * (the reviewers' files): the task's key, what names its session, and the end of the sentence about a split.
 */
export function batchRunner({ runStage, progress }, run, prepare, { key = 'rows', labelOf = batchLabel, split = 'findings; splitting them in two' } = {}) {
  return async task => {
    const label = labelOf(task), items = task[key];
    try {
      const { payload, handler } = await prepare(task);
      return { task, result: await runStage(run, task.role, payload, handler, { label }) };
    } catch (error) {
      if (!run.active) throw error;
      if (!splitsWork(error?.failureClass) || items.length < 2) return { task, error };
      progress(run, `${stageName(ROLES[task.role].label, label)} ${error.failureClass === 'output-limit' ? 'reached the model\'s output limit in its answer' : 'reached its context limit'} on ${items.length} ${split}.`);
      const middle = Math.ceil(items.length / 2);
      return { children: [items.slice(0, middle), items.slice(middle)].map((half, second) => ({ ...task, [key]: half, part: `${task.part ?? ''}${second ? 'b' : 'a'}` })) };
    }
  };
}

/** The sessions that check earlier findings (`checkTasks`). `locate(finding, reads)` is the review check's rule for a location. */
export const checkRunner = (ctx, run, { snapshot, store, placed, locate }) => batchRunner(ctx, run, async task => ({
  payload: await checkPayload(task, { snapshot, store, outputLanguage: ctx.settings.outputLanguage }),
  handler: checkHandler(task, { snapshot, placed, azure: ctx.azure, run, locate }) }));

/** Whether a location names lines, and not its file alone. */
export const hasLines = location => Boolean(LOCATION.exec(String(location ?? '').trim())?.[3]);
/** Give a finding another place, and keep the one it had in the earlier review on record. */
function move(row, location, inline) {
  const was = row.carried.location ?? row.finding.location;
  row.finding = { ...row.finding, location };
  row.inline = inline;
  row.carried = { review: row.carried.review, commit: row.carried.commit, ...(was === location ? {} : { location: was }) };
}

/** Put what the sessions said on the rows they checked, before the new findings are compared with them: a finding without an answer is "cannot tell" (`failed`). */
export function applyChecks(rows, outcomes) {
  const said = new Map(outcomes.flatMap(({ result }) => (result?.checks ?? []).map(check => [check.id, check])));
  for (const row of rows) {
    if (row.status !== 'REPORTED' || row.check) continue;
    const { id, location, inline, ...check } = said.get(row.id) ?? { state: 'unclear', code: 'failed' };
    row.check = check;
    if (location && !hasLines(row.finding.location)) move(row, location, inline);
  }
}

/**
 * What each earlier finding is in the new review, once its new findings were compared with it (changes `rows`). In
 * this order:
 * 1. One that a reviewer of this run reported again (`again`: ID to the first such finding in the review's order) is
 *    no fixed one. One that is partly fixed stays that, with its text and its origin, which its correction lies
 *    after; it takes the new finding's lines where it has none. Any other is still there by this review's own word,
 *    and its origin is this review (`now`): no change made before can later stand for its correction. What this
 *    run's check said of it is kept beside that; what an earlier review's said is not, which no check of this one
 *    did. It takes the new finding's text and place where the check called it fixed or its own lines are not shown
 *    unchanged (`placed`).
 * 2. A fixed one is "cannot tell" (`compare`) where the comparison with the new findings did not settle whether it was
 *    reported again (`unsettled`). That stays on the row of any finding (its own `unsettled`), whatever the check
 *    said of it: a check of it alone, run again at this commit, settles no comparison (`carryFindings`).
 * 3. Only then do the fixed ones leave the findings, each with the rows that were merged into it.
 * A finding's ID, level, exclusion and posted comment stay with it throughout.
 * @returns {{rows: object[], retired: object[]}} the rows that stay, and what leaves
 */
export function settleChecks(rows, { again, unsettled, placed, now }) {
  const fixed = new Map();
  for (const row of rows) {
    if (row.status !== 'REPORTED') continue;
    const repeat = again.get(row.id), { state } = row.check;
    if (repeat) delete row.unsettled;
    else if (unsettled.has(row.id)) row.unsettled = true;
    if (repeat && state === 'partly') {
      row.check = { ...row.check, again: repeat.id };
      if (!hasLines(row.finding.location)) move(row, repeat.finding.location, repeat.inline);
    } else if (repeat) {
      const { code, review, ...own } = row.check;
      row.check = { ...(review ? {} : own), state: 'open', ...(review || state === 'open' ? {} : { said: own.said ?? state }), again: repeat.id };
      if (state === 'fixed' || !placed.has(row.id)) {
        move(row, repeat.finding.location, repeat.inline);
        row.finding = { ...repeat.finding, ...(row.finding.severity === undefined ? {} : { severity: row.finding.severity }) };
        // The level stays; the rating's reason for it was given for the text that goes.
        delete row.ratingReason;
      }
      row.origin = { review: now.review, commit: now.commit, location: row.finding.location };
    } else if (state === 'fixed' && row.unsettled) row.check = { ...row.check, state: 'unclear', code: 'compare', said: 'fixed' };
    else if (state === 'fixed') fixed.set(row.id, row);
  }
  const leaves = row => fixed.has(row.id) || (row.status === 'MERGED' && fixed.has(row.mergedInto));
  return { rows: rows.filter(row => !leaves(row)), retired: rows.filter(leaves).map(row => {
    const { review } = (fixed.get(row.id) ?? fixed.get(row.mergedInto)).carried;
    return row.status === 'MERGED' ? { id: row.id, review, status: row.status, reason: 'merged', into: row.mergedInto }
      : { id: row.id, review, status: row.status, reason: 'fixed', ...retiredText(row.finding, row.carried.location), origin: row.origin, check: { reason: row.check.reason, evidence: row.check.evidence } };
  }) };
}
