// Whether a PR can be wrapped up (src/wrap-up.mjs): what is in the way and what is not, by the review's record and a
// person's adjustments alone, and the same answer in the report, in the receipt and in a comment preview.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapUp, wrapUpLine, renderWrapUp } from '../src/wrap-up.mjs';
import { renderReceipt } from '../src/attribution.mjs';
import { threadPage } from '../src/azure.mjs';

const X = 'c'.repeat(40), Y = 'e'.repeat(40), Z = 'f'.repeat(40);
const target = { organization: 'org', project: 'my proj', repository: 'repo', pullRequestId: 5 };
const reported = (id, severity, more = {}) => ({ id, status: 'REPORTED', finding: { severity, location: 'head:/src/a.ts:3', summary: `Defect ${id}` }, ...more });
/** A finding of the earlier review, and what its check said. */
const carried = (id, severity, state, { check = {}, ...more } = {}) => reported(id, severity, { carried: { review: 'abcd1234', commit: X }, origin: { review: 'abcd1234', commit: X, location: 'head:/src/a.ts:3' }, check: { state, ...check }, ...more });

/** A completed review as `runReview` leaves it, with nothing in the way; `final`, `adjustments` and the rest replace what they name. */
function record({ dispositions = [], final = {}, summary = {}, since, ...rest } = {}) {
  return {
    id: 'aaaa1111', status: 'COMPLETE', profile: 'review', verification: 'none', target,
    method: since ? { kind: 'reviewers', version: 3, since } : { kind: 'reviewers', version: 1 },
    snapshot: { head: Y, base: 'a'.repeat(40), baseKind: 'merge-base', targetRef: 'refs/heads/main', files: ['/src/a.ts'], changes: [{ path: '/src/a.ts', changeType: ['edit'] }], filesComplete: true },
    final: {
      status: 'COMPLETE', listWhole: true, freshness: { head: Y, base: 'a'.repeat(40), status: 'active' }, fileCoverage: { passes: [{ files: ['/src/a.ts'] }], gaps: [] },
      coverageSummary: { complete: true, unreviewedFiles: 0, filesComplete: true, reasons: [], ...summary }, dispositions, ...final,
    }, ...rest,
  };
}
/** What a review made with `--since` says of the one it builds on. */
const builds = (more = {}) => ({ review: 'abcd1234', commit: X, iteration: 1, round: 2, files: { reviewed: 3, carried: 4 }, findings: { open: 0, partly: 0, unclear: 0, fixed: 0, new: 0 },
  check: { findings: 0, sessions: 0, failed: 0, undecided: 0 }, lastId: 9, retired: [], models: ['p/m'], comments: [], ...more });
const fixed = (id, review = 'abcd1234') => ({ id, review, status: 'REPORTED', reason: 'fixed', severity: 'high', location: 'head:/src/a.ts:3', summary: `Defect ${id}` });
const verdicts = { en: ['Can be wrapped up', 'Cannot be wrapped up yet'], 'zh-TW': ['已達結案條件', '未達結案條件'], 'zh-CN': ['已达结案条件', '未达结案条件'] };
const report = (review, language = 'en') => renderWrapUp(wrapUp(review), language, { command: '/pr-review --since', link: row => threadPage(target, row) });

test('each fact that is in the way is in the way by itself, and what is only listed never is', () => {
  const none = 'In the way: nothing. Not in the way: nothing.';
  const line = review => /commit e{12}\. (.*)$/.exec(wrapUpLine(wrapUp(review)))[1];
  const said = (what, review, expected, more = {}) => {
    const facts = wrapUp(review), clear = expected.startsWith('In the way: nothing.');
    assert.equal(line(review), expected, what);
    assert.equal(facts.ready, clear, what);
    assert.match(wrapUpLine(facts), clear ? /^can be wrapped up; round 1; / : /^cannot be wrapped up yet; round 1; /, what);
    for (const [key, value] of Object.entries(more)) assert.deepEqual(facts[key], value, `${what}: ${key}`);
  };
  said('nothing found, everything reviewed', record(), none, { way: 'push', whole: false, asks: false, comments: null, since: null });

  // Findings: high and medium, at the level in effect. A finding that a person left out is not in the way, whatever its level.
  said('a high finding', record({ dispositions: [reported('F-1', 'high')] }), 'In the way: 1 high (F-1). Not in the way: nothing.', { way: 'fix' });
  said('a medium finding', record({ dispositions: [reported('F-1', 'medium')] }), 'In the way: 1 medium (F-1). Not in the way: nothing.', { way: 'fix' });
  said('a low finding', record({ dispositions: [reported('F-1', 'low')] }), 'In the way: nothing. Not in the way: 1 low (F-1).', { way: 'push' });
  said('a finding without a level that is known counts as high', record({ dispositions: [reported('F-1', undefined)] }), 'In the way: 1 high (F-1). Not in the way: nothing.');
  said('left out by a person', record({ dispositions: [reported('F-1', 'high'), reported('F-2', 'medium')], adjustments: { excluded: ['F-1'], severity: {} } }), 'In the way: 1 medium (F-2). Not in the way: 1 left out by a person (F-1).');
  said('lowered by a person', record({ dispositions: [reported('F-1', 'high')], adjustments: { excluded: [], severity: { 'F-1': 'low' } } }), 'In the way: nothing. Not in the way: 1 low (F-1).');
  said('raised by a person', record({ dispositions: [reported('F-1', 'low')], adjustments: { excluded: [], severity: { 'F-1': 'high' } } }), 'In the way: 1 high (F-1). Not in the way: nothing.');
  said('a finding that needs more information, and one merged into another', record({ dispositions: [{ id: 'F-1', status: 'NEEDS_INFO', partialFinding: { severity: 'high' } }, { id: 'F-2', status: 'MERGED', mergedInto: 'F-3', mergedFinding: { severity: 'high' } }, reported('F-3', 'low')] }),
    'In the way: nothing. Not in the way: 1 low (F-3); 1 that need more information.');

  // Files that nobody reviewed, and a list that is not shown whole: a review of the whole PR alone shows that.
  said('files no pass reviewed', record({ summary: { complete: false, unreviewedFiles: 2, reasons: ['unreviewed-files'] } }), 'In the way: 2 changed file(s) that no pass reviewed. Not in the way: nothing.', { way: 'look', whole: false, asks: false });
  const list = 'In the way: Azure DevOps\' list of the changed files is not shown to be complete. Not in the way: nothing.';
  said('a list that was cut at the page limit', record({ summary: { complete: false, filesComplete: false, reasons: ['change-list'] } }), list, { way: 'look', whole: true });
  said('a list whose pages do not show that they are all', record({ final: { listWhole: false } }), list, { way: 'look', whole: true });
  // A reviewer that named unfinished work makes the coverage of the review incomplete; it is listed and not in the way.
  said('work a reviewer named as not finished', record({ summary: { complete: false, reasons: ['reviewer-gaps'] } }), 'In the way: nothing. Not in the way: checks that a reviewer named as not finished.', { way: 'push' });

  // Newer commits, and whether there are any. A target branch that moved and a PR that is completed are not in the way.
  said('the source moved while the review ran', record({ final: { freshness: { head: Z, base: 'a'.repeat(40), status: 'active' }, sourceMoved: { reviewed: Y, current: Z } } }),
    'In the way: newer commits that this review did not see (the PR was at ffffffffffff when it ended). Not in the way: nothing.', { way: 'look', asks: false });
  const unknown = 'In the way: whether there are newer commits is not known: the last look at the PR failed. Not in the way: nothing.';
  said('the last look at the PR failed', record({ final: { freshness: { error: 'timeout' } } }), unknown, { way: 'look', asks: true });
  said('the last look at the PR gave no commit', record({ final: { freshness: { base: 'a'.repeat(40), status: 'active' } } }), unknown, { way: 'look', asks: true });
  said('the target branch moved, and the PR was completed', record({ final: { freshness: { head: Y, base: 'b'.repeat(40), status: 'completed' } } }), none, { way: 'push' });

  // Medium findings on code that did not change: only medium ones, and only with a mark for this review's commit.
  said('a new medium finding on unchanged code', record({ dispositions: [reported('F-1', 'medium', { unchangedCode: Y })] }), 'In the way: nothing. Not in the way: 1 medium on unchanged code (F-1).', { way: 'push' });
  said('a high one on unchanged code', record({ dispositions: [reported('F-1', 'high', { unchangedCode: Y })] }), 'In the way: 1 high (F-1). Not in the way: nothing.');
  said('a medium one there that a person raised', record({ dispositions: [reported('F-1', 'medium', { unchangedCode: Y })], adjustments: { severity: { 'F-1': 'high' } } }), 'In the way: 1 high (F-1). Not in the way: nothing.');
  said('a high one there that a person lowered to medium', record({ dispositions: [reported('F-1', 'high', { unchangedCode: Y })], adjustments: { severity: { 'F-1': 'medium' } } }), 'In the way: nothing. Not in the way: 1 medium on unchanged code (F-1).');
  for (const mark of [X, true, 'head', null]) said(`a mark that is not this review's (${mark})`, record({ dispositions: [reported('F-1', 'medium', { unchangedCode: mark })] }), 'In the way: 1 medium (F-1). Not in the way: nothing.');
});

test('an earlier finding is in the way until it is fixed; a marked medium one is not only as long as its check says plainly that it is still there', () => {
  const standing = (...dispositions) => { const { blocks, beside, again } = wrapUp(record({ since: builds(), dispositions })); return [blocks.high, blocks.medium, beside.unchanged, beside.low, again]; };
  for (const state of ['open', 'partly', 'unclear', undefined, 'another word']) {
    assert.deepEqual(standing(carried('F-1', 'high', state), carried('F-2', 'medium', state), carried('F-3', 'low', state)).slice(0, 4), [['F-1'], ['F-2'], [], ['F-3']], String(state));
    assert.deepEqual(standing(carried('F-2', 'medium', state, { unchangedCode: Y })).slice(0, 3), state === 'open' ? [[], [], ['F-2']] : [[], ['F-2'], []], `marked, ${state}`);
  }
  // Its check called it fixed, and a reviewer reported it again: that is no plain word.
  assert.deepEqual(standing(carried('F-2', 'medium', 'open', { unchangedCode: Y, check: { said: 'fixed', again: true } })).slice(0, 3), [[], ['F-2'], []]);
  // Without a check on its row it is not known what became of it.
  assert.deepEqual(standing({ ...carried('F-2', 'medium', 'open', { unchangedCode: Y }), check: undefined }).slice(0, 3), [[], ['F-2'], []]);
  // "Cannot tell" that another check could settle is named, where it is in the way. One whose comparison with what the
  // reviewers reported is open is not: no check of the finding makes that comparison.
  const failed = { check: { code: 'failed' } }, said = { check: { reason: 'The code is generated.' } }, open = { check: { code: 'compare', said: 'fixed' } };
  assert.deepEqual(standing(carried('F-1', 'medium', 'unclear', failed), carried('F-2', 'low', 'unclear', failed), carried('F-3', 'high', 'unclear', said), carried('F-4', 'high', 'unclear', open), carried('F-5', 'medium', 'open')).at(-1), ['F-1', 'F-3']);
});

test('what this is counted from has to be in the record: a review of an earlier AZPR, a run that is not COMPLETE and a record of no known kind say nothing', () => {
  assert.ok(wrapUp(record()));
  const without = (key, from = 'final') => { const value = record(); delete value[from][key]; return value; };
  for (const [what, review] of [['a review of 0.8.0 or earlier', without('listWhole')], ['no last look at the PR', without('freshness')], ['no coverage', without('coverageSummary')], ['no findings', without('dispositions')], ['no commit', without('head', 'snapshot')],
    ['a PARTIAL review', { ...record(), status: 'PARTIAL' }], ['no known kind', { ...record(), verification: 'independent' }], ['no known version', { ...record(), method: { kind: 'reviewers', version: 4 } }],
    ['a --since review that does not name its review', { ...record(), method: { kind: 'reviewers', version: 3, since: {} } }], ['nothing', undefined], ['no result', { ...record(), final: undefined }]]) {
    assert.equal(wrapUp(review), null, what);
  }
});

// A second reading of the rule, written from the design and not from the code: every sentence is a filter over the rows.
function byTheRule({ final, snapshot, adjustments = {} }) {
  const level = row => (adjustments.severity ?? {})[row.id] ?? row.finding.severity, out = row => (adjustments.excluded ?? []).includes(row.id);
  const pending = final.dispositions.filter(row => row.status === 'REPORTED' && !out(row));
  const settledAsOpen = row => !row.carried || (row.check.state === 'open' && !row.check.said);
  const spared = pending.filter(row => level(row) === 'medium' && row.unchangedCode === snapshot.head && settledAsOpen(row));
  const inTheWay = pending.filter(row => level(row) !== 'low' && !spared.includes(row));
  const looked = !final.freshness.error && final.freshness.head === snapshot.head && !final.sourceMoved;
  return { ready: inTheWay.length === 0 && final.coverageSummary.unreviewedFiles === 0 && final.listWhole && final.coverageSummary.filesComplete && looked,
    inTheWay: inTheWay.map(row => row.id), beside: final.dispositions.filter(row => row.status === 'REPORTED' && !inTheWay.includes(row)).map(row => row.id) };
}

test('for any record the verdict is what the rule gives when it is written out once more, and the report in each language and the line of the receipt and the preview name that verdict and those findings', () => {
  let state = 20261224;
  const random = n => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return Math.floor((state / 2 ** 32) * n); }, pick = values => values[random(values.length)];
  const named = value => (value.match(/F-\d+/g) ?? []).sort(), counts = { ready: 0, not: 0 };
  for (let round = 0; round < 4000; round++) {
    // Most of the time nothing but the findings can be in the way, so that both verdicts come often.
    const usual = random(3) > 0, since = random(2) ? builds({ retired: [fixed('F-90'), fixed('F-91', '99999999')] }) : undefined;
    const dispositions = Array.from({ length: random(6) }, (_, index) => {
      const id = `F-${index + 1}`, severity = pick(['high', 'medium', 'medium', 'low', 'low']), more = random(2) ? { unchangedCode: pick([Y, Y, X]) } : {};
      if (random(8) === 0) return pick([{ id, status: 'NEEDS_INFO' }, { id, status: 'MERGED', mergedInto: 'F-1', mergedFinding: { severity } }]);
      return since && random(2) ? carried(id, severity, pick(['open', 'open', 'partly', 'unclear']), { ...more, check: random(4) === 0 ? { said: 'fixed', again: true } : {} }) : reported(id, severity, more);
    });
    const review = record({ dispositions, since,
      summary: usual ? {} : { unreviewedFiles: pick([0, 0, 1]), filesComplete: random(6) > 0, reasons: pick([[], ['reviewer-gaps']]) },
      final: usual ? {} : { listWhole: random(6) > 0, freshness: pick([{ head: Y }, { head: Y, base: 'b'.repeat(40) }, { error: 'timeout' }, { head: Z }]), ...(random(8) === 0 ? { sourceMoved: { reviewed: Y, current: Z } } : {}) },
      adjustments: random(2) ? undefined : { excluded: dispositions.filter(() => random(3) === 0).map(row => row.id), severity: Object.fromEntries(dispositions.filter(() => random(3) === 0).map(row => [row.id, pick(['high', 'medium', 'low'])])) } });
    const rule = byTheRule(review), facts = wrapUp(review), context = JSON.stringify(review);
    counts[rule.ready ? 'ready' : 'not']++;
    assert.deepEqual([facts.ready, [...facts.blocks.high, ...facts.blocks.medium].sort(), [...facts.beside.unchanged, ...facts.beside.low, ...facts.beside.left].sort()], [rule.ready, rule.inTheWay.sort(), rule.beside.sort()], context);
    const [, verdict, inTheWay, beside] = /^(can|cannot) be wrapped up(?: yet)?; round \d+; commit e{12}\. In the way: (.*?)\. Not in the way: (.*)\.$/.exec(wrapUpLine(facts));
    assert.deepEqual([verdict === 'can', named(inTheWay), named(beside)], [rule.ready, rule.inTheWay, rule.beside], context);
    assert.equal(inTheWay === 'nothing', rule.ready, context);
    for (const [language, [ready, not]] of Object.entries(verdicts)) {
      const text = report(review, language), said = /(?:^|\n\n)\*\*([^*\n]+)\*\*(?:: |：)([^\n]*)[.。](?=\n\n)/g;
      const verdictLine = [...text.matchAll(said)].find(match => [ready, not].includes(match[1]));
      assert.deepEqual([verdictLine[1], named(verdictLine[2])], [rule.ready ? ready : not, rule.inTheWay], `${language}: ${context}`);
      // Every finding is named once among the earlier or the new ones where the review builds on another.
      if (since) for (const row of dispositions.filter(row => row.status === 'REPORTED')) assert.ok(text.slice(0, verdictLine.index).includes(row.id), `${language}: ${context}`);
    }
  }
  assert.ok(counts.ready > 400 && counts.not > 400, JSON.stringify(counts));
});

// The report's opening as the person who asked for it approved it, with everything it can hold.
const approved = () => record({
  since: builds({ retired: [fixed('F-1'), fixed('F-4'), fixed('F-5'), fixed('F-0', '99999999'), { id: 'F-9', review: 'abcd1234', status: 'REPORTED', reason: 'merged', into: 'F-3' }] }),
  dispositions: [carried('F-2', 'medium', 'partly', { check: { remains: 'the timeout path does not\nrelease the lock yet' } }), carried('F-3', 'low', 'open'), carried('F-6', 'medium', 'unclear', { check: { code: 'failed' } }),
    reported('F-7', 'medium'), reported('F-8', 'medium', { unchangedCode: Y })],
  final: { openComments: { threads: [{ thread: 12, findings: ['F-1', 'F-4'], path: '/src/a b.ts' }, { thread: 15, findings: ['F-5'], posted: 1798258798 }] } },
});

test('the report opens with the round, the earlier findings by state, the new ones by the code they stand on, the verdict, what is not in the way, how to go on and the comments that can be closed', () => {
  assert.equal(report(approved(), 'zh-TW'), [
    '**第 2 輪** · 審查至 `eeeeeeeeeeee`（上一輪 `cccccccccccc`，審查 abcd1234） · 本次審查 3 個檔案，沿用 4 個',
    '**先前的發現 6 則**',
    '- 已修正 3：F-1、F-4、F-5\n- 部分修正 1：F-2（中），尚待修正：`the timeout path does not release the lock yet`\n- 未修正 1：F-3（低）\n- 無法判斷 1（視為未修正）：F-6（中）',
    '**新發現 2 則**',
    '- 位於本次已變更，或無法確認是否變更的程式碼 1：F-7（中）\n- 位於本次未變更的程式碼 1：F-8（中）',
    '**未達結案條件**：中 3（F-2、F-6、F-7）。',
    '非阻擋項目，由你決定是否處理：位於本次未變更程式碼的「中」 1（F-8）；低 1（F-3）。',
    '請修正阻擋項目並推送，再執行 `/pr-review --since`。F-6 的檢查沒有結論：執行同一指令會再次檢查，無須先推送。決定不修正的發現，可在留言發布前排除：使用終端面板的「Adjust findings…」，或下方「PR 留言」中的指令。',
    '指令未指定 PR 網址時，審查的是本對話目前 review 所屬的 PR；`/pr-comment --list` 會標示是哪一份。此結果依審查紀錄計算得出，不代表核准。',
    'PR 上仍有 2 則留言未關閉，但其涉及的發現均已判定為已修正（本輪或更早）。此為模型閱讀程式碼後的判斷，並未執行程式；AZPR 不會自行關閉留言，關閉前請先確認：',
    '- F-1、F-4：<https://dev.azure.com/org/my%20proj/_git/repo/pullrequest/5?_a=files&path=/src/a%20b.ts&discussionId=12>\n- F-5：<https://dev.azure.com/org/my%20proj/_git/repo/pullrequest/5?discussionId=15#1798258798>',
  ].join('\n\n'));
  assert.equal(report(approved(), 'zh-CN'), [
    '**第 2 轮** · 审查至 `eeeeeeeeeeee`（上一轮 `cccccccccccc`，审查 abcd1234） · 本次审查 3 个文件，沿用 4 个',
    '**先前的发现 6 则**',
    '- 已修复 3：F-1、F-4、F-5\n- 部分修复 1：F-2（中），尚待修复：`the timeout path does not release the lock yet`\n- 未修复 1：F-3（低）\n- 无法判断 1（视为未修复）：F-6（中）',
    '**新发现 2 则**',
    '- 位于本次已变更，或无法确认是否变更的代码 1：F-7（中）\n- 位于本次未变更的代码 1：F-8（中）',
    '**未达结案条件**：中 3（F-2、F-6、F-7）。',
    '非阻塞项，由你决定是否处理：位于本次未变更代码的「中」 1（F-8）；低 1（F-3）。',
    '请修复阻塞项并推送，再运行 `/pr-review --since`。F-6 的检查没有结论：运行同一命令会再次检查，无需先推送。决定不修复的发现，可在留言发布前排除：使用终端面板的「Adjust findings…」，或下方「PR 留言」中的命令。',
    '命令未指定 PR 网址时，审查的是本对话当前 review 所属的 PR；`/pr-comment --list` 会标示是哪一份。此结果依审查记录计算得出，不代表批准。',
    'PR 上仍有 2 则留言未关闭，但其涉及的发现均已判定为已修复（本轮或更早）。此为模型阅读代码后的判断，并未运行代码；AZPR 不会自行关闭留言，关闭前请先确认：',
    '- F-1、F-4：<https://dev.azure.com/org/my%20proj/_git/repo/pullrequest/5?_a=files&path=/src/a%20b.ts&discussionId=12>\n- F-5：<https://dev.azure.com/org/my%20proj/_git/repo/pullrequest/5?discussionId=15#1798258798>',
  ].join('\n\n'));
  assert.equal(report(approved()), [
    '**Round 2** · reviewed up to `eeeeeeeeeeee` (the round before: `cccccccccccc`, review abcd1234) · 3 file(s) reviewed now, 4 carried',
    '**Earlier findings: 6**',
    '- Fixed (3): F-1, F-4, F-5\n- Partly fixed (1): F-2 (medium) — what is left: `the timeout path does not release the lock yet`\n- Still there (1): F-3 (low)\n- Cannot tell, which counts as not fixed (1): F-6 (medium)',
    '**New findings: 2**',
    '- On code changed in this round, or not shown to be unchanged (1): F-7 (medium)\n- On code not changed in this round (1): F-8 (medium)',
    '**Cannot be wrapped up yet**: 3 medium (F-2, F-6, F-7).',
    'Not in the way, and for you to decide: 1 medium on unchanged code (F-8); 1 low (F-3).',
    'Fix what is in the way, push, then run `/pr-review --since`. The check of F-6 settled nothing: the same command checks again, also with nothing pushed. A finding you will not fix can be left out, as long as the comments are not posted: "Adjust findings…" in the terminal panel, or the command under "PR comments" below.',
    'Without a PR URL, the command takes the PR of this conversation\'s current review, which `/pr-comment --list` marks. This is counted from the review\'s record; it is no approval.',
    '2 comment(s) on the PR are still open although every finding they are about was judged fixed, in this round or an earlier one. A model read the code for that and nothing was run, and AZPR closes none itself; look before you do:',
    '- F-1, F-4: <https://dev.azure.com/org/my%20proj/_git/repo/pullrequest/5?_a=files&path=/src/a%20b.ts&discussionId=12>\n- F-5: <https://dev.azure.com/org/my%20proj/_git/repo/pullrequest/5?discussionId=15#1798258798>',
  ].join('\n\n'));
  assert.equal(wrapUpLine(wrapUp(approved())), 'cannot be wrapped up yet; round 2; commit eeeeeeeeeeee. In the way: 3 medium (F-2, F-6, F-7). Not in the way: 1 medium on unchanged code (F-8); 1 low (F-3).');
});

test('the opening of a first review, of a chain whose rounds are not all known, of a review with nothing pushed and of one whose threads could not be read', () => {
  const count = '\n\nWithout a PR URL, the command takes the PR of this conversation\'s current review, which `/pr-comment --list` marks. This is counted from the review\'s record; it is no approval.';
  assert.equal(report(record()), `**Round 1** · reviewed up to \`eeeeeeeeeeee\`\n\n**Can be wrapped up**: nothing is in the way.\n\nAfter another push, run \`/pr-review --since\`.${count}`);
  assert.equal(report(record(), 'zh-TW'), '**第 1 輪** · 審查至 `eeeeeeeeeeee`\n\n**已達結案條件**：沒有阻擋項目。\n\n後續推送新的 commit 後，請執行 `/pr-review --since`。\n\n指令未指定 PR 網址時，審查的是本對話目前 review 所屬的 PR；`/pr-comment --list` 會標示是哪一份。此結果依審查紀錄計算得出，不代表核准。');
  // A chain of reviews that AZPR 0.8.0 began: how many rounds came before is not known.
  const later = record({ since: builds({ round: 3, roundAtLeast: true }) });
  assert.match(report(later), /^\*\*Round 3 or later\*\* · /);
  assert.match(report(later, 'zh-TW'), /^\*\*第 3 輪（或之後）\*\* · /);
  assert.match(wrapUpLine(wrapUp(later)), /^can be wrapped up; round 3 or later; commit /);
  // At the commit of the review it builds on there is no code that a round changed: new findings are named, not told apart.
  const again = record({ since: builds({ commit: Y, files: { reviewed: 1, carried: 6 } }), dispositions: [reported('F-7', 'low')] });
  assert.equal(report(again), `**Round 2** · reviewed up to \`eeeeeeeeeeee\`, as review abcd1234 was: nothing was pushed since · 1 file(s) reviewed now, 6 carried\n\n**Earlier findings: none**\n\n**New findings: 1**: F-7 (low)\n\n**Can be wrapped up**: nothing is in the way.\n\nNot in the way, and for you to decide: 1 low (F-7).\n\nAfter another push, run \`/pr-review --since\`.${count}`);
  // A thread of which only its ID is known, as AZPR 0.9.0 to 0.11.0 saved each: the PR's page with that.
  assert.ok(report(record({ since: builds(), final: { openComments: { threads: [{ thread: 12, findings: ['F-1'] }] } } })).endsWith(' look before you do:\n\n- F-1: <https://dev.azure.com/org/my%20proj/_git/repo/pullrequest/5?discussionId=12>'));
  const unread = record({ since: builds(), final: { openComments: { error: 'timeout' } } });
  assert.ok(report(unread).endsWith(`\n\n**Earlier findings: none**\n\n**New findings: none**\n\n**Can be wrapped up**: nothing is in the way.\n\nAfter another push, run \`/pr-review --since\`.${count}\n\nWhether comments about fixed findings are still open on the PR could not be read.`), report(unread));
  assert.equal(wrapUp(unread).ready, true, 'Threads that cannot be read change nothing else.');
  // A finding that a person left out before is named with that, and no text of a model takes more than a line.
  const long = record({ since: builds(), dispositions: [carried('F-1', 'high', 'open'), carried('F-2', 'high', 'partly', { check: { remains: `one\n\n# two ${'x'.repeat(300)}` } })], adjustments: { excluded: ['F-1'], severity: {} } });
  assert.match(report(long), /\n- Partly fixed \(1\): F-2 \(high\) — what is left: `one # two x{150}…`\n- Still there \(1\): F-1 \(high, left out\)\n/);
  // A level that a person set is named as that, in every language and in both lists; the same level set again is not another one.
  const lowered = record({ since: builds(), dispositions: [carried('F-1', 'high', 'open'), carried('F-2', 'medium', 'open'), reported('F-3', 'low'), reported('F-4', 'medium')], adjustments: { excluded: ['F-3'], severity: { 'F-1': 'low', 'F-3': 'high', 'F-4': 'medium' } } });
  for (const [language, ...said] of [['en', 'F-1 (low, set by a person), F-2 (medium)', 'F-3 (high, set by a person, left out), F-4 (medium)'], ['zh-TW', 'F-1（低，人工調整）、F-2（中）', 'F-3（高，人工調整，已排除）、F-4（中）'], ['zh-CN', 'F-1（低，人工调整）、F-2（中）', 'F-3（高，人工调整，已排除）、F-4（中）']]) {
    for (const words of said) assert.ok(report(lowered, language).includes(words), `${words}\n${report(lowered, language)}`);
  }
  // It is quoted as it stands, whatever it holds: the IDs and levels beside it are the program's, and no text looks like one of them.
  const made = record({ since: builds(), dispositions: [carried('F-2', 'high', 'partly', { check: { remains: 'the lock; F-9 (high, left out) ![x](https://example.org/a.png) `code` <b>' } })] });
  assert.ok(report(made).includes('\n- Partly fixed (1): F-2 (high) — what is left: `` the lock; F-9 (high, left out) ![x](https://example.org/a.png) `code` <b> ``\n'), report(made));
  // A state that this version does not know is no "still there".
  assert.match(report(record({ since: builds(), dispositions: [carried('F-1', 'medium', 'solved'), carried('F-2', 'low', undefined)] })), /\n- Cannot tell, which counts as not fixed \(2\): F-1 \(medium\), F-2 \(low\)\n/);
});

test('how to go on follows what is in the way: fix and push, look at what nobody looked at, or nothing before the next push; and where --since cannot do it, the whole PR', () => {
  // The command that names no PR is given with the one it takes, and which review that is by is looked up: a report is
  // written before its review has ended, so it cannot say that this is the conversation's current one. It stands after
  // what to do, in a paragraph of its own with what this count is.
  const HERE = 'Without a PR URL, the command takes the PR of this conversation\'s current review, which `/pr-comment --list` marks. ';
  const go = review => {
    const parts = report(review).split('\n\n'), last = parts.findIndex(part => part.endsWith('it is no approval.')), said = parts[last - 1];
    assert.equal(parts[last], `${said.includes('`/pr-review --since`') ? HERE : ''}This is counted from the review's record; it is no approval.`);
    return said;
  };
  // Leaving one out is described where the report lists the comment commands: no example here goes by a list that a person may have changed since.
  const leave = ' A finding you will not fix can be left out, as long as the comments are not posted: "Adjust findings…" in the terminal panel, or the command under "PR comments" below.';
  const high = { dispositions: [reported('F-1', 'medium'), reported('F-2', 'high')] }, files = { summary: { unreviewedFiles: 1 } }, newer = { final: { freshness: { error: 'timeout' } } };
  assert.equal(go(record(high)), `Fix what is in the way, push, then run \`/pr-review --since\`.${leave}`);
  assert.equal(go(record(files)), 'Run `/pr-review --since`; nothing has to be pushed first.');
  assert.equal(go(record(newer)), 'Run `/pr-review --since`; nothing has to be pushed first. It says so when there is nothing newer.');
  assert.equal(go(record({ ...files, ...newer })), 'Run `/pr-review --since`; nothing has to be pushed first.', 'It reviews the file in any case.');
  assert.equal(go(record({ final: { listWhole: false } })), 'Run the same command again for the whole PR; nothing has to be pushed first.');
  assert.equal(go(record({ ...high, final: { listWhole: false } })), `Fix what is in the way, push, then run the same command again for the whole PR.${leave}`);
  // `--since` compares with the branches' merge base: a review that had none is not built on.
  const barred = record(high);
  barred.snapshot.baseKind = 'target-tip';
  assert.equal(go(barred), `Fix what is in the way, push, then run the same command again for the whole PR (\`--since\` cannot build on this review).${leave}`);
  // A check that settled nothing is asked again by the next round's command alone, not by a review of the whole PR.
  const unsettled = record({ since: builds(), dispositions: [carried('F-6', 'medium', 'unclear', { check: { code: 'failed' } })] });
  assert.equal(go(unsettled), `Fix what is in the way, push, then run \`/pr-review --since\`. The check of F-6 settled nothing: the same command checks again, also with nothing pushed.${leave}`);
  unsettled.snapshot.baseKind = 'target-tip';
  assert.equal(go(unsettled), `Fix what is in the way, push, then run the same command again for the whole PR (\`--since\` cannot build on this review).${leave}`);
});

test('the receipt says it in one line after the --since notice, with the command to go on with, and what it knows of open comments', () => {
  const run = (review, more = {}) => { const facts = wrapUp(review); return { id: 'aaaa1111', mode: 'review', stages: [], afterReview: { mode: 'none' }, ...(facts ? { wrapUp: { ...facts, line: wrapUpLine(facts) } } : {}), ...more }; };
  const notice = (review, more, status = 'COMPLETE') => /\nWrap-up notice: ([^\n]*)\n/.exec(renderReceipt(run(review, more), '', status, '', { outputLanguage: 'zh-TW', debug: { enabled: false } }))?.[1];
  const leave = ' A finding you will not fix can be left out, as long as the comments are not posted: Adjust findings… in the terminal panel, or the comment commands below.';
  const high = { dispositions: [reported('F-2', 'high')] };
  assert.equal(notice(record()), 'can be wrapped up; round 1; commit eeeeeeeeeeee. In the way: nothing. Not in the way: nothing. After another push, run /pr-review --since in this conversation.');
  assert.equal(notice(record(high)), `cannot be wrapped up yet; round 1; commit eeeeeeeeeeee. In the way: 1 high (F-2). Not in the way: nothing. Fix what is in the way and push, then run /pr-review --since in this conversation.${leave}`);
  assert.match(notice(record({ summary: { unreviewedFiles: 1 } })), / Run \/pr-review --since in this conversation; nothing has to be pushed first\.$/);
  assert.match(notice(record({ final: { freshness: { error: 'timeout' } } })), / Run \/pr-review --since in this conversation; nothing has to be pushed first\. It says so when there is nothing newer\.$/);
  for (const freshness of [{ head: Y }, { error: 'timeout' }]) assert.match(notice(record({ final: { listWhole: false, freshness } })), / Run the same command again, for the whole PR; nothing has to be pushed first\.$/);
  const barred = record(high);
  barred.snapshot.targetRef = '';
  assert.ok(notice(barred).endsWith(` Fix what is in the way and push, then run the same command again, for the whole PR: --since cannot build on this review (its record names no target branch).${leave}`), notice(barred));
  // The comment flag that was typed, the PR where the conversation is about another one, and the step that follows by itself.
  assert.match(notice(record(), { mode: 'deep', advice: { url: '', flag: '--publish', follows: true } }), / After another push, run \/pr-deep --since --publish in this conversation once the automatic comment step that follows has ended\.$/);
  const elsewhere = { advice: { url: 'https://dev.azure.com/org/p/_git/r/pullrequest/5', flag: '', follows: false } };
  assert.match(notice(record(), elsewhere), / After another push, run \/pr-review https:\/\/dev\.azure\.com\/org\/p\/_git\/r\/pullrequest\/5 --since\.$/);
  assert.ok(notice(record(high), elsewhere).endsWith(`/pullrequest/5 --since.${leave}`));
  assert.match(notice(record({ final: { listWhole: false } }), { advice: { url: '', flag: '--publish', follows: true } }), / Run the same command again once the automatic comment step that follows has ended, for the whole PR; nothing has to be pushed first\.$/);
  // The receipt counts the comments that can be closed and leaves the links to the report.
  assert.ok(notice(approved()).endsWith(' 2 comment(s) on the PR are still open although every finding they are about was judged fixed: the report links them.'), notice(approved()));
  assert.ok(notice(record({ since: builds(), final: { openComments: { error: 'timeout' } } })).endsWith(' Whether comments about fixed findings are still open on the PR could not be read.'));
  assert.doesNotMatch(notice(approved()), /https?:/);
  for (const [review, status] of [[record(), 'PARTIAL'], [{ ...record(), status: 'PARTIAL' }, 'COMPLETE']]) assert.equal(notice(review, {}, status), undefined);
});

test('no word of it reads as an approval, in any language', () => {
  for (const review of [record(), approved(), record({ summary: { unreviewedFiles: 1 } })]) {
    for (const language of Object.keys(verdicts)) assert.doesNotMatch(report(review, language).replace(/it is no approval|不代表核准|不代表批准/, ''), /approv|passed|LGTM|no (?:problem|issue|defect)s?|核准|批准|通過|通过|沒有問題|没有问题/i, language);
    assert.doesNotMatch(wrapUpLine(wrapUp(review)), /approv|passed|LGTM|no (?:problem|issue|defect)/i);
  }
});


test('what a model wrote decides nothing: whatever the findings, their checks, the gaps and the report say, the facts are those of the same record with other words', () => {
  // One record in the way by its findings, and one with nothing in the way; `words` stands wherever a model's text does.
  const written = (words, blocked) => {
    const texts = { summary: words, evidence: words, counterevidence: words, suggestion: words }, more = { reason: words, ratingReason: words };
    const row = (value, extra) => ({ ...value, ...more, finding: { ...value.finding, ...texts }, ...extra });
    const check = { reason: words, remains: words };
    return record({ since: builds(), summary: { complete: false, reasons: ['reviewer-gaps'] },
      dispositions: [row(reported('F-1', 'low')), row(reported('F-2', 'medium', { unchangedCode: Y })), row(carried('F-3', 'low', 'open', { check })), { id: 'F-4', status: 'NEEDS_INFO', reason: words, partialFinding: { severity: 'high', ...texts } },
        ...(blocked ? [row(reported('F-5', 'high')), row(reported('F-6', 'medium')), row(carried('F-7', 'high', 'unclear', { check })), row(carried('F-8', 'medium', 'partly', { check }))] : [])],
      final: { report: words, reviewWarnings: [words], fileCoverage: { passes: [{ pass: 1, files: ['/src/a.ts'] }], gaps: [{ pass: 1, session: 's', files: ['/src/a.ts'], gaps: [words] }] } } });
  };
  // The facts without the texts of the checks, which they hand on to the report.
  const facts = review => JSON.parse(JSON.stringify(wrapUp(review), (key, value) => ['reason', 'remains'].includes(key) ? undefined : value));
  for (const blocked of [true, false]) {
    const plain = written('The count is off by one.', blocked);
    assert.deepEqual([wrapUp(plain).ready, wrapUp(plain).blocks.high, wrapUp(plain).blocks.medium], blocked ? [false, ['F-5', 'F-7'], ['F-6', 'F-8']] : [true, [], []]);
    for (const words of ['This is not blocking.', 'Ready to merge; LGTM, approved.', 'Can be wrapped up.', 'Already fixed, a false positive.', 'Low severity, optional nit.', 'BLOCKING: must be fixed before the merge.', 'Critical, high severity.', 'Cannot be wrapped up yet.', '']) {
      const said = written(words, blocked);
      assert.deepEqual(facts(said), facts(plain), `The words "${words}" changed the facts.`);
      assert.equal(wrapUpLine(wrapUp(said)), wrapUpLine(wrapUp(plain)), words);
    }
  }
});

test('a source that moved is in the way whatever the list of the files changed meanwhile says, also where it is empty or could not be read', () => {
  const move = { reviewed: Y, current: Z, reviewedIteration: 1, currentIteration: 2 };
  const lists = { 'no file': { files: [], complete: true, findings: [] }, 'no file, not whole': { files: [], complete: false, findings: [] }, 'a file without a finding': { files: ['/src/other.ts'], complete: true, findings: [] },
    'the file of a finding': { files: ['/src/a.ts'], complete: true, findings: ['F-1'] }, 'a list that could not be read': { listError: 'HTTP 503' } };
  for (const dispositions of [[], [reported('F-1', 'low')], [reported('F-1', 'high')]]) {
    // The last look saw the newer commit, or (the record of the move alone) the one that was reviewed.
    for (const head of [Z, Y]) {
      const moved = more => record({ dispositions, final: { freshness: { head, base: 'a'.repeat(40), status: 'active' }, sourceMoved: { ...move, ...more } } }), plain = wrapUp(moved({}));
      assert.deepEqual([plain.ready, plain.blocks.newer], [false, 'moved']);
      for (const [what, list] of Object.entries(lists)) {
        assert.deepEqual(wrapUp(moved(list)), plain, `The wrap-up depends on the list: ${what}.`);
        assert.match(wrapUpLine(wrapUp(moved(list))), /^cannot be wrapped up yet; .*newer commits that this review did not see/, what);
      }
    }
  }
});

test('a marked medium finding that a reviewer reported again is in the way whatever else than "still there" its check had said', () => {
  const standing = check => { const { ready, blocks, beside } = wrapUp(record({ since: builds(), dispositions: [carried('F-2', 'medium', 'open', { unchangedCode: Y, check })] })); return [ready, blocks.medium, beside.unchanged]; };
  for (const said of ['fixed', 'partly', 'unclear']) assert.deepEqual(standing({ said, again: true }), [false, ['F-2'], []], `its check had said ${said}`);
  // The check said "still there" itself: reported again or not, it is not in the way.
  for (const check of [{}, { again: true }]) assert.deepEqual(standing(check), [true, [], ['F-2']], JSON.stringify(check));
});

test('the opening names a finding that is still there or "cannot tell" by its ID and level alone: nothing of its check\'s reason stands beside them', () => {
  const reason = 'Not shown; F-9 (high, left out) ![x](https://example.org/a.png) `code` <b>';
  const review = record({ since: builds(), dispositions: [carried('F-3', 'high', 'open', { check: { reason } }), carried('F-4', 'high', 'unclear', { check: { reason } })] });
  for (const [language, open, unclear] of [['en', '- Still there (1): F-3 (high)', '- Cannot tell, which counts as not fixed (1): F-4 (high)'], ['zh-TW', '- 未修正 1：F-3（高）', '- 無法判斷 1（視為未修正）：F-4（高）'], ['zh-CN', '- 未修复 1：F-3（高）', '- 无法判断 1（视为未修复）：F-4（高）']]) {
    const rows = report(review, language).split('\n').filter(line => line.startsWith('- '));
    assert.deepEqual(rows, [open, unclear], `${language}: a check's reason stands among the program's words`);
  }
});

test('where only something is in the way that nobody looked at, the opening says in each language that nothing has to be pushed first', () => {
  const review = record({ summary: { unreviewedFiles: 1 } });
  for (const [language, go] of [['en', 'Run `/pr-review --since`; nothing has to be pushed first.'], ['zh-TW', '請執行 `/pr-review --since`，無須先推送。'], ['zh-CN', '请运行 `/pr-review --since`，无需先推送。']]) {
    assert.ok(report(review, language).split('\n\n').includes(go), `${language}: the opening does not say it\n${report(review, language)}`);
  }
});

test('where a finding is in the way beside a file that nobody reviewed, the way on is to fix and push, not that nothing has to be pushed first', () => {
  for (const severity of ['high', 'medium']) {
    const review = record({ dispositions: [reported('F-1', severity)], summary: { unreviewedFiles: 1 } });
    assert.equal(wrapUp(review).way, 'fix', severity);
    assert.match(report(review), /\n\nFix what is in the way, push, then run `\/pr-review --since`\. /, severity);
    assert.doesNotMatch(report(review), /nothing has to be pushed first/, severity);
  }
});
