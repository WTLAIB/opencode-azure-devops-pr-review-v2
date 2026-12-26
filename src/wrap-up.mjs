/**
 * Whether the pull request a review is about can be wrapped up: which findings a person still has to deal with, which
 * files and commits nobody reviewed, and what is listed without being in the way. One function decides it (`wrapUp`),
 * from the review's record and a person's adjustments of it and from nothing else: no model is asked, and no request
 * is made. The report, the receipt and the comment preview word its answer (`renderWrapUp`, `wrapUpLine`) and decide
 * nothing themselves.
 *
 * It is a count of what this review found and could settle, and no approval. Nothing here is ever posted to the PR or
 * handed to a model of AZPR.
 */
import { literalPath as literal, pick, sinceRecord, roundOf } from './attribution.mjs';
import { adjustmentsOf, reviewMethod } from './comments.mjs';
import { undecided, unfit } from './since.mjs';

const COMMIT = /^[a-f0-9]{40}$/;
const short = sha => (COMMIT.test(sha ?? '') ? sha.slice(0, 12) : '—');
const LEVELS = Object.freeze(['high', 'medium', 'low']);
// The states of an earlier finding, in the order this section names them.
const STATES = Object.freeze(['fixed', 'partly', 'open', 'unclear']);

/**
 * What a review's record says of wrapping the PR up; null for a review that is not COMPLETE or of no known kind, and for
 * one whose record does not hold what this is counted from (AZPR 0.8.0 and earlier did not save all of it).
 *
 * In the way (`blocks`; `ready` where there is nothing of it):
 * - `high` and `medium`: the IDs of the REPORTED findings that no person left out, at the level in effect: a person's
 *   change, else the review's. A finding of the earlier review counts whatever became of it: partly fixed and "cannot
 *   tell" are not fixed. Left out of them is a medium one on code that the commits since the earlier review did not
 *   change (`unchangedCode` on its row, `markUnchangedCode` in since.mjs), as long as it is new or plainly still there:
 *   nothing said that a part of it was fixed, or that it cannot tell.
 * - `files`: how many of the changed files no pass reviewed. `partial`: Azure DevOps' list of those files is not shown
 *   to be whole.
 * - `newer`: 'moved' where the last look at the PR saw another source commit than the review's, 'unknown' where that
 *   look failed.
 * Not in the way (`beside`): `unchanged` (those medium ones), `low`, `left` (left out by a person), `needsInfo` (how
 * many findings need more information) and `gaps` (a reviewer named work it had not finished).
 * `again` are those in the way whose "cannot tell" another check could still settle, with nothing pushed.
 * How to go on is by `way`: 'fix' where a finding is in the way, 'look' where only something nobody looked at is, 'push'
 * where nothing is and there is only a later push to review. `whole` says that the next review has to be one of the
 * whole PR: `--since` cannot build on this one (`unfit`, why), or it reviews nothing that would show the list whole.
 * `asks`: the next round is run only to learn whether there is a newer commit, and says so where there is none.
 */
export function wrapUp(review) {
  const final = review?.final, summary = final?.coverageSummary, last = final?.freshness, head = review?.snapshot?.head;
  if (!reviewMethod(review) || review.status !== 'COMPLETE' || !Array.isArray(final?.dispositions)) return null;
  if (typeof final.listWhole !== 'boolean' || !Number.isSafeInteger(summary?.unreviewedFiles) || !last || !COMMIT.test(head ?? '')) return null;
  const { excluded, severity } = adjustmentsOf(review), without = new Set(excluded), since = sinceRecord(review.method);
  const blocks = { high: [], medium: [], files: summary.unreviewedFiles, partial: !(final.listWhole && summary.filesComplete === true),
    newer: !COMMIT.test(last.head ?? '') ? 'unknown' : last.head !== head || final.sourceMoved ? 'moved' : '' };
  const beside = { unchanged: [], low: [], left: [], needsInfo: 0, gaps: summary.reasons?.includes('reviewer-gaps') === true };
  const again = [], states = Object.fromEntries(STATES.map(state => [state, []])), fresh = { changed: [], unchanged: [] };
  for (const row of final.dispositions) {
    if (row.status === 'NEEDS_INFO') beside.needsInfo++;
    if (row.status !== 'REPORTED') continue;
    const said = Object.hasOwn(severity, row.id) ? severity[row.id] : row.finding?.severity, unchanged = row.unchangedCode === head;
    const finding = { id: row.id, level: LEVELS.includes(said) ? said : 'high', set: said !== row.finding?.severity, left: without.has(row.id), check: row.check };
    if (row.carried) states[STATES.includes(row.check?.state) ? row.check.state : 'unclear'].push(finding);
    else fresh[unchanged ? 'unchanged' : 'changed'].push(finding);
    if (finding.left) beside.left.push(row.id);
    else if (finding.level === 'low') beside.low.push(row.id);
    // An earlier one is plainly still there where its check said so itself: not where the check said something else and
    // a reviewer reported the finding again.
    else if (finding.level === 'medium' && unchanged && (!row.carried || (row.check?.state === 'open' && !row.check.said))) beside.unchanged.push(row.id);
    else {
      blocks[finding.level].push(row.id);
      if (row.carried && row.check && undecided(row.check)) again.push(row.id);
    }
  }
  if (since) for (const row of since.retired) if (row.review === since.review && row.reason === 'fixed') states.fixed.push({ id: row.id });
  const { error, threads } = final.openComments ?? {}, fix = blocks.high.length > 0 || blocks.medium.length > 0;
  const ready = !fix && !blocks.files && !blocks.partial && !blocks.newer, barred = unfit(review), whole = Boolean(barred) || blocks.partial;
  return { ready, round: roundOf(review), commit: short(head), now: short(last.head), blocks, beside, again,
    way: ready ? 'push' : fix ? 'fix' : 'look', whole, unfit: barred, asks: !fix && !whole && !blocks.files && blocks.newer === 'unknown',
    since: since ? { review: since.review, commit: since.short, pushed: since.commit !== head, files: since.files, states, fresh } : null,
    comments: error ? { unread: true } : threads?.length ? { threads } : null };
}

const words = {
  en: {
    levels: { high: 'high', medium: 'medium', low: 'low' }, about: words => ` (${words.join(', ')})`, set: 'set by a person', out: 'left out', list: ', ', join: '; ', colon: ': ', end: '.', dash: ' — ', space: ' ', later: ' or later', code: text => ` \`${text}\``, tally: (n, what) => `${n} ${what}`,
    round: number => `Round ${number}`, reviewed: commit => `reviewed up to ${commit}`, before: (commit, review) => ` (the round before: ${commit}, review ${review})`, same: review => `, as review ${review} was: nothing was pushed since`, files: ({ reviewed, carried }) => `${reviewed} file(s) reviewed now, ${carried} carried`,
    earlier: n => `Earlier findings: ${n || 'none'}`, fresh: n => `New findings: ${n || 'none'}`,
    states: { fixed: n => `Fixed (${n})`, partly: n => `Partly fixed (${n})`, open: n => `Still there (${n})`, unclear: n => `Cannot tell, which counts as not fixed (${n})` }, left: 'what is left',
    changed: n => `On code changed in this round, or not shown to be unchanged (${n})`, still: n => `On code not changed in this round (${n})`,
    ready: 'can be wrapped up', notReady: 'cannot be wrapped up yet', nothing: 'nothing is in the way', beside: 'Not in the way, and for you to decide',
    unread: n => `${n} changed file(s) that no pass reviewed`, partial: 'Azure DevOps\' list of the changed files is not shown to be complete',
    moved: now => `newer commits that this review did not see (the PR was at ${now} when it ended)`, unknown: 'whether there are newer commits is not known: the last look at the PR failed',
    unchanged: 'medium on unchanged code', without: 'left out by a person', needsInfo: 'that need more information', gaps: 'checks that a reviewer named as not finished',
    fix: command => `Fix what is in the way, push, then run${command}.`, look: command => `Run${command}; nothing has to be pushed first.`, none: 'It says so when there is nothing newer.', push: command => `After another push, run${command}.`, whole: unfit => ` the same command again for the whole PR${unfit ? ' (`--since` cannot build on this review)' : ''}`,
    leave: 'A finding you will not fix can be left out, as long as the comments are not posted: "Adjust findings…" in the terminal panel, or the command under "PR comments" below.',
    here: 'Without a PR URL, the command takes the PR of this conversation\'s current review, which `/pr-comment --list` marks.',
    again: ids => `The check of ${ids} settled nothing: the same command checks again, also with nothing pushed.`, count: 'This is counted from the review\'s record; it is no approval.',
    comments: n => `${n} comment(s) on the PR are still open although every finding they are about was judged fixed, in this round or an earlier one. A model read the code for that and nothing was run, and AZPR closes none itself; look before you do`, unreadable: 'Whether comments about fixed findings are still open on the PR could not be read.',
  },
  tw: {
    levels: { high: '高', medium: '中', low: '低' }, about: words => `（${words.join('，')}）`, set: '人工調整', out: '已排除', list: '、', join: '；', colon: '：', end: '。', dash: '，', space: '', later: '（或之後）', code: text => ` \`${text}\``, tally: (n, what) => `${what} ${n}`,
    round: number => `第 ${number} 輪`, reviewed: commit => `審查至 ${commit}`, before: (commit, review) => `（上一輪 ${commit}，審查 ${review}）`, same: review => `，與審查 ${review} 相同：其後沒有新的推送`, files: ({ reviewed, carried }) => `本次審查 ${reviewed} 個檔案，沿用 ${carried} 個`,
    earlier: n => `先前的發現${n ? ` ${n} 則` : '：無'}`, fresh: n => `新發現${n ? ` ${n} 則` : '：無'}`,
    states: { fixed: n => `已修正 ${n}`, partly: n => `部分修正 ${n}`, open: n => `未修正 ${n}`, unclear: n => `無法判斷 ${n}（視為未修正）` }, left: '尚待修正',
    changed: n => `位於本次已變更，或無法確認是否變更的程式碼 ${n}`, still: n => `位於本次未變更的程式碼 ${n}`,
    ready: '已達結案條件', notReady: '未達結案條件', nothing: '沒有阻擋項目', beside: '非阻擋項目，由你決定是否處理',
    unread: n => `${n} 個變更檔未經審查`, partial: '無法確認 Azure DevOps 提供的變更檔清單是否完整',
    moved: now => `有本審查未涵蓋的新 commit（審查結束時 PR 位於 ${now}）`, unknown: '無法確認是否有新的 commit（最後一次查詢 PR 失敗）',
    unchanged: '位於本次未變更程式碼的「中」', without: '人工排除', needsInfo: '需要更多資訊', gaps: '審查者列出的未完成檢查',
    fix: command => `請修正阻擋項目並推送，再執行${command}。`, look: command => `請執行${command}，無須先推送。`, none: '若沒有新的 commit，AZPR 會直接告知。', push: command => `後續推送新的 commit 後，請執行${command}。`, whole: unfit => `同一指令，重新審查整個 PR${unfit ? '（`--since` 無法沿用本審查）' : ''}`,
    leave: '決定不修正的發現，可在留言發布前排除：使用終端面板的「Adjust findings…」，或下方「PR 留言」中的指令。',
    here: '指令未指定 PR 網址時，審查的是本對話目前 review 所屬的 PR；`/pr-comment --list` 會標示是哪一份。',
    again: ids => `${ids} 的檢查沒有結論：執行同一指令會再次檢查，無須先推送。`, count: '此結果依審查紀錄計算得出，不代表核准。',
    comments: n => `PR 上仍有 ${n} 則留言未關閉，但其涉及的發現均已判定為已修正（本輪或更早）。此為模型閱讀程式碼後的判斷，並未執行程式；AZPR 不會自行關閉留言，關閉前請先確認`, unreadable: '本次無法確認 PR 上已修正發現的相關留言是否仍未關閉。',
  },
  cn: {
    levels: { high: '高', medium: '中', low: '低' }, about: words => `（${words.join('，')}）`, set: '人工调整', out: '已排除', list: '、', join: '；', colon: '：', end: '。', dash: '，', space: '', later: '（或之后）', code: text => ` \`${text}\``, tally: (n, what) => `${what} ${n}`,
    round: number => `第 ${number} 轮`, reviewed: commit => `审查至 ${commit}`, before: (commit, review) => `（上一轮 ${commit}，审查 ${review}）`, same: review => `，与审查 ${review} 相同：其后没有新的推送`, files: ({ reviewed, carried }) => `本次审查 ${reviewed} 个文件，沿用 ${carried} 个`,
    earlier: n => `先前的发现${n ? ` ${n} 则` : '：无'}`, fresh: n => `新发现${n ? ` ${n} 则` : '：无'}`,
    states: { fixed: n => `已修复 ${n}`, partly: n => `部分修复 ${n}`, open: n => `未修复 ${n}`, unclear: n => `无法判断 ${n}（视为未修复）` }, left: '尚待修复',
    changed: n => `位于本次已变更，或无法确认是否变更的代码 ${n}`, still: n => `位于本次未变更的代码 ${n}`,
    ready: '已达结案条件', notReady: '未达结案条件', nothing: '没有阻塞项', beside: '非阻塞项，由你决定是否处理',
    unread: n => `${n} 个变更文件未经审查`, partial: '无法确认 Azure DevOps 提供的变更文件清单是否完整',
    moved: now => `有本审查未涵盖的新 commit（审查结束时 PR 位于 ${now}）`, unknown: '无法确认是否有新的 commit（最后一次查询 PR 失败）',
    unchanged: '位于本次未变更代码的「中」', without: '人工排除', needsInfo: '需要更多信息', gaps: '审查者列出的未完成检查',
    fix: command => `请修复阻塞项并推送，再运行${command}。`, look: command => `请运行${command}，无需先推送。`, none: '若没有新的 commit，AZPR 会直接告知。', push: command => `后续推送新的 commit 后，请运行${command}。`, whole: unfit => `同一命令，重新审查整个 PR${unfit ? '（`--since` 无法沿用本审查）' : ''}`,
    leave: '决定不修复的发现，可在留言发布前排除：使用终端面板的「Adjust findings…」，或下方「PR 留言」中的命令。',
    here: '命令未指定 PR 网址时，审查的是本对话当前 review 所属的 PR；`/pr-comment --list` 会标示是哪一份。',
    again: ids => `${ids} 的检查没有结论：运行同一命令会再次检查，无需先推送。`, count: '此结果依审查记录计算得出，不代表批准。',
    comments: n => `PR 上仍有 ${n} 则留言未关闭，但其涉及的发现均已判定为已修复（本轮或更早）。此为模型阅读代码后的判断，并未运行代码；AZPR 不会自行关闭留言，关闭前请先确认`, unreadable: '本次无法确认 PR 上已修复发现的相关留言是否仍未关闭。',
  },
};

/** What is in the way, and what is listed beside it, each as phrases in the words of one language. */
function phrases({ blocks, beside, now }, w) {
  const of = (what, ids) => (ids.length ? [`${w.tally(ids.length, what)}${w.about([ids.join(w.list)])}`] : []);
  return {
    blocks: [...of(w.levels.high, blocks.high), ...of(w.levels.medium, blocks.medium), ...(blocks.files ? [w.unread(blocks.files)] : []), ...(blocks.partial ? [w.partial] : []),
      ...(blocks.newer === 'moved' ? [w.moved(now)] : blocks.newer ? [w.unknown] : [])],
    beside: [...of(w.unchanged, beside.unchanged), ...of(w.levels.low, beside.low), ...of(w.without, beside.left), ...(beside.needsInfo ? [w.tally(beside.needsInfo, w.needsInfo)] : []), ...(beside.gaps ? [w.gaps] : [])],
  };
}

/**
 * The answer as one line of fixed form, for a receipt and a comment preview, which are in English: the verdict, the
 * round, the commit it is about, what is in the way and what is not.
 */
export function wrapUpLine(facts) {
  const w = words.en, { blocks, beside } = phrases(facts, w), list = rows => (rows.length ? rows.join('; ') : 'nothing');
  return `${facts.ready ? w.ready : w.notReady}; round ${facts.round.number}${facts.round.atLeast ? w.later : ''}; commit ${facts.commit}. In the way: ${list(blocks)}. Not in the way: ${list(beside)}.`;
}

// How much of what is left of a partly fixed finding the opening quotes, as literal text: a check wrote it, and it stands
// among IDs and levels that are the program's. The section on the earlier findings has all of it.
const QUOTED = 160;
const quoted = value => { const line = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''; return line.length > QUOTED ? `${line.slice(0, QUOTED).trimEnd()}…` : line; };

/**
 * The answer as the opening of the review's report, in the report's language: the round and the commits, what became
 * of the earlier findings and where the new ones stand (a review made with `--since`), the verdict, what is listed
 * beside it, how to go on, and the comments on the PR that can be closed. `command` is the one of the next round;
 * `link` gives the address of one of the PR's threads, from its row of the record.
 */
export function renderWrapUp(facts, language, { command, link }) {
  const w = words[pick(language, 'en', 'tw', 'cn')], { blocks, beside } = phrases(facts, w), code = text => `\`${text}\``, { since, again } = facts;
  const named = ({ id, level, set, left }) => { const about = [...(level ? [w.levels[level]] : []), ...(set ? [w.set] : []), ...(left ? [w.out] : [])]; return `${id}${about.length ? w.about(about) : ''}`; };
  const partly = finding => { const rest = quoted(finding.check?.remains); return `${named(finding)}${rest ? `${w.dash}${w.left}${w.colon}${literal(rest)}` : ''}`; };
  const row = (what, findings, say = named, join = w.list) => (findings.length ? [`- ${what(findings.length)}${w.colon}${findings.map(say).join(join)}`] : []);
  const list = (title, rows) => `**${title}**${rows.length ? `\n\n${rows.join('\n')}` : ''}`;
  const parts = [[`**${w.round(facts.round.number)}${facts.round.atLeast ? w.later : ''}**`,
    `${w.reviewed(code(facts.commit))}${!since ? '' : since.pushed ? w.before(code(since.commit), since.review) : w.same(since.review)}`, ...(since ? [w.files(since.files)] : [])].join(' · ')];
  if (since) {
    const { states, fresh } = since;
    parts.push(list(w.earlier(STATES.reduce((sum, state) => sum + states[state].length, 0)), STATES.flatMap(state => row(w.states[state], states[state], state === 'fixed' ? ({ id }) => id : state === 'partly' ? partly : named, state === 'partly' ? w.join : w.list))),
      // With nothing pushed there is no code that this round changed, and none to tell it from.
      since.pushed ? list(w.fresh(fresh.changed.length + fresh.unchanged.length), [...row(w.changed, fresh.changed), ...row(w.still, fresh.unchanged)])
        : `**${w.fresh(fresh.changed.length)}**${fresh.changed.length ? `${w.colon}${fresh.changed.map(named).join(w.list)}` : ''}`);
  }
  const verdict = facts.ready ? w.ready : w.notReady, target = facts.whole ? w.whole(facts.unfit) : w.code(command);
  parts.push(`**${verdict[0].toUpperCase()}${verdict.slice(1)}**${w.colon}${blocks.length ? blocks.join(w.join) : w.nothing}${w.end}`);
  if (beside.length) parts.push(`${w.beside}${w.colon}${beside.join(w.join)}${w.end}`);
  // What to do stands by itself. What the short command takes without a URL and what this count is come after it.
  parts.push([w[facts.way](target), ...(facts.whole ? [] : again.length ? [w.again(again.join(w.list))] : facts.asks ? [w.none] : []), ...(facts.way === 'fix' ? [w.leave] : [])].join(w.space));
  parts.push([...(facts.whole ? [] : [w.here]), w.count].join(w.space));
  if (facts.comments) parts.push(facts.comments.unread ? w.unreadable : `${w.comments(facts.comments.threads.length)}${w.colon.trimEnd()}\n\n${facts.comments.threads.map(row => `- ${row.findings.join(w.list)}${w.colon}<${link(row)}>`).join('\n')}`);
  return parts.join('\n\n');
}
