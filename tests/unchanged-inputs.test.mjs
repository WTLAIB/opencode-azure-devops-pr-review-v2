// What a model is given, what is posted to the PR and what a review saves, held to what an earlier release did with
// the same commands. The digests below were computed with this file on the source of the release that BASELINE names.
// A deliberate change to a prompt, a tool, a stage's input, a comment or a saved review changes them: say so where that
// change is recorded, and compute them again. `AZPR_TEXTS=<new directory> node --test tests/unchanged-inputs.test.mjs`
// writes what each digest is made of there, one file a name, and prints the digests: written once with the earlier
// source and once with this one, the two directories show what differs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROLES } from '../src/config.mjs';
import { createReviewStore } from '../src/store.mjs';
import { azureError } from './fake-azure.mjs';
import { CORRECTED, FIRST_LINE, SINCE_HEAD, defaultAnswer, finding, fixture, laterReviewers, ownFinding, partialAnswer, reviewId, savedReview } from './runtime-fixture.mjs';

const BASELINE = '0.8.0';
const DIGESTS = {
  agents: '5d40a0f72615a2f7', tools: '8e569f8e13933b60', initial: '9ecdbd8ef2e48899', dedupe: '1acbe3652c92ff2c',
  'comment-plan': 'b85846cdeb4a3c22', 'fix-check': '6291dd9ed14dffb6', requests: '6140eff74cfc6fe4', answers: 'b7f66cfbe764ac9d', posted: 'e6683242886df221',
  'review 1': '23fb9d6420158c33', 'review 2': 'bc41c5c3bcb6a2ea', 'review 3': '44e9cd1471e0558d', 'review 4': 'd9f7a85083e5bf8f',
};

/** What the rating alone is given: 0.10.0 changed it, so these are that release's. Nothing else of the chain changed with it. */
const RATING = { 'rating agents': 'c3cae80328816b11', rating: '68d859a9efb6940e', 'rating requests': 'b4cd0c211e335d2c', 'rating answers': '39c1d29434a38441' };

/** What a later release adds to a saved review, by its own words: taken out before the rest is compared. */
const ADDED = { since: ['round', 'roundAtLeast'], rating: ['basis'], final: ['listWhole', 'openComments'], row: ['unchangedCode', 'ratingReason'] };
function without(review) {
  const copy = structuredClone(review);
  for (const method of [copy.method, copy.final.method]) for (const part of ['since', 'rating']) for (const name of ADDED[part]) delete method[part]?.[name];
  for (const name of ADDED.final) delete copy.final[name];
  for (const row of copy.final.dispositions) for (const name of ADDED.row) delete row[name];
  return copy;
}

/**
 * Text of a run without what differs from run to run: the IDs of its runs, sessions, messages and grants, its
 * directories and the times. Runs get their numbers in the order of the commands.
 */
const plain = (text, f, runs) => runs.reduce((said, id, index) => said.replaceAll(id, `<run ${index + 1}>`), text.replaceAll(f.directory, '<directory>'))
  .replace(/\b(?:ses|msg|call|answer|step|notice)_\d+\b/g, '<id>').replace(/"azprGrant":"[0-9a-f-]{36}"/g, '"azprGrant":"<grant>"').replace(/\bdata-[A-Za-z0-9]{6}\b/g, '<data>').replace(/\b20\d\d-\d\d-\d\dT[\d:.]+Z\b/g, '<time>');

// What the rating says of each finding, in words that nothing else of the chain has.
const REASON = 'By what the code shows, said by the rating alone.';
// A file long enough for a finding far from the line that the pushes change.
const LAST = '/src/B.java:9', FAR = Array.from({ length: 11 }, (_, index) => `line ${index + 2} of B, which no push changes`);
const LATER_HEAD = 'f'.repeat(40);
const sourceOfB = first => [first, ...FAR, ''].join('\n');

/**
 * Runs a chain of commands on one PR, in one process, and gives as rows of text, by name, everything that must not
 * change: a review, its preview and its publication; a review made with `--since` after a push, with one earlier
 * finding fixed, one partly and one that cannot be told, and a new one on lines the push left alone; its preview
 * adjusted, and its publication; another `--since` without a push, while the PR's threads cannot be read; and one
 * after a second push, with its preview and publication, which takes over a person's adjustments.
 */
async function chain(t) {
  const state = {}, shown = [], requests = [], later = laterReviewers(state), rates = role => ROLES[role].format === 'rating';
  const first = { '/src/A.java': 'a changed first line', '/src/B.java': 'another first line' };
  const f = await fixture(t, { files: ['/src/A.java', '/src/B.java', '/src/C.java'],
    settings: settings => { settings.workflow.shardFiles = 2; },
    // Every request of a private session as it leaves AZPR's hook: what the host is given to send, and which tools it lists.
    prepared({ role, turn, frame: { system, messages, tools, model } }) { requests.push({ role, turn, model, system, messages, tools: Object.keys(tools) }); },
    // Each session asks every tool it is offered once, the same way: what the tools answer is part of what a model reads.
    async during({ session, role, turn, invoke }) {
      if (turn) return;
      const asked = [['azpr_read_diff', { path: '/src/B.java' }], ['azpr_read_file', { path: '/src/A.java', version: 'base' }], ['azpr_search_code', { query: 'second line' }],
        ['azpr_find_files', { pattern: '*.java' }], ['azpr_list_files', { path: '/src' }], ['azpr_pr_threads', {}]];
      for (const [tool, input] of asked.filter(([name]) => session.visibleTools.includes(name))) {
        const answer = await invoke(session, tool, input).catch(error => ({ refused: error.message }));
        shown.push({ role, tool, answer: answer.output ?? answer });
      }
    },
    answer(input) {
      const { role, packet } = input, format = ROLES[role].format, items = packet.assignment?.findings ?? [];
      // Both passes report the defect in C.java, so that the duplicate check has something to merge.
      if (format === 'dedupe' && !state.later) return { status: 'COMPLETE', merged: items.some(item => item.location.includes('C.java')) ? [{ id: items[1].id, into: items[0].id, reason: 'The same dropped guard.' }] : [], report: '' };
      if (format === 'rating') return { status: 'COMPLETE', ratings: packet.assignment.findingIds.map((id, index) => ({ id, severity: state.later ? 'medium' : ['high', 'medium', 'low'][index % 3], reason: REASON })), report: '' };
      if (format === 'initial' && !state.later && packet.assignment.files.includes('/src/C.java')) return { ...defaultAnswer(input), findings: [finding('F-1', '/src/C.java', 'medium', 'One defect that both passes report')] };
      // The second pass sees a defect that was there before, on lines far from those that the push changed.
      if (format === 'initial' && state.later === true && ROLES[role].slot === 1) {
        const answer = later(input);
        return { ...answer, findings: [...answer.findings, { ...finding('F-2', '/src/B.java', 'medium', 'A defect that nobody saw before'), location: `head:${LAST}` }] };
      }
      if (format === 'comment-plan' && state.later) {
        const plan = defaultAnswer(input), far = new Set(packet.findings.filter(item => item.location.endsWith(LAST)).map(item => item.id));
        return { ...plan, comments: plan.comments.map(comment => (far.has(comment.findingId) ? { ...comment, startLine: 9, endLine: 9, anchor: FAR[7] } : { ...comment, anchor: first[comment.path] ?? comment.anchor })) };
      }
      return later(input);
    } });
  f.azure.state.sources['/src/B.java'] = sourceOfB('fixture code');
  const url = f.azure.prUrl(), runs = [];
  const run = async (name, text) => runs.push(reviewId(await f.command(name, text)));
  await run('pr-review', url);
  await run('pr-comment', '');
  await run('pr-comment', '--publish');
  f.azure.push({ head: SINCE_HEAD, sources: { ...FIRST_LINE, '/src/B.java': sourceOfB('another first line') } });
  Object.assign(state, { later: true, checks: { 'F-1': CORRECTED, 'F-2': { state: 'partly', reason: 'One path is left.', remains: 'The timeout path.', evidence: true }, 'F-3': { state: 'unclear', reason: 'Its caller is not in this repository.' } } });
  await run('pr-review', `${url} --since the retries matter`);
  await run('pr-comment', '--exclude F-2 --severity F-3=high');
  await run('pr-comment', '--publish');
  f.azure.state.fail.threads = () => azureError(403, 'UnauthorizedRequestException', 'The threads cannot be read now.');
  await run('pr-review', `${url} --since`);
  delete f.azure.state.fail.threads;
  f.azure.push({ head: LATER_HEAD, sources: { '/src/A.java': 'a first line changed again\nsecond line of /src/A.java\n' } });
  first['/src/A.java'] = 'a first line changed again';
  Object.assign(state, { later: 'one', checks: { 'F-3': { state: 'unclear', reason: 'Its caller is not in this repository.' }, 'F-6': CORRECTED } });
  await run('pr-review', `${url} --since`);
  await run('pr-comment', '');
  await run('pr-comment', '--publish');
  const reviews = await Promise.all([0, 3, 6, 7].map(index => savedReview(f, runs[index])));
  const inputs = Object.groupBy(f.prompts(), call => ROLES[call.role].format), text = value => plain(typeof value === 'string' ? value : JSON.stringify(value), f, runs);
  const agents = [...f.agents.values()].filter(agent => agent.id.startsWith('azpr-')).map(({ id, system, permissions, model }) => ({ id, system, permissions, model }));
  const tools = (await f.registry.list()).filter(tool => tool.name.startsWith('azpr_')).map(({ name, description, input, options }) => ({ name, description, input, options }));
  // What the rating is given stands apart (RATING).
  const apart = (name, rows, role) => Object.fromEntries(Object.entries(Object.groupBy(rows, row => (rates(row[role]) ? `rating ${name}` : name))).map(([group, items]) => [group, items.map(text).sort()]));
  return { reviews, notices: f.notices, given: { ...apart('agents', agents, 'id'), tools: tools.map(text).sort(),
    ...Object.fromEntries(Object.entries(inputs).map(([format, calls]) => [format, calls.map(call => text(`${call.role}\n${call.text}`)).sort()])),
    ...apart('requests', requests, 'role'), ...apart('answers', shown, 'role'), posted: f.azure.callsTo('createThread').map(call => text(call.body)),
    ...Object.fromEntries(reviews.map((review, index) => [`review ${index + 1}`, [text(without(review))]])) } };
}

test(`what the models are given, what is posted and what a review saves is what ${BASELINE} gives, posts and saves, except what the rating is given`, async t => {
  const { given, reviews, notices } = await chain(t);
  const directory = process.env.AZPR_TEXTS;
  const digests = Object.fromEntries(Object.entries(given).map(([name, rows]) => [name, createHash('sha256').update(rows.join('\n')).digest('hex').slice(0, 16)]));
  if (directory) {
    await mkdir(directory, { recursive: true });
    for (const [name, rows] of Object.entries(given)) await writeFile(join(directory, `${name}.txt`), rows.map(row => row.replaceAll('\\n', '\n')).join('\n\n========\n\n'));
    console.log(JSON.stringify(digests, null, 2));
  }
  // The chain is what it is said to be: every kind of stage ran, the earlier findings met every state, a person's
  // adjustments went along, and comments were posted three times.
  assert.deepEqual(reviews.map(review => review.method.since?.findings), [undefined, { open: 0, partly: 1, unclear: 1, fixed: 1, new: 3 }, { open: 3, partly: 1, unclear: 1, fixed: 0, new: 0 }, { open: 3, partly: 0, unclear: 1, fixed: 1, new: 0 }]);
  const { agents, 'rating agents': raters, tools, ...rows } = Object.fromEntries(Object.entries(given).map(([name, texts]) => [name, texts.length]));
  assert.deepEqual(rows, { initial: 8, dedupe: 2, rating: 2, 'comment-plan': 2, 'fix-check': 4, requests: 16, 'rating requests': 2, answers: 92, 'rating answers': 10,
    posted: 9, 'review 1': 1, 'review 2': 1, 'review 3': 1, 'review 4': 1 });
  assert.deepEqual(digests, { ...DIGESTS, ...RATING });
  // And it holds what this release adds to a record, so that none of it can reach a model or the PR unseen.
  const facts = ({ method, final, snapshot }) => ({ round: method.since?.round, whole: final.listWhole, open: final.openComments?.threads?.map(({ findings }) => findings.join(' ')) ?? typeof final.openComments?.error,
    marked: final.dispositions.filter(row => row.unchangedCode === snapshot.head).map(row => row.id),
    reasons: final.dispositions.filter(row => row.ratingReason === REASON).map(row => row.id) });
  // F-5 has no reason any more in the last review: a push changed its line, and it stands there in the words of a new report.
  assert.deepEqual(reviews.map(facts), [{ round: undefined, whole: true, open: 'undefined', marked: [], reasons: ['F-2', 'F-3'] }, { round: 2, whole: true, open: ['F-1'], marked: ['F-7'], reasons: ['F-2', 'F-3', 'F-5', 'F-6'] },
    { round: 2, whole: true, open: 'string', marked: ['F-7'], reasons: ['F-2', 'F-3', 'F-5', 'F-6'] }, { round: 3, whole: true, open: ['F-1', 'F-6'], marked: ['F-7'], reasons: ['F-2', 'F-3'] }]);
  // Of the rating's reasons, the report of the review holds those, and nothing else holds any: no request, no
  // answer of a tool, no comment, no other notice (receipts, previews and progress) and no metadata of one.
  assert.deepEqual(Object.entries(given).filter(([, texts]) => texts.some(text => text.includes(REASON))).map(([name]) => name), []);
  assert.deepEqual([notices.filter(({ metadata }) => metadata).length > 0, notices.filter(({ metadata }) => JSON.stringify(metadata ?? {}).includes(REASON))], [true, []]);
  assert.deepEqual(notices.filter(({ text }) => text.includes(REASON)).map(({ text }) => [/^# AZPR ([a-f0-9]{8}) — COMPLETE\n/.exec(text)?.[1], text.split(REASON).length - 1]), reviews.map(review => [review.id, facts(review).reasons.length]));
});

test('what a review records of the files each pass reviewed and of the gaps each session named reaches no later stage of it and no comment', async t => {
  const files = ['/src/A.java', '/src/B.java'], GAP = 'The callers in the other module were not read';
  const given = [], kept = [];
  const options = {
    // Every request of a stage after the reviewers, as it leaves AZPR's hook.
    prepared({ role, frame: { system, messages } }) { if (ROLES[role].format !== 'initial') given.push({ format: ROLES[role].format, text: JSON.stringify([system, messages]) }); },
    // And what lies in the files whose pages a stage may read of the review it plans the comments of.
    async during({ role }) {
      if (!ROLES[role].comment) return;
      const data = join(f.stateDirectory, 'data');
      for (const entry of await readdir(data, { recursive: true, withFileTypes: true })) if (entry.isFile()) kept.push(await readFile(join(entry.parentPath ?? entry.path, entry.name), 'utf8'));
    },
    // The second pass names a gap, also after its follow-up turn, so that the record holds an entry for it.
    answer(input) {
      if (ROLES[input.role].format !== 'initial') return undefined;
      return ROLES[input.role].slot === 1 ? partialAnswer(input.packet, [ownFinding(input, files[1])], [GAP]) : undefined;
    },
  };
  let f = await fixture(t, { files, ...options });
  const id = reviewId(await f.command());
  await f.command('pr-comment', '');
  const { fileCoverage } = (await savedReview(f, id)).final;
  assert.deepEqual([fileCoverage.passes.map(pass => pass.files), fileCoverage.gaps.map(({ pass, files: assigned, gaps }) => [pass, assigned, gaps])], [[files, files], [[2, files, [GAP]]]]);
  const formats = () => [...new Set(given.map(request => request.format))].sort();
  assert.deepEqual(formats(), ['comment-plan', 'rating']);
  // Nothing says these words but the entry, and nothing the lists' own form but the lists.
  const words = [GAP, ...[...fileCoverage.passes, ...fileCoverage.gaps].map(entry => JSON.stringify(entry)), 'fileCoverage'];
  const holding = texts => words.filter(word => texts.some(text => text.includes(word) || text.includes(JSON.stringify(word).slice(1, -1))));
  assert.deepEqual(holding(given.map(request => request.text)), [], 'No later stage is given any of it.');

  // Then with a record that holds, there alone, what no other part of the review says.
  await f.cleanup();
  const MARK = 'only-in-the-record', store = await createReviewStore({ root: f.stateDirectory }), [review] = await store.load();
  for (const pass of review.final.fileCoverage.passes) pass.files.push(`/src/${MARK}.java`);
  review.final.fileCoverage.gaps.push({ pass: 1, session: `ses_${MARK}`, files: [`/src/${MARK}.java`], gaps: [`A gap ${MARK}`] });
  await store.save(review);
  given.length = 0; kept.length = 0;
  f = await fixture(t, { directory: f.directory, azure: f.azure, files, ...options });
  await f.command('pr-comment', '');
  await f.command('pr-comment', '--publish');
  assert.ok(JSON.stringify((await savedReview(f, id)).final.fileCoverage).includes(MARK), 'The comments were made of the review with that record.');
  const posted = f.azure.callsTo('createThread').map(call => JSON.stringify(call.body));
  assert.deepEqual([formats(), posted.length > 0, kept.length > 0], [['comment-plan'], true, true], 'Comments were planned and posted.');
  for (const [where, texts] of Object.entries({ 'request of a stage': given.map(request => request.text), 'file a stage may read': kept, 'request to Azure DevOps': f.azure.state.calls.map(call => JSON.stringify(call)),
    'preview or receipt': f.notices.map(notice => JSON.stringify(notice)) })) {
    assert.equal(texts.filter(text => text.includes(MARK)).length, 0, `No ${where} holds anything of the record's file lists or gaps.`);
  }
});
