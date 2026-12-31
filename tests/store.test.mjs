import test from 'node:test';
import assert from 'node:assert/strict';
import fsPromises, { chmod, mkdtemp, mkdir, readdir, readFile, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { closeSync, constants as fsConstants, openSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReviewStore, withTexts, createReviewWrites, serializeReview, deserializeReview, stateRoot, processIdentity, processState, BOOT_ID, savePerformance } from '../src/store.mjs';
import { createCommentData } from '../src/comment-data.mjs';
import { replaced } from './replaced.mjs';
import { execFileSync } from 'node:child_process';

async function root(t) {
  const directory = await mkdtemp(join(tmpdir(), 'azpr-store-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}
test('concurrent metrics writers keep the newest 20 commands and leave unrelated entries alone', async t => {
  const directory = await root(t), dir = join(directory, 'metrics');
  const row = i => ({ id: i.toString(16).padStart(8, '0'), endedAt: new Date(1700000000000 + i).toISOString() });
  await savePerformance(directory, row(1));
  assert.equal((await stat(dir)).mode & 0o777, 0o700);
  await writeFile(join(dir, 'other.json'), 'untouched');
  const link = join(dir, 'azpr-1000000000000-eeeeeeee.json');
  await symlink('other.json', link);
  await Promise.all(Array.from({ length: 32 }, (_, i) => savePerformance(directory, row(33 - i))));
  const records = async () => {
    const files = (await readdir(dir)).filter(name => name !== 'other.json' && join(dir, name) !== link).sort();
    return Promise.all(files.map(async name => {
      const path = join(dir, name);
      assert.equal((await stat(path)).mode & 0o777, 0o600);
      return JSON.parse(await readFile(path, 'utf8'));
    }));
  };
  const kept = Array.from({ length: 20 }, (_, i) => row(i + 14));
  assert.deepEqual(await records(), kept);
  await savePerformance(directory, { ...row(1), automaticComment: { id: 'new' } });
  assert.deepEqual(await records(), kept, 'A late preview cannot bring back an evicted review.');
  assert.equal(await readFile(link, 'utf8'), 'untouched');
  await assert.rejects(savePerformance(directory, { ...row(2), id: '../elsewhere' }), /Invalid performance/);
});

test('pruning statistics passes over a record that another process removed meanwhile, and removes the others beyond the limit', async t => {
  const directory = await root(t), dir = join(directory, 'metrics');
  const row = i => ({ id: i.toString(16).padStart(8, '0'), endedAt: new Date(1700000000000 + i).toISOString() });
  const name = i => `azpr-${1700000000000 + i}-${row(i).id}.json`;
  for (let i = 3; i <= 22; i++) await savePerformance(directory, row(i));
  for (const i of [1, 2]) await writeFile(join(dir, name(i)), '');
  // Records 3, 2 and 1 are pruned, in that order. Record 2 goes right after the save listed the directory.
  const restore = replaced(t, fsPromises, 'readdir', original => async (path, ...rest) => {
    const entries = await original(path, ...rest);
    if (path === dir) await rm(join(dir, name(2)));
    return entries;
  });
  try { await savePerformance(directory, row(23)); } finally { restore(); }
  assert.deepEqual((await readdir(dir)).sort(), Array.from({ length: 20 }, (_, i) => name(i + 4)));
});

test('interrupted statistics leave the previous complete file and recent writers alone', async t => {
  const directory = await root(t), dir = join(directory, 'metrics');
  const summary = { id: '1234abba', endedAt: new Date(1700000000000).toISOString() };
  await savePerformance(directory, summary);
  const recent = '.azpr-0b2872c2-48a4-45b6-8683-ff412e2ff537.tmp';
  const abandoned = join(dir, recent.replace('0b28', '1b28'));
  await writeFile(abandoned, '');
  await utimes(abandoned, 1, 1);
  await writeFile(join(dir, recent), '');
  await savePerformance(directory, summary);
  await assert.rejects(savePerformance(directory, { ...summary, automaticComment: {} }, AbortSignal.abort()));
  const name = 'azpr-1700000000000-1234abba.json';
  assert.deepEqual((await readdir(dir)).sort(), [recent, name]);
  assert.deepEqual(JSON.parse(await readFile(join(dir, name), 'utf8')), summary);
});

test('metrics never follow a symbolic link in the state directory', async t => {
  const directory = await root(t), other = await root(t);
  await symlink(other, join(directory, 'metrics'));
  await assert.rejects(savePerformance(directory, { id: 'deadbeef', endedAt: new Date().toISOString() }));
  assert.deepEqual(await readdir(other), []);
});

const review = (id, completedAt, extra = {}) => ({ id, origin: 'ses_origin', completedAt, reportSessions: new Set(['ses_a']), publication: new Map([['m', { state: 'POSTED' }]]), final: { dispositions: [] }, ...extra });

test('state root follows XDG_STATE_HOME', () => {
  assert.equal(stateRoot({ XDG_STATE_HOME: '/x/state' }), '/x/state/opencode/azpr-v2');
  assert.match(stateRoot({ XDG_STATE_HOME: 'relative' }), /\.local\/state\/opencode\/azpr-v2$/);
});

test('reviews round-trip with Sets and Maps and survive a new store instance', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  await store.save(review('aaaaaaaa', '2026-01-01T00:00:00Z'));
  const loaded = await (await createReviewStore({ root: directory })).load();
  assert.equal(loaded.length, 1);
  assert.deepEqual([...loaded[0].reportSessions], ['ses_a']);
  assert.deepEqual([...loaded[0].publication], [['m', { state: 'POSTED' }]]);
  assert.deepEqual(deserializeReview(serializeReview(loaded[0])).reportSessions, loaded[0].reportSessions);
  const info = await stat(join(directory, 'reviews', 'aaaaaaaa.json'));
  assert.equal(info.mode & 0o777, 0o600);
});

/** Two stores and a check that a repeated save of a review wrote the bytes an ordinary save of the same state writes. */
async function comparedSaves(t) {
  const [plain, shared] = [await root(t), await root(t)], store = await createReviewStore({ root: plain }), other = await createReviewStore({ root: shared });
  const save = texts => value => other.save(value, texts);
  const same = async (save, value, what) => {
    await store.save(value);
    await save(value);
    const [expected, written] = await Promise.all([plain, shared].map(directory => readFile(join(directory, 'reviews', `${value.id}.json`))));
    assert.ok(expected.equals(written), what);
  };
  return { store: other, same, repeated: work => withTexts(texts => work(save(texts))) };
}
const FIXED_FIELDS = ['snapshot', 'final', 'toolText', 'plan', 'provenance'];
// What JSON writes in a form of its own, once in the body and once more where the body is a string.
const odd = 'q"\\ \n\r\t\u0000\u001f\u007f\u2028\u2029\ufeff \ud800 \udc00 😀 中 e\u0301 "}","body":"{ </x>';
const fullReview = () => ({ ...review('abcdef12', '2026-01-01T00:00:00Z'), data: { private: true }, snapshot: { head: odd, files: [{ path: '/a' }] }, final: { findings: [{ id: 'F-1', summary: odd }], none: undefined, zero: -0, large: 1e21 },
  toolText: [{ key: odd, text: odd }], plan: { summary: null, comments: [{ marker: 'm', content: odd }] }, provenance: { models: [odd] }, commentEvidence: [], [odd]: odd, absent: undefined, closingSessions: undefined });

test('each of a command\'s repeated saves writes the bytes an ordinary save of the same state writes, whatever changed since the one before', async t => {
  const { store, same, repeated } = await comparedSaves(t), value = fullReview();
  const changes = {
    'nothing changed': () => {},
    'a row of the publication was added': () => value.publication.set('n', { state: 'SENDING', error: odd }),
    'a row was changed in place': () => { const row = value.publication.get('n'); Object.assign(row, { state: 'VERIFIED', threadId: 7 }); delete row.error; },
    'evidence was added in place': () => value.commentEvidence.push({ key: odd }),
    'a session was added': () => value.reportSessions.add('ses_b'),
    'a session is closing': () => { value.closingSessions = new Set(['ses_b']); },
    'no session is closing any more': () => { delete value.closingSessions; },
    'the review was used': () => { value.usedAt = '2026-01-02T00:00:00Z'; },
    'the review was adjusted': () => { value.adjustments = { excluded: ['F-1'], severity: {}, changes: [] }; },
    'its private data has a directory': () => { value.dataDirectory = '/d'; },
    'a field of a later version was added': () => { value.later = { a: [1] }; },
    'that field was changed in place': () => { value.later.a.push(2); },
    ...Object.fromEntries(FIXED_FIELDS.flatMap(field => [
      [`${field} was replaced`, () => { value[field] = { other: odd }; }], [`${field} was replaced by an equal value`, () => { value[field] = structuredClone(value[field]); }],
      [`${field} is null`, () => { value[field] = null; }], [`${field} is absent`, () => { value[field] = undefined; }], [`${field} is there again`, () => { value[field] = [field]; }],
    ])),
    'the first field is gone': () => { delete value[Object.keys(value)[0]]; value.id = 'abcdef12'; },
  };
  await repeated(async save => {
    for (const [what, change] of Object.entries(changes)) { change(); await same(save, value, what); await same(save, value, `${what}, saved once more`); }
  });
  assert.deepEqual((await store.saved('abcdef12')).toolText, ['toolText'], 'The file reads back as a review.');
});

test('what repeated saves write once cannot be changed in place: the change throws and no earlier text stands for it', async t => {
  const { store, same, repeated } = await comparedSaves(t);
  const inside = { snapshot: v => v.files[0], final: v => v.findings[0], toolText: v => v[0], plan: v => v.comments[0], provenance: v => v.models };
  assert.deepEqual(Object.keys(inside), FIXED_FIELDS);
  const value = fullReview();
  await repeated(async save => {
    await same(save, value, 'The first save.');
    for (const [field, pick] of Object.entries(inside)) {
      assert.throws(() => { pick(value[field]).changed = true; }, TypeError, field);
      assert.throws(() => { value[field].changed = true; }, TypeError, field);
    }
    await same(save, value, 'The save after the refused changes.');
  });
});

test('the texts that repeated saves share end with the command\'s work, also where it fails, and no two commands share them', async t => {
  const { repeated } = await comparedSaves(t);
  // Counts how often a field that is written once is turned into text.
  let made = 0;
  const value = { ...fullReview(), final: { toJSON: () => { made++; return { a: 1 }; } } };
  const texts = async work => { const before = made; await work(); return made - before; };
  let kept;
  assert.equal(await texts(() => repeated(async save => { kept = save; await save(value); await save(value); await save(value); })), 1);
  assert.equal(await texts(async () => { await kept(value); await kept(value); }), 2, 'A save after the end makes every text anew and keeps none.');
  assert.equal(await texts(() => assert.rejects(repeated(async save => { kept = save; await save(value); await save(value); throw new Error('stopped'); }), /stopped/)), 1);
  assert.equal(await texts(async () => { await kept(value); await kept(value); }), 2, 'Nor does a failure leave them.');
  assert.equal(await texts(() => repeated(async first => { await first(value); await repeated(async second => { await second(value); await first(value); await second(value); }); })), 2);
  assert.equal(await repeated(async () => 'result'), 'result');
});

test('a repeated save that fails leaves the review as it was last saved, and the next one writes the state of then', async t => {
  const { store, same, repeated } = await comparedSaves(t), value = fullReview(), reviews = join(store.root, 'reviews');
  await repeated(async save => {
    await save(value);
    const before = await readFile(join(reviews, 'abcdef12.json'));
    value.plan = { other: true };
    const restore = replaced(t, fsPromises, 'rename', () => async () => { throw Object.assign(new Error('Fixture rename failed'), { code: 'EIO' }); });
    try { await assert.rejects(save(value), /Fixture rename failed/); } finally { restore(); }
    assert.ok(before.equals(await readFile(join(reviews, 'abcdef12.json'))));
    value.publication.set('n', { state: 'POSTED' });
    await same(save, value, 'The save after the failed one.');
  });
});

test('corrupted or tampered review files are ignored', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  await store.save(review('aaaaaaaa', '2026-01-01T00:00:00Z'));
  const file = join(directory, 'reviews', 'aaaaaaaa.json');
  const envelope = JSON.parse(await readFile(file, 'utf8'));
  envelope.body = envelope.body.replace('ses_origin', 'ses_attacker');
  await writeFile(file, JSON.stringify(envelope));
  await writeFile(join(directory, 'reviews', 'bbbbbbbb.json'), '{not json');
  assert.deepEqual(await store.load(), []);
});

test('the newest reviews are kept; evicted reviews lose their data directory', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory, limit: 2 });
  const data = await createCommentData({ root: store.dirs.data });
  await store.save(review('aaaaaaaa', '2026-01-01T00:00:00Z', { dataDirectory: data.directory }));
  await store.save(review('bbbbbbbb', '2026-01-02T00:00:00Z'));
  await store.save(review('cccccccc', '2026-01-03T00:00:00Z'));
  assert.deepEqual(await store.enforceLimit(), ['aaaaaaaa']);
  assert.deepEqual((await store.load()).map(r => r.id), ['bbbbbbbb', 'cccccccc']);
  await assert.rejects(stat(data.directory));
});

test('a review over the limit that cannot be removed takes no other review with it, and what is left of it goes later', async t => {
  const directory = await root(t);
  let clock = Date.now(), refused;
  const store = await createReviewStore({ root: directory, limit: 2, now: () => clock });
  const data = await createCommentData({ root: store.dirs.data });
  await store.save(review('aaaaaaaa', '2026-01-01T00:00:00Z', { dataDirectory: data.directory }));
  for (const [id, day] of [['bbbbbbbb', 2], ['cccccccc', 3], ['dddddddd', 4]]) await store.save(review(id, `2026-01-0${day}T00:00:00Z`));
  const restore = replaced(t, fsPromises, 'rm', original => async (path, ...rest) => {
    if (path === refused) throw Object.assign(new Error('Fixture removal refused'), { code: 'EACCES' });
    return original(path, ...rest);
  });
  const loaded = async () => (await store.load()).map(saved => saved.id), records = async () => (await readdir(store.dirs.reviews)).sort();
  try {
    refused = join(store.dirs.reviews, 'aaaaaaaa.json');
    assert.deepEqual(await loaded(), ['cccccccc', 'dddddddd']);
    assert.deepEqual(await records(), ['aaaaaaaa.json', 'cccccccc.json', 'dddddddd.json'], 'The next one over the limit went all the same.');
    await stat(data.directory);
    // The next load finds the record again. Once it is gone, data that cannot be removed is data no record names.
    refused = data.directory;
    assert.deepEqual(await loaded(), ['cccccccc', 'dddddddd']);
    assert.deepEqual(await records(), ['cccccccc.json', 'dddddddd.json']);
    await stat(data.directory);
  } finally { restore(); }
  clock += 48 * 3600 * 1000;
  assert.deepEqual(await store.sweep(), [data.directory]);
});

test('a review over the limit that cannot be removed while the process runs keeps no later one from being evicted', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory, limit: 2 });
  for (const [id, day] of [['aaaaaaaa', 1], ['bbbbbbbb', 2], ['cccccccc', 3], ['dddddddd', 4]]) await store.save(review(id, `2026-01-0${day}T00:00:00Z`));
  const refused = join(store.dirs.reviews, 'aaaaaaaa.json');
  const restore = replaced(t, fsPromises, 'rm', original => async (path, ...rest) => {
    if (path === refused) throw Object.assign(new Error('Fixture removal refused'), { code: 'EACCES' });
    return original(path, ...rest);
  });
  try {
    assert.deepEqual(await store.enforceLimit(), ['bbbbbbbb']);
    assert.deepEqual((await readdir(store.dirs.reviews)).sort(), ['aaaaaaaa.json', 'cccccccc.json', 'dddddddd.json']);
  } finally { restore(); }
});

test('evicted reviews are reported once for session cleanup', async t => {
  const directory = await root(t);
  const removed = [];
  const store = await createReviewStore({ root: directory, limit: 1, onRemove: async old => { removed.push([old.id, [...old.reportSessions]]); throw new Error('ignored'); } });
  await store.save(review('aaaaaaaa', '2026-01-01T00:00:00Z'));
  await store.save(review('bbbbbbbb', '2026-01-02T00:00:00Z'));
  assert.deepEqual(await store.enforceLimit(), ['aaaaaaaa']);
  assert.deepEqual(removed, [['aaaaaaaa', ['ses_a']]]);
  await store.enforceLimit();
  assert.equal(removed.length, 1);
});

test('records of kept sessions beyond the limit are named, oldest first, and stay until their sessions are gone', async t => {
  const directory = await root(t);
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const store = await createReviewStore({ root: directory, limit: 2, now: () => clock++ });
  await store.keepSessions('run00001', ['ses_1']);
  await store.keepSessions('run00002', ['ses_2', 'ses_3']);
  assert.deepEqual(await store.expiredSessions(), []);
  await store.keepSessions('run00003', ['ses_4']);
  await store.keepSessions('run00004', ['ses_5']);
  assert.deepEqual(await store.expiredSessions(), [{ runId: 'run00001', sessionIDs: ['ses_1'], kept: true }, { runId: 'run00002', sessionIDs: ['ses_2', 'ses_3'], kept: true }]);
  assert.equal((await readdir(store.dirs.sessions)).length, 4, 'Naming a record does not remove it.');
  // The caller deleted ses_1 and ses_2; ses_3 could not be deleted and stays on its record, in its place.
  await store.keepSessions('run00001', []);
  await store.keepSessions('run00002', ['ses_3']);
  assert.deepEqual(await store.expiredSessions(), [{ runId: 'run00002', sessionIDs: ['ses_3'], kept: true }], 'The next pass tries the survivor again.');
  await store.keepSessions('run00002', []);
  assert.deepEqual(await store.expiredSessions(), []);
  assert.equal((await readdir(store.dirs.sessions)).length, 2);
  // An unreadable record names nothing and is removed.
  await writeFile(join(store.dirs.sessions, '2025-01-01T00-00-00-000Z-damaged0.json'), '{not json');
  assert.deepEqual(await store.expiredSessions(), []);
  assert.equal((await readdir(store.dirs.sessions)).length, 2);
});

test('sessions that could not be deleted are due at every pass and do not count against the limit', async t => {
  const directory = await root(t);
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const store = await createReviewStore({ root: directory, limit: 2, now: () => clock++ });
  await store.keepSessions('aaaaaaaa', ['ses_draft_a']);
  await store.keepSessions('bbbbbbbb', ['ses_draft_b']);
  await store.retrySessions('aaaaaaaa', ['ses_stuck']);
  assert.deepEqual(await store.expiredSessions(), [{ runId: 'aaaaaaaa', sessionIDs: ['ses_stuck'], kept: false }], 'Due although only two runs keep sessions.');
  assert.deepEqual(await store.expiredSessions(() => true), [], 'While the run\'s command has not ended, its own cleanup deals with them.');
  // A third run pushes the oldest kept record beyond the limit. The run has one entry for both of its records:
  // the caller records what is left of all of them once, so neither list replaces the other.
  await store.keepSessions('cccccccc', ['ses_draft_c']);
  assert.deepEqual(await store.expiredSessions(), [{ runId: 'aaaaaaaa', sessionIDs: ['ses_stuck', 'ses_draft_a'], kept: true }]);
  assert.deepEqual(await store.expiredSessions(id => id === 'aaaaaaaa'), [], 'Neither of its records is due while the run\'s command has not ended.');
  assert.deepEqual(await store.expiredSessions(id => id === 'bbbbbbbb'), [{ runId: 'aaaaaaaa', sessionIDs: ['ses_stuck', 'ses_draft_a'], kept: true }]);
  const recorded = await store.recordedSessions();
  assert.deepEqual({ kept: recorded.kept.sort(), due: recorded.due }, { kept: ['ses_draft_a', 'ses_draft_b', 'ses_draft_c'], due: ['ses_stuck'] });
  // Replaced in place, and removed by an empty list, without touching the run's kept record.
  await store.retrySessions('aaaaaaaa', ['ses_stuck', 'ses_other']);
  assert.deepEqual(await store.expiredSessions(), [{ runId: 'aaaaaaaa', sessionIDs: ['ses_stuck', 'ses_other', 'ses_draft_a'], kept: true }]);
  await store.retrySessions('aaaaaaaa', []);
  assert.deepEqual(await store.expiredSessions(), [{ runId: 'aaaaaaaa', sessionIDs: ['ses_draft_a'], kept: true }]);
  assert.equal((await readdir(store.dirs.sessions)).length, 3, 'Naming the records removed none.');
});

test('the session records name every session they hold, those kept on purpose apart from those still to be deleted', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  assert.deepEqual(await store.recordedSessions(), { kept: [], due: [] });
  await store.keepSessions('run00001', ['ses_1', 'ses_2']);
  await store.keepSessions('run00002', ['ses_3']);
  await store.retrySessions('run00002', ['ses_4']);
  await store.retrySessions('00000000', ['ses_5']);
  await writeFile(join(store.dirs.sessions, 'damaged.json'), '{not json');
  const recorded = await store.recordedSessions();
  assert.deepEqual({ kept: recorded.kept.sort(), due: recorded.due.sort() }, { kept: ['ses_1', 'ses_2', 'ses_3'], due: ['ses_4', 'ses_5'] }, 'An unreadable record names nothing.');
});

test('a review\'s sessions are dealt with while its record is still there, and the review stays when they could not be', async t => {
  const directory = await root(t);
  const present = [];
  let settled = false;
  const store = await createReviewStore({ root: directory, limit: 1, onRemove: async old => {
    // The record is what names the sessions: a process that ended now would find the review again.
    present.push((await readdir(join(directory, 'reviews'))).includes(`${old.id}.json`));
    return settled;
  } });
  const data = await createCommentData({ root: store.dirs.data });
  const oldest = review('aaaaaaaa', '2026-01-01T00:00:00Z', { dataDirectory: data.directory });
  await store.save(oldest);
  await store.save(review('bbbbbbbb', '2026-01-02T00:00:00Z'));
  assert.deepEqual(await store.enforceLimit(), [], 'Sessions that are still there could not be recorded elsewhere: the review stays.');
  assert.equal(await store.remove(oldest), false);
  assert.deepEqual((await readdir(join(directory, 'reviews'))).sort(), ['aaaaaaaa.json', 'bbbbbbbb.json']);
  assert.ok((await stat(data.directory)).isDirectory(), 'Its data stays with it.');
  // A new process finds it over the limit again, and removes it once its sessions are dealt with.
  settled = true;
  assert.deepEqual((await store.load()).map(saved => saved.id), ['bbbbbbbb']);
  assert.deepEqual(present, [true, true, true]);
  assert.deepEqual(await readdir(join(directory, 'reviews')), ['bbbbbbbb.json']);
  await assert.rejects(stat(data.directory));
});

test('the record of a run whose command has not ended is not named as expired, whatever its age', async t => {
  const directory = await root(t);
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const store = await createReviewStore({ root: directory, limit: 2, now: () => clock++ });
  const waiting = new Set(['run00001']), inUse = id => waiting.has(id);
  await store.keepSessions('run00001', ['ses_1', 'ses_2']);
  await store.keepSessions('run00002', ['ses_3']);
  await store.keepSessions('run00003', ['ses_4']);
  assert.deepEqual(await store.expiredSessions(inUse), [], 'The oldest record is in use; nothing else is over the limit yet.');
  await store.keepSessions('run00004', ['ses_5']);
  assert.deepEqual(await store.expiredSessions(inUse), [{ runId: 'run00002', sessionIDs: ['ses_3'], kept: true }]);
  waiting.clear();
  assert.deepEqual((await store.expiredSessions(inUse)).map(record => record.runId), ['run00001', 'run00002']);
});

test('sessions whose deletion was never answered are saved with the review, and only when there are any', () => {
  const review = { id: 'aaaaaaaa', origin: 'ordinary', reportSessions: new Set(['ses_report']), publication: new Map() };
  assert.equal(Object.hasOwn(serializeReview(review), 'closingSessions'), false);
  assert.equal(Object.hasOwn(deserializeReview(serializeReview(review)), 'closingSessions'), false);
  assert.equal(Object.hasOwn(serializeReview({ ...review, closingSessions: new Set() }), 'closingSessions'), false);
  const restored = deserializeReview(JSON.parse(JSON.stringify(serializeReview({ ...review, closingSessions: new Set(['ses_gone']) }))));
  assert.deepEqual([...restored.closingSessions], ['ses_gone']);
  assert.deepEqual([...restored.reportSessions], ['ses_report']);
});

test('publication attempts are shared per PR, re-read before writes and expire after 90 days', async t => {
  const directory = await root(t);
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const store = await createReviewStore({ root: directory, now: () => clock });
  const one = await store.attempts('["org","p","r",1]'), other = await store.attempts('["org","p","r",1]');
  await one.set('m1', { state: 'SENDING', at: new Date(clock).toISOString() });
  await other.set('m2', { state: 'CREATED', threadId: 5, at: new Date(clock).toISOString() });
  assert.equal(other.get('m1').state, 'SENDING', 'A write re-reads what another instance saved.');
  assert.equal((await store.attempts('["org","p","r",2]')).get('m1'), undefined, 'Another PR has its own record.');
  await one.remove(['m1']);
  assert.equal((await store.attempts('["org","p","r",1]')).get('m1'), undefined);
  clock += 91 * 24 * 3600 * 1000;
  assert.equal((await store.attempts('["org","p","r",1]')).get('m2'), undefined);
  await writeFile(join(store.dirs.attempts, (await readdir(store.dirs.attempts))[0]), 'not json');
  await assert.rejects(store.attempts('["org","p","r",1]'));
});

test('sweep removes only stale unreferenced data', async t => {
  const directory = await root(t);
  const now = Date.now();
  const store = await createReviewStore({ root: directory, now: () => now });
  const referenced = await createCommentData({ root: store.dirs.data });
  const stale = await createCommentData({ root: store.dirs.data });
  const fresh = await createCommentData({ root: store.dirs.data });
  await store.save(review('aaaaaaaa', '2026-01-01T00:00:00Z', { dataDirectory: referenced.directory }));
  const old = (now - 48 * 3600 * 1000) / 1000;
  await utimes(referenced.directory, old, old);
  await utimes(stale.directory, old, old);
  const removed = await store.sweep();
  assert.ok(removed.includes(stale.directory));
  await stat(referenced.directory);
  await stat(fresh.directory);
  // A review whose file is not AZPR's own is not loaded, but its data is not taken for unreferenced either; where a
  // review's file cannot be read at all, no data goes.
  const restored = await createCommentData({ root: store.dirs.data });
  await store.save(review('bbbbbbbb', '2026-01-02T00:00:00Z', { dataDirectory: restored.directory }));
  await chmod(join(store.dirs.reviews, 'bbbbbbbb.json'), 0o664);
  const orphan = await createCommentData({ root: store.dirs.data });
  for (const path of [restored.directory, orphan.directory]) await utimes(path, old, old);
  assert.deepEqual((await store.load()).map(item => item.id), ['aaaaaaaa']);
  assert.deepEqual(await store.sweep(), [orphan.directory]);
  await stat(restored.directory);
  const unread = await createCommentData({ root: store.dirs.data });
  await utimes(unread.directory, old, old);
  await chmod(join(store.dirs.reviews, 'bbbbbbbb.json'), 0o000);
  try { assert.deepEqual(await store.sweep(), []); } finally { await chmod(join(store.dirs.reviews, 'bbbbbbbb.json'), 0o600); }
  await stat(unread.directory);
  // Nor where the directory of the reviews cannot be listed: that says nothing of what they name.
  await chmod(store.dirs.reviews, 0o000);
  try { assert.deepEqual(await store.sweep(), []); } finally { await chmod(store.dirs.reviews, 0o700); }
  await stat(unread.directory);
  // An entry of a review's name that is no regular file is not opened: the sweep leaves everything for later.
  await symlink(join(directory, 'elsewhere.json'), join(store.dirs.reviews, 'cccccccc.json'));
  assert.deepEqual(await store.sweep(), []);
  await stat(unread.directory);
});

// The names of the saved reviews whose files are opened or read from here on.
function reviewsRead(t, store) {
  const read = [];
  for (const name of ['open', 'readFile']) replaced(t, fsPromises, name, original => (path, ...rest) => {
    if (String(path).startsWith(store.dirs.reviews)) read.push(String(path).slice(store.dirs.reviews.length + 1, -'.json'.length));
    return original(path, ...rest);
  });
  return read;
}
const DAY = 24 * 3600 * 1000;
const day = number => `2026-01-0${number}T00:00:00Z`;

test('no saved review is read to keep the limit while no more files than it are there; one file more, and they are', async t => {
  const store = await createReviewStore({ root: await root(t), limit: 3 });
  for (const [id, at] of [['aaaaaaaa', 1], ['bbbbbbbb', 2]]) await store.save(review(id, day(at)));
  const read = reviewsRead(t, store);
  assert.deepEqual(await store.enforceLimit(), []);
  await store.save(review('cccccccc', day(3)));
  // The temporary file of a write and a file of another name are no saved reviews and do not count.
  for (const name of ['dddddddd.json.1.2.tmp', 'notes.json']) await writeFile(join(store.dirs.reviews, name), 'x');
  assert.deepEqual(await store.enforceLimit(), []);
  assert.deepEqual(read, []);
  await store.save(review('dddddddd', day(4)));
  assert.deepEqual(await store.enforceLimit(), ['aaaaaaaa']);
  assert.deepEqual(read.sort(), ['aaaaaaaa', 'bbbbbbbb', 'cccccccc', 'dddddddd']);
});

test('the oldest saved reviews beyond the limit go, however many; a file that is no saved review counts for none and stays', async t => {
  const store = await createReviewStore({ root: await root(t), limit: 2 });
  await writeFile(join(store.dirs.reviews, '00000000.json'), '{not json');
  await symlink(join(store.dirs.reviews, 'nowhere'), join(store.dirs.reviews, '11111111.json'));
  const data = await createCommentData({ root: store.dirs.data }), unnamed = await createCommentData({ root: store.dirs.data });
  await store.save(review('eeeeeeee', day(1), { dataDirectory: data.directory }));
  await store.save(review('dddddddd', day(2), { dataDirectory: join(store.dirs.data, 'gone') }));
  // More files than the limit, and no more saved reviews than it.
  assert.deepEqual(await store.enforceLimit(), []);
  await stat(data.directory);
  for (const [id, at] of [['cccccccc', 3], ['bbbbbbbb', 4], ['aaaaaaaa', 5]]) await store.save(review(id, day(at)));
  assert.deepEqual(await store.enforceLimit(id => id === 'cccccccc'), ['eeeeeeee', 'dddddddd'], 'By age, not by name; one in use stays.');
  assert.deepEqual(await store.enforceLimit(), ['cccccccc']);
  assert.deepEqual((await readdir(store.dirs.reviews)).sort(), ['00000000.json', '11111111.json', 'aaaaaaaa.json', 'bbbbbbbb.json']);
  await assert.rejects(stat(data.directory));
  await stat(unnamed.directory);
});

test('a lower limit takes the reviews that a higher one kept', async t => {
  const directory = await root(t), higher = await createReviewStore({ root: directory, limit: 4 });
  for (const [id, at] of [['aaaaaaaa', 1], ['bbbbbbbb', 2], ['cccccccc', 3], ['dddddddd', 4]]) await higher.save(review(id, day(at)));
  assert.deepEqual(await higher.enforceLimit(), []);
  assert.deepEqual(await (await createReviewStore({ root: directory, limit: 2 })).enforceLimit(), ['aaaaaaaa', 'bbbbbbbb']);
  assert.deepEqual(await higher.enforceLimit(), []);
});

test('a review saved by another process while the limit is kept stays, and the next pass counts it', async t => {
  const directory = await root(t), store = await createReviewStore({ root: directory, limit: 2 }), other = await createReviewStore({ root: directory, limit: 2 });
  for (const [id, at] of [['aaaaaaaa', 1], ['bbbbbbbb', 2], ['cccccccc', 3]]) await store.save(review(id, day(at)));
  let saved;
  const restore = replaced(t, fsPromises, 'open', original => async (...args) => {
    await (saved ??= other.save(review('dddddddd', day(4))));
    return original(...args);
  });
  assert.deepEqual(await store.enforceLimit(), ['aaaaaaaa']);
  restore();
  assert.ok(saved, 'The other save came while the reviews were read.');
  assert.deepEqual(await store.enforceLimit(), ['bbbbbbbb']);
  assert.deepEqual((await store.load()).map(kept => kept.id), ['cccccccc', 'dddddddd']);
});

test('the sweep after a load reads no review again where only what the loaded ones name is stale; any other stale data has it read them all', async t => {
  const now = Date.now(), store = await createReviewStore({ root: await root(t), now: () => now });
  const aged = async () => { const data = await createCommentData({ root: store.dirs.data }); await utimes(data.directory, (now - 2 * DAY) / 1000, (now - 2 * DAY) / 1000); return data.directory; };
  const named = await aged(), foreign = await aged(), fresh = (await createCommentData({ root: store.dirs.data })).directory;
  await store.save(review('aaaaaaaa', day(1), { dataDirectory: named }));
  await store.save(review('bbbbbbbb', day(2)));
  const loaded = await store.load(), read = reviewsRead(t, store);
  // Another process saves a review after the load: only its file says that its data is referenced.
  await store.save(review('cccccccc', day(3), { dataDirectory: foreign }));
  read.length = 0;
  assert.deepEqual(await store.sweep(loaded), []);
  assert.deepEqual(read.sort(), ['aaaaaaaa', 'bbbbbbbb', 'cccccccc']);
  const all = await store.load();
  read.length = 0;
  assert.deepEqual(await store.sweep(all), []);
  assert.deepEqual(read, []);
  // Stale data that no review names goes, except where a review's file cannot be read.
  const orphan = await aged();
  await symlink(join(store.dirs.reviews, 'nowhere'), join(store.dirs.reviews, 'dddddddd.json'));
  assert.deepEqual(await store.sweep(all), []);
  await rm(join(store.dirs.reviews, 'dddddddd.json'));
  assert.deepEqual(await store.sweep(all), [orphan]);
  // So does the data of a loaded review whose record another process removed since.
  await rm(join(store.dirs.reviews, 'aaaaaaaa.json'));
  assert.deepEqual(await store.sweep(all), [named]);
  for (const path of [foreign, fresh]) await stat(path);
});

test('receipts are written privately and bounded', async t => {
  const directory = await root(t);
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const store = await createReviewStore({ root: directory, now: () => clock++ });
  for (let i = 0; i < 55; i++) await store.writeReceipt(`run${String(i).padStart(5, '0')}`, `receipt ${i}`);
  const files = await readdir(store.dirs.receipts);
  assert.equal(files.length, 50);
  assert.equal((await stat(store.dirs.receipts)).mode & 0o777, 0o700);
  for (const name of files) assert.equal((await stat(join(store.dirs.receipts, name))).mode & 0o777, 0o600, name);
  assert.equal(await readFile(join(store.dirs.receipts, files.at(-1)), 'utf8'), 'receipt 54');
});

test('comment data reopens after a restart and still verifies hashes', async t => {
  const directory = await root(t);
  await mkdir(join(directory, 'data'), { recursive: true });
  const first = await createCommentData({ root: join(directory, 'data') });
  const reference = await first.put('saved text');
  const reopened = await createCommentData({ directory: first.directory });
  assert.equal(await reopened.read(reference), 'saved text');
  // An object that is no longer what its name says is never what a read returns. Its pages still hold the value,
  // which is the digest's: the object is written again from them. With both changed there is no value to return.
  await writeFile(reference.file, 'tampered');
  assert.equal(await reopened.read(reference), 'saved text');
  assert.equal(await readFile(reference.file, 'utf8'), 'saved text');
  await writeFile(reference.file, 'tampered');
  await writeFile(reference.pages, `${JSON.stringify({ start: 0, end: 8, text: 'tampered' })}\n`);
  await assert.rejects(reopened.read(reference), /changed/);
  await assert.rejects(reopened.read({ ...reference, file: '/etc/passwd' }), /Unknown private comment data reference/);
});

// A save the test finishes by hand, recording what it read when it started.
function gate(log, name, read = () => name) {
  let finish, fail;
  const done = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
  return { action: () => { log.push(`start ${name}: ${read()}`); return done.then(value => { log.push(`end ${name}`); return value; }); }, finish, fail };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('writes of one review run one at a time and in order; another review does not wait', async () => {
  const writes = createReviewWrites(), log = [];
  const first = gate(log, 'a1'), second = gate(log, 'a2'), other = gate(log, 'b1');
  const results = [writes.write('a', first.action), writes.write('a', second.action), writes.write('b', other.action)];
  await settle();
  assert.deepEqual(log, ['start a1: a1', 'start b1: b1'], 'The second write of a waits; b runs beside it.');
  second.finish(); await settle();
  assert.deepEqual(log, ['start a1: a1', 'start b1: b1'], 'Finishing out of order changes nothing: a2 has not started.');
  first.finish('one'); other.finish(); await settle();
  assert.deepEqual(log, ['start a1: a1', 'start b1: b1', 'end a1', 'end b1', 'start a2: a2', 'end a2']);
  assert.deepEqual(await Promise.all(results), ['one', undefined, undefined]);
});

test('a failed write rejects only its own request, and the next write of the review still runs', async () => {
  const writes = createReviewWrites(), log = [];
  const failing = gate(log, 'a1'), next = gate(log, 'a2');
  const failed = writes.write('a', failing.action), later = writes.write('a', next.action);
  failing.fail(new Error('disk full')); await settle();
  await assert.rejects(failed, /disk full/);
  next.finish('kept');
  assert.equal(await later, 'kept');
});

test('the latest state is written: a request joins a save that has not started, and one made during a save gets a save after it', async () => {
  const writes = createReviewWrites(), log = [];
  let state = 'A1';
  const saves = [];
  // Each save reads the state when it starts, as a save of a review record does.
  const save = () => { const g = gate(log, `save${saves.length + 1}`, () => state); saves.push(g); return g.action(); };
  // A write already under way, such as the record of a review that has just completed.
  const busy = gate(log, 'busy');
  const before = writes.write('a', busy.action);
  // Two choices while the save they need has not started: one save carries both.
  const first = writes.latest('a', save);
  state = 'A2';
  assert.equal(writes.latest('a', save), first, 'A request joins the save that waits in the queue.');
  busy.finish(); await settle();
  assert.deepEqual(log, ['start busy: busy', 'end busy', 'start save1: A2'], 'The joined save read the state when it started.');
  // A choice made while that save writes: it read the state already, so the new choice gets a save of its own after it.
  state = 'A3';
  const second = writes.latest('a', save);
  assert.notEqual(second, first);
  await settle();
  assert.equal(saves.length, 1, 'The new save waits for the one under way.');
  saves[0].finish(); await settle();
  assert.deepEqual(log.slice(3), ['end save1', 'start save2: A3']);
  saves[1].finish();
  await Promise.all([before, first, second]);
  assert.equal(log.at(-1), 'end save2');
  assert.match(log.filter(entry => entry.startsWith('start save')).at(-1), /A3$/, 'The last save wrote the last state.');
});

const runRecord = (run, extra = {}) => ({ run, mode: 'review', conversation: 'ses_origin', receiptSession: 'ses_origin', place: { directory: '/work', workspaceID: null },
  process: { pid: 4194305, host: 'machine' }, startedAt: '2026-11-29T00:00:00.000Z', stages: [{ sessionID: 'ses_a', role: 'azpr-review-reviewer', status: 'RUNNING' }], ...extra });

test('a run\'s record is created only where none of its name exists, replaced in one step, listed with what it is, and claimed once', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  assert.equal(await store.runs.create(runRecord('aaaaaaaa')), true);
  assert.equal(await store.runs.create(runRecord('aaaaaaaa', { mode: 'check' })), false, 'Another run of that ID keeps its record.');
  const file = join(directory, 'runs', 'aaaaaaaa.json');
  assert.equal(JSON.parse(await readFile(file, 'utf8')).mode, 'review');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  await store.runs.write(runRecord('aaaaaaaa', { stages: [] }));
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).stages, []);
  // What is no record of this version is listed as none, and what is no record's name is not listed at all.
  await writeFile(join(directory, 'runs', 'bbbbbbbb.json'), '{"format":2}');
  await writeFile(join(directory, 'runs', 'cccccccc.json'), 'not json');
  await writeFile(join(directory, 'runs', 'aaaaaaaa.json.123.456.tmp'), 'partial');
  await writeFile(join(directory, 'runs', 'dddddddd.json'), JSON.stringify({ ...runRecord('eeeeeeee'), format: 1 }));
  const listed = await store.runs.list();
  assert.deepEqual(listed.map(entry => [entry.name, entry.record?.run ?? null]),
    [['aaaaaaaa.json', 'aaaaaaaa'], ['bbbbbbbb.json', null], ['cccccccc.json', null], ['dddddddd.json', null]], 'A record must be of the ID its name says.');
  // A claim renames the record to a name that carries the claimant; of two claims of one file, one succeeds.
  const claimant = { pid: 1, host: 'machine', start: '9' };
  const claim = await store.runs.claim('aaaaaaaa.json', claimant);
  assert.match(claim, /^aaaaaaaa\.claim\.[A-Za-z0-9_-]+\.json$/);
  assert.equal(await store.runs.claim('aaaaaaaa.json', { pid: 2, host: 'machine' }), null);
  const claimed = (await store.runs.list()).find(entry => entry.name === claim);
  assert.deepEqual([claimed.id, claimed.claimant, claimed.record.run], ['aaaaaaaa', claimant, 'aaaaaaaa']);
  // A claim is claimed again the same way, and one whose name holds no identity says so.
  const again = await store.runs.claim(claim, { pid: 3, host: 'machine' });
  assert.deepEqual((await store.runs.list()).find(entry => entry.name === again).claimant, { pid: 3, host: 'machine' });
  await writeFile(join(directory, 'runs', 'ffffffff.claim.bm90LWpzb24.json'), JSON.stringify(runRecord('ffffffff')));
  assert.equal((await store.runs.list()).find(entry => entry.id === 'ffffffff').claimant, null);
  await store.runs.remove(again);
  await store.runs.remove('dddddddd');
  assert.deepEqual((await readdir(join(directory, 'runs'))).sort(), ['aaaaaaaa.json.123.456.tmp', 'bbbbbbbb.json', 'cccccccc.json', 'ffffffff.claim.bm90LWpzb24.json']);
  // A version before 0.5.5 has no such directory: a store of this one makes it, and leaves everything else as it was.
  assert.ok(store.dirs.runs.endsWith('/runs'));
});

test('a process has ended where its pid is gone, or its boot or start time is another; it runs where all of it matches', () => {
  const own = processIdentity();
  assert.equal(own.pid, process.pid);
  assert.equal(processState(own, own), 'running');
  // Where the system says when a process started and which boot it is of (Linux), the identity holds both, as /proc
  // says them; the tests below that depend on them run there.
  // Each source counts where it can be read and gives a value of the form Linux writes (a masked one may give none).
  let start, boot;
  try { const stat = readFileSync('/proc/self/stat', 'utf8'); start = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]; } catch { start = undefined; }
  try { boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(); } catch { boot = undefined; }
  assert.equal(own.start, /^\d+$/.test(start ?? '') ? start : undefined);
  assert.equal(own.boot, BOOT_ID.test(boot ?? '') ? boot : undefined);
  if (own.start) {
    assert.equal(processState({ ...own, start: String(Number(own.start) + 1) }, own), 'ended', 'Its pid belongs to a process that started at another time.');
  }
  if (own.boot) assert.equal(processState({ ...own, boot: '00000000-0000-0000-0000-000000000000' }, own), 'ended', 'A process of another boot has ended.');
  assert.equal(processState({ pid: 4194305, host: own.host }, own), 'ended', 'No process has that pid.');
  // Where only the pid can be compared and it is there, the process may be the same one.
  assert.equal(processState({ pid: process.pid, host: own.host }, own), 'running');
  for (const identity of [null, {}, { pid: 0 }, { pid: -1 }, { pid: 1.5 }, { pid: '1' }]) assert.equal(processState(identity, own), 'unknown');
});

test('the state directory is private: a directory of this user that no one else can write to, and no link inside it', async t => {
  const directory = await root(t);
  // Others could write to it: they cannot any more, and the store works.
  await chmod(directory, 0o777);
  await createReviewStore({ root: directory });
  assert.equal((await stat(directory)).mode & 0o022, 0);
  // The state directory itself may be reached through a link a person made; a directory inside it may not be a link.
  const real = await root(t), linked = join(await root(t), 'linked');
  await symlink(real, linked);
  await createReviewStore({ root: linked });
  const other = await root(t), planted = await root(t);
  await symlink(planted, join(other, 'sessions'));
  await assert.rejects(createReviewStore({ root: other }), /is not a directory of this user/);
  // A root of a name that others can predict is not followed through a link.
  await assert.rejects(createReviewStore({ root: linked, linkedRoot: false }), /is not a directory of this user/);
  // On a file system that keeps no modes, taking the permission away changes nothing: the directory is refused.
  const modeless = await root(t);
  await chmod(modeless, 0o777);
  const restoreChmod = replaced(t, fsPromises, 'chmod', () => async () => {});
  try { await assert.rejects(createReviewStore({ root: modeless }), /stays writable by others: its file system keeps no modes/); }
  finally { restoreChmod(); }
  // Nor is a store whose files show modes of their own, as a CIFS mount without Unix extensions may (file_mode=0666).
  const fileModes = await root(t);
  const restoreLstat = replaced(t, fsPromises, 'lstat', lstat => async (path, ...rest) => {
    const info = await lstat(path, ...rest);
    return String(path).includes('.probe-') ? Object.assign(Object.create(Object.getPrototypeOf(info)), info, { mode: info.mode | 0o066 }) : info;
  });
  try { await assert.rejects(createReviewStore({ root: fileModes }), /files in .* stay writable by others: its file system keeps no modes/); }
  finally { restoreLstat(); }
  assert.deepEqual((await readdir(join(fileModes, 'sessions'))).filter(name => name.startsWith('.probe-')), [], 'The probe is gone.');
  // A store whose directory of sessions takes no file now opens all the same.
  const shut = await root(t);
  await createReviewStore({ root: shut });
  await chmod(join(shut, 'sessions'), 0o500);
  try { await createReviewStore({ root: shut }); } finally { await chmod(join(shut, 'sessions'), 0o700); }
});

test('a record of a run holds the types its writer writes, or it is no record', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  const write = (id, extra) => writeFile(join(directory, 'runs', `${id}.json`), JSON.stringify({ ...runRecord(id, extra), format: 1 }), { mode: 0o600 });
  await write('aaaaaaaa', { mode: 'comment', review: ['bbbbbbbb'], publishes: false });
  await write('cccccccc', { stages: [{ sessionID: 'ses_a', role: 'azpr-review-reviewer', label: 7, status: 'RUNNING' }] });
  await write('dddddddd', { stages: [{ sessionID: 'ses_a', role: 'azpr-review-reviewer', status: ['RUNNING'] }] });
  await write('eeeeeeee', { stages: [{ sessionID: 'ses_a', role: 'azpr-review-reviewer', status: 'RUNNING', attempt: 1 }] });
  await write('ffffffff', { mode: 'comment', review: 'bbbbbbbb', publishes: false, stages: [{ sessionID: 'ses_a', role: 'azpr-review-comment-plan', label: 'page 1/1', status: 'COMPLETE', attempt: 2 }] });
  const records = Object.fromEntries((await store.runs.list()).map(entry => [entry.id, entry.record !== null]));
  assert.deepEqual(records, { aaaaaaaa: false, cccccccc: false, dddddddd: false, eeeeeeee: false, ffffffff: true });
});

test('where the directory of run records cannot be made, the rest of the store works as before', async t => {
  const directory = await root(t);
  const first = await createReviewStore({ root: directory });
  await first.save(review('aaaaaaaa', '2026-01-01T00:00:00Z'));
  await rm(join(directory, 'runs'), { recursive: true });
  await writeFile(join(directory, 'runs'), 'not a directory');
  const store = await createReviewStore({ root: directory });
  assert.deepEqual((await store.load()).map(item => item.id), ['aaaaaaaa']);
  await assert.rejects(store.runs.create(runRecord('bbbbbbbb')));
  await assert.rejects(store.runs.list());
});

test('a claim is read as it is now and given back under the run\'s own name; what owns sessions is read strictly', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  await store.runs.create(runRecord('aaaaaaaa'));
  const claim = await store.runs.claim('aaaaaaaa.json', { pid: 1, host: 'machine' });
  await writeFile(join(directory, 'runs', claim), JSON.stringify({ ...runRecord('aaaaaaaa', { ended: true }), format: 1 }));
  assert.equal((await store.runs.read(claim)).ended, true);
  await store.runs.release(claim);
  assert.deepEqual(await readdir(join(directory, 'runs')), ['aaaaaaaa.json']);
  // A review that is not saved owns nothing; one whose file holds no saved review cannot be read; a record of
  // sessions that is no list names nothing.
  await store.save(review('bbbbbbbb', '2026-01-01T00:00:00Z'));
  await store.keepSessions('cccccccc', ['ses_x']);
  await store.retrySessions('cccccccci', ['ses_y']);
  await writeFile(join(directory, 'sessions', '2026-01-01T00-00-00-000Z-dddddddd.json'), '{"not":"a list"}');
  const { reviews, records } = await store.owners(['bbbbbbbb', 'eeeeeeee']);
  assert.deepEqual([[...reviews.get('bbbbbbbb').reportSessions], reviews.get('eeeeeeee')], [['ses_a'], null]);
  assert.deepEqual(records.map(entry => [entry.key, entry.retry, entry.ids]).sort(), [['cccccccc', false, ['ses_x']], ['cccccccci', true, ['ses_y']], ['dddddddd', false, []]]);
  await writeFile(join(directory, 'reviews', 'ffffffff.json'), 'damaged');
  await assert.rejects(store.owners(['ffffffff']), /cannot be read/);
});

test('a saved review that a recovery reads passes the same file checks as one that a load reads: a file others could write to, or a link, is no record', async t => {
  const directory = await root(t), store = await createReviewStore({ root: directory });
  await store.save(review('aaaaaaaa', '2026-01-01T00:00:00Z'));
  await store.save(review('bbbbbbbb', '2026-01-02T00:00:00Z'));
  const file = join(store.dirs.reviews, 'bbbbbbbb.json'), elsewhere = join(directory, 'elsewhere.json');
  const refused = async why => {
    assert.deepEqual((await store.load()).map(item => item.id), ['aaaaaaaa'], `A load reads no review from ${why}.`);
    await assert.rejects(store.saved('bbbbbbbb'), { code: 'ENOTOWN' }, `A recovery reads no review from ${why}.`);
    await assert.rejects(store.owners(['bbbbbbbb']), { code: 'ENOTOWN' }, `Nor does it take from ${why} what owns sessions.`);
  };
  for (const mode of [0o620, 0o602, 0o666]) {
    await chmod(file, mode);
    await refused(`a file of mode ${mode.toString(8)}`);
  }
  // The same bytes in a file of this user's own, reached through a link.
  await chmod(file, 0o600);
  await writeFile(elsewhere, await readFile(file), { mode: 0o600 });
  await rm(file);
  await symlink(elsewhere, file);
  await refused('a symbolic link');
  await rm(file);
  await writeFile(file, await readFile(elsewhere), { mode: 0o600 });
  assert.deepEqual([(await store.saved('bbbbbbbb')).id, (await store.load()).length], ['bbbbbbbb', 2], 'It was the file, not what it holds, that was refused.');
});

test('a directory of run records that is not AZPR\'s own is not used, and a file that is no file of AZPR\'s own is no record', async t => {
  const directory = await root(t), elsewhere = await root(t);
  await createReviewStore({ root: directory });
  await rm(join(directory, 'runs'), { recursive: true });
  await symlink(elsewhere, join(directory, 'runs'));
  const store = await createReviewStore({ root: directory });
  await assert.rejects(store.runs.create(runRecord('aaaaaaaa')), /not AZPR's own/);
  await assert.rejects(store.runs.list(), /not AZPR's own/);
  assert.deepEqual(await readdir(elsewhere), [], 'Nothing was written through the link.');
  // A record or a record of sessions that others could write to is not read as one.
  const other = await root(t);
  const clean = await createReviewStore({ root: other });
  await clean.runs.create(runRecord('bbbbbbbb'));
  await chmod(join(other, 'runs', 'bbbbbbbb.json'), 0o666);
  assert.equal((await clean.runs.list())[0].record, null);
  // Nor is a link to a file of this user's own: what is read is the file that was checked.
  const target = join(await root(t), 'record.json');
  await writeFile(target, JSON.stringify({ ...runRecord('dddddddd'), format: 1 }), { mode: 0o600 });
  await symlink(target, join(other, 'runs', 'dddddddd.json'));
  assert.equal((await clean.runs.list()).find(entry => entry.id === 'dddddddd').record, null);
  await clean.retrySessions('cccccccc', ['ses_x']);
  const [name] = await readdir(join(other, 'sessions'));
  await chmod(join(other, 'sessions', name), 0o666);
  await assert.rejects(clean.owners([]), /not a file of AZPR's own/);
  assert.deepEqual(await clean.expiredSessions(), [], 'Not acted on.');
  assert.deepEqual(await readdir(join(other, 'sessions')), [name], 'And not removed.');
  // A record that cannot be read now is left for a later pass, with every other record of its run; one whose text is
  // no list goes.
  await chmod(join(other, 'sessions', name), 0o000);
  assert.deepEqual(await clean.expiredSessions(), []);
  const kept = await createReviewStore({ root: other, limit: 0 });
  await kept.keepSessions('cccccccc', ['ses_draft']);
  assert.deepEqual(await kept.expiredSessions(), [], 'The kept record of a run whose retry record cannot be read waits too.');
  await kept.keepSessions('cccccccc', []);
  // Which kept records are the oldest is known only where every kept record can be read: a newer file that is no
  // record of AZPR's own (restored group-writable, say) does not push a real one out.
  const capped = await root(t), small = await createReviewStore({ root: capped, limit: 1 });
  await small.keepSessions('aaaa0001', ['ses_old']);
  await new Promise(resolve => setTimeout(resolve, 5));
  await small.keepSessions('aaaa0002', ['ses_new']);
  assert.deepEqual((await small.expiredSessions()).map(entry => entry.runId), ['aaaa0001']);
  const planted = join(capped, 'sessions', '2099-01-01T00-00-00-000Z-aaaa0003.json');
  await writeFile(planted, JSON.stringify(['ses_x']));
  await chmod(planted, 0o664);
  assert.deepEqual(await small.expiredSessions(), [], 'Not while a kept record cannot be read as one.');
  await chmod(join(other, 'sessions', name), 0o600);
  await writeFile(join(other, 'sessions', name), 'not a list');
  assert.deepEqual(await clean.expiredSessions(), []);
  assert.deepEqual(await readdir(join(other, 'sessions')), []);
});

test('a record is read from the very file that was checked, also where its name points elsewhere meanwhile', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  await store.runs.create(runRecord('aaaaaaaa'));
  const swapped = join(directory, 'runs', 'swapped.tmp');
  await writeFile(swapped, JSON.stringify({ ...runRecord('aaaaaaaa', { stages: [{ sessionID: 'ses_swapped', role: 'azpr-review-reviewer', status: 'RUNNING' }] }), format: 1 }), { mode: 0o600 });
  // Right after the check of the open file, its name is given to another file.
  const restore = replaced(t, fsPromises, 'open', original => async (path, ...rest) => {
    const handle = await original(path, ...rest);
    if (String(path).endsWith('aaaaaaaa.json')) {
      const stat = handle.stat.bind(handle);
      handle.stat = async (...args) => { const info = await stat(...args); await fsPromises.rename(swapped, path); return info; };
    }
    return handle;
  });
  let listed;
  try { listed = await store.runs.list(); } finally { restore(); }
  assert.deepEqual(listed.find(entry => entry.id === 'aaaaaaaa').record.stages.map(stage => stage.sessionID), ['ses_a']);
  // The name was given to the other file while the record was read: what was listed is the file that was checked.
  assert.match(await readFile(join(directory, 'runs', 'aaaaaaaa.json'), 'utf8'), /ses_swapped/);
});

test('a claim given back does not replace a record of the run\'s name that was made meanwhile', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  await store.runs.create(runRecord('aaaaaaaa'));
  const claim = await store.runs.claim('aaaaaaaa.json', { pid: 1, host: 'machine' });
  await store.runs.create(runRecord('aaaaaaaa', { mode: 'check', stages: [] }));
  await assert.rejects(store.runs.release(claim), { code: 'EEXIST' });
  assert.deepEqual((await readdir(join(directory, 'runs'))).sort(), ['aaaaaaaa.json', claim].sort());
  assert.equal(JSON.parse(await readFile(join(directory, 'runs', 'aaaaaaaa.json'), 'utf8')).mode, 'check');
});


test('on a file system without hard links a run\'s record is created only where none of its name exists as well', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  let refused = 0;
  replaced(t, fsPromises, 'link', () => async () => { refused++; throw Object.assign(new Error('operation not permitted, link'), { code: 'EPERM' }); });
  assert.equal(await store.runs.create(runRecord('aaaaaaaa')), true);
  const file = join(directory, 'runs', 'aaaaaaaa.json');
  const first = await readFile(file, 'utf8');
  assert.equal(JSON.parse(first).mode, 'review');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const second = await store.runs.create(runRecord('aaaaaaaa', { mode: 'check' }));
  assert.equal(await readFile(file, 'utf8'), first, 'Another run of that ID keeps its record.');
  assert.equal(second, false, 'The run whose ID is taken is told so.');
  assert.equal(refused, 2, 'Both were made without a hard link.');
  assert.deepEqual(await readdir(join(directory, 'runs')), ['aaaaaaaa.json'], 'No temporary file is left.');
});


// What a path or an open file says of itself, but of another user: only root can give a file away.
const ofAnotherUser = info => Object.assign(Object.create(Object.getPrototypeOf(info)), info, { uid: process.getuid() + 1 });

test('the directories AZPR keeps in its state directory lose the permission of others to write to them', async t => {
  const directory = await root(t), inner = ['attempts', 'data', 'metrics', 'receipts', 'reviews', 'runs', 'sessions'];
  const open = async () => {
    await createReviewStore({ root: directory });
    await savePerformance(directory, { id: '1234abba', endedAt: new Date(1700000000000).toISOString() });
  };
  await open();
  assert.deepEqual((await readdir(directory)).sort(), inner, 'These are all of them.');
  for (const name of inner) await chmod(join(directory, name), 0o777);
  await open();
  const writable = [];
  for (const name of inner) if ((await stat(join(directory, name))).mode & 0o022) writable.push(name);
  assert.deepEqual(writable, [], 'No directory in it stays writable by others.');
});

test('a state directory of another user, or one in it, is not taken for AZPR\'s own', async t => {
  const directory = await root(t);
  await createReviewStore({ root: directory });
  let foreign;
  for (const method of ['stat', 'lstat']) replaced(t, fsPromises, method, original => async (path, ...rest) => {
    const info = await original(path, ...rest);
    return path === foreign ? ofAnotherUser(info) : info;
  });
  for (foreign of [directory, ...['reviews', 'data', 'receipts', 'sessions', 'attempts'].map(name => join(directory, name))]) {
    await assert.rejects(createReviewStore({ root: directory }), { message: `${foreign} is not a directory of this user.` }, `${foreign} belongs to another user.`);
  }
  // Without the directory of run records the rest of the store works, and no record of a run is read or written.
  foreign = join(directory, 'runs');
  const store = await createReviewStore({ root: directory });
  await assert.rejects(store.runs.list(), /not AZPR's own/);
});

test('a file of another user is no record of AZPR\'s: neither a run\'s, nor one of sessions, nor a saved review', async t => {
  const directory = await root(t), store = await createReviewStore({ root: directory });
  await store.save(review('aaaaaaaa', '2026-01-01T00:00:00Z'));
  await store.runs.create(runRecord('bbbbbbbb'));
  await store.retrySessions('cccccccc', ['ses_x']);
  const restore = replaced(t, fsPromises, 'open', original => async (...args) => {
    const handle = await original(...args), own = handle.stat.bind(handle);
    handle.stat = async (...rest) => ofAnotherUser(await own(...rest));
    return handle;
  });
  assert.equal((await store.runs.list())[0].record, null, 'A run\'s record of another user is none.');
  await assert.rejects(store.owners([]), { code: 'ENOTOWN' }, 'Nor does a record of sessions of another user say what owns sessions.');
  await assert.rejects(store.saved('aaaaaaaa'), { code: 'ENOTOWN' }, 'Nor is a review of another user read.');
  assert.deepEqual(await store.load(), [], 'Nor loaded.');
  restore();
  assert.deepEqual([(await store.runs.list())[0].record?.run, (await store.owners([])).records[0].ids, (await store.load()).length], ['bbbbbbbb', ['ses_x'], 1],
    'It was the owner, not what the files hold, that was refused.');
});

test('a pipe under the name of a record is no record: it is refused, not read as an empty one and removed', async t => {
  const directory = await root(t), store = await createReviewStore({ root: directory });
  const pipe = path => execFileSync('mkfifo', ['-m', '600', path]);
  await store.retrySessions('cccccccc', ['ses_x']);
  const [name] = await readdir(store.dirs.sessions), file = join(store.dirs.sessions, name), review = join(store.dirs.reviews, 'aaaaaaaa.json');
  await rm(file);
  pipe(file);
  pipe(review);
  // A read that waits for a writer would never return, and the test with it. So each call has a writer on both pipes,
  // which lets go once the call has answered, or after a moment: a waiting read then ends, and the answer is wrong.
  const answer = async call => {
    const held = [file, review].map(path => openSync(path, fsConstants.O_RDWR | fsConstants.O_NONBLOCK));
    const release = () => { for (const descriptor of held.splice(0)) closeSync(descriptor); };
    const timer = setTimeout(release, 500);
    try { return await call(); } finally { clearTimeout(timer); release(); }
  };
  await assert.rejects(answer(() => store.owners([])), { code: 'ENOTOWN' }, 'A pipe says nothing of what owns sessions.');
  await assert.rejects(answer(() => store.saved('aaaaaaaa')), { code: 'ENOTOWN' }, 'Nor is it a saved review.');
  assert.deepEqual(await answer(() => store.expiredSessions()), []);
  assert.deepEqual(await readdir(store.dirs.sessions), [name], 'It is left where it is.');
});

test('a claim that others could write to is not read by the recovery that holds it', async t => {
  const directory = await root(t), store = await createReviewStore({ root: directory });
  await store.runs.create(runRecord('aaaaaaaa'));
  const claim = await store.runs.claim('aaaaaaaa.json', { pid: 1, host: 'machine' }), file = join(store.dirs.runs, claim);
  for (const mode of [0o620, 0o602, 0o666]) {
    await chmod(file, mode);
    await assert.rejects(store.runs.read(claim), { code: 'ENOTOWN' }, `A claim of mode ${mode.toString(8)} is refused.`);
  }
  await chmod(file, 0o600);
  assert.equal((await store.runs.read(claim)).run, 'aaaaaaaa');
});

test('a record of sessions that others could write to names no session', async t => {
  const directory = await root(t), store = await createReviewStore({ root: directory });
  await store.keepSessions('aaaaaaaa', ['ses_kept']);
  await store.retrySessions('bbbbbbbb', ['ses_due']);
  const modes = async mode => { for (const name of await readdir(store.dirs.sessions)) await chmod(join(store.dirs.sessions, name), mode); };
  await modes(0o666);
  assert.deepEqual(await store.recordedSessions(), { kept: [], due: [] }, 'What others could have written is not taken for AZPR\'s sessions.');
  await modes(0o600);
  assert.deepEqual(await store.recordedSessions(), { kept: ['ses_kept'], due: ['ses_due'] });
});

test('a record of a run names its conversation and the session of its receipt as text, or it is no record', async t => {
  const directory = await root(t), store = await createReviewStore({ root: directory });
  const wrong = { aaaaaaaa: { conversation: undefined }, bbbbbbbb: { receiptSession: undefined }, cccccccc: { conversation: ['ses_origin'] },
    dddddddd: { receiptSession: ['ses_origin'] }, eeeeeeee: { conversation: '' }, ffffffff: { receiptSession: '' } };
  for (const [id, extra] of Object.entries(wrong)) await store.runs.create(runRecord(id, extra));
  await store.runs.create(runRecord('99999999'));
  assert.deepEqual((await store.runs.list()).filter(entry => entry.record !== null).map(entry => entry.id), ['99999999'],
    'Only the record that names both as text is one.');
});


test('without a usable directory of run records reviews, records of sessions, publication attempts and receipts are written and read as before', async t => {
  const directory = await root(t);
  await writeFile(join(directory, 'runs'), 'not a directory');
  const store = await createReviewStore({ root: directory, limit: 1 });
  await assert.rejects(store.runs.list(), /not AZPR's own/, 'The arrangement: no record of a run can be read.');
  assert.equal(await store.readable(), true, 'The saved reviews and the records of sessions can be read.');
  await assert.doesNotReject(store.save(review('aaaaaaaa', '2026-01-01T00:00:00Z')), 'A review is saved.');
  await store.save(review('bbbbbbbb', '2026-01-02T00:00:00Z'));
  assert.equal((await store.saved('aaaaaaaa')).id, 'aaaaaaaa');
  await store.keepSessions('cccccccc', ['ses_kept']);
  await store.retrySessions('dddddddd', ['ses_due']);
  assert.deepEqual(await store.recordedSessions(), { kept: ['ses_kept'], due: ['ses_due'] });
  assert.deepEqual(await store.expiredSessions(), [{ runId: 'dddddddd', sessionIDs: ['ses_due'], kept: false }]);
  const { reviews, records } = await store.owners(['bbbbbbbb']);
  assert.deepEqual([[...reviews.keys()], records.map(entry => entry.key).sort()], [['bbbbbbbb'], ['cccccccc', 'dddddddd']]);
  await (await store.attempts('pr')).set('marker', { at: new Date().toISOString(), state: 'POSTED' });
  assert.equal((await store.attempts('pr')).get('marker').state, 'POSTED');
  assert.equal(await readFile(await store.writeReceipt('eeeeeeee', 'receipt'), 'utf8'), 'receipt');
  assert.deepEqual(await store.enforceLimit(), ['aaaaaaaa']);
  assert.deepEqual((await store.load()).map(item => item.id), ['bbbbbbbb']);
});

// Each action would succeed on the records behind the link: a run's own record (aaaaaaaa) and a claim (bbbbbbbb).
for (const [whichAction, actThroughLink] of [
  ['no record is replaced', runs => runs.write(runRecord('aaaaaaaa', { mode: 'check' }))],
  ['no record is removed', runs => runs.remove('aaaaaaaa')],
  ['no record is claimed', runs => runs.claim('aaaaaaaa.json', { pid: 2, host: 'machine' })],
  ['no claim is read', (runs, claim) => runs.read(claim)],
  ['no claim is given back', (runs, claim) => runs.release(claim)],
]) {
  test(`in a directory of run records that is not AZPR's own ${whichAction}`, async t => {
    const directory = await root(t), elsewhere = await createReviewStore({ root: await root(t) });
    for (const id of ['aaaaaaaa', 'bbbbbbbb']) await elsewhere.runs.create(runRecord(id));
    const claim = await elsewhere.runs.claim('bbbbbbbb.json', { pid: 1, host: 'machine' });
    const before = await elsewhere.runs.list();
    assert.deepEqual(before.map(entry => [entry.name, entry.record?.run]), [['aaaaaaaa.json', 'aaaaaaaa'], [claim, 'bbbbbbbb']]);
    await symlink(elsewhere.dirs.runs, join(directory, 'runs'));
    const store = await createReviewStore({ root: directory });
    await assert.rejects(async () => actThroughLink(store.runs, claim), /directory of run records is not AZPR's own/, `Through the link ${whichAction}.`);
    assert.deepEqual(await elsewhere.runs.list(), before, 'The records behind the link are as they were.');
  });
}

test('on a file system without hard links a claim is given back under the run\'s own name, and never over a record of that name', async t => {
  const directory = await root(t);
  const store = await createReviewStore({ root: directory });
  let refused = 0;
  replaced(t, fsPromises, 'link', () => async () => { refused++; throw Object.assign(new Error('operation not permitted, link'), { code: 'EPERM' }); });
  await store.runs.create(runRecord('aaaaaaaa'));
  const claim = await store.runs.claim('aaaaaaaa.json', { pid: 1, host: 'machine' });
  await store.runs.create(runRecord('aaaaaaaa', { mode: 'check', stages: [] }));
  await assert.rejects(store.runs.release(claim), { code: 'EEXIST' }, 'The name is taken: the claim is not given back.');
  assert.deepEqual((await store.runs.list()).map(entry => [entry.name, entry.record.mode]), [[claim, 'review'], ['aaaaaaaa.json', 'check']]);
  await store.runs.remove('aaaaaaaa');
  await store.runs.release(claim);
  assert.deepEqual((await store.runs.list()).map(entry => [entry.name, entry.record.mode]), [['aaaaaaaa.json', 'review']], 'Where the name is free, it is.');
  assert.equal(refused, 4, 'Two records were made and two releases tried without a hard link.');
});
