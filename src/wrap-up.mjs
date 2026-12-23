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
 * `again` are those in the way whose "cannot tell" another check could still settle, with nothing pushed. `leave` is
 * the list that leaves one of those in the way out too, as an example: such a list replaces the saved one.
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
    const finding = { id: row.id, level: LEVELS.includes(said) ? said : 'high', left: without.has(row.id), check: row.check };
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
  const { error, threads } = final.openComments ?? {}, first = blocks.high[0] ?? blocks.medium[0], fix = Boolean(first);
  const ready = !fix && !blocks.files && !blocks.partial && !blocks.newer, barred = unfit(review), whole = Boolean(barred) || blocks.partial;
  return { ready, round: roundOf(review), commit: short(head), now: short(last.head), blocks, beside, again, leave: fix ? [...excluded, first] : [],
    way: ready ? 'push' : fix ? 'fix' : 'look', whole, unfit: barred, asks: !fix && !whole && !blocks.files && blocks.newer === 'unknown',
    since: since ? { review: since.review, commit: since.short, pushed: since.commit !== head, files: since.files, states, fresh } : null,
    comments: error ? { unread: true } : threads?.length ? { threads } : null };
}

const words = {
  en: {
    levels: { high: 'high', medium: 'medium', low: 'low' }, about: words => ` (${words.join(', ')})`, out: 'left out', list: ', ', join: '; ', colon: ': ', end: '.', dash: ' — ', space: ' ', later: ' or later', code: text => ` \`${text}\``, tally: (n, what) => `${n} ${what}`,
    round: number => `Round ${number}`, reviewed: commit => `reviewed up to ${commit}`, before: (commit, review) => ` (the round before: ${commit}, review ${review})`, same: review => `, as review ${review} was: nothing was pushed since`, files: ({ reviewed, carried }) => `${reviewed} file(s) reviewed now, ${carried} carried`,
    earlier: n => `Earlier findings: ${n || 'none'}`, fresh: n => `New findings: ${n || 'none'}`,
    states: { fixed: n => `Fixed (${n})`, partly: n => `Partly fixed (${n})`, open: n => `Still there (${n})`, unclear: n => `Cannot tell, which counts as not fixed (${n})` }, left: 'what is left',
    changed: n => `On code changed in this round, or not shown to be unchanged (${n})`, still: n => `On code not changed in this round (${n})`,
    ready: 'can be wrapped up', notReady: 'cannot be wrapped up yet', nothing: 'nothing is in the way', beside: 'Not in the way, and for you to decide',
    unread: n => `${n} changed file(s) that no pass reviewed`, partial: 'Azure DevOps\' list of the changed files is not shown to be complete',
    moved: now => `newer commits that this review did not see (the PR was at ${now} when it ended)`, unknown: 'whether there are newer commits is not known: the last look at the PR failed',
    unchanged: 'medium on unchanged code', without: 'left out by a person', needsInfo: 'that need more information', gaps: 'checks that a reviewer named as not finished',
    fix: command => `Fix what is in the way, push, then run${command}.`, look: command => `Run${command}; nothing has to be pushed first.`, none: 'It says so when there is nothing newer.', push: command => `After another push, run${command}.`, whole: unfit => ` the same command again for the whole PR${unfit ? ' (`--since` cannot build on this review)' : ''}`,
    leave: ids => `A finding you will not fix can be left out, as long as the comments are not posted: "Adjust findings…" in the terminal panel, or \`/pr-comment --exclude ${ids}\` (the list replaces the saved one).`,
    here: 'The commands go by this conversation\'s current review, which is this one until another review completes or is used here.',
    again: ids => `The check of ${ids} settled nothing: the same command checks again, also with nothing pushed.`, count: 'This is counted from the review\'s record; it is no approval.',
    comments: n => `${n} comment(s) on the PR are still open although every finding they are about was judged fixed, in this round or an earlier one. A model read the code for that and nothing was run, and AZPR closes none itself; look before you do`, unreadable: 'Whether comments about fixed findings are still open on the PR could not be read.',
  },
  tw: {
    levels: { high: '高', medium: '中', low: '低' }, about: words => `（${words.join('，')}）`, out: '已排除', list: '、', join: '；', colon: '：', end: '。', dash: '，', space: '', later: '（或更後面）', code: text => ` \`${text}\``, tally: (n, what) => `${what} ${n}`,
    round: number => `第 ${number} 輪`, reviewed: commit => `審查到 ${commit}`, before: (commit, review) => `（上一輪 ${commit}，審查 ${review}）`, same: review => `，和審查 ${review} 一樣：之後沒有新的推送`, files: ({ reviewed, carried }) => `這次審查 ${reviewed} 個檔案，沿用 ${carried} 個`,
    earlier: n => `先前的發現${n ? ` ${n} 則` : '：沒有'}`, fresh: n => `新發現${n ? ` ${n} 則` : '：沒有'}`,
    states: { fixed: n => `已修正 ${n}`, partly: n => `部分修正 ${n}`, open: n => `還在 ${n}`, unclear: n => `無法判斷 ${n}（當作還沒修好）` }, left: '還差',
    changed: n => `在這次改過，或無法確認沒改過的程式上 ${n}`, still: n => `在這次沒改的程式上 ${n}`,
    ready: '可以收尾', notReady: '還不能收尾', nothing: '沒有擋住收尾的項目', beside: '不擋收尾，要不要處理由你決定',
    unread: n => `${n} 個變更檔沒有審查過`, partial: 'Azure DevOps 給的變更檔清單無法確認是完整的',
    moved: now => `有這份審查沒看到的新 commit（審查結束時 PR 在 ${now}）`, unknown: '不知道有沒有新的 commit，因為最後一次查看 PR 失敗',
    unchanged: '在這次沒改的程式上的「中」', without: '由人排除', needsInfo: '需要更多資訊', gaps: '審查者說沒做完的檢查',
    fix: command => `把擋住的修好、推送，再執行${command}。`, look: command => `執行${command}，不必先推送。`, none: '沒有新的 commit 時，它會直接說沒有。', push: command => `之後再推送時，執行${command}。`, whole: unfit => `同樣的指令，重新審查整個 PR${unfit ? '（`--since` 無法沿用這份審查）' : ''}`,
    leave: ids => `決定不修的，在留言發布之前可以排除：終端面板的「Adjust findings…」，或 \`/pr-comment --exclude ${ids}\`（要一次列全，會取代已存的清單）。`,
    here: '指令作用在這個對話目前的 review，也就是這一份，直到這裡有另一份 review 完成或被使用。',
    again: ids => `${ids} 的檢查沒有結論：同一道指令會再檢查一次，沒有推送也可以。`, count: '這是由審查的紀錄算出來的，不是核准。',
    comments: n => `PR 上還有 ${n} 則留言開著，但它們提到的發現都已判定修正（這一輪或更早）。這是模型讀程式碼的判斷，沒有執行過程式；AZPR 不會自己關閉，關之前先看一眼`, unreadable: 'PR 上已修正的發現，留言是不是還開著，這次讀不到。',
  },
  cn: {
    levels: { high: '高', medium: '中', low: '低' }, about: words => `（${words.join('，')}）`, out: '已排除', list: '、', join: '；', colon: '：', end: '。', dash: '，', space: '', later: '（或更后面）', code: text => ` \`${text}\``, tally: (n, what) => `${what} ${n}`,
    round: number => `第 ${number} 轮`, reviewed: commit => `审查到 ${commit}`, before: (commit, review) => `（上一轮 ${commit}，审查 ${review}）`, same: review => `，和审查 ${review} 一样：之后没有新的推送`, files: ({ reviewed, carried }) => `这次审查 ${reviewed} 个文件，沿用 ${carried} 个`,
    earlier: n => `先前的发现${n ? ` ${n} 则` : '：没有'}`, fresh: n => `新发现${n ? ` ${n} 则` : '：没有'}`,
    states: { fixed: n => `已修复 ${n}`, partly: n => `部分修复 ${n}`, open: n => `还在 ${n}`, unclear: n => `无法判断 ${n}（当作还没修好）` }, left: '还差',
    changed: n => `在这次改过，或无法确认没改过的代码上 ${n}`, still: n => `在这次没改的代码上 ${n}`,
    ready: '可以收尾', notReady: '还不能收尾', nothing: '没有挡住收尾的项目', beside: '不挡收尾，要不要处理由你决定',
    unread: n => `${n} 个变更文件没有审查过`, partial: 'Azure DevOps 给的变更文件清单无法确认是完整的',
    moved: now => `有这份审查没看到的新 commit（审查结束时 PR 在 ${now}）`, unknown: '不知道有没有新的 commit，因为最后一次查看 PR 失败',
    unchanged: '在这次没改的代码上的「中」', without: '由人排除', needsInfo: '需要更多信息', gaps: '审查者说没做完的检查',
    fix: command => `把挡住的修好、推送，再运行${command}。`, look: command => `运行${command}，不必先推送。`, none: '没有新的 commit 时，它会直接说没有。', push: command => `之后再推送时，运行${command}。`, whole: unfit => `同样的命令，重新审查整个 PR${unfit ? '（`--since` 无法沿用这份审查）' : ''}`,
    leave: ids => `决定不修的，在留言发布之前可以排除：终端面板的「Adjust findings…」，或 \`/pr-comment --exclude ${ids}\`（要一次列全，会取代已保存的清单）。`,
    here: '命令作用在这个对话当前的 review，也就是这一份，直到这里有另一份 review 完成或被使用。',
    again: ids => `${ids} 的检查没有结论：同一条命令会再检查一次，没有推送也可以。`, count: '这是由审查的记录算出来的，不是批准。',
    comments: n => `PR 上还有 ${n} 则留言开着，但它们提到的发现都已判定修复（这一轮或更早）。这是模型读代码的判断，没有运行过代码；AZPR 不会自己关闭，关之前先看一眼`, unreadable: 'PR 上已修复的发现，留言是不是还开着，这次读不到。',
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
 * `link` gives the address of one of the PR's threads.
 */
export function renderWrapUp(facts, language, { command, link }) {
  const w = words[pick(language, 'en', 'tw', 'cn')], { blocks, beside } = phrases(facts, w), code = text => `\`${text}\``, { since, again } = facts;
  const named = ({ id, level, left }) => { const about = [...(level ? [w.levels[level]] : []), ...(left ? [w.out] : [])]; return `${id}${about.length ? w.about(about) : ''}`; };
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
  parts.push([w[facts.way](target), ...(facts.leave.length ? [w.leave(facts.leave.join(','))] : []), ...(facts.whole ? [] : again.length ? [w.again(again.join(w.list))] : facts.asks ? [w.none] : []),
    // A command that names no PR and no review is given with what it goes by.
    ...(facts.whole && !facts.leave.length ? [] : [w.here]), w.count].join(w.space));
  if (facts.comments) parts.push(facts.comments.unread ? w.unreadable : `${w.comments(facts.comments.threads.length)}${w.colon.trimEnd()}\n\n${facts.comments.threads.map(({ thread, findings }) => `- ${findings.join(w.list)}${w.colon}${link(thread)}`).join('\n')}`);
  return parts.join('\n\n');
}
