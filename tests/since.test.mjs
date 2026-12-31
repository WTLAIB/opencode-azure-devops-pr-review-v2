import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { AzureError, buildSnapshot, changedFiles, listedFiles, namedPaths, renamedPaths } from '../src/azure.mjs';
import { rangeMapper } from '../src/diff.mjs';
import { LOCATION, SinceRefusal, carryFindings, earlierCopy, earlierReview, fixedComments, markUnchangedCode, prepareSince, replacedFiles, reviewScope, sameCode, sameFingerprint, sameList } from '../src/since.mjs';

const hex = text => createHash('sha1').update(String(text)).digest('hex');
// Azure DevOps writes a change entry's blob IDs in upper case (measured on a test PR); commits are compared in lower case.
const blob = text => hex(`blob ${text}`).toUpperCase();
const commit = text => hex(`commit ${text}`);

/**
 * An entry of a change list as Azure DevOps writes it (measured): an edit has both blob IDs, an add only the one at
 * the source commit, a rename both and the earlier path, and a delete no path of its own: the file's path as
 * `originalPath` and the blob at the common commit alone. `item` sets fields of the entry's item as they are given
 * (`undefined` takes one away).
 */
function entry(path, { type = 'edit', head = `${path} head`, base = `${path} base`, from, item = {} } = {}) {
  const types = type.split(/[\s,]+/).filter(Boolean);
  if (types.length === 1 && types[0] === 'delete') return { changeType: type, item: { gitObjectType: 'blob', originalObjectId: blob(base), ...item }, originalPath: path };
  return { changeType: type, item: { gitObjectType: 'blob', path, objectId: blob(head), ...(types.includes('add') ? {} : { originalObjectId: blob(base) }), ...item }, ...(from ? { originalPath: from } : {}) };
}
const only = (path, options) => listedFiles([entry(path, options)]).get(path);

// ------------------------------------------------------------------ fingerprints and lists

test('a fingerprint is the path, the change types, the earlier path and the blob IDs of the sides an entry has', () => {
  const same = (a, b) => sameFingerprint(a, b) && sameFingerprint(b, a);
  const differ = (a, b, what) => { assert.equal(sameFingerprint(a, b), false, what); assert.equal(sameFingerprint(b, a), false, what); };
  const a = '/src/a.js', renamed = { type: 'edit, rename', from: '/src/old.js' };
  assert.ok(same(only(a), only(a)));
  assert.ok(same(only(a, renamed), only(a, { ...renamed, type: 'rename, edit' })), 'The change types are a set.');
  // Exactly one part differs.
  differ(only(a), only(a, { head: 'another' }), 'the blob at the source commit');
  differ(only(a), only(a, { base: 'another' }), 'the blob at the common commit');
  differ(only(a, renamed), only(a, { ...renamed, type: 'rename' }), 'the change types');
  differ(only(a, renamed), only(a, { ...renamed, from: '/src/older.js' }), 'the earlier path');
  differ(only(a, renamed), only(a, { type: 'edit, rename' }), 'an earlier path in one entry alone');
  differ(only(a), only('/src/A.js', { head: `${a} head`, base: `${a} base` }), 'the path, compared exactly');
  // The sides an entry has by its types: an added file has none at the common commit, a deleted one none at the source commit.
  assert.ok(same(only(a, { type: 'add' }), only(a, { type: 'add' })));
  assert.ok(same(only(a, { type: 'delete' }), only(a, { type: 'delete' })));
  assert.deepEqual(only(a, { type: 'delete' }), { path: a, changeType: ['delete'], base: blob(`${a} base`) }, 'A deleted file is listed under its own path, with the blob it had.');
  differ(only(a, { type: 'add' }), only(a, { type: 'add', head: 'another' }), 'an added file with other content');
  differ(only(a, { type: 'delete' }), only(a, { type: 'delete', base: 'another' }), 'a deleted file that had other content');
  const extra = only(a, { type: 'add', item: { originalObjectId: blob('x') } });
  differ(extra, extra, 'an ID on a side the entry lacks by its types');
  const neither = only(a, { type: 'add, delete', item: { objectId: undefined } });
  differ(neither, neither, 'an entry that has no side');
  // An ID that is missing, or is no blob ID, is never read as equal.
  for (const [what, item] of [['no ID at the source commit', { objectId: undefined }], ['no ID at the common commit', { originalObjectId: undefined }],
    ['an ID of 39 digits', { objectId: blob('x').slice(1) }], ['an ID of 41 digits', { originalObjectId: `${blob('x')}0` }],
    ['an ID that is no hexadecimal number', { objectId: `G${blob('x').slice(1)}` }], ['an ID that is no text', { objectId: 7 }]]) {
    differ(only(a, { item }), only(a, { item }), what);
  }
  // IDs are equal as written: nothing is concluded from the same digits in another case.
  const lower = { objectId: blob(`${a} head`).toLowerCase(), originalObjectId: blob(`${a} base`).toLowerCase() };
  assert.ok(same(only(a, { item: lower }), only(a, { item: lower })));
  differ(only(a), only(a, { item: lower }), 'the same ID in another case');
  // A type beyond add, edit, delete and rename, and an entry without a type.
  differ(only(a, { type: 'edit, encoding' }), only(a, { type: 'edit, encoding' }), 'a type that is none of the four');
  differ(only(a, { type: '' }), only(a, { type: '' }), 'no type');
  // A path that a list gives twice has no fingerprint in that list.
  const twice = listedFiles([entry(a), entry(a)]).get(a);
  assert.equal(twice.repeated, true);
  differ(twice, only(a), 'a path listed twice');
  for (const none of [undefined, null]) differ(only(a), none, 'no entry');
});

test('the list a review saved is the list as Azure DevOps gives it now where the same paths have the same types and earlier paths, in any order', () => {
  const entries = [entry('/a.js'), entry('/b.js', { type: 'add' }), entry('/c.js', { type: 'edit, rename', from: '/old/c.js' }), entry('/d.js', { type: 'delete' })];
  const saved = [...changedFiles(entries).values()];
  assert.deepEqual(saved.map(file => file.path), ['/a.js', '/b.js', '/c.js', '/d.js']);
  assert.equal(sameList(saved, listedFiles(entries)), true);
  assert.equal(sameList(saved, listedFiles([...entries].reverse())), true, 'A list read in pages comes in another order than the same list read at once.');
  assert.equal(sameList(saved, listedFiles([entry('/a.js', { head: 'another', base: 'another' }), ...entries.slice(1)])), true, 'A saved list holds no blob IDs: the fingerprints compare those.');
  assert.equal(sameList(saved, listedFiles(entries.slice(1))), false, 'one entry fewer');
  assert.equal(sameList(saved, listedFiles([...entries, entry('/e.js')])), false, 'one entry more');
  assert.equal(sameList(saved, listedFiles([entry('/a.js', { type: 'add' }), ...entries.slice(1)])), false, 'another type');
  assert.equal(sameList(saved, listedFiles([...entries.slice(0, 2), entry('/c.js', { type: 'edit, rename', from: '/older/c.js' }), entries[3]])), false, 'another earlier path');
  assert.equal(sameList(saved, listedFiles([...entries.slice(0, 2), entry('/c.js', { type: 'edit, rename' }), entries[3]])), false, 'no earlier path where the saved list has one');
  assert.equal(sameList(saved, listedFiles([entry('/A.js'), ...entries.slice(1)])), false, 'a path in another case');
  assert.equal(sameList([...saved, saved[0]], listedFiles([...entries, entry('/e.js')])), false, 'a saved list that gives a path twice');
  assert.equal(sameList([], new Map()), true);
});

// ------------------------------------------------------------------ which files are reviewed now

const scopeOf = (x, y, { between = null, covered = () => true } = {}) => reviewScope({ listX: listedFiles(x), listY: listedFiles(y),
  named: between ? new Set(namedPaths(between)) : null, renames: between ? renamedPaths(between) : [], covered });

test('a file is carried only where its fingerprint is the earlier one, the comparison of the iterations does not name it, no other file stands at its path and every pass covered it', () => {
  const a = entry('/a.js'), b = entry('/b.js', { type: 'add' }), c = entry('/c.js', { type: 'edit, rename', from: '/old/c.js' });
  // Each case gives the whole set that is reviewed now; every other file of the later list is carried.
  const check = (what, x, y, reviewed, options) => {
    const all = [...listedFiles(y).keys()];
    assert.deepEqual(scopeOf(x, y, options), { reviewed, carried: all.filter(path => !reviewed.includes(path)) }, what);
  };
  check('every file qualifies', [a, b, c], [a, b, c], []);
  check('every file qualifies, with a comparison that names none of them', [a, b, c], [a, b, c], [], { between: [entry('/elsewhere.js')] });
  assert.deepEqual(scopeOf([a, b, c], [c, a, b]), { reviewed: [], carried: ['/c.js', '/a.js', '/b.js'] }, 'Both lists follow the order of the later list.');
  // Exactly one part of a fingerprint differs.
  check('the blob at the source commit', [a, b, c], [entry('/a.js', { head: 'new' }), b, c], ['/a.js']);
  check('the blob at the common commit', [a, b, c], [entry('/a.js', { base: 'new' }), b, c], ['/a.js']);
  check('the change types', [a, b, c], [a, b, entry('/c.js', { type: 'rename', from: '/old/c.js' })], ['/c.js']);
  check('the earlier path', [a, b, c], [a, b, entry('/c.js', { type: 'edit, rename', from: '/older/c.js' })], ['/c.js']);
  const noId = entry('/a.js', { item: { objectId: undefined } }), odd = entry('/a.js', { type: 'edit, encoding' });
  check('an ID is missing in both lists', [noId, b, c], [noId, b, c], ['/a.js']);
  check('a type that is none of the four, in both lists', [odd, b, c], [odd, b, c], ['/a.js']);
  check('a path the later list gives twice', [a, b, c], [a, a, b, c], ['/a.js']);
  check('a path the earlier list gives twice', [a, a, b, c], [a, b, c], ['/a.js']);
  check('a path in another case', [entry('/A.js', { head: '/a.js head', base: '/a.js base' }), b, c], [a, b, c], ['/a.js']);
  check('a path that is new', [a, b], [a, b, c], ['/c.js']);
  // The comparison of the two iterations is a second witness: a file it names is reviewed now, whatever the fingerprints say.
  check('only the comparison lists the file', [a, b, c], [a, b, c], ['/a.js'], { between: [entry('/a.js', { head: 'h', base: 'b' })] });
  check('the comparison names the file\'s earlier path', [a, b, c], [a, b, c], ['/c.js'], { between: [entry('/x.js', { type: 'rename', from: '/old/c.js' })] });
  for (const [what, named] of [['as an entry\'s path', { changeType: 'edit', item: { path: '/b.js' } }], ['as an entry\'s earlier path', { changeType: 'rename', item: { path: '/z.js' }, originalPath: '/b.js' }],
    ['as the earlier path of an entry\'s item', { changeType: 'rename', item: { path: '/z.js', originalPath: '/b.js' } }], ['as the path of a deleted file', { changeType: 'delete', item: {}, originalPath: '/b.js' }]]) {
    check(`the comparison names the file ${what}`, [a, b, c], [a, b, c], ['/b.js'], { between: [named] });
  }
  // Coverage: one pass that did not cover a file, and an answer that is not exactly yes.
  check('one pass did not cover it', [a, b, c], [a, b, c], ['/b.js'], { covered: path => path !== '/b.js' });
  check('coverage that is not said', [a, b, c], [a, b, c], ['/a.js', '/b.js', '/c.js'], { covered: () => 1 });
  // Another file at the path.
  check('a rename whose old path another entry took', [a], [entry('/n.js', { type: 'rename', from: '/a.js', head: '/a.js head', base: '/a.js base' }), entry('/a.js', { type: 'add', head: 'fresh' })], ['/n.js', '/a.js']);
  check('the same fingerprint, and the later list alone gives the path as another entry\'s earlier path', [a, b], [a, b, entry('/copy.js', { type: 'rename', from: '/a.js' })], ['/a.js', '/copy.js']);
  check('the same fingerprint, and both lists give the path as another entry\'s earlier path', [a, entry('/copy.js', { type: 'rename', from: '/a.js' })], [a, entry('/copy.js', { type: 'rename', from: '/a.js' })], []);
  check('the same fingerprint, and the comparison names a rename from the path', [a, b], [a, b], ['/a.js'], { between: [{ changeType: 'rename', item: { path: '/q.js' }, originalPath: '/a.js' }] });
  // Without a comparison (the same iteration) the fingerprints and the coverage decide alone.
  assert.deepEqual(reviewScope({ listX: listedFiles([a, b]), listY: listedFiles([a, entry('/b.js', { type: 'add', head: 'new' })]), covered: () => true }), { reviewed: ['/b.js'], carried: ['/a.js'] });
});

test('the scope of random pairs of lists is what the rule gives when it is written out over the raw entries', () => {
  // The rule of F once more, in plain steps over Azure DevOps' entries, without the module's own helpers.
  const DIGITS = '0123456789abcdefABCDEF';
  const isId = value => typeof value === 'string' && value.length === 40 && [...value].every(digit => DIGITS.includes(digit));
  const pathOf = e => e.item.path ?? e.originalPath;
  const earlierOf = e => { const earlier = e.originalPath ?? e.item.originalPath; return earlier && earlier !== pathOf(e) ? earlier : null; };
  const typesOf = e => [...new Set(String(e.changeType).split(/[\s,]+/).filter(Boolean))].sort();
  const sameEntry = (p, q) => {
    const types = typesOf(p);
    if (!types.length || types.join() !== typesOf(q).join() || types.some(type => !['add', 'edit', 'delete', 'rename'].includes(type))) return false;
    if (earlierOf(p) !== earlierOf(q)) return false;
    const head = !types.includes('delete'), base = !types.includes('add');
    if (!head && !base) return false;
    const side = (has, key) => (has ? isId(p.item[key]) && p.item[key] === q.item[key] : typeof p.item[key] !== 'string' && typeof q.item[key] !== 'string');
    return side(head, 'objectId') && side(base, 'originalObjectId');
  };
  const plain = (x, y, between, covered) => {
    const reviewed = [], carried = [];
    const names = e => [...new Set([e.item.path, e.originalPath, e.item.originalPath].filter(Boolean))];
    const earlierPaths = (list, path) => { const found = list.filter(e => pathOf(e) === path).map(earlierOf); return [...new Set(found.length ? found : [null])].sort().join('|'); };
    const leftFrom = (list, path) => list.some(e => earlierOf(e) === path);
    for (const path of [...new Set(y.map(pathOf))]) {
      const was = x.filter(e => pathOf(e) === path), is = y.filter(e => pathOf(e) === path);
      const unchanged = was.length === 1 && is.length === 1 && sameEntry(was[0], is[0]);
      const witnessed = (between ?? []).some(e => names(e).includes(path) || (earlierOf(is[0]) !== null && names(e).includes(earlierOf(is[0]))));
      const replaced = earlierPaths(x, path) !== earlierPaths(y, path) || (leftFrom(y, path) && !leftFrom(x, path))
        || (between ?? []).some(e => names(e).length > 1 && names(e).includes(path));
      (unchanged && !witnessed && !replaced && covered.has(path) ? carried : reviewed).push(path);
    }
    return { reviewed, carried };
  };

  let seed = 20261207;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = list => list[Math.floor(random() * list.length)];
  const PATHS = ['/a', '/b', '/c', '/d', '/e'];
  const TYPES = ['edit', 'edit', 'edit', 'edit', 'add', 'delete', 'rename', 'edit, rename', 'edit, encoding'];
  const generated = () => {
    const path = pick(PATHS), type = pick(TYPES), renames = type.includes('rename');
    const made = entry(path, { type, head: pick(['1', '2']), base: pick(['1', '2']), ...(renames || random() < 0.1 ? { from: pick(PATHS) } : {}) });
    if (random() < 0.06) delete made.item.objectId;
    if (random() < 0.06) delete made.item.originalObjectId;
    if (random() < 0.04 && made.originalPath && made.item.path) { made.item.originalPath = made.originalPath; delete made.originalPath; }
    return made;
  };
  let carriedFiles = 0, reviewedFiles = 0, witnessedRounds = 0;
  for (let round = 0; round < 6000; round++) {
    const x = Array.from({ length: 1 + Math.floor(random() * 4) }, generated);
    // The later list keeps most entries as they are, so that the rule's other conditions are reached.
    const y = [...x.filter(() => random() < 0.85).map(e => (random() < 0.8 ? structuredClone(e) : generated())), ...Array.from({ length: Math.floor(random() * 2) }, generated)];
    if (!y.length) continue;
    const between = random() < 0.4 ? null : Array.from({ length: Math.floor(random() * 2.4) }, generated);
    const covered = new Set(PATHS.filter(() => random() < 0.85));
    const expected = plain(x, y, between, covered);
    const got = reviewScope({ listX: listedFiles(x), listY: listedFiles(y), named: between ? new Set(namedPaths(between)) : null, renames: between ? renamedPaths(between) : [], covered: path => covered.has(path) });
    assert.deepEqual(got, expected, JSON.stringify({ x, y, between, covered: [...covered] }));
    carriedFiles += expected.carried.length; reviewedFiles += expected.reviewed.length; witnessedRounds += between?.length ? 1 : 0;
  }
  assert.ok(carriedFiles > 1500 && reviewedFiles > 1500 && witnessedRounds > 1000, `The lists reach both outcomes (${carriedFiles} carried, ${reviewedFiles} reviewed, ${witnessedRounds} rounds with a comparison).`);
});

test('the lists give a reason to doubt which file a path holds in three ways, and a rename that both list alike is none of them', () => {
  const replaced = (x, y, between = []) => replacedFiles({ listX: listedFiles(x), listY: listedFiles(y), renames: renamedPaths(between) });
  const a = entry('/a.js'), moved = entry('/b.js', { type: 'rename', from: '/a.js' });
  // The entries of the path do not agree on an earlier path.
  assert.equal(replaced([a], [entry('/a.js', { type: 'edit, rename', from: '/z.js' })])('/a.js'), true, 'a file was renamed onto the path');
  assert.equal(replaced([moved], [entry('/c.js', { type: 'rename', from: '/a.js' }), entry('/b.js', { type: 'add' })])('/b.js'), true, 'the renamed file moved on and another took its place');
  assert.equal(replaced([moved], [entry('/b.js', { type: 'rename', from: '/other.js' })])('/b.js'), true, 'another earlier path');
  assert.equal(replaced([moved], [])('/b.js'), true, 'a path the later list no longer holds names no earlier path there');
  // The path is, in the later list alone, the earlier path of an entry of another path.
  assert.equal(replaced([a], [a, moved])('/a.js'), true, 'the file went elsewhere');
  assert.equal(replaced([], [entry('/lib/v.js', { type: 'rename', from: '/lib/u.js' })])('/lib/u.js'), true, 'a file that no list held before went elsewhere');
  assert.equal(replaced([a, moved], [a, moved])('/a.js'), false, 'both lists say that it went elsewhere: nothing happened since');
  // An entry of the comparison names the path and another path.
  assert.equal(replaced([a], [a], [{ changeType: 'rename', item: { path: '/q.js' }, originalPath: '/a.js' }])('/a.js'), true, 'a rename from the path');
  assert.equal(replaced([a], [a], [{ changeType: 'rename', item: { path: '/a.js' }, originalPath: '/q.js' }])('/a.js'), true, 'a rename onto the path');
  assert.equal(replaced([a], [a], [{ changeType: 'edit', item: { path: '/a.js' }, originalPath: '/a.js' }])('/a.js'), false, 'an entry that names the path alone is an edit of the file');
  for (const named of [[['/a.js']], [['/a.js', '/a.js']], [[]]]) assert.equal(replacedFiles({ listX: listedFiles([a]), listY: listedFiles([a]), renames: named })('/a.js'), false, 'an entry that names one path, however often');
  assert.equal(replacedFiles({ listX: listedFiles([a]), listY: listedFiles([a]), renames: [['/a.js'], ['/q.js', '/a.js']] })('/a.js'), true);
  // Where the lists say nothing of the kind, the path is the file.
  assert.equal(replaced([a], [entry('/a.js', { head: 'new' })])('/a.js'), false);
  assert.equal(replaced([moved], [entry('/b.js', { type: 'edit, rename', from: '/a.js', head: 'new' })])('/b.js'), false, 'a rename that both lists give alike');
  assert.equal(replaced([], [])('/outside.js'), false, 'a file outside both lists');
  // A path that a list gives twice: the earlier paths of all its entries count.
  assert.equal(replaced([a, entry('/a.js', { type: 'rename', from: '/z.js' })], [a])('/a.js'), true);
  assert.equal(replaced([a, entry('/a.js', { type: 'rename', from: '/z.js' })], [entry('/a.js', { type: 'rename', from: '/z.js' }), a])('/a.js'), false);
});

// ------------------------------------------------------------------ the earlier review

const settingsNow = (change = () => {}) => {
  const settings = { outputLanguage: 'en', models: { review: { reviewers: ['p/a', 'p/b#high'], rater: '' }, deep: { reviewers: ['p/d'], rater: 'p/r' }, quick: { reviewers: ['p/q'], rater: false } } };
  change(settings);
  return settings;
};
const prNow = { organization: 'org', repositoryId: 'repo-1', prId: 7 };
function savedReview(id, change = () => {}) {
  const review = { id, status: 'COMPLETE', profile: 'review', verification: 'none', completedAt: '2026-12-01T00:00:00.000Z', outputLanguage: 'en',
    method: { kind: 'reviewers', version: 1, requested: ['p/a', 'p/b#high'], rating: { state: 'first', model: 'p/a' } },
    snapshot: { organization: 'org', repositoryId: 'repo-1', prId: 7, files: [], changes: [] }, final: { dispositions: [] } };
  change(review);
  return review;
}
const chosen = (reviews, { profile = 'review', settings = settingsNow(), snapshot = prNow } = {}) => earlierReview(reviews, { snapshot, profile, settings })?.id ?? null;

test('the earlier review is of this pipeline, PR and mode, made with the reviewer list, the rating and the language the settings give now', () => {
  assert.equal(chosen([savedReview('aaaaaaaa')]), 'aaaaaaaa');
  const refused = [
    ['another mode', r => { r.profile = 'deep'; }],
    ['a reviewer list that differs in one entry', r => { r.method.requested = ['p/a', 'p/c#high']; }],
    ['a reviewer list in another order', r => { r.method.requested = ['p/b#high', 'p/a']; }],
    ['a reviewer list that differs in a variant', r => { r.method.requested = ['p/a', 'p/b']; }],
    ['a shorter reviewer list', r => { r.method.requested = ['p/a']; }],
    ['a longer reviewer list', r => { r.method.requested = ['p/a', 'p/b#high', 'p/a']; }],
    ['another rater', r => { r.method.rating = { state: 'named', model: 'p/x' }; }],
    ['a rating that was off', r => { r.method.rating = { state: 'off' }; }],
    ['another output language', r => { r.outputLanguage = 'zh-TW'; }],
    ['a PR of the same number in another repository', r => { r.snapshot.repositoryId = 'repo-2'; }],
    ['a PR of the same number in another organization', r => { r.snapshot.organization = 'other'; }],
    ['another PR of the repository', r => { r.snapshot.prId = 8; }],
    ['a review that is not complete', r => { r.status = 'PARTIAL'; }],
    ['a review whose findings a verifier confirmed (0.4.x)', r => { delete r.method; r.verification = 'independent'; }],
    ['a method of a later version', r => { r.method.version = 4; }],
    ['a version-2 record that does not say what it builds on', r => { r.method.version = 2; }],
    // A record that lacks one of the facts is no candidate.
    ['no reviewer list', r => { delete r.method.requested; }],
    ['no record of the rating', r => { delete r.method.rating; }],
    ['a rating without its model', r => { r.method.rating = { state: 'first' }; }],
    ['a rating of an unknown state', r => { r.method.rating = { state: 'later', model: 'p/a' }; }],
    ['no output language', r => { delete r.outputLanguage; }],
    ['no time of completion', r => { delete r.completedAt; }],
    ['no ID', r => { delete r.id; }],
    ['no snapshot', r => { delete r.snapshot; }],
    ['no repository ID', r => { delete r.snapshot.repositoryId; }],
    ['no PR number', r => { r.snapshot.prId = '7'; }],
  ];
  for (const [what, change] of refused) assert.equal(chosen([savedReview('aaaaaaaa', change)]), null, what);
  assert.equal(chosen([savedReview('aaaaaaaa')], { settings: settingsNow(s => { s.models.review.rater = false; }) }), null, 'the rating switched off since');
  assert.equal(chosen([savedReview('aaaaaaaa', r => { r.method.rating = { state: 'off' }; })], { settings: settingsNow(s => { s.models.review.rater = false; }) }), 'aaaaaaaa', 'off in both');
  assert.equal(chosen([savedReview('aaaaaaaa')], { settings: settingsNow(s => { s.models.review.rater = 'p/r'; }) }), null, 'a rater named since');
  assert.equal(chosen([savedReview('aaaaaaaa')], { settings: settingsNow(s => { s.models.review.reviewers = ['p/b#high', 'p/a']; }) }), null, 'the reviewer list changed since, and with it the model that rates by default');
  assert.equal(chosen([savedReview('aaaaaaaa')], { snapshot: { ...prNow, repositoryId: undefined } }), null, 'a snapshot without a repository ID');
  // The same rater, named in one and taken by default in the other.
  assert.equal(chosen([savedReview('aaaaaaaa', r => { r.method.rating = { state: 'named', model: 'p/a' }; })]), 'aaaaaaaa');
  assert.equal(chosen([savedReview('aaaaaaaa')], { settings: settingsNow(s => { s.models.review.rater = 'p/a'; }) }), 'aaaaaaaa');
  // Organization and repository ID are compared as Azure DevOps compares them, without case.
  assert.equal(chosen([savedReview('aaaaaaaa', r => { r.snapshot.organization = 'ORG'; r.snapshot.repositoryId = 'REPO-1'; })]), 'aaaaaaaa');
  // A review made with --since is a review to build on like any other: one whose record names the review it builds
  // on and that review's commit, each by its form. Any other version-2 record is of no known kind.
  const built = since => savedReview('aaaaaaaa', r => { r.method.version = 2; r.method.since = since; });
  assert.equal(chosen([built({ review: 'bbbbbbbb', commit: 'c'.repeat(40) })]), 'aaaaaaaa');
  for (const since of [{}, { review: 'bbbbbbbb' }, { commit: 'c'.repeat(40) }, { review: 'bbbbbbbb', commit: 'c'.repeat(12) }, { review: 12345678, commit: 'c'.repeat(40) }, { review: 'bbbbbbbb', commit: ['c'.repeat(40)] },
    { review: 'BBBBBBBB', commit: 'c'.repeat(40) }, [{ review: 'bbbbbbbb', commit: 'c'.repeat(40) }], 'bbbbbbbb', null]) {
    assert.equal(chosen([built(since)]), null, JSON.stringify(since));
  }
  // Each mode has its own reviews.
  const deep = savedReview('dddddddd', r => { r.profile = 'deep'; r.method.requested = ['p/d']; r.method.rating = { state: 'named', model: 'p/r' }; });
  const quick = savedReview('eeeeeeee', r => { r.profile = 'quick'; r.method.requested = ['p/q']; r.method.rating = { state: 'off' }; });
  assert.equal(chosen([savedReview('aaaaaaaa'), deep, quick], { profile: 'deep' }), 'dddddddd');
  assert.equal(chosen([savedReview('aaaaaaaa'), deep, quick], { profile: 'quick' }), 'eeeeeeee');
  assert.equal(chosen([], {}), null);
});

test('the earlier review is the one completed last among those that qualify; one that does not qualify is passed over, and an older one is never tried for another reason', () => {
  const at = (id, time, change = () => {}) => savedReview(id, r => { r.completedAt = time; change(r); });
  const first = at('aaaaaaaa', '2026-12-01T00:00:00.000Z'), second = at('bbbbbbbb', '2026-12-02T00:00:00.000Z'), third = at('cccccccc', '2026-12-03T00:00:00.000Z');
  assert.equal(chosen([first, second, third]), 'cccccccc');
  assert.equal(chosen([third, first, second]), 'cccccccc', 'The order in which a process holds its reviews decides nothing.');
  assert.equal(chosen([at('aaaaaaaa', '2026-12-02T00:00:00.000Z'), second]), 'bbbbbbbb', 'Equal times: the greater ID.');
  assert.equal(chosen([second, at('aaaaaaaa', '2026-12-02T00:00:00.000Z')]), 'bbbbbbbb');
  // A newer review that does not qualify stands before an older one that does: the older one is chosen.
  assert.equal(chosen([first, second, at('cccccccc', '2026-12-03T00:00:00.000Z', r => { r.profile = 'deep'; })]), 'bbbbbbbb');
  assert.equal(chosen([first, at('bbbbbbbb', '2026-12-02T00:00:00.000Z', r => { r.outputLanguage = 'zh-TW'; }), at('cccccccc', '2026-12-03T00:00:00.000Z', r => { r.status = 'PARTIAL'; })]), 'aaaaaaaa');
  // Whether the chosen one can be built on is asked afterwards: its own state does not send the choice to an older review.
  assert.equal(chosen([first, at('cccccccc', '2026-12-03T00:00:00.000Z', r => { r.snapshot.filesComplete = false; r.snapshot.baseKind = 'target'; })]), 'cccccccc');
  // Also a record that does not hold its files or its findings: it is the latest review of its kind, and it is
  // refused as such (`prepareSince`), never passed over for an older one.
  for (const [what, change] of [['no list of files', r => { delete r.snapshot.files; }], ['no change list', r => { delete r.snapshot.changes; }], ['no findings on record', r => { delete r.final.dispositions; }], ['no result on record', r => { delete r.final; }]]) {
    assert.equal(chosen([first, second, at('cccccccc', '2026-12-03T00:00:00.000Z', change)]), 'cccccccc', what);
    assert.equal(chosen([at('cccccccc', '2026-12-03T00:00:00.000Z', change)]), 'cccccccc', what);
  }
});

test('what a run takes of the earlier review is a copy: nothing that happens to the review afterwards reaches it', () => {
  const review = savedReview('aaaaaaaa', r => {
    r.final = { dispositions: [{ id: 'F-1', status: 'REPORTED', finding: { location: '/a.js:1' } }], coverageSummary: { complete: true }, fileCoverage: { passes: [{ pass: 1, files: ['/a.js'] }], gaps: [] }, report: 'not taken' };
    r.adjustments = { excluded: ['F-1'], severity: {} };
    r.provenance = { stages: [{ model: 'p/a' }, { model: '' }, {}, { model: 'p/b#high' }] };
    r.plan = { comments: [] };
  });
  const copy = earlierCopy(review, [{ marker: 'm', thread: 3, findings: ['F-1'] }]);
  assert.deepEqual(Object.keys(copy).sort(), ['adjustments', 'comments', 'final', 'id', 'method', 'models', 'snapshot']);
  assert.deepEqual(Object.keys(copy.final).sort(), ['coverageSummary', 'dispositions', 'fileCoverage']);
  assert.deepEqual(copy.models, ['p/a', 'p/b#high']);
  const before = structuredClone(copy);
  review.final.dispositions[0].finding.location = '/other.js:9';
  review.final.dispositions.push({ id: 'F-2' });
  review.adjustments.excluded.push('F-2');
  review.snapshot.files.push('/later.js');
  review.method.requested.push('p/later');
  assert.deepEqual(copy, before);
  // A review without adjustments, coverage lists or stages gives none.
  const bare = earlierCopy(savedReview('bbbbbbbb'), undefined);
  assert.deepEqual([bare.adjustments, bare.final.coverageSummary, bare.final.fileCoverage, bare.models, bare.comments], [null, null, null, [], null]);
});

// ------------------------------------------------------------------ carried findings

const X = commit('X'), Y = commit('Y');
const lines = (...rows) => `${rows.join('\n')}\n`;
const numbered = (count, change = {}) => Array.from({ length: count }, (_, index) => change[index + 1] ?? `line ${index + 1}`);
const reported = (id, location, more = {}) => ({ id, status: 'REPORTED', inline: true, sessions: ['1/1 pass 1'], ...more, finding: { id, severity: 'medium', location, summary: `Summary of ${id}.`, evidence: `Evidence of ${id}.` } });

/** What becomes of an earlier review's rows over the lists and the files' bytes at X and Y (against B then, `base` now); `reads` names every file read. */
async function carry({ x, y, between = [], rows, at = {}, method, head = Y, base = commit('B2'), baseThen }) {
  const reads = [];
  const read = async (path, version) => {
    const where = version === X ? 'X' : 'Y';
    reads.push(`${where} ${path}`);
    const file = at[where]?.[path];
    if (file instanceof Error) throw file;
    if (file === undefined) throw new AzureError(`No file at ${path}.`, { kind: 'not-found' });
    return typeof file === 'string' ? { path, version, latin1: file } : { path, version, ...file };
  };
  const result = await carryFindings({ earlier: { id: 'aaaaaaaa', snapshot: { head: X, base: commit('B') }, method, final: { dispositions: rows } }, head, base, baseThen, listX: listedFiles(x), listY: listedFiles(y), renames: renamedPaths(between),
    changes: [...changedFiles(y).values()], map: rangeMapper(read, X, Y) });
  return { ...result, reads };
}
/** Each row's fate in a word: the lines it has now where they are shown unchanged, its file alone where they are not, each with the place it had; or why it was retired. */
const fates = result => Object.fromEntries([
  ...result.rows.map(row => [row.id, row.status === 'REPORTED' ? `${result.placed.has(row.id) ? 'carried' : 'file only'} ${row.finding.location}${row.carried.location ? `, was ${row.carried.location}` : ''}` : `alias of ${row.mergedInto}`]),
  ...result.retired.map(row => [row.id, `retired: ${row.reason}`]),
]);
/** The same of a run's result, whose `retired` holds the whole chain's. */
const fatesNow = result => fates({ ...result, retired: result.retired.filter(row => row.review === result.review) });

test('a finding on a file with the earlier fingerprint is carried as it is, on either side, without a read', async () => {
  const a = entry('/a.js'), renamed = entry('/new.js', { type: 'edit, rename', from: '/old.js' }), gone = entry('/gone.js', { type: 'delete' });
  const rows = [reported('F-1', '/a.js:3-4'), reported('F-2', 'base:/a.js:9', { inline: false }), reported('F-3', 'base:/old.js:2', { inline: false }), reported('F-4', '/new.js:7'),
    reported('F-5', 'base:/gone.js:1-3', { inline: false }), reported('F-6', 'head:/a.js:12'), reported('F-7', '/gone.js:1')];
  const result = await carry({ x: [a, renamed, gone], y: [gone, renamed, a], rows });
  assert.deepEqual(fates(result), { 'F-1': 'carried /a.js:3-4', 'F-2': 'carried base:/a.js:9', 'F-3': 'carried base:/old.js:2', 'F-4': 'carried /new.js:7', 'F-5': 'carried base:/gone.js:1-3', 'F-6': 'carried head:/a.js:12', 'F-7': 'carried /gone.js:1' });
  assert.deepEqual(result.reads, []);
  assert.deepEqual(result.rows.map(row => row.id), ['F-1', 'F-2', 'F-3', 'F-4', 'F-5', 'F-6', 'F-7'], 'In the earlier review\'s order.');
  // A carried row is the earlier row with the review it came from and where it was reported; its text, level and sessions are untouched.
  assert.deepEqual(result.rows[0], { ...rows[0], inline: true, carried: { review: 'aaaaaaaa', commit: X }, origin: { review: 'aaaaaaaa', commit: X, location: '/a.js:3-4' } });
  assert.notEqual(result.rows[0], rows[0]);
  // Whether a comment can stand inline is decided anew: a HEAD finding on a file of the later list that is not deleted.
  assert.deepEqual(result.rows.map(row => row.inline), [true, false, false, true, false, true, false]);
});

test('a HEAD finding on a file that changed has the lines it has now where each of its lines is unchanged, and its file alone otherwise', async () => {
  const file = numbered(40);
  const at = {
    X: { '/a.js': lines(...file), '/crlf.js': lines(...file), '/bom.js': lines(...file), '/twice.js': lines('a', 'unique', 'b', 'same', 'c'), '/less.js': lines('same', 'a', 'same', 'b'),
      '/big.js': lines(...numbered(2600)), '/bin.js': lines(...file), '/large.js': lines(...file), '/left.js': lines(...file), '/short.js': lines('one', 'two') },
    Y: { '/a.js': lines('new 1', 'new 2', ...numbered(40, { 20: 'line 20 changed' })), '/crlf.js': `${file.join('\r\n')}\r\n`, '/bom.js': `ï»¿${lines(...file)}`,
      '/twice.js': lines('a', 'unique', 'b', 'same', 'c', 'same'), '/less.js': lines('a', 'same', 'b'),
      '/big.js': lines(...numbered(2600).map((line, index) => (index >= 100 && index < 2400 ? `rewritten ${index}` : line))), '/bin.js': { binary: true }, '/large.js': { tooLarge: true }, '/short.js': lines('one', 'two') },
  };
  const changed = path => [entry(path), entry(path, { head: `${path} new` })];
  const paths = ['/a.js', '/crlf.js', '/bom.js', '/twice.js', '/less.js', '/big.js', '/bin.js', '/large.js', '/left.js', '/short.js'];
  const rows = [
    reported('F-1', '/a.js:3-4'), reported('F-2', '/a.js:19-21'), reported('F-3', '/a.js:20'), reported('F-4', '/a.js:30'),
    reported('F-5', '/crlf.js:5-6'), reported('F-6', '/bom.js:1'), reported('F-7', '/bom.js:2-3'),
    reported('F-8', '/twice.js:4'), reported('F-9', '/twice.js:2'), reported('F-10', '/less.js:3'),
    reported('F-11', '/big.js:400-401'), reported('F-12', '/big.js:5'), reported('F-13', '/big.js:2500'),
    reported('F-14', '/bin.js:2'), reported('F-15', '/large.js:2'), reported('F-16', '/left.js:2'), reported('F-17', '/short.js:2-3'), reported('F-18', '/short.js:2'),
  ];
  const result = await carry({ x: paths.map(path => changed(path)[0]), y: paths.filter(path => path !== '/left.js').map(path => changed(path)[1]).concat(entry('/left.js', { type: 'delete' })), rows, at });
  assert.deepEqual(fates(result), {
    'F-1': 'carried /a.js:5-6, was /a.js:3-4', // two lines were added above it
    'F-2': 'file only /a.js, was /a.js:19-21', // a line inside its range changed
    'F-3': 'file only /a.js, was /a.js:20',
    'F-4': 'carried /a.js:32, was /a.js:30',
    'F-5': 'carried /crlf.js:5-6', // another line ending does not make a line differ
    'F-6': 'file only /bom.js, was /bom.js:1', // a byte order mark does
    'F-7': 'carried /bom.js:2-3',
    'F-8': 'file only /twice.js, was /twice.js:4', // its text stands once more elsewhere
    'F-9': 'carried /twice.js:2',
    'F-10': 'file only /less.js, was /less.js:3', // its text stands once less
    'F-11': 'file only /big.js, was /big.js:400-401', // inside an edit beyond the diff's limit (2,300 lines rewritten): unknown, not changed
    'F-12': 'carried /big.js:5', // before it
    'F-13': 'carried /big.js:2500', // and after it
    'F-14': 'file only /bin.js, was /bin.js:2', // binary now
    'F-15': 'file only /large.js, was /large.js:2', // too large now
    'F-16': 'file only /left.js, was /left.js:2', // the file is deleted at Y
    'F-17': 'file only /short.js, was /short.js:2-3', // lines the file never had
    'F-18': 'carried /short.js:2',
  });
  // A file is read once per commit, the earlier commit first; the later one only where the earlier gave lines.
  assert.deepEqual(paths.map(path => result.reads.filter(read => read.endsWith(` ${path}`))), paths.map(path => [`X ${path}`, `Y ${path}`]));
  assert.equal(result.reads.length, 2 * paths.length, 'No other file is read.');
  // A carried finding that moved keeps its text and says where it stood; its own fields are the earlier ones.
  const moved = result.rows.find(row => row.id === 'F-1');
  assert.deepEqual(moved, { ...rows[0], finding: { ...rows[0].finding, location: '/a.js:5-6' }, carried: { review: 'aaaaaaaa', commit: X, location: '/a.js:3-4' }, origin: { review: 'aaaaaaaa', commit: X, location: '/a.js:3-4' } });
  // So does one whose lines are not shown unchanged: no change of a line retires a finding, but no comment stands inline without lines.
  assert.deepEqual(result.rows.find(row => row.id === 'F-2'), { ...rows[1], finding: { ...rows[1].finding, location: '/a.js' }, inline: false, carried: { review: 'aaaaaaaa', commit: X, location: '/a.js:19-21' }, origin: { review: 'aaaaaaaa', commit: X, location: '/a.js:19-21' } });
});

test('a finding written with its side keeps the side when its lines move', async () => {
  const result = await carry({ x: [entry('/a.js')], y: [entry('/a.js', { head: 'new' })], rows: [reported('F-1', 'head:/a.js:2-3'), reported('F-2', 'head:/a.js:3'), reported('F-3', 'head:/a.js:4')],
    at: { X: { '/a.js': lines('a', 'b', 'c', 'd') }, Y: { '/a.js': lines('new', 'a', 'b', 'c', 'D') } } });
  assert.deepEqual(fates(result), { 'F-1': 'carried head:/a.js:3-4, was head:/a.js:2-3', 'F-2': 'carried head:/a.js:4, was head:/a.js:3', 'F-3': 'file only head:/a.js, was head:/a.js:4' });
});

test('a BASE finding keeps its lines only where the base or the fingerprint is the earlier one; a finding on a file outside the lists is decided by the file\'s bytes', async () => {
  const text = lines(...numbered(12));
  const result = await carry({
    x: [entry('/a.js'), entry('/new.js', { type: 'edit, rename', from: '/old.js' }), entry('/only-x.js')],
    y: [entry('/a.js', { head: 'new' }), entry('/new.js', { type: 'edit, rename', from: '/old.js', base: 'moved' }), entry('/only-y.js')],
    rows: [reported('F-1', 'base:/a.js:3', { inline: false }), reported('F-2', 'base:/old.js:3', { inline: false }), reported('F-3', 'base:/only-x.js:1', { inline: false }), reported('F-4', 'base:/nowhere.js:1', { inline: false }),
      reported('F-5', '/lib/same.js:4', { inline: false }), reported('F-6', '/lib/moved.js:4', { inline: false }), reported('F-7', '/lib/changed.js:4', { inline: false }), reported('F-8', '/only-y.js:2', { inline: false })],
    at: { X: { '/lib/same.js': text, '/lib/moved.js': text, '/lib/changed.js': text, '/only-y.js': text },
      Y: { '/lib/same.js': text, '/lib/moved.js': `// header\n${text}`, '/lib/changed.js': lines(...numbered(12, { 4: 'other' })), '/only-y.js': text } },
  });
  assert.deepEqual(fates(result), {
    'F-1': 'file only base:/a.js, was base:/a.js:3', // the file's entry differs, if only at the source commit: nothing read at the later commit checks lines of the base
    'F-2': 'file only base:/old.js, was base:/old.js:3', // the renamed file's blob at the common commit is another one
    'F-3': 'file only base:/only-x.js, was base:/only-x.js:1', // its file is in the earlier list alone
    'F-4': 'file only base:/nowhere.js, was base:/nowhere.js:1', // in neither list: no reading of the later side checks its lines
    'F-5': 'carried /lib/same.js:4', // outside both lists and unchanged
    'F-6': 'carried /lib/moved.js:5, was /lib/moved.js:4', // outside both lists, the base moved
    'F-7': 'file only /lib/changed.js, was /lib/changed.js:4',
    'F-8': 'carried /only-y.js:2', // in the later list alone
  });
  assert.deepEqual(result.rows.filter(row => row.inline).map(row => row.id), ['F-8'], 'A comment stands inline on a HEAD finding with lines in a file the later list holds.');
  // The target side is that of the merge base: with the same one, its lines are the same lines, whatever the lists say of the files.
  const same = await carry({ x: [entry('/a.js')], y: [entry('/a.js', { head: 'new' })], base: commit('B'), rows: [reported('F-1', 'base:/a.js:3', { inline: false }), reported('F-2', 'base:/nowhere.js:1', { inline: false })] });
  assert.deepEqual(fates(same), { 'F-1': 'carried base:/a.js:3', 'F-2': 'carried base:/nowhere.js:1' });
  assert.deepEqual([same.reads, same.rows.map(row => row.inline)], [[], [false, false]]);
});

test('the file of a BASE finding is the one entry whose path at the common commit is the finding\'s', async () => {
  const base = [reported('F-1', 'base:/a.js:1', { inline: false })];
  // An added file has no side at the common commit: a file of that path there is not the entry's.
  let lists = [entry('/a.js', { type: 'add' })];
  assert.deepEqual(fates(await carry({ x: lists, y: lists, rows: base })), { 'F-1': 'file only base:/a.js, was base:/a.js:1' });
  // Two entries give the path at the common commit (the file was edited and also renamed elsewhere): neither is taken.
  lists = [entry('/a.js'), entry('/copy.js', { type: 'rename', from: '/a.js' })];
  assert.deepEqual(fates(await carry({ x: lists, y: lists, rows: base })), { 'F-1': 'file only base:/a.js, was base:/a.js:1' });
  // A path that two entries give stands for both of them, in whichever order the list gives them: a rename of the
  // file to /q.js beside another entry of /q.js makes /q.js one more entry of the finding's path there.
  const renamed = entry('/q.js', { type: 'rename', from: '/a.js' });
  for (const other of [entry('/q.js'), entry('/q.js', { type: 'add' })]) {
    for (const two of [[other, renamed], [renamed, other]]) {
      lists = [entry('/a.js'), ...two];
      assert.deepEqual(fates(await carry({ x: lists, y: lists, rows: base })), { 'F-1': 'file only base:/a.js, was base:/a.js:1' }, two.map(one => one.changeType).join(', then '));
    }
  }
  // An entry of such a path that names no earlier path stands for the path itself: with a rename from it elsewhere, two entries give it.
  for (const two of [[entry('/q.js'), renamed], [renamed, entry('/q.js')]]) {
    lists = [...two, entry('/r.js', { type: 'rename', from: '/q.js' })];
    assert.deepEqual(fates(await carry({ x: lists, y: lists, rows: [reported('F-1', 'base:/q.js:1', { inline: false })] })), { 'F-1': 'file only base:/q.js, was base:/q.js:1' }, two.map(one => one.changeType).join(', then '));
  }
  // Such a path is no one file at the common commit either, also where an added file comes first.
  for (const two of [[entry('/q.js', { type: 'add' }), entry('/q.js')], [entry('/q.js'), entry('/q.js', { type: 'add' })]]) {
    assert.deepEqual(fates(await carry({ x: two, y: two, rows: [reported('F-1', 'base:/q.js:1', { inline: false })] })), { 'F-1': 'file only base:/q.js, was base:/q.js:1' }, two.map(one => one.changeType).join(', then '));
  }
  // One entry gives it: under its own path, or as its earlier path.
  for (const one of [[entry('/a.js')], [entry('/b.js', { type: 'edit, rename', from: '/a.js' })], [entry('/a.js', { type: 'delete' })]]) {
    assert.deepEqual(fates(await carry({ x: one, y: one, rows: base })), { 'F-1': 'carried base:/a.js:1' });
  }
  // The path a renamed file has now is not its path at the common commit.
  lists = [entry('/b.js', { type: 'edit, rename', from: '/a.js' })];
  assert.deepEqual(fates(await carry({ x: lists, y: lists, rows: [reported('F-1', 'base:/b.js:1', { inline: false })] })), { 'F-1': 'file only base:/b.js, was base:/b.js:1' });
});

test('a finding on a path that the lists do not show to hold the same file has its file alone, whatever the bytes there say', async () => {
  const text = lines('one', 'two', 'three');
  const everywhere = paths => Object.fromEntries(paths.map(path => [path, text]));
  const a = entry('/a.js'), finding = [reported('F-1', '/a.js:2')];
  // The file was renamed since and another file took its path, holding the finding's lines unchanged.
  let result = await carry({ x: [a], y: [entry('/n.js', { type: 'rename', from: '/a.js', head: '/a.js head', base: '/a.js base' }), entry('/a.js', { type: 'add', head: 'fresh' })], rows: finding, at: { X: everywhere(['/a.js']), Y: everywhere(['/a.js', '/n.js']) } });
  assert.deepEqual(fates(result), { 'F-1': 'file only /a.js, was /a.js:2' });
  assert.deepEqual(result.reads, [], 'Which file a path holds is asked of the lists before any byte is read.');
  assert.equal(result.rows[0].inline, false);
  // A file was renamed onto the finding's path since, with those lines.
  result = await carry({ x: [a], y: [entry('/a.js', { type: 'edit, rename', from: '/z.js' })], rows: finding, at: { X: everywhere(['/a.js']), Y: everywhere(['/a.js']) } });
  assert.deepEqual(fates(result), { 'F-1': 'file only /a.js, was /a.js:2' });
  // A path that a rename had reached before holds a new file now, while the renamed file moved on.
  result = await carry({ x: [entry('/b.js', { type: 'rename', from: '/a.js' })], y: [entry('/c.js', { type: 'rename', from: '/a.js' }), entry('/b.js', { type: 'add' })], rows: [reported('F-1', '/b.js:2')], at: { X: everywhere(['/b.js']), Y: everywhere(['/b.js', '/c.js']) } });
  assert.deepEqual(fates(result), { 'F-1': 'file only /b.js, was /b.js:2' });
  // A rename from the finding's path that only the comparison of the iterations names: the fingerprints are equal.
  result = await carry({ x: [a], y: [a], between: [{ changeType: 'rename', item: { path: '/q.js' }, originalPath: '/a.js' }], rows: finding });
  assert.deepEqual(fates(result), { 'F-1': 'file only /a.js, was /a.js:2' });
  // A finding on a file outside the earlier list that was renamed since.
  result = await carry({ x: [a], y: [a, entry('/lib/v.js', { type: 'rename', from: '/lib/u.js' })], rows: [reported('F-1', '/lib/u.js:2'), reported('F-2', '/a.js:1')], at: { X: everywhere(['/lib/u.js']), Y: everywhere(['/lib/u.js', '/lib/v.js']) } });
  assert.deepEqual(fates(result), { 'F-1': 'file only /lib/u.js, was /lib/u.js:2', 'F-2': 'carried /a.js:1' });
  // A BASE finding is not asked this: its file is the one at the common commit, and its fingerprint decides.
  result = await carry({ x: [a], y: [a], between: [{ changeType: 'rename', item: { path: '/q.js' }, originalPath: '/a.js' }], rows: [reported('F-1', 'base:/a.js:2', { inline: false })] });
  assert.deepEqual(fates(result), { 'F-1': 'carried base:/a.js:2' });
  // A rename that both lists give alike is no change of file: the finding is mapped as on any other file.
  const renamed = options => entry('/b.js', { type: 'edit, rename', from: '/a.js', ...options });
  result = await carry({ x: [renamed()], y: [renamed({ head: 'new' })], rows: [reported('F-1', '/b.js:2')], at: { X: everywhere(['/b.js']), Y: { '/b.js': `zero\n${text}` } } });
  assert.deepEqual(fates(result), { 'F-1': 'carried /b.js:3, was /b.js:2' });
});

test('a merged row stays an alias of a finding that is kept, whatever became of that one\'s lines; a row that needs information, one without a readable place and their aliases are retired', async () => {
  const rows = [
    reported('F-1', '/a.js:2'), { id: 'F-2', status: 'MERGED', mergedInto: 'F-1', finding: { id: 'F-2', location: '/a.js:2' } },
    reported('F-3', '/b.js:2'), { id: 'F-4', status: 'MERGED', mergedInto: 'F-3', finding: { id: 'F-4', location: '/b.js:2' } },
    { id: 'F-5', status: 'NEEDS_INFO', finding: { id: 'F-5', severity: 'high', location: '/a.js:9', summary: 'Unclear.' } },
    reported('F-6', '/a.js'), reported('F-7', 'somewhere in the parser'), reported('F-8', 'HEAD:/a.js:2'), { id: 'F-9', status: 'REPORTED', finding: null },
    { id: 'F-10', status: 'MERGED', finding: { id: 'F-10' } }, { id: 'F-11', status: 'MERGED', mergedInto: 'F-5', finding: { id: 'F-11' } }, { id: 'F-12', status: 'MERGED', mergedInto: 'F-7', finding: { id: 'F-12' } },
  ];
  const result = await carry({ x: [entry('/a.js'), entry('/b.js')], y: [entry('/a.js'), entry('/b.js', { head: 'new' })], rows, at: { X: { '/b.js': lines('a', 'b') }, Y: { '/b.js': lines('a', 'B') } } });
  assert.deepEqual(fates(result), {
    'F-1': 'carried /a.js:2', 'F-2': 'alias of F-1',
    'F-3': 'file only /b.js, was /b.js:2', 'F-4': 'alias of F-3',
    'F-5': 'retired: needs-info',
    'F-6': 'file only /a.js', 'F-7': 'retired: location', 'F-8': 'retired: location', 'F-9': 'retired: location',
    'F-10': 'retired: merged', 'F-11': 'retired: merged', 'F-12': 'retired: merged',
  });
  // An alias is the earlier row as it was; a retired alias names the finding it stood for; a retired row that was not reported carries no place or level.
  assert.deepEqual(result.rows[1], rows[1]);
  const retired = Object.fromEntries(result.retired.map(row => [row.id, row]));
  assert.deepEqual(retired['F-12'], { id: 'F-12', review: 'aaaaaaaa', status: 'MERGED', reason: 'merged', into: 'F-7' });
  assert.deepEqual(retired['F-10'], { id: 'F-10', review: 'aaaaaaaa', status: 'MERGED', reason: 'merged' });
  assert.deepEqual(retired['F-5'], { id: 'F-5', review: 'aaaaaaaa', status: 'NEEDS_INFO', reason: 'needs-info' });
  assert.deepEqual(retired['F-7'], { id: 'F-7', review: 'aaaaaaaa', status: 'REPORTED', reason: 'location', severity: 'medium', location: 'somewhere in the parser', summary: 'Summary of F-7.' });
  assert.deepEqual(retired['F-9'], { id: 'F-9', review: 'aaaaaaaa', status: 'REPORTED', reason: 'location' });
  // Every row of the earlier review is in the outcome exactly once.
  assert.deepEqual([...result.rows, ...result.retired].map(row => row.id).sort(), rows.map(row => row.id).sort());
});

test('a read that fails for another reason than a missing, binary or too large file ends the decision: no place is given up for it', async () => {
  const timeout = new AzureError('Azure DevOps did not answer in time.', { kind: 'timeout', transient: true });
  await assert.rejects(carry({ x: [entry('/a.js')], y: [entry('/a.js', { head: 'new' })], rows: [reported('F-1', '/a.js:1')], at: { X: { '/a.js': 'a\n' }, Y: { '/a.js': timeout } } }), error => error === timeout);
  await assert.rejects(carry({ x: [entry('/a.js')], y: [entry('/a.js', { head: 'new' })], rows: [reported('F-1', '/a.js:1')], at: { X: { '/a.js': timeout } } }), error => error === timeout);
  // A file that is missing at the earlier commit shows no lines.
  const result = await carry({ x: [entry('/a.js')], y: [entry('/a.js', { head: 'new' })], rows: [reported('F-1', '/a.js:1')], at: { Y: { '/a.js': 'a\n' } } });
  assert.deepEqual(fates(result), { 'F-1': 'file only /a.js, was /a.js:1' });
});

const V = commit('V'), W = commit('W');
const madeWith = (version, since = { review: '99999999', commit: W }) => ({ kind: 'reviewers', version, since });

test('where a finding was reported is the word of the record that has it: of a review of 0.8.0, of what one of 0.6.0 to 0.7.2 carried, or of the earlier review itself', async () => {
  const a = [entry('/a.js')], from = (review, commit, location) => ({ review, commit, ...(location ? { location } : {}) });
  const originsOf = async (method, rows) => Object.fromEntries((await carry({ x: a, y: a, rows, method })).rows.map(row => [row.id, row.origin]));
  const here = location => ({ review: 'aaaaaaaa', commit: X, location });
  // Version 1 knows no earlier review: a field of that name is not read.
  assert.deepEqual(await originsOf(madeWith(1), [reported('F-1', '/a.js:2', { carried: from('99999999', W), origin: from('99999999', V) })]), { 'F-1': here('/a.js:2') });
  // Version 2 names the review before it on the rows it carried, with the place there where that was another.
  assert.deepEqual(await originsOf(madeWith(2), [reported('F-1', '/a.js:2', { carried: from('99999999', W) }), reported('F-2', '/a.js:3', { carried: from('99999999', W, '/a.js:1'), origin: from('88888888', V, '/a.js:9') }), reported('F-3', '/a.js:4')]),
    { 'F-1': { review: '99999999', commit: W, location: '/a.js:2' }, 'F-2': { review: '99999999', commit: W, location: '/a.js:1' }, 'F-3': here('/a.js:4') });
  // Version 3 says it itself, also of a finding whose review is older than the one it was carried from.
  assert.deepEqual(await originsOf(madeWith(3), [reported('F-1', '/a.js:2', { carried: from('99999999', W, '/a.js:5'), origin: from('88888888', V, '/a.js:9') }), reported('F-2', '/a.js:3')]),
    { 'F-1': { review: '88888888', commit: V, location: '/a.js:9' }, 'F-2': here('/a.js:3') });
  // What is not of that form is none: the finding is compared from the earlier review.
  for (const odd of [null, 'F-1', from('99999999'), from('review', V), from('88888888', 'main'), from(88888888, V)]) assert.deepEqual(await originsOf(madeWith(3), [reported('F-1', '/a.js:2', { origin: odd })]), { 'F-1': here('/a.js:2') }, JSON.stringify(odd));
  assert.deepEqual(await originsOf(madeWith(3), [reported('F-1', '/a.js:2', { origin: from('88888888', V, 7) })]), { 'F-1': { review: '88888888', commit: V, location: '/a.js:2' } });
});

test('a finding that was reported at the commit the PR is back at stands where it was reported, wherever it stood since', async () => {
  // The earlier review is of X, and a push took the PR back to Y.
  const text = lines(...numbered(9)), there = location => ({ review: '88888888', commit: Y, location });
  const rows = [
    reported('F-1', '/moved.js:7', { origin: there('/a.js:3-4') }), // a check found it in a file that Y does not have
    reported('F-2', '/a.js', { inline: false, origin: there('head:/a.js:5') }), // its lines were not known at X
    reported('F-3', '/a.js:6', { origin: there('/other.js:2') }), // reported on a file that is not in the PR
    reported('F-4', '/a.js:6', { origin: there('/a.js') }), // reported without lines
    reported('F-5', '/a.js:8', { origin: there('base:/a.js:2') }), // reported at the merge base
    reported('F-6', '/a.js:1', { origin: { review: '88888888', commit: V, location: '/a.js:9' } }), // reported at another commit: its lines are followed
    reported('F-7', '/a.js:2', { origin: there('in the parser') }), // no review saves such a place: it is not the finding's
  ];
  const world = { x: [entry('/a.js'), entry('/moved.js', { type: 'add' })], y: [entry('/a.js', { head: 'then' })], method: madeWith(3), rows, at: { X: { '/a.js': text }, Y: { '/a.js': `zero\n${text}` } } };
  const back = await carry({ ...world, baseThen: commit('B2') });
  const now = { 'F-1': 'carried /a.js:3-4, was /moved.js:7', 'F-2': 'carried head:/a.js:5, was /a.js', 'F-3': 'carried /other.js:2, was /a.js:6', 'F-4': 'file only /a.js, was /a.js:6',
    'F-5': 'carried base:/a.js:2, was /a.js:8', 'F-6': 'carried /a.js:2, was /a.js:1', 'F-7': 'carried /a.js:3, was /a.js:2' };
  assert.deepEqual(fates(back), now);
  assert.deepEqual(back.rows.map(row => row.inline), [true, true, false, false, false, true, true], 'On a file of the PR, at HEAD and with lines.');
  assert.deepEqual(back.rows.map(row => row.check), rows.map(row => (row.id === 'F-6' ? undefined : { state: 'open', code: 'same-commit' })));
  assert.deepEqual(back.rows.map(row => row.origin), rows.map(row => row.origin));
  assert.deepEqual(back.reads, ['X /a.js', 'Y /a.js'], 'Only the lines of findings that were reported elsewhere are looked for.');
  // Where the base is another than the PR had then, or that one is not known, a finding reported at the merge base is followed like any other.
  for (const baseThen of [commit('B'), null, undefined]) {
    assert.deepEqual(fates(await carry({ ...world, baseThen })), { ...now, 'F-5': 'carried /a.js:9, was /a.js:8' });
    const based = [reported('F-1', 'base:/a.js:2', { inline: false, origin: there('base:/a.js:4') })], other = { ...world, y: [entry('/a.js', { base: 'other', head: 'then' })], rows: based, baseThen };
    assert.deepEqual(fates(await carry({ ...other, base: commit('B') })), { 'F-1': baseThen === commit('B') ? 'carried base:/a.js:4, was base:/a.js:2' : 'carried base:/a.js:2' });
    assert.deepEqual(fates(await carry(other)), { 'F-1': 'file only base:/a.js, was base:/a.js:2' });
  }
  // Without a push the place the earlier review gives stands, on either side.
  const same = [reported('F-1', '/a.js:3', { origin: { review: '88888888', commit: X, location: '/a.js:9' } }), reported('F-2', 'base:/a.js:2', { inline: false })];
  assert.deepEqual(fates(await carry({ ...world, y: world.x, head: X, base: commit('B'), rows: same })), { 'F-1': 'carried /a.js:3', 'F-2': 'carried base:/a.js:2' });
});

test('without a push the state an earlier review holds stands, and a finding reported at this commit is still there; only a check of the finding settles the rest', async () => {
  const a = [entry('/a.js')], origin = { review: '88888888', commit: V, location: '/a.js:9' };
  const states = async (rows, { method = madeWith(3), head = X } = {}) => Object.fromEntries((await carry({ x: a, y: a, head, method, rows })).rows.map(row => [row.id, row.check]));
  const check = (state, more) => ({ state, reason: 'As the check said.', ...more });
  const rows = [reported('F-1', '/a.js:1', { origin, check: check('open') }), reported('F-2', '/a.js:2', { origin, check: check('partly', { evidence: ['head:/a.js:3'], remains: 'One case.', review: '77777777' }) }),
    reported('F-3', '/a.js:3', { origin, check: { state: 'unclear', code: 'failed' } }), reported('F-4', '/a.js:4', { origin, check: check('unclear') }), reported('F-5', '/a.js:5', { origin, check: check('unclear', { code: 'unverified', said: 'fixed' }) }),
    reported('F-6', '/a.js:6', { origin, check: check('unclear', { code: 'compare', said: 'fixed' }) }), reported('F-7', '/a.js:7'), reported('F-8', '/a.js:8', { origin, check: check('fixed') }), reported('F-9', '/a.js:9', { origin, check: 'open' }), reported('F-10', '/a.js:9', { origin })];
  assert.deepEqual(await states(rows), {
    'F-1': { ...check('open'), review: 'aaaaaaaa' }, 'F-2': { ...check('partly', { evidence: ['head:/a.js:3'], remains: 'One case.' }), review: '77777777' }, // the review that found it stays named
    'F-3': undefined, 'F-4': undefined, 'F-5': undefined, // "cannot tell" that a check can still settle
    'F-6': { ...check('unclear', { code: 'compare', said: 'fixed' }), review: 'aaaaaaaa' }, // one that another check of the finding alone cannot
    'F-7': { state: 'open', code: 'same-commit' }, // reported at this commit
    'F-8': undefined, 'F-9': undefined, 'F-10': undefined, // no state a saved review has of a finding it holds
  });
  // After a push every finding is checked, whatever the earlier review said, and none of its words goes on.
  assert.deepEqual(new Set(Object.values(await states(rows, { head: Y }))), new Set([undefined]));
  // A state is that of a review of version 3 alone.
  for (const version of [1, 2]) assert.deepEqual(await states([reported('F-1', '/a.js:1', { check: check('partly') }), reported('F-2', '/a.js:2', { carried: { review: '99999999', commit: W }, check: check('open') })], { method: madeWith(version) }),
    { 'F-1': { state: 'open', code: 'same-commit' }, 'F-2': version === 1 ? { state: 'open', code: 'same-commit' } : undefined }, `version ${version}`);
  // That a comparison left open whether a finding was reported again stays on its row until something is pushed, whatever its state.
  const marked = async (head, unsettled) => (await carry({ x: a, y: a, head, method: madeWith(3), rows: [reported('F-1', '/a.js:1', { origin, check: check('open'), unsettled }), reported('F-2', '/a.js:2', { origin, check: { state: 'unclear', code: 'failed' }, unsettled })] }))
    .rows.map(row => (Object.hasOwn(row, 'unsettled') ? row.unsettled : 'none'));
  assert.deepEqual([await marked(X, true), await marked(Y, true), await marked(X, 'yes')], [[true, true], ['none', 'none'], ['none', 'none']]);
});

// ------------------------------------------------------------------ one run

const TARGET = { organization: 'org', project: 'proj', repository: 'repo', pullRequestId: 7 };
const REQUEST = { prUrl: 'https://dev.azure.com/org/proj/_git/repo/pullrequest/7' };
const B = commit('B');

/** The snapshot of a PR whose iterations are given, the last one being the latest: each with its source commit, its common commit and its entries. */
function snapshotOf(iterations, { targetRef = 'refs/heads/main', pr = {}, complete = true, plain = true } = {}) {
  return buildSnapshot({
    pr: { pullRequestId: 7, title: 'Title', description: '', status: 'active', sourceRefName: 'refs/heads/topic', targetRefName: targetRef, repository: { id: 'repo-1', name: 'repo', project: { id: 'proj-1', name: 'proj' } }, ...pr },
    iterations: iterations.map(item => ({ id: item.id, ...(item.source ? { sourceRefCommit: { commitId: item.source } } : {}), ...(item.common ? { commonRefCommit: { commitId: item.common } } : {}),
      ...(item.target ? { targetRefCommit: { commitId: item.target } } : {}) })),
    changes: iterations.at(-1).entries, complete, plain, commits: [],
  }, TARGET, { listing: true });
}

/**
 * A saved review of a snapshot as a run copies it: two passes that covered every file, unless `uncovered` names files
 * per pass. `comments` are the rows of comments the runtime copies with it (`postedRows` in comments.mjs).
 */
function reviewOf(snapshot, { id = 'aaaaaaaa', rows = [], uncovered = {}, gaps = [], adjustments, method = {}, final = {}, comments = [] } = {}) {
  const count = snapshot.files.length;
  return earlierCopy({ id, profile: 'review', completedAt: '2026-12-01T00:00:00.000Z', snapshot,
    method: { kind: 'reviewers', version: 1, requested: ['p/a', 'p/b'], rating: { state: 'first', model: 'p/a' }, ...method },
    final: { dispositions: rows, coverageSummary: { complete: true, files: count, reviewedOnce: count, reviewedByAll: count },
      fileCoverage: { passes: [1, 2].map(pass => ({ pass, files: snapshot.files.filter(path => !(uncovered[pass] ?? []).includes(path)) })), gaps }, ...final },
    adjustments, provenance: { stages: [{ model: 'p/a' }, { model: 'p/b' }] } }, comments);
}

/**
 * Azure DevOps as a `--since` run asks it: the list of an iteration, the comparison of two iterations, the comparison
 * of two commits and a file's bytes. Each answer can be replaced (an Error is thrown); `calls` names every request.
 */
function service(iterations, { lists = {}, between, compared, at = {} } = {}) {
  const calls = [];
  const answer = value => { if (value instanceof Error) throw value; return value; };
  const azure = {
    async commitsCompared(run, snapshot, base, target) {
      calls.push('commits');
      return answer(typeof compared === 'function' ? compared(base, target) : compared) ?? { base, target };
    },
    async iterationList(run, snapshot, id) {
      calls.push(`list ${id}`);
      const given = answer(lists[id]) ?? {};
      return { files: listedFiles(given.entries ?? iterations.find(item => item.id === id).entries), plain: given.plain ?? true };
    },
    async changesBetween(run, snapshot, from, to) {
      calls.push(`between ${from}..${to}`);
      const given = answer(between) ?? {}, entries = Array.isArray(given) ? given : given.entries ?? [];
      return { files: [...changedFiles(entries).values()], entries: entries.flatMap(item => [...changedFiles([item]).values()]), complete: given.complete ?? true, named: namedPaths(entries), renames: renamedPaths(entries), plain: given.plain ?? true };
    },
    async fileBytes(run, snapshot, path, version) {
      calls.push(`file ${path}`);
      const file = answer(at[version]?.[path]);
      // As the client says a file that is not there: Azure DevOps' own 404 for an item.
      if (file === undefined) throw new AzureError(`No file at ${path}.`, { kind: 'not-found', status: 404, code: 'GitItemNotFoundException' });
      return typeof file === 'string' ? { path, version, latin1: file } : { path, version, ...file };
    },
  };
  return { azure, calls };
}

// One PR at two moments: iteration 1 (X against B) was reviewed; iteration 2 (Y against B) is the latest.
const A = entry('/a.js'), BB = entry('/b.js', { type: 'add' }), C = entry('/c.js');
const first = { id: 1, source: X, common: B, entries: [A, BB, C] };
const second = (entries = [A, BB, entry('/c.js', { head: 'new' })], more = {}) => ({ id: 2, source: Y, common: B, entries, ...more });
const prepare = ({ azure }, input) => prepareSince({ azure }, { id: 'run' }, { request: REQUEST, mode: 'review', ...input });
/** The refusal a run ends with: its case, and that its text names the earlier review and the command for the whole PR. */
async function refusal(world, input) {
  let error;
  try { await prepare(world, input); } catch (thrown) { error = thrown; }
  assert.ok(error instanceof SinceRefusal, `A refusal, not ${error ? `${error.name}: ${error.message}` : 'a result'}.`);
  const request = input.request ?? REQUEST, mode = input.mode ?? 'review';
  assert.ok(error.message.startsWith('--since reviewed nothing: '), error.message);
  assert.ok(error.message.endsWith(` To review the whole PR: /pr-${mode} ${request.prUrl}${request.flag ? ` ${request.flag}` : ''}`), error.message);
  if (input.earlier) assert.ok(error.message.includes(` Review ${input.earlier.id} stays as it is. `), error.message);
  assert.doesNotMatch(error.message, /undefined|null|NaN|\[object/, 'The reason holds only what was validated.');
  return error;
}

test('--since settles which files are reviewed now, and of every earlier finding its place now and where it was reported, before any session', async () => {
  const text = lines(...numbered(10));
  const iterations = [first, second([entry('/c.js', { head: 'new' }), A, BB, entry('/d.js', { type: 'add' })])];
  const world = service(iterations, { between: [entry('/c.js', { head: 'new', base: '/c.js head' })], at: { [X]: { '/c.js': text }, [Y]: { '/c.js': `added\n${lines(...numbered(10, { 8: 'line 8 changed' }))}` } } });
  const earlier = reviewOf(snapshotOf([first]), {
    rows: [reported('F-1', '/a.js:2'), reported('F-2', '/c.js:3'), { id: 'F-3', status: 'MERGED', mergedInto: 'F-2', finding: { id: 'F-3' } }, { id: 'F-7', status: 'NEEDS_INFO', finding: { id: 'F-7' } }, reported('F-4', '/c.js:7-9')],
    gaps: [{ pass: 1, session: 's1', files: ['/a.js', '/c.js'], gaps: ['The retry path was not traced.'] }, { pass: 2, session: 's2', files: ['/c.js'], gaps: ['Gone with its file.'] }, { pass: 2, session: 's3', files: ['/b.js'], gaps: [] }],
    adjustments: { excluded: ['F-1', 'F-3', 'F-4', 'F-9'], severity: { 'F-2': 'low', 'F-3': 'high', 'F-4': 'high', 'F-7': 'low' } },
  });
  const result = await prepare(world, { snapshot: snapshotOf(iterations), earlier });
  assert.deepEqual(world.calls, ['commits', 'list 1', 'between 1..2', 'file /c.js', 'file /c.js']);
  assert.deepEqual([result.review, result.commit, result.iteration], ['aaaaaaaa', X, 1]);
  assert.deepEqual(result.reviewed, ['/c.js', '/d.js'], 'In the order of the PR\'s list now.');
  assert.deepEqual(result.carried, ['/a.js', '/b.js']);
  assert.deepEqual(fatesNow(result), { 'F-1': 'carried /a.js:2', 'F-2': 'carried /c.js:4, was /c.js:3', 'F-3': 'alias of F-2', 'F-7': 'retired: needs-info', 'F-4': 'file only /c.js, was /c.js:7-9' });
  // What a check of them compares from: the reviewed commit, against the base of its iteration, with what the comparison of the two iterations lists.
  assert.deepEqual([...result.origins], [[X, { commit: X, base: B, changes: [{ path: '/c.js', changeType: ['edit'] }], complete: true }]]);
  assert.deepEqual(result.rows.filter(row => row.status === 'REPORTED').map(row => [row.id, row.origin, row.check]), [['F-1', '/a.js:2'], ['F-2', '/c.js:3'], ['F-4', '/c.js:7-9']].map(([id, location]) => [id, { review: 'aaaaaaaa', commit: X, location }, undefined]));
  assert.equal(result.lastId, 7, 'The highest number among all rows, whatever their status.');
  // A gap stands for the files of its answer that are still carried, and names the review that held it.
  assert.deepEqual(result.gaps, [{ pass: 1, session: 's1', files: ['/a.js'], gaps: ['The retry path was not traced.'], review: 'aaaaaaaa' }]);
  // A person's adjustments stay with every reported finding: not with an alias, a retired finding or an unknown ID.
  assert.deepEqual(result.adjustments, { excluded: ['F-1', 'F-4'], severity: { 'F-2': 'low', 'F-4': 'high' }, carried: 'aaaaaaaa' });
  assert.deepEqual(result.models, ['p/a', 'p/b']);
});

test('--since builds on a review that was itself made with --since: the chain\'s numbers, retired findings, gaps and models go on', async () => {
  const iterations = [first, second()];
  const earlier = reviewOf(snapshotOf([first]), {
    id: 'bbbbbbbb', rows: [reported('F-2', '/a.js:2'), reported('F-12', '/c.js:1'), { id: 'F-13', status: 'NEEDS_INFO', finding: { id: 'F-13' } }],
    method: { version: 2, since: { review: 'aaaaaaaa', commit: commit('W'), lastId: 30, models: ['p/old', 'p/a'],
      retired: [{ id: 'F-1', review: 'aaaaaaaa', status: 'REPORTED', reason: 'changed', severity: 'high', location: '/a.js:9', summary: 'Earlier.' }, { id: 'F-41', review: '99999999', status: 'MERGED', reason: 'merged', into: 'F-1' }] } },
    gaps: [{ pass: 1, session: 's0', files: ['/a.js', '/b.js'], gaps: ['From the first review.'], review: 'aaaaaaaa' }],
    adjustments: { excluded: ['F-13'], severity: {}, carried: 'aaaaaaaa' },
  });
  const result = await prepare(service(iterations, { at: { [X]: { '/c.js': 'x\n' }, [Y]: { '/c.js': 'y\n' } } }), { snapshot: snapshotOf(iterations), earlier });
  assert.equal(result.lastId, 41, 'The highest number the chain has used: of a row, of what the earlier review says, or of a finding retired along the chain.');
  assert.deepEqual(result.retired.map(row => [row.id, row.review, row.reason]), [['F-1', 'aaaaaaaa', 'changed'], ['F-41', '99999999', 'merged'], ['F-13', 'bbbbbbbb', 'needs-info']]);
  assert.deepEqual(result.gaps, [{ pass: 1, session: 's0', files: ['/a.js', '/b.js'], gaps: ['From the first review.'], review: 'aaaaaaaa' }], 'A gap keeps the review that named it.');
  assert.equal(result.adjustments, null, 'Adjustments of findings that are not kept are none.');
  assert.deepEqual(result.models, ['p/a', 'p/b', 'p/old']);
  // Its own highest number counts where it is the highest.
  const higher = reviewOf(snapshotOf([first]), { rows: [reported('F-50', '/a.js:2')], method: { version: 2, since: { review: 'aaaaaaaa', commit: commit('W'), lastId: 30, retired: [] } } });
  assert.equal((await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: higher })).lastId, 50);
  const said = reviewOf(snapshotOf([first]), { rows: [reported('F-5', '/a.js:2')], method: { version: 2, since: { review: 'aaaaaaaa', commit: commit('W'), lastId: 30, retired: [] } } });
  assert.equal((await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: said })).lastId, 30, 'A review that added no finding passes the number on.');
  // A number of the chain is that of an ID, and an ID is a text: a value that only reads like one counts for nothing.
  const listed = reviewOf(snapshotOf([first]), { rows: [reported('F-5', '/a.js:2')], method: { version: 2, since: { review: 'aaaaaaaa', commit: commit('W'), lastId: 30, retired: [{ id: ['F-900'], review: '99999999', status: 'REPORTED', reason: 'changed' }] } } });
  assert.equal((await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: listed })).lastId, 30, 'A list that holds an ID is no ID.');
  // Only a review made with --since says anything of a chain: what a version-1 record holds under that name is not read.
  const stray = { review: 'aaaaaaaa', lastId: 30, models: ['p/old'], retired: [{ id: 'F-41', review: '99999999', status: 'REPORTED', reason: 'changed' }] };
  const plain = await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { rows: [reported('F-5', '/a.js:2')], method: { version: 1, since: stray } }) });
  assert.deepEqual([plain.lastId, plain.retired, plain.models], [5, [], ['p/a', 'p/b']]);
  // Each value of the record is taken by its form: lists that are none hold nothing, and a number that is none counts for nothing.
  for (const since of [{ review: 'aaaaaaaa', commit: commit('W'), lastId: '30', retired: {}, models: 'p/old' }, { review: 'aaaaaaaa', commit: commit('W'), lastId: -4, retired: 'F-41', models: { 0: 'p/old' } }, { review: 'aaaaaaaa', commit: commit('W'), lastId: 2.5, retired: null }]) {
    const odd = await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { rows: [reported('F-5', '/a.js:2')], method: { version: 2, since } }) });
    assert.deepEqual([odd.lastId, odd.retired, odd.models], [5, [], ['p/a', 'p/b']], JSON.stringify(since));
  }
  // A number below one is no number of a finding, also where the review holds no row that says more.
  const none = await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { rows: [], method: { version: 2, since: { review: 'aaaaaaaa', commit: commit('W'), lastId: -4, retired: [] } } }) });
  assert.equal(none.lastId, 0);
  // A chain of any length: the numbers are read one by one (as arguments of one call, this many would be refused by the engine).
  const many = Array.from({ length: 200_000 }, (_, index) => ({ id: `F-${index + 1}`, review: '99999999', status: 'NEEDS_INFO', reason: 'needs-info' }));
  const long = await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { rows: [reported('F-5', '/a.js:2')], method: { version: 2, since: { review: 'aaaaaaaa', commit: commit('W'), lastId: 7, retired: many } } }) });
  assert.deepEqual([long.lastId, long.retired.length], [200_000, 200_000]);
});

test('--since hands on every row of comments the earlier review knew, once: also of a finding that is not kept', async () => {
  const iterations = [first, second()];
  const world = () => service(iterations, { at: { [X]: { '/c.js': 'x\n' }, [Y]: { '/c.js': 'y\n' } } });
  const rowsOf = async comments => (await prepare(world(), { snapshot: snapshotOf(iterations),
    earlier: reviewOf(snapshotOf([first]), { rows: [reported('F-1', '/a.js:2'), reported('F-2', '/c.js:1'), { id: 'F-3', status: 'NEEDS_INFO', finding: { id: 'F-3' } }], comments }) })).comments;
  const row = (marker, thread, ...findings) => ({ marker, thread, findings });
  // F-1 stands where it stood and the line of F-2 changed; F-3 was never reported and F-9 is no finding of the review.
  // The comment of each may still be on the PR: every row goes on, in the order it was given.
  const rows = [row('m2', 12, 'F-2'), row('m1', 11, 'F-1'), row('m3', 13, 'F-3', 'F-9'), row('m4', 14), row('m5', 15, 'F-1', 'F-2')];
  assert.deepEqual(await rowsOf(rows), [row('m2', 12, 'F-2'), row('m1', 11, 'F-1'), row('m3', 13, 'F-3', 'F-9'), row('m4', 14), row('m5', 15, 'F-1', 'F-2')]);
  // The same row twice (given to the earlier review and found in its own ledger) goes on once; rows that differ in
  // their thread or in what they name are different rows.
  assert.deepEqual(await rowsOf([row('m1', 11, 'F-1'), row('m1', 11, 'F-1'), row('m1', 12, 'F-1'), row('m1', 11, 'F-2'), row('m1', 11, 'F-1', 'F-2')]),
    [row('m1', 11, 'F-1'), row('m1', 12, 'F-1'), row('m1', 11, 'F-2'), row('m1', 11, 'F-1', 'F-2')]);
});

test('--since at the commit that was reviewed reviews the files a pass did not cover, with no request for lists or history', async () => {
  const earlier = reviewOf(snapshotOf([first]), { rows: [reported('F-1', '/b.js:2'), reported('F-2', '/a.js:1')], uncovered: { 2: ['/b.js'] } });
  const world = service([first]);
  const result = await prepare(world, { snapshot: snapshotOf([first]), earlier });
  assert.deepEqual(world.calls, [], 'The lists are the snapshot\'s own, and the two commits are one.');
  assert.deepEqual([result.reviewed, result.carried], [['/b.js'], ['/a.js', '/c.js']]);
  assert.deepEqual(fatesNow(result), { 'F-1': 'carried /b.js:2', 'F-2': 'carried /a.js:1' }, 'A finding on a file that is reviewed again stays where its file did not change.');
  // A review saved before 0.5.11 says no files per pass: it serves where its coverage is whole, and then every file was covered.
  const old = reviewOf(snapshotOf([first]), { final: { fileCoverage: undefined } });
  const iterations = [first, second()];
  const later = await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: old });
  assert.deepEqual([later.reviewed, later.carried], [['/c.js'], ['/a.js', '/b.js']]);
  // A record whose passes are not the reviewers it asked for says of no file that every pass covered it.
  const fewer = reviewOf(snapshotOf([first]), { method: { requested: ['p/a', 'p/b', 'p/c'] } });
  assert.deepEqual((await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: fewer })).carried, []);
});

test('a later commit that changed no file of the PR leaves nothing to review, and a file the comparison alone names is reviewed', async () => {
  // A merge of the target that touched no file of the PR: a new source commit and a new common commit, the same entries.
  const merged = [first, { id: 2, source: Y, common: commit('B2'), entries: [A, BB, C] }];
  const earlier = reviewOf(snapshotOf([first]), { rows: [reported('F-1', '/a.js:2')] });
  const world = service(merged);
  const result = await prepare(world, { snapshot: snapshotOf(merged), earlier });
  assert.deepEqual([result.reviewed, result.carried], [[], ['/a.js', '/b.js', '/c.js']], 'The run is made of what is carried: it is no refusal.');
  assert.deepEqual(fatesNow(result), { 'F-1': 'carried /a.js:2' });
  assert.deepEqual(world.calls, ['commits', 'list 1', 'between 1..2']);
  // The same lists, and a comparison that names one file as edited: the second witness alone sends it to the reviewers.
  const witnessed = await prepare(service(merged, { between: [entry('/b.js', { head: '/b.js head', base: 'earlier' })] }), { snapshot: snapshotOf(merged), earlier });
  assert.deepEqual([witnessed.reviewed, witnessed.carried], [['/b.js'], ['/a.js', '/c.js']]);
  assert.deepEqual(fatesNow(witnessed), { 'F-1': 'carried /a.js:2' });
});

test('every finding whose path a rename concerns stands on a file that is reviewed now, where the PR still lists that path', async () => {
  const iterations = [first, second([A, BB, C, entry('/moved.js', { type: 'rename', from: '/a.js' })])];
  const earlier = reviewOf(snapshotOf([first]), { rows: [reported('F-1', '/a.js:2'), reported('F-2', '/b.js:1')] });
  const result = await prepare(service(iterations, { between: [entry('/moved.js', { type: 'rename', from: '/a.js' })] }), { snapshot: snapshotOf(iterations), earlier });
  assert.deepEqual(fatesNow(result), { 'F-1': 'file only /a.js, was /a.js:2', 'F-2': 'carried /b.js:1' });
  assert.deepEqual([result.reviewed, result.carried], [['/a.js', '/moved.js'], ['/b.js', '/c.js']]);
  // The same where the comparison alone names the rename and the fingerprints are equal.
  const quiet = [first, second([A, BB, C])];
  const other = await prepare(service(quiet, { between: [{ changeType: 'rename', item: { path: '/q.js' }, originalPath: '/a.js' }] }), { snapshot: snapshotOf(quiet), earlier });
  assert.deepEqual(fatesNow(other), { 'F-1': 'file only /a.js, was /a.js:2', 'F-2': 'carried /b.js:1' });
  assert.deepEqual([other.reviewed, other.carried], [['/a.js'], ['/b.js', '/c.js']]);
});

test('a finding reported before the earlier review is compared from there: with the base its iteration had and what changed since, as far as Azure DevOps says it', async () => {
  // Three iterations: V (against another base) was reviewed first, X built on it, Y is the latest.
  const zero = { id: 1, source: V, common: commit('B0'), entries: [A] }, one = { ...first, id: 2 }, two = { ...second(), id: 3 };
  const row = (id, commit, more) => reported(id, '/a.js:2', { origin: { review: '99999999', commit, location: '/a.js:1' }, ...more });
  const earlierOf = (rows, all) => reviewOf(snapshotOf(all.slice(0, -1)), { rows, method: { version: 3, since: { review: '99999999', commit: V, lastId: 9, retired: [] } } });
  const run = async (rows, { all = [zero, one, two], between } = {}) => {
    const world = service(all, { at: { [X]: { '/c.js': 'x\n' }, [Y]: { '/c.js': 'x\n' } } }), answer = world.azure.changesBetween;
    world.azure.changesBetween = async (...input) => { const given = between?.(input[2], input[3]); if (given instanceof Error) { world.calls.push(`between ${input[2]}..${input[3]}`); throw given; } return answer(...input).then(result => ({ ...result, ...given })); };
    return { result: await prepare(world, { snapshot: snapshotOf(all), earlier: earlierOf(rows, all) }), calls: world.calls };
  };
  const changes = [{ path: '/a.js', changeType: ['delete'] }, { path: '/a.js', changeType: ['rename'], originalPath: '/from.js' }];
  let { result, calls } = await run([row('F-1', V), row('F-2', V), reported('F-3', '/a.js:2')], { between: from => (from === 1 ? { entries: changes } : undefined) });
  assert.deepEqual(calls, ['commits', 'list 2', 'between 2..3', 'between 1..3'], 'Each commit is asked for once.');
  assert.deepEqual([...result.origins.values()], [{ commit: V, base: commit('B0'), changes, complete: true }, { commit: X, base: B, changes: [], complete: true }], 'With every entry of a path.');
  // A list that was cut short, or whose pages did not end plainly, is not said to be complete.
  for (const cut of [{ complete: false }, { plain: false }]) {
    ({ result } = await run([row('F-1', V)], { between: from => (from === 1 ? { entries: changes, ...cut } : undefined) }));
    assert.deepEqual([...result.origins.values()], [{ commit: V, base: commit('B0'), changes, complete: false }], JSON.stringify(cut));
  }
  // A commit that no iteration names any more, a comparison that fails and iterations that disagree on the base cost the help, not the run.
  ({ result, calls } = await run([row('F-1', W)]));
  assert.deepEqual([[...result.origins.values()], calls.includes('between 1..3')], [[{ commit: W, base: null, changes: [], complete: false }], false]);
  ({ result } = await run([row('F-1', V)], { between: from => (from === 1 ? new AzureError('No answer.', { kind: 'timeout' }) : undefined) }));
  assert.deepEqual([...result.origins.values()], [{ commit: V, base: commit('B0'), changes: [], complete: false }]);
  const again = { id: 2, source: V, common: commit('B9'), entries: [A] };
  ({ result, calls } = await run([row('F-1', V)], { all: [zero, again, { ...first, id: 3 }, { ...second(), id: 4 }] }));
  assert.deepEqual([[...result.origins.values()].map(item => [item.commit, item.base]), calls.at(-1)], [[[V, null]], 'between 2..4'], 'The latest iteration of the commit, and no base where they name several.');
  // The same for a finding of the earlier review itself: its commit had an iteration before the one it was reviewed in.
  const before = { id: 1, source: X, common: commit('B9'), entries: [A] };
  ({ result } = await run([reported('F-1', '/a.js:2')], { all: [before, { ...first, id: 2 }, { ...second(), id: 3 }] }));
  assert.deepEqual([...result.origins.values()].map(item => [item.commit, item.base]), [[X, null]]);
  ({ result } = await run([reported('F-1', '/a.js:2')], { all: [{ ...before, common: B }, { ...first, id: 2 }, { ...second(), id: 3 }] }));
  assert.deepEqual([...result.origins.values()].map(item => [item.commit, item.base]), [[X, B]]);
  // A run that was stopped ends there.
  const stopped = new AzureError('Stopped.', { kind: 'aborted' }), all = [zero, one, two], world = service(all, { at: { [X]: { '/c.js': 'x\n' }, [Y]: { '/c.js': 'x\n' } } }), answer = world.azure.changesBetween;
  const active = { id: 'run', active: true };
  world.azure.changesBetween = (...input) => { if (input[2] !== 1) return answer(...input); active.active = false; return Promise.reject(stopped); };
  await assert.rejects(prepareSince({ azure: world.azure }, active, { request: REQUEST, mode: 'review', snapshot: snapshotOf(all), earlier: earlierOf([row('F-1', V)], all) }), error => error === stopped);
});

test('--since at the commit that was reviewed is refused only where no file and no finding is left to look at', async () => {
  const origin = { review: '99999999', commit: W, location: '/a.js:2' }, since = { review: '99999999', commit: W, lastId: 9, retired: [] };
  const at = (rows, version) => ({ snapshot: snapshotOf([first]), earlier: reviewOf(snapshotOf([first]), { rows, method: version === 1 ? {} : { version, since } }) });
  const checked = check => reported('F-1', '/a.js:2', { carried: { review: '99999999', commit: W }, origin, check });
  const never = [{ id: 'F-2', status: 'NEEDS_INFO', finding: { id: 'F-2' } }, { id: 'F-3', status: 'MERGED', mergedInto: 'F-1', finding: { id: 'F-3' } }];
  for (const [what, rows, version] of [['its own findings', [reported('F-1', '/a.js:2'), ...never], 1], ['a state that stands', [checked({ state: 'open', reason: 'So it is.' })], 3], ['partly fixed', [checked({ state: 'partly', remains: 'One case.' })], 3],
    ['a comparison that failed', [checked({ state: 'unclear', code: 'compare', said: 'fixed' })], 3], ['no finding', [], 3]]) assert.equal((await refusal(service([first]), at(rows, version))).since, 'nothing', what);
  // A check that failed can be run again, and so can one that no review before 0.8.0 made.
  for (const [what, rows, version] of [['a failed check', [checked({ state: 'unclear', code: 'failed' })], 3], ['one the source did not settle', [checked({ state: 'unclear', reason: 'Not in the repository.' })], 3], ['a finding that 0.7.2 carried', [checked(undefined)], 2]]) {
    const result = await prepare(service([first]), at(rows, version));
    assert.deepEqual([result.reviewed, result.carried, fatesNow(result), result.rows[0].check, [...result.origins.keys()]], [[], ['/a.js', '/b.js', '/c.js'], { 'F-1': 'carried /a.js:2' }, undefined, [W]], what);
  }
});

// ------------------------------------------------------------------ where no review is made

test('each case in which --since reviews nothing is told apart, names the earlier review and gives the command for the whole PR', async () => {
  const iterations = [first, second()], now = () => snapshotOf(iterations), then = snapshotOf([first]);
  const good = () => reviewOf(then);
  const with_ = (change, options) => { const snapshot = structuredClone(then); change(snapshot); return reviewOf(snapshot, options); };
  const cases = [];
  const expect = (code, what, world, input, words) => cases.push({ code, what, world, input, words });

  // 1. No review as the settings ask for.
  expect('no-review', 'no earlier review', service(iterations), { snapshot: now(), earlier: null }, /this OpenCode process holds no saved \/pr-review review of this PR that was made with the reviewer models, the rating and the output language the settings name now\./);
  // 2. The earlier review cannot serve.
  expect('earlier', 'its file list was incomplete', service(iterations), { snapshot: now(), earlier: with_(s => { s.filesComplete = false; }) }, /review aaaaaaaa cannot be built on: its list of the changed files was incomplete\./);
  expect('earlier', 'its base was no merge base', service(iterations), { snapshot: now(), earlier: with_(s => { s.baseKind = 'target'; }) }, /Azure DevOps reported no merge base for it/);
  expect('earlier', 'it names no target branch', service(iterations), { snapshot: now(), earlier: with_(s => { s.targetRef = ''; }) }, /its record names no target branch\./);
  for (const [what, summary] of [['incomplete coverage', { complete: false, files: 3, reviewedOnce: 3, reviewedByAll: 3 }], ['a file no pass reviewed', { complete: true, files: 3, reviewedOnce: 2, reviewedByAll: 2 }], ['fewer files reviewed once than it has', { complete: true, files: 3, reviewedOnce: 2, reviewedByAll: 3 }],
    ['a file one pass did not review', { complete: true, files: 3, reviewedOnce: 3, reviewedByAll: 2 }], ['another number of files than its list has', { complete: true, files: 2, reviewedOnce: 3, reviewedByAll: 3 }], ['no coverage on record', undefined]]) {
    expect('earlier', `saved before 0.5.11 with ${what}`, service(iterations), { snapshot: now(), earlier: reviewOf(then, { final: { fileCoverage: undefined, coverageSummary: summary } }) }, /saved by an AZPR before 0\.5\.11, which did not record which files each pass reviewed, and it does not say that every pass reviewed every file\./);
  }
  // A record that does not hold its files or its findings is refused as the review it is, before anything of it is read.
  for (const [what, change] of [['no list of files', e => { delete e.snapshot.files; }], ['a list of files that is no list', e => { e.snapshot.files = '/a.js'; }], ['no change list', e => { delete e.snapshot.changes; }],
    ['a change list that is no list', e => { e.snapshot.changes = {}; }], ['no findings on record', e => { delete e.final.dispositions; }], ['findings that are no list', e => { e.final.dispositions = { 'F-1': {} }; }]]) {
    const earlier = good();
    change(earlier);
    expect('earlier', what, service(iterations), { snapshot: now(), earlier }, /review aaaaaaaa cannot be built on: its record does not hold its changed files and its findings\. Review aaaaaaaa stays as it is\./);
  }
  // 3. The target branch.
  expect('target', 'the PR names no target branch', service(iterations), { snapshot: snapshotOf(iterations, { targetRef: '' }), earlier: good() }, /the PR names no target branch\./);
  expect('target', 'another target branch', service(iterations), { snapshot: snapshotOf(iterations, { targetRef: 'refs/heads/release' }), earlier: good() }, /the PR's target branch is not the one review aaaaaaaa was made against\./);
  // 4. The snapshot cannot be built on.
  expect('snapshot', 'an incomplete file list', service(iterations), { snapshot: snapshotOf(iterations, { complete: false }), earlier: good() }, /list of the PR's changed files is not complete/);
  expect('snapshot', 'a list whose last page does not end it plainly', service(iterations), { snapshot: snapshotOf(iterations, { plain: false }), earlier: good() }, /list of the PR's changed files is not complete/);
  expect('snapshot', 'a snapshot that is not the runtime\'s own', service(iterations), { snapshot: structuredClone(now()), earlier: good() }, /list of the PR's changed files is not complete/);
  // A path that the PR's list gives in two entries, in either order: nothing later is asked of such a list.
  const TWICE = [entry('/q.js'), entry('/q.js', { type: 'rename', from: '/a.js' })];
  for (const two of [TWICE, [TWICE[1], TWICE[0]]]) {
    const twice = [first, second([...second().entries, ...two])];
    expect('snapshot', `a path listed twice now, the ${two[0].changeType} first`, service(twice), { snapshot: snapshotOf(twice), earlier: good() }, /Azure DevOps lists a path twice among the PR's changed files/);
  }
  expect('snapshot', 'no merge base', service(iterations), { snapshot: snapshotOf([first, { id: 2, source: Y, target: commit('T'), entries: second().entries }]), earlier: good() }, /Azure DevOps reports no merge base for the PR\./);
  expect('snapshot', 'a head taken from the PR\'s record', service(iterations), { snapshot: snapshotOf([first, { id: 2, common: B, entries: second().entries }], { pr: { lastMergeSourceCommit: { commitId: Y } } }), earlier: good() },
    /the PR's latest iteration does not name the commit the PR is at/);
  // 5. The iterations do not fit.
  expect('iterations', 'an earlier iteration than the one reviewed', service([first]), { snapshot: snapshotOf([first]), earlier: reviewOf(snapshotOf(iterations)) }, /review aaaaaaaa reviewed iteration 2 of the PR, which is later than its latest one now \(1\)\./);
  expect('iterations', 'the same iteration with another source commit', service([first]), { snapshot: snapshotOf([{ ...first, source: Y }]), earlier: good() }, new RegExp(`iteration 1 of the PR no longer has the commits review aaaaaaaa reviewed \\(${X.slice(0, 12)} against ${B.slice(0, 12)}\\)\\.`));
  expect('iterations', 'the same iteration with another common commit', service([first]), { snapshot: snapshotOf([{ ...first, common: commit('B2') }]), earlier: good() }, /iteration 1 of the PR no longer has the commits review aaaaaaaa reviewed/);
  expect('iterations', 'no iteration of that ID any more', service([second()]), { snapshot: snapshotOf([second()]), earlier: good() }, /Azure DevOps no longer lists iteration 1 of the PR with the commits review aaaaaaaa reviewed/);
  expect('iterations', 'that iteration with another source commit', service(iterations), { snapshot: snapshotOf([{ ...first, source: commit('X2') }, second()]), earlier: good() }, /Azure DevOps no longer lists iteration 1/);
  expect('iterations', 'that iteration with another common commit', service(iterations), { snapshot: snapshotOf([{ ...first, common: commit('B2') }, second()]), earlier: good() }, /Azure DevOps no longer lists iteration 1/);
  expect('iterations', 'a record that names no iteration', service(iterations), { snapshot: now(), earlier: with_(s => { delete s.iteration; }) }, /review aaaaaaaa reviewed no iteration that its record names\./);
  // 6. Azure DevOps does not compare the two commits.
  for (const [what, compared] of [['a commit that does not exist any more', { missing: true }], ['an answer that names no end', { base: null, target: null }],
    ['an answer about another base', (base, target) => ({ base: commit('other'), target })], ['an answer that names another target', base => ({ base, target: commit('other') })]]) {
    expect('history', what, service(iterations, { compared }), { snapshot: now(), earlier: good() }, new RegExp(`Azure DevOps gives no comparison of the commit review aaaaaaaa reviewed \\(${X.slice(0, 12)}\\) with the PR's source now \\(${Y.slice(0, 12)}\\), as where a force push replaced that commit and Azure DevOps no longer has it\\.`));
  }
  // 7. The earlier list as Azure DevOps gives it now.
  expect('list', 'the earlier list does not end plainly now', service(iterations, { lists: { 1: { plain: false } } }), { snapshot: now(), earlier: good() }, /list of the files of iteration 1, which review aaaaaaaa reviewed, is not complete now\./);
  expect('list', 'the earlier list holds another entry now', service(iterations, { lists: { 1: { entries: [A, BB, C, entry('/z.js')] } } }), { snapshot: now(), earlier: good() }, /Azure DevOps lists other changed files for iteration 1 now than review aaaaaaaa saved\./);
  for (const two of [TWICE, [TWICE[1], TWICE[0]]]) {
    expect('list', `the earlier list gives a path twice now, the ${two[0].changeType} first`, service(iterations, { lists: { 1: { entries: [A, BB, C, ...two] } } }), { snapshot: now(), earlier: good() }, /lists a path twice among the files of iteration 1, which review aaaaaaaa reviewed/);
  }
  expect('list', 'the earlier list gives another type now', service(iterations, { lists: { 1: { entries: [A, entry('/b.js'), C] } } }), { snapshot: now(), earlier: good() }, /lists other changed files for iteration 1 now/);
  // 8. The comparison of the two iterations.
  expect('comparison', 'a comparison cut at its limit', service(iterations, { between: { complete: false } }), { snapshot: now(), earlier: good() }, /comparison of iterations 1 and 2 of the PR is not complete\./);
  expect('comparison', 'a comparison that does not end plainly', service(iterations, { between: { plain: false } }), { snapshot: now(), earlier: good() }, /comparison of iterations 1 and 2 of the PR is not complete\./);
  // 9. A file was renamed: by the PR's list now, or, for a file that the PR added, by the comparison alone.
  const MOVED = entry('/moved.js', { type: 'rename', from: '/c.js' }), ADDED = entry('/b2.js', { type: 'add' });
  const renamed = (what, entries, between, words) => { const all = [first, second(entries)]; expect('renamed', what, service(all, { between }), { snapshot: snapshotOf(all), earlier: good() }, words); };
  renamed('a file renamed since', [A, BB, MOVED], [], /: 1 file that review aaaaaaaa lists or has a finding on was renamed since\. Review/);
  renamed('an added file renamed since', [A, ADDED, C], [entry('/b2.js', { type: 'rename', from: '/b.js' })], /: 1 file that review aaaaaaaa lists or has a finding on was renamed since\. Review/);
  renamed('two files renamed, and one that left', [ADDED, MOVED], [entry('/b2.js', { type: 'rename', from: '/b.js' })], /: 2 files that review aaaaaaaa lists or has a finding on were renamed since\. Review/);
  // So is one that is not among that review's files and that a finding of it is on, as where it left in an earlier round.
  const held = [first, second([...second().entries, entry('/new.js', { type: 'rename', from: '/old.js' })])];
  expect('renamed', 'a file that left before and has a finding still, renamed since', service(held), { snapshot: snapshotOf(held), earlier: reviewOf(then, { rows: [reported('F-1', '/old.js:2'), reported('F-2', '/old.js'), reported('F-3', '/a.js:1')] }) },
    /: 1 file that review aaaaaaaa lists or has a finding on was renamed since\. Review/);
  // 10. Nothing to review at the same commit.
  expect('nothing', 'the same commit, every file covered', service([first]), { snapshot: snapshotOf([first]), earlier: good() }, new RegExp(`nothing changed since review aaaaaaaa \\(the PR is still at ${X.slice(0, 12)}\\), and that review reviewed every file in every pass\\.`));

  for (const { code, what, world, input, words } of cases) {
    const error = await refusal(world, input);
    assert.equal(error.since, code, what);
    assert.match(error.message, words, what);
    assert.ok(!world.calls.some(call => call.startsWith('file ')), `${what}: no file is read for a review that is not made.`);
  }
});

test('the command a refusal gives is the one the person typed, with its mode and comment flag', async () => {
  const input = { snapshot: snapshotOf([first]), earlier: reviewOf(snapshotOf([first])) };
  for (const mode of ['review', 'deep', 'quick']) {
    for (const flag of [undefined, '--preview', '--publish', '--no-comment']) {
      await refusal(service([first]), { ...input, mode, request: { ...REQUEST, ...(flag ? { flag } : {}) } });
    }
  }
  const none = await refusal(service([first]), { snapshot: input.snapshot, earlier: null, mode: 'deep' });
  assert.match(none.message, /no saved \/pr-deep review of this PR/);
  assert.doesNotMatch(none.message, /stays as it is/, 'No earlier review is named where none was found.');
});

test('where several cases apply, the first in order is the reason, and no request is made beyond it', async () => {
  const unfit = change => { const snapshot = structuredClone(snapshotOf([first])); change(snapshot); return reviewOf(snapshot); };
  const order = async (world, input) => { const error = await refusal(world, input); return [error.since, world.calls]; };
  const unknown = { compared: { missing: true } };
  const shrunk = [first, second([A, BB])], renamed = [first, second([A, BB, entry('/moved.js', { type: 'rename', from: '/c.js' })])];
  // 2 before 3 and 4: the earlier review's own state comes before the PR's.
  assert.deepEqual(await order(service(shrunk), { snapshot: snapshotOf(shrunk, { targetRef: 'refs/heads/release', complete: false }), earlier: unfit(s => { s.filesComplete = false; }) }), ['earlier', []]);
  // 3 before 4.
  assert.deepEqual(await order(service(shrunk), { snapshot: snapshotOf(shrunk, { targetRef: 'refs/heads/release', complete: false }), earlier: reviewOf(snapshotOf([first])) }), ['target', []]);
  // 4 before 5: an incomplete list, in a PR whose iteration 1 is no longer the one reviewed.
  const other = [{ ...first, source: commit('X2') }, second()];
  assert.deepEqual(await order(service(other), { snapshot: snapshotOf(other, { plain: false }), earlier: reviewOf(snapshotOf([first])) }), ['snapshot', []]);
  // 5 before 6: no request about commits that are not the iteration's.
  assert.deepEqual(await order(service(other, unknown), { snapshot: snapshotOf(other), earlier: reviewOf(snapshotOf([first])) }), ['iterations', []]);
  // 6 before 7: nothing is asked of the lists where Azure DevOps no longer has the reviewed commit.
  assert.deepEqual(await order(service(renamed, { ...unknown, lists: { 1: { plain: false } } }), { snapshot: snapshotOf(renamed), earlier: reviewOf(snapshotOf([first])) }), ['history', ['commits']]);
  // 7 before 8: the comparison is not asked for where the earlier list is another one now.
  assert.deepEqual(await order(service(renamed, { lists: { 1: { entries: [A, BB] } }, between: { complete: false } }), { snapshot: snapshotOf(renamed), earlier: reviewOf(snapshotOf([first])) }), ['list', ['commits', 'list 1']]);
  // 8 before 9: a comparison that is not whole says nothing of what was renamed.
  assert.deepEqual(await order(service(renamed, { between: { complete: false } }), { snapshot: snapshotOf(renamed), earlier: reviewOf(snapshotOf([first])) }), ['comparison', ['commits', 'list 1', 'between 1..2']]);
  // Nothing is asked after 9, and nothing is read: also not for a finding whose lines may have moved.
  assert.deepEqual(await order(service(renamed), { snapshot: snapshotOf(renamed), earlier: reviewOf(snapshotOf([first]), { rows: [reported('F-1', '/c.js:1')] }) }), ['renamed', ['commits', 'list 1', 'between 1..2']]);
});

test('that a rebase or a force push replaced the reviewed commit changes nothing: the lists and the files\' bytes decide, as after any push', async () => {
  const rows = [reported('F-1', '/a.js:2'), reported('F-2', '/c.js:3'), reported('F-3', 'base:/a.js:4', { inline: false }), reported('F-4', 'base:/c.js:4', { inline: false })];
  const at = { [X]: { '/c.js': lines(...numbered(8)) }, [Y]: { '/c.js': `added\n${lines(...numbered(8))}` } };
  const build = async (iterations, compared) => { const { same, ...result } = await prepare(service(iterations, { at, compared }), { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { rows }) }); return result; };
  // Whatever Azure DevOps says of the history of the two commits (none is asked for): the answer is the one after an ordinary push.
  const pushed = [first, second()], plain = await build(pushed);
  assert.deepEqual([plain.reviewed, plain.carried, plain.left, plain.round], [['/c.js'], ['/a.js', '/b.js'], 0, 2]);
  assert.deepEqual(fatesNow(plain), { 'F-1': 'carried /a.js:2', 'F-2': 'carried /c.js:4, was /c.js:3', 'F-3': 'carried base:/a.js:4', 'F-4': 'carried base:/c.js:4' });
  assert.deepEqual(await build(pushed, (base, target) => ({ base, target, common: commit('M'), behind: 3 })), plain);
  // A rebase onto a target that moved: another merge base, and other text on the base side of the one file the target changed too.
  const rebased = [first, { id: 2, source: Y, common: commit('B2'), entries: [A, BB, entry('/c.js', { head: 'new', base: 'the target\'s' })] }];
  const result = await build(rebased);
  assert.deepEqual([result.reviewed, result.carried, result.left, result.round], [['/c.js'], ['/a.js', '/b.js'], 0, 2]);
  assert.deepEqual(fatesNow(result), { 'F-1': 'carried /a.js:2', 'F-2': 'carried /c.js:4, was /c.js:3', 'F-3': 'carried base:/a.js:4', 'F-4': 'file only base:/c.js, was base:/c.js:4' }, 'A finding at the merge base keeps its lines only where its file is the same on both sides.');
  // A file whose two sides are the ones reviewed is carried; one that only the target changed is reviewed again.
  const onlyBase = [first, { id: 2, source: Y, common: commit('B2'), entries: [A, BB, entry('/c.js', { base: 'the target\'s' })] }];
  assert.deepEqual((await build(onlyBase)).reviewed, ['/c.js']);
});

test('where a file of the earlier review left the PR without being renamed, every file is reviewed again and nothing is carried; the findings, the round and the marks go on', async () => {
  const text = numbered(20), at = { [X]: { '/b.js': 'added\n', '/c.js': lines(...text) }, [Y]: { '/c.js': lines(...numbered(20, { 3: 'line 3 as it was' })) } };
  const rows = [reported('F-1', '/a.js:2'), reported('F-2', '/c.js:3'), reported('F-3', '/c.js:12'), reported('F-4', '/b.js:1')];
  const earlier = () => reviewOf(snapshotOf([first]), { rows, gaps: [{ pass: 1, session: 's1', files: ['/a.js', '/c.js'], gaps: ['The retry path was not traced.'] }], adjustments: { excluded: ['F-1'], severity: { 'F-2': 'low' } } });
  const build = (entries, between = []) => { const iterations = [first, second(entries)]; return prepare(service(iterations, { at, between }), { snapshot: snapshotOf(iterations), earlier: earlier() }); };
  // The change of /c.js was taken back and /b.js, which the PR had added, is deleted again: /a.js is as it was, and reviewed again.
  const result = await build([A], [entry('/c.js', { head: 'as it was', base: '/c.js head' }), entry('/b.js', { type: 'delete' })]);
  assert.deepEqual([result.reviewed, result.carried, result.left], [['/a.js'], [], 2]);
  assert.deepEqual(fatesNow(result), { 'F-1': 'carried /a.js:2', 'F-2': 'file only /c.js, was /c.js:3', 'F-3': 'carried /c.js:12', 'F-4': 'file only /b.js, was /b.js:1' });
  assert.deepEqual(result.rows.map(row => [row.id, row.inline, row.check]), [['F-1', true, undefined], ['F-2', false, undefined], ['F-3', false, undefined], ['F-4', false, undefined]], 'Each is checked, and only one on a file of the PR can take a comment on its lines.');
  assert.deepEqual([...result.origins.values()].map(item => item.changes), [[{ path: '/c.js', changeType: ['edit'] }, { path: '/b.js', changeType: ['delete'] }]], 'The check is told what became of them.');
  assert.deepEqual([result.gaps, result.adjustments, result.lastId, result.round], [[], { excluded: ['F-1'], severity: { 'F-2': 'low' }, carried: 'aaaaaaaa' }, 4, 2]);
  // /a.js was reviewed by every pass before: a new finding there still says that it was there to be found.
  assert.deepEqual([await result.same('/a.js:7', { reviewed: true }), await result.same('/c.js:12', { reviewed: true })], [true, true]);
  // A rename that was taken back, and one that Azure DevOps lists as a file deleted and another added, are files that left.
  const wasMoved = [{ ...first, entries: [A, entry('/moved.js', { type: 'rename', from: '/c.js' })] }, second([A])];
  const back = await prepare(service(wasMoved, { between: [entry('/c.js', { type: 'rename', from: '/moved.js' })] }), { snapshot: snapshotOf(wasMoved), earlier: reviewOf(snapshotOf(wasMoved.slice(0, 1))) });
  assert.deepEqual([back.reviewed, back.carried, back.left], [['/a.js'], [], 1]);
  const apart = await build([A, entry('/b2.js', { type: 'add' }), C], [entry('/b.js', { type: 'delete' }), entry('/b2.js', { type: 'add' })]);
  assert.deepEqual([apart.reviewed, apart.carried, apart.left], [['/a.js', '/b2.js', '/c.js'], [], 1]);
  // Azure DevOps names two files as renamed from one another where neither changed (measured on a PR whose one file
  // repeats what the other held). What left is no rename while the other one is as it was reviewed.
  const swapped = [entry('/b.js', { type: 'edit, rename', from: '/c.js', head: '/b.js head', base: '/c.js head' }), entry('/c.js', { type: 'edit, rename', from: '/b.js', head: 'as it was', base: '/b.js head' })];
  const beside = await build([A, BB], swapped);
  assert.deepEqual([beside.reviewed, beside.carried, beside.left], [['/a.js', '/b.js'], [], 1]);
  const over = [first, second([A, entry('/b.js', { type: 'add', head: 'what /c.js held' })])];
  assert.equal((await refusal(service(over, { between: swapped }), { snapshot: snapshotOf(over), earlier: earlier() })).since, 'renamed', 'The other file changed: what left may stand there now.');
});

test('a rename of a file outside the earlier review\'s list refuses only where a finding reported there stood on it, at HEAD, and only once it was renamed since', async () => {
  const MOVED = entry('/new.js', { type: 'rename', from: '/old.js' }), then = snapshotOf([first]);
  const goesOn = async (what, iterations, earlier, more) => { const result = await prepare(service(iterations, more), { snapshot: snapshotOf(iterations), earlier }); assert.equal(result.review, 'aaaaaaaa', what); return result; };
  const renamed = [first, second([...second().entries, MOVED])];
  await goesOn('nothing is known of that file', renamed, reviewOf(then, { rows: [reported('F-1', '/a.js:1')] }));
  // What was found at the merge base stands on the file as it is there, whatever its name is now.
  assert.deepEqual(fatesNow(await goesOn('a finding at the merge base', renamed, reviewOf(then, { rows: [reported('F-1', 'base:/old.js:2', { inline: false })] }))), { 'F-1': 'carried base:/old.js:2' });
  await goesOn('a row that is no finding of the review', renamed, reviewOf(then, { rows: [{ ...reported('F-1', '/old.js:2'), status: 'NEEDS_INFO' }] }));
  // It had its name when that review was made, and nothing took over since.
  const before = { ...first, entries: [...first.entries, MOVED] };
  await goesOn('renamed before', [before, second([...second().entries, MOVED])], reviewOf(snapshotOf([before]), { rows: [reported('F-1', '/old.js')] }));
  // The file is back in the PR under its own name, beside one that Azure DevOps pairs with it.
  await goesOn('it is in the PR again', [first, second([...second().entries, MOVED, entry('/old.js')])], reviewOf(then, { rows: [reported('F-1', '/old.js')] }));
});

test('a push that took the PR back to the commit where findings were reported gives them their places there: at the merge base only where the PR has the base it had then', async () => {
  const rows = [reported('F-1', '/b.js:7', { origin: { review: '88888888', commit: Y, location: '/a.js:3' } }), reported('F-2', '/a.js:8', { origin: { review: '88888888', commit: Y, location: 'base:/a.js:2' } })];
  const was = { ...second([A, C]), id: 1 }, rebased = { ...first, id: 2, common: commit('B2') }, again = common => ({ ...second([A, C]), id: 3, common });
  for (const [common, place] of [[B, 'carried base:/a.js:2, was /a.js:8'], [commit('B2'), 'carried /a.js:8']]) {
    const world = service([was, rebased, again(common)]), earlier = reviewOf(snapshotOf([was, rebased]), { method: madeWith(3), rows });
    const result = await prepare(world, { snapshot: snapshotOf([was, rebased, again(common)]), earlier });
    assert.deepEqual(fatesNow(result), { 'F-1': 'carried /a.js:3, was /b.js:7', 'F-2': place });
    assert.deepEqual([result.rows.map(row => row.check), [...result.origins]], [rows.map(() => ({ state: 'open', code: 'same-commit' })), []], 'Known without a check.');
    assert.deepEqual(world.calls, ['commits', 'list 2', 'between 2..3']);
  }
  // The PR had that commit against two bases before: which of them the finding was reported against is not known. The base is
  // the one of the review before, so its lines are what they were there.
  const twice = [{ ...was, common: commit('B0') }, { ...was, id: 2 }, { ...first, id: 3 }, { ...was, id: 4 }], based = [reported('F-1', 'base:/a.js:2', { inline: false, origin: { review: '88888888', commit: Y, location: 'base:/a.js:2' } })];
  const result = await prepare(service(twice), { snapshot: snapshotOf(twice), earlier: reviewOf(snapshotOf(twice.slice(0, 3)), { method: madeWith(3), rows: based }) });
  assert.deepEqual(fatesNow(result), { 'F-1': 'carried base:/a.js:2' });
});

test('a request that fails is none of the cases: the run fails with that failure and can be run again', async () => {
  const iterations = [first, second()], input = () => ({ snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { rows: [reported('F-1', '/c.js:1')] }) });
  const failure = new AzureError('Azure DevOps throttled the request.', { kind: 'throttled', transient: true });
  for (const world of [service(iterations, { compared: failure }), service(iterations, { lists: { 1: failure } }), service(iterations, { between: failure }), service(iterations, { at: { [X]: { '/c.js': failure } } })]) {
    await assert.rejects(prepare(world, input()), error => error === failure && !(error instanceof SinceRefusal));
  }
});

test('only a file that Azure DevOps says is not there is gone: a 404 for the repository, the commit or nothing named ends the run and gives up no place', async () => {
  // F-1 stands on a file outside the PR's changed files, so its lines are read at both commits.
  const iterations = [first, second()], text = lines('a', 'b');
  const input = () => ({ snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { rows: [reported('F-1', '/lib/support.js:1', { inline: false })] }) });
  const notFound = code => new AzureError('Azure DevOps could not find it (HTTP 404).', { kind: 'not-found', status: 404, ...(code ? { code } : {}) });
  for (const code of ['GitRepositoryNotFoundException', 'GitCommitDoesNotExistException', 'ProjectDoesNotExistWithNameException', '']) {
    for (const at of [{ [X]: { '/lib/support.js': text }, [Y]: { '/lib/support.js': notFound(code) } }, { [X]: { '/lib/support.js': notFound(code) } }]) {
      const failure = Object.values(Object.values(at).at(-1))[0];
      await assert.rejects(prepare(service(iterations, { at }), input()), error => error === failure && !(error instanceof SinceRefusal), code || 'a 404 that names nothing');
    }
  }
  // Azure DevOps' word for an item that is not there, at either commit, leaves the finding its file alone.
  const gone = await prepare(service(iterations, { at: { [X]: { '/lib/support.js': text } } }), input());
  assert.deepEqual(fatesNow(gone), { 'F-1': 'file only /lib/support.js, was /lib/support.js:1' });
  const unreadable = await prepare(service(iterations, { at: { [Y]: { '/lib/support.js': text } } }), input());
  assert.deepEqual(fatesNow(unreadable), { 'F-1': 'file only /lib/support.js, was /lib/support.js:1' });
  const there = await prepare(service(iterations, { at: { [X]: { '/lib/support.js': text }, [Y]: { '/lib/support.js': text } } }), input());
  assert.deepEqual(fatesNow(there), { 'F-1': 'carried /lib/support.js:1' });
});

// ------------------------------------------------------------------ what a person can deal with

/**
 * The question whether code at Y is as it was at X (`sameCode`), over one file whose lines are given at both commits,
 * unless `at` gives the files; `reads` names every file read. The file is listed at both commits with other bytes and
 * every pass covered it, unless the lists or `covered` say otherwise.
 */
function compared({ before, after, at = { X: { '/a.js': before }, Y: { '/a.js': after } }, x = [entry('/a.js')], y = [entry('/a.js', { head: 'new' })], between = [], covered = () => true, stopped }) {
  const reads = [];
  const read = async (path, version) => {
    const where = version === X ? 'X' : 'Y', file = at[where][path];
    reads.push(`${where} ${path}`);
    if (file instanceof Error) throw file;
    if (file === undefined) throw new AzureError(`No file at ${path}.`, { kind: 'not-found', status: 404, code: 'GitItemNotFoundException' });
    return typeof file === 'string' ? { path, version, latin1: file } : Array.isArray(file) ? { path, version, latin1: lines(...file) } : { path, version, ...file };
  };
  const same = sameCode({ X, Y, listX: listedFiles(x), listY: listedFiles(y), renames: renamedPaths(between), covered, read, stopped });
  return { reads, now: (location, options = { reviewed: true }) => same(location, options) };
}

test('code is as it was where its lines and three more on each side are: a line changed, taken out or put in there says otherwise, and one beyond them does not', async () => {
  // The finding stands on lines 6 and 7 of twelve at X, so lines 3 to 10 are looked at.
  const file = numbered(12), changed = [], removed = [], added = [];
  for (let line = 1; line <= 12; line++) {
    if (!await compared({ before: file, after: numbered(12, { [line]: 'another line' }) }).now('/a.js:6-7')) changed.push(line);
    // With a line less or more above it, the finding stands a line further up or down at Y.
    if (![6, 7].includes(line) && !await compared({ before: file, after: file.filter((_, index) => index !== line - 1) }).now(line < 6 ? '/a.js:5-6' : '/a.js:6-7')) removed.push(line);
    if (!await compared({ before: file, after: file.toSpliced(line - 1, 0, 'a new line') }).now(line <= 6 ? '/a.js:7-8' : '/a.js:6-7')) added.push(line);
  }
  assert.deepEqual(changed, [3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(removed, [3, 4, 5, 8, 9, 10]);
  assert.deepEqual(added, [4, 5, 6, 7, 8, 9, 10], 'A line put in before one of lines 4 to 10 stands among those looked at.');
  // Every way to write a place at the source commit is read alike.
  for (const location of ['/a.js:6-7', 'head:/a.js:6-7', 'head:/a.js:6', ' /a.js:7 ']) assert.equal(await compared({ before: file, after: numbered(12, { 1: 'another line' }) }).now(location), true, location);
});

test('near the beginning or the end of a file, how near it is belongs to the lines looked at', async () => {
  const file = numbered(12), above = ['a new first line', ...file], below = [...file, 'a new last line'];
  const at = async (after, moved) => { const same = []; for (let line = 1; line <= 12; line++) if (await compared({ before: file, after }).now(`/a.js:${line + moved}`)) same.push(line); return same; };
  assert.deepEqual(await at(above, 1), [4, 5, 6, 7, 8, 9, 10, 11, 12], 'A line put in before the first one is seen from lines 1 to 3.');
  assert.deepEqual(await at(below, 0), [1, 2, 3, 4, 5, 6, 7, 8, 9], 'And one after the last from lines 10 to 12.');
  assert.deepEqual(await at(file.slice(1), -1), [5, 6, 7, 8, 9, 10, 11, 12], 'The first line taken out.');
  assert.deepEqual(await at(file.slice(0, -1), 0), [1, 2, 3, 4, 5, 6, 7, 8], 'The last line taken out: line 12 is not in the file any more.');
  // A file shorter than what is looked at, one without a last line break, and an empty one.
  assert.equal(await compared({ before: ['one', 'two'], after: ['one', 'two'] }).now('/a.js:1-2'), true);
  assert.equal(await compared({ before: 'one\ntwo', after: 'one\ntwo\n' }).now('/a.js:2'), true);
  assert.equal(await compared({ before: ['one', 'two'], after: ['one', 'two', ''] }).now('/a.js:2'), false);
  // A carriage return is a part of a line break where a line feed follows it, and a character of its line where the file ends with it.
  assert.equal(await compared({ before: 'one\r\ntwo\r\n', after: 'one\ntwo\n' }).now('/a.js:2'), true);
  assert.deepEqual([await compared({ before: 'one\ntwo', after: 'one\ntwo\r' }).now('/a.js:2'), await compared({ before: 'one\ntwo\r', after: 'one\ntwo' }).now('/a.js:2'), await compared({ before: 'one\ntwo\r', after: 'another\nx\ny\nz\none\ntwo\r' }).now('/a.js:6')], [false, false, false]);
  assert.equal(await compared({ before: ['z', 'y', 'x', 'w', 'one'].join('\n') + '\r', after: ['v', 'z', 'y', 'x', 'w', 'one'].join('\n') + '\r' }).now('/a.js:6'), true);
  // The same line further up counts as the same text: which of the two stood there before is not known.
  const seven = numbered(7).join('\n');
  assert.deepEqual([await compared({ before: `${seven}\n${seven}\r`, after: `${seven}\r\r\n${seven}\r` }).now('/a.js:11'), await compared({ before: `${seven}\n${seven}\r`, after: `new\n${seven}\n${seven}\r` }).now('/a.js:12')], [false, true]);
  assert.equal(await compared({ before: '', after: ['one'] }).now('/a.js:1'), false);
});

test('for random edits code is as it was exactly where the lines looked at stand next to each other at the earlier commit too', async () => {
  let state = 90; const random = n => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return Math.floor((state / 2 ** 32) * n); };
  const seen = { true: 0, false: 0 };
  for (let round = 0; round < 400; round++) {
    // Every line's text stands once, so what is next to what is known without a comparison.
    let number = 0; const line = () => `text ${++number}`, before = Array.from({ length: 1 + random(14) }, line), after = [...before];
    for (let edits = random(4); edits > 0; edits--) after.splice(random(after.length + 1), random(3), ...Array.from({ length: random(3) }, line));
    if (!after.length) continue;
    const framed = rows => ['<3', '<2', '<1', ...rows, '1>', '2>', '3>'], joined = rows => `\n${rows.join('\n')}\n`, earlier = joined(framed(before));
    const world = compared({ before, after });
    for (let tries = 0; tries < 4; tries++) {
      const start = 1 + random(after.length), end = Math.min(after.length, start + random(3)), expected = earlier.includes(joined(framed(after).slice(start - 1, end + 6)));
      seen[expected]++;
      assert.equal(await world.now(`/a.js:${start}-${end}`), expected, JSON.stringify({ before, after, start, end }));
    }
  }
  assert.ok(seen.true > 300 && seen.false > 300, JSON.stringify(seen));
});

test('code is not shown to be as it was without the evidence: a place at the merge base or without lines, a file that is not the same one or that a pass left out, text that stands more often now, and a file that cannot be read', async () => {
  const file = numbered(12), later = numbered(12, { 1: 'another line' });
  const world = (more = {}) => compared({ before: file, after: later, ...more });
  assert.equal(await world().now('/a.js:8'), true);
  for (const location of ['base:/a.js:8', '/a.js', 'head:/a.js', 'somewhere in /a.js', '', undefined, null]) assert.equal(await world().now(location), false, String(location));
  // A line the file does not have is not found at the earlier commit either.
  assert.equal(await world().now('/a.js:12-13'), false);
  // The earlier review has to have listed the file and every pass to have covered it, or the finding was not there to be
  // found. For a finding that is there from before, that is not asked.
  for (const [what, more] of [['a file only the later list has', { x: [] }], ['a file that a pass left out', { covered: path => path !== '/a.js' }]]) {
    assert.equal(await world(more).now('/a.js:8'), false, what);
    assert.equal(await world(more).now('/a.js:8', {}), true, what);
  }
  // Which file the path holds is in doubt: it was renamed onto it, in the lists or by the comparison of the two commits.
  assert.equal(await world({ y: [entry('/a.js', { type: 'edit, rename', from: '/old.js', head: 'new' })] }).now('/a.js:8'), false);
  assert.equal(await world({ between: [entry('/a.js', { type: 'rename', from: '/b.js' })] }).now('/a.js:8'), false);
  assert.equal(await world({ between: [entry('/b.js', { type: 'rename', from: '/a.js' })] }).now('/a.js:8'), false);
  // The same text at several places: the same one of as many is meant, and with one more or less nothing is.
  const block = ['a', 'b', 'c', 'here', 'd', 'e', 'f'], twice = ['top', ...block, ...block, 'end'];
  assert.equal(await compared({ before: twice, after: ['another top', ...block, ...block, 'end'] }).now('/a.js:12'), true);
  assert.equal(await compared({ before: twice, after: ['top', ...block, ...block, ...block, 'end'] }).now('/a.js:12'), false);
  assert.equal(await compared({ before: ['top', ...block, ...block, ...block, 'end'], after: twice }).now('/a.js:5'), false);
  // A file with the same blob is the same file: nothing is read. Else a file that cannot be read, or compared, shows nothing.
  const quiet = world({ y: [entry('/a.js')] });
  assert.deepEqual([await quiet.now('/a.js:8'), quiet.reads], [true, []]);
  const failure = new AzureError('Azure DevOps did not answer.', { kind: 'timeout' });
  for (const [what, X, Y] of [['a read that fails at the later commit', file, failure], ['a read that fails at the earlier one', failure, later], ['no file at the earlier commit', undefined, later], ['a binary file', file, { binary: true }], ['a file that is too large', { tooLarge: true }, later]]) {
    assert.equal(await compared({ at: { X: { '/a.js': X }, Y: { '/a.js': Y } } }).now('/a.js:8'), false, what);
  }
  // Where the run was stopped, a read that fails ends it as everywhere.
  await assert.rejects(compared({ at: { X: { '/a.js': failure }, Y: { '/a.js': later } }, stopped: () => true }).now('/a.js:8'), error => error === failure);
});

test('a finding is marked where its own place and that of every report merged into it are as they were, and an earlier finding keeps its mark only as long as that is shown again', async () => {
  const [old, now] = [commit('marked at'), commit('marked now')];
  const place = (id, location, more = {}) => ({ id, status: 'REPORTED', finding: { location, severity: 'medium' }, ...more });
  const merged = (id, into, location) => ({ id, status: 'MERGED', mergedInto: into, mergedFinding: { location } });
  const carriedOver = (id, location, more = {}) => place(id, location, { carried: { review: 'aaaaaaaa', commit: old }, ...more });
  // Every place on a file named "same" is as it was.
  // Unless a test says otherwise, the program found every earlier finding again on the lines it is at.
  const marksOf = async (rows, fresh, { marked = old, pushed = true, placed = new Map(rows.filter(row => row.carried).map(row => [row.id, row.finding.location])) } = {}) => {
    const asked = [];
    await markUnchangedCode(rows, fresh, { marked, head: now, placed, same: pushed ? async (location, { reviewed }) => { asked.push(`${reviewed ? 'reviewed ' : ''}${location}`); return String(location).startsWith('/same'); } : null });
    return { marks: Object.fromEntries(rows.filter(row => Object.hasOwn(row, 'unchangedCode')).map(row => [row.id, row.unchangedCode === now ? 'now' : row.unchangedCode])), asked: asked.sort() };
  };

  // New findings: the place of the finding, and of each report of this run that it stands for, by any reviewer.
  const fresh = [place('F-1', '/same.js:1'), place('F-2', '/other.js:1'), place('F-3', '/same.js:3'), merged('F-4', 'F-3', '/same.js:4'), place('F-5', '/same.js:5'), merged('F-6', 'F-5', '/same.js:6'), merged('F-7', 'F-5', '/other.js:7'),
    { id: 'F-8', status: 'NEEDS_INFO', finding: { location: '/same.js:8' } }];
  assert.deepEqual(await marksOf(fresh, fresh), { marks: { 'F-1': 'now', 'F-3': 'now' }, asked: ['/other.js:1', '/other.js:7', '/same.js:1', '/same.js:3', '/same.js:4', '/same.js:5', '/same.js:6'].map(location => `reviewed ${location}`) });

  // Earlier findings: only one that the earlier review marked for its own commit is looked at, at its place now and at
  // that of each report of this run that was merged into it. Whether a pass covered its file is not asked again.
  const reports = [merged('F-21', 'F-13', '/same.js:21'), merged('F-22', 'F-14', '/other.js:22')];
  const kept = () => [carriedOver('F-11', '/same.js:11', { unchangedCode: old }), carriedOver('F-12', '/other.js:12', { unchangedCode: old }), carriedOver('F-13', '/same.js:13', { unchangedCode: old }), carriedOver('F-14', '/same.js:14', { unchangedCode: old }),
    carriedOver('F-15', '/same.js:15'), carriedOver('F-16', '/same.js:16', { unchangedCode: commit('another') }), carriedOver('F-17', '/same.js:17', { unchangedCode: true })];
  assert.deepEqual(await marksOf([...kept(), ...reports], reports), { marks: { 'F-11': 'now', 'F-13': 'now' }, asked: ['/other.js:12', '/other.js:22', '/same.js:11', '/same.js:13', '/same.js:14', '/same.js:21'] });
  // What counts is where the program found the finding's own lines again. One whose lines it did not find, and that its
  // check or a reviewer placed on other lines, stands where nothing changed and has lost its own; one that was reported
  // again elsewhere is looked at on its own lines and at that report.
  assert.deepEqual(await marksOf([carriedOver('F-11', '/same.js:40', { unchangedCode: old }), carriedOver('F-13', '/same.js:21', { unchangedCode: old }), carriedOver('F-14', '/same.js:22', { unchangedCode: old }), merged('F-21', 'F-13', '/same.js:21'), merged('F-23', 'F-14', '/same.js:22')],
    [merged('F-21', 'F-13', '/same.js:21'), merged('F-23', 'F-14', '/same.js:22')], { placed: new Map([['F-13', '/same.js:13'], ['F-14', '/other.js:14']]) }),
  { marks: { 'F-13': 'now' }, asked: ['/other.js:14', '/same.js:13', '/same.js:21', '/same.js:22', 'undefined'] });
  // An earlier review that made no marks of its own (0.8.0 copies what it does not know) has none to go by.
  assert.deepEqual(await marksOf(kept(), [], { marked: null }), { marks: {}, asked: [] });

  // With nothing pushed no new finding is marked: every line is as it was, and nothing tells the findings apart. An
  // earlier one keeps its mark, unless a report of this run was merged into it.
  const still = [carriedOver('F-11', '/same.js:11', { unchangedCode: old }), carriedOver('F-13', '/same.js:13', { unchangedCode: old }), place('F-31', '/same.js:31')];
  assert.deepEqual(await marksOf([...still, reports[0]], [reports[0], still[2]], { pushed: false }), { marks: { 'F-11': 'now' }, asked: [] });
});

test('a comment can be closed where every finding it is about is fixed, whichever review of the chain found that and whatever it was merged into', () => {
  const row = (marker, thread, ...findings) => ({ marker, thread, findings });
  const left = (id, reason, into) => ({ id, reason, ...(into ? { into } : {}) });
  const retired = [left('F-1', 'fixed'), left('F-2', 'merged', 'F-1'), left('F-3', 'merged', 'F-2'), left('F-4', 'merged', 'F-9'), left('F-5', 'needs-info'), left('F-6', 'merged', 'F-7'), left('F-7', 'merged', 'F-6'), left('F-8', 'fixed')];
  const of = (...comments) => fixedComments(comments, retired).map(({ thread, markers, findings }) => [thread, markers.join(), findings.join()]);
  assert.deepEqual(of(row('m1', 11, 'F-1'), row('m2', 12, 'F-1', 'F-8'), row('m3', 13, 'F-3')), [[11, 'm1', 'F-1'], [12, 'm2', 'F-1,F-8'], [13, 'm3', 'F-3']], 'Fixed, two of them fixed, and one that stands for a fixed one.');
  // F-9 is still a finding, F-4 was merged into it, F-5 was never reported, F-6 and F-7 name each other, F-99 is unknown, and a comment without findings names none.
  assert.deepEqual(of(row('m1', 11, 'F-9'), row('m2', 12, 'F-1', 'F-9'), row('m3', 13, 'F-4'), row('m4', 14, 'F-5'), row('m5', 15, 'F-6'), row('m6', 16, 'F-99'), row('m7', 17)), []);
  // The rows of one thread are one comment: it is listed once, and one row that is not settled keeps it off the list.
  assert.deepEqual(of(row('m1', 11, 'F-1'), row('m2', 11, 'F-8'), row('m1', 11, 'F-1')), [[11, 'm1,m2', 'F-1,F-8']]);
  assert.deepEqual(of(row('m1', 11, 'F-1'), row('m1', 11, 'F-1', 'F-9')), []);
  assert.deepEqual(of(row('m1', 11, 'F-9'), row('m2', 11, 'F-1')), []);
  assert.deepEqual(of(row('m1', 11, 'F-1'), row('m1', 11)), []);
  assert.deepEqual(fixedComments([], retired), []);
});

test('the round is one more than that of the earlier review after a push and the same without one; where a review of the chain said none, it is said to be that or a later one', async () => {
  const pushed = [first, second()];
  const at = { [X]: { '/c.js': 'x\n' }, [Y]: { '/c.js': 'y\n' } };
  const since = (more = {}) => ({ version: 3, since: { review: '99999999', commit: W, lastId: 3, retired: [], models: ['p/a'], ...more } });
  // An earlier review of each kind: its own round, by what it says or by its two commits.
  for (const [what, method, number, atLeast] of [['an ordinary review', {}, 1, false], ['a later round', since({ round: 4 }), 4, false], ['one that says "or later"', since({ round: 4, roundAtLeast: true }), 4, true],
    ['one of 0.8.0 or earlier after a push', since(), 2, true], ['one of 0.8.0 or earlier without a push', since({ commit: X }), 1, true], ['one of 0.7.2', { ...since(), version: 2 }, 2, true], ['a round that is none', since({ round: 0 }), 2, true], ['a round that is no number', since({ round: '3' }), 2, true]]) {
    const earlier = () => reviewOf(snapshotOf([first]), { rows: [reported('F-1', '/a.js:2')], method, uncovered: { 2: ['/b.js'] } });
    const after = await prepare(service(pushed, { at }), { snapshot: snapshotOf(pushed), earlier: earlier() }), again = await prepare(service([first]), { snapshot: snapshotOf([first]), earlier: earlier() });
    assert.deepEqual([after.round, after.roundAtLeast, again.round, again.roundAtLeast], [number + 1, atLeast, number, atLeast], what);
    // Marks count only from a review that says its round: from AZPR 0.9.0 on, each review tests them for its own commit.
    const says = method.since?.round === 4;
    assert.deepEqual([after.marked, again.marked], says ? [X, X] : [null, null], what);
    assert.deepEqual([typeof after.same, again.same], ['function', null], `${what}: without a push no code is told from other code.`);
  }
});

test('whether a new finding stands on code that did not change is asked of the two commits the run compares', async () => {
  const iterations = [first, second()], text = numbered(20);
  const at = { [X]: { '/c.js': lines(...text) }, [Y]: { '/c.js': lines(...numbered(20, { 3: 'line 3 changed' })) } };
  const same = async (location, { uncovered, options = { reviewed: true } } = {}) => (await prepare(service(iterations, { at }), { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { uncovered }) })).same(location, options);
  assert.deepEqual([await same('/c.js:12'), await same('/c.js:5'), await same('/a.js:5'), await same('/elsewhere.js:5')], [true, false, true, false]);
  // The second pass of the earlier review left the file out: nobody can say that the finding was there to be found.
  assert.equal(await same('/c.js:12', { uncovered: { 2: ['/c.js'] } }), false);
  assert.equal(await same('/c.js:12', { uncovered: { 2: ['/c.js'] }, options: {} }), true);
});

test('a finding without lines is not shown to stand on unchanged code, also not on a file whose fingerprint is the earlier one', async () => {
  const world = compared({ at: { X: {}, Y: {} }, y: [entry('/a.js')] });
  assert.equal(await world.now('/a.js:8'), true);
  for (const location of ['/a.js', 'head:/a.js']) {
    for (const options of [{ reviewed: true }, {}]) assert.equal(await world.now(location, options), false, `${location} names no lines`);
  }
  assert.deepEqual(world.reads, []);
});

test('equal fingerprints do not undo the doubt about which file a path holds: code there is not shown to be as it was', async () => {
  for (const [what, between] of [['renamed onto the path', [entry('/a.js', { type: 'rename', from: '/b.js' })]], ['renamed from the path', [entry('/b.js', { type: 'rename', from: '/a.js' })]]]) {
    assert.equal(await compared({ at: { X: {}, Y: {} }, y: [entry('/a.js')], between }).now('/a.js:8'), false, what);
  }
});

test('a rename that only the comparison of the iterations names is asked for unchanged code too', async () => {
  const iterations = [first, second([A, BB, C])], between = [{ changeType: 'rename', item: { path: '/q.js' }, originalPath: '/a.js' }];
  const { same } = await prepare(service(iterations, { between }), { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first])) });
  assert.equal(await same('/b.js:1', { reviewed: true }), true);
  assert.equal(await same('/a.js:2', { reviewed: true }), false, 'the run did not hand on the rename that the comparison names');
});

test('a read that fails at the PR\'s present commit alone ends the run too: no finding loses its lines for it', async () => {
  const iterations = [first, second()], text = lines(...numbered(3));
  for (const failure of [new AzureError('Azure DevOps throttled the request.', { kind: 'throttled', transient: true }), new AzureError('Azure DevOps did not answer.', { kind: 'timeout', transient: true })]) {
    const world = service(iterations, { at: { [X]: { '/c.js': text }, [Y]: { '/c.js': failure } } });
    await assert.rejects(prepare(world, { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { rows: [reported('F-1', '/c.js:1')] }) }), error => error === failure, failure.kind);
  }
});

// ------------------------------------------------------------------ requests side by side

/**
 * A `--since` run over `count` changed files (`/f0.js` and on) in which no request ends by itself: whenever the run waits,
 * `pick` chooses which of the waiting ones ends next (an index of them). `fail` gives the failure of a file's read by
 * `X /path` or `Y /path`. `log` names each read of a file as it is begun and as it ends, `begun`
 * those begun, and `peaks` the most files read and the most comparisons of iterations asked for at a time.
 */
async function steered({ count, rows, pick = () => 0, fail = {}, before = [], method }) {
  const paths = Array.from({ length: count }, (_, index) => `/f${index}.js`), text = numbered(12);
  const list = head => paths.map(path => entry(path, { head: `${path} ${head}` }));
  const iterations = [...before.map((source, index) => ({ id: index + 1, source, common: B, entries: list('old') })), { id: before.length + 1, source: X, common: B, entries: list('X') }, { id: before.length + 2, source: Y, common: B, entries: list('Y') }];
  // Two lines are added at the top of every file, and in every third one line 5 changes.
  const at = { [X]: Object.fromEntries(paths.map(path => [path, lines(...text)])), [Y]: Object.fromEntries(paths.map((path, index) => [path, lines('new 1', 'new 2', ...(index % 3 ? text : numbered(12, { 5: 'changed' })))])) };
  const world = service(iterations, { at }), { fileBytes, changesBetween } = world.azure;
  const waiting = [], log = [], reading = [], comparing = [], peaks = { files: 0, comparisons: 0 };
  const turn = () => new Promise(resolve => waiting.push(resolve));
  world.azure.fileBytes = async (run, snapshot, path, version) => {
    const name = `${version === X ? 'X' : 'Y'} ${path}`;
    log.push(name); reading.push(path); peaks.files = Math.max(peaks.files, new Set(reading).size);
    await turn();
    reading.splice(reading.indexOf(path), 1); log.push(`${name} ended`);
    if (fail[name]) throw fail[name];
    return fileBytes(run, snapshot, path, version);
  };
  world.azure.changesBetween = async (...input) => {
    comparing.push(input[2]); peaks.comparisons = Math.max(peaks.comparisons, comparing.length);
    await turn();
    comparing.splice(comparing.indexOf(input[2]), 1);
    return changesBetween(...input);
  };
  let over = false;
  const outcome = prepare(world, { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf(iterations.slice(0, -1)), { rows: rows(paths), method }) })
    .then(result => ({ result }), error => ({ error })).finally(() => { over = true; });
  while (!over) {
    await new Promise(resolve => setImmediate(resolve));
    if (waiting.length) waiting.splice(pick(waiting.length), 1)[0]();
  }
  return { ...await outcome, log, peaks, paths, begun: log.filter(name => !name.endsWith(' ended')) };
}
/** Ways in which the waiting requests end: in the order they were made, in reverse, and by chance (the same chance at every run). */
const ENDINGS = { 'in order': () => () => 0, 'in reverse': () => waiting => waiting - 1, 'by chance': () => { let seed = 7; return waiting => (seed = (seed * 48271) % 2147483647) % waiting; } };
/** Three findings on each file, those of a file apart from each other. */
const threeEach = paths => [2, 5, 9].flatMap((line, round) => paths.map((path, index) => reported(`F-${round * paths.length + index + 1}`, `${path}:${line}`)));

test('the files that earlier findings stand on are read at most four at a time', async () => {
  for (const [ending, pick] of Object.entries(ENDINGS)) {
    const { result, peaks } = await steered({ count: 11, rows: threeEach, pick: pick() });
    assert.equal(result.placed.size, 29, 'Every finding is placed but those on the four lines that changed.');
    assert.equal(peaks.files, 4, ending);
  }
});

test('the reads of one file keep their order whatever is read beside them: the earlier commit first, the later one once that has ended', async () => {
  for (const [ending, pick] of Object.entries(ENDINGS)) {
    const { log, paths } = await steered({ count: 11, rows: threeEach, pick: pick() });
    for (const path of paths) assert.deepEqual(log.filter(name => name.split(' ')[1] === path), [`X ${path}`, `X ${path} ended`, `Y ${path}`, `Y ${path} ended`], `${ending}: ${path}`);
  }
});

test('what is settled of the earlier findings is the same whichever request ends first', async () => {
  const commits = Array.from({ length: 6 }, (_, index) => commit(`earlier ${index}`));
  // Findings of six earlier commits, in another order than the iterations'.
  const rows = paths => threeEach(paths).map((row, index) => (index % 2 ? { ...row, origin: { review: '99999999', commit: commits[(index * 5) % 6], location: row.finding.location } } : row));
  const settled = async pick => {
    const { result } = await steered({ count: 11, rows, pick, before: commits, method: { version: 3, since: { review: '99999999', commit: commits[5], lastId: 40, retired: [] } } });
    return { ...result, same: null, placed: [...result.placed], origins: [...result.origins] };
  };
  const expected = await settled(ENDINGS['in order']());
  assert.deepEqual([expected.rows.length, expected.placed.length, expected.origins.length], [33, 29, 4]);
  assert.deepEqual(expected.origins.map(([origin]) => origin), [...new Set(expected.rows.map(row => row.origin.commit))], 'In the order of the findings.');
  for (const ending of ['in reverse', 'by chance']) assert.deepEqual(await settled(ENDINGS[ending]()), expected, ending);
});

test('what changed since the commits where earlier findings were reported is asked for at most four commits at a time', async () => {
  const commits = Array.from({ length: 7 }, (_, index) => commit(`earlier ${index}`));
  const { result, peaks } = await steered({ count: 1, before: commits, method: { version: 3, since: { review: '99999999', commit: commits[6], lastId: 40, retired: [] } },
    rows: () => commits.map((source, index) => reported(`F-${index + 1}`, '/f0.js:2', { origin: { review: '99999999', commit: source, location: '/f0.js:2' } })) });
  assert.deepEqual([...result.origins.keys()], commits);
  assert.equal(peaks.comparisons, 4);
});

test('after a read fails no further file is begun, and the run fails with the failure that reading one file after another would have met first', async () => {
  const failed = path => new AzureError(`Azure DevOps refused file ${path}.`, { kind: 'permission', status: 403 });
  const first = failed('/f1.js'), second = failed('/f3.js');
  for (const [what, fail, expected] of [['one', { 'X /f3.js': second }, second], ['two, the later one first', { 'X /f3.js': second, 'X /f1.js': first }, first], ['at the later commit', { 'X /f3.js': second, 'Y /f1.js': first }, first]]) {
    const { error, begun, log } = await steered({ count: 11, rows: threeEach, fail, pick: ENDINGS['in reverse']() });
    assert.equal(error, expected, what);
    assert.deepEqual([...new Set(begun.map(name => name.split(' ')[1]))], ['/f0.js', '/f1.js', '/f2.js', '/f3.js'], what);
    assert.equal(log.length, 2 * begun.length, `${what}: nothing is still being read when the run fails.`);
  }
  // Which file comes first is a matter of the findings that need it read: one at the merge base needs nothing read.
  const zero = failed('/f0.js');
  const { error } = await steered({ count: 2, rows: ([a, b]) => [reported('F-1', `base:${b}:2`, { inline: false }), reported('F-2', `${a}:2`), reported('F-3', `${b}:2`)], fail: { 'X /f0.js': zero, 'X /f1.js': first }, pick: ENDINGS['in reverse']() });
  assert.equal(error, zero);
});

test('a file\'s text of a commit is read once, however many findings point at it and whether code there is as it was included', async () => {
  const iterations = [first, second()], text = numbered(20);
  const world = service(iterations, { at: { [X]: { '/c.js': lines(...text) }, [Y]: { '/c.js': lines('added', ...text) } } });
  const { same, placed } = await prepare(world, { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first]), { rows: [2, 5, 9, 14].map((line, index) => reported(`F-${index + 1}`, `/c.js:${line}`)) }) });
  assert.deepEqual([...placed.values()], ['/c.js:3', '/c.js:6', '/c.js:10', '/c.js:15']);
  assert.deepEqual([await same('/c.js:12', { reviewed: true }), await same('/c.js:16'), await same('/c.js:1')], [true, true, false]);
  assert.deepEqual(world.calls.filter(call => call.startsWith('file')), ['file /c.js', 'file /c.js'], 'One read for each of the two commits.');
});

test('of the files\' bytes at most 16 MB are held for the question whether code is as it was; a file beyond that is read again for it', async () => {
  // 256 lines that make `size` characters where the mark has four of them; line 201 holds the mark.
  const MB = 1024 * 1024, text = (mark, size) => Array.from({ length: 256 }, (_, index) => `${index === 200 ? mark : String(index).padStart(4, '0')}${'x'.repeat(size / 256 - 5)}\n`).join('');
  // How many texts are read again for that question, of `count` files of `size` at two commits.
  const readAgain = async (count, size, markY = 'is Y') => {
    const paths = Array.from({ length: count }, (_, index) => `/big${index}.js`), at = mark => Object.fromEntries(paths.map(path => [path, text(mark, size)]));
    const all = head => paths.map(path => entry(path, { head: `${path} ${head}` })), iterations = [{ ...first, entries: all('X') }, second(all('Y'))];
    const world = service(iterations, { at: { [X]: at('is X'), [Y]: at(markY) } });
    const { same } = await prepare(world, { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf(iterations.slice(0, 1)), { rows: paths.map((path, index) => reported(`F-${index + 1}`, `${path}:2`)) }) });
    const files = () => world.calls.filter(call => call.startsWith('file')).length;
    assert.equal(files(), 2 * count);
    for (const path of paths) assert.equal(await same(`${path}:20`, { reviewed: true }), true);
    return files() - 2 * count;
  };
  // Six files of 3 MB: five of the twelve texts fit.
  assert.equal(await readAgain(6, 3 * MB), 12 - 5);
  // The limit itself: two texts of 8 MB are both held; where the later one has a character more, it is read again.
  assert.equal(await readAgain(1, 8 * MB), 0);
  assert.equal(await readAgain(1, 8 * MB, 'is Y!'), 1);
});

test('a PR without a merge base is refused for that, before its iterations are looked at', async () => {
  const iterations = [{ ...first, source: commit('X2') }, second(undefined, { common: undefined, target: commit('T') })], world = service(iterations);
  const error = await refusal(world, { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first])) });
  assert.deepEqual([error.since, world.calls], ['snapshot', []]);
  assert.match(error.message, /Azure DevOps reports no merge base for the PR\./);
});

test('a list of the PR\'s files that gives a path twice is refused for that, before its iterations are looked at', async () => {
  const iterations = [{ ...first, source: commit('X2') }, second([A, BB, C, entry('/q.js'), entry('/q.js', { type: 'rename', from: '/a.js' })])], world = service(iterations);
  const error = await refusal(world, { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first])) });
  assert.deepEqual([error.since, world.calls], ['snapshot', []]);
  assert.match(error.message, /Azure DevOps lists a path twice among the PR's changed files/);
});

test('an earlier iteration\'s list that is not complete now is refused before the comparison of the iterations is asked for', async () => {
  const iterations = [first, second()], world = service(iterations, { lists: { 1: { plain: false } }, between: { complete: false } });
  const error = await refusal(world, { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf([first])) });
  assert.deepEqual([error.since, world.calls], ['list', ['commits', 'list 1']]);
});

test('where the PR was at a commit with two bases, neither is taken for the base then: a finding reported at the merge base there is followed like any other', async () => {
  const was = { ...second([A, C]), id: 1 }, rows = [reported('F-1', '/a.js:8', { origin: { review: '88888888', commit: Y, location: 'base:/a.js:2' } })];
  // The PR's base now is each of the two in turn: the one of the later iteration at that commit, and that of the earlier one.
  for (const bases of [[commit('B0'), B], [B, commit('B0')]]) {
    const iterations = [{ ...was, common: bases[0] }, { ...was, id: 2, common: bases[1] }, { ...first, id: 3 }, { ...was, id: 4 }];
    const result = await prepare(service(iterations), { snapshot: snapshotOf(iterations), earlier: reviewOf(snapshotOf(iterations.slice(0, 3)), { method: madeWith(3), rows }) });
    assert.deepEqual(fatesNow(result), { 'F-1': 'carried /a.js:8' }, `the PR's base now is that of iteration ${bases.indexOf(B) + 1}`);
  }
});

test('a finding that a reviewer reported again stays open without a check only until something is pushed: then it is checked anew', async () => {
  const a = [entry('/a.js')], origin = { review: '88888888', commit: V, location: '/a.js:9' };
  const rows = [reported('F-1', '/a.js:1', { origin, check: { state: 'open', again: 'F-9' } }), reported('F-2', '/a.js:2', { origin, check: { state: 'open', said: 'fixed', again: 'F-9' } })];
  const states = async head => (await carry({ x: a, y: a, head, method: madeWith(3), rows })).rows.map(row => row.check);
  assert.deepEqual(await states(X), rows.map(row => ({ ...row.check, review: 'aaaaaaaa' })));
  assert.deepEqual(await states(Y), [undefined, undefined], 'after a push the earlier report settles nothing');
});

// ------------------------------------------------------------------ locations

// Every string of up to `length` of the pieces, the empty one first.
function* joined(pieces, length) {
  yield '';
  if (length) for (const rest of joined(pieces, length - 1)) for (const piece of pieces) yield piece + rest;
}
const processorMs = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };

test('a location gives the same side, path and lines with any blanks in and around it, trimmed by its reader or not', () => {
  // The expression up to 0.11.2, which says what a location is; it takes the square of a long run of blanks.
  const PLACE = /^(?:(head|base):)?(\/[^:\n]+?)(?::(\d+)(?:-(\d+))?)?\s*$/;
  let places = 0;
  for (const prefix of ['', 'head:', 'base:/a']) for (const rest of joined(['/', ':', 'a', '1', '-', ' ', '\n', '\u00a0'], 5)) {
    const text = prefix + rest, expected = PLACE.exec(text);
    if (expected) places++;
    assert.deepEqual(LOCATION.exec(text), expected, JSON.stringify(text));
  }
  assert.ok(places > 10000, `only ${places} texts named a place`);
});

test('no run of blanks in a location takes longer than a moment', () => {
  const run = ' '.repeat(65536);
  for (const text of [`/a${run}x`, `/a${run}:x`, `/a:1${run}x`, `/${run}\nx`, `/${'a '.repeat(32768)}:`]) {
    const started = processorMs();
    LOCATION.exec(text);
    const took = processorMs() - started;
    assert.ok(took < 1500, `${JSON.stringify(text.trim().slice(0, 6))}… took ${Math.round(took)} ms`);
  }
});
