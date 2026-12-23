import test from 'node:test';
import assert from 'node:assert/strict';
import { diffLines, diffHunks, renderHunk, splitLines, changedLines, mapRange, rangeMapper } from '../src/diff.mjs';

const lcs = (a, b) => {
  const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) table[i][j] = a[i - 1] === b[j - 1] ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1]);
  return table[a.length][b.length];
};

test('line diffs rebuild both sides with the fewest edits', () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const lines = () => Array.from({ length: Math.floor(random() * 14) }, () => 'abcde'[Math.floor(random() * 5)]);
  for (let round = 0; round < 2000; round++) {
    const a = lines(), b = lines(), ops = diffLines(a, b);
    assert.deepEqual(ops.filter(op => op.kind !== '+').map(op => a[op.a]), a);
    assert.deepEqual(ops.filter(op => op.kind !== '-').map(op => op.kind === '+' ? b[op.b] : a[op.a]), b);
    assert.equal(ops.filter(op => op.kind !== '=').length, a.length + b.length - 2 * lcs(a, b), `${a.join('')} -> ${b.join('')}`);
  }
});

test('beyond the edit bound a change is one replacement, still exact', () => {
  const a = Array.from({ length: 60 }, (_, i) => `old ${i}`), b = Array.from({ length: 50 }, (_, i) => `new ${i}`);
  const ops = diffLines(['same', ...a, 'tail'], ['same', ...b, 'tail'], { maxEdits: 10 });
  assert.deepEqual(ops.map(op => op.kind).join(''), '=' + '-'.repeat(60) + '+'.repeat(50) + '=');
  assert.deepEqual(splitLines('a\r\nb\r\n'), ['a', 'b']);
  assert.deepEqual(splitLines(''), []);
});

test('every changed line is in a hunk or a folded repeat, however long the change', () => {
  const base = Array.from({ length: 40 }, (_, i) => `line ${i}`);
  const added = Array.from({ length: 14 }, (_, i) => `    assert added(${i}) == ${i} and True`);
  const { hunks } = diffHunks(base.join('\n'), [...base.slice(0, 20), ...added, ...base.slice(20)].join('\n'));
  assert.equal(hunks.length, 1, 'One insertion longer than the context is one hunk, not its two ends.');
  assert.deepEqual(hunks[0].lines.filter(row => row.kind === '+').map(row => row.head), Array.from({ length: 14 }, (_, i) => 21 + i));
  let seed = 11;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const lines = count => Array.from({ length: count }, () => ['a', 'b', 'c', 'x = 1', 'x = 2', '    if y:', '}'][Math.floor(random() * 7)]);
  const within = (span, line) => span !== 'none' && line >= Number(span.split('-')[0]) && line <= Number(span.split('-')[1]);
  for (let round = 0; round < 2000; round++) {
    const a = lines(Math.floor(random() * 60));
    const b = random() < 0.5 ? lines(Math.floor(random() * 60)) : [...a.slice(0, 10), ...lines(Math.floor(random() * 30)), ...a.slice(10)];
    const { hunks } = diffHunks(a.join('\n'), b.join('\n'), { before: Math.floor(random() * 4), after: Math.floor(random() * 4), foldRepeats: 2 + Math.floor(random() * 2) });
    const missing = diffLines(a, b).filter(op => op.kind !== '=').filter(op => !hunks.some(hunk => hunk.repeats
      ? (op.kind === '+' ? within(hunk.head, op.b + 1) : within(hunk.base, op.a + 1))
      : hunk.lines.some(row => row.kind === op.kind && row.base === op.a + 1 && row.head === op.b + 1)));
    assert.deepEqual(missing, [], `${a.join('|')} -> ${b.join('|')}`);
  }
});

test('hunks keep more context before than after, merge when close and open at the enclosing block', () => {
  const base = ['import os', '', 'class Shop:', '    def cancel(self, order, units):', '        """Return released units."""', '        if order.status == "cancelled":',
    '            return units', '        order.status = "cancelled"', '        return units + order.units', '', ...Array.from({ length: 20 }, (_, i) => `x${i} = ${i}`), 'VERSION = 1'];
  const head = base.filter((_, i) => i !== 5 && i !== 6).map(line => line === 'VERSION = 1' ? 'VERSION = 2' : line);
  const { hunks, baseLines, headLines } = diffHunks(base.join('\n') + '\n', head.join('\n') + '\n', { before: 1, after: 1 });
  assert.deepEqual([baseLines, headLines], [31, 29]);
  assert.equal(hunks.length, 2);
  // One line of context would start at the docstring; the enclosing def is near, so the hunk opens there.
  assert.equal(hunks[0].base, '4-8');
  assert.equal(hunks[0].head, '4-6');
  assert.equal(renderHunk(hunks[0], 2), [
    '@@ #1 BASE 4-8 → HEAD 4-6 @@',
    '   4  4 |     def cancel(self, order, units):',
    '   5  5 |         """Return released units."""',
    '-  6    |         if order.status == "cancelled":',
    '-  7    |             return units',
    '   8  6 |         order.status = "cancelled"'].join('\n'));
  assert.equal(hunks[1].title, '', 'A top-level change has no enclosing block.');
  // Distant blocks are named in the hunk title instead of being included.
  const far = ['def handler(event):', ...Array.from({ length: 60 }, (_, i) => `    step_${i}()`), '    return event'];
  const changed = far.map(line => line === '    step_50()' ? '    step_50(retry=False)' : line);
  const [hunk] = diffHunks(far.join('\n'), changed.join('\n')).hunks;
  assert.equal(hunk.title, 'def handler(event):');
  assert.match(renderHunk(hunk, 2), /^@@ #1 BASE 47-55 → HEAD 47-55 @@ in: def handler\(event\):\n/);
  // Two changes a few lines apart share one hunk.
  const near = Array.from({ length: 30 }, (_, i) => `line ${i}`);
  const both = near.map((line, i) => i === 10 || i === 16 ? `${line}!` : line);
  assert.equal(diffHunks(near.join('\n'), both.join('\n')).hunks.length, 1);
  assert.deepEqual(diffHunks('same\n', 'same\n').hunks, []);
});

test('a change repeated across a file folds to one line per repeat with the values that differ', () => {
  const route = (id, delay) => [`    {`, `      "route_id": "${id}",`, `      "retry_attempts": 3,`, `      "retry_delay_ms": ${delay},`, `      "audit": true`, `    },`];
  const migrated = (id, delay, region) => [`    {`, `      "route_id": "${id}",`, `      "audit": true,`, `      "retry": { "attempts": 3, "delay_ms": ${delay} },`, `      "fallback": "${region}"`, `    },`];
  const ids = Array.from({ length: 6 }, (_, i) => [`r-${i}`, 250 + 25 * i]);
  const base = ['{', '  "routes": [', ...ids.flatMap(([id, delay]) => route(id, delay)), '  ]', '}'].join('\n');
  const head = ['{', '  "routes": [', ...ids.flatMap(([id, delay], i) => migrated(id, delay, i === 4 ? 'region-x' : 'region-9')), '  ]', '}'].join('\n');
  const { hunks } = diffHunks(base, head);
  const shown = hunks.filter(hunk => !hunk.repeats), folded = hunks.filter(hunk => hunk.repeats);
  assert.equal(shown.length, 1, 'Only the first occurrence is shown with context.');
  assert.ok(folded.length >= 4 && folded.every(hunk => hunk.repeats === 1));
  const rendered = hunks.map(hunk => renderHunk(hunk, 2));
  assert.match(rendered.find(text => text.includes('"region-9"→"region-x"')), /^@@ #\d+ BASE \d+-\d+ → HEAD \d+-\d+ @@ folded: \d+ changed line\(s\) repeating #1 with 250→350, 250→350, "region-9"→"region-x"$/);
  // Two repeats are not enough to fold, and a change that differs in more than literals never folds.
  const twice = diffHunks(['a = 1', ...Array(20).fill('x'), 'a = 2'].join('\n'), ['a = 10', ...Array(20).fill('x'), 'a = 20'].join('\n')).hunks;
  assert.equal(twice.filter(hunk => hunk.repeats).length, 0);
  const renamed = Array.from({ length: 5 }, (_, i) => [`call(${i})`, ...Array(10).fill('pad')]).flat();
  const edited = renamed.map((line, i) => line.startsWith('call') ? (i % 2 ? `invoke(${i})` : `invoke${i}(x)`) : line);
  assert.ok(diffHunks(renamed.join('\n'), edited.join('\n')).hunks.filter(hunk => hunk.repeats).length < 4);
});

test('the lines that differ between two versions are those the diff shows; past its limit of edits, only those whose text the other version has nowhere', () => {
  const of = (before, after) => { const { removed, added } = changedLines(before, after); return [[...removed], [...added]]; };
  assert.deepEqual(of(['a', 'b', 'c'], ['a', 'B', 'c', 'd']), [[2], [2, 4]]);
  // Only what was taken away, or only what was put in: the other side has no line of the change.
  assert.deepEqual(of(['a', 'b', 'c'], ['a', 'c']), [[2], []]);
  assert.deepEqual(of(['a', 'c'], ['a', 'b', 'c']), [[], [2]]);
  assert.deepEqual([of(['a'], ['a']), of([], []), of([], ['a', 'b']), of(['a', 'b'], [])], [[[], []], [[], []], [[], [1, 2]], [[1, 2], []]]);
  // A line that only moved has its text in both versions, and the diff shows it as taken away and put in.
  assert.deepEqual(of(['x', 'a', 'b'], ['a', 'b', 'x']), [[1], [3]]);
  // A line that reads the same at the same number stayed where it was, also where the diff of the lines around it
  // shows it as taken away and put in.
  const swapped = [['A', 'guard', 'B'], ['B', 'guard', 'A']];
  assert.ok(diffLines(...swapped).some(op => op.kind === '-' && swapped[0][op.a] === 'guard'));
  assert.deepEqual(of(...swapped), [[1], [3]]);
  // Of equal lines one is gone, or new, where there are fewer, or more, of them now: the one the diff shows, also
  // where a line reads the same at its number.
  assert.deepEqual(of(['open', 'pop', 'pop', 'close'], ['open', '', 'pop', '', 'close']), [[3], [2, 4]]);
  assert.deepEqual(of(['open', '', 'pop', '', 'close'], ['open', 'pop', 'pop', 'close']), [[2, 4], [3]]);
  // One the diff shows as taken away and put in at the same number stayed, whichever of its equals is gone.
  assert.ok(['-', '+'].every(kind => diffLines(['guard', 'guard', 'b'], ['b', 'guard']).some(op => op.kind === kind && (kind === '-' ? op.a : op.b) === 1)));
  assert.deepEqual(of(['guard', 'guard', 'b'], ['b', 'guard']), [[1], []]);
  // A block that was taken out goes with its last line, and the equal last line of a block that stands does not.
  assert.deepEqual(of(['a', 'end', 'b', 'end', 'c', 'end'], ['b', 'end', 'c', 'end']), [[1, 2], []]);
  // Apart from such lines they are the ones the edit script marks, whatever the two versions hold.
  let seed = 41;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let round = 0; round < 1000; round++) {
    const [a, b] = [0, 1].map(() => Array.from({ length: Math.floor(random() * 12) }, () => 'abcd'[Math.floor(random() * 4)]));
    const ops = diffLines(a, b);
    const about = `${a.join('')} -> ${b.join('')}`, many = (lines, line) => lines.filter(other => other === line).length;
    for (const [found, kind, side, mine, other] of [[of(a, b)[0], '-', 'a', a, b], [of(a, b)[1], '+', 'b', b, a]]) {
      const marked = ops.filter(op => op.kind === kind).map(op => op[side] + 1), still = line => mine[line - 1] === other[line - 1];
      assert.ok(found.every(line => marked.includes(line)), about);
      assert.deepEqual(found.filter(line => !still(line)), marked.filter(line => !still(line)), about);
      assert.ok(found.filter(still).every(line => many(mine, mine[line - 1]) > many(other, mine[line - 1])), about);
      // As many lines of one text as the other version has fewer of are always among them.
      for (const line of new Set(mine)) assert.ok(found.filter(at => mine[at - 1] === line).length >= many(mine, line) - many(other, line), about);
    }
  }
  // Two versions with nothing in common but one line in the middle: the diff stops at its limit and marks the whole
  // middle as replaced. The line both versions have is not known to have changed.
  const long = side => [...Array.from({ length: 9000 }, (_, i) => `${side} ${i}`), 'in both', ...Array.from({ length: 9000 }, (_, i) => `${side} ${i + 9000}`)];
  const { removed, added } = changedLines(long('old'), long('new'));
  assert.deepEqual([removed.size, removed.has(9001), added.size, added.has(9001)], [18000, false, 18000, false]);
});

test('a large replacement builds its edit script without exceeding the argument limit', () => {
  const ops = diffLines(Array(80000).fill('old'), Array(80000).fill('new'));
  assert.equal(ops.length, 160000);
  assert.deepEqual([ops[0].kind, ops.at(-1).kind], ['-', '+']);
});

test('a range is mapped only where every line of it is unchanged, consecutive and the same occurrence of its text', () => {
  const lines = text => splitLines(text);
  const before = lines('one\ntwo\nthree\nfour\n');
  // Unchanged, and moved by lines added above it.
  assert.deepEqual(mapRange(before, before, 2, 3), { start: 2, end: 3 });
  assert.deepEqual(mapRange(before, lines('new\nnewer\none\ntwo\nthree\nfour\n'), 2, 3), { start: 4, end: 5 });
  assert.deepEqual(mapRange(before, lines('two\nthree\nfour\n'), 2, 3), { start: 1, end: 2 }, 'Moved up by a deleted line above it.');
  assert.deepEqual(mapRange(before, lines('one\ntwo\nthree\nfour\nfive\n'), 4, 4), { start: 4, end: 4 }, 'A line added below changes nothing.');
  // A line of it changed, removed, or a line came in between.
  assert.deepEqual(mapRange(before, lines('one\nTWO\nthree\nfour\n'), 2, 3), { problem: 'changed' });
  assert.deepEqual(mapRange(before, lines('one\nthree\nfour\n'), 2, 3), { problem: 'changed' });
  assert.deepEqual(mapRange(before, lines('one\ntwo\ninserted\nthree\nfour\n'), 2, 3), { problem: 'changed' });
  assert.deepEqual(mapRange(before, lines('one\ntwo \nthree\nfour\n'), 2, 2), { problem: 'changed' }, 'Whitespace is part of a line.');
  // Line endings and a final newline are no change.
  assert.deepEqual(mapRange(lines('a\r\nb\r\n'), lines('a\nb'), 2, 2), { start: 2, end: 2 });
  // Not a range of the earlier text.
  for (const [start, end] of [[0, 1], [3, 2], [4, 5], [1.5, 2], [Number.NaN, 1]]) assert.deepEqual(mapRange(before, before, start, end), { problem: 'range' }, `${start}-${end}`);
  assert.deepEqual(mapRange([], [], 1, 1), { problem: 'range' });
  // Repeated text: where its occurrences changed, which copy was quoted cannot be told.
  const calls = lines('call()\ncall()\nend\n');
  assert.deepEqual(mapRange(calls, lines('call()\nend\n'), 1, 1), { problem: 'repeated' });
  assert.deepEqual(mapRange(calls, lines('call()\nend\n'), 2, 2), { problem: 'changed' });
  assert.deepEqual(mapRange(lines('a\ncall()\nb\n'), lines('call()\na\ncall()\nb\n'), 2, 2), { problem: 'repeated' }, 'A copy added above.');
  assert.deepEqual(mapRange(lines('a\ncall()\nb\n'), lines('a\ncall()\nb\ncall()\n'), 2, 2), { problem: 'repeated' }, 'A copy added below: the text occurs more often than before.');
  assert.deepEqual(mapRange(lines('a\ncall()\nb\ncall()\n'), lines('x\na\ncall()\nb\ncall()\n'), 4, 4), { start: 5, end: 5 }, 'The same occurrence, moved.');
  assert.deepEqual(mapRange(lines('call()\nx\ncall()\ny\n'), lines('x\ncall()\ny\ncall()\n'), 3, 3), { problem: 'repeated' }, 'As many copies as before, but the quoted one would land on another.');
  // Beyond the diff's limit only the common start and end are known.
  const many = Array.from({ length: 3000 }, (_, index) => `line ${index}`), changed = many.map((line, index) => (index % 2 ? `${line} changed` : line));
  assert.deepEqual(mapRange(many, changed, 1, 1), { start: 1, end: 1 });
  assert.deepEqual(mapRange(many, changed, 1001, 1001), { problem: 'limit' });
  assert.deepEqual(mapRange([...many, 'tail'], [...changed, 'tail'], 3001, 3001), { start: 3001, end: 3001 });
});

// ------------------------------------------------------------ ranges of a file at one commit, at another
/** A reader over fixture files (`version path` -> what a byte read answers); `calls` lists what was asked, in order. */
function reader(files) {
  const calls = [];
  const read = async (path, version) => {
    calls.push(`${version} ${path}`);
    const file = files[`${version} ${path}`];
    if (file instanceof Error) throw file;
    if (file === undefined) throw Object.assign(new Error(`no ${path} at ${version}`), { kind: 'not-found' });
    return typeof file === 'string' ? { latin1: file } : file;
  };
  return { read, calls };
}

test('a range mapper maps the lines of a file at one commit to the other, reading each file once per commit, the earlier commit first', async () => {
  const { read, calls } = reader({ 'x /a': 'one\ntwo\nthree\n', 'y /a': 'new\none\ntwo\nthree\n', 'x /b': 'same\n', 'y /b': 'same\n' });
  const map = rangeMapper(read, 'x', 'y');
  assert.deepEqual(await map('/a', 2, 3), { start: 3, end: 4 });
  assert.deepEqual(calls, ['x /a', 'y /a']);
  // Further ranges of that file read nothing more, and answer what `mapRange` answers.
  assert.deepEqual(await map('/a', 1, 1), { start: 2, end: 2 });
  assert.deepEqual(await map('/a', 4, 4), { problem: 'range' });
  assert.deepEqual(calls, ['x /a', 'y /a']);
  // Another file is another pair of reads: the lines of one path never stand for another's, nor one commit's for the other's.
  assert.deepEqual(await map('/b', 1, 1), { start: 1, end: 1 });
  assert.deepEqual(calls, ['x /a', 'y /a', 'x /b', 'y /b']);
  // The direction is from the first commit to the second.
  const back = rangeMapper(read, 'y', 'x');
  assert.deepEqual(await back('/a', 2, 3), { start: 1, end: 2 });
  assert.deepEqual(await back('/a', 1, 1), { problem: 'changed' });
});

test('ranges asked at the same moment share one read of each file', async () => {
  const { read, calls } = reader({ 'x /a': 'one\ntwo\n', 'y /a': 'zero\none\ntwo\n' });
  const map = rangeMapper(read, 'x', 'y');
  assert.deepEqual(await Promise.all([map('/a', 1, 1), map('/a', 2, 2), map('/a', 1, 2)]), [{ start: 2, end: 2 }, { start: 3, end: 3 }, { start: 2, end: 3 }]);
  assert.deepEqual(calls, ['x /a', 'y /a']);
});

test('a range mapper says why a file has no lines to map, and reads the later commit only for a file the earlier one gave lines of', async () => {
  const { read, calls } = reader({
    'x /binary': { binary: true }, 'y /binary': 'text\n',
    'x /binary-later': 'text\n', 'y /binary-later': { binary: true },
    'x /large': { tooLarge: true }, 'y /large': 'text\n',
    'x /large-later': 'text\n', 'y /large-later': { tooLarge: true },
    'y /added': 'text\n',
    'x /removed': 'text\n',
  });
  const map = rangeMapper(read, 'x', 'y');
  assert.deepEqual(await map('/binary', 1, 1), { problem: 'binary' });
  assert.deepEqual(await map('/large', 1, 1), { problem: 'too-large' });
  assert.deepEqual(await map('/added', 1, 1), { problem: 'unreadable' }, 'No file at the earlier commit.');
  assert.deepEqual(calls, ['x /binary', 'x /large', 'x /added'], 'Nothing was read at the later commit.');
  assert.deepEqual(await map('/binary-later', 1, 1), { problem: 'binary' });
  assert.deepEqual(await map('/large-later', 1, 1), { problem: 'too-large' });
  assert.deepEqual(await map('/removed', 1, 1), { problem: 'gone' }, 'No file at the later commit.');
  assert.deepEqual(calls.slice(3), ['x /binary-later', 'y /binary-later', 'x /large-later', 'y /large-later', 'x /removed', 'y /removed']);
  // A problem is the file's, whatever range is asked, and costs no further read.
  assert.deepEqual(await map('/removed', 7, 9), { problem: 'gone' });
  assert.equal(calls.length, 9);
});

test('which failed read is a missing file is the caller\'s word: any other failure rejects, whatever its kind', async () => {
  const item = Object.assign(new Error('no such item'), { kind: 'not-found', code: 'item' });
  const repository = Object.assign(new Error('no such repository'), { kind: 'not-found', code: 'repository' });
  const files = { 'x /gone': 'text\n', 'y /gone': item, 'x /new': item, 'x /lost': 'text\n', 'y /lost': repository, 'x /lost-earlier': repository };
  const narrow = rangeMapper(reader(files).read, 'x', 'y', { missing: error => error.code === 'item' });
  assert.deepEqual(await narrow('/gone', 1, 1), { problem: 'gone' });
  assert.deepEqual(await narrow('/new', 1, 1), { problem: 'unreadable' });
  await assert.rejects(narrow('/lost', 1, 1), error => error === repository, 'A repository that could not be found says nothing of the file.');
  await assert.rejects(narrow('/lost-earlier', 1, 1), error => error === repository);
  // Without such a word every error of that kind is a missing file, as publication takes it.
  const wide = rangeMapper(reader(files).read, 'x', 'y');
  assert.deepEqual([await wide('/lost', 1, 1), await wide('/lost-earlier', 1, 1)], [{ problem: 'gone' }, { problem: 'unreadable' }]);
});

test('a range mapper compares the bytes of a line: a byte order mark, a byte that is no UTF-8, a blank at its end and the case of a letter are part of it, a line ending is not', async () => {
  const { read } = reader({
    'x /mark': 'one\ntwo\n', 'y /mark': 'ï»¿one\ntwo\n',
    'x /byte': 'café\nend\n', 'y /byte': 'cafè\nend\n',
    'x /blank': 'one\ntwo\nend\n', 'y /blank': 'one \ntwo\t\nend\n',
    'x /case': 'Name\nend\n', 'y /case': 'name\nend\n',
    'x /ending': 'one\r\ntwo\r\n', 'y /ending': 'one\ntwo',
  });
  const map = rangeMapper(read, 'x', 'y');
  assert.deepEqual([await map('/mark', 1, 1), await map('/mark', 2, 2)], [{ problem: 'changed' }, { start: 2, end: 2 }]);
  assert.deepEqual([await map('/byte', 1, 1), await map('/byte', 2, 2)], [{ problem: 'changed' }, { start: 2, end: 2 }]);
  // Nothing is taken off a line and no two characters are made alike.
  assert.deepEqual([await map('/blank', 1, 1), await map('/blank', 2, 2), await map('/blank', 3, 3)], [{ problem: 'changed' }, { problem: 'changed' }, { start: 3, end: 3 }]);
  assert.deepEqual([await map('/case', 1, 1), await map('/case', 2, 2)], [{ problem: 'changed' }, { start: 2, end: 2 }]);
  assert.deepEqual(await map('/ending', 1, 2), { start: 1, end: 2 });
});

test('a read that fails for another reason rejects, for every range of that file, and decides nothing', async () => {
  const busy = Object.assign(new Error('HTTP 503'), { kind: 'http' });
  const { read, calls } = reader({ 'x /a': 'one\n', 'y /a': busy, 'x /b': busy, 'y /b': 'one\n', 'x /c': 'one\n', 'y /c': 'one\n' });
  const map = rangeMapper(read, 'x', 'y');
  await assert.rejects(map('/a', 1, 1), busy);
  await assert.rejects(map('/b', 1, 1), busy);
  assert.deepEqual(calls, ['x /a', 'y /a', 'x /b'], 'The later commit is not read for a file whose earlier read failed.');
  // The same mapper does not read that file again: whoever asks tries again with a new mapper, as a publication does.
  await assert.rejects(map('/a', 1, 1), busy);
  await assert.rejects(map('/b', 1, 1), busy);
  assert.equal(calls.length, 3);
  // Another file is not touched by it.
  assert.deepEqual(await map('/c', 1, 1), { start: 1, end: 1 });
  // An error without a kind is no missing file either.
  const plain = reader({ 'x /a': new Error('boom') });
  await assert.rejects(rangeMapper(plain.read, 'x', 'y')('/a', 1, 1), /boom/);
});
