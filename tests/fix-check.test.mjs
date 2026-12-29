import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { AzureError } from '../src/azure.mjs';
import { applyChecks, checkRunner, checkTasks, settleChecks } from '../src/fix-check.mjs';
import { checkLocation } from '../src/review-work.mjs';

const commit = text => createHash('sha1').update(`commit ${text}`).digest('hex');
const O = commit('O'), Y = commit('Y'), BASE = commit('merge base then'), NOW = commit('merge base now');
const ROLE = 'azpr-review-fix-check';
const lines = (...rows) => `${rows.join('\n')}\n`;
/** An earlier finding as `prepareSince` leaves it: reported at O, its lines at Y not known unless a test says so. */
const row = (id, location = '/a.js:2', more = {}) => ({ id, status: 'REPORTED', inline: false, reviewerSeverity: 'high', sessions: ['1/1 pass 1'],
  finding: { severity: 'high', location: location.replace(/:\d+(-\d+)?$/, ''), summary: `Summary of ${id}.`, evidence: `Evidence of ${id}.`, counterevidence: `Counterevidence of ${id}.`, suggestion: `Suggestion for ${id}.` },
  carried: { review: 'aaaaaaaa', commit: O, location }, origin: { review: 'aaaaaaaa', commit: O, location }, ...more });
const said = (id, state, more = {}) => ({ id, state, reason: `Why ${id} is ${state}.`, ...(['fixed', 'partly'].includes(state) ? { evidence: ['head:/a.js:2'] } : {}), ...(state === 'partly' ? { remains: `What is left of ${id}.` } : {}),
  ...(['partly', 'open'].includes(state) ? { location: 'head:/a.js:1' } : {}), ...more });
const answerOf = (...checks) => JSON.stringify({ checks });

/**
 * One session of the check over two versions of a repository (`o`, `y`: path to text, or an object as the client reads
 * a file, or an error, or a list of these, one per read; `now`: files at the merge base the pull request has now). `changes` is the list of what changed
 * between them; it follows from the two versions unless a test gives another. The session's tools showed every file at both commits unless `read` names what they did. Each of
 * `answers` is one turn's; the runtime asks again while there are issues and answers.
 */
async function check({ rows, o = {}, y = {}, now = {}, changes, complete = true, read, placed = [], answers, store = { pack: async value => value }, task, fail, stopped = false }) {
  const at = { [O]: o, [Y]: y, [NOW]: now };
  const listed = changes ?? [...new Set([...Object.keys(o), ...Object.keys(y)])].filter(path => o[path] !== y[path])
    .map(path => ({ path, changeType: [o[path] === undefined ? 'add' : y[path] === undefined ? 'delete' : 'edit'] }));
  const reads = [], azure = { async readFile(run, view, path, version) {
    reads.push(`${version === O ? 'O' : version === Y ? 'Y' : version} ${path}`);
    const held = at[version]?.[path], file = Array.isArray(held) && held.length > 1 ? held.shift() : [held].flat()[0];
    if (file instanceof Error) throw file;
    if (file === undefined) throw new AzureError(`No file at ${path}.`, { kind: 'not-found', status: 404, code: 'GitItemNotFoundException' });
    return typeof file === 'string' ? { path, version, text: file } : { path, version, ...file };
  } };
  const snapshot = { head: Y, base: NOW, baseKind: 'merge-base', files: listed.map(change => change.path), changes: listed.map(change => ({ ...change })), filesComplete: true };
  const shown = new Set((read ?? Object.entries(at).flatMap(([version, files]) => Object.keys(files).map(path => [version, path]))).map(([version, path]) => `${version}\n${path}`));
  const run = { id: 'run', active: !stopped }, notices = [], turns = [];
  const given = task ?? checkTasks({ rows, origins: new Map([[O, { commit: O, base: BASE, changes: listed, complete }]]) }, ROLE)[0];
  let session;
  const runStage = async (stageRun, role, payload, handler, { label }) => {
    session = { role, payload, handler, label };
    if (fail) throw Object.assign(new Error('The session failed.'), { failureClass: fail });
    let evaluation;
    for (const answer of answers) {
      evaluation = await handler.evaluate(answer, evaluation?.result, { reads: shown });
      turns.push(evaluation);
      if (!evaluation.issues.length) break;
    }
    return evaluation.result;
  };
  const worker = checkRunner({ azure, runStage, progress: (stopped, message) => notices.push(message), settings: { outputLanguage: 'en' } }, run,
    { snapshot, store, placed: new Set(placed), locate: (finding, own) => checkLocation(finding, { snapshot, azure, run, reads: own }) });
  const outcome = await worker(given);
  return { outcome, checks: outcome.result?.checks, turns, issues: turns.map(turn => turn.issues), reads, notices, ...session };
}
/** What one check of one finding ends as, after a turn that cites `evidence` for `fixed`. */
const verdict = async (evidence, repository) => {
  const { checks: [checked], issues } = await check({ rows: [row('F-1')], ...repository, answers: [answerOf(said('F-1', 'fixed', { evidence }))] });
  return { state: checked.state, ...(checked.evidence ? { evidence: checked.evidence } : {}), ...(checked.code ? { code: checked.code, said: checked.said } : {}), asked: issues[0] };
};
const REFUSED = { state: 'unclear', code: 'unverified', said: 'fixed' };

test('a correction is taken where a cited line with text is new now or gone since: a replacement, a deletion, a new file, a deleted file, another file', async () => {
  const o = { '/a.js': lines('a', 'b', 'c', 'd'), '/old.js': lines('x', 'y') }, y = { '/a.js': lines('a', 'B', 'c'), '/new.js': lines('guard', '', 'end') };
  for (const [what, evidence, kept = evidence] of [
    ['a replaced line', ['head:/a.js:2']], ['a range around it', ['head:/a.js:1-3']], ['a line that is gone', ['base:/a.js:4']], ['the replaced text', ['base:/a.js:2']],
    ['a new file', ['head:/new.js:1']], ['a deleted file', ['base:/old.js:2']], ['a place without its side is one at head', ['/a.js:2'], ['head:/a.js:2']], ['one line written as a range', ['head:/a.js:2-2'], ['head:/a.js:2']],
    ['only the ranges that hold a change are kept', ['head:/a.js:1', 'head:/a.js:2', 'head:/a.js:2', 'nonsense', 'base:/a.js:4'], ['head:/a.js:2', 'base:/a.js:4']],
  ]) assert.deepEqual(await verdict(evidence, { o, y }), { state: 'fixed', evidence: kept, asked: [] }, what);
});

test('nothing else is a correction: an unchanged, blank or missing line, a file the session did not read, a rename alone, a version that cannot be compared', async () => {
  const o = { '/a.js': lines('a', 'b', 'c'), '/from.js': lines('one', 'two', 'three') }, y = { '/a.js': lines('a', 'B', '', '  ', 'c'), '/to.js': lines('one', 'two', 'THREE') };
  const renamed = [{ path: '/a.js', changeType: ['edit'] }, { path: '/to.js', changeType: ['edit', 'rename'], originalPath: '/from.js' }];
  const unchanged = place => [`F-1: state fixed needs lines that changed; ${place} holds no line that differs between base and head.`];
  const uncompared = (path, side, other) => [`F-1: state fixed needs lines that changed; ${path} at ${side} could not be compared with its version at ${other}.`];
  for (const [what, evidence, asked, repository = {}] of [
    ['an unchanged line', ['head:/a.js:1'], unchanged('head:/a.js:1')],
    ['new blank lines', ['head:/a.js:3-4'], unchanged('head:/a.js:3-4')],
    ['a blank line of a new file', ['head:/new.js:2'], unchanged('head:/new.js:2'), { y: { ...y, '/new.js': lines('x', ' ') }, changes: [...renamed, { path: '/new.js', changeType: ['add'] }] }],
    // The tools show no line endings, and the comparison knows none: a stated limit.
    ['other line endings alone', ['head:/a.js:1-3'], unchanged('head:/a.js:1-3'), { o: { ...o, '/a.js': 'a\r\nb\r\nc\r\n' }, y: { ...y, '/a.js': 'a\nb\nc\n' } }],
    ['a line that still stands, on the other side', ['base:/a.js:3'], unchanged('base:/a.js:3')],
    ['lines past the end', ['head:/a.js:2-6'], ['F-1: state fixed needs lines that changed; head:/a.js:2-6 is outside /a.js, which has 5 line(s) at head.']],
    ['a range written backwards', ['head:/a.js:3-2'], ['F-1: state fixed needs lines that changed; head:/a.js:3-2 is outside /a.js, which has 5 line(s) at head.']],
    ['a file without lines', ['head:/a.js'], ['F-1: state fixed needs lines that changed; "head:/a.js" must be head:/path:line or head:/path:start-end, or base: with the same form for lines that are gone.']],
    ['two places twice over', ['head:/a.js:1', 'head:/a.js:1', 'base:/a.js:1'], ['F-1: state fixed needs lines that changed; head:/a.js:1 holds no line that differs between base and head; base:/a.js:1 holds no line that differs between base and head.']],
    ['a renamed file\'s unchanged lines', ['head:/to.js:1-2'], unchanged('head:/to.js:1-2')],
    ['a renamed file\'s earlier lines that still stand', ['base:/from.js:1-2'], unchanged('base:/from.js:1-2')],
    ['a file the session did not read there', ['head:/a.js:2'], ['F-1: state fixed needs lines that changed; this session did not read /a.js at head with azpr_read_diff or azpr_read_file.'], { read: [[O, '/a.js'], [Y, '/to.js']] }],
    ['a new file in a list that does not name it', ['head:/to.js:1'], uncompared('/to.js', 'head', 'base'), { changes: [] }],
    ['a deleted file in a list that does not name it', ['base:/from.js:1'], uncompared('/from.js', 'base', 'head'), { changes: [] }],
    ['a path that two entries of the list give', ['head:/a.js:2'], uncompared('/a.js', 'head', 'base'), { changes: [...renamed, { path: '/a.js', changeType: ['edit', 'rename'], originalPath: '/z.js' }] }],
    ['another version that could not be read', ['head:/a.js:2'], uncompared('/a.js', 'head', 'base'), { o: { ...o, '/a.js': new AzureError('No answer.', { kind: 'timeout' }) }, read: [[Y, '/a.js']] }],
    ['a repository or commit that could not be found', ['head:/a.js:2'], uncompared('/a.js', 'head', 'base'), { o: { ...o, '/a.js': new AzureError('Not found.', { kind: 'not-found', status: 404, code: 'GitCommitDoesNotExistException' }) }, changes: [{ path: '/a.js', changeType: ['add'] }], read: [[Y, '/a.js']] }],
    ['another version that is binary', ['head:/a.js:2'], uncompared('/a.js', 'head', 'base'), { o: { ...o, '/a.js': { binary: true } }, read: [[Y, '/a.js']] }],
    ['a binary file', ['head:/a.js:2'], uncompared('/a.js', 'head', 'base'), { y: { ...y, '/a.js': { binary: true } } }], ['a file too large to be read', ['head:/a.js:2'], uncompared('/a.js', 'head', 'base'), { y: { ...y, '/a.js': { tooLarge: true } } }], ['a read that failed', ['head:/a.js:2'], uncompared('/a.js', 'head', 'base'), { y: { ...y, '/a.js': new AzureError('No answer.', { kind: 'timeout' }) } }],
  ]) assert.deepEqual(await verdict(evidence, { o, y, changes: renamed, ...repository }), { ...REFUSED, asked }, what);
  // What the renamed file's edit changed does count, on either side.
  assert.deepEqual((await verdict(['head:/to.js:3', 'base:/from.js:3'], { o, y, changes: renamed })).evidence, ['head:/to.js:3', 'base:/from.js:3']);
  // The path of a deleted file, onto which another was renamed: its lines now are compared with that one's earlier ones.
  const onto = { o: { '/a.js': lines('gone'), '/from.js': lines('one', 'two') }, y: { '/a.js': lines('one', 'TWO') }, changes: [{ path: '/a.js', changeType: ['delete'] }, { path: '/a.js', changeType: ['edit', 'rename'], originalPath: '/from.js' }] };
  assert.deepEqual((await verdict(['head:/a.js:1', 'head:/a.js:2', 'base:/from.js:1', 'base:/from.js:2'], onto)).evidence, ['head:/a.js:2', 'base:/from.js:2']);
  const { handler: { snapshot: { files, changes } } } = await check({ rows: [row('F-1')], ...onto, answers: [answerOf(said('F-1', 'fixed'))] });
  assert.deepEqual([files, changes], [['/a.js'], onto.changes], 'One file, and both entries of it.');
  // The deleted file's own lines are compared with what stands at its path now, which can hide that a line is gone: a stated limit.
  assert.deepEqual((await verdict(['base:/a.js:1', 'base:/a.js:2'], { ...onto, o: { ...onto.o, '/a.js': lines('one', 'gone') } })).evidence, ['base:/a.js:2']);
  // An added file whose path held another file before is compared with it: only what differs is new.
  assert.deepEqual((await verdict(['head:/a.js:1', 'head:/a.js:2'], { o, y, changes: [{ path: '/a.js', changeType: ['add'] }] })).evidence, ['head:/a.js:2']);
});

test('where the comparison stops at its limit, only a line whose text stands nowhere in the other version counts', async () => {
  const many = (from, more) => lines(...Array.from({ length: 2600 }, (_, index) => more[index + 1] ?? `${from} ${index}`));
  const o = { '/a.js': many('old', { 500: 'moved about' }) }, y = { '/a.js': many('new', { 900: 'moved about' }) };
  assert.deepEqual(await verdict(['head:/a.js:900'], { o, y }), { ...REFUSED, asked: ['F-1: state fixed needs lines that changed; head:/a.js:900 holds no line that differs between base and head.'] });
  assert.deepEqual((await verdict(['base:/a.js:500', 'head:/a.js:901'], { o, y })).evidence, ['head:/a.js:901']);
});

const REPO = { o: { '/a.js': lines('a', 'b', 'c') }, y: { '/a.js': lines('a', 'B', 'c') } };

test('partly fixed needs a line that changed as well, and says what is left; a finding that is still there needs none', async () => {
  const { checks, issues } = await check({ rows: ['F-1', 'F-2', 'F-3', 'F-4'].map(id => row(id)), ...REPO, answers: [answerOf(said('F-1', 'partly'), said('F-2', 'partly', { evidence: ['head:/a.js:1'] }), said('F-3', 'open', { evidence: ['head:/a.js:1'] }), said('F-4', 'unclear', { location: 'head:/a.js:3' }))] });
  assert.deepEqual(checks, [
    { id: 'F-1', state: 'partly', reason: 'Why F-1 is partly.', remains: 'What is left of F-1.', evidence: ['head:/a.js:2'], location: 'head:/a.js:1', inline: true },
    { id: 'F-2', state: 'unclear', code: 'unverified', said: 'partly', reason: 'Why F-2 is partly.' },
    { id: 'F-3', state: 'open', reason: 'Why F-3 is open.', location: 'head:/a.js:1', inline: true },
    { id: 'F-4', state: 'unclear', reason: 'Why F-4 is unclear.', location: 'head:/a.js:3', inline: true },
  ]);
  assert.deepEqual(issues, [['F-2: state partly needs lines that changed; head:/a.js:1 holds no line that differs between base and head.']]);
});

test('an entry that breaks the form is no answer, and a corrected answer is read on its own: what it does not say, the one before it does not say for it', async () => {
  const rows = ['F-1', 'F-2', 'F-3', 'F-4'].map(id => row(id));
  const broken = answerOf(said('F-1', 'fixed'), said('F-2', 'fixed', { evidence: ['head:/a.js:1'] }), said('F-3', 'solved'), said('F-9', 'open'));
  let result = await check({ rows, ...REPO, answers: [broken] });
  assert.deepEqual(result.checks.map(({ id, state, code }) => [id, state, code]), [['F-1', 'fixed', undefined], ['F-2', 'unclear', 'unverified'], ['F-3', 'unclear', 'missing'], ['F-4', 'unclear', 'missing']]);
  assert.deepEqual(result.issues[0], ['checks[2] (F-3): state must be fixed, partly, open or unclear.', 'checks[3]: id "F-9" is not an assigned finding.', 'No usable check for F-3, F-4.', 'F-2: state fixed needs lines that changed; head:/a.js:1 holds no line that differs between base and head.']);
  assert.equal(result.turns[0].usable, true);
  assert.match(result.turns[0].repairPrompt, /^AZPR runtime: your check of the earlier findings needs correction\.\n- checks\[2\] \(F-3\): state must be[\s\S]*exactly one entry for every ID in assignment\.findingIds/);
  // The correction names F-2 to F-4 alone: F-1 is asked for again, and stays without an answer where none comes.
  const later = [said('F-2', 'open'), said('F-3', 'fixed', { evidence: ['base:/a.js:2'] }), said('F-4', 'unclear', { location: '' })];
  result = await check({ rows, ...REPO, answers: [broken, answerOf(...later)] });
  assert.deepEqual([result.checks.map(({ id, state, code }) => [id, state, code]), result.issues[1]], [[['F-1', 'unclear', 'missing'], ['F-2', 'open', undefined], ['F-3', 'fixed', undefined], ['F-4', 'unclear', undefined]], ['No usable check for F-1.']]);
  result = await check({ rows, ...REPO, answers: [broken, answerOf(...later), answerOf(said('F-1', 'fixed'), ...later)] });
  assert.deepEqual([result.checks.map(({ id, state }) => [id, state]), result.issues[2]], [[['F-1', 'fixed'], ['F-2', 'open'], ['F-3', 'fixed'], ['F-4', 'unclear']], []]);
  assert.deepEqual(result.checks[0], { id: 'F-1', state: 'fixed', reason: 'Why F-1 is fixed.', evidence: ['head:/a.js:2'] });
  // An answer of which nothing can be used is none: with nothing after it, this turn says nothing of any finding, and the stage keeps the last one it could use.
  for (const nothing of ['The findings are fixed.', answerOf(said('F-1', 'fixed', { evidence: ['head:/a.js:1'] })), answerOf({ ID: 'F-2', Id: 'F-2', state: 'open', reason: 'Still there.' })]) {
    result = await check({ rows: rows.slice(0, 2), ...REPO, answers: [answerOf(said('F-1', 'fixed'), said('F-2', 'solved')), nothing] });
    assert.deepEqual([result.checks.map(check => check.state), result.turns.map(turn => turn.usable)], [['unclear', 'unclear'], [true, false]], nothing);
  }
  // The stage says whether every finding has an answer: with one of two it is usable, and not complete.
  const statusOf = async (...entries) => (await check({ rows: rows.slice(0, 2), ...REPO, answers: [answerOf(...entries)] })).outcome.result.status;
  assert.deepEqual([await statusOf(said('F-1', 'fixed')), await statusOf(said('F-1', 'fixed'), said('F-2', 'unclear', { location: '' }))], ['PARTIAL', 'COMPLETE']);
  // Two entries of one finding say two things of it: neither is taken, in either order.
  for (const two of [[said('F-1', 'fixed'), said('F-1', 'open')], [said('F-1', 'open'), said('F-1', 'fixed')]]) assert.deepEqual((await check({ rows: rows.slice(0, 1), ...REPO, answers: [answerOf(...two)] })).checks, [{ id: 'F-1', state: 'unclear', code: 'missing' }]);
  // An answer without usable JSON, or without a check, says nothing of any finding and is not usable; its JSON is asked for again as it was.
  for (const [text, prompt] of [['The findings are fixed.', /needs correction/], ['{"checks":[{"id":"F-1","state":"open"', /was not valid JSON/], ['{"checks":{}}', /"checks" must be an array/]]) {
    result = await check({ rows: rows.slice(0, 1), ...REPO, answers: [text] });
    assert.deepEqual([result.checks, result.turns[0].usable], [[{ id: 'F-1', state: 'unclear', code: 'missing' }], false], text);
    assert.match(result.turns[0].repairPrompt, prompt, text);
  }
  // Fixed and partly fixed name their lines; partly fixed says what is left.
  result = await check({ rows: rows.slice(0, 2), ...REPO, answers: [answerOf(said('F-1', 'fixed', { evidence: [] }), said('F-2', 'partly', { remains: '' }))] });
  assert.match(result.issues[0].join('\n'), /checks\[0\] \(F-1\): state fixed needs "evidence"[\s\S]*checks\[1\] \(F-2\): state partly needs "remains"/);
});

test('two versions that could not be compared for one answer are compared anew for the next, and a file once per side and answer', async () => {
  const failed = new AzureError('No answer.', { kind: 'timeout' }), fixed = answerOf(said('F-1', 'fixed', { evidence: ['head:/a.js:2', 'head:/a.js:1-2', 'base:/a.js:2'] }));
  const missing = 'F-1: state fixed needs lines that changed; /a.js at head could not be compared with its version at base; /a.js at base could not be compared with its version at head.';
  // The version at the origin cannot be read for the first answer, on either side, and can for the second.
  let result = await check({ rows: [row('F-1')], ...REPO, o: { '/a.js': [failed, failed, REPO.o['/a.js']] }, read: [[O, '/a.js'], [Y, '/a.js']], answers: [fixed, fixed] });
  assert.deepEqual([result.issues, result.checks[0].state, result.checks[0].evidence], [[[missing], []], 'fixed', ['head:/a.js:2', 'head:/a.js:1-2', 'base:/a.js:2']]);
  // Three ranges on two sides are two comparisons, each of two versions, where both can be read.
  result = await check({ rows: [row('F-1')], ...REPO, answers: [fixed] });
  assert.deepEqual([result.checks[0].state, result.reads], ['fixed', ['Y /a.js', 'O /a.js', 'O /a.js', 'Y /a.js']]);
});

test('where a finding\'s own lines are not known, what is left needs a place at head that the session read; with known lines a place is not asked and not taken', async () => {
  const y = { ...REPO.y, '/lib.js': lines('l1', 'l2') }, o = { ...REPO.o, '/lib.js': y['/lib.js'] };
  const placeOf = async (location, more = {}) => {
    const { checks: [checked], issues } = await check({ rows: [row('F-1')], o, y, answers: [answerOf(said('F-1', 'open', { location }))], ...more });
    return [checked.state, checked.location, checked.inline, issues[0]];
  };
  assert.deepEqual(await placeOf('head:/a.js:2-3'), ['open', 'head:/a.js:2-3', true, []]);
  assert.deepEqual(await placeOf('head:/lib.js:2'), ['open', 'head:/lib.js:2', false, []], 'A place outside the PR\'s files takes no inline comment.');
  const refused = location => [`F-1: location ${JSON.stringify(location)} must name lines that exist at head, in a file this session read there.`];
  for (const location of ['base:/a.js:2', 'head:/a.js:9', 'head:/a.js', 'head:/gone.js:1', 'line 2']) assert.deepEqual(await placeOf(location), ['open', undefined, undefined, refused(location)], location);
  assert.deepEqual(await placeOf('head:/a.js:2', { read: [[O, '/a.js']] }), ['open', undefined, undefined, refused('head:/a.js:2')]);
  assert.deepEqual(await placeOf('base:/a.js:2', { now: { '/a.js': lines('a', 'b', 'c') } }), ['open', undefined, undefined, refused('base:/a.js:2')], 'Not a place at the merge base of now either, which the session read by its SHA.');
  assert.deepEqual(await placeOf(''), ['open', undefined, undefined, ['F-1: state open needs "location": the lines at head where what is left stands.']]);
  // The finding's own lines stand: they are its place, whatever the answer says.
  for (const location of ['', 'head:/a.js:1', 'nonsense']) assert.deepEqual(await placeOf(location, { placed: ['F-1'] }), ['open', undefined, undefined, []], location);
});

test('a session holds findings of one commit in the order of their places, up to twenty and up to its size, and at least one', () => {
  const other = commit('earlier'), origins = new Map([[O, { commit: O }], [other, { commit: other }]]);
  const batches = rows => checkTasks({ rows, origins }, ROLE).map(task => [task.origin.commit === O ? 'O' : 'earlier', task.rows.map(item => item.id).join(' '), `${task.index + 1} of ${task.count}`]);
  const from = (id, location, more) => row(id, location, { origin: { review: '99999999', commit: other, location }, ...more });
  // Asked are reported findings of which nothing is known yet; their place is the one at the commit they were reported at.
  assert.deepEqual(batches([row('F-1', '/b.js:9'), from('F-2', '/a.js:1'), row('F-3', '/b.js:10-12'), row('F-4', 'base:/a.js:7'), row('F-5', '/a.js:3', { check: { state: 'open', code: 'same-commit' } }), row('F-6', '/a.js'),
    { id: 'F-7', status: 'MERGED', mergedInto: 'F-1' }, row('F-8', '/b.js:9')]), [['O', 'F-6 F-4 F-1 F-8 F-3', '1 of 2'], ['earlier', 'F-2', '2 of 2']]);
  const many = Array.from({ length: 41 }, (_, index) => row(`F-${index + 1}`, `/a.js:${index + 1}`));
  assert.deepEqual(checkTasks({ rows: many, origins }, ROLE).map(task => task.rows.length), [20, 20, 1]);
  const long = (id, line, size) => { const item = row(id, `/a.js:${line}`); item.finding.evidence = 'x'.repeat(size); return item; };
  assert.deepEqual(batches([long('F-1', 1, 40000), long('F-2', 2, 19000), long('F-3', 3, 40000), long('F-4', 4, 90000), long('F-5', 5, 10)]).map(([, ids]) => ids), ['F-1 F-2', 'F-3', 'F-4', 'F-5']);
  assert.deepEqual(batches([]), []);
});

test('a session is told the findings\' texts, the two commits and the changed files, and nothing else', async () => {
  const known = { origin: { review: 'aaaaaaaa', commit: O, location: 'head:/a.js:2-3' }, carried: { review: 'aaaaaaaa', commit: O, location: 'head:/a.js:2-3' } };
  const rows = [row('F-1', '/a.js:2-3', known), row('F-2', 'base:/a.js:2'), row('F-3', '/a.js', { finding: { severity: 'low', location: '/a.js', summary: 'Only a summary.', counterevidence: ' ' } })];
  const result = await check({ rows, ...REPO, changes: [{ path: '/a.js', changeType: ['edit'], objectId: '1234' }, { path: '/new.js', changeType: ['rename'], originalPath: '/old.js' }], complete: false, answers: [answerOf(...['F-1', 'F-2', 'F-3'].map(id => said(id, 'open')))] });
  const texts = id => ({ summary: `Summary of ${id}.`, evidence: `Evidence of ${id}.`, counterevidence: `Counterevidence of ${id}.`, suggestion: `Suggestion for ${id}.` });
  assert.deepEqual(result.payload, { outputLanguage: 'en', snapshot: { head: Y, base: O }, assignment: { kind: 'fix-check', findingIds: ['F-3', 'F-1', 'F-2'], changedFilesComplete: false,
    findings: [{ id: 'F-3', location: 'base:/a.js', summary: 'Only a summary.' }, { id: 'F-1', location: 'base:/a.js:2-3', ...texts('F-1') }, { id: 'F-2', location: `${BASE}:/a.js:2`, ...texts('F-2') }],
    changedFiles: [{ path: '/a.js', changeType: ['edit'] }, { path: '/new.js', changeType: ['rename'], originalPath: '/old.js' }] } });
  assert.deepEqual([result.role, result.label], [ROLE, ''], 'The only session needs no label.');
  // Its tools compare the PR's commit now with the commit the findings were reported at.
  const { snapshot, splittable } = result.handler;
  assert.deepEqual([snapshot.head, snapshot.base, snapshot.baseKind, snapshot.files, snapshot.filesComplete, splittable], [Y, O, 'reported', ['/a.js', '/new.js'], false, true]);
  // The merge base of that time is said to be unknown where it is.
  const [task] = checkTasks({ rows: [row('F-2', 'base:/a.js:2')], origins: new Map([[O, { commit: O, base: null, changes: [], complete: false }]]) }, ROLE);
  const unknown = await check({ rows: [], ...REPO, task, answers: [answerOf(said('F-2', 'open'))] });
  assert.equal(unknown.payload.assignment.findings[0].location, '/a.js:2 (at the merge base the pull request had then, whose commit is not known)');
});

test('a session that is too long is split in two, and every other failure costs its own findings only', async () => {
  const rows = ['F-1', 'F-2', 'F-3'].map((id, index) => row(id, `/a.js:${index + 1}`));
  for (const [fail, words] of [['overflow', 'reached its context limit'], ['output-limit', 'reached the model\'s output limit in its answer']]) {
    const { outcome, notices } = await check({ rows, ...REPO, fail });
    assert.deepEqual(outcome.children.map(task => [task.rows.map(item => item.id).join(' '), task.part]), [['F-1 F-2', 'a'], ['F-3', 'b']], fail);
    assert.deepEqual(notices, [`Fix check ${words} on 3 findings; splitting them in two.`]);
    const again = await check({ rows: [], ...REPO, fail, task: outcome.children[0] });
    assert.deepEqual(again.outcome.children.map(task => [task.rows.map(item => item.id).join(' '), task.part]), [['F-1', 'aa'], ['F-2', 'ab']]);
    assert.equal(again.label, 'batch 1a of 1');
    // One finding cannot be split.
    const one = await check({ rows: [], ...REPO, fail, task: outcome.children[1] });
    assert.deepEqual([one.outcome.children, one.outcome.error?.failureClass, one.handler.splittable, again.handler.splittable], [undefined, fail, false, true]);
  }
  assert.equal((await check({ rows, ...REPO, fail: 'permanent' })).outcome.error.message, 'The session failed.');
  const unsaved = await check({ rows, ...REPO, store: { pack: async () => { throw new Error('No space.'); } } });
  assert.deepEqual([unsaved.outcome.error.message, unsaved.payload], ['No space.', undefined]);
  // A run that was stopped is no failure of a check: nothing is split or put on record, and a comparison that the stop broke off settles nothing.
  for (const fail of ['overflow', 'cancelled']) await assert.rejects(check({ rows, ...REPO, fail, stopped: true }), /The session failed\./, fail);
  await assert.rejects(check({ rows: rows.slice(0, 1), ...REPO, y: { '/a.js': new Error('Stopped by the user.') }, stopped: true, answers: [answerOf(said('F-1', 'fixed'))] }), /Stopped by the user\./);
});

test('an answer goes onto its finding\'s row, with the place it names where the row has no lines; a finding without an answer is "cannot tell"', () => {
  const rows = [row('F-1'), row('F-2', '/a.js:2', { finding: { severity: 'low', location: '/a.js:7' }, inline: true }), row('F-3'), row('F-4', '/a.js:4', { check: { state: 'open', code: 'same-commit' } }), { id: 'F-5', status: 'MERGED', mergedInto: 'F-1' }];
  applyChecks(rows, [{ result: { checks: [{ id: 'F-1', state: 'open', reason: 'So.', location: 'head:/b.js:3', inline: true }, { id: 'F-2', state: 'partly', reason: 'Half.', evidence: ['head:/a.js:2'], remains: 'Half.', location: 'head:/b.js:9', inline: false }, { id: 'F-4', state: 'fixed', reason: 'No.' }] } }, { error: new Error('Lost.') }]);
  assert.deepEqual(rows.map(item => [item.id, item.finding?.location, item.inline, item.carried?.location, item.check]), [
    ['F-1', 'head:/b.js:3', true, '/a.js:2', { state: 'open', reason: 'So.' }], ['F-2', '/a.js:7', true, '/a.js:2', { state: 'partly', reason: 'Half.', evidence: ['head:/a.js:2'], remains: 'Half.' }],
    ['F-3', '/a.js', false, '/a.js:2', { state: 'unclear', code: 'failed' }], ['F-4', '/a.js', false, '/a.js:4', { state: 'open', code: 'same-commit' }], ['F-5', undefined, undefined, undefined, undefined]]);
  // A place that is the one the finding had says no other.
  const same = [row('F-1', 'head:/a.js:2')];
  applyChecks(same, [{ result: { checks: [{ id: 'F-1', state: 'open', reason: 'So.', location: 'head:/a.js:2', inline: true }] } }]);
  assert.deepEqual(same[0].carried, { review: 'aaaaaaaa', commit: O });
});

const NEW = { review: 'bbbbbbbb', commit: Y };
const settle = (rows, { again = {}, unsettled = [], placed = [] } = {}) => settleChecks(rows, { again: new Map(Object.entries(again)), unsettled: new Set(unsettled), placed: new Set(placed), now: NEW });
const repeat = (id, location = 'head:/b.js:4', inline = true) => ({ id, inline, finding: { severity: 'low', location, summary: `Summary of ${id}.`, evidence: `Evidence of ${id}.`, counterevidence: '', suggestion: '' } });
const checked = (id, state, more = {}, extra = {}) => row(id, '/a.js:2', { check: { state, reason: `Why ${id} is ${state}.`, ...(['fixed', 'partly'].includes(state) ? { evidence: ['head:/a.js:2'] } : {}), ...(state === 'partly' ? { remains: 'Half.' } : {}), ...more }, ...extra });

test('a finding called fixed leaves the findings with its reason and lines, and so do the rows merged into it', () => {
  const rows = [checked('F-1', 'fixed'), { id: 'F-2', status: 'MERGED', mergedInto: 'F-1' }, checked('F-3', 'open'), { id: 'F-4', status: 'MERGED', mergedInto: 'F-3' }, checked('F-5', 'unclear'), checked('F-6', 'partly')];
  const { rows: kept, retired } = settle(rows);
  assert.deepEqual(kept.map(item => item.id), ['F-3', 'F-4', 'F-5', 'F-6']);
  assert.deepEqual(retired, [
    { id: 'F-1', review: 'aaaaaaaa', status: 'REPORTED', reason: 'fixed', severity: 'high', location: '/a.js:2', summary: 'Summary of F-1.', origin: { review: 'aaaaaaaa', commit: O, location: '/a.js:2' }, check: { reason: 'Why F-1 is fixed.', evidence: ['head:/a.js:2'] } },
    { id: 'F-2', review: 'aaaaaaaa', status: 'MERGED', reason: 'merged', into: 'F-1' },
  ]);
});

test('a finding that a reviewer reported again is still there, from this review on, with the new text and place where its own no longer hold; a partly fixed one stays that', () => {
  const origin = { review: 'aaaaaaaa', commit: O, location: '/a.js:2' }, now = location => ({ ...NEW, location });
  // Called fixed: overruled. It takes the new text and place, and keeps its ID and level.
  let [found] = settle([checked('F-1', 'fixed')], { again: { 'F-1': repeat('F-9') }, unsettled: ['F-1'], placed: ['F-1'] }).rows;
  assert.deepEqual([found.id, found.finding, found.inline, found.origin, found.carried], ['F-1', { ...repeat('F-9').finding, severity: 'high' }, true, now('head:/b.js:4'), { review: 'aaaaaaaa', commit: O, location: '/a.js:2' }]);
  assert.deepEqual(found.check, { state: 'open', said: 'fixed', again: 'F-9', reason: 'Why F-1 is fixed.', evidence: ['head:/a.js:2'] });
  // Still there, its lines shown unchanged: its own text and place stand, and only its origin moves.
  const lines = { finding: { severity: 'high', location: '/a.js:7', summary: 'Own.' }, inline: true };
  [found] = settle([checked('F-1', 'open', {}, lines)], { again: { 'F-1': repeat('F-9') }, placed: ['F-1'] }).rows;
  assert.deepEqual([found.finding, found.inline, found.origin, found.check], [lines.finding, true, now('/a.js:7'), { state: 'open', reason: 'Why F-1 is open.', again: 'F-9' }]);
  // Its lines are not shown unchanged: the place the check named was one the model gave, the new finding's is a reviewer's.
  [found] = settle([checked('F-1', 'open', {}, lines)], { again: { 'F-1': repeat('F-9') } }).rows;
  assert.deepEqual([found.finding.summary, found.finding.location, found.finding.severity, found.origin], ['Summary of F-9.', 'head:/b.js:4', 'high', now('head:/b.js:4')]);
  // What the check could not say is settled by the report, and what it had said stays on record.
  for (const [check, was] of [[{ code: 'failed' }, 'unclear'], [{ code: 'unverified', said: 'fixed' }, 'fixed'], [{}, 'unclear']]) {
    [found] = settle([checked('F-1', 'unclear', check)], { again: { 'F-1': repeat('F-9') } }).rows;
    assert.deepEqual([found.check.state, found.check.said, found.check.code, found.check.again], ['open', was, undefined, 'F-9'], JSON.stringify(check));
  }
  // Said by an earlier review and taken over, as nothing was pushed since: now it is this review that says it, and
  // what that one's check had said of it is not told as this one's, which asked nothing of it.
  for (const [state, more] of [['open', {}], ['open', { said: 'fixed', again: 'F-3' }], ['unclear', { code: 'compare', said: 'fixed', evidence: ['head:/a.js:2'] }]]) {
    [found] = settle([checked('F-1', state, { review: 'cccccccc', ...more }, lines)], { again: { 'F-1': repeat('F-9') }, placed: ['F-1'] }).rows;
    assert.deepEqual([found.check, found.origin], [{ state: 'open', again: 'F-9' }, now('/a.js:7')], state);
  }
  // Partly fixed: the new finding is about what is left. Text and origin stay; a place is taken only where it has none.
  [found] = settle([checked('F-1', 'partly')], { again: { 'F-1': repeat('F-9') }, unsettled: ['F-1'] }).rows;
  assert.deepEqual([found.check.state, found.check.again, found.finding.summary, found.finding.location, found.inline, found.origin], ['partly', 'F-9', 'Summary of F-1.', 'head:/b.js:4', true, origin]);
  [found] = settle([checked('F-1', 'partly', {}, lines)], { again: { 'F-1': repeat('F-9') } }).rows;
  assert.deepEqual([found.finding, found.origin], [lines.finding, origin]);
  [found] = settle([checked('F-1', 'partly', { review: 'cccccccc' }, lines)], { again: { 'F-1': repeat('F-9') } }).rows;
  assert.deepEqual([found.check.state, found.check.again, found.check.review], ['partly', 'F-9', 'cccccccc'], 'What is left is still what that review found.');
});

test('why the rating set another level stays with the text it was said of: a finding that takes the text of a new report keeps its level and loses the reason', () => {
  const lines = { finding: { severity: 'low', location: '/a.js:7', summary: 'Own.' }, inline: true, reviewerSeverity: 'high', ratedSeverity: 'low', ratingReason: 'Nothing calls it.' };
  const found = (state, options) => { const [item] = settle([checked('F-1', state, {}, lines)], options).rows; return [item.finding.summary, item.finding.severity, item.reviewerSeverity, item.ratedSeverity, Object.hasOwn(item, 'ratingReason') ? item.ratingReason : 'gone']; };
  const own = ['Own.', 'low', 'high', 'low', 'Nothing calls it.'], taken = ['Summary of F-9.', 'low', 'high', 'low', 'gone'], again = { 'F-1': repeat('F-9') };
  // Called fixed, or its lines not shown unchanged: the new report's text.
  for (const [state, placed] of [['fixed', ['F-1']], ['fixed', []], ['open', []], ['unclear', []]]) assert.deepEqual(found(state, { again, placed }), taken, `${state} ${placed}`);
  // Its own text stays where its lines are shown unchanged, and where it is partly fixed; nothing changes where nobody reported it again.
  for (const [state, placed] of [['open', ['F-1']], ['unclear', ['F-1']], ['partly', ['F-1']], ['partly', []]]) assert.deepEqual(found(state, { again, placed }), own, `${state} ${placed}`);
  for (const state of ['open', 'unclear', 'partly']) assert.deepEqual(found(state, {}), own, state);
});

test('a finding called fixed is "cannot tell" where the comparison with the new findings did not settle it; the other states do not change for that', () => {
  const rows = ['fixed', 'partly', 'open', 'unclear'].map((state, index) => checked(`F-${index + 1}`, state));
  const { rows: kept, retired } = settle(rows, { unsettled: ['F-1', 'F-2', 'F-3', 'F-4'] });
  assert.deepEqual(kept.map(item => [item.id, item.check.state, item.check.code]), [['F-1', 'unclear', 'compare'], ['F-2', 'partly', undefined], ['F-3', 'open', undefined], ['F-4', 'unclear', undefined]]);
  assert.deepEqual(kept[0].check, { state: 'unclear', code: 'compare', said: 'fixed', reason: 'Why F-1 is fixed.', evidence: ['head:/a.js:2'] });
  assert.deepEqual(retired, []);
  // It stays on every such row, whatever was said of it: a later check of it alone at this commit compares nothing.
  assert.deepEqual(kept.map(item => item.unsettled), [true, true, true, true]);
  const later = settle([checked('F-1', 'fixed', {}, { unsettled: true }), checked('F-2', 'fixed')]);
  assert.deepEqual([later.rows.map(item => [item.id, item.check.state, item.check.code, item.unsettled]), later.retired.map(item => item.id)], [[['F-1', 'unclear', 'compare', true]], ['F-2']]);
  // One that a reviewer reported again is settled.
  for (const state of ['fixed', 'partly', 'open', 'unclear']) {
    const [found] = settle([checked('F-1', state, {}, { unsettled: true })], { again: { 'F-1': repeat('F-9') }, unsettled: ['F-1'] }).rows;
    assert.deepEqual([found.check.state, Object.hasOwn(found, 'unsettled')], [state === 'partly' ? 'partly' : 'open', false], state);
  }
});

test('whatever is answered, reported again or left unsettled, every reported finding is kept or on record as fixed, with its ID and level', () => {
  // A small fixed generator: the same rows on every run.
  let seed = 7;
  const pick = count => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % count; };
  for (let round = 0; round < 300; round++) {
    const rows = [], again = {}, unsettled = [], placed = [];
    for (let index = 1, count = 1 + pick(8); index <= count; index++) {
      const id = `F-${index}`, reported = rows.filter(item => item.status === 'REPORTED');
      if (reported.length && pick(4) === 0) { rows.push({ id, status: 'MERGED', mergedInto: reported[pick(reported.length)].id }); continue; }
      const state = ['fixed', 'partly', 'open', 'unclear'][pick(4)];
      rows.push(checked(id, state, {}, pick(2) ? { finding: { severity: ['high', 'medium', 'low'][pick(3)], location: '/a.js:7', summary: id }, inline: true } : {}));
      if (pick(3) === 0) again[id] = repeat(`F-${100 + index}`);
      if (pick(3) === 0) unsettled.push(id);
      if (pick(2)) placed.push(id);
    }
    const before = structuredClone(rows), { rows: kept, retired } = settle(rows, { again, unsettled, placed }), context = JSON.stringify({ round, before, again, unsettled });
    assert.deepEqual([...kept, ...retired].map(item => item.id).sort(), before.map(item => item.id).sort(), context);
    const left = new Set(retired.filter(item => item.reason === 'fixed').map(item => item.id));
    for (const item of before) {
      const now = kept.find(other => other.id === item.id);
      if (item.status === 'MERGED') { assert.equal(Boolean(now), !left.has(item.mergedInto), context); continue; }
      // Fixed is what the check calls fixed and nothing contradicts or leaves open.
      assert.equal(left.has(item.id), item.check.state === 'fixed' && !again[item.id] && !unsettled.includes(item.id), context);
      if (!now) continue;
      assert.deepEqual([now.status, now.finding.severity, now.check.state !== 'fixed'], ['REPORTED', item.finding.severity, true], context);
      // Only a new report moves an origin, and never that of a partly fixed finding.
      assert.equal(now.origin.review, again[item.id] && item.check.state !== 'partly' ? NEW.review : 'aaaaaaaa', context);
    }
  }
});

test('a file that the change list does not name is compared with what stands at its path in the other version, also where that is another file: a stated limit', async () => {
  const o = { '/a.js': lines('a', 'b', 'c') }, y = { '/a.js': lines('a', 'B', 'c') };
  // No list at all, and one that was cut short before this file.
  for (const changes of [[], [{ path: '/other.js', changeType: ['edit'] }]]) {
    const { state, evidence } = await verdict(['head:/a.js:1', 'head:/a.js:2', 'base:/a.js:2', 'base:/a.js:3'], { o, y, changes, complete: false });
    assert.deepEqual([state, evidence], ['fixed', ['head:/a.js:2', 'base:/a.js:2']], `what differs counts, and only that, with ${changes.length} file(s) listed`);
  }
  // /from.js was renamed onto the path of another file: without the list its unchanged lines count as changed.
  const onto = { o: { '/a.js': lines('gone'), '/from.js': lines('one', 'two') }, y: { '/a.js': lines('one', 'two') } };
  assert.deepEqual((await verdict(['head:/a.js:1-2'], { ...onto, changes: [], complete: false })).evidence, ['head:/a.js:1-2'], 'more than was changed');
});

test('the findings of one session have at most 60,000 characters of what it is told of them: one more is a second session', async () => {
  const sized = (id, line, size) => { const item = row(id, `/a.js:${line}`); item.finding.evidence = 'x'.repeat(size); return item; };
  const { payload } = await check({ rows: [sized('F-1', 1, 30000), sized('F-2', 2, 0)], ...REPO, answers: [answerOf(said('F-1', 'open'), said('F-2', 'open'))] });
  // An empty text is not told: its key, quotes and comma come with the first character.
  const [first, second] = payload.assignment.findings.map(told => JSON.stringify(told).length), room = 60000 - first - second - ',"evidence":""'.length;
  const sessions = size => checkTasks({ rows: [sized('F-1', 1, 30000), sized('F-2', 2, size)], origins: new Map([[O, { commit: O, base: BASE }]]) }, ROLE).map(task => task.rows.map(item => item.id).join(' '));
  assert.deepEqual(sessions(room), ['F-1 F-2'], 'exactly 60,000 characters');
  assert.deepEqual(sessions(room + 1), ['F-1', 'F-2'], '60,001 characters');
});

test('a session is not told what an earlier review left on a finding\'s row: its state, who reported it, how it was rated', async () => {
  const marks = { unsettled: true, alsoReported: [{ id: 'F-8', sessions: ['1/1 pass 2'], severity: 'low' }], ratedSeverity: 'medium', ratingReason: 'Rarely reached.', unchangedCode: O };
  const payloadOf = async more => (await check({ rows: [row('F-1', '/a.js:2', more)], ...REPO, answers: [answerOf(said('F-1', 'open'))] })).payload;
  const { assignment } = await payloadOf(marks);
  assert.deepEqual(assignment.findings, [{ id: 'F-1', location: 'base:/a.js:2', summary: 'Summary of F-1.', evidence: 'Evidence of F-1.', counterevidence: 'Counterevidence of F-1.', suggestion: 'Suggestion for F-1.' }], 'the finding is told with a mark of its row');
  assert.deepEqual(await payloadOf(marks), await payloadOf({}), 'the marks change what the session is given');
});

test('a session is not told what the reviewers of this run reported, also where their stages ended before it starts', async () => {
  const [task] = checkTasks({ rows: [row('F-1')], origins: new Map([[O, { commit: O, base: BASE, changes: [{ path: '/a.js', changeType: ['edit'] }], complete: true }]]) }, ROLE);
  const payloadOf = async stages => {
    let given;
    const runStage = async (run, role, payload) => { given = payload; return { checks: [] }; };
    const worker = checkRunner({ azure: {}, runStage, progress() {}, settings: { outputLanguage: 'en' } }, { id: 'run', active: true, stages }, { snapshot: { head: Y, base: NOW, files: [], changes: [] }, store: { pack: async value => value }, placed: new Set(), locate: async () => ({ ok: true }) });
    assert.equal((await worker(task)).error, undefined);
    return given;
  };
  const ended = { stage: 'reviewer-1', role: 'azpr-review-reviewer', status: 'COMPLETE', result: { status: 'COMPLETE', findings: [{ severity: 'high', location: 'head:/a.js:2', summary: 'Reported in this run.', evidence: 'Seen in this run.' }] } };
  const before = await payloadOf([]);
  assert.deepEqual(before.assignment.findingIds, ['F-1']);
  assert.deepEqual(await payloadOf([ended]), before, 'the session is given what this run reports');
});
