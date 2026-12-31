import test from 'node:test';
import assert from 'node:assert/strict';
import { diffLines, diffHunks, literalsOf, renderHunk, splitLines, changedLines, mapRange, rangeMapper } from '../src/diff.mjs';

const lcs = (a, b) => {
  const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) table[i][j] = a[i - 1] === b[j - 1] ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1]);
  return table[a.length][b.length];
};
const randomFrom = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

test('line diffs rebuild both sides with the fewest edits', () => {
  const random = randomFrom(7);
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
  const random = randomFrom(11);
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

test('every hunk names the enclosing line that a search of its own through the rest of the file finds', () => {
  // The reference: for each hunk alone, the first line from the change on that can open a block, then the nearest one above that is indented less.
  const opensNothing = line => {
    const trimmed = line.trim();
    return !trimmed || /^(?:#|\/\/|\/\*|\*|--|;|<!--)/.test(trimmed) || /^[)\]}>]+[;,]?$/.test(trimmed) || /^(?:end|fi|done|esac)\b/.test(trimmed);
  };
  const indentOf = line => [...line.match(/^[ \t]*/)[0]].reduce((width, char) => width + (char === '\t' ? 4 : 1), 0);
  const enclosing = (rows, index, reach) => {
    const changed = rows.slice(index).find(row => !opensNothing(row.text));
    const reference = changed ? indentOf(changed.text) : 0;
    if (!reference) return '';
    for (let i = index - 1, seen = 0; i >= 0 && seen < reach; i--, seen++) {
      if (rows[i].kind !== '-' && !opensNothing(rows[i].text) && indentOf(rows[i].text) < reference) return rows[i].text.trim().slice(0, 160);
    }
    return '';
  };
  const random = randomFrom(23), pick = list => list[Math.floor(random() * list.length)];
  // A line that can open a block is numbered, so a title says which line it is.
  let number = 0;
  const quiet = ['', '   ', '# note', '    // note', '  * item', '-- note', '  }', '});', '    end'];
  const opening = [() => `section${++number}:`, () => `  def f${++number}():`, () => `\tstep${++number}()`, () => `      deep${++number}()`, () => `  long${++number} ${'x'.repeat(3000)}`];
  const line = share => random() < share ? pick(opening)() : pick(quiet);
  let titled = 0, untitled = 0, far = 0;
  for (let round = 0; round < 1500; round++) {
    const share = pick([0, 0.01, 0.1, 0.6]), end = pick(['\n', '\r\n']), titleReach = pick([400, 400, 30, 3]);
    const base = Array.from({ length: 1 + Math.floor(random() * pick([12, 120, 900])) }, () => line(share)), head = [...base];
    if (random() < 0.5) base[0] = head[0] = pick(opening)();
    const places = [0, head.length - 1, ...Array.from({ length: Math.floor(random() * 12) }, () => Math.floor(random() * head.length))];
    for (const at of places.slice(Math.floor(random() * 3))) head.splice(at, Math.floor(random() * 3), ...Array.from({ length: Math.floor(random() * 3) }, () => line(0.5)));
    // Without context, folding and a start that moves up to the block, each run of changed lines is one hunk with its title.
    const { hunks } = diffHunks(base.join(end), head.join(end), { before: 0, after: 0, headerReach: 0, titleReach, foldRepeats: Infinity });
    const a = splitLines(base.join(end)), b = splitLines(head.join(end));
    const rows = diffLines(a, b).map(op => ({ kind: op.kind, text: op.kind === '+' ? b[op.b] : a[op.a] }));
    const starts = rows.flatMap((row, index) => row.kind !== '=' && (index === 0 || rows[index - 1].kind === '=') ? [index] : []);
    const expected = starts.map(index => enclosing(rows, index, titleReach));
    assert.deepEqual(hunks.map(hunk => hunk.title), expected, `round ${round}`);
    titled += expected.filter(Boolean).length;
    untitled += expected.filter(title => !title).length;
    far += starts.filter((index, i) => expected[i] && !enclosing(rows, index, Math.min(titleReach, 100))).length;
  }
  assert.ok(titled > 1000 && untitled > 1000 && far > 20, `The sample holds hunks with a block, without one and with a distant one: ${titled}, ${untitled}, ${far}.`);
});

test('the search for the enclosing lines grows with the file, not with the file times its hunks', () => {
  // No line of the file can open a block, so the search from any change goes to the file's end; blank lines of some
  // length make that search the larger part of the time.
  const base = Array.from({ length: 10000 }, () => ' '.repeat(600)), text = base.join('\n');
  const letters = value => [...String(value)].map(digit => 'abcdefghij'[digit]).join('');
  const milliseconds = count => {
    const every = base.length / count;
    const head = base.flatMap((line, i) => i % every === 0 ? [`# ${letters(i)}`, line] : [line]).join('\n');
    const times = Array.from({ length: 5 }, () => {
      const started = performance.now(), { hunks } = diffHunks(text, head);
      const time = performance.now() - started;
      assert.equal(hunks.length, count, 'Every change is a hunk of its own.');
      return time;
    });
    // The fastest of the runs: what else the machine does only adds time.
    return Math.min(...times);
  };
  const few = milliseconds(20), many = milliseconds(400);
  assert.ok(many < 6 * few, `20 hunks took ${few.toFixed(1)} ms, 400 hunks of the same file ${many.toFixed(1)} ms.`);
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
  assert.equal(diffHunks(renamed.join('\n'), edited.join('\n')).hunks.filter(hunk => hunk.repeats).length, 0);
});

test('folding changed lines of 128 KB takes no time that grows with the square of their length, whichever quote stays open before many escaped ones', () => {
  for (const quote of ['"', "'"]) {
    // An open quote, then escaped ones only: each of them could start a string that has no end.
    const escaped = `{\\${quote}id\\${quote}:7,\\${quote}name\\${quote}:\\${quote}item\\${quote}},`.repeat(128 * 1024 / 32);
    const file = version => Array.from({ length: 3 }, (_, i) => [`value = ${version + i} ${quote}${escaped}`, ...Array(20).fill('same')]).flat().join('\n');
    const started = performance.now();
    const { hunks } = diffHunks(file(10), file(20));
    const took = performance.now() - started;
    assert.equal(hunks.filter(hunk => hunk.repeats === 1).length, 2);
    assert.deepEqual(hunks.at(-1).differences.slice(0, 2), ['10→12', '20→22']);
    // Milliseconds; the plain expression, which searches the rest of the line from every quote, needs more than a minute.
    assert.ok(took < 5000, `Folding three changes of a 128 KB line with an open ${quote} took ${Math.round(took)} ms.`);
  }
});

test('changed lines that are long and hold an escaped quote fold on what stands outside their strings and numbers, and a repeat names the literals that differ', () => {
  // Lines of some 400 characters with an escaped quote: the plain expression is not what reads their literals.
  const long = `say("it\\"s", ${'pad, '.repeat(80)}`, file = (...changes) => changes.flatMap(change => [change, ...Array(20).fill('same')]).join('\n');
  const folded = diffHunks(file(`${long}"one", 1)`, `${long}"two", 2)`, `${long}"three", 3)`), file(`${long}"uno", 10)`, `${long}"dos", 20)`, `${long}"tres", 30)`));
  assert.deepEqual(folded.hunks.map(hunk => [hunk.repeats, hunk.differences]),
    [[undefined, undefined], [1, ['"one"→"two"', '1→2', '"uno"→"dos"', '10→20']], [1, ['"one"→"three"', '1→3', '"uno"→"tres"', '10→30']]]);
  // What differs at a line's end outside every literal is another change: no hunk repeats one before it.
  const apart = diffHunks(file(`${long}alpha)`, `${long}beta)`, `${long}gamma)`), file(`${long}alpha())`, `${long}beta())`, `${long}gamma())`));
  assert.deepEqual(apart.hunks.map(hunk => hunk.repeats), [undefined, undefined, undefined]);
});

test('the literals of a line are the matches of one plain expression, whatever quotes, backslashes and digits it holds and however long it is', () => {
  const plain = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+(?:\.\d+)?\b/g;
  // The short line goes through the expression itself; a prefix or a middle without literals makes the same case a long one.
  const pad = ' pad'.repeat(100);
  const holds = text => {
    for (const line of [text, pad + text, `${text}${pad}${text}`]) {
      const { values, shape } = literalsOf(line);
      const expected = line.match(plain) ?? [];
      if (shape === line.replace(plain, '\u0000') && values.length === expected.length && values.every((value, i) => value === expected[i])) continue;
      assert.deepEqual({ values, shape }, { values: expected, shape: line.replace(plain, '\u0000') }, JSON.stringify(line));
    }
  };
  for (const text of ['', '""', "''", '"', "'", '\\', '"\\', '"a\\"', '"a\\\\"', '\\"a" 1', `"it's" 'say "x"'`, `"open 'closed' 1.5`, `'open "closed" 1.5`,
    '"\\" \\" 12 \'a\' \\"', '"\\"\\\n"a"', '"\\"\\\u2028"a" 2', '"\\"\\\r"b"', '"a\nb"', '1.2.3', '1.', '.5', '12a 1_0 0x1F 3é é3 ٣1 1😀', '"é\\😀"', "'\\'' 7 \\'8\\'"]) holds(text);
  // Every text of up to six of the characters that decide.
  const every = (text, left) => { holds(text); if (left) for (const char of ['"', "'", '\\', '1', '.', '\n']) every(text + char, left - 1); };
  every('', 6);
  const random = randomFrom(20261231), pieces = ['"', "'", '\\', '\\"', "\\'", '\\\\', '\\\n', '\\\u2028', '1', '2.5', '.', 'a', 'é', '😀', ' ', '\r', '""', "''"];
  for (let round = 0; round < 20_000; round++) holds(Array.from({ length: 1 + Math.floor(random() * 40) }, () => pieces[Math.floor(random() * pieces.length)]).join(''));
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
  // So it shows one whose neighbours changed places around it, though it reads the same at the same number: the lines
  // are those a session is shown, no finer.
  assert.deepEqual(of(['A', 'guard', 'B'], ['B', 'guard', 'A']), [[1, 2], [2, 3]]);
  // Of equal lines it is the one the diff shows, also where the one that stands reads the same at that number.
  assert.deepEqual(of(['open', 'pop', 'pop', 'close'], ['open', '', 'pop', '', 'close']), [[3], [2, 4]]);
  // They are the lines the edit script marks, whatever the two versions hold.
  const random = randomFrom(41);
  for (let round = 0; round < 1000; round++) {
    const [a, b] = [0, 1].map(() => Array.from({ length: Math.floor(random() * 12) }, () => 'abcd'[Math.floor(random() * 4)]));
    const ops = diffLines(a, b);
    assert.deepEqual(of(a, b), [ops.filter(op => op.kind === '-').map(op => op.a + 1), ops.filter(op => op.kind === '+').map(op => op.b + 1)], `${a.join('')} -> ${b.join('')}`);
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
  const before = splitLines('one\ntwo\nthree\nfour\n');
  // Unchanged, and moved by lines added above it.
  assert.deepEqual(mapRange(before, before, 2, 3), { start: 2, end: 3 });
  assert.deepEqual(mapRange(before, splitLines('new\nnewer\none\ntwo\nthree\nfour\n'), 2, 3), { start: 4, end: 5 });
  assert.deepEqual(mapRange(before, splitLines('two\nthree\nfour\n'), 2, 3), { start: 1, end: 2 }, 'Moved up by a deleted line above it.');
  assert.deepEqual(mapRange(before, splitLines('one\ntwo\nthree\nfour\nfive\n'), 4, 4), { start: 4, end: 4 }, 'A line added below changes nothing.');
  // A line of it changed, removed, or a line came in between.
  assert.deepEqual(mapRange(before, splitLines('one\nTWO\nthree\nfour\n'), 2, 3), { problem: 'changed' });
  assert.deepEqual(mapRange(before, splitLines('one\nthree\nfour\n'), 2, 3), { problem: 'changed' });
  assert.deepEqual(mapRange(before, splitLines('one\ntwo\ninserted\nthree\nfour\n'), 2, 3), { problem: 'changed' });
  assert.deepEqual(mapRange(before, splitLines('one\ntwo \nthree\nfour\n'), 2, 2), { problem: 'changed' }, 'Whitespace is part of a line.');
  // Line endings and a final newline are no change.
  assert.deepEqual(mapRange(splitLines('a\r\nb\r\n'), splitLines('a\nb'), 2, 2), { start: 2, end: 2 });
  // Not a range of the earlier text.
  for (const [start, end] of [[0, 1], [3, 2], [4, 5], [1.5, 2], [Number.NaN, 1]]) assert.deepEqual(mapRange(before, before, start, end), { problem: 'range' }, `${start}-${end}`);
  assert.deepEqual(mapRange([], [], 1, 1), { problem: 'range' });
  // Repeated text: where its occurrences changed, which copy was quoted cannot be told.
  const calls = splitLines('call()\ncall()\nend\n');
  assert.deepEqual(mapRange(calls, splitLines('call()\nend\n'), 1, 1), { problem: 'repeated' });
  assert.deepEqual(mapRange(calls, splitLines('call()\nend\n'), 2, 2), { problem: 'changed' });
  assert.deepEqual(mapRange(splitLines('a\ncall()\nb\n'), splitLines('call()\na\ncall()\nb\n'), 2, 2), { problem: 'repeated' }, 'A copy added above.');
  assert.deepEqual(mapRange(splitLines('a\ncall()\nb\n'), splitLines('a\ncall()\nb\ncall()\n'), 2, 2), { problem: 'repeated' }, 'A copy added below: the text occurs more often than before.');
  assert.deepEqual(mapRange(splitLines('a\ncall()\nb\ncall()\n'), splitLines('x\na\ncall()\nb\ncall()\n'), 4, 4), { start: 5, end: 5 }, 'The same occurrence, moved.');
  assert.deepEqual(mapRange(splitLines('call()\nx\ncall()\ny\n'), splitLines('x\ncall()\ny\ncall()\n'), 3, 3), { problem: 'repeated' }, 'As many copies as before, but the quoted one would land on another.');
  // Beyond the diff's limit only the common start and end are known.
  const many = Array.from({ length: 3000 }, (_, index) => `line ${index}`), changed = many.map((line, index) => (index % 2 ? `${line} changed` : line));
  assert.deepEqual(mapRange(many, changed, 1, 1), { start: 1, end: 1 });
  assert.deepEqual(mapRange(many, changed, 1001, 1001), { problem: 'limit' });
  assert.deepEqual(mapRange([...many, 'tail'], [...changed, 'tail'], 3001, 3001), { start: 3001, end: 3001 });
});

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

test('a range mapper that was asked for other ranges of a file answers of each what a comparison of its own answers', async () => {
  const random = randomFrom(23);
  const text = () => Array.from({ length: 1 + Math.floor(random() * 12) }, () => `${'abcd'[Math.floor(random() * 4)]}\n`).join('');
  const seen = { start: 0, changed: 0, repeated: 0, range: 0 };
  for (let round = 0; round < 300; round++) {
    const files = { 'x /a': text(), 'y /a': text(), 'x /b': text(), 'y /b': text() }, { read, calls } = reader(files), map = rangeMapper(read, 'x', 'y');
    for (let ask = 0; ask < 8; ask++) {
      const path = random() < 0.5 ? '/a' : '/b', start = 1 + Math.floor(random() * 6), end = start + Math.floor(random() * 3), at = JSON.stringify([files, path, start, end]);
      const before = splitLines(files[`x ${path}`]), after = splitLines(files[`y ${path}`]), answer = await map(path, start, end);
      assert.deepEqual(answer, mapRange(before, after, start, end), at);
      seen[answer.problem ?? 'start']++;
    }
    assert.ok(calls.length === new Set(calls).size, 'Each file is read once per commit.');
  }
  assert.ok(Object.values(seen).every(count => count > 100), JSON.stringify(seen));
});

test('a range mapper compares the two versions of a file once, however many of its ranges are asked, also at the same moment', async t => {
  // A comparison keeps its numbers in arrays of this type and makes at least one of them.
  const Original = globalThis.Int32Array;
  let made = 0;
  t.after(() => { globalThis.Int32Array = Original; });
  globalThis.Int32Array = class extends Original { constructor(...given) { super(...given); made++; } };
  const { read } = reader({ 'x /a': 'one\ntwo\nthree\nfour\n', 'y /a': 'new\none\ntwo\nTHREE\nfour\n', 'x /b': 'same\n', 'y /b': 'other\nsame\n' }), map = rangeMapper(read, 'x', 'y');
  assert.deepEqual(await Promise.all([map('/a', 1, 1), map('/a', 3, 3)]), [{ start: 2, end: 2 }, { problem: 'changed' }]);
  const once = made;
  assert.ok(once > 0);
  assert.deepEqual([await map('/a', 2, 2), await map('/a', 4, 4), await map('/a', 1, 1)], [{ start: 3, end: 3 }, { start: 5, end: 5 }, { start: 2, end: 2 }]);
  assert.equal(made, once, 'Another range of the file needs no comparison.');
  // The two ranges asked at the same moment were answered from one: as many arrays as a single one of them takes.
  made = 0;
  await rangeMapper(read, 'x', 'y')('/a', 1, 1);
  assert.equal(made, once);
  await map('/b', 1, 1);
  assert.ok(made > once, 'Another file is another comparison.');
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

test('the comparison of two versions stops at the same number of edits as the diff a session is shown', () => {
  // Every line differs but two in the middle, which changed places: a diff within its limit keeps one of the two and
  // shows the other as moved; past the limit it shows the whole middle as replaced, and neither is known to have changed.
  const long = (side, count, middle) => [...Array.from({ length: count }, (_, i) => `${side} ${i}`), ...middle, ...Array.from({ length: count }, (_, i) => `${side} ${i + count}`)];
  const stopped = [];
  for (const count of [400, 499, 500, 501, 750]) {
    const before = long('old', count, ['guard', 'step']), after = long('new', count, ['step', 'guard']);
    const whole = !diffLines(before, after).some(op => op.kind === '='), { removed, added } = changedLines(before, after);
    const moved = [removed, added].map(lines => [count + 1, count + 2].filter(line => lines.has(line)).length);
    assert.deepEqual(moved, whole ? [0, 0] : [1, 1], `${4 * count + 2} edits: the diff ${whole ? 'stopped' : 'did not stop'} at its limit.`);
    stopped.push(whole);
  }
  assert.deepEqual([stopped[0], stopped.at(-1)], [false, true], 'The versions stand on both sides of the limit.');
});
