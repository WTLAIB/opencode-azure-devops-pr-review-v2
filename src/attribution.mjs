import { ROLES, MAX_ARCHIVE_MEGABYTES, REPOSITORY, isModelReference } from './config.mjs';
// Deterministic attribution from invoked reviewer stages, not model-authored claims.
// `comment` is the disclosure line that AZPR 0.5.0 to 0.6.1 wrote on comments of a verified review saved by 0.4.x,
// and `quick` the method they named for a quick review of 0.4.x: nothing writes them any more, but comments on a
// PR carry them, so they stay as they were for the reader of such a comment (`commentAttributionLine`).
// `reviewers` names the method of every review of this pipeline.
// The Chinese texts, here and in wrap-up.mjs, are the written language of a work document, not spoken phrases.
const vocabulary = {
  en: { title: 'AI review provenance', disclaimer: 'AI-generated review, not human approval. Posting through a user account does not imply that person verified these conclusions.',
    roles: { 'fix-check': 'Fix check', review: 'Review', dedupe: 'Duplicate check', rating: 'Severity rating' }, pass: n => ` (pass ${n})`, stage: 'Stage', model: 'Selected provider/model ID', sessions: 'Sessions', count: 'Findings reported', dispositions: 'Finding dispositions', finding: 'Finding', result: 'Result', merged: 'Merged into',
    note: 'IDs identify the models selected in OpenCode, not independently verified provider backend identities. Host auxiliary models and the original chat model are not part of this ledger.', comment: 'AI-generated review; not human review or approval. Models:',
    method: { one: 'One reviewer session per shard reviewed the changed files.', several: n => `${n} independent reviewer passes reviewed the changed files, each shard in a session of its own.`,
      oneAsked: 'One reviewer session per shard was asked to review the changed files.', severalAsked: n => `${n} independent reviewer passes were asked to review the changed files, each shard in a session of its own.`,
      failed: (count, of) => `${count} of the ${of} reviewer sessions failed or gave no usable review; the coverage says what that left unreviewed.`,
      checks: 'Each reviewer checked its own findings against the source it read, and the runtime checked the form and source of every reported finding.',
      unchecked: 'No reviewer session gave a usable review, so the findings on record are observations that nothing checked.',
      checksSome: 'Each reviewer session that gave a usable review checked its own findings against the source it read, and the runtime checked the form and source of every reported finding.',
      dedupe: 'A duplicate check merged repeated reports of one defect.', dedupeNone: 'A duplicate check compared what different sessions reported in one file and merged nothing.',
      dedupeFailed: count => `The duplicate check of ${count} file(s) failed, so their findings may repeat each other.`,
      rated: 'A rating session with read access to the source set the severities, without being shown the reviewers\' levels.', ratedFromText: 'A rating session without tools set the severities from the finding texts alone.', kept: count => `${count} finding(s) got no usable rating and keep their reviewer's level.`, unrated: 'The severities are the reviewers\' own.',
      end: 'No separate verification ran, and nothing was decided by voting.',
      since: { lead: (review, commit, reviewed, carried) => `This review builds on review ${review} of commit ${commit}. ${reviewed} changed file(s) were reviewed now; ${carried} changed file(s) are carried from that review as it covered them.`,
        none: (review, commit, carried) => `This review builds on review ${review} of commit ${commit}. No file had to be reviewed now, so no reviewer ran: ${carried} changed file(s) are carried from that review as it covered them.`,
        checked: (findings, sessions) => `${findings} finding(s) of that review were checked in ${sessions} session(s) of their own, which were asked to compare the source at the commit each was reported at with the source at this one. The check ran no code, and nothing verified it: for a correction, the runtime confirmed only that lines it names changed.`,
        checkFailed: count => `${count} of those sessions failed or gave no usable answer; their findings count as not fixed.`,
        one: 'One reviewer session per shard reviewed the files reviewed now.', several: n => `${n} independent reviewer passes reviewed the files reviewed now, each shard in a session of its own.`,
        oneAsked: 'One reviewer session per shard was asked to review the files reviewed now.', severalAsked: n => `${n} independent reviewer passes were asked to review the files reviewed now, each shard in a session of its own.`,
        checks: 'Each reviewer of this run checked its own findings against the source it read, and the runtime checked the form and source of every finding this run reported.',
        checksSome: 'Each reviewer session of this run that gave a usable review checked its own findings against the source it read, and the runtime checked the form and source of every finding this run reported.',
        rated: 'A rating session with read access to the source set the severities of the findings this run reported, without being shown the reviewers\' levels; an earlier finding keeps the level it had.',
        ratedFromText: 'A rating session without tools set the severities of the findings this run reported, from their texts alone; an earlier finding keeps the level it had.',
        unrated: 'The findings this run reported have their reviewers\' own severities; an earlier finding keeps the level it had.', level: 'An earlier finding keeps the level it had.' } },
    lead: 'AI-generated review; not human review or approval. ', quick: 'Review method: quick review, not independently verified', reviewers: 'Review method: findings checked by their reviewer against the source, no separate verification',
    sinceReviewers: 'Review method: findings checked by their reviewer against the source, in this review or in an earlier review of this PR that it builds on; no separate verification',
    coverage: 'coverage incomplete', models: 'Models:', separator: '; ', end: '. ' },
  tw: { title: 'AI 審查來源', disclaimer: '本報告由 AI 產生，不代表人工核准。使用個人帳號發布，不表示該使用者已驗證這些結論。',
    roles: { 'fix-check': '修正檢查', review: '審查', dedupe: '重複檢查', rating: '嚴重度評定' }, pass: n => `（第 ${n} 次）`, stage: '階段', model: '實際選用的 provider/model ID', sessions: '工作階段數', count: '回報問題數', dispositions: '問題處置', finding: '問題', result: '結果', merged: '合併至',
    note: '此處記錄 OpenCode 實際選用的模型 ID，不是對供應商後端模型身分的獨立驗證；不包含主對話及宿主的輔助模型。', comment: 'AI 審查，非人工審查或核准。模型：',
    method: { one: '每個分片的變更檔由一個審查工作階段審查。', several: n => `變更檔經 ${n} 次獨立審查，每個分片各使用一個工作階段。`,
      oneAsked: '每個分片的變更檔交由一個審查工作階段審查。', severalAsked: n => `變更檔已安排 ${n} 次獨立審查，每個分片各使用一個工作階段。`,
      failed: (count, of) => `${of} 個審查工作階段中有 ${count} 個失敗或沒有可用的審查結果；因此未審查的部分見覆蓋範圍。`,
      checks: '審查者依其讀取的原始碼自行查證發現，runtime 檢查每則回報發現的形式與來源。',
      unchecked: '沒有任何審查工作階段提供可用的審查結果，紀錄中的發現僅為未經查證的觀察。',
      checksSome: '提供可用審查結果的工作階段依其讀取的原始碼自行查證發現，runtime 檢查每則回報發現的形式與來源。',
      dedupe: '重複檢查合併了同一個缺陷的重複回報。', dedupeNone: '重複檢查比對了不同工作階段在同一檔案回報的發現，未合併任何發現。',
      dedupeFailed: count => `${count} 個檔案的重複檢查失敗，這些檔案的發現可能彼此重複。`,
      rated: '嚴重度由獨立的評定工作階段評定；該工作階段可讀取原始碼，但不會看到審查者評定的等級。', ratedFromText: '嚴重度由一個不具工具的評定工作階段評定，僅依據發現的文字。', kept: count => `${count} 則發現沒有可用的評定，沿用審查者評定的等級。`, unrated: '嚴重度由審查者自行評定。',
      end: '沒有另外的驗證，也不是多數決。',
      since: { lead: (review, commit, reviewed, carried) => `本審查沿用 commit ${commit} 的審查 ${review}。本次審查 ${reviewed} 個變更檔；另有 ${carried} 個變更檔沿用該審查的覆蓋結果。`,
        none: (review, commit, carried) => `本審查沿用 commit ${commit} 的審查 ${review}。本次沒有需要審查的檔案，因此未啟動審查者：${carried} 個變更檔沿用該審查的覆蓋結果。`,
        checked: (findings, sessions) => `該審查的 ${findings} 則發現由 ${sessions} 個獨立的工作階段檢查，並要求其比對回報當時與目前這兩個 commit 的原始碼。此項檢查未執行程式，也沒有另外的驗證：對於修正，runtime 僅確認其指出的行確實有變動。`,
        checkFailed: count => `其中 ${count} 個工作階段失敗或沒有可用的答案；相關發現視為未修正。`,
        one: '本次審查的檔案，每個分片由一個審查工作階段審查。', several: n => `本次審查的檔案經 ${n} 次獨立審查，每個分片各使用一個工作階段。`,
        oneAsked: '本次審查的檔案，每個分片交由一個審查工作階段審查。', severalAsked: n => `本次審查的檔案已安排 ${n} 次獨立審查，每個分片各使用一個工作階段。`,
        checks: '本次的審查者依其讀取的原始碼自行查證發現，runtime 檢查本次回報的每則發現的形式與來源。',
        checksSome: '本次提供可用審查結果的工作階段依其讀取的原始碼自行查證發現，runtime 檢查本次回報的每則發現的形式與來源。',
        rated: '本次回報的發現，嚴重度由獨立的評定工作階段評定；該工作階段可讀取原始碼，但不會看到審查者評定的等級。先前的發現維持原等級。',
        ratedFromText: '本次回報的發現，嚴重度由一個不具工具的評定工作階段評定，僅依據發現的文字；先前的發現維持原等級。',
        unrated: '本次回報的發現，嚴重度由審查者自行評定；先前的發現維持原等級。', level: '先前的發現維持原等級。' } },
    lead: 'AI 審查，非人工審查或核准。', quick: '審查方式：快速審查，未經獨立驗證', reviewers: '審查方式：發現由審查者依原始碼自行查證，沒有另外的驗證',
    sinceReviewers: '審查方式：發現由審查者依原始碼自行查證（這次審查，或它沿用的同一個 PR 先前的審查），沒有另外的驗證',
    coverage: '覆蓋不完整', models: '模型：', separator: '；', end: '。' },
  cn: { title: 'AI 审查来源', disclaimer: '本报告由 AI 产生，不代表人工批准。使用个人账号发布，不表示该用户已验证这些结论。',
    roles: { 'fix-check': '修正检查', review: '审查', dedupe: '重复检查', rating: '严重度评定' }, pass: n => `（第 ${n} 次）`, stage: '阶段', model: '实际选用的 provider/model ID', sessions: '会话数', count: '报告问题数', dispositions: '问题处置', finding: '问题', result: '结果', merged: '合并至',
    note: '此处记录 OpenCode 实际选用的模型 ID，不是对供应商后端模型身份的独立验证；不包含主对话及宿主的辅助模型。', comment: 'AI 审查，非人工审查或批准。模型：',
    method: { one: '每个分片的变更文件由一个审查会话审查。', several: n => `变更文件经 ${n} 次独立审查，每个分片各使用一个会话。`,
      oneAsked: '每个分片的变更文件交由一个审查会话审查。', severalAsked: n => `变更文件已安排 ${n} 次独立审查，每个分片各使用一个会话。`,
      failed: (count, of) => `${of} 个审查会话中有 ${count} 个失败或没有可用的审查结果；因此未审查的部分见覆盖范围。`,
      checks: '审查者依其读取的源码自行查证发现，runtime 检查每则报告发现的形式与来源。',
      unchecked: '没有任何审查会话提供可用的审查结果，记录中的发现仅为未经查证的观察。',
      checksSome: '提供可用审查结果的会话依其读取的源码自行查证发现，runtime 检查每则报告发现的形式与来源。',
      dedupe: '重复检查合并了同一个缺陷的重复报告。', dedupeNone: '重复检查比对了不同会话在同一文件报告的发现，未合并任何发现。',
      dedupeFailed: count => `${count} 个文件的重复检查失败，这些文件的发现可能彼此重复。`,
      rated: '严重度由独立的评定会话评定；该会话可读取源码，但不会看到审查者评定的等级。', ratedFromText: '严重度由一个不具工具的评定会话评定，仅依据发现的文字。', kept: count => `${count} 则发现没有可用的评定，沿用审查者评定的等级。`, unrated: '严重度由审查者自行评定。',
      end: '没有另外的验证，也不是多数决。',
      since: { lead: (review, commit, reviewed, carried) => `本审查沿用 commit ${commit} 的审查 ${review}。本次审查 ${reviewed} 个变更文件；另有 ${carried} 个变更文件沿用该审查的覆盖结果。`,
        none: (review, commit, carried) => `本审查沿用 commit ${commit} 的审查 ${review}。本次没有需要审查的文件，因此未启动审查者：${carried} 个变更文件沿用该审查的覆盖结果。`,
        checked: (findings, sessions) => `该审查的 ${findings} 则发现由 ${sessions} 个独立的会话检查，并要求其比对报告当时与目前这两个 commit 的源码。此项检查未运行代码，也没有另外的验证：对于修复，runtime 仅确认其指出的行确实有变动。`,
        checkFailed: count => `其中 ${count} 个会话失败或没有可用的答案；相关发现视为未修复。`,
        one: '本次审查的文件，每个分片由一个审查会话审查。', several: n => `本次审查的文件经 ${n} 次独立审查，每个分片各使用一个会话。`,
        oneAsked: '本次审查的文件，每个分片交由一个审查会话审查。', severalAsked: n => `本次审查的文件已安排 ${n} 次独立审查，每个分片各使用一个会话。`,
        checks: '本次的审查者依其读取的源码自行查证发现，runtime 检查本次报告的每则发现的形式与来源。',
        checksSome: '本次提供可用审查结果的会话依其读取的源码自行查证发现，runtime 检查本次报告的每则发现的形式与来源。',
        rated: '本次报告的发现，严重度由独立的评定会话评定；该会话可读取源码，但不会看到审查者评定的等级。先前的发现维持原等级。',
        ratedFromText: '本次报告的发现，严重度由一个不具工具的评定会话评定，仅依据发现的文字；先前的发现维持原等级。',
        unrated: '本次报告的发现，严重度由审查者自行评定；先前的发现维持原等级。', level: '先前的发现维持原等级。' } },
    lead: 'AI 审查，非人工审查或批准。', quick: '审查方式：快速审查，未经独立验证', reviewers: '审查方式：发现由审查者依源码自行查证，没有另外的验证',
    sinceReviewers: '审查方式：发现由审查者依源码自行查证（这次审查，或它沿用的同一个 PR 先前的审查），没有另外的验证',
    coverage: '覆盖不完整', models: '模型：', separator: '；', end: '。' },
};
// Fixed coverage reasons for the summary disclosure; reviewer text never goes there.
const coverageWords = {
  en: { files: n => `${n} changed file(s) not reviewed`, atLeast: n => `at least ${n} changed file(s) not reviewed`, 'partial-file-list': 'Azure DevOps returned a partial change list', 'reviewer-gaps': 'the reviewer reported unfinished checks', 'shard-failed': 'a review session failed', join: '; ' },
  tw: { files: n => `${n} 個變更檔未審查`, atLeast: n => `至少 ${n} 個變更檔未審查`, 'partial-file-list': 'Azure DevOps 只回傳部分變更清單', 'reviewer-gaps': '審查者回報有未完成的檢查', 'shard-failed': '有審查工作階段失敗', join: '、' },
  cn: { files: n => `${n} 个变更文件未审查`, atLeast: n => `至少 ${n} 个变更文件未审查`, 'partial-file-list': 'Azure DevOps 只返回部分变更清单', 'reviewer-gaps': '审查者报告有未完成的检查', 'shard-failed': '有审查会话失败', join: '、' },
};
function words(language) {
  if (!/^zh(?:-|$)/i.test(language)) return vocabulary.en;
  return new Intl.Locale(language).maximize().script === 'Hant' ? vocabulary.tw : vocabulary.cn;
}
export const pick = (language, en, tw, cn) => words(language) === vocabulary.tw ? tw : words(language) === vocabulary.cn ? cn : en;

const REVIEW_ID = /^[a-f0-9]{8}$/, COMMIT = /^[a-f0-9]{40}$/, FINDING = /^[A-Za-z]+-\d+$/;
const count = value => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
// What a finding of the review that a `--since` review builds on can be in it, in the order a person reads them:
// what is left to do first.
const EARLIER_STATES = Object.freeze(['open', 'partly', 'unclear', 'fixed']);
/**
 * What the method of a review made with `--since` says of the review it builds on (`method.since`), as far as text
 * is made of it: the earlier review's ID and commit by their form (`namesEarlier`), and the counts as numbers. null
 * for every other method, and for a record whose ID or commit is not of that form: nothing is said of such a one,
 * and it is no review of a known kind (`reviewMethod`).
 */
export function sinceRecord(method) {
  const since = method?.kind === 'reviewers' && madeSince(method) ? method.since : null;
  if (!namesEarlier(since)) return null;
  return { review: since.review, commit: since.commit, short: since.commit.slice(0, 12),
    round: Number.isSafeInteger(since.round) && since.round > 0 ? { number: since.round, atLeast: since.roundAtLeast === true } : null,
    files: { reviewed: count(since.files?.reviewed), carried: count(since.files?.carried) },
    findings: Object.fromEntries([...EARLIER_STATES, 'new'].map(key => [key, count(since.findings?.[key])])),
    check: Object.fromEntries(['findings', 'sessions', 'failed', 'undecided'].map(key => [key, count(since.check?.[key])])),
    retired: (Array.isArray(since.retired) ? since.retired : []).filter(row => row && typeof row === 'object' && typeof row.id === 'string' && FINDING.test(row.id)),
    models: (Array.isArray(since.models) ? since.models : []).filter(isModelReference) };
}

/**
 * Which round of its chain a review is, by its own record alone: the first where it was made without `--since`, else the
 * one that record names. AZPR 0.6.0 to 0.8.0 named none: such a review is the second round or a later one where it
 * was made after a push, and the first or a later one where it was made at the commit of the review it builds on.
 */
export function roundOf({ method, snapshot }) {
  const since = sinceRecord(method);
  return since ? since.round ?? { number: since.commit === snapshot?.head ? 1 : 2, atLeast: true } : { number: 1, atLeast: false };
}

/**
 * Whether a method is that of a review made with `--since`: version 3, whose earlier findings were each checked
 * against the source (fix-check.mjs), or version 2 of AZPR 0.6.0 to 0.7.2, which carried or retired them by whether
 * their lines had changed. Every reader that asks for such a review asks here.
 */
export const madeSince = method => method?.version === 2 || method?.version === 3;

/**
 * Whether a value is what a review made with `--since` says of the review it builds on, as far as any reader goes
 * by it: an object that names that review and its commit, each a string of its form. `reviewMethod` (comments.mjs)
 * and `sinceRecord` both ask here, so that a record is such a review for every rule and every text, or for none.
 */
export function namesEarlier(since) {
  return since !== null && typeof since === 'object'
    && typeof since.review === 'string' && REVIEW_ID.test(since.review) && typeof since.commit === 'string' && COMMIT.test(since.commit);
}

/**
 * The PR comments section of a COMPLETE review. `after` ({ mode, source }) is
 * the comment step that follows this review automatically (afterReview or the
 * command's flag); the manual commands stay valid either way. `examples` are
 * the commands that adjust this review's findings (`adjustExamples` in
 * comments.mjs): without one there is nothing to adjust, and no row says how.
 */
export function renderCommentActions(id, language, after, { unsaved = false, carried = '', examples = [] } = {}) {
  const source = after ? `\`${after.source}\`` : '';
  // A review made with `--since` that took over a person's adjustments (`carried`: the review they were taken over from) is
  // posted only from a preview planned with them: the publication that would follow it by itself plans that preview.
  const from = REVIEW_ID.test(carried) ? carried : '';
  const automatic = from && after?.mode === 'publish' ? pick(language,
    `**Automatic publication** (${source}): this review carries a person's adjustments from review ${from}, so nothing is posted automatically. AZPR now plans a comment preview with them, as a separate command with its own receipt; posting that preview is a person's.`,
    `**自動發布**（${source}）：本審查含有自審查 ${from} 帶入的人工調整，因此不會自動發布。AZPR 接著以另一道指令依這些調整規劃留言預覽，並另送收據；是否發布該預覽由人工決定。`,
    `**自动发布**（${source}）：本审查含有自审查 ${from} 带入的人工调整，因此不会自动发布。AZPR 接着以另一条命令依这些调整规划留言预览，并另送回执；是否发布该预览由人工决定。`)
    : after?.mode === 'preview' ? pick(language,
    `**Automatic preview** (${source}): AZPR now plans a comment preview as a separate command with its own receipt; nothing is posted. A review without findings to comment on gets no preview.`,
    `**自動預覽**（${source}）：AZPR 接著以另一道指令規劃留言預覽，並另送收據；不會發布。沒有可留言的發現時不會預覽。`,
    `**自动预览**（${source}）：AZPR 接着以另一条命令规划留言预览，并另送回执；不会发布。没有可留言的发现时不会预览。`)
    : after?.mode === 'publish' ? pick(language,
      `**Automatic publication** (${source}): AZPR now plans the comments and posts them as the PAT owner, as a separate command with its own receipt. A comment with an @mention, an image, embedded content, hidden text or a script link waits in the preview for a person while the others are posted, and nothing new is posted when every finding is already discussed on the PR. Nothing is posted if the source commit it reads is not the reviewed one: the preview then waits for a person. A review without findings to comment on gets no comments.`,
      `**自動發布**（${source}）：AZPR 接著以另一道指令規劃留言，並以 PAT 擁有者的身分發布，另送收據。含 @提及、圖片、嵌入內容、隱藏文字或指令碼連結的留言會保留在預覽中等待人工確認，其餘照常發布；所有發現在 PR 上均已有討論時，不再發布。讀取到的原始碼 commit 與審查的 commit 不同時，不發布任何內容，預覽保留供人工決定。沒有可留言的發現時不會留言。`,
      `**自动发布**（${source}）：AZPR 接着以另一条命令规划留言，并以 PAT 拥有者的身份发布，另送回执。含 @提及、图片、嵌入内容、隐藏文字或脚本链接的留言会保留在预览中等待人工确认，其余照常发布；所有发现在 PR 上均已有讨论时，不再发布。读取到的源码 commit 与审查的 commit 不同时，不发布任何内容，预览保留供人工决定。没有可留言的发现时不会留言。`)
      : after ? pick(language, `Automatic comments are off for this review (${source}).`, `本審查不會自動留言（${source}）。`, `本审查不会自动留言（${source}）。`) : '';
  // The short commands come first: a person should not have to find or type the review ID. The
  // ID form stays, since a short command copied from an old receipt acts on the current review.
  const [heading, preview, adjust, publish, current, retention] = pick(language,
    ['PR comments', 'Preview the comments (a model runs; nothing is posted)', 'Leave findings out or change a level, with the IDs of the report (each list replaces the saved one), then read the new preview', 'Post the saved preview as the PAT owner',
      `These commands need no review ID: they act on this conversation's current review, which is this one until another review completes or is used here. To act on this review later, add its ID, for example \`/pr-comment ${id} --publish\`; \`/pr-comment --list\` shows the saved reviews and \`/pr-comment --help\` every option.`,
      'Reviews and previews are saved privately (latest 20) and survive an OpenCode restart, unless the receipt says that a save failed. Publishing skips comments that already exist on the PR, so it is safe to run again.'],
    ['PR 留言', '預覽留言（會使用模型，不會發布）', '排除發現或調整嚴重度（使用報告中的 ID；新的清單會取代已保存的清單），再檢視新的預覽', '以 PAT 擁有者的身分發布已保存的預覽',
      `這些指令不需要 review ID：會作用於本對話目前的 review，即本份，直到本對話有另一份 review 完成或被使用。之後要指定本份時，請加上 ID，例如 \`/pr-comment ${id} --publish\`；\`/pr-comment --list\` 列出保存的 review，\`/pr-comment --help\` 列出所有選項。`,
      'Review 與預覽保存於私有目錄（最近 20 份），重新啟動 OpenCode 後仍可使用，除非收據註明保存失敗。發布時會略過 PR 上已存在的留言，可安全地重新執行。'],
    ['PR 留言', '预览留言（会使用模型，不会发布）', '排除发现或调整严重度（使用报告中的 ID；新的清单会取代已保存的清单），再查看新的预览', '以 PAT 拥有者的身份发布已保存的预览',
      `这些命令不需要 review ID：会作用于本对话当前的 review，即本份，直到本对话有另一份 review 完成或被使用。之后要指定本份时，请加上 ID，例如 \`/pr-comment ${id} --publish\`；\`/pr-comment --list\` 列出保存的 review，\`/pr-comment --help\` 列出所有选项。`,
      'Review 与预览保存于私有目录（最近 20 份），重新启动 OpenCode 后仍可使用，除非回执注明保存失败。发布时会略过 PR 上已存在的留言，可安全地重新运行。']);
  // A review that could not be saved does not survive a restart, whatever the rest says of reviews.
  const kept = !unsaved ? retention : pick(language,
    'This review could not be saved, so it is kept in this OpenCode process only: after a restart, `/pr-comment` does not find it. Publishing skips comments that already exist on the PR, so it is safe to run again.',
    '本份 review 未能保存，僅存在於目前的 OpenCode 程序中：重新啟動後，`/pr-comment` 將無法找到本份 review。發布時會略過 PR 上已存在的留言，可安全地重新執行。',
    '本份 review 未能保存，仅存在于当前的 OpenCode 进程中：重新启动后，`/pr-comment` 将无法找到本份 review。发布时会略过 PR 上已存在的留言，可安全地重新运行。');
  // Said where the commands are listed: the comments of such a review are previewed first and posted from that preview.
  const adjusted = !from ? '' : pick(language,
    `This review carries a person's adjustments from review ${from} (the preview states them): preview its comments first, then post from that preview; \`/pr-comment --publish\` without a preview is refused. \`/pr-comment --reset\` lifts the adjustments.\n\n`,
    `本審查含有自審查 ${from} 帶入的人工調整（預覽會列出）：請先預覽留言，再從該預覽發布；沒有預覽時，\`/pr-comment --publish\` 會被拒絕。\`/pr-comment --reset\` 可取消這些調整。\n\n`,
    `本审查含有自审查 ${from} 带入的人工调整（预览会列出）：请先预览留言，再从该预览发布；没有预览时，\`/pr-comment --publish\` 会被拒绝。\`/pr-comment --reset\` 可取消这些调整。\n\n`);
  return `## ${heading}\n\n${automatic ? `${automatic}\n\n` : ''}- ${preview}: \`/pr-comment\`\n${examples.length ? `- ${adjust}: ${examples.map(command => `\`${command}\``).join(', ')}\n` : ''}- ${publish}: \`/pr-comment --publish\`\n\n${adjusted}${current}\n\n${kept}`;
}

/**
 * Which review a comment command acted on, so a command without an ID is
 * checked at a glance: the PR by its number and repository, which come from
 * the URL the person typed. The PR's title is text from the PR and stays
 * inside the report's data block, never in a notice line.
 */
export function describeReview(review) {
  const snapshot = review?.snapshot ?? {};
  return `review ${review.id} (/pr-${review.profile}) of PR #${snapshot.prId ?? '?'}${snapshot.project && snapshot.repository ? ` in ${snapshot.project}/${snapshot.repository}` : ''}`;
}

/**
 * The name of a conversation whose first AZPR command names a PR, where nobody named it yet: the PR by its
 * number and repository, which come from the URL the person typed. The PR's own title is text from the PR
 * and is not used.
 */
export function conversationTitle(target) {
  return `AZPR: PR #${target.pullRequestId} (${String(target.repository).slice(0, 60)})`;
}

/**
 * A run's stages in an order of their own, for everything a person sees: the run records a stage when OpenCode
 * has created its session, and sessions that start side by side are created in whichever order the host answers.
 * By the stage's place in the pipeline, the reviewer's pass and the label (shard, page; numbers by value). The
 * sessions of one label (a stage's attempts, and for a planning page each continuation with its own attempts)
 * ran one after another, so they keep the order in which they were recorded.
 */
export function stagesInOrder(stages) {
  const slot = role => (typeof ROLES[role]?.slot === 'number' ? ROLES[role].slot : 0);
  const parts = label => String(label ?? '').match(/\d+|\D+/g) ?? [];
  const byLabel = (x, y) => {
    const a = parts(x), b = parts(y);
    for (let index = 0; index < Math.min(a.length, b.length); index++) {
      const numbers = /^\d/.test(a[index]) && /^\d/.test(b[index]);
      const order = numbers ? Number(a[index]) - Number(b[index]) : a[index] < b[index] ? -1 : a[index] > b[index] ? 1 : 0;
      if (order) return order;
    }
    return a.length - b.length;
  };
  return stages.map((stage, index) => ({ stage, index })).sort((x, y) =>
    (ROLES[x.stage.role]?.order ?? 9) - (ROLES[y.stage.role]?.order ?? 9) || slot(x.stage.role) - slot(y.stage.role) ||
    byLabel(x.stage.label, y.stage.label) || x.index - y.index).map(item => item.stage);
}

/**
 * A stage as a person reads it, in its session's title and in progress notices: the stage, then in parentheses
 * which of its sessions this is (the reviewer and the part of the files, the page, the batch), then its attempt.
 * Plain words on purpose: "pass" read like a test that passed, and "shard" said nothing to people. The attempt
 * follows the parentheses, so that a name sorts before the names of its later attempts.
 */
export function stageName(name, label = '', attempt = 1) {
  return `${name}${label ? ` (${label})` : ''}${attempt > 1 ? `, attempt ${attempt}` : ''}`;
}

/** Models per role, aggregated over shards and retries: the passes in their order, then the duplicate check and the rating. */
export function reviewProvenance(run) {
  const rows = new Map();
  for (const stage of run.stages) {
    const order = ROLES[stage.role]?.order;
    if (order === undefined || stage.status === 'FAILED') continue;
    const key = `${stage.role}\n${stage.model}`;
    const row = rows.get(key) ?? { role: stage.role, model: stage.model, sessions: 0, findings: 0 };
    row.sessions++;
    row.findings += stage.result?.findings?.length ?? 0;
    rows.set(key, row);
  }
  const position = role => (typeof ROLES[role].slot === 'number' ? ROLES[role].slot : 0);
  return { mode: run.profile, stages: [...rows.values()].sort((a, b) => ROLES[a.role].order - ROLES[b.role].order || position(a.role) - position(b.role)) };
}

/**
 * How a review of this pipeline produced its findings, in fixed sentences, from the method its record states:
 * what ran, and what of it failed. A sentence says only what the record holds: sessions that failed, a
 * duplicate check that merged, merged nothing or failed, a rating that set every level, some or none.
 */
/** Whether a review of this version had a session that gave a usable review; a record without passes is taken as it was. */
export const answered = final => !Array.isArray(final?.method?.passes) || final.method.passes.some(pass => (pass.sessions ?? 0) > (pass.failed ?? 0));

export function methodText(method, language) {
  const m = words(language).method, passes = method?.passes ?? [], check = method?.duplicateCheck ?? {}, rating = method?.rating ?? {};
  const sessions = passes.reduce((sum, pass) => sum + (pass.sessions ?? 0), 0), failed = passes.reduce((sum, pass) => sum + (pass.failed ?? 0), 0);
  const checked = (check.groups ?? 0) - (check.failed ?? 0);
  // How the rating judged is on record too (`basis`): one of a version before 0.10.0 knew the findings' texts alone.
  const rated = rating.state && rating.state !== 'off' && rating.rated > 0, ratedAs = rating.basis === 'source' ? 'rated' : 'ratedFromText';
  // The passes reviewed the files where every session gave a usable review; otherwise they were asked to, and
  // only the sessions that gave one checked their findings (none, where no session did).
  const ok = answered({ method }), all = ok && !failed;
  // A review that builds on an earlier one says so first, and says of this run only what this run did: how many of
  // the earlier findings were checked, and that its reviewers reviewed the files reviewed now and checked and rated
  // the findings this run reported. Without a reviewer (no file had to be reviewed) it says that.
  const since = sinceRecord(method);
  if (since) {
    const v = m.since, { findings, sessions: asked, failed: lost } = since.check;
    const earlier = [...(asked ? [v.checked(findings, asked)] : []), ...(lost ? [v.checkFailed(lost)] : [])];
    if (!sessions) return [v.none(since.review, since.short, since.files.carried), ...earlier, v.level, m.end].join(pick(language, ' ', '', ''));
    return [v.lead(since.review, since.short, since.files.reviewed, since.files.carried), ...earlier,
      passes.length > 1 ? (all ? v.several : v.severalAsked)(passes.length) : all ? v.one : v.oneAsked, ...(failed ? [m.failed(failed, sessions)] : []), all ? v.checks : v.checksSome,
      ...(check.merged ? [m.dedupe] : checked > 0 ? [m.dedupeNone] : []), ...(check.failed ? [m.dedupeFailed(check.failed)] : []),
      rated ? v[ratedAs] : v.unrated, ...(rated && rating.kept ? [m.kept(rating.kept)] : []), m.end].join(pick(language, ' ', '', ''));
  }
  return [passes.length > 1 ? (all ? m.several : m.severalAsked)(passes.length) : all ? m.one : m.oneAsked, ...(failed ? [m.failed(failed, sessions)] : []), !ok ? m.unchecked : all ? m.checks : m.checksSome,
    ...(check.merged ? [m.dedupe] : checked > 0 ? [m.dedupeNone] : []), ...(check.failed ? [m.dedupeFailed(check.failed)] : []),
    rated ? m[ratedAs] : m.unrated, ...(rated && rating.kept ? [m.kept(rating.kept)] : []), m.end].join(pick(language, ' ', '', ''));
}

export function provenanceReport(provenance, final, language) {
  const w = words(language);
  // A pass is named by its number wherever the review had several, also when only one of them left a row.
  const several = (final.method?.passes?.length ?? 0) > 1 || provenance.stages.filter(s => ROLES[s.role]?.kind === 'review').length > 1;
  const name = role => `${w.roles[ROLES[role]?.kind] ?? role}${several && ROLES[role]?.kind === 'review' ? w.pass(ROLES[role].slot + 1) : ''}`;
  const rows = provenance.stages.map(s => `| ${name(s.role)} | \`${s.model}\` | ${s.sessions} | ${ROLES[s.role]?.format === 'initial' ? s.findings : '—'} |`).join('\n');
  const dispositions = final.dispositions.map(d => `| ${d.id} | ${d.status} | ${d.mergedInto ?? '—'} |`).join('\n');
  // A review that builds on an earlier one names the models of the reviews it builds on beside its own stages: a
  // carried finding is theirs. Its own table can be empty (no file had to be reviewed), which a row says.
  const since = sinceRecord(final.method);
  const earlier = since?.models.length ? `\n\n${pick(language, `Models of the stages of the reviews this one builds on (review ${since.review} and those before it):`, `本審查所沿用的審查（審查 ${since.review} 與更早的審查）各階段的模型：`, `本审查所沿用的审查（审查 ${since.review} 与更早的审查）各阶段的模型：`)} ${since.models.map(model => `\`${model}\``).join(', ')}` : '';
  return `## ${w.title} (${provenance.mode})\n\n${w.disclaimer}\n\n${methodText(final.method, language)}\n\n| ${w.stage} | ${w.model} | ${w.sessions} | ${w.count} |\n| --- | --- | --- | --- |\n${rows || (since ? '| — | — | — | — |' : '')}${earlier}\n\n${w.note}\n\n### ${w.dispositions}\n\n| ${w.finding} | ${w.result} | ${w.merged} |\n| --- | --- | --- |\n${dispositions || '| — | — | — |'}`;
}

/** Fixed-phrase description of incomplete coverage; '' when coverage is complete or unknown. */
export function coverageNote(coverage, language) {
  if (!coverage || coverage.complete) return '';
  const c = coverageWords[pick(language, 'en', 'tw', 'cn')];
  const parts = [];
  // The number is certain only for a complete change list; otherwise it is a lower bound.
  if (coverage.unreviewedFiles > 0) parts.push(coverage.filesComplete ? c.files(coverage.unreviewedFiles) : c.atLeast(coverage.unreviewedFiles));
  for (const reason of coverage.reasons ?? []) if (reason !== 'shard-failed' || !(coverage.unreviewedFiles > 0)) parts.push(c[reason] ?? reason);
  return parts.join(c.join);
}

/**
 * The disclosure line of AZPR's comments: a review of this pipeline names its
 * method and, for the summary, incomplete coverage. The models are those of
 * the review stages and comment planning.
 * A review made with `--since` (`since`: its `method.since`) has a wording of its own, fixed per language, with no
 * ID, commit or number in it, so that the line is read back like the others (`commentAttributionLine`). Its models
 * are those of this run's stages and of the stages of the reviews it builds on, whose findings a comment may stand
 * for, and the comment model only where a planner session ran for the plan (`commentModel` null otherwise).
 */
export function commentAttribution(provenance, language, commentModel, { coverage, since = null } = {}) {
  if (!provenance) return '';
  const w = words(language);
  const earlier = since ? (Array.isArray(since.models) ? since.models : []).filter(isModelReference) : [];
  const models = [...new Set([...provenance.stages.map(s => s.model), ...earlier, ...(since && !commentModel ? [] : [commentModel])])].map(model => `\`${model}\``).join(', ');
  const gap = coverageNote(coverage, language);
  const brackets = pick(language, ['(', ')'], ['（', '）'], ['（', '）']);
  return `${w.lead}${since ? w.sinceReviewers : w.reviewers}${gap ? `${w.separator}${w.coverage}${pick(language, ' ', '', '')}${brackets[0]}${gap}${brackets[1]}` : ''}${w.end}${w.models} ${models}`;
}

// Presentation uses validated fields; it neither translates nor invents claims.
const reportVocabulary = {
  en: { scope: 'Scope and versions', overview: 'Checks and limitations', decisions: 'Finding decisions', evidence: 'Evidence and impact', counter: 'Counterevidence', suggestion: 'Correction and verification', location: 'Location', none: 'None reported.', draft: 'Incomplete review draft',
    warning: 'AI-generated, unconfirmed review observations. The review did not complete. This is not an approved review or input for PR comments.', failure: 'Failure', candidates: 'Unconfirmed review observations', gaps: 'Coverage gaps', coverage: 'Coverage',
    banner: 'Reported findings were checked by their reviewer against the source; no separate verification ran.', complete: 'complete', incomplete: 'incomplete',
    once: (x, y) => `${x}/${y} changed file(s) reviewed`, every: (z, y, n) => `${z}/${y} in all ${n} passes`, findings: 'Reported findings',
    left: { none: (n, paths) => `Not reviewed (${n}): ${paths}`, some: (n, paths) => `Reviewed, but not in every pass (${n}): ${paths}`, more: n => `, … (${n} more)`, join: ', ' },
    partial: 'No review session produced a usable result. These claims are provisional and cannot be used for PR comments.',
    reported: 'passed the runtime\'s format and source checks; no separate verification ran.', needsInfo: 'Findings that need more information (not eligible for comments)', reviewer: 'reviewer', rated: 'Severity rating\'s reason',
    since: { states: { open: 'still there', partly: 'partly fixed', unclear: 'cannot tell', fixed: 'fixed' }, join: ', ', list: ', ',
      heading: 'Earlier findings', groups: { open: 'Still there', partly: 'Partly fixed', unclear: 'Cannot tell (counts as not fixed)', fixed: 'Fixed' }, group: (name, n) => `${name}: ${n}`,
      judged: 'These states are a model\'s reading of the code: the check ran no code, and nothing verified it. For a correction, AZPR confirmed only that lines the check names changed.',
      left: 'What is left', because: 'The check\'s reason', where: 'Corrected at', gone: (place, x) => `${place} (in \`${x}\`, gone now)`, more: n => `${n} more`, sentence: '. ', colon: ': ', about: about => ` (${about})`,
      notes: { 'same-commit': 'The PR is still at the commit it was reported at', failed: 'Its check did not finish; `--since` checks it again', missing: 'The check gave no usable answer for it',
        unverified: state => `The check called it ${state}, but no line it names is shown to have changed`, compare: 'The check called it fixed, but whether a reviewer reported it again could not be settled',
        again: 'A reviewer reported it again', overruled: 'A reviewer reported it again, though the check called it fixed', stands: r => `as review ${r} found; nothing was pushed since` },
      label: 'Earlier finding', from: (r, x) => `reported in review ${r} of \`${x}\``, at: place => `, at ${place}`, now: 'reported again in this review',
      decision: r => `from review ${r}: each was checked by its reviewer in the review that reported it; its state now is under "Earlier findings". No separate verification ran.`,
      retired: 'Other findings this review does not hold', retiredNote: r => `These are findings of review ${r}, or of a review before it, that are not among this review's findings; each line says why.`,
      earlier: ' (it left the findings before this review; a text of this review still names it)',
      reasons: { fixed: 'a check found it fixed', changed: 'the comparison of its file at the two commits does not show its lines unchanged and still together', repeated: 'the text of its lines stands more than once in the file, at the earlier commit or at this one, and it is not shown to be the same occurrence', limit: 'its file changed too much for its lines to be followed',
        range: 'its lines are not lines of the file the earlier review read', binary: 'its file is binary and cannot be compared', 'too-large': 'its file is too large to be compared', unreadable: 'its file could not be read at the earlier commit',
        gone: 'its file is gone', renamed: 'Azure DevOps names a rename with its path, and the path is not shown to hold the file the earlier review saw', base: 'it stood on the target side of a file whose entry among the changes of the PR is not shown to be the one the earlier review saw, and lines on that side are not followed', location: 'it named no lines',
        merged: into => `it was merged into ${into}, which this review does not hold either`, 'needs-info': 'it needed more information and was never reported' } } },
  tw: { scope: '範圍與版本', overview: '查證與限制', decisions: '問題裁決理由', evidence: '證據與影響', counter: '反證檢查', suggestion: '修正與驗證建議', location: '位置', none: '未列出。', draft: '未完成審查草稿',
    warning: 'AI 產生的審查觀察，審查沒有完成，不能視為已確認結論或用於 PR 留言。', failure: '失敗原因', candidates: '尚未確認的審查觀察', gaps: '覆蓋缺口', coverage: '覆蓋範圍',
    banner: '回報的發現由審查者依原始碼自行查證；沒有另外的驗證。', complete: '完整', incomplete: '不完整',
    once: (x, y) => `已審查 ${x}/${y} 個變更檔`, every: (z, y, n) => `${z}/${y} 個在全部 ${n} 次審查中皆已審查`, findings: '回報的問題',
    left: { none: (n, paths) => `未審查（${n} 個）：${paths}`, some: (n, paths) => `已審查，但並非每次審查皆涵蓋（${n} 個）：${paths}`, more: n => `、…（另有 ${n} 個）`, join: '、' },
    partial: '沒有任何審查工作階段產生可用結果，下列結論僅供檢視，不能用於 PR 留言。',
    reported: '通過 runtime 的形式與來源檢查；沒有另外的驗證。', needsInfo: '需要更多資訊的發現（不能用於留言）', reviewer: '審查者', rated: '嚴重度評定的理由',
    since: { states: { open: '未修正', partly: '部分修正', unclear: '無法判斷', fixed: '已修正' }, join: '，', list: '、',
      heading: '先前的發現', groups: { open: '未修正', partly: '部分修正', unclear: '無法判斷（視為未修正）', fixed: '已修正' }, group: (name, n) => `${name}：${n} 則`,
      judged: '這些狀態為模型閱讀程式碼後的判斷：此項檢查未執行程式，也沒有另外的驗證。對於修正，AZPR 僅確認其指出的行確實有變動。',
      left: '尚待修正', because: '判斷理由', where: '修正位置', gone: (place, x) => `${place}（位於 \`${x}\`，目前已不存在）`, more: n => `另有 ${n} 處`, sentence: '。', colon: '：', about: about => `（${about}）`,
      notes: { 'same-commit': 'PR 仍停留在回報此發現的 commit', failed: '檢查未完成；再次執行 `--since` 會重新檢查', missing: '檢查未提供可用的結果',
        unverified: state => `檢查判定為${state}，但其指出的行均無法確認有變動`, compare: '檢查判定為已修正，但無法確定審查者是否再次回報',
        again: '審查者再次回報', overruled: '檢查判定為已修正，但審查者再次回報', stands: r => `沿用審查 ${r} 的判斷，其後沒有新的推送` },
      label: '先前的發現', from: (r, x) => `由 \`${x}\` 的審查 ${r} 回報`, at: place => `，當時位於 ${place}`, now: '本次審查再次回報',
      decision: r => `來自審查 ${r}：於回報此發現的審查中由審查者自行查證；目前狀態見「先前的發現」。沒有另外的驗證。`,
      retired: '本審查不再保留的其他發現', retiredNote: r => `以下為審查 ${r} 或更早審查中的發現，不列入本審查的發現；各行說明原因。`,
      earlier: '（於本審查之前已移出；本審查的文字仍提及）',
      reasons: { fixed: '檢查判定為已修正', changed: '比對檔案的前後兩個版本後，無法確認其所在行維持不變且仍相連', repeated: '其所在行的文字在檔案中出現超過一次（先前或目前的版本），無法確認仍為同一處', limit: '檔案變動過大，無法對應其所在行',
        range: '其行號不在先前審查所讀取的檔案範圍內', binary: '檔案為二進位檔，無法比對', 'too-large': '檔案過大，無法比對', unreadable: '無法讀取其檔案在先前 commit 的內容',
        gone: '其檔案已不存在', renamed: 'Azure DevOps 列出涉及其路徑的重新命名，無法確認此路徑上仍為先前審查所見的檔案', base: '位於目標分支側，而此檔案在 PR 變更清單中的項目，無法確認與先前審查所見的相同；該側的行不進行逐行對照', location: '未指出行號',
        merged: into => `已併入 ${into}，而 ${into} 也已不在本審查中`, 'needs-info': '需要更多資訊，未曾回報' } } },
  cn: { scope: '范围与版本', overview: '查证与限制', decisions: '问题裁决理由', evidence: '证据与影响', counter: '反证检查', suggestion: '修正与验证建议', location: '位置', none: '未列出。', draft: '未完成审查草稿',
    warning: 'AI 产生的审查观察，审查没有完成，不能视为已确认结论或用于 PR 留言。', failure: '失败原因', candidates: '尚未确认的审查观察', gaps: '覆盖缺口', coverage: '覆盖范围',
    banner: '报告的发现由审查者依源码自行查证；没有另外的验证。', complete: '完整', incomplete: '不完整',
    once: (x, y) => `已审查 ${x}/${y} 个变更文件`, every: (z, y, n) => `${z}/${y} 个在全部 ${n} 次审查中均已审查`, findings: '报告的问题',
    left: { none: (n, paths) => `未审查（${n} 个）：${paths}`, some: (n, paths) => `已审查，但并非每次审查均涵盖（${n} 个）：${paths}`, more: n => `、…（另有 ${n} 个）`, join: '、' },
    partial: '没有任何审查会话产生可用结果，下列结论仅供查看，不能用于 PR 留言。',
    reported: '通过 runtime 的形式与来源检查；没有另外的验证。', needsInfo: '需要更多信息的发现（不能用于留言）', reviewer: '审查者', rated: '严重度评定的理由',
    since: { states: { open: '未修复', partly: '部分修复', unclear: '无法判断', fixed: '已修复' }, join: '，', list: '、',
      heading: '先前的发现', groups: { open: '未修复', partly: '部分修复', unclear: '无法判断（视为未修复）', fixed: '已修复' }, group: (name, n) => `${name}：${n} 则`,
      judged: '这些状态为模型阅读代码后的判断：此项检查未运行代码，也没有另外的验证。对于修复，AZPR 仅确认其指出的行确实有变动。',
      left: '尚待修复', because: '判断理由', where: '修复位置', gone: (place, x) => `${place}（位于 \`${x}\`，目前已不存在）`, more: n => `另有 ${n} 处`, sentence: '。', colon: '：', about: about => `（${about}）`,
      notes: { 'same-commit': 'PR 仍停留在报告此发现的 commit', failed: '检查未完成；再次运行 `--since` 会重新检查', missing: '检查未提供可用的结果',
        unverified: state => `检查判定为${state}，但其指出的行均无法确认有变动`, compare: '检查判定为已修复，但无法确定审查者是否再次报告',
        again: '审查者再次报告', overruled: '检查判定为已修复，但审查者再次报告', stands: r => `沿用审查 ${r} 的判断，其后没有新的推送` },
      label: '先前的发现', from: (r, x) => `由 \`${x}\` 的审查 ${r} 报告`, at: place => `，当时位于 ${place}`, now: '本次审查再次报告',
      decision: r => `来自审查 ${r}：于报告此发现的审查中由审查者自行查证；目前状态见“先前的发现”。没有另外的验证。`,
      retired: '本审查不再保留的其他发现', retiredNote: r => `以下为审查 ${r} 或更早审查中的发现，不列入本审查的发现；各行说明原因。`,
      earlier: '（于本审查之前已移出；本审查的文字仍提及）',
      reasons: { fixed: '检查判定为已修复', changed: '比对文件的前后两个版本后，无法确认其所在行维持不变且仍相连', repeated: '其所在行的文字在文件中出现超过一次（先前或目前的版本），无法确认仍为同一处', limit: '文件变动过大，无法对应其所在行',
        range: '其行号不在先前审查所读取的文件范围内', binary: '文件为二进制文件，无法比对', 'too-large': '文件过大，无法比对', unreadable: '无法读取其文件在先前 commit 的内容',
        gone: '其文件已不存在', renamed: 'Azure DevOps 列出涉及其路径的重命名，无法确认此路径上仍为先前审查所见的文件', base: '位于目标分支侧，而此文件在 PR 变更清单中的条目，无法确认与先前审查所见的相同；该侧的行不进行逐行对照', location: '未指出行号',
        merged: into => `已并入 ${into}，而 ${into} 也已不在本审查中`, 'needs-info': '需要更多信息，未曾报告' } } },
};
const reportWords = language => reportVocabulary[pick(language, 'en', 'tw', 'cn')];

// How many paths a list of the report names, of the files that changed after the reviewed commit (the findings in them
// are matched against every listed path) and of those a review left out; the rest is counted.
export const PATHS_SHOWN = 20;

/** A path, or another text of one line that is not the program's, as literal text: a code span that holds it whatever it holds, with control characters and line separators shown as "?". */
export function literalPath(path) {
  const text = String(path).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '?');
  const run = Math.max(0, ...(text.match(/`+/g) ?? []).map(match => match.length));
  const fence = '`'.repeat(run + 1), pad = run || /^ | $/.test(text) ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

/**
 * The line of a report's checks and limitations that says what the final recheck saw of a PR whose source moved:
 * the two commits and what Azure DevOps listed as changed between them, each path as literal text.
 */
export function movedLimitation(move) {
  const short = sha => String(sha).slice(0, 12);
  const listed = move.listError ? ` What changed after the reviewed commit could not be listed (${String(move.listError).replace(/[\u0000-\u001f\u007f]/g, ' ')}).`
    : !move.files.length ? ` Azure DevOps lists no changed file between the two${move.complete ? '' : ', but its list is incomplete'}.`
      : ` Azure DevOps lists ${move.complete ? move.files.length : `at least ${move.files.length}`} changed path(s) between the two${move.complete ? '' : ' (the list is incomplete)'}: ${move.files.slice(0, PATHS_SHOWN).map(literalPath).join(', ')}${move.files.length > PATHS_SHOWN ? `, … (${move.files.length - PATHS_SHOWN} more)` : ''}. Reported findings in them: ${move.findings.length ? move.findings.join(', ') : 'none'}.`;
  return `The PR source moved during the review (${short(move.reviewed)} → ${short(move.current)}). This review describes ${short(move.reviewed)}; changes after it were not reviewed.${listed} Publication posts an inline comment only where the lines it quotes did not change.`;
}

/**
 * The opening of the report of a review whose PR source moved during it (`final.sourceMoved`), in the report's
 * language: the reviewed commit and the one seen when the review ended, that later changes were not reviewed, how
 * publication treats such a review, and what Azure DevOps listed as changed (the paths are under Checks and
 * limitations).
 */
export function movedBanner(move, language) {
  const [h0, h1] = [move.reviewed, move.current].map(sha => `\`${String(sha).slice(0, 12)}\``);
  const count = move.files ? (move.complete ? String(move.files.length) : pick(language, `at least ${move.files.length}`, `至少 ${move.files.length}`, `至少 ${move.files.length}`)) : '';
  const findings = move.findings?.length ? move.findings.join(', ') : pick(language, 'none', '無', '无');
  const listed = move.listError ? pick(language, ' What changed after it could not be listed.', '無法列出審查後變更的檔案。', '无法列出审查后变更的文件。')
    : !move.files.length && move.complete ? pick(language, ' Azure DevOps lists no changed file between the two.', 'Azure DevOps 未列出兩者之間有任何變更的檔案。', 'Azure DevOps 未列出两者之间有任何变更的文件。')
      : pick(language, ` Azure DevOps lists ${count} changed path(s) between the two (see Checks and limitations); reported findings in them: ${findings}.`,
        `Azure DevOps 列出兩者之間有 ${count} 個路徑變更（見「查證與限制」）；位於其中的已回報發現：${findings}。`,
        `Azure DevOps 列出两者之间有 ${count} 个路径变更（见「查证与限制」）；位于其中的已报告发现：${findings}。`);
  return pick(language,
    `The PR source moved during the review: this report describes ${h0}; when the review ended the PR was at ${h1}. Changes after ${h0} were not reviewed, and publication posts an inline comment only where the lines it quotes did not change.${listed}`,
    `審查期間 PR 原始碼有新的 commit：本報告描述的是 ${h0}；審查結束時 PR 已更新至 ${h1}。${h0} 之後的變更未經審查；發布時僅張貼所引用的行未變更的行內留言。${listed}`,
    `审查期间 PR 源码有新的 commit：本报告描述的是 ${h0}；审查结束时 PR 已更新至 ${h1}。${h0} 之后的变更未经审查；发布时仅张贴所引用的行未变更的行内留言。${listed}`);
}

function displayLocation(value) {
  // A structured location (a JSON string or an object, as 0.4.x saved some) reads as the text form; an end it leaves
  // out is its start. Anything else that is no text is shown as JSON, never as "[object Object]".
  let p = value;
  if (typeof p === 'string' && p.trim().startsWith('{')) { try { p = JSON.parse(p); } catch { return value; } }
  if (!p || typeof p !== 'object') return value;
  const side = p.side ?? 'head', end = p.lineEnd === undefined || p.lineEnd === null ? p.lineStart : p.lineEnd;
  if (['head', 'base'].includes(side) && typeof p.path === 'string' && p.path.startsWith('/') && Number.isSafeInteger(p.lineStart) && p.lineStart > 0 && Number.isSafeInteger(end) && end >= p.lineStart) {
    return `${side}:${p.path}:${p.lineStart}${end === p.lineStart ? '' : '-' + end}`;
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** The heading of the list of other places in each language it is written in; what reads the list back knows it by these lines. */
export const OTHER_PLACES_HEADINGS = Object.freeze(['**📍 Also at** (the same defect; fix these places with it):', '**📍 其他位置**（同一個問題，請一併修正）：', '**📍 其他位置**（同一个问题，请一并修正）：']);

/**
 * The other places of one defect that a comment covers, as the runtime adds
 * them under the comment's own text: one row per finding with its file and
 * lines, from the findings' own locations, never from text a model wrote.
 * A plain list: nothing here is collapsed or linked.
 * @param {{findingId: string, place: string}[]} places
 */
export function renderOtherPlaces(places, language) {
  const [english, traditional, simplified] = OTHER_PLACES_HEADINGS;
  const heading = pick(language, english, traditional, simplified);
  return `${heading}\n${places.map(({ findingId, place }) => placeRow(place, findingId, pick(language, ROW_BRACKETS[0], ROW_BRACKETS[1], ROW_BRACKETS[1]))).join('\n')}`;
}

// How a row puts its finding ID in brackets: in English, and in Chinese.
const ROW_BRACKETS = [[' (', ')'], ['（', '）']];

/** One row of that list: the place in a code span that holds any text (longer than the longest run of backticks inside it), then the finding ID. */
function placeRow(place, findingId, [open, close]) {
  const text = String(place).replace(/[\r\n\t]+/g, ' ');
  const run = Math.max(0, ...(text.match(/`+/g) ?? []).map(match => match.length));
  const fence = '`'.repeat(run + 1);
  return `- ${run ? `${fence} ${text} ${fence}` : `\`${text}\``}${open}${String(findingId).replace(/[^A-Za-z0-9_-]/g, '')}${close}`;
}

/**
 * Whether a place can be written into that list and read back as it is: its
 * text holds no control character, no line separator and neither end of an
 * HTML comment, which the posted text would have to change, and its path no
 * colon (a structured location of 0.4.x may name one), since the reader takes
 * the first colon for the start of the lines.
 */
export const listablePlace = place => typeof place === 'string' && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]|<!--|-->/.test(place) &&
  (place.match(/:/g) ?? []).length <= 1;

/**
 * The places a posted comment of AZPR's lists, read back from its text for a
 * later plan (`alsoAt` in the digest of a thread): the rows under the heading
 * `renderOtherPlaces` writes, where they end the comment's own text as
 * `assemblePlan` writes it. A row counts only when writing its place and its
 * finding ID again gives the very line (so a row is one a finding's place
 * could have produced: a path, its lines in order, an ID). After the rows
 * comes a blank line, then the attribution if there is one (a rule, the line
 * `commentAttribution` writes for a comment, and a blank line), then the two
 * markers of such a comment (`linesMarker`, then its own) with a blank line
 * between them.
 * [] for any other text: one that merely holds such a heading or such rows,
 * one whose row has another form, one that was continued after the list.
 * What is read here tells a planner what a thread says it covers, as the
 * start of the thread's text does; nothing is posted or skipped because of it.
 */
export function listedPlaces(content) {
  // Line by line as written: only the line ends a service may return differ from what the runtime wrote.
  const lines = String(content ?? '').split(/\r?\n/);
  while (lines.length && lines.at(-1) === '') lines.pop();
  const heading = lines.findLastIndex(line => OTHER_PLACES_HEADINGS.includes(line));
  if (heading < 0) return [];
  // The rows are written in the heading's language: English brackets under the English heading, Chinese ones otherwise.
  const brackets = ROW_BRACKETS[OTHER_PLACES_HEADINGS.indexOf(lines[heading]) ? 1 : 0];
  const places = [];
  let next = heading + 1;
  for (; next < lines.length && lines[next].startsWith('- `'); next++) {
    // The row's parts, each read once: the opening code-span delimiter, the finding ID at the end, the place
    // between them. Writing the row again must give the very line, so nothing else passes.
    const line = lines[next], fence = /^`+/.exec(line.slice(2))[0], id = /[（(]([A-Za-z]+-\d+)[)）]$/.exec(line);
    const inner = id && line.slice(2 + fence.length, id.index).trimEnd();
    const place = inner && inner.endsWith(fence) ? inner.slice(0, -fence.length).trim() : '';
    const at = /^\/[^:]+:([1-9]\d*)(?:-([1-9]\d*))?$/.exec(place);
    // A place as a finding's is written (lines in order), in the row the runtime writes for it under this heading.
    if (!at || Number(at[2] ?? at[1]) < Number(at[1]) || !listablePlace(place) || placeRow(place, id[1], brackets) !== line) return [];
    places.push(place);
  }
  const rest = lines.slice(next);
  const marker = /^<!-- azpr-comment:[a-f0-9]{32} -->$/;
  // The end of a comment for several places: the marker of its lines, a blank line, its own marker.
  if (!places.length || rest.shift() !== '' || !marker.test(rest.pop() ?? '') || rest.pop() !== '' || !marker.test(rest.pop() ?? '')) return [];
  if (!rest.length) return places;
  // The attribution: a rule, the line the runtime writes for a comment, and a blank line.
  return rest.length === 3 && rest[0] === '---' && commentAttributionLine(rest[1]) && rest[2] === '' ? places : [];
}

/**
 * Whether a line is the attribution `commentAttribution` writes for an inline
 * comment, in any language: its fixed wording for a review of this pipeline
 * (one made with `--since` has its own), or the one AZPR 0.5.0 to 0.6.1 wrote
 * for a verified or a quick review of 0.4.x, which comments on a PR still
 * carry; then the models (references as settings take them), each in a code
 * span, and nothing else.
 */
function commentAttributionLine(line) {
  return Object.values(vocabulary).flatMap(words => [`${words.comment} `, ...[words.quick, words.reviewers, words.sinceReviewers].map(method => `${words.lead}${method}${words.end}${words.models} `)])
    .some(wording => line.startsWith(wording) && line.slice(wording.length).split(', ').every(span => /^`[^`]+`$/.test(span) && isModelReference(span.slice(1, -1))));
}

/**
 * The rows of the summary's index, in the order it lists them: a row for each finding, sorted high, medium, low, each
 * level in the order of the findings. Every finding keeps its row: findings on the same lines have a comment and a row
 * each, and one defect made at several places keeps a row for each place. The summary's rendering and the order in
 * which a publication sends its comments both take it from here.
 */
export function summaryRows(findings) {
  return [...findings].sort((a, b) => ['high', 'medium', 'low'].indexOf(a.severity) - ['high', 'medium', 'low'].indexOf(b.severity));
}

/** A compact index of existing claims, not another model-authored assessment. */
export function renderReviewSummary(findings, language, introduction = '') {
  const w = reportWords(language);
  const severityIcons = { high: '🔴', medium: '🟡', low: '🔵' };
  const cell = value => String(value ?? '—').replace(/[\r\n]+/g, ' ').replace(/[&<>|`*_[\]\\]/g, c => `&#${c.charCodeAt(0)};`);
  findings = summaryRows(findings);
  const counts = ['high', 'medium', 'low'].map(level => `${level}: ${findings.filter(f => f.severity === level).length}`).join(' · ');
  // Nothing confirms a defect: the summary speaks of reported ones.
  const empty = pick(language, 'No defects reported; this does not establish that the code is bug-free.', '未回報缺陷；這不保證程式沒有問題。', '未报告缺陷；这不保证程序没有问题。');
  const rows = findings.map(f => `| ${severityIcons[f.severity] ?? ''} ${cell(f.severity)} | ${cell(f.id)} — ${cell(f.summary)} | ${cell(displayLocation(f.location))} |`).join('\n');
  return `## PR Review Summary\n\n${introduction ? `${introduction}\n\n` : ''}${counts}\n\n${rows ? `| Severity | Summary | ${w.location} |\n| --- | --- | --- |\n${rows}` : empty}`;
}

const findingFields = ['id', 'summary', 'severity', 'reviewerSeverity', 'location', 'evidence', 'counterevidence', 'suggestion', 'origin', 'shardId', 'originalId', 'generatedId'];
function extraOutput(value, known) {
  const entries = Object.entries(value ?? {}).filter(([key, content]) => !known.includes(key) && content !== '' && content !== null && content !== undefined);
  if (!entries.length) return '';
  const text = JSON.stringify(Object.fromEntries(entries), null, 2);
  let length = 3;
  for (const match of text.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
  const fence = '`'.repeat(length);
  return `\n\n${fence}json\n${text}\n${fence}`;
}
/** What a row of a review made with `--since` says became of its finding (fix-check.mjs), as an object; its state is one of `EARLIER_STATES`, and what is none counts as "cannot tell". */
const checkOf = row => (row.check !== null && typeof row.check === 'object' ? { ...row.check, state: EARLIER_STATES.includes(row.check.state) ? row.check.state : 'unclear' } : { state: 'unclear' });
/** The review whose word a state is, where it was taken over from an earlier one with nothing pushed since (`knownState` in since.mjs); '' for this review's own. */
const stateOf = check => (typeof check.review === 'string' && REVIEW_ID.test(check.review) ? check.review : '');
/** A model's words as one line. */
const oneLine = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/**
 * One finding of a report. `row` is given for a finding of the earlier review that a review made with `--since`
 * builds on, and is the caller's word (`renderFinalReport`): nothing of it is read from the finding, whose fields a
 * model wrote (a field named `carried` or `check` there is one more field the report prints as it is, like any it
 * does not know). Its line says the finding's state, where it was reported, each part by its form and the place as
 * literal text, and of a partly fixed one what is left. `reason` is why the severity rating set another level than the
 * reviewer gave (`ratingReason` of the finding's row, in any review): the caller's word too, and one line.
 */
function renderFinding(finding = {}, w, row = null, reason = '') {
  finding ??= {};
  // A level the rating changed shows the one its reviewer gave next to it.
  const level = `${finding.severity || '—'}${finding.reviewerSeverity && finding.reviewerSeverity !== finding.severity ? `; ${w.reviewer}: ${finding.reviewerSeverity}` : ''}`;
  let earlier = '';
  if (row) {
    const v = w.since, check = checkOf(row), origin = namesEarlier(row.origin) ? row.origin : null;
    // Of a state that was taken over it is not this review that reported it again: the origin names the one that did.
    const from = check.again && check.state === 'open' && !stateOf(check) ? v.now
      : origin ? `${v.from(origin.review, origin.commit.slice(0, 12))}${typeof origin.location === 'string' && origin.location && origin.location !== finding.location ? v.at(literalPath(origin.location)) : ''}` : '';
    const left = check.state === 'partly' ? oneLine(check.remains) : '';
    earlier = `\n\n**${v.label}:** ${[v.states[check.state], from].filter(Boolean).join(v.join)}${v.sentence}${left ? `${v.left}${v.colon}${left}` : ''}`.trimEnd();
  }
  return `### ${finding.id || '—'} — ${finding.summary || w.none} (${level})\n\n**${w.location}:** ${displayLocation(finding.location) || '—'}${earlier}${oneLine(reason) ? `\n\n**${w.rated}:** ${oneLine(reason)}` : ''}\n\n**${w.evidence}**\n\n${finding.evidence || w.none}\n\n**${w.counter}**\n\n${finding.counterevidence || w.none}\n\n**${w.suggestion}**\n\n${finding.suggestion || w.none}${extraOutput(finding, findingFields)}`;
}

function renderSnapshot(final) {
  const s = final.snapshot;
  if (!s) return 'Snapshot not established.';
  const fresh = final.freshness ?? {};
  const files = s.files.length > 60 ? `${s.files.slice(0, 60).join(', ')}, … (${s.files.length} total)` : s.files.join(', ');
  return `${s.organization}/${s.project}/${s.repository} · PR #${s.prId} · ${s.title ? `"${s.title}" · ` : ''}${s.status}\n\n` +
    `- head (source): \`${s.head}\`\n- base (target): \`${s.base}\`\n` +
    `- final recheck: ${fresh.error ? `failed (${fresh.error})` : `head \`${fresh.head ?? '—'}\`, base \`${fresh.base ?? '—'}\`, status ${fresh.status ?? '—'}`}\n` +
    `- changed files (${!s.filesComplete ? 'partial list from Azure' : final.listWhole === false ? 'not shown to be the whole list' : 'complete list'}): ${files || '—'}` +
    (final.discoveredFiles?.length ? `\n- paths reported by reviewers outside Azure's list: ${final.discoveredFiles.join(', ')}` : '');
}

/**
 * The changed files that the two coverage numbers leave out, by name: those no pass reviewed and, with several passes,
 * those that were reviewed but not in every pass. From the record's lists of what each pass reviewed, in the order of
 * the changed files, each path as literal text. '' where every pass reviewed every file.
 */
function renderLeftOut(final, w) {
  const passes = (final.fileCoverage?.passes ?? []).map(pass => new Set(pass.files));
  if (!passes.length) return '';
  const row = (words, paths) => (paths.length ? [`- ${words(paths.length, `${paths.slice(0, PATHS_SHOWN).map(literalPath).join(w.left.join)}${paths.length > PATHS_SHOWN ? w.left.more(paths.length - PATHS_SHOWN) : ''}`)}`] : []);
  const once = path => passes.some(files => files.has(path)), always = path => passes.every(files => files.has(path));
  const rows = [...row(w.left.none, final.snapshot.files.filter(path => !once(path))), ...row(w.left.some, final.snapshot.files.filter(path => once(path) && !always(path)))];
  return rows.length ? `\n\n${rows.join('\n')}` : '';
}

function renderCoverage(final, w) {
  if (!final.coverage) return '';
  const rows = Object.entries(final.coverage).map(([role, c]) =>
    `- ${role}: ${c.covered}/${c.assigned} assigned file(s) reported as reviewed${c.failedFiles.length ? `; ${c.failedFiles.length} file(s) in failed shards` : ''}${c.gaps.length ? `; gaps: ${c.gaps.slice(0, 10).join(' | ')}${c.gaps.length > 10 ? ' …' : ''}` : ''}`).join('\n');
  return `\n\n**${w.coverage}**\n\n${rows}`;
}

// How many of the lines a correction is made of a report names; the rest is counted.
const LINES_SHOWN = 3;

/**
 * The section of a report that says what became of each finding of the earlier review, what is left to do first and
 * the fixed ones last: `''` where that review reported none. A state is the word of the finding's row, or for a
 * fixed one of its entry among what left the findings. Who says what stays apart: a phrase of the vocabulary is the
 * runtime's, the reason and what is left are the check's own words, each on one line, and only where there is such a
 * reason does the section say that a model judged. Where it was corrected is named for a correction that stands, as
 * literal text: lines of `head` as they are now, lines of `base` as gone since the commit it was reported at.
 */
function renderEarlier(final, since, w) {
  const v = w.since, groups = Object.fromEntries(EARLIER_STATES.map(state => [state, []]));
  for (const row of final.dispositions) if (row.status === 'REPORTED' && row.carried) groups[checkOf(row).state].push({ ...row.finding, id: row.id, origin: row.origin, check: checkOf(row) });
  for (const row of since.retired) if (leftFixed(row, since)) groups.fixed.push({ ...row, check: checkOf({ check: { ...row.check, state: 'fixed' } }) });
  const lead = ({ code, said, again }) => (code === 'unverified' ? v.notes.unverified(v.states[said] ?? v.states.fixed) : ['same-commit', 'failed', 'missing', 'compare'].includes(code) ? v.notes[code]
    : again ? said === 'fixed' ? v.notes.overruled : v.notes.again : '');
  const corrected = ({ check: { state, evidence }, origin }) => {
    const places = ['fixed', 'partly'].includes(state) && Array.isArray(evidence) ? evidence.filter(place => typeof place === 'string') : [];
    const shown = places.slice(0, LINES_SHOWN).map(place => (place.startsWith('base:') ? v.gone(literalPath(place.slice('base:'.length)), namesEarlier(origin) ? origin.commit.slice(0, 12) : '—') : literalPath(place)));
    return [...shown, ...(places.length > shown.length ? [v.more(places.length - shown.length)] : [])].join(v.list);
  };
  const item = finding => {
    const { check } = finding, where = corrected(finding), note = lead(check), reason = oneLine(check.reason);
    const about = [['high', 'medium', 'low'].includes(finding.severity) ? finding.severity : '', finding.location ? literalPath(displayLocation(finding.location)) : ''].filter(Boolean).join(', ');
    const stands = stateOf(check) ? v.about(v.notes.stands(stateOf(check))) : '';
    const left = check.state === 'partly' ? oneLine(check.remains) : '', why = [note, reason ? `${v.because}${v.colon}${reason}` : ''].filter(Boolean).join(v.sentence);
    const said = [...(left ? [`${v.left}${v.colon}${left}`] : []), ...(why || stands ? [`${why}${stands}`.trim()] : []), ...(where ? [`${v.where}${v.colon}${where}`] : [])];
    return [`- **${finding.id}**${about ? v.about(about) : ''}${oneLine(finding.summary) ? ` — ${oneLine(finding.summary)}` : ''}`, ...said.map(text => `  - ${text}`)].join('\n');
  };
  const shown = EARLIER_STATES.filter(state => groups[state].length);
  if (!shown.length) return '';
  const judged = shown.some(state => groups[state].some(({ check }) => oneLine(check.reason)));
  return `## ${v.heading}\n\n${judged ? `${v.judged}\n\n` : ''}${shown.map(state => `### ${v.group(v.groups[state], groups[state].length)}\n\n${groups[state].map(item).join('\n')}`).join('\n\n')}\n\n`;
}
/** Whether a finding left the findings in this review because it is fixed: the section above lists it. */
const leftFixed = (row, since) => row.review === since.review && row.reason === 'fixed';

/** The counts of a review's earlier findings by their state, for its receipt: all four, or that there are none. */
const earlierCounts = since => (EARLIER_STATES.some(state => since.findings[state]) ? EARLIER_STATES.map(state => `${since.findings[state]} ${reportVocabulary.en.since.states[state]}`).join(', ') : 'none');

/**
 * The section of a report that lists what else a review made with `--since` does not hold of the reviews it builds
 * on: a finding the earlier review reported that left for another reason than its correction, and any other one that
 * left (one that review held without reporting it, or one that left earlier along the chain) that this report still
 * names (a reader meets that ID and finds no finding for it).
 * What names is the report as this module renders it: every other section (`shown`) and this one's own text.
 * Nothing is read that this text does not show, and nothing it shows goes unread, whichever field it came from. A
 * place or the PR's own words that hold an ID name it too, which can list rows that nothing refers to. What the
 * runtime puts under the report in the document it delivers (how the review was made, the comment commands) is not
 * read.
 * A place is literal text, a summary one line as its review wrote it. '' where there is nothing to list.
 */
function renderRetired(shown, since, w) {
  const names = (text, id) => new RegExp(`(?<![A-Za-z0-9-])${id}(?![0-9])`).test(text);
  const now = row => row.review === since.review;
  // A reason is one of the vocabulary's own words; `merged` names the finding the row was merged into.
  const word = row => (typeof row.reason === 'string' && Object.hasOwn(w.since.reasons, row.reason) ? w.since.reasons[row.reason] : null);
  const into = row => (typeof word(row) === 'function' && typeof row.into === 'string' && FINDING.test(row.into) ? row.into : '');
  const reason = row => {
    const known = word(row);
    return typeof known === 'function' ? known(into(row) || '—') : known ?? '—';
  };
  const line = row => {
    const level = ['high', 'medium', 'low'].includes(row.severity) ? row.severity : '', place = typeof row.location === 'string' && row.location ? literalPath(row.location) : '';
    const about = [level, place].filter(Boolean).join(', ');
    const summary = oneLine(row.summary);
    return `- **${row.id}**${about ? ` (${about})` : ''}${summary ? ` — ${summary}` : ''}: ${reason(row)}${now(row) ? '' : w.since.earlier}`;
  };
  // What the earlier review reported and left in this run is listed, and so is every other one that the report
  // names, but for the fixed ones that a section of their own lists. The section is part of the report: a row it
  // lists names too, in whatever the row shows (its summary, the finding its reason names). So the list grows until
  // nothing shown names a finding that is not listed.
  const others = since.retired.filter(row => !leftFixed(row, since)), listed = new Set(others.filter(row => now(row) && row.status === 'REPORTED'));
  const section = () => {
    const rows = others.filter(row => listed.has(row));
    return rows.length ? `\n\n## ${w.since.retired}\n\n${w.since.retiredNote(since.review)}\n\n${rows.map(line).join('\n')}` : '';
  };
  for (let grown = true; grown;) {
    grown = false;
    const text = `${shown}${section()}`;
    for (const row of others) {
      if (listed.has(row) || !names(text, row.id)) continue;
      listed.add(row);
      grown = true;
    }
  }
  return section();
}

/**
 * The report of a review: status, coverage and method stated separately at the
 * top, then the findings that are still reported, with the level in effect
 * (and, where the rating changed it, the reviewer's own and the rating's
 * reason). `opening` is what the
 * report of a COMPLETE review says first: whether the PR can be wrapped up
 * (`renderWrapUp` in wrap-up.mjs).
 */
export function renderFinalReport(final, language, opening = '') {
  const w = reportWords(language);
  const reported = final.dispositions.filter(d => d.status === 'REPORTED').map(d => ({ ...d.finding, id: d.id, reviewerSeverity: d.reviewerSeverity }));
  const pendingInfo = final.dispositions.filter(d => d.status === 'NEEDS_INFO' && d.partialFinding).map(d => ({ ...d.partialFinding, id: d.id }));
  const c = final.coverageSummary, gap = coverageNote(c, language);
  // Two numbers of the changed files Azure listed: reviewed at least once, and reviewed in every pass.
  const counts = c && Number.isInteger(c.files) ? ` — ${w.once(c.reviewedOnce, c.files)}${c.passes > 1 ? `, ${w.every(c.reviewedByAll, c.files, c.passes)}` : ''}` : '';
  const coverageLine = `**${w.coverage}:** ${c?.complete ? w.complete : `${w.incomplete}${gap ? ` (${gap})` : ''}`}${counts}${renderLeftOut(final, w)}`;
  // A review without a usable answer has no checked findings to speak of: it says only that, and its coverage. A
  // review whose PR source moved during it says that first, whatever its status.
  const usable = final.status === 'COMPLETE';
  const moved = final.sourceMoved ? `**${movedBanner(final.sourceMoved, language)}**\n\n` : '';
  // Whether the PR can be wrapped up comes next (`renderWrapUp`), and with it, for a review that builds on an earlier
  // one, that review and its commit, what was reviewed now, and what its findings became. After the coverage comes
  // each of those findings.
  const since = sinceRecord(final.method);
  const banner = `${moved}${opening ? `${opening}\n\n` : ''}${usable ? `**${w.banner}**` : `**${final.status}: ${w.partial}**`}\n\n${coverageLine}\n\n${since ? renderEarlier(final, since, w) : ''}`;
  // The move first: it is on record only, never among the warnings that comment planning is given.
  const limitations = [...(final.sourceMoved ? [movedLimitation(final.sourceMoved)] : []), ...(final.reviewWarnings ?? [])].map(message => `- ${message}`).join('\n');
  // Which findings are the earlier review's is the word of their rows, and only in a review made with `--since`.
  const earlierRows = new Map(since ? final.dispositions.filter(d => d.status === 'REPORTED' && d.carried).map(d => [d.id, d]) : []);
  const reasons = new Map(final.dispositions.filter(d => d.status === 'REPORTED').map(d => [d.id, d.ratingReason]));
  // What this run reported passed this run's checks; an earlier finding was checked in the review that reported it.
  const carriedIds = reported.filter(f => earlierRows.has(f.id)).map(f => f.id);
  const reportedIds = reported.filter(f => !carriedIds.includes(f.id)).map(f => f.id);
  const decisions = [...(reportedIds.length ? [`- **${reportedIds.join(', ')} — REPORTED:** ${w.reported}`] : []),
    ...(carriedIds.length ? [`- **${carriedIds.join(', ')} — REPORTED:** ${w.since.decision(since.review)}`] : []),
    ...final.dispositions.filter(d => d.status !== 'REPORTED').map(d => `- **${d.id || '—'} — ${d.status}${d.mergedInto ? ' → ' + d.mergedInto : ''}:** ${d.reason || w.none}`)].join('\n');
  const reference = [...(final.initialObservations ?? []).map(f => renderFinding(f, w)), ...(final.unstructuredInitials ?? [])].join('\n\n');
  const referenceTitle = pick(language, 'Review observations (reference only, not final conclusions)', '審查觀察（參考資料，非最終結論）', '审查观察（参考资料，非最终结论）');
  // The report in two parts, around the section of what else a review made with `--since` does not hold: that
  // section lists what the rest of the report names, so it is given the rest as it is shown.
  const before = `${banner}${final.status === 'COMPLETE' ? renderReviewSummary(reported, language) + '\n\n' : ''}## ${w.overview}\n\n${final.report || w.none}${limitations ? '\n\n' + limitations : ''}${renderCoverage(final, w)}\n\n## ${w.findings}\n\n${reported.map(f => renderFinding(f, w, earlierRows.get(f.id), reasons.get(f.id))).join('\n\n') || w.none}${pendingInfo.length && final.status === 'COMPLETE' ? `\n\n## ${w.needsInfo}\n\n${pendingInfo.map(f => renderFinding(f, w)).join('\n\n')}` : ''}`;
  const after = `\n\n## ${w.scope}\n\n${renderSnapshot(final)}\n\n## ${w.decisions}\n\n${decisions || w.none}${reference ? '\n\n## ' + referenceTitle + '\n\n' + reference : ''}`;
  return `${before}${since ? renderRetired(`${before}${after}`, since, w) : ''}${after}`;
}

/** What the reviewers that answered wrote is kept when the review did not complete. */
export function renderIncompleteDraft(unordered, failure, language) {
  const stages = stagesInOrder(unordered);
  const initials = stages.filter(s => ROLES[s.role]?.format === 'initial' && s.result);
  if (!initials.length) return '';
  const w = reportWords(language);
  const ledger = stages.map(s => `- ${s.role}${s.label ? ` (${s.label})` : ''}: ${s.status}; session=${s.sessionID}; model=${s.model}`).join('\n');
  const observations = initials.map(s => `### ${s.role}${s.label ? ` — ${s.label}` : ''}\n\n${s.result.report || w.none}\n\n**${w.gaps}:** ${s.result.coverage?.gaps?.join('; ') || w.none}\n\n${s.result.findings.map(f => renderFinding(f, w)).join('\n\n') || w.none}`).join('\n\n');
  return `## ${w.draft}\n\n**${w.warning}**\n\n**${w.failure}:** ${failure}\n\n${ledger}\n\n## ${w.candidates}\n\n${observations}`;
}

/** Deterministic /pr-check report; no model was involved. */
export function renderCheckReport(snapshot, checks, readiness) {
  const rows = checks.map(c => `| ${c.name} | ${!c.ok ? 'FAILED' : c.warning ? 'WARNING' : 'ok'} | ${String(c.detail ?? '').replace(/[\r\n|]+/g, ' ').replace(/\s+/g, ' ').slice(0, 300)} |`).join('\n');
  const models = readiness?.checkedModelSlots?.length ? `\n\nModels checked: ${readiness.checkedModelSlots.join(', ')} (profile ${readiness.profile}).${readiness.deep ? ` Also checked for /pr-deep: ${readiness.deep.checkedModelSlots.join(', ')} (profile deep).` : ''}${readiness.quick ? ` Also checked for /pr-quick: ${readiness.quick.checkedModelSlots.join(', ')} (profile quick).` : ''}` : '';
  return `## Source readiness\n\n${snapshot ? `${snapshot.organization}/${snapshot.project}/${snapshot.repository} · PR #${snapshot.prId} · ${snapshot.status}${snapshot.title ? ` · "${snapshot.title}"` : ''}\n\n- head: \`${snapshot.head}\`\n- base: \`${snapshot.base}\`${snapshot.baseKind === 'target' ? ' (target branch tip; no merge base reported)' : ' (merge base)'}\n- changed files: ${snapshot.files.length} (${snapshot.filesComplete ? 'complete list' : 'partial list; reviewers will look for the rest'})\n\n` : ''}| Check | Result | Detail |\n| --- | --- | --- |\n${rows}${models}\n\nREADY means AZPR can read this PR through the Azure DevOps REST API with the configured PAT; it is not a review or an approval.`;
}

/**
 * Text for the `<azpr_NAME_data>` block of a notice (`report` or `comment`). The block ends at its closing
 * tag, so that tag must not occur in the text: it is written as `&lt;/azpr_NAME_data&gt;`. Text that already
 * holds that entity form, or one escaped further, gets one more level of `&amp;`, so that nothing is
 * ambiguous: a reader takes exactly one level off again and has the text as it was (the terminal panel does,
 * see `disclose` in tui-model.mjs). Everything else is left as it is.
 */
export function enclose(name, text) {
  const tag = `/azpr_${name}_data`;
  return String(text ?? '').replace(new RegExp(`<${tag}>|&((?:amp;)*)lt;${tag}&((?:amp;)*)gt;`, 'g'),
    (found, left, right) => (left === undefined ? `&lt;${tag}&gt;` : `&amp;${left}lt;${tag}&amp;${right}gt;`));
}

/**
 * The publication ledger's entries in the order of the review's plan (its summary, then its comments), whatever order
 * they were recorded in: a publication sends the summary last. Entries of markers that the plan does not hold (an
 * earlier plan's) follow, in the order they were recorded.
 */
export function publicationEntries(review) {
  const ledger = review?.publication instanceof Map ? review.publication : new Map();
  const planned = [...new Set([review?.plan?.summary, ...(review?.plan?.comments ?? [])].map(item => item?.marker))].filter(marker => ledger.has(marker));
  const listed = new Set(planned);
  return [...planned.map(marker => ledger.get(marker)), ...[...ledger].filter(([marker]) => !listed.has(marker)).map(([, entry]) => entry)];
}

/** Publication ledger rows for receipts, in the plan's order. */
export function renderPublication(review, result) {
  // An item sent on other lines than the plan's (the PR's source had moved) shows both: the reviewed commit's
  // lines, and those it was sent on at the commit the publication read.
  const at = entry => `${entry.path}:${entry.startLine}${entry.sentAt ? ` → ${entry.sentAt.startLine} at ${String(entry.sentAt.head).slice(0, 12)}` : ''}`;
  const rows = publicationEntries(review).map(entry =>
    `- ${entry.kind === 'summary' ? 'PR summary' : `${(entry.findingIds ?? [entry.findingId]).join(', ')} (${at(entry)})`}: ${entry.state}${entry.threadId ? `; thread=${entry.threadId}` : ''}${entry.reason ? `; ${entry.reason}` : ''}${entry.error ? `; error=${entry.error}` : ''}${entry.contentMismatch ? '; returned text differs' : ''}${entry.earlierText ? '; the PR keeps its earlier text' : ''}`).join('\n');
  const counts = result?.counts ? Object.entries(result.counts).map(([state, count]) => `${state}=${count}`).join(', ') : '';
  // A PR that is not active takes comments all the same; its status is named, so a wrong PR shows.
  return `Publication${counts ? ` (${counts})` : ''}${result?.readBack && result.readBack !== 'complete' ? `; read-back ${result.readBack}` : ''}${result?.prStatus ? `; the PR is ${result.prStatus}` : ''}:\n${rows || '- Nothing recorded.'}\n\nPOSTED/VERIFIED entries were created by AZPR and VERIFIED ones were read back from Azure DevOps. ALREADY_PRESENT entries existed before this run. DELETED entries were created by AZPR and later deleted on the PR; AZPR does not post them again. FAILED entries are safe to retry with /pr-comment ${review.id} --publish; existing comments are skipped by their markers. UNVERIFIED entries were created but not found when read back; a re-run checks them again and never posts them twice. UNCERTAIN entries may still appear from an earlier attempt and are retried only after their marker check settles.${result?.moved || [...(review.publication ?? new Map()).values()].some(entry => entry.state === 'CHANGED') ? ' CHANGED entries were not posted: the PR\'s source was not the reviewed commit, and the lines they quote changed or could not be placed at the commit the publication read (the reason says which); every later publication checks them again, and a new review covers what changed.' : ''}`;
}

/**
 * What the document of a publication to a PR whose source is not the reviewed commit opens with, before the preview:
 * the reviewed commit, the one the publication read, and how many comments it placed on other lines or did not post,
 * each of those with its place as literal text. It says nothing of when the source moved: during the review or after it.
 */
export function movedPublication(moved) {
  const place = item => `${item.findingIds.join(', ')} at ${literalPath(`${item.path}:${item.startLine}${item.endLine !== item.startLine ? `-${item.endLine}` : ''}`)} (${item.why})`;
  const changed = moved.changed?.length ? ` ${moved.changed.length} comment(s) were not posted because the lines they quote changed or could not be placed: ${moved.changed.map(place).join('; ')}.` : '';
  return `The PR's source is not the reviewed commit: the review describes ${String(moved.reviewed).slice(0, 12)}, and this publication read ${String(moved.current).slice(0, 12)}. An inline comment was sent only where the lines it quotes are unchanged there, on the lines they are on now${moved.shifted ? ` (${moved.shifted} on other lines than the preview shows)` : ''}.${changed}`;
}

function renderStageReceipt(stage) {
  const fields = [`${stage.role}${stage.label ? ` [${stage.label}]` : ''}: ${stage.status}`, `session=${stage.sessionID}`, `model=${stage.model}`];
  const counters = [
    ['attempt', stage.attempt > 1 ? stage.attempt : 0],
    ['repair-turns', stage.repairs?.length],
    ['step-retries', stage.hostStepRetries],
    ['blocked-native-tools', stage.blockedNativeToolCalls],
    ['observed-tool-errors', stage.toolFailures],
    ['tool-timeouts', stage.toolTimeouts],
    ['truncated-tool-results', stage.toolObservations?.truncated],
    ['review-limitations', stage.reviewWarnings?.length],
  ];
  for (const [label, count] of counters) if (count) fields.push(`${label}=${count}`);
  if (stage.followUp) fields.push(`follow-up=${stage.followUp.outcome}${stage.followUp.failureClass ? `:${stage.followUp.failureClass}` : ''}`);
  // A correction turn that failed: the answer before it stands, with the items it would have repaired degraded.
  if (stage.repairFailure) fields.push(`repair=failed:${stage.repairFailure.failureClass}`);
  if (stage.failureClass) fields.push(`failure=${stage.failureClass}`);
  if (stage.error) fields.push(`error=${stage.error}`);
  return '- ' + fields.join('; ');
}

/** Said where only the choice of the current review could not be saved. */
export const UNSAVED_CHOICE = '\nThis review is the current one for now, but that choice could not be saved: after an OpenCode restart, name the review ID.';

/**
 * What a run could not save, as it stands when its receipt goes out (`unsaved`, from `saveFor` and the run's
 * record in runtime.mjs): each thing whose last save failed and that no later save carried, and what follows from
 * that. Empty where everything was saved.
 */
export function renderSaveNotices(unsaved, { review, recordError, recordGap } = {}) {
  if (!unsaved?.size) return '';
  let text = '';
  if (unsaved.has('review')) text += `\nSave notice: review ${review} could not be saved, so it is kept in this OpenCode process only: after a restart, /pr-comment does not find it.\n`;
  else if (unsaved.has('choice')) text += `${UNSAVED_CHOICE}\n`;
  // Where the review itself is not saved, nothing can be planned of it after a restart.
  if (unsaved.has('preview')) text += unsaved.has('review') ? '\nSave notice: this preview could not be saved either.\n'
    : `\nSave notice: this preview could not be saved: after an OpenCode restart, /pr-comment ${review} plans it again.\n`;
  // The run dropped the preview it found and no save carried that: the earlier one comes back after a restart.
  if (unsaved.has('dropped') && !unsaved.has('review')) text += `\nSave notice: that this run dropped the earlier preview of review ${review} could not be saved: after an OpenCode restart, an earlier saved preview may come back. Read /pr-comment ${review} --show before you publish.\n`;
  if (unsaved.has('publication')) text += '\nSave notice: the record of what this run posted could not be saved: when publication runs again, it finds the comments already on the PR by their markers.\n';
  if (unsaved.has('record')) text += recordGap === 'session'
    ? `\nRecord notice: a session of this run was prompted before a write of the run's record named it (${recordError ?? 'the state directory refused it'}), so had OpenCode ended then, that session would not have been dealt with after the restart.\n`
    : `\nRecord notice: this run could not be kept on record (${recordError ?? 'the state directory refused it'}), so had OpenCode ended while it ran, its sessions would not have been dealt with after the restart.\n`;
  return text;
}

// Where a person reads how to raise the limit OpenCode sets for a model: the package holds no documents.
export const CONTEXT_LIMITS = `https://github.com/${REPOSITORY}/blob/main/docs/SETTINGS.md#how-much-context-a-session-may-use`;

/**
 * The command that reviews what changed since a review: the one place that writes it. `flag` is the comment flag that
 * was typed for that review, without which the settings could post what the person kept from being posted; `url` names
 * the PR where the command could take another one without it.
 */
export const sinceText = ({ mode, url = '', flag = '' }) => `/pr-${mode}${url ? ` ${url}` : ''} --since${flag ? ` ${flag}` : ''}`;

/**
 * That command for a review's own receipt, and where and when to run it. `advice` is what it depends on when the
 * receipt's text is made (`executeReview`).
 */
function sinceCommand(run) {
  const { flag = '', follows = false, url = '' } = run.advice ?? {};
  return { command: sinceText({ mode: run.mode, url, flag }), here: url ? '' : ' in this conversation', wait: follows ? ' once the automatic comment step that follows has ended' : '' };
}

/** The way out where `--since` cannot go on from a review (`whole` in `run.wrapUp`): the command that was typed, for the whole PR, and what bars it where the review's record does. */
const wholeAgain = ({ unfit }, wait) => `the same command again${wait}, for the whole PR${unfit ? `: --since cannot build on this review (${unfit})` : ''}`;

/**
 * What a review left out and what a person can do about it: where the files are named, that the cause of a failed
 * session comes first, the models of the sessions that held a single file and met a compaction (`reviewerFailures`,
 * set once the reviewer sessions ended), and the command that has the files reviewed. The notice names no file: a path
 * is Azure DevOps' text, and the panel reads a receipt's own lines.
 * '' where every pass reviewed every file, and for a run that was stopped, also while its report was delivered.
 */
function renderCoverageNotice(run, status) {
  const summary = run.reviewSummary?.coverage, { full = [], other = false } = run.reviewerFailures ?? {};
  const { stopped = false, url = '' } = run.advice ?? {}, { command, here, wait } = sinceCommand(run);
  const left = status === 'COMPLETE' && Number.isInteger(summary?.files) && summary.reviewedByAll < summary.files;
  if (stopped || (!left && !(full.length && ['PARTIAL', 'INCOMPLETE'].includes(status)))) return '';
  const text = [
    ...(left ? [`The report names at its top the changed files that were not reviewed${summary.passes > 1 ? ', or not in every pass' : ''}.`] : []),
    ...(other ? ['A session failed; its line above or the report says why: where that needs a fix, fix it first.'] : []),
    ...(full.length ? [`OpenCode tried to compact a session that had a single file to review, as it does when the model's context is full (${full.join(', ')}): where OpenCode's limit for that model is lower than the model's own, raise it in opencode.json first (${CONTEXT_LIMITS}).`] : []),
    // Without a usable review nothing was saved, so the command that was typed is run again, also one with `--since`.
    // Whether `--since` can go on from the review is one answer, which the line on wrapping up goes by as well.
    !left ? url ? `Then run ${command}.` : 'Then run the same command again.'
      : run.wrapUp?.whole ? `To have those files reviewed, run ${wholeAgain(run.wrapUp, wait)}.`
        : `To have those files reviewed, run ${command}${here}${wait}: it reviews them and what changed since, and keeps the rest.`,
  ].join(' ');
  return `\nCoverage notice: ${text.replace(/^(?:The|A) /, word => word.toLowerCase())}\n`;
}

/**
 * Whether the PR can be wrapped up (`run.wrapUp`, set with the report: the answer of `wrapUp` in wrap-up.mjs and, as
 * `line`, the line a preview has too), how to go on from here, and how many comments on the PR can be closed. '' for a
 * review that is not COMPLETE.
 */
function renderWrapUpNotice(run) {
  if (!run.wrapUp) return '';
  const { line, way, whole, asks, comments } = run.wrapUp, { command, here, wait } = sinceCommand(run);
  const target = whole ? wholeAgain(run.wrapUp, wait) : `${command}${here}${wait}`;
  const go = way === 'fix' ? `Fix what is in the way and push, then run ${target}. A finding you will not fix can be left out, as long as the comments are not posted: Adjust findings… in the terminal panel, or the comment commands below.`
    : way === 'look' ? `Run ${target}; nothing has to be pushed first.${asks ? ' It says so when there is nothing newer.' : ''}` : `After another push, run ${target}.`;
  const open = !comments ? '' : comments.unread ? ' Whether comments about fixed findings are still open on the PR could not be read.'
    : ` ${comments.threads.length} comment(s) on the PR are still open although every finding they are about was judged fixed: the report links them.`;
  return `\nWrap-up notice: ${line} ${go}${open}\n`;
}

/**
 * What a review made with `--since` builds on, and what became of that review's findings, in numbers. Where a session
 * that checked them failed, the command that checks again what another check could still settle, and why it failed
 * (`checkFailures`, set once the sessions ended) where no session's line above says that: one that could not be
 * started has no line, and one whose answers could not be used did not fail as a session.
 */
function renderSinceNotice(run, since, head) {
  let text = `this review builds on review ${since.review} (${since.short} → ${head}): ${since.files.reviewed} file(s) reviewed now, ${since.files.carried} carried; earlier findings: ${earlierCounts(since)}; new findings: ${since.findings.new}.`;
  const { failed, sessions, undecided } = since.check;
  if (failed) {
    const why = (run.checkFailures ?? []).filter(cause => !run.stages.some(stage => stage.error === cause)).slice(0, 3).map(cause => oneLine(cause).slice(0, 200)).join(' | ');
    const { command, here, wait } = sinceCommand(run);
    text += ` ${failed} of the ${sessions} session(s) that checked the earlier findings failed${why ? ` (${why})` : ''}.`;
    if (undecided) text += ` To have ${undecided} finding(s) checked again, run ${command}${here}${wait}; nothing has to be pushed first.`;
  }
  return `\nSince notice: ${text}\n`;
}

/**
 * The receipt of a run whose process ended before its receipt (OpenCode was stopped, or the machine restarted),
 * which the next AZPR that loads at its place delivers. It says no more than the run's record: a stage whose end
 * the record holds has that status, one that had not ended is INTERRUPTED. `outcome` says what became of the
 * sessions that no other record owned, and names the review a saved review or a comment run belongs to.
 */
export function renderInterruptedReceipt(record, outcome, settings) {
  const comment = record.mode === 'comment', id = record.review ?? record.run;
  let body = `[AZPR ${record.run}] INTERRUPTED${comment ? `; source review=${id}` : ''}\n` +
    `Reason: AZPR's record of this /pr-${record.mode} says that it was still under way when its OpenCode process ended. Where a receipt of this run arrived before this one, that receipt stands.\n`;
  const rows = stagesInOrder(record.stages).map(stage => `- ${stage.role}${stage.label ? ` [${stage.label}]` : ''}: ${/^[A-Z_]+$/.test(stage.status ?? '') && stage.status !== 'RUNNING' ? stage.status : 'INTERRUPTED'}; session=${stage.sessionID}`);
  if (rows.length) body += `${rows.join('\n')}\n`;
  if (comment) {
    if (outcome.review) body += `Acted on ${outcome.review}.\n`;
    body += !outcome.saved
      ? `\nReview ${id} is not saved, so nothing more can be done with it: where you still need its comments, run the review again.${record.publishes ? ' Comments posted before OpenCode ended stay on the PR.' : ''}\n`
      : record.publishes
        ? `\nComments it posted before OpenCode ended stay on the PR. Read the preview with /pr-comment ${id} --show before you publish again: publication skips the comments whose markers it finds on the PR, and an automatic one may have held items for a person.\n`
        : `\nIt posted nothing (a preview). /pr-comment ${id} --show shows the review's saved preview if there is one, and /pr-comment ${id} plans one.\n`;
  } else if (record.mode === 'check') body += '\nWhere you still need its answer, run /pr-check again.\n';
  else body += outcome.saved
    ? `\nReview ${id} was saved before OpenCode ended: /pr-comment ${id} --show shows its saved preview, or says how to plan one.\n`
    : `\nWhere you still need a review of the PR, run /pr-${record.mode} again.\n`;
  if (outcome.gone || outcome.left) {
    body += `\nSession notice: ${outcome.gone} reviewer session(s) of this run are gone (deleted now, or before OpenCode ended).${outcome.left ? ` ${outcome.left} could not be deleted yet: they take no commands, and AZPR tries again after every run.` : ''}${outcome.kept ? ` ${outcome.kept} are kept on record while debug.enabled is on, like those of a review that did not complete.` : ''}\n`;
  } else if (outcome.kept) body += `\nSession notice: ${outcome.kept} reviewer session(s) of this run are kept on record while debug.enabled is on, like those of a review that did not complete.\n`;
  else if (outcome.notDeleted) body += `\nSession notice: the reviewer sessions of this run that are still there stay: AZPR deletes no private session here (deletePrivateSessions, or an OpenCode that cannot delete sessions).\n`;
  body += `\nThis command has ended and all reviewer grants have been revoked. outputLanguage=${settings.outputLanguage}.`;
  return body;
}

export function renderReceipt(run, report, status, error, settings) {
  const rows = stagesInOrder(run.stages).map(renderStageReceipt).join('\n');
  // A review states coverage and verification next to its status: whether every changed file was reviewed,
  // with several passes how many files every pass reviewed, and that nothing verified the findings separately.
  const reviewing = ['review', 'deep', 'quick'].includes(run.mode), summary = run.reviewSummary?.coverage;
  // Of the changed files: how many were reviewed at all, where that is not every one, and with several passes how many every pass reviewed.
  const counted = Number.isInteger(summary?.files);
  const once = counted && summary.reviewedOnce < summary.files ? `, ${summary.reviewedOnce}/${summary.files} file(s) reviewed` : '';
  const every = counted && summary.passes > 1 ? `, ${summary.reviewedByAll}/${summary.files}${once ? '' : ' file(s)'} in every pass` : '';
  const method = reviewing ? `${summary ? `; coverage ${summary.complete ? 'complete' : 'incomplete'}${once}${every}` : ''}; verification none` : '';
  let body = `[AZPR ${run.id}] ${status}${method}\n${error ? `Reason (${run.phase ?? 'workflow'}): ${error}\n` : ''}${rows}${rows ? '\n' : ''}`;
  // Of the sessions whose answer stands: none does of one that failed, or that a stopped run left under way.
  if (run.stages.some(s => s.repairs?.length && !['FAILED', 'RUNNING'].includes(s.status))) body += `\nRepair notice: some answers did not meet the output contract and the same session was asked to correct them. Remaining problems were downgraded per item (NEEDS_INFO, a merge or rating left out, ${run.stages.some(s => ROLES[s.role]?.format === 'fix-check') ? 'an earlier finding that is "cannot tell", ' : ''}or skipped comments) instead of discarding the review.\n`;
  if (run.stages.some(s => s.attempt > 1)) body += '\nRetry notice: a stage failed for a transient reason and ran again in a new session.\n';
  if (run.stages.some(s => s.followUp)) body += '\nFollow-up notice: a session answered PARTIAL and named unfinished work, so the same session was asked once to continue (follow-up=completed, still-partial, unusable or failed). A follow-up that failed or gave no usable answer kept the answer it followed.\n';
  if (run.draft) body += '\nIncomplete draft notice: the review did not complete; its observations are unconfirmed and not input for PR comments.\n';
  if (run.sessionsRemoved) body += `\nSession notice: ${run.sessionsRemoved} reviewer session(s) of this run were deleted when it ended; only a session that holds the report or draft is kept (deletePrivateSessions). debug.enabled keeps them all.\n`;
  // Only the two commits, which Azure DevOps gave as SHAs: what changed after the reviewed one is in the report.
  if (run.sourceMoved) body += `\nSource notice: the PR source moved during the review (${run.sourceMoved.reviewed.slice(0, 12)} → ${run.sourceMoved.current.slice(0, 12)}); the report describes ${run.sourceMoved.reviewed.slice(0, 12)}.\n`;
  // A review made with `--since`: the review it builds on, the two commits and the counts, each by its form.
  const since = reviewing && status === 'COMPLETE' ? sinceRecord(run.since?.method) : null, head = since && COMMIT.test(run.since.head ?? '') ? run.since.head.slice(0, 12) : '';
  if (since && head) body += renderSinceNotice(run, since, head);
  if (reviewing && status === 'COMPLETE') body += renderWrapUpNotice(run);
  if (reviewing) body += renderCoverageNotice(run, status);
  body += renderDiagnosticNotices(run, settings);
  body += renderSaveNotices(run.unsaved, { review: run.id, recordError: run.recordError, recordGap: run.recordGap });
  body += run.mode === 'check'
    ? '\nStatus: READY means AZPR can read the PR through the Azure DevOps REST API; it does not review or approve the PR.\n'
    : run.mode === 'comment'
      ? ''
      : '\nStatus: COMPLETE means at least one review session produced a usable result. A REPORTED finding was checked by its reviewer against the source and by the runtime for form and source only; nothing verified it separately. A finding that failed the runtime\'s checks, or that comes from an answer that was not usable, is NEEDS_INFO. Coverage says whether every changed file was reviewed, and with several passes how many files every pass reviewed. PARTIAL means no session produced a usable result. A review whose PR source moved while it ran says so at the top of its report and describes the commit it reviewed. None of these approves the PR.\n';
  if (since && head) body += `For this review, made with --since: COMPLETE means that a reviewer session of this run produced a usable result for the files reviewed now, or that no file had to be reviewed; a carried file counts as review ${since.review} covered it. ` +
    'That an earlier finding is fixed is a model\'s reading of the code: the check ran no code, AZPR confirmed only that lines it names changed, and a finding it could not settle counts as not fixed.\n';
  if (run.userContext) body += '\nSupplementary context applies to this command only.\n';
  if (report) {
    const last = run.reportStage;
    // A review that could not be saved owns no session after a restart, so the session that holds its report may be
    // deleted then: the report goes with the receipt as well.
    const unsaved = Boolean(run.unsaved?.has('review'));
    if (last?.reportQueued) body += `\nReport delivery: report queued to session=${last.sessionID}.\n${unsaved ? 'The review could not be saved, so that session may be deleted after an OpenCode restart: the report is enclosed below as well.\n' : ''}`;
    else if (run.stages.length) body += '\nReport delivery: the report could not be queued to a review session; it is enclosed below.\n';
    if (settings.returnReport === 'full' || run.draft || ['PARTIAL', 'INCOMPLETE'].includes(status) || !last?.reportQueued || unsaved) {
      body += `\nReport data:\n<azpr_report_data>\n${enclose('report', report)}\n</azpr_report_data>\n`;
    }
  }
  if (['review', 'deep', 'quick'].includes(run.mode) && status === 'COMPLETE' && settings.returnReport !== 'full') body += '\n' + renderCommentActions(run.id, settings.outputLanguage, run.afterReview, { unsaved: Boolean(run.unsaved?.has('review')), carried: run.carriedFrom ?? '', examples: run.adjustExamples }) + '\n';
  body += `\nThis command has ended and all reviewer grants have been revoked. outputLanguage=${settings.outputLanguage}.`;
  return body;
}

/**
 * Content search that could not run limits the whole review, and the tool told
 * only the models. The runtime states it in the report and the receipt, so it
 * does not depend on a model mentioning it. Empty when every search ran.
 */
export function searchLimitation(run, settings) {
  const refused = run?.searchUnavailable;
  if (!refused?.size) return '';
  const megabytes = settings?.azure?.archiveMegabytes;
  // Only an archive over the limit is something the setting changes.
  const setting = ![...refused.values()].some(Boolean) || !megabytes ? ''
    : megabytes < MAX_ARCHIVE_MEGABYTES ? ` azure.archiveMegabytes is ${megabytes}; it accepts up to ${MAX_ARCHIVE_MEGABYTES}.`
      : ` azure.archiveMegabytes is at its maximum of ${MAX_ARCHIVE_MEGABYTES}.`;
  // In a fixed order: which read was refused first must not change the text the planner is given.
  return `Content search (azpr_search_code) was unavailable: ${[...refused.keys()].sort().join('; ')}. Sessions could find and read files but not search file contents, so callers and other uses of the changed code may not have been checked.${setting}`;
}

export function renderDiagnosticNotices(run, settings) {
  const notices = [];
  const sum = key => run.stages.reduce((n, s) => n + (s[key] ?? 0), 0);
  const blocked = sum('blockedNativeToolCalls'), failures = sum('toolFailures'), timeouts = sum('toolTimeouts');
  if (blocked) notices.push(`\nTool notice: ${blocked} attempt(s) to use a tool this role may not use were blocked before execution.\n`);
  if (failures) notices.push(`\nTool error notice: ${failures} tool call(s) failed. A completed review does not erase these; inspect the original tool results.\n`);
  if (timeouts) notices.push(`\nTool timeout notice: ${timeouts} Azure DevOps read(s) exceeded the per-call timeout after retries and were abandoned.\n`);
  const idle = stagesInOrder(run.stages).filter(stage => stage.failureClass === 'idle');
  if (idle.length) notices.push(`\nInactivity notice: the stage inactivity watchdog stopped ${idle.length} stage(s) (failure=idle) after ${idle[0].idleStop?.idleSeconds ?? 'workflow.stageIdleSeconds'} s without activity: ${idle.map(stage => `${stage.role}${stage.label ? ` [${stage.label}]` : ''} after ${stage.idleStop?.lastActivity ?? 'an unknown activity'}`).join('; ')}. The model stream, a tool or OpenCode stopped responding; a stopped stage runs again in a new session while workflow.stageRetries allows.\n`);
  const search = searchLimitation(run, settings);
  if (search) notices.push(`\nContent search notice: ${search}\n`);
  if (run.abortUnconfirmed) notices.push('\nCancellation warning: OpenCode did not confirm session settlement. Requests already sent may still be running or billed.\n');
  if (run.debug?.directory) notices.push(`\nPrivate debug directory: ${run.debug.directory}\n`);
  for (const warning of run.debug?.warnings ?? []) notices.push(`Debug warning: ${warning}\n`);
  return notices.join('');
}
