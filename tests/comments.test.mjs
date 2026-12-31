import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import {
  evaluatePlanPage, assemblePlan, inlineMarker, summaryMarker, normalizeTitle, restoreAnchor, searchableLines, publicationItems,
  publishableFindings, reviewMethod, repeatProblems, placeOf, evaluateGrouping, groupingRepairPrompt,
  automaticPublicationProblems, automaticPublicationRepeats,
  INLINE_SOFT_LIMIT, INLINE_HARD_LIMIT, commentFindings, adjustmentInput, describeAdjustments, hasAdjustments, resolveAdjustments, ownFile,
  everyFindingExcluded, parseLocation, publicationStarted, describeEarlierText, excludedReferences, adjustExamples, previewNextSteps, previewActions, commentToken, sharedMarker, linesMarker,
  sinceOf, givenRows, postedRows, postedCover, retiredReferences, automaticPublicationNothingNew, everAdjusted, adjustedByCommand, planRepairPrompt,
} from '../src/comments.mjs';
import { commentAttribution, severityIcons } from '../src/attribution.mjs';
import { parsePullRequestUrl } from '../src/azure.mjs';
import { parseCommentRequest } from '../src/output.mjs';
import { readable } from '../src/tui-model.mjs';

const target = parsePullRequestUrl('https://dev.azure.com/org/proj/_git/repo/pullrequest/7');
const head = 'b'.repeat(40);
const finding = (id, severity = 'high', extra = {}) => ({ id, summary: `Defect ${id}`, evidence: 'e', counterevidence: 'c', location: 'head:/src/a.ts:2', severity, suggestion: 's', ...extra });
const body = id => { const { id: _id, ...rest } = finding(id); return rest; };

// Comments are planned for a review of this pipeline, and the tests below use one (`review`). The finding IDs are a
// test's own, since nothing here depends on their letters.

// A review of this pipeline: each finding that passed the runtime's checks is a REPORTED row with the level in effect,
// its reviewer's own level and the sessions that reported it. The record says `verification: 'none'` and its method.
const METHOD = Object.freeze({ kind: 'reviewers', version: 1, requested: ['x/y', 'x/y'], passes: [{ pass: 1, model: 'x/y', sessions: 1, failed: 0 }, { pass: 2, model: 'x/y', sessions: 1, failed: 0 }],
  duplicateCheck: { groups: 0, failed: 0, merged: 0, refused: 0 }, rating: { state: 'first', model: 'x/y', sessions: 1, failed: 0, rated: 0, kept: 0 } });
const row = ({ id, ...own }, extra = {}) => ({ id, status: 'REPORTED', reason: 'r', finding: own, inline: true, reviewerSeverity: own.severity, shard: '1/1 pass 1', pass: 1, localId: id, sessions: ['1/1 pass 1'], ...extra });
const reviewersRows = (dispositions, toolText = []) => ({
  id: 'abcdef12', target, outputLanguage: 'en', profile: 'review', verification: 'none', method: METHOD, toolText,
  attribution: 'AI-generated review; not human review or approval. Review method: findings checked by their reviewer against the source, no separate verification. Models: `x/y`',
  snapshot: { head, base: 'a'.repeat(40), files: ['/src/a.ts', '/src/b.ts'] },
  final: { dispositions, newFindings: [], verification: 'none', method: METHOD,
    coverageSummary: { complete: true, unreviewedFiles: 0, filesComplete: true, reasons: [], files: 2, passes: 2, reviewedOnce: 2, reviewedByAll: 2, failedSessions: 0 } } });

// What a reviewer session read of /src/a.ts at HEAD. A finding whose reviewer alone checked it gets an inline comment
// only on a quote found in such text, so the fixtures have this read on record by default.
const observed = [{ input: { path: '/src/a.ts', version: head }, output: 'line one\nconst value = load();\nline three\nline four\nline five\nline six\n' }];
// `review(findings, toolText)`: a review of this pipeline whose findings can all be published, one REPORTED row each.
const review = (findings = [finding('F-1')], toolText = observed) => reviewersRows(findings.map(f => row(f)), toolText);

const comment = (extra = {}) => ({ findingId: 'F-1', severity: 'high', path: '/src/a.ts', startLine: 2, endLine: 2, anchor: 'const value = load();', body: '🔴 high: Value is lost\n\nBody.', ...extra });
const answer = (comments, skipped = [], extra = {}) => JSON.stringify({ status: 'READY', comments, skipped, ...extra });

test('titles are normalized to the finding\'s severity label without double prefixes', () => {
  assert.equal(normalizeTitle('🔴 High: Title', 'high'), '🔴 high: Title');
  assert.equal(normalizeTitle('**🟡 medium: Title**', 'medium'), '🟡 medium: **Title**');
  assert.equal(normalizeTitle('issue (high): Title', 'high'), '🔴 high: Title');
  assert.equal(normalizeTitle('Plain title', 'medium'), '🟡 medium: Plain title');
});

// Every string of up to `length` of the pieces, the empty one first.
function* joined(pieces, length) {
  yield '';
  if (length) for (const rest of joined(pieces, length - 1)) for (const piece of pieces) yield piece + rest;
}
const processorMs = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };

test('a severity label is found with any blanks between its parts, and what stands around it stays', () => {
  // The expression up to 0.11.2, which says what a label is; it takes the cube of a long run of blanks.
  const LABEL = /^(\*\*)?\s*(?:[🔴🟡🔵]\s*)?(\*\*)?\s*(?:issue\s*\(\s*)?(?:high|medium|low)\s*\)?\s*(\*\*)?\s*[:：]\s*/iu;
  let labels = 0;
  const same = body => {
    const trimmed = body.trim(), label = LABEL.exec(trimmed), rest = trimmed.slice(label?.[0].length ?? 0);
    const reopen = label && (label[1] || label[2]) && !label[3] && !rest.startsWith('**') ? '**' : '';
    if (label) labels++;
    assert.equal(normalizeTitle(body, 'low'), `${severityIcons.low} low: ${reopen}${rest}`, JSON.stringify(body));
  };
  for (const text of joined(['**', '*', ' ', '\n', '🔴', 'issue(', 'high', ')', ':'], 5)) same(text);
  // A label's parts in their order, each there or not, with one of these gaps after it.
  const gaps = ['', ' ', '\n', '\u00a0\t'];
  let seed = 1;
  const draw = choices => choices[((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 16) % choices.length];
  for (let count = 0; count < 50000; count++) {
    same([['**', ''], ['🔴', '🟡', '\ud83d', ''], ['**', ''], ['issue', ''], ['(', ''], ['high', 'Medium', 'LOW'], [')', ''], ['**', ''], [':', '：', ':', ''], ['**', 'x', '']]
      .map(part => draw(part) + draw(gaps)).join(''));
  }
  assert.ok(labels > 10000, `only ${labels} texts held a label`);
});

test('a location is read the same with any blanks in and around it', () => {
  // The expression up to 0.11.2, which says what a location is; it takes the square of a long run of blanks.
  const PLACE = /^\/+([^:/][^:]*?)(?::(\d+)(?:-(\d+))?)?\s*$/;
  const before = location => {
    const text = location.trim(), side = /^(head|base):/.exec(text)?.[1], match = PLACE.exec(side ? text.slice(side.length + 1) : text);
    if (!match || /[\0\r\n]/.test(match[1])) return null;
    const start = match[2] ? Number(match[2]) : null;
    return { side: side ?? 'head', path: `/${match[1]}`, start, end: match[3] ? Number(match[3]) : start };
  };
  let places = 0;
  for (const prefix of ['', 'head:', 'base:/a']) for (const rest of joined(['/', ':', 'a', '1', '-', ' ', '\n', '\u00a0'], 5)) {
    const expected = before(prefix + rest);
    if (expected) places++;
    assert.deepEqual(parseLocation(prefix + rest), expected, JSON.stringify(prefix + rest));
  }
  assert.ok(places > 10000, `only ${places} texts named a place`);
});

test('no run of blanks in a title or a location takes longer than a moment', () => {
  const run = ' '.repeat(65536);
  for (const [name, read, text] of [
    // Three parts of the label could share the blanks after the severity: 4,096 of them took half a minute and more.
    ['after the severity', body => normalizeTitle(body, 'high'), `high${run.slice(0, 4096)}x`],
    ['after bold marks', body => normalizeTitle(body, 'high'), `**${run}x`],
    ['between all parts', body => normalizeTitle(body, 'high'), ['**', '🔴', '**', 'issue', '(', 'high', ')', '**', 'x'].join(run.slice(0, 4096))],
    ['in a path', parseLocation, `/a${run}x`],
    ['before a line number that is none', parseLocation, `/a${run}:x`],
  ]) {
    const started = processorMs();
    read(text);
    const took = processorMs() - started;
    assert.ok(took < 1500, `blanks ${name} took ${Math.round(took)} ms`);
  }
});

test('a clean page is accepted; formatting slips are corrected instead of failing the page', () => {
  const r = review([finding('F-1'), finding('F-2', 'medium')]);
  const { result, issues, corrections } = evaluatePlanPage(answer([
    comment({ severity: 'HIGH', path: 'src/a.ts', body: 'High: lost value <!-- hidden -->' }),
    comment({ findingId: 'F-2', severity: 'high', startLine: 5, endLine: 9, anchor: 'line five\nline six', body: 'Medium thing' }),
  ]), { review: r, assigned: publishableFindings(r) });
  assert.deepEqual(issues, []);
  assert.equal(result.comments[0].path, '/src/a.ts');
  assert.equal(result.comments[0].body, '🔴 high: lost value &lt;!-- hidden --&gt;');
  assert.equal(result.comments[1].severity, 'medium', 'The severity of the review\'s finding wins.');
  assert.equal(result.comments[1].endLine, 6, 'The end line follows the quoted anchor.');
  assert.ok(corrections.some(c => c.action === 'use-review-severity'));
  assert.ok(corrections.some(c => c.action === 'derive-end-line-from-anchor'));
});

test('real problems become repair issues first, then per-item skips on the final pass', () => {
  const r = review([finding('F-1'), finding('F-2'), finding('F-3')]);
  const assigned = publishableFindings(r);
  const text = answer([
    comment({ body: '🔴 high: ' + 'x'.repeat(INLINE_SOFT_LIMIT + 10) }),
    comment({ findingId: 'F-2', path: '/not/changed.ts' }),
  ]);
  const first = evaluatePlanPage(text, { review: r, assigned });
  assert.ok(first.issues.some(issue => /F-1: body is \d+ characters/.test(issue)));
  assert.ok(first.issues.some(issue => /F-2: path .* is not a changed file/.test(issue)));
  assert.ok(first.issues.some(issue => /missing: F-3\.$/.test(issue)));
  const final = evaluatePlanPage(text, { review: r, assigned, final: true });
  assert.deepEqual(final.issues, []);
  assert.deepEqual(final.result.comments.map(c => c.findingId), ['F-1'], 'A long body under the hard limit is kept on the final pass.');
  assert.deepEqual(final.result.skipped.map(s => s.findingId).sort(), ['F-2', 'F-3']);
  assert.match(final.result.skipped.find(s => s.findingId === 'F-2').reason, /not a changed file/);
  const huge = evaluatePlanPage(answer([comment({ body: 'x'.repeat(INLINE_HARD_LIMIT + 1) })]), { review: review(), assigned: [finding('F-1')], final: true });
  assert.equal(huge.result.comments.length, 0);
  assert.match(huge.result.skipped[0].reason, /exceeds/);
});

test('low-severity and unknown findings never become inline comments', () => {
  const r = review([finding('F-1', 'low')]);
  const { result, issues, corrections } = evaluatePlanPage(answer([comment(), comment({ findingId: 'R-9' })]), { review: r, assigned: [finding('F-1', 'low')] });
  assert.deepEqual(issues, []);
  assert.equal(result.comments.length, 0);
  assert.match(result.skipped[0].reason, /Low-severity/);
  assert.ok(corrections.some(c => c.action === 'drop-unassigned-comment'));
});

test('a skip that relies on another finding of this review gets a correction turn', () => {
  // As in a live PR #3 plan: R-12001 skipped because F-1009's comment on an earlier page "covered" it.
  const r = review([finding('F-1009'), finding('R-12001', 'medium'), finding('F-1'), finding('F-10')]);
  const assigned = [finding('R-12001', 'medium'), finding('F-10')];
  const text = answer([], [{ findingId: 'R-12001', cause: 'existing-thread', reason: '已由先前頁面的F-1009 inline 留言覆蓋相同根因。' }, { findingId: 'F-10', cause: 'existing-thread', threadId: 42, reason: 'Already discussed in thread 42; F-10 is UTF-8 safe there (TF401174).' }]);
  const first = evaluatePlanPage(text, { review: r, assigned });
  assert.equal(first.issues.length, 1, 'Only the skip that names another finding is sent back; F-10 may name itself and is not read as F-1.');
  // Another finding's comment covers nothing. The review's duplicates were merged before planning (by this pipeline's
  // duplicate check), and it is told so.
  const ways = 'or skip it only when it cannot be anchored, cannot be stated faithfully within the limit, or an existing PR thread already covers it (name the thread, not a finding).';
  assert.equal(first.issues[0], `skip for R-12001 relies on F-1009: findings of this review are separate issues (duplicates were merged before planning), so another finding's comment does not cover it. Comment on R-12001 at the lines of its own claim, give one comment findingIds with both only when a listed repeatCandidates group holds them and they are one defect made at several places, ${ways}`);
  assert.deepEqual(first.result.skipped.map(s => s.findingId), ['F-10']);
  const final = evaluatePlanPage(text, { review: r, assigned, final: true });
  assert.deepEqual(final.issues, []);
  assert.deepEqual(final.result.skipped.map(s => s.findingId), ['R-12001', 'F-10']);
  assert.match(final.result.skipped[0].reason, /\[Runtime: other findings of this review do not cover this one; it remains in the summary index\.\]$/);
  assert.ok(final.corrections.some(c => c.action === 'keep-skip-citing-other-finding' && c.cited.join() === 'F-1009'));
});

test('a skip names its cause, and the runtime checks the facts the cause states', () => {
  // As in a live PR #3 plan: F-1 skipped for "no source passage" while the page showed its whole file.
  const r = review([finding('F-1', 'medium', { location: 'head:/src/a.ts:18' }), finding('F-2', 'low'), finding('F-3'), finding('F-4'), finding('F-5', 'high', { location: 'head:/src/b.ts:2' })]);
  const assigned = publishableFindings(r);
  const sources = [{ path: '/src/a.ts', version: head, findingIds: ['F-1', 'F-3', 'F-4'], firstLine: 1, lastLine: 18, totalLines: 18, text: '1 | ...' }];
  const discussions = [{ threadId: 42, path: '/src/a.ts', line: 2 }];
  const text = answer([], [
    { findingId: 'F-1', cause: 'cannot-anchor', reason: 'This page has no source passage for F-1.' },
    { findingId: 'F-2', cause: 'low-severity', reason: 'Low severity.' },
    { findingId: 'F-3', cause: 'existing-thread', threadId: 41, reason: 'Thread 41 covers it.' },
    { findingId: 'F-4', reason: 'Not worth a comment.' },
    { findingId: 'F-5', cause: 'cannot-anchor', reason: 'No excerpt shows /src/b.ts.' },
  ]);
  const first = evaluatePlanPage(text, { review: r, assigned, sources, discussions });
  assert.deepEqual(first.issues.map(issue => issue.split(':')[0]), ['skip for F-1', 'skip for F-3', 'skip for F-4']);
  assert.equal(first.issues[0], 'skip for F-1: its lines /src/a.ts:18 are in sourceExcerpts (lines 1-18); quote them as the anchor. Comment on it, or skip it with the cause that applies.');
  assert.match(first.issues[1], /thread 41 is not a live thread of this PR; give the "threadId" of the existingDiscussions thread that covers it/);
  assert.match(first.issues[2], /a skip needs "cause": one of low-severity, no-inline-location, existing-thread, cannot-anchor, too-long/);
  assert.deepEqual(first.result.skipped, [{ findingId: 'F-2', reason: 'Low severity.', cause: 'low-severity' }, { findingId: 'F-5', reason: 'No excerpt shows /src/b.ts.', cause: 'cannot-anchor' }]);
  // A cause whose fact does not hold: a medium finding called low, an inline location called missing.
  const wrong = evaluatePlanPage(answer([], [{ findingId: 'F-1', cause: 'low-severity', reason: 'Minor.' }, { findingId: 'F-3', cause: 'no-inline-location', reason: 'No location.' }]), { review: r, assigned: [assigned[0], assigned[2]], sources, discussions });
  assert.match(wrong.issues[0], /skip for F-1: F-1 is medium, not low/);
  assert.match(wrong.issues[1], /skip for F-3: F-3 is located on lines of a changed HEAD file that sourceExcerpts shows/);
  // A live thread is accepted with its ID; without read threads the ID is not checked; too-long is the planner's call.
  const accepted = evaluatePlanPage(answer([], [{ findingId: 'F-3', cause: 'existing-thread', threadId: '42', reason: 'Thread 42.' }, { findingId: 'F-4', cause: 'too-long', reason: 'Needs three triggers.' }]), { review: r, assigned: [assigned[2], assigned[3]], sources, discussions });
  assert.deepEqual([accepted.issues, accepted.result.skipped], [[], [{ findingId: 'F-3', reason: 'Thread 42.', cause: 'existing-thread', threadId: 42 }, { findingId: 'F-4', reason: 'Needs three triggers.', cause: 'too-long' }]]);
  assert.deepEqual(evaluatePlanPage(answer([], [{ findingId: 'F-3', cause: 'existing-thread', threadId: 7, reason: 'Thread 7.' }]), { review: r, assigned: [assigned[2]], sources }).issues, []);
  // The final pass keeps every skip and says what the runtime found.
  const final = evaluatePlanPage(text, { review: r, assigned, sources, discussions, final: true });
  assert.deepEqual(final.issues, []);
  assert.deepEqual(final.result.skipped.map(s => s.findingId), ['F-1', 'F-2', 'F-3', 'F-4', 'F-5']);
  assert.match(final.result.skipped[0].reason, /^This page has no source passage for F-1\. \[Runtime: its lines \/src\/a\.ts:18 are in sourceExcerpts \(lines 1-18\); quote them as the anchor; it remains in the summary index\.\]$/);
  assert.equal(final.result.skipped[3].cause, undefined, 'A skip without a valid cause keeps no cause.');
  assert.deepEqual(final.corrections.filter(c => c.action === 'keep-skip-with-unconfirmed-cause').map(c => c.findingId), ['F-1', 'F-3', 'F-4']);
});

test('CONTINUE checkpoints, INCOMPLETE pages and unparseable answers degrade safely', () => {
  const r = review([finding('F-1'), finding('F-2')]);
  const assigned = publishableFindings(r);
  const checkpoint = evaluatePlanPage(JSON.stringify({ status: 'CONTINUE', comments: [comment()], skipped: [], reason: 'Read page 3 of discussions next.' }), { review: r, assigned });
  assert.equal(checkpoint.result.status, 'CONTINUE');
  assert.equal(checkpoint.result.continuation, 'Read page 3 of discussions next.');
  assert.deepEqual(checkpoint.issues, []);
  const incomplete = evaluatePlanPage(JSON.stringify({ status: 'INCOMPLETE', comments: [comment()], skipped: [], reason: 'Discussions unavailable.' }), { review: r, assigned });
  assert.equal(incomplete.result.status, 'READY');
  assert.deepEqual(incomplete.result.skipped.map(s => s.findingId), ['F-2']);
  assert.match(incomplete.result.skipped[0].reason, /Discussions unavailable/);
  const broken = evaluatePlanPage('not json', { review: r, assigned });
  assert.equal(broken.result, null);
  assert.match(broken.issues[0], /could not be used/);
  const brokenFinal = evaluatePlanPage('not json', { review: r, assigned, final: true });
  assert.deepEqual(brokenFinal.result.skipped.map(s => s.findingId), ['F-1', 'F-2']);
});

test('anchors are restored from observed HEAD text; ambiguous quotes are reported', () => {
  const observed = [{ input: { path: '/src/a.ts', version: head }, output: 'first\nconst value = load();\nthird\n' }];
  const restored = restoreAnchor({ path: '/src/a.ts', startLine: 9, endLine: 9, anchor: '  const value = load();' }, { snapshot: { head }, toolText: observed });
  assert.deepEqual({ startLine: restored.startLine, anchor: restored.anchor, found: restored.found }, { startLine: 2, anchor: 'const value = load();', found: true });
  const ambiguous = restoreAnchor({ path: '/src/a.ts', startLine: 9, endLine: 9, anchor: 'x' }, { snapshot: { head }, toolText: [{ input: { path: 'src/a.ts', v: head }, output: 'x\nx\n' }] });
  assert.equal(ambiguous.ambiguous, true);
  // A quote that is in the source twice is sent back.
  const r = review([finding('F-1')], [{ input: { path: '/src/a.ts', version: head }, output: 'x\nx\n' }]);
  const page = evaluatePlanPage(answer([comment({ anchor: 'x', startLine: 9, endLine: 9 })]), { review: r, assigned: [finding('F-1')] });
  assert.ok(page.issues.some(issue => /appears several times/.test(issue)));
});

// The search for a quote as it was before the lines of a text were kept: every range put together and trimmed as a whole.
function searchEveryRange(comment, texts) {
  const trim = value => value.split(/\r?\n/).map(line => line.replace(/^[ \t]+|[ \t]+$/g, '')).join('\n');
  const forms = new Set([trim(comment.anchor), trim(comment.anchor.replace(/\\"/g, '"'))]);
  const count = comment.endLine - comment.startLine + 1, { anchor: quoted, startLine, endLine } = comment;
  const declared = new Map(), candidates = new Map();
  for (const text of texts) {
    const lines = text.split(/\r?\n/, endLine + 1);
    if (lines.at(-1) === '' && lines.length <= endLine) lines.pop();
    const selected = lines.slice(startLine - 1, endLine), anchor = selected.join('\n');
    if (selected.length === count && forms.has(trim(anchor))) declared.set(JSON.stringify([anchor]), { anchor, startLine, endLine });
  }
  if (declared.size === 1) return { ...[...declared.values()][0], found: true };
  if (declared.size > 1) return { anchor: quoted, startLine, endLine, found: true };
  for (const text of texts) {
    const lines = text.split(/\r?\n/);
    if (lines.at(-1) === '') lines.pop();
    for (let start = 0; start + count <= lines.length; start++) {
      const anchor = lines.slice(start, start + count).join('\n');
      if (!forms.has(trim(anchor))) continue;
      candidates.set(`${start}`, { anchor, startLine: start + 1, endLine: start + count });
      if (candidates.size > 1) return { anchor: quoted, startLine, endLine, found: false, ambiguous: true };
    }
  }
  return candidates.size === 1 ? { ...[...candidates.values()][0], found: true } : { anchor: quoted, startLine, endLine, found: false };
}
const readings = texts => ({ snapshot: { head }, toolText: texts.map(output => ({ input: { path: '/src/a.ts', version: head }, output })) });

test('a quote is found, ambiguous or missing exactly as when every range of the text is put together and compared', () => {
  let seed = 20261231;
  const below = limit => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % limit; };
  const pick = values => values[below(values.length)];
  const long = 'x'.repeat(5000);
  const lines = ['', '', ' ', '\t \t', 'a', '  a', 'a\t', '\ta \t', 'a  \t b', 'b', ' b ', 'say "a"', 'say \\"a\\"', '\u00a0a\u00a0', '變數 = 1;', '  變數 = 1;', '\u2028a', 'a\r', '\r', ' \r\r', '\ra', long, ` ${long}\t`, `${long}y`];
  const seen = { declared: 0, moved: 0, ambiguous: 0, missing: 0, stray: 0 };
  for (let round = 0; round < 1500; round++) {
    const make = () => Array.from({ length: 1 + below(12) }, () => pick(lines) + pick(['\n', '\n', '\r\n'])).join('') + pick(['', '', 'a', ' b', '\r']);
    const first = make(), other = below(2) ? make() : first.replace(/^/gm, pick(['', ' ', '\t']));
    const texts = pick([[first], [first], [first, other], [first, other, first]]);
    // One map for all quotes of the round, as in one planning: what an earlier quote left behind changes no later one.
    const kept = new Map();
    for (let quote = 0; quote < 4; quote++) {
      const from = pick(texts).split(/\r?\n/), at = below(from.length), count = 1 + below(3);
      const own = Array.from({ length: count }, (_, index) => pick([from[at + index] ?? '', from[at + index] ?? '', `${pick([' ', '\t'])}${from[at + index] ?? ''} `]));
      if (below(5) === 0) own[below(count)] = pick(lines);
      let anchor = own.join(pick(['\n', '\n', '\r\n']));
      if (below(4) === 0) anchor = anchor.replace(/"/g, '\\"');
      const startLine = Math.max(1, at + 1 + pick([0, 0, 1, -1, 7, 400])), comment = { path: '/src/a.ts', startLine, endLine: startLine + count - 1, anchor };
      const expected = searchEveryRange(comment, texts), found = restoreAnchor(comment, readings(texts), kept);
      assert.deepEqual(found, expected, JSON.stringify({ comment, texts }));
      seen[expected.ambiguous ? 'ambiguous' : !expected.found ? 'missing' : expected.startLine === startLine ? 'declared' : 'moved']++;
      if (expected.found && count > 1 && texts.some(text => text.includes('\r\r\n'))) seen.stray++;
    }
  }
  // The sample holds each outcome often enough to say something about it.
  for (const [outcome, times] of Object.entries(seen)) assert.ok(times > 100, `${outcome}: ${times}`);
});

test('the lines of a text are kept only once a quote is not on its declared lines, and only up to a limit', () => {
  const text = 'first\nsecond\n\n', kept = new Map(), at = (startLine, anchor) => ({ path: '/src/a.ts', startLine, endLine: startLine, anchor });
  assert.equal(restoreAnchor(at(2, 'second'), readings([text]), kept).found, true);
  assert.equal(kept.size, 0, 'A quote on its declared line splits no whole text.');
  assert.equal(restoreAnchor(at(1, 'second'), readings([text]), kept).startLine, 2);
  assert.deepEqual([...kept.keys()], [text]);
  // The empty last line stays one, however often it is asked for.
  for (let time = 0; time < 3; time++) assert.deepEqual(restoreAnchor(at(3, ''), readings([text]), kept), { anchor: '', startLine: 3, endLine: 3, found: true });
  // A page's answers use the map they are given.
  const page = new Map(), r = review([finding('F-1')]), check = startLine => evaluatePlanPage(answer([comment({ startLine, endLine: startLine, anchor: 'const value = load();' })]), { review: r, assigned: publishableFindings(r), keptLines: page });
  check(2);
  assert.equal(page.size, 0);
  assert.equal(check(4).result.comments[0].startLine, 2);
  assert.deepEqual([...page.keys()], [observed[0].output]);
  // A limit of 100: a text costs its characters and 32 for each line. The text kept first goes first, and one that
  // alone costs more is not kept.
  const few = new Map(), holds = add => { searchableLines(add, few, 100); return [...few.keys()]; };
  assert.deepEqual(holds('aaaa'), ['aaaa']);
  assert.deepEqual(holds('bbbb'), ['aaaa', 'bbbb']);
  assert.deepEqual(holds('cccc'), ['bbbb', 'cccc']);
  assert.deepEqual(holds('d\nd\nd'), ['bbbb', 'cccc'], 'Three lines cost 101.');
  assert.deepEqual(holds('e'.repeat(68)), ['e'.repeat(68)], 'One line of 68 characters costs the limit.');
  assert.deepEqual(searchableLines('d\nd\nd', few, 100).lines, ['d', 'd', 'd'], 'A text that is not kept is searched all the same.');
  // The limit that planning has, 32 MB: sixteen lines that cost 16 MB with their text fit twice, and a text of one
  // character more fits beside neither.
  const half = first => `${first}${'x'.repeat(1048542)}\n`.repeat(16), all = new Map(), held = add => { searchableLines(add, all); return [...all.keys()].map(text => text.slice(0, 2)); };
  assert.deepEqual([held(half('a')), held(half('b')), held(`c${half('c')}`)], [['ax'], ['ax', 'bx'], ['cc']]);
});

// The shortest of a few runs in the processor time they took, so that what else the machine does is not measured.
const shortest = run => Math.min(...Array.from({ length: 3 }, () => { const before = process.cpuUsage(); run(); const used = process.cpuUsage(before); return (used.user + used.system) / 1000; }));

test('many quotes that are not on their declared lines cost little more than one of them', () => {
  const line = index => `  const value${index} = compute(${index});`;
  const source = readings([Array.from({ length: 60000 }, (_, index) => line(index)).join('\n') + '\n']);
  // Three quoted lines, declared one line too low; every quote is found.
  const look = quotes => () => {
    const kept = new Map();
    for (let index = 0; index < quotes; index++) {
      const at = 1000 * (index + 1);
      assert.equal(restoreAnchor({ path: '/src/a.ts', startLine: at + 2, endLine: at + 4, anchor: [at, at + 1, at + 2].map(line).join('\n') }, source, kept).startLine, at + 1);
    }
  };
  const one = shortest(look(1)), many = shortest(look(40));
  // Searching the whole text again for each quote makes this about 40.
  assert.ok(many < 20 * one, `One quote: ${one.toFixed(1)} ms, forty: ${many.toFixed(1)} ms.`);
});

test('a quote nearly as long as a text of repeated lines is looked up in a time that grows with the text, not with its square', () => {
  // Every line of the text opens the quote. One line too long for the text: no place holds it. As long as the text and
  // declared one line down: only the first line can open it.
  const look = (lines, extra) => {
    const text = 'x\n'.repeat(lines), source = readings([text]);
    const comment = { path: '/src/a.ts', startLine: 2, endLine: lines + 1 + extra, anchor: `${text}x`.split('\n').slice(0, lines + extra).join('\n') };
    return shortest(() => {
      const { startLine, endLine, found } = restoreAnchor(comment, source);
      assert.deepEqual([startLine, endLine, found], extra ? [2, lines + 2, false] : [1, lines, true]);
    });
  };
  for (const extra of [1, 0]) {
    const short = look(2048, extra), long = look(32768, extra);
    // Sixteen times the lines. Comparing the quote from every line that opens it, also where it cannot fit, makes
    // this over a hundred.
    assert.ok(long < 60 * short, `${extra ? 'No place' : 'One place'}: 2,048 lines ${short.toFixed(2)} ms, 32,768 lines ${long.toFixed(2)} ms.`);
  }
});

test('a quote is looked up in lines with long runs of blanks in a time that does not grow with the runs', () => {
  // The same number of characters each time, in fewer lines with longer runs.
  const look = gap => {
    const source = readings([Array.from({ length: (1 << 21) / gap }, (_, index) => `id${index}${' '.repeat(gap)}|value`).join('\n')]);
    const quote = `id7${' '.repeat(gap)}|value`;
    return shortest(() => assert.equal(restoreAnchor({ path: '/src/a.ts', startLine: 1, endLine: 1, anchor: quote }, source).startLine, 8));
  };
  const short = look(64), long = look(8192);
  // An expression that looks for the blanks at a line's end from each blank of a run makes this about 100 on Node.
  assert.ok(long < 10 * short, `Runs of 64 blanks: ${short.toFixed(1)} ms, of 8,192: ${long.toFixed(1)} ms.`);
});

test('the markers are the ones AZPR 0.6.1 made: a comment that version posted is found again and not posted twice', () => {
  // What `comments.mjs` of 0.6.1 made of these inputs (its release tag, run on 2026-12-16). A marker is how a
  // publication knows a comment that is already on the PR, so a change of any of them posts every such comment
  // once more: change one only with a way to still find the comments that carry the earlier form.
  const pr = { organization: 'fixture', project: 'proj', repository: 'repo', pullRequestId: 123, repositoryId: '11111111-2222-3333-4444-555555555555' };
  const comment = { findingId: 'F-1', path: '/src/Main.java', startLine: 7, endLine: 8, anchor: '    int total = a + b;\n    return total;' };
  const several = { ...comment, findingIds: ['F-1', 'F-4'], otherPlaces: [{ findingId: 'F-4', place: '/src/Other.java:4' }] };
  const inline = [inlineMarker(pr, comment), inlineMarker(pr, comment, 1), sharedMarker(pr, several), sharedMarker(pr, several, 1), linesMarker(pr, comment)];
  assert.deepEqual(inline, ['3fe4a943ce2dc890dec5a30d6e4ec340', 'dfc9d21bfd2edf698b7bcc75e9e22b60', '0d32bb1c94660bd1aa4670bcc8b83a3f', '0f964965d1b785a0f5c56fd897698205',
    '60d9b2859cdcbcfdd2c65b79bcafffad'].map(digest => `<!-- azpr-comment:${digest} -->`));
  assert.equal(summaryMarker(pr, 'a'.repeat(40), inline.slice(0, 3)), '<!-- azpr-comment:255ed1693765f2c3ac024cc04e15880b -->');
});

test('an inline marker stays the same where only the whitespace of the quoted line changed', () => {
  const a = inlineMarker(target, { path: '/src/a.ts', anchor: 'const  value = load();' });
  assert.equal(a, inlineMarker(target, { path: '/src/a.ts', anchor: '   const value = load();  ' }), 'Whitespace changes keep the fingerprint.');
});

test('assemblePlan builds exact saved content, offsets, ordinals and one summary', () => {
  const findings = [finding('F-1'), finding('F-2'), finding('F-3', 'low')];
  const pages = [
    { comments: [comment(), comment({ findingId: 'F-2', body: '🔴 high: Second issue on the same line' })], skipped: [{ findingId: 'F-3', reason: 'Low severity.' }], summary: 'Purpose of the change.', summaryDetails: '### 💡 Improvement suggestions\n\n- Idea.' },
  ];
  const r = review(findings);
  const plan = assemblePlan(r, pages);
  assert.equal(plan.comments.length, 2);
  assert.notEqual(plan.comments[0].marker, plan.comments[1].marker, 'Two comments on identical lines get distinct ordinals.');
  for (const item of plan.comments) {
    assert.equal(item.content, `${item.body}\n\n---\n${r.attribution}\n\n${item.marker}`, 'The planner\'s text, the review\'s own disclosure line and the marker.');
    assert.equal(item.startOffset, 1);
    assert.equal(item.endOffset, 'const value = load();'.length);
  }
  assert.equal(plan.summary.kind, 'summary');
  assert.match(plan.summary.content, /^🤖 AI-generated review/);
  assert.match(plan.summary.content, /\*\*Review notes\*\*\n\nPurpose of the change\./);
  assert.match(plan.summary.content, /F-3/, 'Low findings stay in the index.');
  assert.match(plan.summary.content, /Improvement suggestions/);
  assert.deepEqual(publicationItems(plan).map(item => item.kind), ['summary', 'inline', 'inline']);
  assert.equal(publishableFindings(r).length, 3);
  // A marker is made of the PR, the file and the quoted lines, never of the review: a review finds the comment
  // another review, with another disclosure line, posted on unchanged code, and the summary of the same comments.
  const earlier = assemblePlan({ ...review(findings), id: 'fedcba98', attribution: 'AI-generated review; not human review or approval. Models: `p/q`' }, pages);
  assert.deepEqual(publicationItems(plan).map(item => item.marker), publicationItems(earlier).map(item => item.marker));
});

test('a summary note from a page that may not write one is dropped, not repaired', () => {
  const r = review();
  const text = answer([comment()], [], { summary: 'Not this page.', summaryDetails: '### Details' });
  const page = evaluatePlanPage(text, { review: r, assigned: [finding('F-1')], allowSummary: false });
  assert.deepEqual(page.issues, []);
  assert.equal(page.result.summary, undefined);
  assert.equal(page.result.summaryDetails, '### Details', 'The page keeps its details.');
  assert.deepEqual(page.corrections.filter(c => /summary/.test(c.action)), [{ action: 'drop-unallowed-summary' }]);
  assert.equal(evaluatePlanPage(text, { review: r, assigned: [finding('F-1')], allowSummary: false, final: true }).result.summary, undefined);
  assert.equal(evaluatePlanPage(text, { review: r, assigned: [finding('F-1')] }).result.summary, 'Not this page.', 'A note is allowed unless the runtime says otherwise.');
});

test('a saved review says how its findings were produced: this pipeline, or nothing this version knows', () => {
  const method = { kind: 'reviewers', version: 1 };
  // This pipeline, whatever the mode: the record names its method and says that nothing verified its findings.
  for (const profile of ['review', 'deep', 'quick']) assert.equal(reviewMethod({ profile, verification: 'none', method }), 'reviewers', profile);
  assert.equal(reviewMethod(review()), 'reviewers', 'The fixture of this file.');
  // Any other record is of no known kind. It is not taken for the nearest one.
  const unknown = [
    // What AZPR 0.4.x saved names no method: a /pr-review or /pr-deep whose verifier confirmed the findings (0.4.6
    // wrote "independent", records older than that field nothing), and a /pr-quick, which wrote "none".
    { profile: 'review' }, { profile: 'deep' }, { profile: 'review', verification: 'independent' }, { profile: 'deep', verification: 'independent' }, { profile: 'quick', verification: 'none' },
    // Signals that contradict each other: a method beside a verified review's word, or without the word a method goes with.
    { profile: 'review', verification: 'independent', method }, { profile: 'deep', method }, { profile: 'review', verification: 'bogus', method }, { profile: 'quick', verification: 'independent', method },
    // A method or a version of it that this version does not know, or no usable method at all.
    { profile: 'review', verification: 'none', method: { kind: 'verified', version: 1 } }, { profile: 'review', verification: 'none', method: { kind: 'panel', version: 1 } },
    { profile: 'review', verification: 'none', method: { kind: 'reviewers', version: 2 } }, { profile: 'review', verification: 'none', method: { kind: 'reviewers', version: '1' } },
    { profile: 'review', verification: 'none', method: { kind: 'reviewers' } }, { profile: 'review', verification: 'none', method: {} }, { profile: 'review', verification: 'none', method: null },
    { profile: 'review', verification: 'none', method: 'reviewers' }, { profile: 'review', verification: 'none', method: [method] },
    // A /pr-review or /pr-deep that says "none" without a method is neither verified nor a quick review of 0.4.x;
    // a /pr-quick that claims verification, or says nothing, never existed.
    { profile: 'review', verification: 'none' }, { profile: 'deep', verification: 'none' }, { profile: 'quick', verification: 'independent' }, { profile: 'quick' },
    // No profile, or one that is no review mode.
    { verification: 'none', method }, { verification: 'none' }, { verification: 'independent' }, {}, { profile: 'mystery', verification: 'none', method }, { profile: 'mystery' }, { profile: 'comment', verification: 'none' },
    // A word for the verification that no version wrote.
    { profile: 'review', verification: 'bogus' }, { profile: 'review', verification: null }, { profile: 'review', verification: false },
    undefined, null,
  ];
  for (const record of unknown) assert.equal(reviewMethod(record), null, JSON.stringify(record));
});

test('what may become comments: the REPORTED findings that were not merged; an unknown kind has none', () => {
  // A review of this pipeline: the REPORTED rows. A report that an identical record or the duplicate check merged
  // into another is no finding of its own, and a finding the runtime could not check is none.
  const rows = [
    row(finding('F-1'), { reviewerSeverity: 'medium', ratedSeverity: 'high', sessions: ['1/1 pass 1', '1/1 pass 2'], alsoReported: [{ id: 'F-2', sessions: ['1/1 pass 2'], severity: 'low' }] }),
    { id: 'F-2', status: 'MERGED', mergedInto: 'F-1', reason: 'One defect. [Runtime: merged by the duplicate check of independent reviewer sessions.]', mergedFinding: body('F-2'), reviewerSeverity: 'low', shard: '1/1 pass 2', pass: 2, localId: 'F-1', sessions: ['1/1 pass 2'] },
    row(finding('F-3', 'low'), { inline: false, shard: '1/1 pass 2', pass: 2, sessions: ['1/1 pass 2'] }),
    { id: 'F-4', status: 'NEEDS_INFO', reason: 'The location check failed. [Runtime: not eligible for comments.]', partialFinding: body('F-4'), shard: '1/1 pass 1', pass: 1, localId: 'F-3', sessions: ['1/1 pass 1'] },
    { id: 'F-5', status: 'MERGED', mergedInto: 'F-3', reason: 'Identical in every field to F-3. [Runtime: exact duplicate.]', mergedFinding: body('F-3'), shard: '1/1 pass 1', pass: 1, localId: 'F-4', sessions: ['1/1 pass 1'] },
  ];
  const current = reviewersRows(rows);
  // Each carries the finding's own fields with the level in effect, whether it can stand inline and its session;
  // nothing else of the record (the reviewer's level, the sessions that also reported it) reaches the planner.
  assert.deepEqual(publishableFindings(current), [{ ...body('F-1'), id: 'F-1', shard: '1/1 pass 1' }, { ...body('F-3'), severity: 'low', id: 'F-3', inline: false, shard: '1/1 pass 2' }]);
  for (const profile of ['deep', 'quick']) assert.deepEqual(publishableFindings({ ...current, profile }).map(f => f.id), ['F-1', 'F-3'], profile);
  // A record whose kind is not known has nothing to publish, whatever rows it holds: it is never read as the kind its rows look like.
  for (const [name, record] of [
    ['a record of this pipeline without its method', { ...current, method: undefined }], ['one with an unknown method', { ...current, method: { kind: 'reviewers', version: 2 } }],
    ['one that claims verification', { ...current, verification: 'independent' }], ['one without a profile', { ...current, profile: undefined }],
    ['a record without its findings', { id: 'abcdef12', profile: 'quick' }],
  ]) {
    assert.equal(reviewMethod(record), null, name);
    assert.deepEqual([publishableFindings(record), commentFindings(record), everyFindingExcluded(record)], [[], [], false], name);
  }
  // So nothing of it can be adjusted either, and an offer for it lists no finding.
  const lost = { ...current, method: undefined };
  assert.throws(() => resolveAdjustments(lost, { exclude: ['F-1'] }), /^Error: \[AZPR\] Nothing was changed: F-1 is REPORTED, not a finding this review can publish\. Findings of review abcdef12 you can adjust: none\.$/);
  assert.deepEqual(previewActions(lost).findings, []);
});

test('a review that AZPR 0.4.x saved, verified or quick, is of no known kind: nothing of it is published, planned or adjusted', () => {
  // As 0.4.x saved them, without a method: a /pr-review or /pr-deep whose verifier confirmed the findings, with
  // `verification: 'independent'` (0.4.6) or without that field (older records), and a /pr-quick that says "none".
  const base = { id: 'abcdef12', target, outputLanguage: 'en', snapshot: reviewersRows([]).snapshot, toolText: observed, attribution: 'AI-generated review; Models: `x/y`' };
  const confirmed = { dispositions: [{ id: 'F-1', status: 'CONFIRMED', reason: 'ok', verifiedFinding: finding('F-1') }], newFindings: [finding('V-1')] };
  for (const [name, record, own] of [
    ['a verified review', { ...base, profile: 'review', verification: 'independent', final: { ...confirmed, verification: 'independent' } }, 'F-1'],
    ['a verified review older than the field', { ...base, profile: 'deep', final: confirmed }, 'F-1'],
    ['a quick review', { ...base, profile: 'quick', verification: 'none', final: { dispositions: [{ id: 'Q-1', status: 'REPORTED', reason: 'r', finding: body('Q-1'), inline: true, shard: '1/1' }], newFindings: [], verification: 'none' } }, 'Q-1'],
  ]) {
    assert.equal(reviewMethod(record), null, name);
    assert.deepEqual([publishableFindings(record), commentFindings(record), everyFindingExcluded(record), previewActions(record).findings], [[], [], false, []], name);
    assert.throws(() => resolveAdjustments(record, { exclude: [own] }), /Findings of review abcdef12 you can adjust: none\.$/, name);
  }
});

test('inline comments on findings that no stage verified need a checked location and an anchor found in the HEAD source', () => {
  const source = [{ input: { path: '/src/a.ts', version: head }, output: 'line one\nconst value = load();\n' }];
  // One finding on a changed HEAD file, one whose location cannot carry an inline comment.
  const [one, other] = ['F-1', 'F-2'];
  const r = reviewersRows([row(finding(one)), row(finding(other), { inline: false })], source);
  const assigned = publishableFindings(r);
  const page = answer([comment({ findingId: one }), comment({ findingId: other })]);
  const accepted = evaluatePlanPage(page, { review: r, assigned });
  assert.deepEqual(accepted.issues, []);
  assert.deepEqual(accepted.result.comments.map(c => c.findingId), [one]);
  assert.match(accepted.result.skipped.find(s => s.findingId === other).reason, /cannot carry an inline comment/);
  assert.ok(accepted.corrections.some(c => c.action === 'skip-location-without-inline'));
  // An anchor that is not in the source is a correction turn, then a skip.
  const unfound = answer([comment({ findingId: one, anchor: 'not in the source' })], [{ findingId: other, cause: 'no-inline-location', reason: 'Summary only.' }]);
  assert.match(evaluatePlanPage(unfound, { review: r, assigned }).issues.join('\n'), /anchor text was not found in the HEAD source/);
  const final = evaluatePlanPage(unfound, { review: r, assigned, final: true });
  assert.deepEqual(final.result.comments, []);
  assert.match(final.result.skipped.find(s => s.findingId === one).reason, /No inline comment: the anchor text was not found/);
  // Without any source on record there is no text to find the quote in: the comment is refused, not taken on trust.
  assert.match(evaluatePlanPage(page, { review: { ...r, toolText: [] }, assigned }).issues.join('\n'), new RegExp(`comment for ${one}: the anchor text was not found in the HEAD source`));
});

test('a summary carries the disclosure of its review and speaks of no confirmed defect', () => {
  const empty = [{ status: 'READY', comments: [], skipped: [], summaryDetails: '' }];
  // A review of this pipeline: its own disclosure, with the coverage in the summary, and a wording for no findings
  // that speaks of reported defects.
  const current = { ...reviewersRows([]), summaryAttribution: 'AI-generated review; not human review or approval. Review method: findings checked by their reviewer against the source, no separate verification; coverage incomplete (1 changed file(s) not reviewed). Models: `x/y`' };
  const now = assemblePlan(current, empty);
  assert.equal(now.summary.content, `🤖 ${current.summaryAttribution}\n\n## PR Review Summary\n\nhigh: 0 · medium: 0 · low: 0\n\nNo defects reported; this does not establish that the code is bug-free.\n\nReviewed source commit: \`${current.snapshot.head.slice(0, 12)}\`\n\n${now.summary.marker}`);
  // The marker depends on the PR, head and inline markers only, never on the disclosure.
  assert.equal(now.summary.marker, summaryMarker(current.target, current.snapshot.head, []));
  // Without a line of its own the summary uses the comments' disclosure.
  assert.match(assemblePlan(reviewersRows([]), empty).summary.content, /^🤖 AI-generated review; not human review or approval\. Review method: findings checked by their reviewer against the source, no separate verification\. Models: `x\/y`\n\n/);
  // The commit a summary names is the reviewed one, in the review's language (the fallback of the summary's other
  // words for a language AZPR has no words of), and only where the record holds a commit.
  for (const [language, line] of [['zh-TW', '審查的來源 commit：'], ['zh-Hant-HK', '審查的來源 commit：'], ['zh-CN', '审查的源 commit：'], ['ja', 'Reviewed source commit: ']]) {
    const content = assemblePlan({ ...reviewersRows([]), outputLanguage: language }, empty).summary.content;
    assert.ok(content.includes(`\n\n${line}\`${head.slice(0, 12)}\`\n\n`), `${language}: ${content}`);
  }
  const unknown = assemblePlan({ ...reviewersRows([]), snapshot: { ...reviewersRows([]).snapshot, head: 'not a commit' } }, empty).summary.content;
  assert.doesNotMatch(unknown, /Reviewed source commit/);
});

test('the disclosure line of a review, in each language, holds nothing that automatic publication leaves to a person', () => {
  const provenance = { stages: [{ model: 'provider/reviewer' }, { model: 'provider/other-reviewer#high' }] };
  const gaps = [undefined, { complete: false, unreviewedFiles: 2, filesComplete: true, reasons: ['shard-failed'] }, { complete: false, unreviewedFiles: 3, filesComplete: false, reasons: ['partial-file-list', 'reviewer-gaps', 'shard-failed'] }];
  for (const language of ['en', 'zh-TW', 'zh-CN']) for (const coverage of gaps) {
    const line = commentAttribution(provenance, language, 'provider/planner', { coverage });
    const r = { ...review([finding('F-1')]), outputLanguage: language, attribution: commentAttribution(provenance, language, 'provider/planner'), summaryAttribution: line };
    const plan = assemblePlan(r, [{ comments: [comment()], skipped: [], summary: 'Purpose of the change.' }]);
    assert.ok(plan.summary.content.startsWith(`🤖 ${line}\n\n`) && plan.comments[0].content.includes(`\n\n---\n${r.attribution}\n\n`), language);
    assert.deepEqual(automaticPublicationProblems(plan), [], `${language}: ${line}`);
  }
});

const lines = 'line one\nconst value = load();\nline three\nline four\n';
const combined = (ids, extra = {}) => ({ findingIds: ids, severity: 'medium', path: '/src/a.ts', startLine: 2, endLine: 2, anchor: 'const value = load();',
  body: '🟡 medium: Value is lost\n\nBody.', mergeReason: 'Both describe the dropped load result.', ...extra });

const twoFiles = [{ input: { path: '/src/a.ts', version: head }, output: lines }, { input: { path: '/src/b.ts', version: head }, output: 'first\nsecond\nthird\n' }];
// F-1 at /src/a.ts:2, F-2 at /src/b.ts:2-3, F-3 at /src/a.ts:4: three places, one severity. A review of
// this pipeline, with both files on record as read at HEAD.
const repeated = (extra = []) => review([finding('F-1', 'medium'), finding('F-2', 'medium', { location: 'head:/src/b.ts:2-3' }),
  finding('F-3', 'medium', { location: 'head:/src/a.ts:4' }), ...extra], twoFiles);
const third = comment({ findingId: 'F-3', severity: 'medium', startLine: 4, endLine: 4, anchor: 'line four', body: '🟡 medium: Other defect\n\nBody.' });
// What a page shows of the two files as the runtime read them at HEAD: four lines and three.
const shown = [{ path: '/src/a.ts', firstLine: 1, lastLine: 4, totalLines: 4 }, { path: '/src/b.ts', firstLine: 1, lastLine: 3, totalLines: 3 }];

test('one comment may hold one defect made at several places: it stands at one place and carries the others', () => {
  const r = repeated(), assigned = publishableFindings(r), repeats = [['F-1', 'F-2', 'F-3']];
  // The planner names F-2 first, but the anchor lies in F-1's lines: the comment stands there.
  const ok = evaluatePlanPage(answer([combined(['F-2', 'F-1']), third]), { review: r, assigned, repeats, sources: shown });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.result.comments.map(c => [c.findingId, c.findingIds ?? null, c.otherPlaces ?? null]),
    [['F-1', ['F-1', 'F-2'], [{ findingId: 'F-2', place: '/src/b.ts:2-3' }]], ['F-3', null, null]]);
  assert.equal(ok.result.comments[0].mergeReason, 'Both describe the dropped load result.');
  assert.deepEqual(ok.result.skipped, []);
  // The whole group in one comment: the other places follow the order of the page, whatever order the planner wrote.
  const all = evaluatePlanPage(answer([combined(['F-3', 'F-2', 'F-1'])]), { review: r, assigned, repeats, sources: shown });
  assert.deepEqual(all.issues, []);
  assert.deepEqual(all.result.comments[0].otherPlaces, [{ findingId: 'F-2', place: '/src/b.ts:2-3' }, { findingId: 'F-3', place: '/src/a.ts:4' }]);
  // Anchored at the other file, the same findings stand there instead.
  const elsewhere = evaluatePlanPage(answer([combined(['F-1', 'F-2'], { path: '/src/b.ts', startLine: 3, endLine: 3, anchor: 'third' }), third]), { review: r, assigned, repeats, sources: shown });
  assert.deepEqual(elsewhere.issues, []);
  assert.deepEqual([elsewhere.result.comments[0].findingId, elsewhere.result.comments[0].otherPlaces], ['F-2', [{ findingId: 'F-1', place: '/src/a.ts:2' }]]);
  // Nothing is combined unless the planner says so: separate comments stay separate.
  const apart = evaluatePlanPage(answer([comment({ severity: 'medium', body: '🟡 medium: One\n\nBody.' }),
    comment({ findingId: 'F-2', severity: 'medium', path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second', body: '🟡 medium: Two\n\nBody.' }), third]), { review: r, assigned, repeats, sources: shown });
  assert.deepEqual(apart.result.comments.map(c => [c.findingId, c.otherPlaces]), [['F-1', undefined], ['F-2', undefined], ['F-3', undefined]]);
});

test('rules of a comment for several places: a listed group, one severity, different lines, an anchor in one member\'s lines', () => {
  const low = finding('F-4', 'low', { location: 'head:/src/b.ts:1' }), high = finding('F-5', 'high', { location: 'head:/src/b.ts:1' }), same = finding('F-6', 'medium');
  const r = repeated([low, high, same]), assigned = publishableFindings(r);
  const refused = (page, repeats, options = {}) => evaluatePlanPage(answer(page), { review: r, assigned, repeats, sources: shown, ...options }).issues.join('\n');
  assert.match(refused([combined(['F-1', 'F-2'])], []), /only the findings of one listed group \(mergeCandidates or repeatCandidates\)/);
  assert.match(refused([combined(['F-1', 'F-3'])], [['F-1', 'F-2'], ['F-3', 'F-6']]), /not all in one listed group/);
  assert.match(refused([combined(['F-1', 'F-2'], { mergeReason: ' ' })], [['F-1', 'F-2']]), /needs a mergeReason/);
  assert.match(refused([combined(['F-1', 'F-2'], { startLine: 3, endLine: 3, anchor: 'line three' })], [['F-1', 'F-2']]),
    /anchor must lie on the lines of one of the combined findings \(F-1 at \/src\/a\.ts:2, F-2 at \/src\/b\.ts:2-3\)/);
  // An anchor that reaches beyond a finding's lines still stands at that finding.
  const plain = repeated();
  const wide = evaluatePlanPage(answer([combined(['F-1', 'F-2'], { startLine: 1, endLine: 2, anchor: 'line one\nconst value = load();' }), third]), { review: plain, assigned: publishableFindings(plain), repeats: [['F-1', 'F-2']], sources: shown });
  assert.deepEqual([wide.issues, wide.result.comments[0].findingId, wide.result.comments[0].startLine, wide.result.comments[0].endLine], [[], 'F-1', 1, 2]);
  // Quoted lines that reach from one finding's lines into another's name no place, and the runtime chooses none.
  const both = evaluatePlanPage(answer([combined(['F-1', 'F-3'], { startLine: 2, endLine: 4, anchor: 'const value = load();\nline three\nline four' }),
    comment({ findingId: 'F-2', severity: 'medium', path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second', body: '🟡 medium: Two\n\nBody.' })]),
  { review: plain, assigned: publishableFindings(plain), repeats: [['F-1', 'F-2', 'F-3']], sources: shown });
  assert.match(both.issues.join('\n'), /the anchor \(lines 2-4\) touches the lines of F-1 at \/src\/a\.ts:2 and F-3 at \/src\/a\.ts:4; quote lines of one of them only/);
  assert.match(refused([combined(['F-1', 'F-5'])], [['F-1', 'F-5']]), /must have the same severity/);
  assert.match(refused([combined(['F-1', 'F-6'])], [['F-1', 'F-6']]), /F-1 and F-6 are on the same lines, which is not another place/);
  assert.match(refused([combined(['F-1', 'F-9'])], [['F-1', 'F-9']]), /F-9 not assigned to this page/);
  const outside = review([finding('F-1', 'medium'), finding('F-2', 'medium', { location: 'head:/src/unchanged.ts:7' })], twoFiles);
  assert.match(evaluatePlanPage(answer([combined(['F-1', 'F-2'])]), { review: outside, assigned: publishableFindings(outside), repeats: [['F-1', 'F-2']], sources: [...shown, { path: '/src/unchanged.ts', firstLine: 1, lastLine: 9, totalLines: 9 }] }).issues.join('\n'),
    /F-2 \(\/src\/unchanged\.ts:7\) is not on lines of a changed file as the runtime read it at HEAD/);
  // A place is listed as its finding states it, so its lines must be in the file as the runtime read it at HEAD:
  // not beyond its end, not in a file the page could not read (deleted in this PR, say).
  const beyond = review([finding('F-1', 'medium'), finding('F-2', 'medium', { location: 'head:/src/b.ts:40' })], twoFiles);
  const placesOf = (r, sources) => evaluatePlanPage(answer([combined(['F-1', 'F-2'])]), { review: r, assigned: publishableFindings(r), repeats: [['F-1', 'F-2']], sources }).issues.join('\n');
  assert.match(placesOf(beyond, shown), /F-2 \(\/src\/b\.ts:40\) is not on lines of a changed file as the runtime read it at HEAD/);
  assert.match(placesOf(repeated(), shown.slice(0, 1)), /F-2 \(\/src\/b\.ts:2-3\) is not on lines of a changed file as the runtime read it at HEAD/);
  assert.equal(placesOf(repeated(), shown.map(({ totalLines: _all, ...window }) => window)).includes('not on lines'), false, 'A window that ends at the lines is enough.');
  assert.deepEqual(repeatProblems([low, { ...low, id: 'F-7', location: 'head:/src/b.ts:3' }]), ['only high and medium findings get inline comments']);
  assert.deepEqual(repeatProblems([finding('F-1'), finding('F-2', 'high', { location: 'base:/src/b.ts:3' })]), ['every combined finding must be located on lines of a HEAD file']);
  assert.deepEqual(repeatProblems([finding('F-1'), finding('F-2', 'high', { location: 'head:/src/b.ts' })]), ['every combined finding must be located on lines of a HEAD file']);
  assert.deepEqual(repeatProblems([finding('F-1'), finding('F-2', 'high', { location: 'head:/src/a.ts:3-9' })]), []);
  assert.deepEqual(repeatProblems([finding('F-1'), finding('F-2', 'high', { location: 'head:/src/b.ts:3-2' })]), ['every combined finding must be located on lines of a HEAD file'], 'A range that ends before it begins is no lines.');
  // A file name that a list cannot hold as it is (a control character, an end of an HTML comment) is listed nowhere.
  for (const name of ['/src/x-->y.ts', '/src/x<!--y.ts', '/src/x\ty.ts']) {
    assert.deepEqual(repeatProblems([finding('F-1'), finding('F-2', 'high', { location: `head:${name}:2` })]), ['the file name of F-2 cannot be written into a list of places as it is'], name);
  }
  assert.deepEqual(repeatProblems([finding('F-1'), finding('F-2', 'high', { location: 'head:/src/a `b` (F-9).ts:2' })]), [], 'Backticks and brackets are text a list holds.');
  assert.equal(placeOf({ location: 'head:/src/a.ts:12-14' }), '/src/a.ts:12-14');
  assert.equal(placeOf({ location: '/src/a.ts:7' }), '/src/a.ts:7');
  // After the repair turns a comment that still breaks a rule is dropped; every finding it named stays accounted for.
  const final = evaluatePlanPage(answer([combined(['F-1', 'F-6']), third]), { review: r, assigned: assigned.filter(f => ['F-1', 'F-3', 'F-6'].includes(f.id)), repeats: [['F-1', 'F-6']], sources: shown, final: true });
  assert.deepEqual(final.result.comments.map(c => c.findingId), ['F-3']);
  assert.deepEqual(final.result.skipped.map(s => s.findingId).sort(), ['F-1', 'F-6']);
  assert.ok(final.result.skipped.every(s => /did not meet the combination rules \(F-1 and F-6 are on the same lines/.test(s.reason)));
  // A skip that leans on another finding's comment is sent back with the way to combine them.
  const leaning = evaluatePlanPage(answer([combined(['F-1'], { findingId: 'F-1', findingIds: undefined }), third], [{ findingId: 'F-2', reason: 'Covered by the comment for F-1.' }]),
    { review: repeated(), assigned: publishableFindings(repeated()), repeats: [['F-1', 'F-2']], sources: shown });
  // The review had its duplicates merged before planning, so it is pointed at the groups of repeats alone.
  assert.match(leaning.issues.join('\n'), /skip for F-2 relies on F-1: findings of this review are separate issues \(duplicates were merged before planning\)[\s\S]*give one comment findingIds with both only when a listed repeatCandidates group holds them/);
  assert.doesNotMatch(leaning.issues.join('\n'), /mergeCandidates/);
});

test('a refused comment for several places keeps every finding accounted for; valid single comments survive', () => {
  const r = repeated(), assigned = publishableFindings(r), repeats = [['F-1', 'F-2']];
  // The planner wrote only an invalid comment for F-1 and F-2, one defect at two places, and a valid comment for F-3.
  const page = answer([combined(['F-1', 'F-2'], { mergeReason: ' ' }), third]);
  const final = evaluatePlanPage(page, { review: r, assigned, repeats, sources: shown, final: true });
  assert.deepEqual(final.result.comments.map(c => c.findingId), ['F-3']);
  assert.deepEqual(final.result.skipped.map(s => s.findingId).sort(), ['F-1', 'F-2']);
  assert.ok(final.result.skipped.every(s => /did not meet the combination rules \(a combined comment needs a mergeReason\); the finding remains in the summary index/.test(s.reason)));
  assert.ok(final.corrections.some(c => c.action === 'drop-invalid-combined-comment'));
  // When one member also has its own valid comment, that comment stays and only the other is skipped.
  const own = evaluatePlanPage(answer([comment({ severity: 'medium', body: '🟡 medium: Lost value\n\nBody.' }), combined(['F-1', 'F-2'])]), { review: r, assigned, repeats, sources: shown, final: true });
  assert.deepEqual(own.result.comments.map(c => c.findingId), ['F-1']);
  assert.deepEqual(own.result.skipped.map(s => s.findingId).sort(), ['F-2', 'F-3']);
});

test('the plan lists the other places under the comment, from the findings\' own locations, and every place keeps its index row', () => {
  const r = repeated();
  const page = evaluatePlanPage(answer([combined(['F-1', 'F-2', 'F-3'])]), { review: r, assigned: publishableFindings(r), repeats: [['F-1', 'F-2', 'F-3']], sources: shown }).result;
  const plan = assemblePlan(r, [page]);
  const item = plan.comments[0];
  assert.equal(item.content, `🟡 medium: Value is lost\n\nBody.\n\n**📍 Also at** (the same defect; fix these places with it):\n- \`/src/b.ts:2-3\` (F-2)\n- \`/src/a.ts:4\` (F-3)\n\n---\n${r.attribution}\n\n${item.linesMarker}\n\n${item.marker}`);
  assert.deepEqual([item.linesMarker, item.marker], [linesMarker(r.target, item), sharedMarker(r.target, item, 0)], 'The marker of its quoted lines, then its own.');
  assert.equal(item.body, '🟡 medium: Value is lost\n\nBody.', 'The planner\'s text is kept as it was written.');
  assert.match(plan.summary.content, /medium: 3 · low: 0/);
  for (const id of ['F-1', 'F-2', 'F-3']) assert.match(plan.summary.content, new RegExp(`\\| 🟡 medium \\| ${id} — Defect ${id} \\|`), 'Each place is a finding of its own in the index.');
  assert.deepEqual(automaticPublicationProblems(plan), [], 'The list holds nothing that waits for a person.');
  // Text of a place never closes or opens an HTML comment next to the marker.
  const odd = assemblePlan(r, [{ ...page, comments: [{ ...page.comments[0], otherPlaces: [{ findingId: 'F-2', place: '/src/x-->y<!--.ts:2' }] }] }]);
  assert.match(odd.comments[0].content, /- `\/src\/x--&gt;y&lt;!--\.ts:2` \(F-2\)/);
  // In the review's language, and nothing but the list when no attribution is set.
  const local = assemblePlan({ ...r, outputLanguage: 'zh-TW', attribution: undefined }, [page]);
  assert.equal(local.comments[0].content, `🟡 medium: Value is lost\n\nBody.\n\n**📍 其他位置**（同一個問題，請一併修正）：\n- \`/src/b.ts:2-3\`（F-2）\n- \`/src/a.ts:4\`（F-3）\n\n${local.comments[0].linesMarker}\n\n${local.comments[0].marker}`);
});

test('a comment for several places has a marker of its own, and one that says such a comment stands on its quoted lines', () => {
  const r = repeated(), assigned = publishableFindings(r), repeats = [['F-1', 'F-2', 'F-3']];
  const planned = (page, extra = {}) => assemblePlan(r, [evaluatePlanPage(answer(page), { review: r, assigned, repeats, sources: shown, ...extra }).result]);
  const [shared] = planned([combined(['F-1', 'F-2', 'F-3'])]).comments;
  // Its own marker follows the file, the quoted lines and the other places; the other one only the file and the quoted lines.
  assert.equal(new Set([shared.marker, shared.linesMarker, inlineMarker(r.target, shared, 0)]).size, 3, 'Neither is the marker of a comment for one place on these lines.');
  // The same comment planned again is the same comment, whatever order the planner names the findings in.
  assert.equal(planned([combined(['F-3', 'F-1', 'F-2'])]).comments[0].marker, shared.marker);
  // Other places, another quote or another file review another comment; the marker of the lines stays where the quote stays.
  const two = planned([combined(['F-1', 'F-2']), third]).comments[0];
  assert.deepEqual([two.marker === shared.marker, two.linesMarker === shared.linesMarker], [false, true]);
  const elsewhere = planned([combined(['F-1', 'F-2', 'F-3'], { path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second' })]).comments[0];
  assert.deepEqual([elsewhere.marker === shared.marker, elsewhere.linesMarker === shared.linesMarker], [false, false]);
  // A comment for one place has the one marker it always had, whatever shared comments the plan holds, and the summary
  // is keyed by each comment's own marker.
  const single = planned([comment({ severity: 'medium', body: '🟡 medium: One\n\nBody.' }), combined(['F-2', 'F-3'], { path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second' })]);
  assert.deepEqual([single.comments[0].marker, Object.hasOwn(single.comments[0], 'linesMarker')], [inlineMarker(r.target, single.comments[0], 0), false]);
  assert.equal(single.summary.marker, summaryMarker(r.target, r.snapshot.head, single.comments.map(c => c.marker)));
  // Two comments that quote the same lines, one of each kind: the comment for one place has the first marker of
  // those lines whether it comes before the shared one or after it.
  const twin = finding('F-4', 'medium'), both = repeated([twin]);
  const alone = comment({ findingId: 'F-4', severity: 'medium', body: '🟡 medium: Twin\n\nBody.' });
  for (const page of [[alone, combined(['F-1', 'F-2', 'F-3'])], [combined(['F-1', 'F-2', 'F-3']), alone]]) {
    const stacked = assemblePlan(both, [evaluatePlanPage(answer(page), { review: both, assigned: publishableFindings(both), repeats, sources: shown }).result]).comments;
    assert.deepEqual(Object.fromEntries(stacked.map(c => [c.findingId, c.marker])), { 'F-4': inlineMarker(both.target, shared, 0), 'F-1': shared.marker });
  }
  // Two defects at the same places: each has a finding on the same lines of both files, their comments quote the same
  // line and list the same place. They are two comments, told apart by their order in the plan.
  const twins = review([finding('F-1', 'medium'), finding('F-2', 'medium', { location: 'head:/src/b.ts:2-3' }), finding('F-3', 'medium'), finding('F-4', 'medium', { location: 'head:/src/b.ts:2-3' })], twoFiles);
  const pair = assemblePlan(twins, [evaluatePlanPage(answer([combined(['F-1', 'F-2']), combined(['F-3', 'F-4'], { body: '🟡 medium: Another defect\n\nBody.' })]),
    { review: twins, assigned: publishableFindings(twins), repeats: [['F-1', 'F-2'], ['F-3', 'F-4']], sources: shown }).result]).comments;
  assert.deepEqual(pair.map(c => c.findingIds), [['F-1', 'F-2'], ['F-3', 'F-4']]);
  assert.deepEqual(pair.map(c => c.marker), [sharedMarker(twins.target, pair[0], 0), sharedMarker(twins.target, pair[0], 1)]);
  assert.equal(pair[0].linesMarker, pair[1].linesMarker);
  // What a marker is made of is kept apart: a quote of two lines whose second reads like a place is not a quote of one
  // line with that place listed.
  const one = { path: '/src/a.ts', anchor: 'fix', otherPlaces: [{ place: '/b:2' }, { place: '/c:3' }] }, other = { path: '/src/a.ts', anchor: 'fix\n/b:2', otherPlaces: [{ place: '/c:3' }] };
  const mixed = assemblePlan(r, [{ comments: [{ ...one, body: 'B', findingId: 'F-1' }, { ...other, body: 'B', findingId: 'F-2' }], skipped: [] }]).comments;
  assert.deepEqual(mixed.map(c => c.marker), [sharedMarker(r.target, one, 0), sharedMarker(r.target, other, 0)]);
});

test('a comment for several places and a comment for one place are not put on the same quoted lines of the PR', () => {
  const r = repeated(), assigned = publishableFindings(r), repeats = [['F-1', 'F-2', 'F-3']];
  const whole = [combined(['F-1', 'F-2', 'F-3'])];
  const [shared] = assemblePlan(r, [evaluatePlanPage(answer(whole), { review: r, assigned, repeats, sources: shown }).result]).comments;
  const plan = (posted, page = whole, options = {}) => evaluatePlanPage(answer(page), { review: r, assigned, repeats, sources: shown, posted, ...options });
  const place = ordinal => inlineMarker(r.target, shared, ordinal);
  // An earlier publication left a comment for F-1 alone on these lines (thread 12): the shared comment is another
  // comment and would be posted next to it, so the planner is asked to put it elsewhere.
  assert.match(plan(new Map([[place(0), 12]])).issues.join('\n'), /combined comment for F-1, F-2, F-3: the PR already has a comment of AZPR's on these quoted lines \(thread 12\), and a second one is not put on them\. Anchor this comment on the lines of another of its findings, or leave F-1 out of it; a finding that an existing thread covers is skipped with cause existing-thread/);
  // Comments on the same quoted lines count from 0, and the first may have been deleted since: the next ones are looked for too.
  assert.match(plan(new Map([[place(1), 14]])).issues.join('\n'), /already has a comment of AZPR's on these quoted lines \(thread 14\)/);
  assert.match(plan(new Map([[place(7), 15]])).issues.join('\n'), /\(thread 15\)/);
  // So for a shared comment with other places that stands there (the marker of its lines).
  assert.match(plan(new Map([[shared.linesMarker, 16], ['<!-- azpr-comment:' + '0'.repeat(32) + ' -->', 16]])).issues.join('\n'), /already has a comment of AZPR's on these quoted lines \(thread 16\)/);
  // The PR has this very comment: planned again it is the same, and publication will skip it. So for the second of two alike.
  assert.deepEqual(plan(new Map([[shared.linesMarker, 12], [shared.marker, 12]])).issues, []);
  assert.deepEqual(plan(new Map([[shared.linesMarker, 12], [sharedMarker(r.target, shared, 1), 12]])).issues, []);
  // Anchored at another place it meets nothing.
  const moved = plan(new Map([[place(0), 12]]), [combined(['F-1', 'F-2', 'F-3'], { path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second' })]);
  assert.deepEqual([moved.issues, moved.result.comments[0].findingId], [[], 'F-2']);
  // A comment for one place on lines that carry one for one place is as it always was: publication finds it by marker.
  const apart = [comment({ severity: 'medium', body: '🟡 medium: One\n\nBody.' }), combined(['F-2', 'F-3'], { path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second' })];
  const kept = plan(new Map([[place(0), 12]]), apart);
  assert.deepEqual([kept.issues, kept.result.comments.map(c => c.findingIds ?? c.findingId)], [[], ['F-1', ['F-2', 'F-3']]]);
  // The other way round: a comment for one place is not put on lines that carry a comment for several places ...
  const under = plan(new Map([[shared.linesMarker, 21], [shared.marker, 21]]), apart);
  assert.match(under.issues.join('\n'), /comment for F-1: the PR already has a comment of AZPR's on these quoted lines \(thread 21\), and a second one is not put on them\. Skip F-1 with cause existing-thread when that thread covers it, or quote other lines\./);
  const skipped = plan(new Map([[shared.linesMarker, 21], [shared.marker, 21]]), apart, { final: true });
  assert.deepEqual([skipped.result.comments.map(c => c.findingId), skipped.result.skipped.map(s => s.findingId)], [['F-2'], ['F-1']]);
  assert.match(skipped.result.skipped[0].reason, /No inline comment: the PR already has a comment of AZPR's on these quoted lines \(thread 21\)/);
  // ... unless a comment for one place is there as well, which it then finds by marker.
  assert.deepEqual(plan(new Map([[shared.linesMarker, 21], [place(0), 12]]), apart).issues, []);
  // Threads that could not be read refuse nothing.
  assert.deepEqual([plan(null).issues, plan(null, apart).issues], [[], []]);
  // After the repair turns the shared comment is dropped like any that breaks a rule, and its findings stay accounted for.
  const final = plan(new Map([[place(0), 12]]), whole, { final: true });
  assert.deepEqual([final.result.comments, final.result.skipped.map(s => s.findingId), final.issues], [[], ['F-1', 'F-2', 'F-3'], []]);
  assert.match(final.result.skipped[0].reason, /did not meet the combination rules \(the PR already has a comment of AZPR's on these quoted lines/);
  // Comments of this very plan are no comments of the PR: both kinds are planned on one line, as two comments always were.
  const twin = finding('F-4', 'medium'), both = repeated([twin]);
  const side = evaluatePlanPage(answer([comment({ findingId: 'F-4', severity: 'medium', body: '🟡 medium: Twin\n\nBody.' }), combined(['F-1', 'F-2', 'F-3'])]),
    { review: both, assigned: publishableFindings(both), repeats, sources: shown, posted: new Map() });
  assert.deepEqual([side.issues, side.result.comments.map(c => c.findingId)], [[], ['F-4', 'F-1']]);
});

test('a planner\'s text never holds the heading of the list of other places, however it is written', () => {
  const r = repeated(), assigned = publishableFindings(r), repeats = [['F-1', 'F-2', 'F-3']];
  const heading = '**📍 Also at** (the same defect; fix these places with it):', row = '- `/src/unrelated.ts:25` (F-9)';
  const others = [combined(['F-2', 'F-3'], { path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second' })];
  for (const text of [`${heading}\n${row}`, ` ${heading}\n${row}`, `\t${heading}\n${row}`, `> ${heading}\n> ${row}`, `- ${heading}`, `See ${heading} for the rest.`,
    '**📍 其他位置**（同一個問題，請一併修正）：\n- `/src/unrelated.ts:25`（F-9）', ' **📍 其他位置**（同一个问题，请一并修正）：']) {
    // In a comment for several places, where the runtime's own list would follow it, and in a comment for one place.
    const shared = evaluatePlanPage(answer([combined(['F-1', 'F-2', 'F-3'], { body: `🟡 medium: Value is lost\n\nBody.\n\n${text}` })]), { review: r, assigned, repeats, sources: shown });
    assert.match(shared.issues.join('\n'), /combined comment for F-1, F-2, F-3: body holds the heading of the list of other places, which only the runtime writes; leave that list out/, text);
    const single = evaluatePlanPage(answer([comment({ severity: 'medium', body: `🟡 medium: One\n\nBody.\n\n${text}` }), ...others]), { review: r, assigned, repeats, sources: shown });
    assert.match(single.issues.join('\n'), /comment for F-1: body holds the heading of the list of other places/, text);
    // After the correction turns such a comment is not planned.
    const final = evaluatePlanPage(answer([comment({ severity: 'medium', body: `🟡 medium: One\n\nBody.\n\n${text}` }), ...others]), { review: r, assigned, repeats, sources: shown, final: true });
    assert.deepEqual([final.result.comments.map(c => c.findingId), final.result.skipped.map(s => s.findingId)], [['F-2'], ['F-1']], text);
  }
  // Words about other places are a planner's to write; only the runtime's heading is not.
  const plain = evaluatePlanPage(answer([combined(['F-1', 'F-2', 'F-3'], { body: '🟡 medium: Value is lost\n\nAlso at the other handlers; fix these places with it.' })]), { review: r, assigned, repeats, sources: shown });
  assert.deepEqual(plain.issues, []);
});

test('a comment for several places leaves no block open that would take the list of other places in', () => {
  const r = repeated(), assigned = publishableFindings(r), repeats = [['F-1', 'F-2', 'F-3']];
  // The list follows the body after a blank line. A block that goes on over a blank line would take it in, so
  // such a body is sent back; the text after the title is the planner's.
  const planned = (text, options = {}) => evaluatePlanPage(answer([combined(['F-1', 'F-2', 'F-3'], { body: `🟡 medium: Value is lost\n\nSuggested fix:\n\n${text}` })]), { review: r, assigned, repeats, sources: shown, ...options });
  const sentBack = block => new RegExp(`^combined comment for F-1, F-2, F-3: body leaves ${block} open, which would take the list of other places into it; close it\\. Correct it, or comment on each finding separately\\.$`);
  const open = {
    'a code fence': [
      // A fence without a closing one: of its own marker, at least as long, with nothing after it.
      '```ts\nconst value = load();', '~~~\ncode', '   ```\ncode', '````\ncode\n```', '```\ncode\n~~~', '```\ncode\n``` not a closing fence',
      // What ends a list item or a quote ends the fence in it, and a fence line after it starts a block at the top level:
      // an unindented one under an item, one indented less than the item's text, one after a quote.
      '- ~~~js\n  code\n~~~', '1. Change the call:\n  ```ts\n  load();', '> ```\n> code\n\n```\nmore', '> ```\ncode\n```',
      // A line that continues an item's paragraph does not continue its code.
      '- ~~~js\n  code\ntext\n  ~~~',
      // Under a paragraph, a number other than 1 and a marker without text start no list item, so the fence is not in one.
      'Then:\n2. step\n   ```\n   code', 'Then:\n-\n  ~~~\n  code',
      // An item that began with nothing ends at a blank line.
      '-\n\n  ```\n  code',
      // A line ends at a line feed or a carriage return only: U+2028 is a character of the fence's first line.
      '~~~js\u2028x\nrun();',
    ],
    'a <pre> block': ['<pre>\nconst value = load();', '<PRE class="x">\ncode', '<pre>\ncode\n\nmore'],
    'a <script> block': ['<script>\nrun();'],
    'a <?…?> block': ['<?php\necho 1;'],
    'a <!…> declaration': ['<!DOCTYPE html'],
    'a CDATA section': ['<![CDATA[\nvalue'],
  };
  for (const [block, texts] of Object.entries(open)) {
    for (const text of texts) assert.match(planned(text).issues.join('\n'), sentBack(block.replace(/[?.[\]]/g, '\\$&')), text);
  }
  const closed = [
    '```ts\nconst value = load();\n```', '~~~\ncode\n~~~~', '```\na\n```\n\n```\nb\n```', 'Use ``` in a sentence.', '```js `x` ```', '\t```\n\tcode',
    // A fence in a list item, closed there, and one the item ends: by a sibling, by text after a blank line, by the body's end.
    '- ~~~js\n  code\n  ~~~', '1. Change the call:\n   ```ts\n   load();\n   ```\n2. Run it again.', '-\t```js\n\tcode\n\t```', '- item\n  ```\n  code\n\nAfter the list.', '- item\n\n      ```\n      code',
    // A fence in a quote ends with the quote; an item's paragraph goes on in a line that is not indented.
    '> ```\n> code', '- item\ngoes on\n  ```\n  code',
    // Raw HTML that ends where it says, in the same line or later; a tag in code or in a sentence opens no block; in a list item it ends with the item.
    '<pre>\ncode\n</pre>', '<pre>code</pre>', '<textarea>\nvalue\n</TEXTAREA>', '<?php echo 1; ?>', '<!DOCTYPE html>', 'Wrap the output in `<pre>`.', 'The <pre> tag is missing.', '```html\n<pre>\n```', '- <pre>\n  code',
    // Raw HTML that ends at a blank line holds the fence line as text.
    '<details>\n```\n</details>', '<div>\n~~~\n\nAfter it.',
    // ... which a line that is one whole tag starts, as commonmark.js and markdown-it take it: `<pre/>` too
    // (no block of the first kind), and with any white space after the tag.
    '<pre/>\n~~~js\nrun();', '<span>\u00a0\n~~~js\nrun();',
    // U+2028 is a character of a list item's first line, so the fence under it is the item's.
    '- item\u2028x\n  ```\n  code',
  ];
  for (const text of closed) assert.deepEqual(planned(text).issues, [], text);
  // After the correction turns such a comment is not planned; its findings stay in the summary index.
  const dropped = planned('```ts\nconst value = load();', { final: true });
  assert.deepEqual([dropped.issues, dropped.result.comments, dropped.result.skipped.map(s => s.findingId)], [[], [], ['F-1', 'F-2', 'F-3']]);
  // A comment for one place has no list under it and is planned as before.
  const single = evaluatePlanPage(answer([comment({ severity: 'medium', body: '🟡 medium: One\n\n```ts\nconst value = load();' }), combined(['F-2', 'F-3'], { path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second' })]),
    { review: r, assigned, repeats, sources: shown });
  assert.deepEqual([single.issues, single.result.comments.map(c => c.findingId)], [[], ['F-1', 'F-2']]);
});

test('a comment quotes lines the file has: one for several places, and a single one like it', () => {
  const r = repeated(), assigned = publishableFindings(r), repeats = [['F-1', 'F-2', 'F-3']];
  // /src/b.ts has three lines; the comment claims lines 3-4 and invents the fourth. Its lines would touch F-2 (lines 2-3).
  const invented = combined(['F-1', 'F-2', 'F-3'], { path: '/src/b.ts', startLine: 3, endLine: 4, anchor: 'third\nfourth' });
  const refused = evaluatePlanPage(answer([invented]), { review: r, assigned, repeats, sources: shown });
  assert.match(refused.issues.join('\n'), /combined comment for F-1, F-2, F-3: the anchor text was not found in the HEAD source; quote the exact lines from sourceExcerpts/);
  // A single comment needs the quote like the comment for several places.
  const single = evaluatePlanPage(answer([comment({ severity: 'medium', startLine: 9, endLine: 9, anchor: 'not in the file', body: '🟡 medium: One\n\nBody.' }), combined(['F-2', 'F-3'], { path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second' })]),
    { review: r, assigned, repeats, sources: shown });
  assert.deepEqual([single.issues, single.result.comments.map(c => [c.findingId, c.startLine])],
    [['comment for F-1: the anchor text was not found in the HEAD source; quote the exact lines from sourceExcerpts.'], [['F-2', 2]]]);
  // A quote that is found at other lines than declared is moved there, and the comment stands where the quote is.
  const moved = evaluatePlanPage(answer([combined(['F-1', 'F-2', 'F-3'], { startLine: 1, endLine: 1, anchor: 'line four' })]), { review: r, assigned, repeats, sources: shown });
  assert.deepEqual([moved.issues, moved.result.comments[0].findingId, moved.result.comments[0].startLine], [[], 'F-3', 4]);
});

test('the grouping pass proposes groups under the same rules; what breaks one is reported, then dropped', () => {
  const findings = [finding('F-1', 'medium'), finding('F-2', 'medium', { location: 'head:/src/b.ts:2-3' }), finding('F-3', 'medium', { location: 'head:/src/a.ts:4' }),
    finding('F-4', 'high', { location: 'head:/src/b.ts:1' }), finding('F-5', 'medium'), finding('F-6', 'high', { location: 'head:/src/a.ts:9' })];
  const grouping = groups => JSON.stringify({ status: 'READY', groups });
  const ok = evaluateGrouping(grouping([{ findingIds: ['F-6', 'F-4'], reason: 'Same unchecked call.' }, ['F-3', 'F-1']]), { findings });
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.result, { status: 'READY', groups: [['F-1', 'F-3'], ['F-4', 'F-6']] }, 'Groups and their members follow the order of the findings.');
  assert.deepEqual(evaluateGrouping(grouping([]), { findings }).result.groups, []);
  // An answer without `groups` (a page's answer, say) is no grouping: it is sent back, and counts as none once the turns are used up.
  const page = JSON.stringify({ status: 'READY', comments: [], skipped: [] });
  assert.match(evaluateGrouping(page, { findings }).issues.join('\n'), /groups is missing: answer with \{"status": "READY", "groups": \[\.\.\.\]\}/);
  assert.deepEqual([evaluateGrouping(page, { findings, final: true }).result, evaluateGrouping(page, { findings, final: true }).issues], [{ status: 'READY', groups: [] }, []]);
  const issues = groups => evaluateGrouping(grouping(groups), { findings }).issues.join('\n');
  assert.match(issues([{ findingIds: ['F-1', 'F-9'] }]), /group F-1, F-9: F-9 is not in findings/);
  assert.match(issues([{ findingIds: ['F-1', 'F-2'] }, { findingIds: ['F-2', 'F-3'] }]), /group F-2, F-3: F-2 already belongs to another group/);
  assert.match(issues([{ findingIds: ['F-1', 'F-4'] }]), /must have the same severity/);
  assert.match(issues([{ findingIds: ['F-1', 'F-5'] }]), /F-1 and F-5 are on the same lines, which is not another place/);
  assert.match(evaluateGrouping(JSON.stringify({ status: 'READY', groups: 'F-1, F-2' }), { findings }).issues.join('\n'), /groups must be an array/);
  assert.equal(evaluateGrouping('not json', { findings }).result, null);
  // A group of one finding, or of the same finding twice, is nothing to correct.
  assert.deepEqual(evaluateGrouping(grouping([{ findingIds: ['F-1'] }, { findingIds: ['F-2', 'F-2'] }]), { findings }).issues, []);
  // An entry whose findings are no list is a mistake the planner gets to correct; after the turns it is dropped.
  for (const entry of [{ findingIds: 'F-1,F-2' }, 'F-1, F-2', { ids: ['F-1', 'F-3'] }, 7]) {
    assert.match(evaluateGrouping(grouping([entry, { findingIds: ['F-4', 'F-6'] }]), { findings }).issues.join('\n'), /^group 1: findingIds must be an array of finding IDs/, JSON.stringify(entry));
    const dropped = evaluateGrouping(grouping([entry, { findingIds: ['F-4', 'F-6'] }]), { findings, final: true });
    assert.deepEqual([dropped.result.groups, dropped.issues, dropped.corrections.map(c => c.action)], [[['F-4', 'F-6']], [], ['drop-malformed-group']]);
  }
  // After the repair turns the valid groups stand and the others are dropped; an unusable answer groups nothing.
  const final = evaluateGrouping(grouping([{ findingIds: ['F-1', 'F-5'] }, { findingIds: ['F-4', 'F-6'] }, { findingIds: ['F-2', 'F-9'] }]), { findings, final: true });
  assert.deepEqual([final.result.groups, final.issues], [[['F-4', 'F-6']], []]);
  assert.deepEqual(final.corrections.map(c => c.action), ['drop-invalid-group', 'drop-invalid-group']);
  assert.deepEqual(evaluateGrouping('not json', { findings, final: true }).result, { status: 'READY', groups: [] });
  // A missing status is no READY: an answer may name unfinished work without one.
  assert.match(evaluateGrouping(JSON.stringify({ groups: [], continuation: 'not finished' }), { findings }).issues.join('\n'), /status must be READY: this pass has no continuation/);
  // The pass has one answer and no continuation: another status goes back, and after the repairs the groups it named stand.
  const early = JSON.stringify({ status: 'CONTINUE', continuation: 'F-5 is still to be read.', groups: [{ findingIds: ['F-4', 'F-6'] }] });
  assert.match(evaluateGrouping(early, { findings }).issues.join('\n'), /status must be READY: this pass has no continuation/);
  const stopped = evaluateGrouping(early, { findings, final: true });
  assert.deepEqual([stopped.result, stopped.issues, stopped.corrections], [{ status: 'READY', groups: [['F-4', 'F-6']] }, [], [{ action: 'accept-grouping-without-ready', status: 'CONTINUE' }]]);
  assert.match(groupingRepairPrompt(['group F-1, F-9: F-9 is not in findings.']), /this grouping needs correction[\s\S]*- group F-1, F-9[\s\S]*leave them out of every group/);
});

test('automatic publication posts ordinary links and markup in examples, and leaves mentions, images, embedded content and script links to a person', () => {
  const plan = texts => assemblePlan(review(texts.map((_, index) => finding(`F-${index + 1}`))),
    [{ comments: texts.map((text, index) => comment({ findingId: `F-${index + 1}`, anchor: `line ${index}`, body: `🔴 high: Issue ${index}\n\n${text}` })), skipped: [] }]);
  const plain = [
    '`List<String>` drops `Map<String, List<Integer>>` entries when `i < a && j > b`.',
    'Use Optional<T>, <T extends Comparable<T>> and vector<int>; Result<(), Error> too.',
    'A decorator @property, an email user@example.com, work item #12, PR !34 and `if (!a[0])`.',
    'Path /src/a.ts:12, index.md and `handlers[name](event)`; ratio 3 < 4 > 2.',
    // Ordinary links are posted, however they are written.
    'See https://learn.microsoft.com/dotnet/api for details; the client calls `https://api.example.com/v1`.',
    'Visit www.example.com, mail <help@outside.example> or read [docs](//outside.example/a).',
    '> [details][ref]\n>\n> [ref]: &#47;&#47;outside.example/report',
    'Clone ssh://git.example/repo and see [mail](mailto:someone@example.com) or [x](https&#58;//outside.example).',
    // Markup that neither loads content nor runs a script is posted too.
    'Markup in examples: `<input name="id">`, <a href="/x">click</a>, <button type="submit">, <div class="x">.',
    'Hearts <3, a < b > c, Map<K, V>, <https://learn.microsoft.com/x> and <p title="a > b">.',
    'Tab-separated: java\tdata\tvalue, and the script: field.',
  ];
  const clean = plan(plain);
  assert.ok(publicationItems(clean).every(item => /<!-- azpr-comment:[a-f0-9]{32} -->$/.test(item.content)), 'Every item carries its marker.');
  assert.deepEqual(automaticPublicationProblems(clean), [], 'Plain text, ordinary links, harmless markup and the marker pass.');
  for (const [text, kind] of [
    ['[x](javascript:alert(1))', 'a script, data or local-file link'],
    ['[x](VBScript:msgbox)', 'a script, data or local-file link'],
    ['[x](data:text/html;base64,PHNjcmlwdD4=)', 'a script, data or local-file link'],
    ['Open file:///etc/passwd', 'a script, data or local-file link'],
    // CommonMark decodes escapes and character references in link destinations and text.
    ['[x](java&#115;cript:alert(1))', 'a script, data or local-file link'],
    ['[x](javascript\\:alert(1))', 'a script, data or local-file link'],
    // A browser drops tabs and line breaks from a URL, written or as references, which it decodes in raw HTML
    // with any number of digits and without a semicolon.
    ...['java&#9;script:', 'java\tscript:', 'jav\nascript:', 'java&#x0A;script:', 'java&Tab;script:', 'java&NewLine;script:',
      'java&#0000000009;script:', 'java&#x0000000009;script:', 'java&#9script:', 'vb&#13;script:', 'da&#9;ta:text/html,x', 'fi&#9;le:///etc'].map(url =>
      [`<a href="${url}f()">x</a>`, 'a script, data or local-file link']),
    ['Ping @<6D6A2A6A-0000-0000-0000-000000000000> about it.', 'an @mention'],
    ['Ask @&lt;6D6A2A6A-0000-0000-0000-000000000000&gt;.', 'an @mention'],
    ['![diagram](diagram.png)', 'an image'],
    ['if (![a].length)', 'an image'], // The literal check prefers this false alarm outside code.
    ['<img src=x onerror=alert(1)>', 'HTML that embeds content or runs a script'],
    ['<script>steal()</script>', 'HTML that embeds content or runs a script'],
    ['<div onclick="x()">text</div>', 'HTML that embeds content or runs a script'],
    ['<IFRAME>', 'HTML that embeds content or runs a script'],
    ['<video poster="p.png">', 'HTML that embeds content or runs a script'],
    ['<input type="image" src="https://outside.example/a.png">', 'HTML that embeds content or runs a script'],
    ['<p style="background:url(x)">', 'HTML that embeds content or runs a script'],
    ['hidden <!-- note --> text', 'HTML that hides text'],
    // Declarations, processing instructions and malformed end tags become hidden comments in a browser.
    ['<?php echo $x ?> runs', 'HTML that hides text'], ['<!DOCTYPE x> here', 'HTML that hides text'],
    ['a <![CDATA[ x ]]> b', 'an image and HTML that hides text'], // `![` also reads as an image.
    ['text </ hidden> more', 'HTML that hides text'],
    // Attributes are read as a browser reads them: quoted values may hold < and >, slashes separate
    // attributes, and a tag name runs to a space, slash or >.
    ['<p title=">" onMouseOver="f()">', 'HTML that embeds content or runs a script'],
    ["<p title='</div>' onclick='f()'>", 'HTML that embeds content or runs a script'],
    ['<x y=">" z=a"b onclick=f()>', 'HTML that embeds content or runs a script'],
    ['<p/onclick="f()">', 'HTML that embeds content or runs a script'],
    ['<div>\n<https:x onclick=f()>\n</div>', 'HTML that embeds content or runs a script'],
    // Only ASCII whitespace separates attributes, so the value runs on past a no-break space.
    ['<p t=">" a=x\u00a0b="y onclick=f()">', 'HTML that embeds content or runs a script'],
    // A renderer shows the unfinished first tag as text, so the second one is a tag of its own.
    ['x <p title="\n`y`<p title=\'<\' onmouseover=\'f()\'>', 'HTML that embeds content or runs a script'],
  ]) assert.deepEqual(automaticPublicationProblems(plan([text])).map(problem => problem.reason), [`the comment for F-1 (/src/a.ts:2) contains ${kind}`], text);
  // A decoded character never forms markup, and AZPR's own escaping of <!-- stays text.
  for (const text of ['Kept &lt;!-- note --&gt; as text.', 'Shown as &#60;img src=x&#62; text.', 'Paths C:\\Users\\dev and \\d+\\.\\d+; a &amp; b; &constructor; &nbsp;',
    '`y = arr[i]: z` and List<@NonNull String> stay text.', '> A quoted note\n> - with a list item']) {
    assert.deepEqual(automaticPublicationProblems(plan([text])), [], text);
  }
  // Each problem names its item; the summary is checked like an inline comment, and several kinds are named together.
  const noted = assemblePlan(review([finding('F-1')]), [{ comments: [], skipped: [{ findingId: 'F-1', reason: 'x' }], summary: 'Ask @<6D6A2A6A-0000-0000-0000-000000000000> and see ![i](y)' }]);
  assert.deepEqual(automaticPublicationProblems(noted), [{ marker: noted.summary.marker, reason: 'the PR summary contains an @mention and an image' }]);
  const combined = assemblePlan(review([finding('F-1'), finding('F-2')]), [{ comments: [comment({ findingIds: ['F-1', 'F-2'], body: '🔴 high: x\n\n<b onmouseover=x>' })], skipped: [] }]);
  assert.deepEqual(automaticPublicationProblems(combined), [{ marker: combined.comments[0].marker, reason: 'the comment for F-1, F-2 (/src/a.ts:2) contains HTML that embeds content or runs a script' }]);
  const mixed = plan(['Plain text.', '![d](d.png)']);
  assert.deepEqual(automaticPublicationProblems(mixed).map(problem => problem.marker), [mixed.comments[1].marker], 'Only the item with the image is held.');
});

test('automatic publication posts literal code, and checks code it cannot tell apart from markup', () => {
  const held = text => automaticPublicationProblems(assemblePlan(review([finding('F-1')]), [{ comments: [comment({ body: `🔴 high: Issue\n\n${text}` })], skipped: [] }]))
    .map(problem => problem.reason.replace('the comment for F-1 (/src/a.ts:2) contains ', ''));
  // Fenced code blocks and code spans render as text.
  for (const text of [
    'The avatar has no alternative text: `<img src="avatar.png">`. Add an alt attribute.',
    'The old URL remains in this source example:\n\n```html\n<script src="old.js"></script>\n```',
    'The documentation uses a broken relative path:\n\n```markdown\n![diagram](../missing.png)\n```',
    'This span hides the failure message: `<span style="display:none">failure</span>`.',
    'Without a blank line:\n```js\nel.innerHTML = "<img src=x onerror=f()>";\n```\nAfter the fence, `javascript:void(0)` and `data:text/html,x`.',
    '~~~\n<iframe src="x"></iframe>\n~~~', '````\n```\n<img src=x>\n```\n````', 'Unclosed:\n\n```\n<script>x()</script>',
    '```\ncode\n    ```\n<img src=x onerror=f()>', '``a ` <img src=x> ``', 'See [docs](https://learn.microsoft.com/x) and `<img src=x>`.',
    '- item `<img src=x>`\n> quoted `<script>`\n# Heading `![a](b)`', '| a | b |\n|---|---|\n| `<img src=x>` | c |',
    '\\\\`<img src=x>`', '```\r\n<img src=x>\r\n```\r\nafter',
  ]) assert.deepEqual(held(text), [], text);
  // Where the pairing of backticks or the end of a fence is not certain, the text stays checked.
  for (const [text, kind] of [
    ['\\`<img src=x onerror=f()>`', 'HTML that embeds content or runs a script'], // An escaped backtick opens nothing.
    ['a `b\nc` <img src=x onerror=f()> `d`', 'HTML that embeds content or runs a script'], // The first span crosses lines,
    ['x `<img src=x onerror=f()>\n# y` z', 'HTML that embeds content or runs a script'], // and a heading ends a paragraph.
    ['a ` <img src=x onerror=f()>', 'HTML that embeds content or runs a script'],
    ['[t](x`y) <img src=x onerror=f()>`', 'HTML that embeds content or runs a script'], // The destination swallows a backtick.
    ['see <p title="`" onmouseover="f()" x="`">', 'HTML that embeds content or runs a script'], // So does an attribute value.
    ['see <p title="`" onclick="f()"\nx="`">', 'HTML that embeds content or runs a script'],
    ['https://a.example/`x <img src=x onerror=f()>`', 'HTML that embeds content or runs a script'], // A bare address may be linked first,
    ['https://a.example/\\``<img src=x onerror=f()>`', 'HTML that embeds content or runs a script'], // with escapes and backticks,
    ['https://a.example/\\<p title="`" onclick="f()" x="`">', 'HTML that embeds content or runs a script'], // so the backslash escapes nothing.
    ['| 🔴🔴 | h |\n|---|---|\n| `|<img src=x onerror=f()>` |', 'HTML that embeds content or runs a script'], // Offsets count UTF-16 units.
    ['$a`$ <img src=x onerror=f()> `', 'HTML that embeds content or runs a script'], // Math may take the first backtick.
    ['| a | b |\n|---|---|\n| `x | <img src=x onerror=f()> | y` |', 'HTML that embeds content or runs a script'], // Cells split first.
    ['<div>\n```\n<img src=x onerror=f()>\n```\n</div>', 'HTML that embeds content or runs a script'], // An HTML block holds the fence.
    ['- item\n  ```\n<img src=x onerror=f()>\n  ```', 'HTML that embeds content or runs a script'], // The list item ends the fence.
    [' ```\nok\n```\n<img src=x onerror=f()>\n```', 'HTML that embeds content or runs a script'],
    ['```\ncode\n   ```\n<img src=x onerror=f()>', 'HTML that embeds content or runs a script'],
    ['```a|b\n---|---\n<img src=x onerror=f()>', 'HTML that embeds content or runs a script'], // A table header, not a fence.
    ['```x`y\n<img src=x onerror=f()>', 'HTML that embeds content or runs a script'], // A backtick in the info string: no fence.
    ['| a | b |\n|---|---|\n```\n<img src=x onerror=f()>\n```', 'HTML that embeds content or runs a script'],
    ['```\r\n<img src=x>\r\n```\r\n<img src=x onerror=f()>', 'HTML that embeds content or runs a script'], // The fence ends at a CRLF closer.
    ['[`![a](b.png)` x\n<b>`', 'an image'], // The HTML line continues the paragraph; markdown-it then shows no code span.
    ['`@<6D6A2A6A-0000-0000-0000-000000000000>` and\n```\n@<6D6A2A6A-0000-0000-0000-000000000000>\n```', 'an @mention'],
  ]) assert.deepEqual(held(text), [kind], text);
  // The summary is read the same way.
  const noted = assemblePlan(review([finding('F-1')]), [{ comments: [], skipped: [{ findingId: 'F-1', reason: 'x' }], summary: 'Escape `<script>` in templates.' }]);
  assert.deepEqual(automaticPublicationProblems(noted), []);
});

test('automatic publication reads long tag-like text in linear time', () => {
  // Reading again from every < would take seconds for each of these; a linear reading takes milliseconds.
  for (const [text, held] of [['<a'.repeat(100000), false], [`x <p title="${'<a'.repeat(100000)}">`, false], ['<a b="'.repeat(40000), false],
    ['x <a/'.repeat(50000), false], [`<p t=">" on${'c'.repeat(200000)}=f()>`, true]]) {
    const started = performance.now();
    const problems = automaticPublicationProblems({ summary: { kind: 'summary', marker: 'm', content: text }, comments: [] });
    const milliseconds = performance.now() - started;
    assert.ok(milliseconds < 2000, `${text.slice(0, 12)}…: ${Math.round(milliseconds)} ms`);
    assert.equal(problems.length > 0, held, text.slice(0, 12));
  }
});

test('automatic publication finds nothing new when every finding is already discussed on the PR', () => {
  const live = [{ threadId: 281 }, { threadId: 290 }];
  const plan = skipped => ({ summary: { kind: 'summary', content: 'Summary.' }, comments: [], skipped });
  const discussed = (id, threadId = 281) => ({ findingId: id, reason: `Thread ${threadId} covers it.`, cause: 'existing-thread', threadId });
  assert.equal(automaticPublicationRepeats(plan([discussed('F-1'), discussed('F-2', 290), discussed('F-3')]), live),
    'every finding is already discussed on the PR (thread 281, thread 290)');
  for (const [label, value, threads] of [
    ['an inline comment is new', { ...plan([discussed('F-1')]), comments: [{ findingId: 'F-2' }] }, live],
    ['another cause', plan([discussed('F-1'), { findingId: 'F-2', reason: 'Low severity.', cause: 'low-severity' }]), live],
    ['a skip without a cause', plan([discussed('F-1'), { findingId: 'F-2', reason: 'The planner stopped.' }]), live],
    ['a thread that is not live', plan([discussed('F-1', 999)]), live],
    ['threads that could not be read', plan([discussed('F-1')]), null],
    ['nothing skipped', plan([]), live],
  ]) assert.equal(automaticPublicationRepeats(value, threads), '', label);
});

const page = (extra = {}) => ({ status: 'READY', comments: [], skipped: [], summary: 'Purpose.', summaryDetails: '', ...extra });

test('without adjustments the comment findings, planner input and summary are exactly those of the review', () => {
  const r = review([finding('F-1'), finding('F-2', 'low')]);
  assert.deepEqual(commentFindings(r), publishableFindings(r));
  assert.equal(adjustmentInput(r), undefined);
  assert.equal(describeAdjustments(r), '');
  assert.equal(hasAdjustments(r), false);
  assert.equal(everyFindingExcluded(r), false);
  // An emptied record, as --reset leaves it, is the same as none.
  const reset = { ...r, adjustments: { excluded: [], severity: {}, changes: [{ at: '2026-10-24T00:00:00.000Z', excluded: [], severity: {} }] } };
  assert.deepEqual(commentFindings(reset), publishableFindings(r));
  assert.equal(adjustmentInput(reset), undefined);
  assert.equal(hasAdjustments(reset), false);
  assert.deepEqual(assemblePlan(reset, [page()]), assemblePlan(r, [page()]));
});

test('adjusted findings: excluded ones are left out and a changed severity replaces the review\'s, also in the summary', () => {
  const r = { ...review([finding('F-1'), finding('F-2'), finding('F-3', 'low')]), adjustments: { excluded: ['F-1'], severity: { 'F-2': 'low', 'F-3': 'medium' } } };
  assert.equal(hasAdjustments(r), true);
  assert.deepEqual(commentFindings(r).map(f => [f.id, f.severity]), [['F-2', 'low'], ['F-3', 'medium']]);
  assert.equal(publishableFindings(r).find(f => f.id === 'F-2').severity, 'high', 'The review itself keeps its severities.');
  const input = adjustmentInput(r);
  assert.deepEqual(input.excludedFindings, ['F-1']);
  assert.deepEqual(input.severityChanges, [{ id: 'F-2', from: 'high', to: 'low' }, { id: 'F-3', from: 'low', to: 'medium' }]);
  assert.match(input.rule, /never name, describe or allude to it/);
  const plan = assemblePlan(r, [page()]);
  assert.doesNotMatch(plan.summary.content, /F-1/);
  assert.match(plan.summary.content, /high: 0 · medium: 1 · low: 1/);
  assert.match(describeAdjustments(r), /^Adjusted by a person after the preview \(not stated on the PR\):\n- Excluded from publication: F-1\n- F-2: severity high → low\n- F-3: severity low → medium$/);
  assert.equal(everyFindingExcluded({ ...r, adjustments: { excluded: ['F-1', 'F-2', 'F-3'], severity: {} } }), true);
  assert.equal(everyFindingExcluded({ ...review([]), adjustments: { excluded: ['F-1'], severity: {} } }), false, 'A review without findings is not an excluded one.');
});

test('published text that names an excluded finding gets a correction turn, then is dropped', () => {
  const r = { ...review([finding('F-1'), finding('F-2')]), adjustments: { excluded: ['F-1'], severity: {} } };
  const assigned = [finding('F-2')];
  const text = answer([comment({ findingId: 'F-2', body: '🔴 high: Value is lost\n\nThe same cause as F-1.' })], [],
    { summary: 'Fixes F-1 and F-2.', summaryDetails: '### Additional finding details\n\nF-1 matters too.' });
  const first = evaluatePlanPage(text, { review: r, assigned });
  assert.equal(first.issues.length, 3);
  assert.ok(first.issues.some(issue => /^comment for F-2: body names F-1, which a person excluded from publication; leave it out\.$/.test(issue)));
  assert.ok(first.issues.some(issue => /^summary names F-1, which a person excluded from publication/.test(issue)));
  assert.ok(first.issues.some(issue => /^summaryDetails names F-1, which a person excluded from publication/.test(issue)));
  const last = evaluatePlanPage(text, { review: r, assigned, final: true });
  assert.deepEqual(last.issues, []);
  assert.deepEqual(last.result.comments, []);
  assert.match(last.result.skipped[0].reason, /body names F-1, which a person excluded from publication/);
  assert.equal(last.result.summary, undefined);
  assert.equal(last.result.summaryDetails, '');
  assert.ok(last.corrections.some(c => c.action === 'drop-summary-note-naming-excluded'));
  assert.ok(last.corrections.some(c => c.action === 'drop-summary-details-naming-excluded'));
  // A comment for the excluded finding itself is not assigned, so it is dropped.
  const stray = evaluatePlanPage(answer([comment(), comment({ findingId: 'F-2', body: '🔴 high: Value is lost' })]), { review: r, assigned, final: true });
  assert.deepEqual(stray.result.comments.map(c => c.findingId), ['F-2']);
  assert.ok(stray.corrections.some(c => c.action === 'drop-unassigned-comment'));
  // Without adjustments the same text is accepted as before.
  assert.deepEqual(evaluatePlanPage(text, { review: review([finding('F-1'), finding('F-2')]), assigned }).issues, []);
});

test('adjustment requests name publishable findings and replace whole lists', () => {
  const base = review([finding('F-1'), finding('F-2'), finding('R-1', 'medium')]);
  // Rows that are no findings to adjust: a report merged into another one, and a claim the review did not let
  // through (one the runtime could not check).
  const refused = { id: 'F-9', status: 'NEEDS_INFO', reason: 'The location check failed. [Runtime: not eligible for comments.]', partialFinding: body('F-9') };
  base.final.dispositions.push({ id: 'R-2', status: 'MERGED', mergedInto: 'F-1', reason: 'Same cause.' }, refused);
  assert.throws(() => resolveAdjustments(base, { exclude: ['F-7'] }),
    /^Error: \[AZPR\] Nothing was changed: F-7 is not a finding of review abcdef12\. Findings of review abcdef12 you can adjust: F-1, F-2, R-1\.$/);
  assert.throws(() => resolveAdjustments(base, { exclude: ['R-2'] }), /R-2 was merged into F-1; adjust F-1 instead/);
  // Through a chain that a review of 0.4.x may hold (R-3 -> R-2 -> F-1), the finding named is the one that stands.
  base.final.dispositions.push({ id: 'R-3', status: 'MERGED', mergedInto: 'R-2', reason: 'Same cause.' });
  assert.throws(() => resolveAdjustments(base, { exclude: ['R-3'] }), /Nothing was changed: R-3 was merged into F-1; adjust F-1 instead\./);
  base.final.dispositions.pop();
  assert.throws(() => resolveAdjustments(base, { severity: { 'F-9': 'low' } }), /F-9 is NEEDS_INFO, not a finding this review can publish/);
  assert.throws(() => resolveAdjustments(base, { exclude: ['F-1'], severity: { 'F-1': 'low' } }), /F-1 cannot be excluded and given a severity at once/);
  const first = resolveAdjustments(base, { exclude: ['R-1', 'F-1'], severity: { 'F-2': 'medium' } });
  assert.deepEqual(first.next, { excluded: ['F-1', 'R-1'], severity: { 'F-2': 'medium' } });
  assert.deepEqual(first.changes, ['excluded F-1', 'excluded R-1', 'F-2 severity high → medium']);
  const adjusted = { ...base, adjustments: first.next };
  // A list the request names replaces the saved one; the other list is kept.
  const restore = resolveAdjustments(adjusted, { exclude: ['F-1'] });
  assert.deepEqual(restore.next, { excluded: ['F-1'], severity: { 'F-2': 'medium' } });
  assert.deepEqual(restore.changes, ['restored R-1']);
  // A severity for an excluded finding restores it; excluding a finding drops its severity change.
  const restored = resolveAdjustments(adjusted, { severity: { 'F-1': 'low' } });
  assert.deepEqual(restored.next, { excluded: ['R-1'], severity: { 'F-1': 'low' } });
  assert.deepEqual(restored.changes, ['restored F-1', 'F-1 severity high → low', 'F-2 severity medium → high']);
  assert.deepEqual(resolveAdjustments(adjusted, { exclude: ['F-2'] }).next, { excluded: ['F-2'], severity: {} });
  // The review's own severity is no change, and a request that changes nothing says so.
  assert.deepEqual(resolveAdjustments(base, { severity: { 'F-1': 'high' } }).next.severity, {});
  assert.equal(resolveAdjustments(base, { severity: { 'F-1': 'high' } }).unchanged, true);
  assert.equal(resolveAdjustments(adjusted, { exclude: ['F-1', 'R-1'], severity: { 'F-2': 'medium' } }).unchanged, true);
  const reset = resolveAdjustments(adjusted, { reset: true });
  assert.deepEqual(reset.next, { excluded: [], severity: {} });
  assert.deepEqual(reset.changes, ['restored F-1', 'restored R-1', 'F-2 severity medium → high']);
});

test('publication has started once an item was sent, may have landed or was found on the PR', () => {
  assert.equal(publicationStarted({}), false);
  assert.equal(publicationStarted({ publication: new Map() }), false);
  assert.equal(publicationStarted({ publication: new Map([['m1', { state: 'FAILED' }]]) }), false, 'Only definite failures: nothing was created.');
  for (const state of ['SENDING', 'POSTED', 'UNCERTAIN', 'VERIFIED', 'UNVERIFIED', 'DELETED', 'ALREADY_PRESENT']) {
    assert.equal(publicationStarted({ publication: new Map([['m1', { state: 'FAILED' }], ['m2', { state }]]) }), true, state);
  }
});

test('adjustments never change the review: its final record and findings stay as the review left them', () => {
  const r = { ...review([finding('F-1'), finding('F-2', 'low')]), adjustments: { excluded: ['F-1'], severity: { 'F-2': 'high' } } };
  const before = structuredClone(r.final);
  commentFindings(r);
  adjustmentInput(r);
  describeAdjustments(r);
  resolveAdjustments(r, { exclude: ['F-2'] });
  resolveAdjustments(r, { reset: true });
  assemblePlan(r, [page()]);
  evaluatePlanPage(answer([comment({ findingId: 'F-2' })]), { review: r, assigned: commentFindings(r), final: true });
  assert.deepEqual(r.final, before);
  assert.deepEqual(r.adjustments, { excluded: ['F-1'], severity: { 'F-2': 'high' } }, 'Resolving a request saves nothing by itself.');
});

test('the receipt note about earlier publications is empty unless the PR keeps something', () => {
  const r = review([finding('F-1')]);
  assert.equal(describeEarlierText(r, 0), '');
  const skipped = new Map([['m', { kind: 'inline', findingId: 'F-1', path: '/src/a.ts', startLine: 2, state: 'ALREADY_PRESENT' }]]);
  assert.equal(describeEarlierText({ ...r, publication: skipped }, 3), '', 'The same text, and nothing excluded.');
  const kept = new Map([['m', { kind: 'inline', findingIds: ['F-1', 'F-2'], path: '/src/a.ts', startLine: 2, state: 'ALREADY_PRESENT', earlierText: true }]]);
  assert.equal(describeEarlierText({ ...r, adjustments: { excluded: [], severity: {} }, publication: kept }, 0),
    'Already on the PR with earlier text, which AZPR does not change, so this preview is not what the PR shows there: F-1, F-2 at /src/a.ts:2. Edit them on the PR if they should change.\n');
  assert.match(describeEarlierText({ ...r, adjustments: { excluded: ['F-1'], severity: {} }, publication: new Map() }, 2), /^The PR has 2 other AZPR comment\(s\) from earlier publications/);
});

test('posted text that names an excluded finding is found, also in the summary rows the runtime renders', () => {
  const cross = review([finding('F-1'), finding('F-2', 'low', { summary: 'Retry failure continues after the F-1 guard is restored' })]);
  const adjusted = { ...cross, adjustments: { excluded: ['F-1'], severity: {} } };
  adjusted.plan = assemblePlan(adjusted, [page()]);
  assert.deepEqual(excludedReferences(adjusted), ['the PR summary names F-1 (in the summary row of F-2)']);
  // Without exclusions, or without a reference, nothing holds the preview.
  assert.deepEqual(excludedReferences({ ...cross, plan: assemblePlan(cross, [page()]) }), []);
  const clean = { ...review([finding('F-1'), finding('F-2')]), adjustments: { excluded: ['F-1'], severity: {} } };
  clean.plan = assemblePlan(clean, [page()]);
  assert.deepEqual(excludedReferences(clean), []);
  // A comment's text is checked as well, as a last line behind the planner checks.
  const comment = { kind: 'inline', findingId: 'F-2', path: '/src/a.ts', startLine: 2, marker: 'm', content: 'Same cause as F-1.' };
  assert.deepEqual(excludedReferences({ ...clean, plan: { ...clean.plan, comments: [comment] } }), ['the comment of F-2 at /src/a.ts:2 names F-1']);
  assert.equal(cross.final.dispositions[1].finding.summary, 'Retry failure continues after the F-1 guard is restored', 'The review keeps its own text.');
  // Markdown emphasis is no name: _F-1_ names F-1, as F-1 does; a name that holds the ID does not.
  for (const [content, held] of [['Same cause as _F-1_.', true], ['Same cause as __F-1__.', true], ['See check_F-1 in the log.', false], ['See branch topic-_F-1 in the log.', false]]) {
    assert.deepEqual(excludedReferences({ ...clean, plan: { ...clean.plan, comments: [{ ...comment, content }] } }), held ? ['the comment of F-2 at /src/a.ts:2 names F-1'] : [], content);
  }
});

test('a text that names a finding merged into an excluded one is held as one that names the excluded finding', () => {
  // F-3 was merged into F-1; a person excluded F-1. A comment that still names F-3 names what F-1 stands for.
  const base = review([finding('F-1'), finding('F-2')]);
  const merged = { id: 'F-3', status: 'MERGED', mergedInto: 'F-1', reason: 'Same defect.', mergedFinding: base.final.dispositions[0].finding, shard: '1/1 pass 2', pass: 2, localId: 'F-1001', sessions: ['1/1 pass 2'] };
  const adjusted = { ...base, final: { ...base.final, dispositions: [...base.final.dispositions, merged] }, adjustments: { excluded: ['F-1'], severity: {} } };
  adjusted.plan = assemblePlan(adjusted, [page()]);
  const comment = { kind: 'inline', findingId: 'F-2', path: '/src/a.ts', startLine: 2, marker: 'm', content: 'The cause is F-3.' };
  assert.deepEqual(excludedReferences({ ...adjusted, plan: { ...adjusted.plan, comments: [comment] } }), ['the comment of F-2 at /src/a.ts:2 names F-3']);
  // Without the exclusion of F-1, F-3 holds nothing.
  assert.ok(!excludedReferences({ ...adjusted, adjustments: { excluded: ['F-2'], severity: {} }, plan: { ...adjusted.plan, comments: [comment] } }).some(row => /F-3/.test(row)));
  // Through every link of a chain, whatever the order of the rows: a review of 0.4.x may hold F-4 -> F-3 -> F-1.
  const link = { ...merged, id: 'F-4', mergedInto: 'F-3', localId: 'F-1002' };
  for (const rows of [[link, merged], [merged, link]]) {
    const chained = { ...adjusted, final: { ...adjusted.final, dispositions: [...base.final.dispositions, ...rows] } };
    const naming = { ...comment, content: 'The cause is F-4.' };
    assert.deepEqual(excludedReferences({ ...chained, plan: { ...adjusted.plan, comments: [naming] } }), ['the comment of F-2 at /src/a.ts:2 names F-4'], rows.map(row => row.id).join());
  }
});

test('ownFile: the file a finding\'s location names', () => {
  for (const [location, file] of [['head:/src/a.ts:2', '/src/a.ts'], ['/src/a.ts:2-4', '/src/a.ts'], ['base:/src/a.ts:3', '/src/a.ts'],
    ['', null], ['  ', null], [undefined, null]]) {
    assert.equal(ownFile(location), file, JSON.stringify(location));
  }
});

test('a location that names no file keeps the finding in the summary', () => {
  const both = [...observed, { input: { path: '/src/b.ts', version: head }, output: 'b one\nconst other = load();\n' }];
  const r = review([finding('F-1', 'high', { location: '' })], both);
  const page = evaluatePlanPage(answer([comment({ path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'const other = load();' })]), { review: r, assigned: publishableFindings(r) });
  assert.ok(page.issues.some(issue => /F-1's location names no file of its own to comment on/.test(issue)), JSON.stringify(page.issues));
});

test('a quote that adds the empty line after a file\'s last line is no quote of the file', () => {
  // The text a session read has six lines and ends with a line break: the element after it is no line, so a quote
  // of line six and an empty line after it, at lines 6-7, is not found; a quote with only the line break is line six.
  const r = review([finding('F-1')]);
  for (const anchor of ['line six\n\n', 'line six\n ']) {
    const page = evaluatePlanPage(answer([comment({ startLine: 6, endLine: 7, anchor })]), { review: r, assigned: publishableFindings(r) });
    assert.ok(page.issues.some(issue => /comment for F-1: the anchor text was not found in the HEAD source/.test(issue)), `${JSON.stringify(anchor)}: ${JSON.stringify(page.issues)}`);
  }
  const trimmed = evaluatePlanPage(answer([comment({ startLine: 6, endLine: 7, anchor: 'line six\n' })]), { review: r, assigned: publishableFindings(r) });
  assert.deepEqual([trimmed.issues, trimmed.result.comments.map(c => [c.startLine, c.endLine])], [[], [[6, 6]]]);
});

test('a comment for one finding stands in that finding\'s own file', () => {
  // F-1 is at /src/a.ts:2; the planner quotes a line of /src/b.ts, which a session read as well.
  const both = [...observed, { input: { path: '/src/b.ts', version: head }, output: 'b one\nconst other = load();\n' }];
  const r = review([finding('F-1')], both);
  const text = answer([comment({ path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'const other = load();' })]);
  const first = evaluatePlanPage(text, { review: r, assigned: publishableFindings(r) });
  assert.ok(first.issues.some(issue => /^comment for F-1: [^\n]*path \/src\/b\.ts is not F-1's own file \/src\/a\.ts; quote lines of that file/.test(issue)), JSON.stringify(first.issues));
  const final = evaluatePlanPage(text, { review: r, assigned: publishableFindings(r), final: true });
  assert.deepEqual([final.result.comments, final.result.skipped.map(s => s.findingId)], [[], ['F-1']]);
  assert.match(final.result.skipped[0].reason, /is not F-1's own file \/src\/a\.ts/);
});

test('next steps after a preview need no review ID, use the finding IDs of the review and keep what is already adjusted', () => {
  const commands = text => text.split('\n').slice(1, -1).map(line => line.trim().split(/\s{2,}/)[0]);
  const three = review([finding('F-1'), finding('R-2', 'medium'), finding('F-3', 'low')]);
  const plain = previewNextSteps(three);
  assert.match(plain, /^Next \(no review ID is needed while abcdef12 is this conversation's current review\):\n/);
  assert.match(plain, /\nEach --exclude or --severity list replaces the saved one\. For another review add its ID; \/pr-comment --list shows them\.$/);
  assert.deepEqual(commands(plain), ['/pr-comment --publish', '/pr-comment --exclude F-1,R-2', '/pr-comment --severity F-3=medium', '/pr-comment --show']);
  // An example list keeps what is saved: running it must not undo an earlier adjustment.
  const adjusted = { ...three, adjustments: { excluded: ['F-1'], severity: { 'R-2': 'low' } } };
  assert.deepEqual(commands(previewNextSteps(adjusted)), ['/pr-comment --publish', '/pr-comment --exclude F-1,F-3', '/pr-comment --severity R-2=low,F-3=medium', '/pr-comment --reset', '/pr-comment --show']);
  assert.match(previewNextSteps(adjusted), /leave F-3 out as well, then read the new preview/);
  assert.match(previewNextSteps(adjusted), /publish F-3 as medium, then read the new preview/, 'A low finding is offered the next level up.');
  // Every remaining finding already has a changed level: the example changes the first again and keeps the other.
  const both = { ...review([finding('F-1'), finding('R-2')]), adjustments: { excluded: [], severity: { 'F-1': 'low', 'R-2': 'medium' } } };
  assert.ok(commands(previewNextSteps(both)).includes('/pr-comment --severity R-2=medium,F-1=medium'));
  // A held preview is not offered for publication; nothing left to post offers only the way back.
  assert.equal(commands(previewNextSteps(three, { held: true })).includes('/pr-comment --publish'), false);
  const none = { ...review([finding('F-1')]), adjustments: { excluded: ['F-1'], severity: {} } };
  assert.deepEqual(commands(previewNextSteps(none)), ['/pr-comment --reset', '/pr-comment --show']);
  // A review without findings previews a summary only.
  assert.deepEqual(commands(previewNextSteps(review([]))), ['/pr-comment --publish', '/pr-comment --show']);
  // Once publication has begun every adjustment is refused, lifting one too: none is listed, and the last line says
  // so instead of how the lists work. A definite failure created nothing, so nothing has begun.
  const posting = state => ({ ...adjusted, publication: new Map([['s', { state }]]) });
  for (const state of ['SENDING', 'POSTED', 'UNCERTAIN', 'VERIFIED']) {
    const text = previewNextSteps(posting(state), { again: '/pr-review --since' });
    assert.deepEqual(commands(text), ['/pr-comment --publish', '/pr-comment --show', '/pr-review --since'], state);
    assert.match(text, /\nPublication of this review's comments has started, so its findings can no longer be adjusted\. For another review add its ID; \/pr-comment --list shows them\.$/);
    assert.doesNotMatch(text, /--exclude|--severity|--reset/, state);
  }
  assert.equal(previewNextSteps(posting('FAILED')), previewNextSteps(adjusted));
});

test('the examples of adjusting a review name findings that can be adjusted, keep what is saved, and are none where no finding is left', () => {
  const rows = [finding('F-3'), finding('F-4', 'medium'), finding('F-7', 'low')];
  const examples = (findings, adjustments) => adjustExamples({ ...review(findings), ...(adjustments ? { adjustments: { excluded: [], severity: {}, ...adjustments } } : {}) }).map(([command]) => command);
  assert.deepEqual(examples(rows), ['/pr-comment --exclude F-3,F-4', '/pr-comment --severity F-7=medium']);
  assert.deepEqual(examples(rows.slice(0, 2)), ['/pr-comment --exclude F-3', '/pr-comment --severity F-4=low']);
  assert.deepEqual(examples(rows.slice(0, 2), { severity: { 'F-3': 'low' } }), ['/pr-comment --exclude F-4', '/pr-comment --severity F-3=low,F-4=low']);
  assert.deepEqual(examples([finding('F-9', 'low')]), ['/pr-comment --exclude F-9', '/pr-comment --severity F-9=medium']);
  assert.deepEqual(adjustExamples(review([finding('F-9', 'low')]))[0], ['/pr-comment --exclude F-9', 'leave F-9 out; nothing is left to post then']);
  assert.deepEqual(examples(rows, { excluded: ['F-3'], severity: { 'F-4': 'high' } }), ['/pr-comment --exclude F-3,F-7', '/pr-comment --severity F-4=high,F-7=medium']);
  for (const [findings, adjustments] of [[[]], [[finding('F-3')], { excluded: ['F-3'] }]]) assert.deepEqual(examples(findings, adjustments), []);
  // A report that was merged and a finding that needs more information are never named: a command that does is refused.
  const mixed = review([finding('F-2')]);
  mixed.final.dispositions.push({ id: 'F-1', status: 'MERGED', mergedInto: 'F-2', reason: 'The same.' }, { id: 'F-3', status: 'NEEDS_INFO', reason: 'No location.' });
  assert.deepEqual(adjustExamples(mixed).map(([command]) => command), ['/pr-comment --exclude F-2', '/pr-comment --severity F-2=low']);
});

test('typed as they are printed, one after the other and in either order, the examples of adjusting a review take back neither what a person saved nor what the other did', () => {
  // Every review of one to five findings, each of them as the review reported it, with a level a person changed, or left out.
  const own = { 'F-1': 'high', 'F-2': 'medium', 'F-3': 'low', 'F-4': 'high', 'F-5': 'medium' }, other = { high: 'low', medium: 'high', low: 'medium' };
  const pick = (levels, keep) => Object.fromEntries(Object.entries(levels).filter(([id, level]) => keep(id, level)));
  const cases = { none: 0, one: 0, more: 0 };
  for (let count = 1; count <= 5; count++) for (let code = 0; code < 3 ** count; code++) {
    const ids = Object.keys(own).slice(0, count), are = state => ids.filter((_, index) => Math.floor(code / 3 ** index) % 3 === state);
    const saved = { excluded: are(2), severity: Object.fromEntries(are(1).map(id => [id, other[own[id]]])) }, r = { ...review(ids.map(id => finding(id, own[id]))), adjustments: saved };
    const run = (adjustments, command) => resolveAdjustments({ ...r, adjustments }, parseCommentRequest(command.replace('/pr-comment ', '')).adjust).next;
    const examples = adjustExamples(r), at = JSON.stringify([saved, examples]);
    if (saved.excluded.length === count) { cases.none++; assert.deepEqual(examples, []); continue; }
    const [[exclude, leaves], [severity, publishes]] = examples;
    // Each does what the text beside it says and keeps the rest of what is saved; a finding that is left out has no changed level any more.
    const [, named, end] = /^leave (.+?) out(?: as well)?([,;].+)$/.exec(leaves), added = named.split(' and '), [, id, to] = /^publish (\S+) as (\w+), then read the new preview$/.exec(publishes);
    const out = { excluded: ids.filter(one => saved.excluded.includes(one) || added.includes(one)), severity: pick(saved.severity, one => !added.includes(one)) };
    const level = { excluded: saved.excluded, severity: pick({ ...saved.severity, [id]: to }, (one, now) => now !== own[one]) };
    assert.deepEqual([run(saved, exclude), run(saved, severity)], [out, level], at);
    assert.notEqual(to, saved.severity[id] ?? own[id], at);
    // The example that leaves out everything there is to post says so.
    assert.equal(end, out.excluded.length < count ? ', then read the new preview' : '; nothing is left to post then', at);
    // With two findings whose level nobody changed, both hold after both. With one, or none, both are of one finding.
    const untouched = are(0);
    if (untouched.length > 1) {
      cases.more++;
      assert.ok([...added, id].every(one => untouched.includes(one)) && added.length === (saved.excluded.length || untouched.length === 2 ? 1 : 2), at);
      for (const [first, second] of [[exclude, severity], [severity, exclude]]) assert.deepEqual(run(run(saved, first), second), { excluded: out.excluded, severity: level.severity }, at);
    } else {
      cases.one++;
      assert.deepEqual([added, id], [[id], untouched[0] ?? ids.find(one => !saved.excluded.includes(one))], at);
    }
  }
  assert.deepEqual(cases, { none: 5, one: 186, more: 172 });
});

test('the same next steps travel as data for the terminal panel: what can be posted, and each finding as it is adjusted', () => {
  const three = { ...review([finding('F-1'), finding('R-2', 'medium', { summary: 'A summary\nover two lines   with spaces' }), finding('F-3', 'low')]),
    snapshot: { head, base: 'a'.repeat(40), files: ['/src/a.ts'], prId: 7, project: 'proj', repository: 'repo' },
    plan: { summary: { kind: 'summary', marker: 's' }, comments: [{ marker: 'a' }, { marker: 'b' }], skipped: [] } };
  assert.deepEqual(previewActions(three), { state: commentToken(three), plan: false, publish: true, posts: 3, adjust: true, findings: [
    { id: 'F-1', severity: 'high', summary: 'Defect F-1' }, { id: 'R-2', severity: 'medium', summary: 'A summary over two lines with spaces' }, { id: 'F-3', severity: 'low', summary: 'Defect F-3' }] });
  // A person's adjustments: the level a finding is published at, the review's own beside it, and what is left out.
  const adjusted = { ...three, adjustments: { excluded: ['F-1'], severity: { 'R-2': 'low' } } };
  assert.deepEqual(previewActions(adjusted).findings, [{ id: 'F-1', severity: 'high', excluded: true, summary: 'Defect F-1' },
    { id: 'R-2', severity: 'low', original: 'medium', summary: 'A summary over two lines with spaces' }, { id: 'F-3', severity: 'low', summary: 'Defect F-3' }]);
  // What the text leaves out, the data leaves out: a held preview, and one with nothing left to post.
  assert.equal(previewActions(three, { held: true }).publish, false);
  assert.equal(previewActions({ ...review([finding('F-1')]), adjustments: { excluded: ['F-1'], severity: {} }, plan: { summary: null, comments: [], skipped: [] } }).publish, false);
  // A review that has no preview yet: one is planned first, so nothing can be posted, and its findings can be adjusted before it.
  const unplanned = previewActions(review([finding('F-1')]));
  assert.deepEqual([unplanned.plan, unplanned.publish, unplanned.posts, unplanned.adjust, unplanned.findings.map(item => item.id)], [true, false, 0, true, ['F-1']]);
  // Once publication has started the findings are not adjusted any more.
  assert.equal(previewActions({ ...three, publication: new Map([['s', { state: 'POSTED' }]]) }).adjust, false);
  assert.equal(previewActions({ ...three, publication: new Map([['s', { state: 'FAILED' }]]) }).adjust, true, 'A definite failure created nothing.');
  // A summary is cut, never a list: a review with more findings than the panel lists is adjusted with typed commands.
  assert.equal(previewActions(review([finding('F-1', 'high', { summary: 'x'.repeat(500) })])).findings[0].summary.length, 160);
  assert.equal(previewActions(review(Array.from({ length: 200 }, (_, index) => finding(`F-${index + 1}`)))).findings.length, 200);
  assert.equal(previewActions(review(Array.from({ length: 201 }, (_, index) => finding(`F-${index + 1}`)))), undefined);
  // No model reads it, and it holds nothing but what the review's own text says of each finding.
  assert.deepEqual(Object.keys(previewActions(three).findings[0]), ['id', 'severity', 'summary']);
});

test('one word names a review\'s preview and adjustments: another preview or another adjustment is another word', () => {
  const planned = { ...review([finding('F-1'), finding('R-2', 'medium')]), plan: { summary: null, comments: [], skipped: [] }, planCreatedAt: '2026-11-19T01:02:03.004Z' };
  const word = commentToken(planned);
  assert.match(word, /^[a-f0-9]{12}$/);
  // The same review says the same word, also from its saved record after a restart, and whatever else it holds.
  assert.equal(commentToken(JSON.parse(JSON.stringify(planned))), word);
  assert.equal(commentToken({ ...planned, usedAt: 'later', publication: new Map([['s', { state: 'POSTED' }]]), commentEvidence: ['x'] }), word, 'Posting what was shown again is still that preview.');
  // Planned again, not planned at all, or another review: another word.
  const others = [{ ...planned, planCreatedAt: '2026-11-19T01:02:03.005Z' }, { ...planned, plan: null }, { ...planned, id: 'abcdef13' },
    // Adjusted: a finding left out, a level changed, and each list by its content, not by the order it was typed in.
    { ...planned, adjustments: { excluded: ['F-1'], severity: {} } }, { ...planned, adjustments: { excluded: [], severity: { 'R-2': 'low' } } },
    { ...planned, adjustments: { excluded: ['F-1'], severity: { 'R-2': 'low' } } }, { ...planned, adjustments: { excluded: ['F-1'], severity: { 'R-2': 'high' } } }];
  const words = others.map(commentToken);
  assert.equal(new Set([word, ...words]).size, others.length + 1);
  assert.equal(commentToken({ ...planned, adjustments: { excluded: ['R-2', 'F-1'], severity: { 'R-2': 'low', 'F-1': 'high' } } }),
    commentToken({ ...planned, adjustments: { excluded: ['F-1', 'R-2'], severity: { 'F-1': 'high', 'R-2': 'low' } } }));
  // Adjustments that were reset are none: the word is that of the review before them, with the preview planned since.
  assert.equal(commentToken({ ...planned, adjustments: { excluded: [], severity: {}, changes: [{ at: 'x', excluded: ['F-1'], severity: {} }] } }), word);
});

// ---------------------------------------------------------------------------------------------------------------
// The comments of a review made with `--since` (version 3 of the method): the rows of comments it was given, what
// its plan is made around, and what its summary and its checks say of the review it builds on.

const EARLIER = 'c'.repeat(40);
/**
 * A review made with `--since` on review 1234abcd of `EARLIER`: a record of this pipeline with version 3 of its
 * method. `carried` are the IDs of the findings it took over from that review, `checks` what its check said of them
 * where that is not "still there", `since` what its record says beyond the plain one (the rows of comments it was
 * given, the findings that left along the chain).
 */
const sinceReview = (findings = [finding('F-1')], { carried = [], checks = {}, since = {}, toolText = observed } = {}) => {
  const from = { review: '1234abcd', commit: EARLIER };
  const checked = f => ({ carried: from, origin: { ...from, location: f.location }, check: { state: 'open', reason: 'The line is as it was.', ...checks[f.id] } });
  const base = reviewersRows(findings.map(f => row(f, carried.includes(f.id) ? checked(f) : {})), toolText);
  const states = carried.map(id => checks[id]?.state ?? 'open'), of = state => states.filter(one => one === state).length;
  const method = { ...METHOD, version: 3, since: { ...from, iteration: 1, files: { reviewed: 1, carried: 1 },
    findings: { open: of('open'), partly: of('partly'), unclear: of('unclear'), fixed: 0, new: findings.length - carried.length }, check: { findings: carried.length, sessions: 1, failed: 0 },
    lastId: findings.length, retired: [], models: ['x/y'], comments: [], ...since } };
  return { ...base, method, final: { ...base.final, method } };
};
// A row of comments as a review hands it on: a marker, its thread and the findings its item named.
const given = (marker, thread, ...findings) => ({ marker, thread, findings });
// The marker of the n-th comment for one place on the line that `comment()` quotes.
const nth = n => inlineMarker(target, comment(), n);

test('a review made with --since is a review of this pipeline that says what it builds on', () => {
  const r = sinceReview([finding('F-1')], { carried: ['F-1'] });
  assert.deepEqual([reviewMethod(r), sinceOf(r)], ['reviewers', r.method.since]);
  assert.deepEqual(publishableFindings(r).map(f => f.id), ['F-1']);
  // Versions 0.6.0 to 0.7.2 saved such a review as version 2, which this version reads as well.
  const older = { ...r, method: { ...r.method, version: 2 } };
  assert.deepEqual([reviewMethod(older), sinceOf(older), publishableFindings(older).map(f => f.id)], ['reviewers', r.method.since, ['F-1']]);
  // Either number that does not say what it builds on is of no known kind: nothing of it is planned or posted. Nor
  // is anything of a number this version does not know.
  for (const version of [2, 3]) for (const since of [undefined, null, 'x', [], 7]) {
    const odd = { ...r, method: { ...r.method, version, since } };
    assert.deepEqual([reviewMethod(odd), sinceOf(odd), publishableFindings(odd)], [null, null, []], `${version}: ${JSON.stringify(since) ?? 'undefined'}`);
  }
  for (const version of [4, '3', 3.5]) assert.deepEqual([reviewMethod({ ...r, method: { ...r.method, version } }), sinceOf({ ...r, method: { ...r.method, version } })], [null, null], String(version));
  // Version 1 builds on nothing, whatever its record holds; nor does a review of another kind, or one that contradicts itself.
  const plain = { ...r, method: { ...r.method, version: 1 } };
  assert.deepEqual([reviewMethod(plain), sinceOf(plain)], ['reviewers', null]);
  assert.equal(sinceOf({ ...r, verification: 'independent' }), null);
  for (const other of [{ ...reviewersRows([]), method: undefined, verification: 'independent' }, { ...reviewersRows([]), method: undefined, profile: 'quick' }, reviewersRows([]), null, undefined]) assert.equal(sinceOf(other), null);
});

test('a comment on an earlier finding that is partly fixed says what is left, never what was corrected', () => {
  const checks = { 'F-1': { state: 'partly', reason: 'The guard is back in open(), not in close().', evidence: ['head:/src/a.ts:1'], remains: 'close() still drops the guard.' }, 'F-3': { state: 'unclear', reason: 'The helper is not readable.', remains: 'Not a word for a comment.' } };
  const r = sinceReview([finding('F-1'), finding('F-2'), finding('F-3')], { carried: ['F-1', 'F-3'], checks });
  // What comments are planned from: what is left and the check's reason stand for the finding's own text, of which a
  // part is done; its counterevidence and its suggestion go, since nothing says whether they still hold.
  const [partly, open, unclear] = publishableFindings(r);
  assert.deepEqual(partly, { ...body('F-1'), id: 'F-1', shard: '1/1 pass 1', summary: 'close() still drops the guard.', evidence: 'The guard is back in open(), not in close().', counterevidence: '', suggestion: '' });
  assert.deepEqual([open, unclear].map(({ shard, ...rest }) => rest), [{ ...body('F-2'), id: 'F-2' }, { ...body('F-3'), id: 'F-3' }], 'Every other finding keeps its text.');
  // So do the planner's input and the row of the PR summary, which take the finding from there; the record keeps it as it was reported.
  assert.deepEqual(commentFindings(r)[0], partly);
  const { summary } = assemblePlan(r, []);
  assert.match(summary.content, /close\(\) still drops the guard\./);
  assert.doesNotMatch(summary.content, /Defect F-1/);
  assert.equal(r.final.dispositions[0].finding.summary, 'Defect F-1');
  // A person's level stands with it as with any finding, and a row without what is left keeps its own text.
  assert.deepEqual(commentFindings({ ...r, adjustments: { excluded: [], severity: { 'F-1': 'low' }, changes: [] } })[0], { ...partly, severity: 'low' });
  const bare = sinceReview([finding('F-1')], { carried: ['F-1'], checks: { 'F-1': { state: 'partly', remains: ' ' } } });
  assert.equal(publishableFindings(bare)[0].summary, 'Defect F-1');
});

test('a review hands on the rows it was given and the rows of its own ledger that say an inline comment is on the PR', () => {
  const ledger = new Map([
    ['s', { kind: 'summary', state: 'POSTED', threadId: 1 }],
    ['a', { kind: 'inline', findingId: 'F-1', state: 'POSTED', threadId: 2 }],
    ['b', { kind: 'inline', findingId: 'F-2', findingIds: ['F-2', 'F-3'], state: 'VERIFIED', threadId: 3 }],
    ['c', { kind: 'inline', findingId: 'F-4', state: 'UNVERIFIED', threadId: 4 }],
    ['d', { kind: 'inline', findingId: 'F-5', state: 'ALREADY_PRESENT', threadId: 5 }],
    // A comment for whose finding the row has no name is on the PR all the same.
    ['e', { kind: 'inline', state: 'POSTED', threadId: 6 }],
    // Not on the PR by the record, or without the thread that would say where.
    ['f', { kind: 'inline', findingId: 'F-6', state: 'DELETED', threadId: 7 }],
    ['g', { kind: 'inline', findingId: 'F-7', state: 'UNCERTAIN', threadId: 8 }],
    ['h', { kind: 'inline', findingId: 'F-8', state: 'FAILED', threadId: 9 }],
    ['i', { kind: 'inline', findingId: 'F-9', state: 'CHANGED', threadId: 10 }],
    ['j', { kind: 'inline', findingId: 'F-10', state: 'SENDING', threadId: 11 }],
    ['k', { kind: 'inline', findingId: 'F-11', state: 'POSTED' }],
    ['l', { kind: 'inline', findingId: 'F-12', state: 'POSTED', threadId: '12' }],
    ['', { kind: 'inline', findingId: 'F-13', state: 'POSTED', threadId: 13 }],
    ['m', null],
  ]);
  const own = [given('a', 2, 'F-1'), given('b', 3, 'F-2', 'F-3'), given('c', 4, 'F-4'), given('d', 5, 'F-5'), given('e', 6)];
  // Every review hands its own rows on; it was given none unless it was made with --since.
  assert.deepEqual([givenRows({ ...review(), publication: ledger }), postedRows({ ...review(), publication: ledger })], [[], own]);
  assert.deepEqual(postedRows(review()), [], 'A review that was never published has no row.');
  assert.deepEqual(postedRows({ ...review(), publication: Object.fromEntries(ledger) }), [], 'A ledger is a Map.');
  // A review made with --since was given rows: those that are a marker, a thread and a list of names, each with
  // the names that are names. It hands them on before its own.
  const rows = [given('x', 21, 'F-1'), given('y', 22, 'F-2', '', 7, 'F-3'), given('', 23, 'F-1'), given(7, 23, 'F-1'), given('z', '24', 'F-1'), given('z', 2.5, 'F-1'),
    { marker: 'z', thread: 25, findings: 'F-1' }, { marker: 'z', thread: 25 }, null, 'row', given('w', 26)];
  const since = sinceReview([finding('F-1')], { carried: ['F-1'], since: { comments: rows } });
  const valid = [given('x', 21, 'F-1'), given('y', 22, 'F-2', 'F-3'), given('w', 26)];
  assert.deepEqual(givenRows(since), valid);
  assert.deepEqual(postedRows(since), valid);
  assert.deepEqual(postedRows({ ...since, publication: ledger }), [...valid, ...own]);
  assert.deepEqual(since.method.since.comments, rows, 'The record is read, never changed.');
  for (const comments of [undefined, null, 'x', {}, 7]) assert.deepEqual(givenRows(sinceReview([finding('F-1')], { since: { comments } })), [], JSON.stringify(comments) ?? 'undefined');
  // Rows in the record of a review that was not made with --since are none of its own.
  assert.deepEqual(givenRows({ ...since, method: { ...since.method, version: 1 } }), []);
});

test('the comments of a --since review are planned around the rows it was given whose marker the PR has in the row\'s thread', () => {
  const rows = [given(nth(0), 11, 'F-1'), given(nth(1), 12, 'F-2'), given(nth(2), 13, 'F-9'), given(nth(3), 14, 'F-1', 'F-3'), given(nth(4), 9, 'F-3'), given(nth(5), 15)];
  const r = sinceReview([finding('F-1'), finding('F-2'), finding('F-3'), finding('F-4')], { carried: ['F-1', 'F-2', 'F-3'], since: { comments: rows } });
  const cover = (present, review = r) => { const { threads, markers } = postedCover(review, present); return [[...threads], [...markers]]; };
  const all = new Map(rows.map(entry => [entry.marker, entry.thread]));
  // Every row's comment is where the row says: each finding a row names is covered, by the lowest of its threads,
  // also a finding that is none of this review's any more (F-9); and no comment of the plan may take any of the
  // markers, also that of a row that names no finding.
  assert.deepEqual(cover(all), [[['F-1', 11], ['F-2', 12], ['F-9', 13], ['F-3', 9]], rows.map(entry => entry.marker)]);
  // A marker that is not on the PR any more (its thread was deleted, or its comment lost the marker): the row says
  // nothing. F-1 is still covered by the other comment that names it.
  const without = (...markers) => new Map([...all].filter(([marker]) => !markers.includes(marker)));
  assert.deepEqual(cover(without(nth(0))), [[['F-2', 12], ['F-9', 13], ['F-1', 14], ['F-3', 9]], rows.slice(1).map(entry => entry.marker)]);
  assert.deepEqual(cover(without(nth(0), nth(3), nth(4))), [[['F-2', 12], ['F-9', 13]], [nth(1), nth(2), nth(5)]]);
  // A marker that the PR has in another thread than the row's (a quote of AZPR's comment opened that thread, say)
  // is not the comment the row knows: the thread of the row is what the record says, and nothing else is taken for it.
  assert.deepEqual(cover(new Map([...all, [nth(1), 99]])), [[['F-1', 11], ['F-9', 13], ['F-3', 9]], rows.filter(entry => entry.marker !== nth(1)).map(entry => entry.marker)]);
  // The thread of a row that is on the PR under another marker says nothing either.
  assert.deepEqual(cover(new Map([[nth(6), 11], [nth(7), 12]])), [[], []]);
  // Without the PR's threads nothing is known to be there.
  for (const present of [null, undefined, Object.fromEntries(all), [...all]]) assert.deepEqual(cover(present), [[], []]);
  // The review's own ledger is not asked: what it posted itself is found by its marker, as for any review.
  const posted = { ...r, publication: new Map([[nth(6), { kind: 'inline', findingId: 'F-4', state: 'VERIFIED', threadId: 20 }]]) };
  assert.deepEqual(cover(new Map([...all, [nth(6), 20]]), posted), cover(all));
  assert.deepEqual(cover(new Map([[nth(6), 20]]), posted), [[], []]);
  // Only a review made with --since plans around rows: the same record as version 1 does not, nor another review
  // that posted comments itself.
  assert.deepEqual(cover(all, { ...r, method: { ...r.method, version: 1 } }), [[], []]);
  assert.deepEqual(cover(new Map([[nth(0), 2]]), { ...review(), publication: new Map([[nth(0), { kind: 'inline', findingId: 'F-1', state: 'POSTED', threadId: 2 }]]) }), [[], []]);
});

test('a comment that would take the marker of a comment the PR shows takes the first free one, and every other comment keeps the marker it has in any plan', () => {
  const r = sinceReview([finding('F-1'), finding('F-2'), finding('F-3'), finding('F-4')], { carried: ['F-1', 'F-2'] });
  const on = id => comment({ findingId: id, body: `🔴 high: Defect ${id}\n\nBody.` });
  const plan = (comments, reserved) => assemblePlan(r, [{ comments, skipped: [] }], reserved ? { reserved: new Set(reserved) } : undefined);
  const markers = (comments, reserved) => plan(comments, reserved).comments.map(c => c.marker);
  // Comments on one quoted line count from 0 in the plan's order.
  assert.deepEqual(markers([on('F-3'), on('F-2')]), [nth(0), nth(1)]);
  // The earlier review planned three comments on this line: F-1 took 0 and was posted; F-2 took 1 and was held back,
  // so it was never posted; a third took 2 and was posted, and its finding is retired while its comment is still
  // on the PR. The rows say that 0 and 2 are on the PR. This plan holds a new finding and then F-2. The new one
  // would take 0: it takes the first ordinal that is neither on the PR nor another comment's of this plan, which is
  // 3, and F-2 keeps 1. Occupied: 0 and 2 by the rows, 1 by F-2, 3 by the new finding.
  assert.deepEqual(markers([on('F-3'), on('F-2')], [nth(0), nth(2)]), [nth(3), nth(1)]);
  // The earlier review posted two comments on this line. The first is on the PR; the second was deleted there, so no
  // row says it is on the PR. A new finding and then the second: the new one takes 2, and the second keeps 1, the
  // marker under which a publication knows that its comment was created once. Occupied: 0 by the row, 1, 2.
  assert.deepEqual(markers([on('F-3'), on('F-2')], [nth(0)]), [nth(2), nth(1)]);
  // Several comments that give way do so in the plan's order, around one that keeps its place.
  assert.deepEqual(markers([on('F-3'), on('F-2'), on('F-4')], [nth(0), nth(1)]), [nth(3), nth(4), nth(2)]);
  assert.deepEqual(markers([on('F-3'), on('F-2'), on('F-4')], [nth(1)]), [nth(0), nth(3), nth(2)]);
  assert.deepEqual(markers([on('F-3'), on('F-2'), on('F-4')], [nth(2), nth(3), nth(4)]), [nth(0), nth(1), nth(5)]);
  // Where no comment of the plan would take a marker of the rows, the plan is the one any review gets: marker for
  // marker and text for text, and so its summary.
  const elsewhere = comment({ findingId: 'F-4', startLine: 4, endLine: 4, anchor: 'line four', body: '🔴 high: Other\n\nBody.' });
  for (const reserved of [[], [nth(2)], [nth(7), inlineMarker(r.target, elsewhere, 1)]]) {
    assert.deepEqual(plan([on('F-3'), elsewhere, on('F-2')], reserved), plan([on('F-3'), elsewhere, on('F-2')]), `${reserved.length} marker(s) that no comment takes`);
  }
  // A comment's text ends with the marker it has, and the summary is known by the markers of the plan as it is.
  const moved = plan([on('F-3'), on('F-2')], [nth(0), nth(2)]);
  assert.deepEqual(moved.comments.map(c => c.content), [on('F-3'), on('F-2')].map((c, index) => `${c.body}\n\n---\n${r.attribution}\n\n${[nth(3), nth(1)][index]}`));
  assert.equal(moved.summary.marker, summaryMarker(r.target, head, [nth(3), nth(1)]));
  assert.notEqual(moved.summary.marker, plan([on('F-3'), on('F-2')]).summary.marker);
  // Comments on other lines count by themselves: a marker of this line moves none of them, and theirs none here.
  assert.deepEqual(markers([on('F-3'), elsewhere, on('F-2')], [nth(0)]), [nth(2), inlineMarker(r.target, elsewhere, 0), nth(1)]);
  assert.deepEqual(markers([on('F-3'), elsewhere, on('F-2')], [inlineMarker(r.target, elsewhere, 0)]), [nth(0), inlineMarker(r.target, elsewhere, 1), nth(1)]);
  // The quoted text counts as a marker is made of it: without its indentation and its runs of blanks.
  const indented = comment({ findingId: 'F-2', anchor: '  const   value = load();', body: '🔴 high: Held\n\nBody.' });
  assert.deepEqual(markers([on('F-3'), indented], [nth(0)]), [nth(2), nth(1)]);
  // A comment for several places is a comment of its own kind: it gives way to a row of its own marker, and neither
  // it nor a comment for one place on the same lines is moved by a marker of the other kind.
  const shared = { ...on('F-1'), otherPlaces: [{ findingId: 'F-2', place: '/src/b.ts:2' }] }, again = { ...shared, findingId: 'F-3', body: '🔴 high: Again\n\nBody.' };
  const sharedAt = n => sharedMarker(r.target, shared, n);
  assert.deepEqual(markers([shared, on('F-3'), again]), [sharedAt(0), nth(0), sharedAt(1)]);
  assert.deepEqual(markers([shared, on('F-3'), again], [sharedAt(0)]), [sharedAt(2), nth(0), sharedAt(1)]);
  assert.deepEqual(markers([shared, on('F-3'), again], [sharedAt(0), sharedAt(2)]), [sharedAt(3), nth(0), sharedAt(1)]);
  assert.deepEqual(markers([shared, on('F-3'), again], [nth(0)]), [sharedAt(0), nth(1), sharedAt(1)]);
  // Other places make another comment, which counts by itself; the marker of the quoted lines stays what it is.
  const other = { ...shared, findingId: 'F-4', otherPlaces: [{ findingId: 'F-3', place: '/src/b.ts:3' }] };
  assert.deepEqual(markers([shared, other], [sharedAt(0)]), [sharedAt(1), sharedMarker(r.target, other, 0)]);
  const given = plan([shared], [sharedAt(0)]).comments[0];
  assert.deepEqual([given.linesMarker, given.content.endsWith(`\n\n${linesMarker(r.target, shared)}\n\n${sharedAt(1)}`)], [linesMarker(r.target, shared), true]);
});

test('the summary of a --since review names the commit of the earlier review and the findings reported new since', () => {
  const findings = [finding('F-1'), finding('F-2'), finding('F-3', 'low'), finding('F-4')];
  const r = sinceReview(findings, { carried: ['F-1', 'F-3'] });
  const summary = (review, pages = [page()]) => assemblePlan(review, pages).summary;
  // A paragraph of its own, after the reviewed commit and before the details: the findings this review did not carry.
  const noted = summary(r, [page({ summaryDetails: '### Details' })]);
  assert.ok(noted.content.endsWith(`\n\nReviewed source commit: \`${head.slice(0, 12)}\`\n\nReported new since the review of \`cccccccccccc\`: F-2, F-4\n\n### Details\n\n${noted.marker}`), noted.content);
  // The index lists every finding the review holds, the carried ones among them.
  for (const id of ['F-1', 'F-2', 'F-3', 'F-4']) assert.ok(noted.content.includes(id), id);
  // The same record without what it builds on has the same summary but for that paragraph, under the same marker.
  const plain = { ...r, method: { ...r.method, version: 1 } };
  assert.equal(summary(plain).content, summary(r).content.replace('\n\nReported new since the review of `cccccccccccc`: F-2, F-4', ''));
  assert.equal(summary(plain).marker, summary(r).marker);
  // Nothing new: every finding is carried.
  const none = sinceReview(findings, { carried: ['F-1', 'F-2', 'F-3', 'F-4'] });
  assert.ok(summary(none).content.endsWith(`\`\n\nNothing was reported new since the review of \`cccccccccccc\`.\n\n${summary(none).marker}`), summary(none).content);
  // The findings are those a person left: a new finding that was excluded is not named, and a level changes nothing.
  assert.match(summary({ ...r, adjustments: { excluded: ['F-2'], severity: { 'F-4': 'low' } } }).content, /\n\nReported new since the review of `cccccccccccc`: F-4\n\n/);
  // With every new finding excluded, the review still reported them: the paragraph says of the list alone that it
  // holds none, and never that nothing was reported new.
  const left = { ...r, adjustments: { excluded: ['F-2', 'F-4'], severity: {} } };
  assert.match(summary(left).content, /\n\nNone of the findings listed here was reported new since the review of `cccccccccccc`\.\n\n/);
  assert.doesNotMatch(summary(left).content, /Nothing was reported new/);
  // An exclusion of carried findings alone changes nothing in a review that reported none.
  assert.match(summary({ ...none, adjustments: { excluded: ['F-1'], severity: {} } }).content, /\n\nNothing was reported new since the review of `cccccccccccc`\.\n\n/);
  // In the review's language.
  for (const [language, some, nothing, listed] of [['zh-TW', '自 `cccccccccccc` 的審查之後新回報：F-2、F-4', '自 `cccccccccccc` 的審查之後沒有新回報的發現。', '此處列出的發現均非自 `cccccccccccc` 的審查之後新回報。'],
    ['zh-Hant-HK', '自 `cccccccccccc` 的審查之後新回報：F-2、F-4', '自 `cccccccccccc` 的審查之後沒有新回報的發現。', '此處列出的發現均非自 `cccccccccccc` 的審查之後新回報。'],
    ['zh-CN', '自 `cccccccccccc` 的审查之后新报告：F-2、F-4', '自 `cccccccccccc` 的审查之后没有新报告的发现。', '此处列出的发现均非自 `cccccccccccc` 的审查之后新报告。']]) {
    assert.ok(summary({ ...r, outputLanguage: language }).content.includes(`\n\n${some}\n\n`), language);
    assert.ok(summary({ ...none, outputLanguage: language }).content.includes(`\n\n${nothing}\n\n`), language);
    assert.ok(summary({ ...left, outputLanguage: language }).content.includes(`\n\n${listed}\n\n`), language);
  }
  // The terminal panel shows such a summary through the decoder of every summary: the cells of the index become
  // literal text, the marker line is left out, and the paragraph stays as it was written.
  const marked = sinceReview([finding('F-1'), finding('F-2', 'high', { summary: 'The `retry_count` | is *lost*' })], { carried: ['F-1'] });
  for (const [language, paragraph] of [['en', 'Reported new since the review of `cccccccccccc`: F-2'], ['zh-TW', '自 `cccccccccccc` 的審查之後新回報：F-2'], ['zh-CN', '自 `cccccccccccc` 的审查之后新报告：F-2']]) {
    const written = summary({ ...marked, outputLanguage: language }), read = readable(written.content);
    assert.ok(written.content.includes('| F-2 — The &#96;retry&#95;count&#96; &#124; is &#42;lost&#42; |') && written.content.endsWith(`\n\n${paragraph}\n\n${written.marker}`), written.content);
    assert.ok(read.includes('| F-2 — The \\`retry\\_count\\` \\| is \\*lost\\* |') && read.endsWith(`\n\n${paragraph}\n`), read);
    assert.doesNotMatch(read, /azpr-comment|&#/, language);
  }
  // A version-3 record that does not name the earlier review and its commit, each by its form, is no review of a
  // known kind: nothing is said of what it builds on, and nothing of it becomes a comment.
  for (const [name, value] of [['commit', undefined], ['commit', 'cccccccccccc'], ['commit', `${EARLIER}0`], ['commit', EARLIER.toUpperCase()], ['commit', 7], ['commit', [EARLIER]],
    ['review', undefined], ['review', 12345678], ['review', '1234ABCD'], ['review', '1234abcde'], ['review', ['1234abcd']]]) {
    const odd = sinceReview(findings, { carried: ['F-1', 'F-3'], since: { [name]: value } });
    assert.deepEqual([reviewMethod(odd), sinceOf(odd), publishableFindings(odd), commentFindings(odd)], [null, null, [], []], `${name}: ${String(value)}`);
    assert.deepEqual([givenRows({ ...odd, method: { ...odd.method, since: { ...odd.method.since, comments: [given(nth(0), 4, 'F-1')] } } }), retiredReferences(odd), automaticPublicationNothingNew(odd)], [[], [], '']);
  }
});

test('automatic publication of a --since review has nothing new where no finding was reported new and no inline comment is planned', () => {
  const findings = [finding('F-1'), finding('F-2')];
  const skipped = findings.map(f => ({ findingId: f.id, cause: 'existing-thread', threadId: 4, reason: 'On the PR.' }));
  const planned = (review, pages = [page({ skipped })]) => ({ ...review, plan: assemblePlan(review, pages) });
  const carried = sinceReview(findings, { carried: ['F-1', 'F-2'] });
  const reason = 'no finding was reported new since review 1234abcd of cccccccccccc, and the plan holds no inline comment';
  assert.equal(automaticPublicationNothingNew(planned(carried)), reason);
  // A comment to post, or a finding that was reported new, is something new.
  assert.equal(automaticPublicationNothingNew(planned(carried, [page({ comments: [comment()], skipped: skipped.slice(1) })])), '');
  const fresh = sinceReview(findings, { carried: ['F-1'] });
  assert.equal(automaticPublicationNothingNew(planned(fresh)), '');
  // A new finding that a person excluded is not listed, so it is nothing new on the PR.
  assert.equal(automaticPublicationNothingNew(planned({ ...fresh, adjustments: { excluded: ['F-2'], severity: {} } })), reason);
  // A review without findings that carried none either.
  assert.equal(automaticPublicationNothingNew(planned(sinceReview([]), [page()])), reason);
  // Any other review is asked nothing here, whatever its plan.
  assert.equal(automaticPublicationNothingNew(planned(review(findings))), '');
  assert.equal(automaticPublicationNothingNew(planned({ ...carried, method: { ...carried.method, version: 1 } })), '');
});

test('text that names a finding an earlier review held and this one does not gets a correction turn, then is dropped, and holds a preview', () => {
  const retired = [{ id: 'F-7', review: '1234abcd', status: 'REPORTED', reason: 'changed', severity: 'high', location: '/src/a.ts:9', summary: 'Gone.' },
    { id: 'F-8', review: '0000abcd', status: 'MERGED', reason: 'merged', into: 'F-7' }, { id: '', review: '1234abcd' }, { review: '1234abcd' }, null];
  const r = sinceReview([finding('F-1'), finding('F-2')], { carried: ['F-1'], since: { retired } });
  const assigned = [finding('F-2')];
  const text = answer([comment({ findingId: 'F-2', body: '🔴 high: Value is lost\n\nThe same cause as F-7.' })], [],
    { summary: 'Fixes F-7 and F-8.', summaryDetails: '### Additional finding details\n\nF-8 mattered too.' });
  const first = evaluatePlanPage(text, { review: r, assigned });
  assert.deepEqual(first.issues, ['comment for F-2: body names F-7, which is no finding of this review any more; leave it out.',
    'summary names F-7, F-8, which are no findings of this review any more; leave them out.',
    'summaryDetails names F-8, which is no finding of this review any more; leave it out.']);
  const two = evaluatePlanPage(answer([comment({ findingId: 'F-2', body: '🔴 high: Value is lost\n\nLike F-8 and F-7.' })]), { review: r, assigned });
  assert.deepEqual(two.issues, ['comment for F-2: body names F-8, F-7, which are no findings of this review any more; leave them out.']);
  const last = evaluatePlanPage(text, { review: r, assigned, final: true });
  assert.deepEqual([last.issues, last.result.comments, last.result.summary, last.result.summaryDetails], [[], [], undefined, '']);
  assert.match(last.result.skipped[0].reason, /body names F-7, which is no finding of this review any more/);
  assert.deepEqual(last.corrections.filter(c => /retired/.test(c.action)), [{ action: 'drop-summary-note-naming-retired', findingIds: ['F-7', 'F-8'] }, { action: 'drop-summary-details-naming-retired', findingIds: ['F-8'] }]);
  // A finding the review holds is named as always; the same text for a review that retired nothing, or for the
  // same record as version 1, is accepted as it is.
  assert.deepEqual(evaluatePlanPage(answer([comment({ findingId: 'F-2', body: '🔴 high: Value is lost\n\nThe same cause as F-1.' })]), { review: r, assigned }).issues, []);
  assert.deepEqual(evaluatePlanPage(text, { review: sinceReview([finding('F-1'), finding('F-2')], { carried: ['F-1'] }), assigned }).issues, []);
  assert.deepEqual(evaluatePlanPage(text, { review: { ...r, method: { ...r.method, version: 1 } }, assigned }).issues, []);
  // What the runtime renders itself can name one too, and no planner turn changes that: such a preview is held.
  const cross = sinceReview([finding('F-1'), finding('F-2', 'low', { summary: 'Still open after the F-7 guard went' })], { carried: ['F-1', 'F-2'], since: { retired } });
  cross.plan = assemblePlan(cross, [page()]);
  assert.deepEqual(retiredReferences(cross), ['the PR summary names F-7 (in the summary row of F-2)']);
  assert.deepEqual(excludedReferences(cross), [], 'A retired finding is not an excluded one.');
  const naming = { kind: 'inline', findingId: 'F-2', path: '/src/a.ts', startLine: 2, marker: 'm', content: 'As F-8 said.' };
  r.plan = assemblePlan(r, [page()]);
  assert.deepEqual(retiredReferences(r), []);
  assert.deepEqual(retiredReferences({ ...r, plan: { ...r.plan, comments: [naming] } }), ['the comment of F-2 at /src/a.ts:2 names F-8']);
  // The summary's index is read as the PR shows it. A name that holds a retired ID after an underscore, in a
  // finding's summary or in its path, is written there with a reference in place of the underscore, and names no
  // finding: such a preview is not held (a retired ID cannot be taken back, so it would be held for good), and
  // neither is one of a review whose excluded finding has that ID.
  const names = [finding('F-1', 'high', { summary: 'Log check_F-7 on timeout' }), finding('F-2', 'low', { location: 'head:/src/check_F-7.js:3', summary: 'A list [of_F-8] & more' })];
  const named = sinceReview(names, { carried: ['F-1', 'F-2'], since: { retired } });
  named.plan = assemblePlan(named, [page()]);
  assert.ok(named.plan.summary.content.includes('| F-1 — Log check&#95;F-7 on timeout |') && named.plan.summary.content.includes('/src/check&#95;F-7.js:3 |')
    && named.plan.summary.content.includes('A list &#91;of&#95;F-8&#93; &#38; more'), named.plan.summary.content);
  assert.deepEqual(retiredReferences(named), []);
  assert.deepEqual(excludedReferences({ ...named, adjustments: { excluded: ['F-7', 'F-8'], severity: {} } }), []);
  // A reference is one all the same: in a cell, also where the cell's own text held what reads like a reference to
  // a character (it is written with its ampersand escaped, and read back as that text); and in every line of the
  // summary that is no row of the index, which is read as it is written.
  for (const [summary, found] of [['Once F-7 went, [F-8] too', ['F-7', 'F-8']], ['Since F-7', ['F-7']], ['See x&#95;F-7', ['F-7']], ['Like _F-8_', ['F-8']], ['As x&#38;#95;F-8 says', ['F-8']]]) {
    const cell = sinceReview([finding('F-1', 'high', { summary })], { carried: ['F-1'], since: { retired } });
    cell.plan = assemblePlan(cell, [page()]);
    assert.deepEqual(retiredReferences(cell), [`the PR summary names ${found.join(', ')} (in the summary row of F-1)`], summary);
    assert.deepEqual(excludedReferences({ ...cell, adjustments: { excluded: found, severity: {} } }), retiredReferences(cell), summary);
  }
  for (const other of ['A note of check&#95;F-7.', '| Part | Note |\n| --- | --- |\n| a | check&#95;F-7 |', '| Severity | Summary | Location |\n\n| --- | --- | --- |\n| a | b | check&#95;F-7 |']) {
    const noted = { ...named, plan: { ...named.plan, summary: { ...named.plan.summary, content: named.plan.summary.content.replace('\n\nReviewed source commit', `\n\n${other}\n\nReviewed source commit`) } } };
    assert.ok(noted.plan.summary.content.includes(`\n\n${other}\n\nReviewed`), other);
    assert.deepEqual(retiredReferences(noted), ['the PR summary names F-7'], other);
  }
  // A comment's text is a planner's own: it is read as it is written, also where it holds a table of the index's form.
  const table = { ...naming, content: 'See:\n\n| Severity | Summary | Location |\n| --- | --- | --- |\n| high | b | check&#95;F-7 |' };
  assert.deepEqual(retiredReferences({ ...named, plan: { ...named.plan, comments: [table] } }), ['the comment of F-2 at /src/a.ts:2 names F-7']);
  // Nothing without a preview, without retired findings, or for a review that was not made with --since.
  assert.deepEqual(retiredReferences({ ...cross, plan: null }), []);
  assert.deepEqual(retiredReferences({ ...cross, method: { ...cross.method, since: { ...cross.method.since, retired: 'F-7' } } }), []);
  assert.deepEqual(retiredReferences({ ...cross, method: { ...cross.method, version: 1 } }), []);
});

test('the adjustments a --since review took over with its findings are a person\'s, and no command\'s on this review until one changes them', () => {
  const r = sinceReview([finding('F-1'), finding('F-2')], { carried: ['F-1', 'F-2'] });
  assert.deepEqual([everAdjusted(r), adjustedByCommand(r), describeAdjustments(r)], [false, false, '']);
  // As the runtime puts them on the new review: the lists, the review they were made on, and no change of its own.
  const taken = { ...r, adjustments: { excluded: ['F-1'], severity: { 'F-2': 'low' }, carried: '1234abcd', changes: [] } };
  assert.deepEqual([everAdjusted(taken), hasAdjustments(taken), adjustedByCommand(taken)], [true, true, false]);
  assert.equal(describeAdjustments(taken), 'Adjustments carried from review 1234abcd (not stated on the PR):\n- Excluded from publication: F-1\n- F-2: severity high → low');
  assert.deepEqual(commentFindings(taken).map(f => [f.id, f.severity]), [['F-2', 'low']]);
  // A command that changed them leaves its change and no name of the earlier review; so does one that reset them.
  const changed = { ...r, adjustments: { excluded: ['F-2'], severity: {}, changes: [{ at: 'x', excluded: ['F-2'], severity: {} }] } };
  assert.deepEqual([everAdjusted(changed), adjustedByCommand(changed)], [true, true]);
  assert.equal(describeAdjustments(changed), 'Adjusted by a person after the preview (not stated on the PR):\n- Excluded from publication: F-2');
  assert.equal(adjustedByCommand({ ...r, adjustments: { excluded: [], severity: {}, changes: [{ at: 'x', excluded: [], severity: {} }] } }), true);
  // Adjustments that name the earlier review and a change of this one are a command's; so are those that name none.
  assert.equal(adjustedByCommand({ ...taken, adjustments: { ...taken.adjustments, changes: [{ at: 'x', excluded: ['F-1'], severity: {} }] } }), true);
  assert.equal(adjustedByCommand({ ...taken, adjustments: { ...taken.adjustments, carried: '' } }), true);
  assert.equal(adjustedByCommand({ ...taken, adjustments: { excluded: ['F-1'], severity: {}, carried: '1234abcd' } }), true, 'A record without its list of changes is not the runtime\'s.');
});


test('the correction turn of a planning page lists each problem of the page on a line of its own', () => {
  const r = review([finding('F-1'), finding('F-2')]);
  const { issues } = evaluatePlanPage(answer([comment({ path: '/not/changed.ts' })]), { review: r, assigned: publishableFindings(r) });
  assert.ok(issues.some(issue => /F-1: path .* is not a changed file/.test(issue)) && issues.some(issue => /missing: F-2\.$/.test(issue)), issues.join('\n'));
  assert.deepEqual(planRepairPrompt(issues).split('\n').filter(line => line.startsWith('- ')), issues.map(issue => `- ${issue}`), 'The planner is told every problem.');
});

test('a location that the planner writes for another place is never used: the finding\'s own stands', () => {
  const r = repeated();
  const invented = combined(['F-1', 'F-2', 'F-3'], { otherPlaces: [{ findingId: 'F-2', place: '/src/invented.ts:99' }] });
  const page = evaluatePlanPage(answer([invented]), { review: r, assigned: publishableFindings(r), repeats: [['F-1', 'F-2', 'F-3']], sources: shown }).result;
  assert.deepEqual(page.comments.map(c => c.otherPlaces), [[{ findingId: 'F-2', place: '/src/b.ts:2-3' }, { findingId: 'F-3', place: '/src/a.ts:4' }]], 'Each other place is the location of its finding.');
  assert.doesNotMatch(assemblePlan(r, [page]).comments[0].content, /invented/);
});


// Why automatic publication leaves a comment with this text to a person: [] where it posts it.
const heldBack = text => automaticPublicationProblems(assemblePlan(review([finding('F-1')]), [{ comments: [comment({ body: `🔴 high: Issue\n\n${text}` })], skipped: [] }]))
  .map(problem => problem.reason.replace('the comment for F-1 (/src/a.ts:2) contains ', ''));

test('automatic publication leaves every tag that embeds content or runs a script to a person, also one without an attribute', () => {
  for (const tag of ['img', 'image', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'video', 'audio', 'source', 'track', 'picture', 'svg', 'script', 'style', 'link', 'meta', 'base', 'portal']) {
    assert.deepEqual(heldBack(`Text <${tag}> here.`), ['HTML that embeds content or runs a script'], `<${tag}>`);
  }
});

test('automatic publication leaves every attribute that loads content or runs a script to a person, on any tag', () => {
  for (const attribute of ['onclick', 'src', 'srcset', 'style', 'background', 'poster', 'xlink:href']) {
    assert.deepEqual(heldBack(`Text <p ${attribute}="y"> here.`), ['HTML that embeds content or runs a script'], attribute);
  }
  assert.deepEqual(heldBack('Text <p title="y"> here.'), [], 'The tag alone holds nothing back.');
});

test('automatic publication leaves a data: link to a person whatever its media type', () => {
  for (const type of ['text/html', 'image/svg+xml', 'application/xhtml+xml', 'font/woff', 'audio/wav']) {
    assert.deepEqual(heldBack(`[x](data:${type},a)`), ['a script, data or local-file link'], type);
  }
});

test('an adjustment of one place of a comment for several places leaves its other places as they are', () => {
  const r = repeated();
  r.plan = assemblePlan(r, [evaluatePlanPage(answer([combined(['F-1', 'F-2', 'F-3'])]), { review: r, assigned: publishableFindings(r), repeats: [['F-1', 'F-2', 'F-3']], sources: shown }).result]);
  assert.deepEqual(r.plan.comments.map(c => c.findingIds), [['F-1', 'F-2', 'F-3']]);
  assert.deepEqual(resolveAdjustments(r, { exclude: ['F-2'] }).next, { excluded: ['F-2'], severity: {} }, 'Only the place that was named is excluded.');
  assert.deepEqual(resolveAdjustments(r, { severity: { 'F-2': 'high' } }).next, { excluded: [], severity: { 'F-2': 'high' } }, 'Only the place that was named has another level.');
});

test('findings whose lines overlap in part, or lie within another\'s, are no different places', () => {
  const at = (first, second) => repeatProblems([finding('F-1', 'high', { location: `head:/src/a.ts:${first}` }), finding('F-2', 'high', { location: `head:/src/a.ts:${second}` })]);
  for (const [first, second] of [['2-6', '4-9'], ['4-9', '2-6'], ['2-9', '4-5'], ['4', '2-9'], ['2-4', '4-6']]) {
    assert.deepEqual(at(first, second), ['F-1 and F-2 are on the same lines, which is not another place'], `${first} and ${second}`);
  }
  assert.deepEqual(at('2-4', '5-6'), [], 'Lines next to each other are two places.');
});

test('a comment for several places is refused where its quote ends after the last line the page says the file has', () => {
  // The text on record holds a fourth line of /src/b.ts, so the quote is found; the page's file has three.
  const r = repeated();
  r.toolText = [twoFiles[0], { ...twoFiles[1], output: 'first\nsecond\nthird\nfourth\n' }];
  const page = answer([combined(['F-1', 'F-2'], { path: '/src/b.ts', startLine: 3, endLine: 4, anchor: 'third\nfourth' }), third]);
  const planned = sources => evaluatePlanPage(page, { review: r, assigned: publishableFindings(r), repeats: [['F-1', 'F-2']], sources });
  assert.match(planned(shown).issues.join('\n'), /the anchor \(lines 3-4\) reaches past the end of \/src\/b\.ts, which has 3 line\(s\); quote lines the file has/);
  assert.deepEqual(planned([shown[0], { ...shown[1], lastLine: 4, totalLines: 4 }]).issues, [], 'Where the file has the line, the same comment stands.');
});

test('whether findings are one defect is the planner\'s judgment: findings that share no word are combined as it says', () => {
  const r = review([finding('F-1', 'medium', { summary: 'Null dereference', evidence: 'load() returns nothing', counterevidence: 'none seen', suggestion: 'Check value first' }),
    finding('F-2', 'medium', { location: 'head:/src/b.ts:2-3', summary: 'Crash on empty input', evidence: 'second line throws', counterevidence: 'callers unguarded', suggestion: 'Return early' })], twoFiles);
  const { result, issues } = evaluatePlanPage(answer([combined(['F-1', 'F-2'])]), { review: r, assigned: publishableFindings(r), repeats: [['F-1', 'F-2']], sources: shown });
  assert.deepEqual(issues, [], 'The runtime compares no text of the findings.');
  assert.deepEqual(result.comments.map(c => c.findingIds), [['F-1', 'F-2']]);
});

test('separate comments of one listed group stay separate also where their texts are the same', () => {
  const r = repeated(), body = '🟡 medium: Value is lost\n\nBody.';
  const { result, issues } = evaluatePlanPage(answer([comment({ severity: 'medium', body }),
    comment({ findingId: 'F-2', severity: 'medium', path: '/src/b.ts', startLine: 2, endLine: 2, anchor: 'second', body }), { ...third, body }]),
  { review: r, assigned: publishableFindings(r), repeats: [['F-1', 'F-2', 'F-3']], sources: shown });
  assert.deepEqual(issues, []);
  assert.deepEqual(result.comments.map(c => [c.findingId, c.findingIds, c.otherPlaces]), [['F-1', undefined, undefined], ['F-2', undefined, undefined], ['F-3', undefined, undefined]], 'The runtime combines nothing by itself.');
});

test('the word of a review\'s preview and adjustments is the same in another process: it is made of nothing but the review\'s record', () => {
  const record = { ...review([finding('F-1'), finding('R-2', 'medium')]), plan: { summary: null, comments: [], skipped: [] }, planCreatedAt: '2026-11-19T01:02:03.004Z',
    adjustments: { excluded: ['F-1'], severity: { 'R-2': 'low' } } };
  const source = new URL('../src/comments.mjs', import.meta.url).href;
  const code = `import { commentToken } from ${JSON.stringify(source)}; process.stdout.write(commentToken(${JSON.stringify(record)}));`;
  // Another process, started later, in another directory and with nothing of this one's environment.
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', cwd: tmpdir(), env: {} });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, commentToken(record), 'the word of one record is the same after a restart');
});

test('a partly fixed finding is planned and listed at the place it has now, not where it was first reported', () => {
  const r = sinceReview([finding('F-1')], { carried: ['F-1'], checks: { 'F-1': { state: 'partly', reason: 'One of two is corrected.', remains: 'close() still drops the guard.' } } });
  r.final.dispositions[0].origin.location = 'head:/src/b.ts:9';
  assert.equal(publishableFindings(r)[0].location, 'head:/src/a.ts:2', 'the place is that of the finding now');
  const row = assemblePlan(r, []).summary.content.split('\n').find(line => line.includes('still drops the guard'));
  assert.match(row, /\/src\/a\.ts:2/);
  assert.doesNotMatch(row, /\/src\/b\.ts/);
});

test('a finding that cannot carry an inline comment stays in the summary that is posted', () => {
  const r = sinceReview([finding('F-1'), finding('F-2', 'high', { location: 'head:/src/b.ts' })], { carried: ['F-2'], checks: { 'F-2': { state: 'partly', reason: 'One of two is corrected.', remains: 'close() still drops the guard.' } } });
  r.final.dispositions[1].inline = false;
  const { result, issues } = evaluatePlanPage(answer([comment(), comment({ findingId: 'F-2' })]), { review: r, assigned: publishableFindings(r) });
  assert.deepEqual([issues, result.comments.map(c => c.findingId), result.skipped.map(s => s.findingId)], [[], ['F-1'], ['F-2']]);
  const { content } = assemblePlan(r, [result]).summary;
  assert.match(content, /Defect F-1/);
  assert.match(content, /^\|.*close\(\) still drops the guard\..*\/src\/b\.ts.*\|$/m, 'the summary has a row for it');
});

/** A review whose summary row of F-2 names F-7, a finding that left before it, planned with the adjustments given. */
const namingRetired = adjustments => {
  const retired = [{ id: 'F-7', review: '1234abcd', status: 'REPORTED', reason: 'changed', severity: 'high', location: '/src/a.ts:9', summary: 'Gone.' }];
  const r = { ...sinceReview([finding('F-1'), finding('F-2', 'low', { summary: 'Still open after the F-7 guard went' })], { carried: ['F-1', 'F-2'], since: { retired } }), adjustments };
  return { ...r, plan: assemblePlan(r, [page()]) };
};
const heldForNaming = ['the PR summary names F-7 (in the summary row of F-2)'];

test('excluding the finding whose text names a retired one lifts the hold, and the rest of the review can be posted', () => {
  assert.deepEqual(retiredReferences(namingRetired({ excluded: [], severity: {} })), heldForNaming);
  const without = namingRetired({ excluded: ['F-2'], severity: {} });
  assert.match(without.plan.summary.content, /Defect F-1/);
  assert.deepEqual(retiredReferences(without), [], 'the text went with its finding, and the hold with it');
});

test('a level that a person sets does not lift the hold of a text that names a retired finding', () => {
  for (const severity of [{ 'F-2': 'high' }, { 'F-1': 'low' }]) assert.deepEqual(retiredReferences(namingRetired({ excluded: [], severity })), heldForNaming, `the hold lasts with ${JSON.stringify(severity)}`);
});

test('nothing of what the wrap-up knows is posted: the PR gets the same summary and comments whatever the record says of the list, the open comments and unchanged code', () => {
  const findings = [finding('F-1'), finding('F-2', 'medium', { location: 'head:/src/a.ts:4' })];
  const pages = [page({ comments: [comment(), comment({ findingId: 'F-2', severity: 'medium', startLine: 4, endLine: 4, anchor: 'line four', body: '🟡 medium: Other defect\n\nBody.' })] })];
  for (const outputLanguage of ['en', 'zh-TW', 'zh-CN']) {
    const plain = { ...sinceReview(findings, { carried: ['F-1'] }), outputLanguage }, bare = assemblePlan(plain, pages);
    assert.equal(bare.comments.length, 2);
    for (const openComments of [{ threads: [{ thread: 41, findings: ['F-8'] }, { thread: 42, findings: ['F-9'] }] }, { error: 'The threads ended with HTTP 503.' }]) for (const listWhole of [true, false]) {
      const known = assemblePlan({ ...plain, final: { ...plain.final, listWhole, openComments, dispositions: plain.final.dispositions.map(one => ({ ...one, unchangedCode: head })) } }, pages);
      assert.deepEqual(known.summary, bare.summary, 'The summary says something of the wrap-up, such as the comments that can be closed.');
      assert.deepEqual(known.comments, bare.comments, 'A comment says something of the wrap-up, such as that its code is unchanged.');
    }
  }
});

test('the PR is told no state of an earlier finding: the summary and the comments are the same whether findings were found fixed, still there or not settled', () => {
  const findings = [finding('F-1'), finding('F-2'), finding('F-3')], pages = [page({ comments: [comment()], summaryDetails: '### Details' })];
  // Two findings that left as fixed, as the record keeps them.
  const retired = ['F-8', 'F-9'].map(id => ({ id, review: '1234abcd', status: 'REPORTED', reason: 'fixed', severity: 'high', location: '/src/a.ts:9', summary: 'Gone.', check: { reason: 'The guard is back.', evidence: ['head:/src/a.ts:1'] } }));
  const planned = (outputLanguage, state, fixed) => {
    const checks = Object.fromEntries(['F-1', 'F-2'].map(id => [id, { state, reason: `Judged ${state}.` }]));
    const r = sinceReview(findings, { carried: ['F-1', 'F-2'], checks, since: { retired: retired.slice(0, fixed),
      findings: { open: state === 'open' ? 2 : 0, partly: 0, unclear: state === 'unclear' ? 2 : 0, fixed, new: 1 } } });
    return assemblePlan({ ...r, outputLanguage }, pages);
  };
  for (const language of ['en', 'zh-TW', 'zh-CN']) {
    const bare = planned(language, 'open', 0);
    assert.equal(bare.comments.length, 1);
    for (const [state, fixed] of [['open', 1], ['open', 2], ['unclear', 0], ['unclear', 2]]) {
      const told = planned(language, state, fixed);
      assert.equal(told.summary.content, bare.summary.content, `The PR summary says a finding's state (${language}, ${state}, ${fixed} fixed).`);
      assert.deepEqual(told.comments, bare.comments, `A comment says a finding's state (${language}, ${state}, ${fixed} fixed).`);
    }
  }
});
