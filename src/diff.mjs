/**
 * Line diffs for reviewers: BASE → HEAD hunks with both line numbers, more
 * context before a change than after it, and the start of the enclosing block
 * (a function, class, object or section) when it is near. The runtime computes
 * the diff from the two file versions it already reads; nothing here calls
 * Azure DevOps. The same diff says where a range of a file's lines at one commit
 * is at another (`mapRange`; `rangeMapper` over a reader its caller gives it)
 * and which lines differ between the two (`changedLines`).
 */

// Edits beyond this many lines between the common prefix and suffix are shown
// as one replacement instead of a minimal diff (bounded time and memory).
const MAX_EDITS = 2000;
export const DIFF_DEFAULTS = Object.freeze({ before: 5, after: 3, headerReach: 30, titleReach: 400, foldRepeats: 3 });

export const splitLines = text => {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

/**
 * Myers' shortest edit script between two line arrays.
 * @returns {{kind: '='|'-'|'+', a: number, b: number}[]} a/b are 0-based indexes (-1 when absent)
 */
export function diffLines(a, b, options = {}) {
  return diffScript(a, b, options).ops;
}

/**
 * The same script, and whether its middle is one replacement because the edit is beyond `maxEdits` (`capped`): then
 * only the common prefix and suffix are known to be unchanged.
 */
function diffScript(a, b, { maxEdits = MAX_EDITS } = {}) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const ops = [];
  for (let i = 0; i < start; i++) ops.push({ kind: '=', a: i, b: i });
  const middle = middleScript(a, b, start, endA, start, endB, maxEdits);
  // Not push(...script): a long script exceeds the engine's argument limit.
  for (const op of middle.ops) ops.push(op);
  for (let i = 0; i < a.length - endA; i++) ops.push({ kind: '=', a: endA + i, b: endB + i });
  return { ops, capped: middle.capped };
}

/**
 * The lines that differ between two versions of a file, two line arrays: the numbers (one-based) of those that only
 * `before` has (`removed`) and of those that only `after` has (`added`), as `diffLines` shows them to a reviewer. So a
 * line that only moved is one of them, and one whose neighbours changed places around it may be. Where the diff
 * stopped at its limit of edits, a line of its middle is one of them only where its text stands nowhere in the other
 * version: of the others it is not known.
 */
export function changedLines(before, after) {
  const { ops, capped } = diffScript(before, after);
  const [inBefore, inAfter] = capped ? [new Set(before), new Set(after)] : [new Set(), new Set()];
  const of = (kind, side, lines, elsewhere) => new Set(ops.filter(op => op.kind === kind && !elsewhere.has(lines[op[side]])).map(op => op[side] + 1));
  return { removed: of('-', 'a', before, inAfter), added: of('+', 'b', after, inBefore) };
}

/**
 * Where lines `start`..`end` (one-based, inclusive) of `before` are in `after`, two line arrays of one file at two
 * commits: `{ start, end }` where every one of those lines is unchanged and they stay consecutive, and their text
 * occurs as often in `after` as in `before` with the range being the same occurrence (counted from the top), so that
 * repeated text never stands in for the lines that were quoted. Otherwise `{ problem }`: `range` (not a range of
 * `before`), `changed` (the comparison keeps no line for one of them, as for a line that changed or moved, or the
 * lines it keeps are no longer consecutive), `limit` (the diff stopped at its limit of
 * edits, so the middle of the file cannot be mapped) or `repeated` (the occurrences of its text changed).
 * `compared` is the comparison of the two where one was made before, as for another range of the file.
 */
export function mapRange(before, after, start, end, compared = comparison(before, after)) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end > before.length) return { problem: 'range' };
  const { to, capped } = compared, first = to[start - 1];
  for (let line = start - 1; line < end; line++) {
    const mapped = to[line];
    if (mapped < 0) {
      // A capped diff marks its whole middle as replaced: that says nothing about whether these lines changed.
      return { problem: capped ? 'limit' : 'changed' };
    }
    if (mapped !== first + (line - (start - 1))) return { problem: 'changed' };
  }
  const quoted = before.slice(start - 1, end);
  const occurrences = lines => {
    const found = [];
    for (let index = 0; index + quoted.length <= lines.length; index++) {
      if (quoted.every((line, offset) => lines[index + offset] === line)) found.push(index);
    }
    return found;
  };
  const was = occurrences(before), now = occurrences(after);
  if (was.length !== now.length || was.indexOf(start - 1) !== now.indexOf(first)) return { problem: 'repeated' };
  return { start: first + 1, end: first + 1 + (end - start) };
}

/** Two versions of a file compared, for `mapRange`: where each unchanged line of `before` is in `after` (-1 for the others), and whether the diff stopped at its limit. */
function comparison(before, after) {
  const { ops, capped } = diffScript(before, after), to = new Int32Array(before.length).fill(-1);
  for (const op of ops) if (op.kind === '=') to[op.a] = op.b;
  return { to, capped };
}

/**
 * Where line ranges of files at one commit (`from`) are at another (`to`): a function of a path and a range of that
 * file's lines at `from` that answers what `mapRange` answers, or `{ problem }` for a file whose lines cannot be read.
 * `read(path, version)` answers a file as AZPR's byte read does (`binary`, `tooLarge`, or the file's bytes as
 * `latin1`, one character each) and rejects where it could not read. `missing(error)` says of such a rejection that
 * no file is at that path there: by default an error of `kind: 'not-found'`, which the Azure client gives every
 * 404; whoever must not take a repository or a commit that could not be found for a file that is gone gives a
 * narrower word (`noSuchFile` in azure.mjs). A file is read once per commit and path, the one at `to` only once the
 * one at `from` gave its lines, and the two are compared line by line as the bytes they hold. The problems beyond
 * `mapRange`'s: `binary` and `too-large` (at either commit), `unreadable` (no file at `from`) and `gone` (none at
 * `to`). A read that fails for another reason rejects, here and for every later range of that file: nothing is
 * decided, and whoever asks can try again with a new mapper.
 */
export function rangeMapper(read, from, to, { missing = error => error?.kind === 'not-found' } = {}) {
  const files = new Map(), compared = new Map();
  const lines = (path, version, absent) => {
    const key = `${version}\n${path}`;
    if (!files.has(key)) {
      files.set(key, read(path, version).then(file => {
        if (file.binary) return { problem: 'binary' };
        if (file.tooLarge) return { problem: 'too-large' };
        // Lines of the file's own bytes, one character each.
        return splitLines(file.latin1);
      }, error => {
        if (missing(error)) return { problem: absent };
        throw error;
      }));
    }
    return files.get(key);
  };
  return async (path, start, end) => {
    const before = await lines(path, from, 'unreadable');
    if (before.problem) return before;
    const after = await lines(path, to, 'gone');
    if (after.problem) return after;
    if (!compared.has(path)) compared.set(path, comparison(before, after));
    return mapRange(before, after, start, end, compared.get(path));
  };
}

function middleScript(a, b, a0, a1, b0, b1, maxEdits) {
  const n = a1 - a0, m = b1 - b0;
  const replace = capped => ({ capped, ops: [
    ...Array.from({ length: n }, (_, i) => ({ kind: '-', a: a0 + i, b: -1 })),
    ...Array.from({ length: m }, (_, i) => ({ kind: '+', a: -1, b: b0 + i })),
  ] });
  if (!n || !m) return replace(false);
  const limit = Math.min(n + m, maxEdits), offset = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  const trace = [];
  let found = -1;
  for (let d = 0; d <= limit && found < 0; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[a0 + x] === b[b0 + y]) { x++; y++; }
      v[offset + k] = x;
      if (x >= n && y >= m) { found = d; break; }
    }
  }
  if (found < 0) return replace(true);
  const script = [];
  let x = n, y = m;
  for (let d = found; d > 0; d--) {
    const prev = trace[d], at = k => prev[k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1, prevX = at(prevK), prevY = prevX - prevK;
    while (x > prevX && y > prevY) { script.push({ kind: '=', a: a0 + x - 1, b: b0 + y - 1 }); x--; y--; }
    if (down) script.push({ kind: '+', a: -1, b: b0 + y - 1 });
    else script.push({ kind: '-', a: a0 + x - 1, b: -1 });
    x = prevX; y = prevY;
  }
  while (x > 0 && y > 0) { script.push({ kind: '=', a: a0 + x - 1, b: b0 + y - 1 }); x--; y--; }
  return { capped: false, ops: script.reverse() };
}

const indentOf = line => {
  let width = 0;
  for (const char of line) {
    if (char === ' ') width++;
    else if (char === '\t') width += 4;
    else break;
  }
  return width;
};
// Lines that cannot open a block: blank, comments and closers.
const opensNothing = line => {
  const trimmed = line.trim();
  return !trimmed || /^(?:#|\/\/|\/\*|\*|--|;|<!--)/.test(trimmed) || /^[)\]}>]+[;,]?$/.test(trimmed) || /^(?:end|fi|done|esac)\b/.test(trimmed);
};

/**
 * The first row from a place on that can open a block (none at the file's end). The places must be asked for in
 * ascending order: the search goes on where the last one stopped, so all hunks together pass each row once.
 */
function openingFrom(rows) {
  let at = 0;
  return index => {
    at = Math.max(at, index);
    while (at < rows.length && opensNothing(rows[at].text)) at++;
    return rows[at];
  };
}

/**
 * The nearest line above `index` that is indented less than the changed line:
 * the opening of the enclosing function, class, object or section. `changed`
 * is the first row from `index` on that can open a block, if there is one.
 */
function enclosingLine(rows, index, reach, changed) {
  const reference = changed ? indentOf(changed.text) : 0;
  if (!reference) return -1;
  for (let i = index - 1, seen = 0; i >= 0 && seen < reach; i--, seen++) {
    if (rows[i].kind === '-' || opensNothing(rows[i].text)) continue;
    if (indentOf(rows[i].text) < reference) return i;
  }
  return -1;
}

// Strings and numbers; a repeated change differs only in these.
const LITERAL = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+(?:\.\d+)?\b/g;
const LITERAL_START = /["']|\b\d+(?:\.\d+)?\b/g;
const TO_QUOTE = { '"': /"(?:[^"\\]|\\.)*/y, "'": /'(?:[^'\\]|\\.)*/y };
// Up to this length a line costs little however often LITERAL searches it, and the expression alone is the fastest.
const SHORT_LINE = 256;
// A line that LITERAL reads in time linear in its length: a short one, or one without an escaped quote. A search
// from a quote ends at the next quote of its kind unless a backslash stands before that one, so without such a pair
// no two searches that fail read the same characters.
const plain = text => text.length <= SHORT_LINE || !(text.includes('\\"') || text.includes("\\'"));

/**
 * The matches of LITERAL in a line, and the line with each replaced by a NUL, in time linear in its length.
 * From every quote LITERAL searches for the closing one, so a line with an open quote and many escaped ones after it
 * would cost the square of its length. A search that found no closing quote answers for each later quote of its kind
 * up to where it stopped: that quote is escaped, and a search from it reads the same pairs and stops at the same place.
 */
export function literalsOf(text) {
  if (plain(text)) return { values: text.match(LITERAL) ?? [], shape: text.replace(LITERAL, '\u0000') };
  const values = [], openUntil = { '"': 0, "'": 0 };
  let shape = '', copied = 0;
  LITERAL_START.lastIndex = 0;
  for (let found; (found = LITERAL_START.exec(text));) {
    const [start] = found, { index } = found, search = TO_QUOTE[start];
    let end = LITERAL_START.lastIndex;
    if (search) {
      if (index < openUntil[start]) continue;
      search.lastIndex = index;
      if (search.test(text)) end = search.lastIndex;
      if (text[end] !== start) { openUntil[start] = end; continue; }
      LITERAL_START.lastIndex = ++end;
    }
    values.push(text.slice(index, end));
    shape += `${text.slice(copied, index)}\u0000`;
    copied = end;
  }
  return { values, shape: shape + text.slice(copied) };
}

// Each half of literalsOf by itself. A plain line is read by LITERAL alone, as it always was: with a pair made for
// every changed line, the diff of a 60,000-line file took an eighth longer on Node.
const literalValues = text => (plain(text) ? text.match(LITERAL) ?? [] : literalsOf(text).values);
const literalShape = text => (plain(text) ? text.replace(LITERAL, '\u0000') : literalsOf(text).shape);

const span = (lines, side) => {
  const numbers = lines.map(row => row[side]).filter(number => number > 0);
  return numbers.length ? `${numbers[0]}-${numbers.at(-1)}` : 'none';
};

/**
 * Runs of changed rows. A run whose lines match an earlier run except for
 * string and number literals is a repeat of it (a mechanical edit applied in
 * many places, as in data migrations, renames or generated code).
 */
function changeBlocks(rows, foldRepeats) {
  const blocks = [];
  rows.forEach((row, index) => {
    if (row.kind === '=') return;
    const last = blocks.at(-1);
    if (last && last.end === index - 1) last.end = index;
    else blocks.push({ start: index, end: index });
  });
  const groups = new Map();
  for (const block of blocks) {
    const lines = rows.slice(block.start, block.end + 1);
    block.values = lines.flatMap(row => literalValues(row.text));
    const signature = lines.map(row => row.kind + literalShape(row.text).trim()).join('\n');
    if (!groups.has(signature)) groups.set(signature, []);
    groups.get(signature).push(block);
  }
  for (const group of groups.values()) {
    if (group.length < foldRepeats) continue;
    for (const block of group.slice(1)) block.repeats = group[0];
  }
  return blocks;
}

/**
 * Hunks of a line diff with context. When one change is repeated at least
 * `foldRepeats` times in a file, later repeats away from shown hunks are
 * folded to one line naming the hunk they repeat and the values that differ.
 * @param {string} baseText
 * @param {string} headText
 * @param {{before?: number, after?: number, foldRepeats?: number}} options
 */
export function diffHunks(baseText, headText, options = {}) {
  const { before, after, headerReach, titleReach, foldRepeats } = { ...DIFF_DEFAULTS, ...options };
  const a = splitLines(baseText), b = splitLines(headText);
  const rows = diffLines(a, b).map(op => ({ kind: op.kind, base: op.a + 1, head: op.b + 1, text: op.kind === '+' ? b[op.b] : a[op.a] }));
  const blocks = changeBlocks(rows, foldRepeats);
  if (!blocks.length) return { hunks: [], baseLines: a.length, headLines: b.length };
  // Every changed row of a block is shown; nearby blocks share one hunk.
  const windows = [];
  for (const block of blocks.filter(block => !block.repeats)) {
    const last = windows.at(-1);
    if (last && block.start <= last.end + 1 + after + before) { last.end = block.end; continue; }
    windows.push({ first: block.start, end: block.end });
  }
  const opening = openingFrom(rows);
  const hunks = windows.map(({ first, end }) => {
    const header = enclosingLine(rows, first, titleReach, opening(first));
    let start = Math.max(0, first - before);
    if (header >= 0 && first - header <= headerReach) start = Math.min(start, header);
    const stop = Math.min(rows.length - 1, end + after);
    return { start, stop, title: header >= 0 && header < start ? rows[header].text.trim().slice(0, 160) : '' };
  });
  // A repeat that a hunk reaches into is shown whole in that hunk, not cut.
  for (const block of blocks.filter(block => block.repeats)) {
    const hunk = hunks.find(item => block.start <= item.stop && block.end >= item.start);
    if (hunk) { hunk.start = Math.min(hunk.start, block.start); hunk.stop = Math.max(hunk.stop, block.end); }
  }
  // Extended starts can overlap the previous hunk; merge those.
  const merged = [];
  for (const hunk of hunks) {
    const last = merged.at(-1);
    if (last && hunk.start <= last.stop + 1) last.stop = Math.max(last.stop, hunk.stop);
    else merged.push({ ...hunk });
  }
  // A repeat inside a shown hunk stays visible there; the others fold.
  const shownIn = index => merged.findIndex(hunk => index >= hunk.start && index <= hunk.stop);
  const folds = blocks.filter(block => block.repeats && shownIn(block.start) < 0 && shownIn(block.end) < 0);
  const items = [...merged.map(hunk => ({ ...hunk, position: hunk.start })), ...folds.map(block => ({ block, position: block.start }))]
    .sort((x, y) => x.position - y.position);
  const numberOf = block => items.findIndex(item => !item.block && block.start >= item.start && block.start <= item.stop) + 1;
  return {
    baseLines: a.length, headLines: b.length,
    hunks: items.map((item, index) => {
      if (!item.block) {
        const lines = rows.slice(item.start, item.stop + 1);
        return { number: index + 1, base: span(lines, 'base'), head: span(lines, 'head'), title: item.title, lines };
      }
      const { block } = item, lines = rows.slice(block.start, block.end + 1);
      const differences = block.values.flatMap((value, position) => value === block.repeats.values[position] ? [] : [`${block.repeats.values[position]}→${value}`]);
      return { number: index + 1, base: span(lines, 'base'), head: span(lines, 'head'), repeats: numberOf(block.repeats), differences, folded: lines.length };
    }),
  };
}

/** One hunk as text: "<mark> <BASE line> <HEAD line> | text"; a folded repeat is one line. */
export function renderHunk(hunk, width) {
  const where = `@@ #${hunk.number} BASE ${hunk.base} → HEAD ${hunk.head} @@`;
  if (hunk.repeats) {
    const values = hunk.differences.join(', ');
    const shown = values.length > 300 ? `${values.slice(0, 300)}…` : values;
    return `${where} folded: ${hunk.folded} changed line(s) repeating #${hunk.repeats}${hunk.differences.length ? ` with ${shown}` : ' exactly'}`;
  }
  const pad = number => (number > 0 ? String(number) : '').padStart(width);
  const mark = { '=': ' ', '-': '-', '+': '+' };
  const title = hunk.title ? ` in: ${hunk.title}` : '';
  return [`${where}${title}`,
    ...hunk.lines.map(row => `${mark[row.kind]} ${pad(row.kind === '+' ? 0 : row.base)} ${pad(row.kind === '-' ? 0 : row.head)} | ${row.text}`)].join('\n');
}
