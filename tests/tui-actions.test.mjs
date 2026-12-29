import test from 'node:test';
import assert from 'node:assert/strict';
import { actionRows, adjustCommand, againCommand, createActions, planCommand, publishCommand, resetCommand, savedAdjustments, stopCommand } from '../src/tui-actions.mjs';
import { againOf, nextOf, stopOf } from '../src/tui-model.mjs';
import { parseCommentRequest, parseReviewRequest } from '../src/output.mjs';

const REVIEW = 'bb6a8570', SESSION = 'ses_conversation0000000000001';
// The word for the review's comments as they were offered; every command hands it back.
const STATE = '0f1e2d3c4b5a', SEEN = `--seen ${STATE}`;
// What a preview offers, as the panel's model hands it on after checking it (`nextOf`).
const offer = (extra = {}, findings = [
  { id: 'F-1', severity: 'medium', summary: 'reserve can leave stock decremented' },
  { id: 'R-2', severity: 'high', summary: 'snapshot returns live state' },
  { id: 'F-3', severity: 'low', summary: 'ordering uses local time' }]) =>
  nextOf({ azpr: { next: { review: REVIEW, state: STATE, target: `review ${REVIEW} (/pr-review) of PR #4 in Project/Repository`, publish: true, adjust: true, posts: 4, findings, ...extra } } }, REVIEW);
// What a run under way offers, as the panel's model hands it on: the run its STARTED notice says can be stopped
// (`stopOf`), and the command that notice names.
const RUN = '36ed1562';
const running = (command = 'pr-review') => ({ stop: stopOf({ azpr: { next: { stop: RUN } } }, RUN), command });
// The next round of a review, as the panel's model hands it on (`againOf`): beside the steps of a preview, or alone,
// as after its comments were posted.
const PAGE = 'https://dev.azure.com/organization/Project/_git/Repository/pullrequest/4';
const round = (comments = '--preview', name = 'pr-review') => ({ again: againOf({ azpr: { next: { review: REVIEW, again: `/${name} ${PAGE} --since ${comments}` } } }, REVIEW) });
const afterPosting = (...given) => ({ review: REVIEW, target: `review ${REVIEW} (/pr-review) of PR #4 in Project/Repository`, findings: [], ...round(...given) });

/**
 * The actions with dialogs that answer from a list, in order; every dialog, toast and command is recorded.
 * `clear` gives the dialogs the host's way to close the one that is open, which a dialog's foot needs.
 */
function host(answers, { send, clear = false } = {}) {
  const shown = [], toasts = [], sent = [], log = { cleared: 0 };
  const queue = [...answers];
  const actions = createActions({
    dialog: { select: async options => {
      shown.push(options);
      if (!queue.length) throw new Error(`No answer was scripted for "${options.title}".`);
      const answer = queue.shift();
      return typeof answer === 'function' ? answer(options) : answer;
    }, ...(clear ? { clear() { log.cleared++; } } : {}) },
    toast: options => toasts.push(options),
    send: send ?? (async (sessionID, command) => { sent.push({ sessionID, ...command }); }),
  });
  return { actions, shown, toasts, sent, log, left: () => queue.length, titles: () => shown.map(item => item.title) };
}
const value = (options, title) => options.options.find(option => option.title.startsWith(title)).value;
/** What the server part makes of a command the panel sends: the same parser as for a typed one. */
const parsed = command => parseCommentRequest(command.text);

test('the panel lists what a notice offers, each with its key; the step the others lead to is marked', () => {
  assert.deepEqual(actionRows(undefined), []);
  assert.deepEqual(actionRows(offer()), [
    { id: 'publish', key: 'p', label: 'Post 4 comments…', primary: true },
    { id: 'adjust', key: 'a', label: 'Adjust findings…' }]);
  // Resetting is offered once there is something to reset.
  const adjusted = offer({}, [{ id: 'F-1', severity: 'low', original: 'medium', summary: 'a' }, { id: 'R-2', severity: 'high', excluded: true, summary: 'b' }]);
  assert.deepEqual(actionRows(adjusted).map(row => [row.id, row.key, row.label]), [['publish', 'p', 'Post 4 comments…'], ['adjust', 'a', 'Adjust findings…'], ['reset', 'u', 'Reset adjustments…']]);
  // A preview that is held, or whose every finding was left out, cannot be posted; one whose publication started is not adjusted.
  assert.deepEqual(actionRows(offer({ publish: false })).map(row => row.id), ['adjust']);
  assert.deepEqual(actionRows(offer({ adjust: false })).map(row => row.id), ['publish']);
  assert.deepEqual(actionRows(offer({ adjust: false }, [{ id: 'F-1', severity: 'low', original: 'high', summary: 'a' }])).map(row => row.id), ['publish'], 'Nothing is reset once publication started.');
  assert.deepEqual(actionRows(offer({}, [])).map(row => row.id), ['publish'], 'A review without findings has nothing to adjust.');
  assert.equal(actionRows(offer({ posts: 1 }))[0].label, 'Post 1 comment…');
  // A review without a preview yet: one is planned first, and the findings can be adjusted before it; nothing is posted unread.
  assert.deepEqual(actionRows(offer({ plan: true, publish: false, posts: 0 })), [
    { id: 'plan', key: 'c', label: 'Preview comments', primary: true },
    { id: 'adjust', key: 'a', label: 'Adjust findings…' }]);
  assert.deepEqual(actionRows(offer({ plan: true, publish: true })).map(row => row.id), ['plan', 'adjust'], 'Whatever a notice says.');
  // The next round comes last and is not marked: before it a person fixes and pushes. After posting it stands alone.
  assert.deepEqual(actionRows({ ...adjusted, ...round() }).map(row => [row.id, row.key]), [['publish', 'p'], ['adjust', 'a'], ['reset', 'u'], ['again', 'r']]);
  assert.deepEqual(actionRows({ ...offer({ plan: true, publish: false, posts: 0 }), ...round() }).map(row => row.id), ['plan', 'adjust', 'again']);
  assert.deepEqual(actionRows(afterPosting()), [{ id: 'again', key: 'r', label: 'Review new commits…' }]);
});

test('a label that ends in "…" asks before anything is sent, and one that does not is sent at once', async () => {
  const adjusted = offer({}, [{ id: 'F-1', severity: 'low', original: 'medium', summary: 'a' }, { id: 'R-2', severity: 'high', summary: 'b' }]);
  const unplanned = offer({ plan: true, publish: false, posts: 0 });
  const seen = [], atOnce = [];
  for (const [next, rows] of [[adjusted, actionRows(adjusted)], [unplanned, actionRows(unplanned).filter(row => row.id === 'plan')], [afterPosting(), actionRows(afterPosting())]]) {
    for (const row of rows) {
      // One answer is there for a dialog: leaving it.
      const h = host([undefined]);
      await h.actions.run(row.id, next, SESSION);
      assert.deepEqual([h.shown.length > 0, h.sent.length > 0], [row.label.endsWith('…'), !row.label.endsWith('…')], row.label);
      seen.push(row.id);
      if (!row.label.endsWith('…')) atOnce.push(row.id);
    }
  }
  assert.deepEqual(seen, ['publish', 'adjust', 'reset', 'plan', 'again']);
  assert.deepEqual(atOnce, ['plan'], 'Sent at once: only what posts, stops and loses nothing and starts no review.');
  // Stopping a run asks first as well, and its label says so.
  const stop = host([undefined]);
  await stop.actions.run('stop', running(), SESSION);
  assert.deepEqual([actionRows(running())[0].label.endsWith('…'), stop.shown.length, stop.sent], [true, 1, []]);
});

test('a command names its review and is made only of checked IDs and level names', () => {
  const next = offer();
  assert.deepEqual(publishCommand(next), { name: 'pr-comment', text: `${REVIEW} --publish ${SEEN}` });
  assert.deepEqual(resetCommand(next), { name: 'pr-comment', text: `${REVIEW} --reset ${SEEN}` });
  assert.deepEqual(parsed(publishCommand(next)), { reviewId: REVIEW, publish: true, show: false, seen: STATE });
  assert.deepEqual([planCommand(next), parsed(planCommand(next))], [{ name: 'pr-comment', text: `${REVIEW} ${SEEN}` }, { reviewId: REVIEW, publish: false, show: false, seen: STATE }]);
  assert.deepEqual(parsed(resetCommand(next)), { reviewId: REVIEW, publish: false, show: false, seen: STATE, adjust: { reset: true } });
  // Both lists in full, in the order of the findings: each list of /pr-comment replaces the saved one.
  const command = adjustCommand(next, { excluded: new Set(['F-3', 'F-1']), levels: new Map([['R-2', 'low']]) });
  assert.deepEqual(command, { name: 'pr-comment', text: `${REVIEW} --exclude F-1,F-3 --severity R-2=low ${SEEN}` });
  assert.deepEqual(parsed(command), { reviewId: REVIEW, publish: false, show: false, seen: STATE, adjust: { exclude: ['F-1', 'F-3'], severity: { 'R-2': 'low' } } });
  // An empty list is said as such; a finding that is left out has no level; a level that is the review's own is none.
  assert.equal(adjustCommand(next, { excluded: new Set(['R-2']), levels: new Map([['R-2', 'low'], ['F-1', 'medium']]) }).text, `${REVIEW} --exclude R-2 --severity none ${SEEN}`);
  assert.equal(adjustCommand(next, { excluded: new Set(), levels: new Map([['F-3', 'high']]) }).text, `${REVIEW} --exclude none --severity F-3=high ${SEEN}`);
  assert.equal(adjustCommand(next, { excluded: new Set(), levels: new Map() }), undefined, 'Nothing changed: nothing is sent.');
  assert.equal(adjustCommand(next, { excluded: new Set(), levels: new Map([['F-1', 'medium']]) }), undefined);
  // What a preview was planned with is where a person starts; undoing all of it is --reset.
  const adjusted = offer({}, [{ id: 'F-1', severity: 'low', original: 'medium', summary: 'a' }, { id: 'R-2', severity: 'high', excluded: true, summary: 'b' }, { id: 'F-3', severity: 'low', summary: 'c' }]);
  const saved = savedAdjustments(adjusted);
  assert.deepEqual([[...saved.excluded], [...saved.levels]], [['R-2'], [['F-1', 'low']]]);
  assert.equal(adjustCommand(adjusted, saved), undefined);
  assert.deepEqual(adjustCommand(adjusted, { excluded: new Set(), levels: new Map() }), resetCommand(adjusted));
  assert.equal(adjustCommand(adjusted, { excluded: new Set(['R-2']), levels: new Map() }).text, `${REVIEW} --exclude R-2 --severity none ${SEEN}`);
});

test('posting asks once more, with "no" first, and sends nothing unless a person says yes', async () => {
  const next = offer();
  const yes = host([options => value(options, 'Yes')]);
  await yes.actions.run('publish', next, SESSION);
  assert.deepEqual(yes.titles(), ['Post these comments on the pull request?']);
  assert.deepEqual(yes.shown[0].options.map(option => [option.title, option.value]), [['No, post nothing', 'keep'], ['Yes, post 4 comments', 'post']], 'A key pressed twice chooses the first row.');
  assert.equal(yes.shown[0].options[0].description, 'PR #4 in Repository', 'Which PR: the row shows no more.');
  assert.deepEqual(yes.sent, [{ sessionID: SESSION, name: 'pr-comment', text: `${REVIEW} --publish ${SEEN}` }]);
  for (const answer of ['keep', undefined]) {
    const no = host([answer]);
    await no.actions.run('publish', next, SESSION);
    assert.deepEqual(no.sent, [], String(answer));
  }
  // A preview that cannot be posted has no such row, and asking for it does nothing.
  const held = host([]);
  await held.actions.run('publish', offer({ publish: false }), SESSION);
  assert.deepEqual([held.shown, held.sent], [[], []]);
});

test('findings are adjusted in a list: each pick says what happens to one, and its last row applies them all', async () => {
  const next = offer();
  const h = host(['F-1', options => value(options, 'Leave it out'), 'R-2', 'low', 'F-3', 'low', options => value(options, 'Apply')]);
  await h.actions.run('adjust', next, SESSION);
  assert.deepEqual(h.titles(), ['Adjust the findings before posting', 'F-1: how is it published?', 'Adjust the findings before posting', 'R-2: how is it published?',
    'Adjust the findings before posting', 'F-3: how is it published?', 'Adjust the findings before posting']);
  // The list: every finding with how it is published now and, once something differs, what applying would do,
  // after them: where the list was read to.
  const [first, , second, , , , last] = h.shown;
  assert.deepEqual(first.options.map(option => [option.title, option.footer]), [['F-1 — reserve can leave stock decremented', 'medium'],
    ['R-2 — snapshot returns live state', 'high'], ['F-3 — ordering uses local time', 'low']], 'Nothing to apply yet: Escape leaves the list.');
  assert.deepEqual([second.current, second.options.at(-1).title, second.options.at(-1).description, second.options[0].footer],
    ['F-1', 'Apply, and plan the preview again', 'F-1 left out', 'left out'], 'The list comes back on the finding that was changed.');
  // The list is searched by its own `search`, which the host draws flat, with a row's category in place of its
  // footer: no row carries a category, so that its level stays in view.
  assert.deepEqual(h.shown.filter((dialog, index) => index % 2 === 0).flatMap(dialog => dialog.options).filter(option => 'category' in option), []);
  assert.deepEqual([last.options.at(-1).description, last.options.slice(0, -1).map(option => option.footer)], ['F-1 left out, R-2 as low', ['left out', 'low (was high)', 'low']],
    'A level that is the review\'s own is no change.');
  assert.deepEqual(h.shown.filter(dialog => 'actions' in dialog), [], 'A host that cannot close a dialog gets no action at its foot.');
  // One finding: its levels, the review's own marked, then leaving it out; the dialog starts on what holds now.
  assert.deepEqual(h.shown[1].options.map(option => [option.title, option.description]), [['As high', undefined], ['As medium', 'The level the review gave it'], ['As low', undefined], ['Leave it out', 'Not posted, and named in no comment']]);
  assert.equal(h.shown[1].current, 'medium');
  assert.deepEqual(h.sent, [{ sessionID: SESSION, name: 'pr-comment', text: `${REVIEW} --exclude F-1 --severity R-2=low ${SEEN}` }]);
  assert.equal(h.left(), 0);
});

test('leaving the list, or a finding, sends nothing; a finding that was left out can be published after all', async () => {
  for (const answers of [[undefined], ['F-1', undefined, undefined], ['F-1', 'low', undefined]]) {
    const h = host(answers);
    await h.actions.run('adjust', offer(), SESSION);
    assert.deepEqual([h.sent, h.left()], [[], 0]);
  }
  const adjusted = offer({}, [{ id: 'F-1', severity: 'medium', excluded: true, summary: 'a' }, { id: 'R-2', severity: 'low', original: 'high', summary: 'b' }]);
  const h = host(['F-1', 'high', 'R-2', 'high', options => value(options, 'Apply')]);
  await h.actions.run('adjust', adjusted, SESSION);
  assert.equal(h.shown[1].current, h.shown[1].options.at(-1).value, 'A finding that is left out starts on that row.');
  assert.equal(h.shown.at(-1).options.at(-1).description, 'F-1 published as high, R-2 as high');
  assert.deepEqual(h.sent, [{ sessionID: SESSION, name: 'pr-comment', text: `${REVIEW} --exclude none --severity F-1=high ${SEEN}` }]);
  // Everything back as the review had it: that is --reset, and applying the list was the question.
  const back = host(['F-1', 'medium', 'R-2', 'high', options => value(options, 'Apply')]);
  await back.actions.run('adjust', adjusted, SESSION);
  assert.deepEqual(back.sent.map(command => command.text), [`${REVIEW} --reset ${SEEN}`]);
  // Previewing the comments of a review asks nothing either: a model plans them and nothing is posted.
  const plan = host([options => value(options, 'Apply')]);
  const unplanned = offer({ plan: true, publish: false, posts: 0 });
  await plan.actions.run('plan', unplanned, SESSION);
  assert.deepEqual([plan.shown.length, plan.sent.map(command => command.text)], [0, [`${REVIEW} ${SEEN}`]]);
  await plan.actions.run('publish', unplanned, SESSION);
  assert.equal(plan.sent.length, 1, 'Nothing is posted before a preview.');
  // Adjusted before the first preview, the row that applies it says so.
  const early = host(['F-1', 'low', options => value(options, 'Apply')]);
  await early.actions.run('adjust', unplanned, SESSION);
  assert.equal(early.shown.at(-1).options.at(-1).title, 'Apply, and plan the preview');
  assert.deepEqual(early.sent.map(command => command.text), [`${REVIEW} --exclude none --severity F-1=low ${SEEN}`]);
});

test('resetting asks first, with "no" first, says what would be lost, and sends nothing unless a person says yes', async () => {
  const levels = [{ id: 'F-1', severity: 'low', original: 'medium', summary: 'a' }, { id: 'F-3', severity: 'high', original: 'low', summary: 'c' }];
  const out = [{ id: 'R-2', severity: 'high', excluded: true, summary: 'b' }];
  const kept = { id: 'F-4', severity: 'low', summary: 'd' };
  const adjusted = offer({}, [...levels, ...out, kept]);
  const yes = host([options => value(options, 'Yes')]);
  await yes.actions.run('reset', adjusted, SESSION);
  assert.deepEqual(yes.titles(), ['Reset 3 adjustments?']);
  assert.deepEqual(yes.shown[0].options.map(option => [option.title, option.value, option.description]),
    [['No, keep them', 'keep', '1 left out, 2 levels changed'], ['Yes, reset them', 'reset', 'Then the preview is planned again']], 'With nothing typed Enter takes the first row: the adjustments stay.');
  assert.deepEqual([yes.sent, yes.toasts], [[{ sessionID: SESSION, name: 'pr-comment', text: `${REVIEW} --reset ${SEEN}` }], []]);
  for (const answer of ['keep', undefined, 'post', 'stop', 'again']) {
    const no = host([answer]);
    await no.actions.run('reset', adjusted, SESSION);
    assert.deepEqual([no.shown.length, no.sent, no.toasts], [1, [], []], String(answer));
  }
  // What the rows say: only what there is; and a review that has no preview yet gets its first one. The host draws a
  // row in one line of 52 cells and cuts what does not fit, also for a review of very many findings; in a small
  // terminal it cuts more of it, or shows no row at all, so the title says how many adjustments would go.
  const many = Array.from({ length: 200 }, (_, index) => ({ id: `F-${index + 1}`, severity: 'high', summary: '', ...(index % 2 ? { original: 'low' } : { excluded: true }) }));
  for (const [findings, extra, title, rows] of [[[...levels, kept], {}, 'Reset 2 adjustments?', ['2 levels changed', 'Then the preview is planned again']],
    [[levels[0]], {}, 'Reset 1 adjustment?', ['1 level changed', 'Then the preview is planned again']],
    [[...out, kept], { plan: true, publish: false, posts: 0 }, 'Reset 1 adjustment?', ['1 left out', 'Then a preview is planned']],
    [many, {}, 'Reset 200 adjustments?', ['100 left out, 100 levels changed', 'Then the preview is planned again']]]) {
    const asked = host(['keep']);
    await asked.actions.run('reset', offer(extra, findings), SESSION);
    assert.deepEqual([asked.titles(), asked.sent], [[title], []]);
    assert.deepEqual(asked.shown[0].options.map(option => option.description), rows);
    // Whatever the review and whether it has a preview: "yes" sends that review's reset, once.
    const answered = host([options => value(options, 'Yes')]);
    await answered.actions.run('reset', offer(extra, findings), SESSION);
    assert.deepEqual(answered.sent, [{ sessionID: SESSION, name: 'pr-comment', text: `${REVIEW} --reset ${SEEN}` }]);
    assert.deepEqual(asked.shown[0].options.filter(option => `${option.title} ${option.description}`.length > 52), [], 'A row is cut.');
  }
  // The key pressed once more leaves no row, so the return key takes none; typing the answer finds it.
  const typed = host(['keep']);
  await typed.actions.run('reset', adjusted, SESSION);
  const titles = query => typed.shown[0].search(query, typed.shown[0].options).map(option => option.title);
  assert.deepEqual([titles(''), titles('u'), titles('uu'), titles('s'), titles('y'), titles('n')], [['No, keep them', 'Yes, reset them'], [], [], [], ['Yes, reset them'], ['No, keep them']]);
  // The preview was planned again, or a run started, while the question was open: nothing is sent, and that is said.
  let offered = true;
  const changed = host([options => { offered = false; return value(options, 'Yes'); }]);
  await changed.actions.run('reset', adjusted, SESSION, () => offered);
  assert.deepEqual([changed.sent, changed.toasts.map(toast => [toast.variant, toast.message])], [[], [['warning', 'Nothing was sent: what the panel showed has changed since. Read it again, then pick.']]]);
  // A question the host cannot show clears nothing, and unloaded while it was open nothing is sent or said.
  const broken = host([() => { throw new Error('no dialog'); }]);
  await broken.actions.run('reset', adjusted, SESSION);
  assert.deepEqual([broken.sent, broken.toasts.map(toast => toast.message)], [[], ['That could not be done here. Type the command in the conversation instead.']]);
  const unloaded = host([options => { unloaded.actions.stop(); return value(options, 'Yes'); }]);
  await unloaded.actions.run('reset', adjusted, SESSION);
  assert.deepEqual([unloaded.sent, unloaded.toasts], [[], []]);
});

test('the adjustments are applied from the foot of the list, which stays in view: with its key or a click', async () => {
  // As OpenCode shows it: an action at a dialog's foot does not close the dialog, so the action closes it, and
  // the dialog then answers nothing.
  const trigger = options => { options.actions[0].onTrigger(); return undefined; };
  const h = host(['R-2', options => value(options, 'Leave it out'), trigger], { clear: true });
  await h.actions.run('adjust', offer(), SESSION);
  const [first, last] = h.shown.filter(dialog => dialog.title === 'Adjust the findings before posting');
  assert.equal('actions' in first, false, 'Nothing to apply yet.');
  assert.deepEqual(last.actions.map(({ onTrigger, ...action }) => action), [{ bind: 'ctrl+s', title: 'apply', side: 'right', selection: 'none' }]);
  assert.equal(last.options.at(-1).title, 'Apply, and plan the preview again', 'The row is there as well.');
  assert.deepEqual([h.sent, h.log.cleared, h.left()], [[{ sessionID: SESSION, name: 'pr-comment', text: `${REVIEW} --exclude R-2 --severity none ${SEEN}` }], 1, 0]);
  // A dialog that never answers once it was closed changes nothing: the foot's answer is the one that counts.
  const silent = host(['R-2', 'low', options => { options.actions[0].onTrigger(); return new Promise(() => {}); }], { clear: true });
  await silent.actions.run('adjust', offer(), SESSION);
  assert.deepEqual(silent.sent.map(command => command.text), [`${REVIEW} --exclude none --severity R-2=low ${SEEN}`]);
  // The row still applies where the foot is there, and leaving the list still sends nothing.
  const row = host(['F-3', 'high', options => value(options, 'Apply')], { clear: true });
  await row.actions.run('adjust', offer(), SESSION);
  assert.deepEqual([row.sent.map(command => command.text), row.log.cleared], [[`${REVIEW} --exclude none --severity F-3=high ${SEEN}`], 0]);
  const left = host(['F-3', 'high', undefined], { clear: true });
  await left.actions.run('adjust', offer(), SESSION);
  assert.deepEqual([left.sent, left.log.cleared], [[], 0]);
  // The foot acts once, and only while its list is the dialog that is open: `clear` closes whatever dialog is
  // open at that moment, which later is another one.
  let foot;
  const twice = host(['F-3', 'high', options => { foot = options.actions[0].onTrigger; foot(); foot(); }], { clear: true });
  await twice.actions.run('adjust', offer(), SESSION);
  foot();
  assert.deepEqual([twice.sent.length, twice.log.cleared], [1, 1]);
  const gone = host(['F-3', 'high', options => { foot = options.actions[0].onTrigger; return undefined; }], { clear: true });
  await gone.actions.run('adjust', offer(), SESSION);
  foot();
  await Promise.resolve();
  assert.deepEqual([gone.sent, gone.log.cleared], [[], 0], 'The list was left: its foot does nothing any more.');
  const picked = host(['F-3', 'high', options => { foot = options.actions[0].onTrigger; return 'R-2'; }, () => { foot(); return 'low'; }, undefined], { clear: true });
  await picked.actions.run('adjust', offer(), SESSION);
  assert.deepEqual([picked.sent, picked.log.cleared], [[], 0], 'Another dialog is open by then: the dialog of one finding.');
});

test('an answer for what the panel no longer offers sends nothing, and says so', async () => {
  const CHANGED = 'Nothing was sent: what the panel showed has changed since. Read it again, then pick.';
  // The preview was planned again, another session came on screen or the panel was closed while the question was open.
  let offered = true;
  const post = host([options => { offered = false; return value(options, 'Yes'); }]);
  await post.actions.run('publish', offer(), SESSION, () => offered);
  assert.deepEqual([post.sent, post.toasts.map(toast => [toast.variant, toast.message])], [[], [['warning', CHANGED]]]);
  // While the list of findings is open: the finding that was picked is not asked about, the action has ended
  // (another one can run), and nothing is applied.
  offered = true;
  const open = host([() => { offered = false; return 'F-1'; }, 'high', options => value(options, 'Apply')]);
  await open.actions.run('adjust', offer(), SESSION, () => offered);
  assert.deepEqual([open.titles(), open.sent, open.left(), open.toasts.map(toast => toast.message)],
    [['Adjust the findings before posting'], [], 2, [CHANGED]]);
  // While the question about one finding is open: the list is not shown again, and nothing is applied.
  offered = true;
  const list = host(['F-1', () => { offered = false; return 'high'; }, options => value(options, 'Apply')]);
  await list.actions.run('adjust', offer(), SESSION, () => offered);
  assert.deepEqual([list.sent, list.left(), list.toasts.map(toast => toast.message)], [[], 1, [CHANGED]]);
  // Right before it is sent, also from the foot of the list.
  offered = true;
  const foot = host(['F-1', 'high', options => { offered = false; options.actions[0].onTrigger(); }], { clear: true });
  await foot.actions.run('adjust', offer(), SESSION, () => offered);
  assert.deepEqual([foot.sent, foot.toasts.map(toast => toast.message)], [[], [CHANGED]]);
  // What asks nothing is checked as well: a key can be pressed in the moment the offer goes.
  const gone = host([]);
  await gone.actions.run('plan', offer({ plan: true, publish: false, posts: 0 }), SESSION, () => false);
  assert.deepEqual([gone.sent, gone.toasts.map(toast => toast.message)], [[], [CHANGED]]);
  // After the part was unloaded nothing is said either.
  const unloaded = host([options => { unloaded.actions.stop(); return value(options, 'Yes'); }]);
  await unloaded.actions.run('publish', offer(), SESSION, () => false);
  assert.deepEqual([unloaded.sent, unloaded.toasts], [[], []]);
});

test('a command that was refused or did not get there is said with its reason; one action runs at a time', async () => {
  // As the host says it for a typed command: the server part's own words, on one line and no longer than a toast holds.
  const refused = host([options => value(options, 'Yes')], { send: async () => { throw new Error('[AZPR] A review/comment command is already running\nfor this conversation or PR.'); } });
  await refused.actions.run('publish', offer(), SESSION);
  assert.deepEqual(refused.toasts.map(toast => [toast.variant, toast.message]), [['error', '/pr-comment was not started: [AZPR] A review/comment command is already running for this conversation or PR.']]);
  const long = host([], { send: async () => { throw new Error('x'.repeat(2000)); } });
  await long.actions.run('plan', offer({ plan: true, publish: false, posts: 0 }), SESSION);
  assert.equal(long.toasts[0].message.length, '/pr-comment was not started: '.length + 300);
  const silent = host([], { send: async () => { throw undefined; } });
  await silent.actions.run('plan', offer({ plan: true, publish: false, posts: 0 }), SESSION);
  assert.equal(silent.toasts[0].message, '/pr-comment was not started.');
  // A dialog the host cannot show: nothing was sent.
  const broken = host([() => { throw new Error('no dialog'); }]);
  await broken.actions.run('publish', offer(), SESSION);
  assert.deepEqual([broken.sent, broken.toasts.map(toast => toast.message)], [[], ['That could not be done here. Type the command in the conversation instead.']]);
  // While one is open, another is not started: a row clicked twice asks once.
  let release;
  const waiting = host([() => new Promise(resolve => { release = resolve; })]);
  const open = waiting.actions.run('publish', offer(), SESSION);
  await Promise.resolve();
  await waiting.actions.run('adjust', offer(), SESSION);
  await waiting.actions.run('publish', offer(), SESSION);
  assert.equal(waiting.shown.length, 1);
  release('keep');
  await open;
  assert.deepEqual(waiting.sent, []);
  // What is not offered, or has no session to go to, is not done.
  const none = host([]);
  await none.actions.run('reset', offer(), SESSION);
  await none.actions.run('publish', offer(), undefined);
  await none.actions.run('delete', offer(), SESSION);
  await none.actions.run('publish', undefined, SESSION);
  assert.deepEqual([none.shown, none.sent], [[], []]);
});

test('after the terminal part was unloaded nothing is asked or sent, whatever answer arrives', async () => {
  let release;
  const h = host([() => new Promise(resolve => { release = resolve; })]);
  const open = h.actions.run('publish', offer(), SESSION);
  await Promise.resolve();
  h.actions.stop();
  release('post');
  await open;
  assert.deepEqual([h.sent, h.toasts], [[], []], 'The answer came after the part was unloaded.');
  // A step that is picked afterwards: neither one that asks first nor the one that is sent at once.
  await h.actions.run('reset', offer({}, [{ id: 'F-1', severity: 'low', original: 'high', summary: 'a' }]), SESSION);
  await h.actions.run('plan', offer({ plan: true, publish: false, posts: 0 }), SESSION);
  assert.deepEqual([h.shown.length, h.sent, h.toasts], [1, [], []]);
  // An adjustment that is open ends at its next step.
  const list = host(['F-1', () => { list.actions.stop(); return 'low'; }, options => value(options, 'Apply')]);
  await list.actions.run('adjust', offer(), SESSION);
  assert.deepEqual([list.sent, list.left()], [[], 1]);
});

test('a run under way offers one step: stopping it, asked first with "no" first, as /pr-stop with the run\'s ID', async () => {
  const next = running();
  assert.equal(next.stop, RUN);
  assert.deepEqual(actionRows(next), [{ id: 'stop', key: 's', label: 'Stop this run…' }], 'Alone in the row, and not the step anything leads to.');
  assert.deepEqual(stopCommand(next), { name: 'pr-stop', text: RUN }, 'The command names its run and nothing else: it stops no other one.');
  const yes = host([options => value(options, 'Yes')]);
  await yes.actions.run('stop', next, SESSION);
  assert.deepEqual(yes.titles(), ['Stop this run?']);
  assert.deepEqual(yes.shown[0].options.map(option => [option.title, option.value, option.description]),
    [['No, let it run', 'keep', `AZPR ${RUN} (/pr-review)`], ['Yes, stop it', 'stop', 'Sent requests may still be billed']], 'A key pressed twice chooses the first row: the run goes on.');
  assert.deepEqual(yes.sent, [{ sessionID: SESSION, name: 'pr-stop', text: RUN }]);
  assert.deepEqual(yes.toasts, []);
  for (const answer of ['keep', undefined]) {
    const no = host([answer]);
    await no.actions.run('stop', next, SESSION);
    assert.deepEqual([no.sent, no.toasts], [[], []], String(answer));
  }
  // Which run it is, in the runtime's words; a STARTED notice whose command the panel does not know names only the run.
  const comment = host(['keep']);
  await comment.actions.run('stop', running('pr-comment'), SESSION);
  assert.equal(comment.shown[0].options[0].description, `AZPR ${RUN} (/pr-comment)`);
  const unnamed = host(['keep']);
  await unnamed.actions.run('stop', running(''), SESSION);
  assert.equal(unnamed.shown[0].options[0].description, `AZPR ${RUN}`);
  // A run under way offers nothing else, and a review or a preview does not offer stopping.
  const other = host([]);
  for (const id of ['plan', 'publish', 'adjust', 'reset']) await other.actions.run(id, next, SESSION);
  await other.actions.run('stop', offer(), SESSION);
  await other.actions.run('stop', offer({ plan: true, publish: false, posts: 0 }), SESSION);
  assert.deepEqual([other.shown, other.sent], [[], []]);
});

test('a run that ended while the question was open is not stopped, and a stop that was refused is said', async () => {
  const CHANGED = 'Nothing was sent: what the panel showed has changed since. Read it again, then pick.';
  // The run's receipt arrived, another run started, or the panel was closed, while the question was open.
  let offered = true;
  const ended = host([options => { offered = false; return value(options, 'Yes'); }]);
  await ended.actions.run('stop', running(), SESSION, () => offered);
  assert.deepEqual([ended.sent, ended.toasts.map(toast => [toast.variant, toast.message])], [[], [['warning', CHANGED]]]);
  // The server part refused it, as for a session that is being deleted: its own words, on one line.
  const refused = host([options => value(options, 'Yes')], { send: async () => { throw new Error('[AZPR] This reviewer session is being deleted:\nits run has ended.'); } });
  await refused.actions.run('stop', running(), SESSION);
  assert.deepEqual(refused.toasts.map(toast => [toast.variant, toast.message]), [['error', '/pr-stop was not started: [AZPR] This reviewer session is being deleted: its run has ended.']]);
  // One action at a time: while the question is open, another pick asks nothing.
  const waiting = host([() => new Promise(() => {})]);
  void waiting.actions.run('stop', running(), SESSION);
  await Promise.resolve();
  await waiting.actions.run('stop', running(), SESSION);
  assert.equal(waiting.shown.length, 1);
});

// The host draws a row in one line and cuts what does not fit: 52 cells of its dialog show, less only in a terminal
// narrower than the dialog. The list of findings is not counted: its rows are a review's own text.
const ROW = 52, cells = option => `${option.title} ${option.description ?? ''}`.trim().length;
test('no row of a question is cut', async () => {
  // The project's name can be of any length; the repository's is what tells the PR apart.
  const target = 'review a1b2c3d4 (/pr-review) of PR #12345 in Business Applications Team (Europe)/web-shop-frontend';
  const adjusted = { ...offer(), target, posts: 200, findings: offer().findings.map(finding => ({ ...finding, excluded: true })) };
  for (const [step, next, answers] of [['publish', adjusted, ['keep']], ['reset', adjusted, ['keep']], ['stop', running(), ['keep']], ['adjust', adjusted, [options => options.options[0].value, undefined, undefined]],
    ...['--preview', '--no-comment', '--publish'].map(comments => ['again', afterPosting(comments), ['keep']])]) {
    const asked = host(answers);
    await asked.actions.run(step, next, SESSION);
    assert.ok(asked.shown.length, step);
    for (const question of asked.shown.filter(question => !/^Adjust the findings/.test(question.title))) assert.deepEqual(question.options.filter(option => cells(option) > ROW).map(option => [cells(option), option.title, option.description]), [], `${step}: a row is cut.`);
  }
});

test('the next round is asked about first, with its PR, "no" first and what becomes of the comments said, and is sent as the runtime wrote it', async () => {
  // The title, and what a row says beside it, in grey: that the comments are POSTED stands in the title.
  const AFTER = { '--preview': ['Yes, review it', 'Comments are previewed, not posted'], '--no-comment': ['Yes, review it', 'No comments are prepared or posted'], '--publish': ['Yes, review it and POST its comments', 'without asking'] };
  for (const name of ['pr-review', 'pr-deep', 'pr-quick']) for (const [comments, said] of Object.entries(AFTER)) {
    const next = afterPosting(comments, name);
    const yes = host([options => value(options, 'Yes')]);
    await yes.actions.run('again', next, SESSION);
    assert.deepEqual(yes.titles(), ['Review what was pushed to PR #4?']);
    assert.deepEqual(yes.shown[0].options.map(option => [option.value, option.title, option.description]),
      [['keep', 'No, not now', 'If your fixes are not pushed yet'], ['again', ...said]], 'A key pressed twice chooses the first row.');
    assert.deepEqual(yes.sent, [{ sessionID: SESSION, name, text: `${PAGE} --since ${comments}` }]);
    assert.deepEqual([againCommand(next), yes.toasts], [{ name, text: `${PAGE} --since ${comments}` }, []]);
    // What the server part reads in it: this PR, only what changed, and that comment mode, whatever the setting is.
    const request = parseReviewRequest(yes.sent[0].text);
    assert.deepEqual([request.prUrl, request.since, request.afterReview, request.userContext], [PAGE, true, { '--preview': 'preview', '--no-comment': 'none', '--publish': 'publish' }[comments], '']);
  }
  for (const answer of ['keep', undefined, 'post', 'stop']) {
    const no = host([answer]);
    await no.actions.run('again', afterPosting(), SESSION);
    assert.deepEqual([no.sent, no.toasts], [[], []], String(answer));
  }
  // The key pressed once more leaves no row, so the return key takes none; typing the answer finds it.
  const asked = host(['keep']);
  await asked.actions.run('again', afterPosting(), SESSION);
  const titles = query => asked.shown[0].search(query, asked.shown[0].options).map(option => option.title);
  assert.deepEqual([titles(''), titles('r'), titles('rr'), titles('y'), titles('n')], [['No, not now', 'Yes, review it'], [], [], ['Yes, review it'], ['No, not now']]);

  // While the question was open another review ran, the panel changed or was closed: nothing is sent, and that is said.
  let offered = true;
  const changed = host([options => { offered = false; return value(options, 'Yes'); }]);
  await changed.actions.run('again', afterPosting(), SESSION, () => offered);
  assert.deepEqual([changed.sent, changed.toasts.map(toast => [toast.variant, toast.message])], [[], [['warning', 'Nothing was sent: what the panel showed has changed since. Read it again, then pick.']]]);
  // The server part refused it: its own words, under the name of the command that was sent.
  const refused = host([options => value(options, 'Yes')], { send: async () => { throw new Error('[AZPR] /pr-deep is off:\nno reviewers are set.'); } });
  await refused.actions.run('again', afterPosting('--preview', 'pr-deep'), SESSION);
  assert.deepEqual(refused.toasts.map(toast => [toast.variant, toast.message]), [['error', '/pr-deep was not started: [AZPR] /pr-deep is off: no reviewers are set.']]);
  // Unloaded while the question was open: nothing is sent or said.
  const unloaded = host([options => { unloaded.actions.stop(); return value(options, 'Yes'); }]);
  await unloaded.actions.run('again', afterPosting(), SESSION);
  assert.deepEqual([unloaded.sent, unloaded.toasts], [[], []]);
  // Not offered: not done. And offered alone, no step of a preview is.
  const none = host([]);
  await none.actions.run('again', offer(), SESSION);
  await none.actions.run('again', running(), SESSION);
  for (const id of ['plan', 'publish', 'adjust', 'reset', 'stop']) await none.actions.run(id, afterPosting(), SESSION);
  assert.deepEqual([none.shown, none.sent], [[], []]);
});

test('what is typed into a question answers by the beginning of a row: a step\'s key pressed once more leaves no row to take', async () => {
  // The host's search finds a letter anywhere in a title and lists the best match first; "s" is in "Yes, stop it"
  // and not in "No, let it run". The key that opened the question, pressed again, is typed into it.
  const titles = (dialog, query) => dialog.search(query, dialog.options).map(option => option.title);
  const stop = host(['keep']);
  await stop.actions.run('stop', running(), SESSION);
  const asked = stop.shown[0];
  assert.deepEqual(titles(asked, ''), ['No, let it run', 'Yes, stop it'], 'Nothing typed: every row, the one that keeps the run first.');
  for (const stray of ['s', 'ss', 'sss', 't', 'o', 'e', 'x', '  s  ']) assert.deepEqual(titles(asked, stray), [], JSON.stringify(stray));
  assert.deepEqual([titles(asked, 'y'), titles(asked, 'YES'), titles(asked, 'yes, stop'), titles(asked, ' y ')], [['Yes, stop it'], ['Yes, stop it'], ['Yes, stop it'], ['Yes, stop it']], 'Typing the answer finds it.');
  assert.deepEqual([titles(asked, 'n'), titles(asked, 'No, let')], [['No, let it run'], ['No, let it run']]);
  assert.deepEqual(titles(asked, undefined), ['No, let it run', 'Yes, stop it']);
  assert.ok(asked.search('', asked.options).every((option, index) => option === asked.options[index]), 'The rows themselves, in the order they are listed.');
  // The same for posting, whose key is in both rows: neither is found by it.
  const post = host(['keep']);
  await post.actions.run('publish', offer(), SESSION);
  const posting = post.shown[0];
  assert.deepEqual(titles(posting, ''), ['No, post nothing', 'Yes, post 4 comments']);
  for (const stray of ['p', 'pp', 'o', 's']) assert.deepEqual(titles(posting, stray), [], stray);
  assert.deepEqual([titles(posting, 'y'), titles(posting, 'n')], [['Yes, post 4 comments'], ['No, post nothing']]);
  // A finding's levels are searched as the host searches; the list of findings has a search of its own (below).
  const list = host(['F-1', undefined, undefined]);
  await list.actions.run('adjust', offer(), SESSION);
  assert.equal(typeof list.shown[0].search, 'function');
  assert.equal('search' in list.shown[1], false);
});

test('what is typed into the list of findings: an ID finds that finding alone, words find the rows that hold them, in the order they are listed', async () => {
  // Twelve findings: the host's own search listed F-11, F-10, F-12, F-1 for "F-1", F-11 selected, and Enter took it.
  const findings = Array.from({ length: 12 }, (_, index) => ({ id: `F-${index + 1}`, severity: 'medium',
    summary: index === 10 ? 'token leaks into the log' : index === 2 ? 'the same guard as F-1 is missing' : `check number ${index + 1} is skipped` }));
  const listed = async rows => { const h = host([undefined]); await h.actions.run('adjust', offer({}, rows), SESSION); return h.shown[0]; };
  const list = await listed(findings);
  const ids = (query, dialog = list) => dialog.search(query, dialog.options).map(option => option.value);
  assert.deepEqual(ids(''), findings.map(finding => finding.id), 'Nothing typed: every row, in the order they are listed.');
  assert.ok(list.search('', list.options).every((option, index) => option === list.options[index]), 'The rows themselves.');
  // An ID typed in full: that finding alone, whatever else holds those characters (F-10 to F-12, a summary naming F-1).
  for (const finding of findings) {
    for (const typed of [finding.id, finding.id.toLowerCase(), `  ${finding.id} `]) assert.deepEqual(ids(typed), [finding.id], JSON.stringify(typed));
  }
  // Also where those with a longer ID are listed before it, and for the IDs of reviews of 0.4.x.
  const reversed = await listed([...findings].reverse());
  assert.deepEqual(ids('F-1', reversed), ['F-1']);
  assert.deepEqual(ids('r-2', await listed([{ id: 'F-1', severity: 'medium', summary: 'a' }, { id: 'R-2', severity: 'high', summary: 'b' }, { id: 'R-21', severity: 'low', summary: 'c' }])), ['R-2']);
  // An ID that no row has lists nothing: no other finding stands in for one that is not offered.
  const withoutFirst = await listed(findings.slice(1));
  assert.deepEqual([ids('F-1', withoutFirst), ids('F-13')], [[], []]);
  // Words find the rows that hold all of them, anywhere in the title, in the order they are listed.
  assert.deepEqual(ids('token'), ['F-11']);
  assert.deepEqual(ids('LOG token'), ['F-11']);
  assert.deepEqual(ids('number 1 skipped'), ['F-1', 'F-10', 'F-12']);
  assert.deepEqual(ids('F-2 check'), ['F-2']);
  assert.deepEqual(ids('guard'), ['F-3']);
  assert.deepEqual(ids('F-1 guard'), ['F-3'], 'An ID typed with words is a word: only the summary that names F-1 holds both.');
  assert.deepEqual(ids('F-'), findings.map(finding => finding.id));
  // A word of an ID's form with a longer prefix is taken for an ID too, and finds no title; with another word it is a word.
  const encoded = await listed([{ id: 'F-1', severity: 'medium', summary: 'a' }, { id: 'F-3', severity: 'low', summary: 'invalid UTF-8 input' }]);
  assert.deepEqual([ids('UTF-8', encoded), ids('utf-8 input', encoded)], [[], ['F-3']]);
  assert.deepEqual(ids('nothing like this'), []);
  // Only titles are searched: not the level a row shows beside its title.
  assert.deepEqual(ids('medium'), []);
  // Letters compare in lower case wherever they stand in a word: a Greek sigma typed at the end of what was
  // typed still finds the title that holds it within a word, in either case; a German sharp s in either case; and a
  // word of letters, a hyphen and digits that are not all ASCII is no ID.
  const words = await listed([{ id: 'F-1', severity: 'medium', summary: 'ΣΥΣΤΗΜΑ χωρίς έλεγχο' }, { id: 'F-2', severity: 'low', summary: 'Größe of a sınıf-1 buffer' }]);
  for (const typed of ['ΣΥ', 'ΣΥΣ', 'συς', 'ΣΥΣΤ', 'σύστημα', 'ΧΩΡΊΣ', 'χωρίς', 'GRÖẞE', 'größe', 'sınıf-1']) {
    assert.deepEqual(ids(typed, words), typed === 'σύστημα' ? [] : /[ΣΧσχ]/i.test(typed) ? ['F-1'] : ['F-2'], typed);
  }
  // The step's key pressed once more than meant is typed into the list it opened, which has nothing to apply yet:
  // it lands on a finding, whose levels are asked next.
  assert.deepEqual(ids('a'), ['F-3', 'F-11']);
  // Once something changed, the row that applies it is listed last and found by its own words.
  const changed = host(['F-1', options => value(options, 'Leave it out'), undefined]);
  await changed.actions.run('adjust', offer({}, findings), SESSION);
  const again = changed.shown[2];
  const titles = query => again.search(query, again.options).map(option => option.title);
  assert.equal(titles('').at(-1), 'Apply, and plan the preview again');
  assert.deepEqual(titles('apply'), ['Apply, and plan the preview again']);
  // What the row that applies says beside its title is not searched: "left out" finds no row, so Enter applies nothing.
  assert.deepEqual(titles('left out'), []);
  assert.deepEqual(titles('a'), ['F-3 — the same guard as F-1 is missing', 'F-11 — token leaks into the log', 'Apply, and plan the preview again']);
  assert.equal(again.options[0].footer, 'left out');
});

test('an adjustment names every level that is not the review\'s own, also one that was changed before and stays as it is', () => {
  // The list of levels replaces the saved one: a level that is not named again would be lost.
  const adjusted = offer({}, [{ id: 'F-1', severity: 'low', original: 'medium', summary: 'a' }, { id: 'R-2', severity: 'high', summary: 'b' }, { id: 'F-3', severity: 'low', summary: 'c' }]);
  assert.deepEqual([...savedAdjustments(adjusted).levels], [['F-1', 'low']]);
  const leftOut = adjustCommand(adjusted, { excluded: new Set(['F-3']), levels: new Map([['F-1', 'low']]) });
  assert.equal(leftOut.text, `${REVIEW} --exclude F-3 --severity F-1=low ${SEEN}`, 'The saved level is named beside a finding that is left out now.');
  const another = adjustCommand(adjusted, { excluded: new Set(), levels: new Map([['F-1', 'low'], ['F-3', 'high']]) });
  assert.equal(another.text, `${REVIEW} --exclude none --severity F-1=low,F-3=high ${SEEN}`, 'And beside a level that is changed now.');
});

test('an action runs until the server took its command: no other one is asked or sent before that', async () => {
  const unplanned = offer({ plan: true, publish: false, posts: 0 });
  // One that is sent at once, and one that was asked about first.
  for (const [id, next, answers] of [['plan', unplanned, []], ['publish', offer(), ['post']]]) {
    const commands = [], reached = Promise.withResolvers(), taken = Promise.withResolvers();
    const h = host(answers, { send: (sessionID, command) => { commands.push(command.text); reached.resolve(); return taken.promise; } });
    const first = h.actions.run(id, next, SESSION);
    await reached.promise;
    // Not awaited here: one that was sent would wait for the server as the first one does.
    const others = [h.actions.run('plan', unplanned, SESSION), h.actions.run('reset', offer({}, [{ id: 'F-1', severity: 'low', original: 'high', summary: 'a' }]), SESSION)];
    assert.deepEqual([commands.length, h.shown.length], [1, answers.length], `Another action began while the command of "${id}" was on its way.`);
    taken.resolve();
    await Promise.all([first, ...others]);
    await h.actions.run('plan', unplanned, SESSION);
    assert.equal(commands.length, 2, 'Once it was taken, the next action runs.');
  }
});

test('a finding that is picked after the terminal part was unloaded is not asked about', async () => {
  const h = host([() => { h.actions.stop(); return 'F-1'; }, 'low']);
  await h.actions.run('adjust', offer(), SESSION);
  assert.deepEqual(h.titles(), ['Adjust the findings before posting'], 'Only the list was shown.');
  assert.deepEqual([h.left(), h.sent, h.toasts], [1, [], []]);
});
