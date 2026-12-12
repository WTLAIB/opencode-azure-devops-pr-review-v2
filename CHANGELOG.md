# Changelog

## 0.6.1 — 2026-12-13

AZPR is tested with OpenCode 2.5.1 instead of 2.4.5. OpenCode 2.5.1 was
compared with 2.4.5, the last version studied, through 2.4.6 and 2.5.0: the
host fixtures pass on all four with 0.6.0's code, in copies whose constant
named the release under test, and the same counts, and in the three smoke
runs private sessions were sent the same requests on 2.5.1 as on 2.4.5, the
same number of times, once what differs between any two runs (IDs, times,
ports, paths, version numbers) is set aside. None of the forms of the host
that AZPR tells things apart by changed, so a review runs as with 0.6.0: the
code is 0.6.0's but for the version it names as tested, the prompt files are
those of 0.6.0, no setting is new, and settings and saved reviews are used as
they are.

- **What OpenCode 2.4.6 to 2.5.1 change around a review, now documented.**
  With AZPR's rules as they are, the newer host reports some outcomes another
  way: a response that OpenAI's chat or Responses protocol marks as a refusal
  fails its turn (2.5.1); OpenCode tries by itself to recover from more of
  the rejections that a provider gives for a request's size (2.4.6), GitHub
  Copilot's 408 for a request it received too slowly among them (2.5.0); a
  used-up Claude Code plan is a used-up quota, which nothing tries again
  (2.5.1); and OpenCode Go's refusal of a workspace has a type of its own
  (2.4.6). The
  [release notes](docs/releases/v0.6.1.md#what-opencode-246-to-251-change-around-a-review)
  give each with its conditions and what was measured.
- **A stated limitation.** From 2.4.6 a request that the provider rejects for
  its size, and from 2.5.0 also GitHub Copilot's 408 for a request it
  received too slowly, is an `overflow` for AZPR wherever OpenCode attempts a
  compaction for it, and AZPR tries no `overflow` again in a new session.
  Where such a rejection reached AZPR with its status before, this changes
  what follows (for a bare HTTP 413 nothing changes: it was an `overflow` by
  its status already). In short: no stage is given a new session for such a
  rejection any more, and a reviewer's shard of several files is split, also
  where its session already had a usable answer. The
  [comparison](docs/VALIDATION.md#a-limitation) says what changes for each
  stage and turn.
- **The [team guide](docs/ENTERPRISE.md) adds managed `plugin.use` policies
  and the experiment `env_secrets`.** From OpenCode 2.5.0 an allow rule of
  such a policy admits AZPR's Git package only where it names the package's
  whole source, tag included, or is a bare `*`; the npm package is matched by
  its name on every release. With `env_secrets` (2.5.1, off unless switched
  on), the secrets stored in OpenCode go into the environment of every shell
  command, a reviewer's included where `shell` lets it run one. The guide
  also corrects what it said of interrupting another session: from 2.4.6
  the model of an ordinary conversation is offered that tool by default, and
  can interrupt one of a review's sessions whose ID it is given.
- **The terminal UI's host fixtures hand a tmux socket on only once its
  server is gone.** Where they end a terminal and start another on the same
  socket, they wait until tmux says that no server runs there, and fail at
  that place where the server is still there after five seconds. Every
  command they send to a tmux server is killed outright when its time runs
  out, so that a tmux that stops answering cannot hold their cleanup, and
  with it the failure.
- Tested with OpenCode 2.5.1 (was 2.4.5).

OpenCode 2.4.6 and 2.5.1 add five database migrations, and 2.4.6 moves the
records of artifacts out of the table where 2.4.5 keeps them. 2.4.5 does not
refuse a database that 2.5.1 migrated, but nothing shows that it works there,
so going back to 2.4.5 needs a backup made before the upgrade. The
[release notes](docs/releases/v0.6.1.md#upgrading-opencode) give the
commands, tried in a sandbox with both releases. AZPR 0.6.1 runs on OpenCode
2.4.5 as well, and 0.6.0 on 2.5.1: upgrade in either order.

## 0.6.0 — 2026-12-08

After a push, `/pr-review <PR URL> --since` reviews what changed since the
latest saved review of the PR and keeps the rest. A command without the flag
does what it did: two scripted runs of commands without it (a review, its
preview, adjustments, publication to a PR that had moved, the step that
follows a review by itself, a second review of the PR) were made on 0.5.11
and on this version, many times each, with stand-ins for the host, the models
and Azure DevOps and compared as text. What every stage was sent, the
notices, the requests to Azure DevOps and the files of the state directory
are the same in both versions; the debug records differ only as they differ
between two runs of 0.5.11, in the order in which sessions and requests that
run side by side are recorded (the [validation record](docs/VALIDATION.md)
has the numbers). The prompt files, the settings and the tested host
(OpenCode 2.4.5) are those of 0.5.11.

- **`--since`: a review that builds on the last one.** Also for `/pr-deep` and
  `/pr-quick`; `/pr-review --since` without a URL takes the PR of the
  conversation's current review. AZPR takes the latest saved review of the PR
  that was made with the same command, reviewer models, rating and output
  language. A file is not reviewed again only where Azure DevOps lists it the
  same way for both commits (the same kind of change, earlier path and
  content), its comparison of the two pushes does not name the file, and every
  pass of the earlier review covered it; every other file is reviewed as in a
  full review. A finding on unchanged lines is carried with its ID, text and
  severity on the lines it has now, marked as carried and not reviewed again;
  lines are followed on the PR's own side of a file. A finding there whose
  lines are not found unchanged and together, or whose path is not shown to
  hold the same file as before (a rename that the earlier review did not see
  is listed with it, say), is listed as retired with the reason, as is one on
  the target branch's side of a file that Azure DevOps does not list the same
  way for both commits, and nothing says that it was fixed. New findings take
  the next IDs, so an ID names one finding along a chain of reviews. Carried
  findings are one source in the duplicate check, where none of them is merged
  away, and are not rated again. No model is told that a review builds on
  another.
- **Where it cannot build on the earlier review, it reviews nothing** and
  names the command that reviews the whole PR: no saved review made with the
  current models, rating and language; a rebase or a force push that left the
  reviewed commit out of the history; another target branch; a file of the
  earlier review's changed files that is no longer among the PR's, as when its
  change was taken back or the file was renamed; a file list or a comparison
  that Azure DevOps did not give whole, or a changed-file list of either
  iteration that names a path twice; the PR at the commit the earlier review
  reviewed with no file left to review. It never reviews the whole PR in place
  of what was asked, and never builds on an older review.
- **Comments are not posted twice.** A carried finding whose comment the
  earlier review had posted when the new review was made, and that is still on
  the PR in the same thread, is skipped before any planner runs, and no new
  comment takes a posted comment's marker. `--exclude` and `--severity` made
  on the earlier review carry over for the carried findings. A review that
  took adjustments over, or that a person adjusted, is never posted by itself:
  its step previews it. Automatic publication also posts nothing where no
  finding is new and no inline comment is planned. The summary lists every
  current finding that a person did not exclude and names those reported new.
- **What a review says of itself.** A review made with `--since` is saved with
  `method.version` 2 and what it builds on; its report names the earlier
  review, the two commits and the counts at its top, marks each carried
  finding and lists the retired ones; its receipt has a `Since notice:` line;
  its comments' disclosure line says that findings were checked in this review
  or in an earlier review it builds on. Once saved it needs nothing of the
  earlier review. AZPR 0.5.0 to 0.5.11 list and show such a review and do not
  plan, adjust or publish it.
- **Limits**, each stated where the feature is described: a carried finding
  was not looked at again; only reviews this OpenCode process holds count;
  a publication record knows a comment by its marker and not by its finding,
  so that in a narrow case one inline comment is missing or posted twice;
  what is posted for the earlier review after the new one was made is not
  known to it.

## 0.5.11 — 2026-12-07

A saved review now records which changed files each of its passes reviewed.
Nothing a review does, shows or posts changes: this release prepares a later
version that reviews only what changed since an earlier review, which has to
know which files a pass left out. One scripted review, its preview and its
publication to a PR that had moved were run on 0.5.10 and on this version
with stand-ins for the host, the models and Azure DevOps, and compared as
text: once what differs between any two runs is replaced (the directory, the
IDs, times and measured durations, a digest and a word made of those), what
every stage was sent, the notices, the requests to Azure DevOps and the
files on disk are the same but for the new record. The prompt files, the
settings and the tested host (OpenCode 2.4.5) are those of 0.5.10.

- **The record of a review's coverage, file by file.** A review kept two
  numbers of its coverage: the changed files reviewed in at least one pass,
  and those reviewed in every pass. The saved review now also holds the lists
  they count (`fileCoverage`): for each pass the changed files it reviewed,
  and an entry for each reviewer session whose answer names unfinished work
  (its pass, its session, the files that session was given and that work as
  the report words it). An entry is made of the answer a session's work ends
  with and of the unfinished work it names: an answer that left a file out
  without naming any, and one that a follow-up turn replaced, make none. New
  on disk is which file counted for which pass and which session named which
  unfinished work; no path and no words of a model are stored that a saved
  review did not hold already, and nothing reads the record in this version.
  A review saved by an earlier version has none and is used as before;
  0.5.10 uses a review saved by 0.5.11 as it uses its own.
- **Where the lines of a file at one commit are at another, in one place.**
  The rule that places a comment on a PR whose source moved since its review
  (0.5.6) is now a function of its own (`rangeMapper` in `src/diff.mjs`), so
  that the later version can apply the same rule to findings. A publication
  to a moved PR makes the requests it made, in the order it made them: a
  file is read when the first comment that needs it is placed, and one
  publication asks for a file at a commit once.

## 0.5.10 — 2026-12-06

AZPR is tested with OpenCode 2.4.5 instead of 2.4.2. OpenCode 2.4.5 was
compared with 2.4.2, the last version studied, through 2.4.3 and 2.4.4: in
the three smoke runs of the host fixtures, private sessions were sent on 2.4.5
what they were sent on 2.4.2, request by request, once what differs between
any two runs (paths, IDs, times) is set aside. Two behaviours of the host that
AZPR relies on changed, and this release follows them. The prompt files are
those of 0.5.9, no setting is new, and settings and saved reviews are used as
they are.

- **A step that OpenCode 2.4.5 retried no longer fails its pass.** Where a
  model's response broke off and OpenCode retried the step by itself, AZPR
  took the turn's answer only where the failed step carried OpenCode's mark
  that it was retried. OpenCode 2.4.5 clears that mark once the retried step
  starts, so with AZPR 0.5.9 a turn that OpenCode had recovered failed as
  transient, the pass was tried again in a new session, and a second break
  failed it. AZPR now also counts a failed step that it saw marked while it
  prepared the turn's next request, after a retry that it allowed in that
  turn: each allowed retry stands for the one failed step that the request
  after it follows, so no other error is taken for a retried step. On
  OpenCode 2.3.0 through 2.4.4, which keep the mark, nothing changes. The
  stage record lists the steps seen so (`retriedMarks`).
- **A declined shell request on OpenCode 2.4.5.** With `shell: "ask"` or
  `"inherit"`, a shell request of one of AZPR's sessions that a person
  declines without a reason still ends that session's turn, which fails and
  is not tried again. Through 2.4.4 OpenCode recorded that end as a
  shutdown, without a marker, and could start another execution at once,
  whose request AZPR refused. On 2.4.5 the decline ends the execution as a
  person's stop does, with the marker of an interrupt, and withdraws what
  woke the session until then: the notice of a background command that
  waited starts no execution. Where the model's response in that step had
  already failed (a stream that broke off, say), the execution ends as that
  failure, on 2.4.2 to 2.4.4 as on 2.4.5, and such a notice can start
  another one, whose request AZPR refuses. The host fixture holds the forms of 2.4.5, and now also a
  turn whose last request the provider refused while such a notice waited:
  OpenCode starts the next execution before AZPR's wait for the session
  ends, and AZPR's check of the turn refuses its request.
- **A message that OpenCode 2.4.5 left unfinished ends its turn there.** From
  2.4.5 OpenCode settles an assistant message that it finds unfinished when an
  execution starts or ends: with the error of an interrupt, or, where the
  execution failed, with that execution's error. AZPR takes a message with
  the error of an interrupt for the end of the execution, as it takes a step
  that OpenCode interrupted: the turn fails as interrupted and nothing of it
  is taken. A turn whose execution failed fails by that failure, as before.
- **Rows of AZPR's private data stay within 2,000 characters.** From OpenCode
  2.4.3 the native read returns a line whole where it fits a page of 50 KiB;
  through 2.4.2 it cut a line after 2,000 characters. AZPR keeps writing rows
  that every supported host returns whole, and the host fixture now holds
  both: rows of at most 2,000 characters, and a line of 2,001 that 2.4.5
  returns whole.
- **What OpenCode 2.4.3 to 2.4.5 change around a review, now documented.**
  A new session that names no model (`opencode run` without `-m`, an ACP or
  API client), and whose agent names none, gets from OpenCode 2.4.5 the
  `model` of `opencode.json` where that model is enabled, and otherwise can
  get the model of the most recently updated top-level session that is not
  archived, which during a review, and afterwards through the session that
  keeps its report, can be one of AZPR's: set `model` to a model that is
  enabled to keep that default your own. A phone
  notification of a run that ended carries the last 500 characters of the
  session's last answer (2.4.3), here a reviewer's or a planner's, and a
  level set for one session, on the phone or on the server, decides before
  the phone's default. A session ID from a receipt, pasted into the terminal
  UI's command palette, opens that session (2.4.4). `-p` is the short form of
  `--prompt` (2.4.5), which should not send AZPR's commands either. Token
  counts that a provider reports with the size of the context are recorded
  sized to it (2.4.4), so a stage's `tokens` can differ from the bill. The
  [team guide](docs/ENTERPRISE.md) adds the experiment `codemode_agents`
  (2.4.3), `home_memory` reading the sessions of every directory (2.4.4) and
  managed `experimental.tool.auto` policies, which can make a reviewer wait
  for a person (2.4.4).
- Tested with OpenCode 2.4.5 (was 2.4.2).

OpenCode 2.4.3 to 2.4.5 add six database migrations, and 2.4.4 moves the
files it keeps beside the database (`blobs`) to names of their own and
deletes the old ones, so going back to 2.4.2 needs a backup made before the
upgrade. The [release notes](docs/releases/v0.5.10.md#upgrading-opencode)
give the commands, tried in a sandbox with both releases. AZPR 0.5.10 runs on
OpenCode 2.4.2 as well: upgrade AZPR first.

## 0.5.9 — 2026-12-05

The summary of a review is posted last, so that a pull request's Overview in
the Azure DevOps web UI shows it first. How a review is made, the prompt
files, the settings, the text of the comments and the tested host (OpenCode
2.4.2) are those of 0.5.8.

- **The summary is posted last, and the comments before it in the reverse of
  its index.** The Azure DevOps web UI lists a pull request's newest thread
  first, and AZPR posted its summary first, so the summary stood at the very
  bottom of the Overview, under the last of its comments. A publication now
  posts the inline comments first, in the reverse of the order in which the
  summary's index lists their findings, and the summary last: after a
  publication of the whole preview, the Overview shows the summary on top
  and the comments under it in the order of its index. A comment for
  findings reported on the same lines takes their shared row of the index,
  and a comment for one defect at several places the row of the place it
  stands at.
- **What is posted stays as it was.** A preview's comments, their text and
  markers, and what each request sends are those of 0.5.8, so a preview saved
  by 0.5.8 is posted as it is, and comments already on a pull request are
  found by their markers as before. Receipts list the items in the preview's
  order, the summary first, as before.
- **A comment of AZPR's is found in its own thread, also where a reply
  quotes it.** Where someone quoted one of AZPR's comments, its hidden marker
  included, in a reply in another thread, a later publication could take
  that reply for the comment: it recorded the reply's thread, and its receipt
  said that the pull request kept an earlier text of a comment that had not
  changed. A marker now belongs to the thread whose first comment holds it,
  in a publication's records and in the thread a new preview names where it
  keeps a comment off lines that carry one of AZPR's; a reply that quotes it
  counts only where no first comment holds it (the comment was deleted, say).
- **The progress of a long publication counts what was posted.** Every ten
  requests a publication says how far it is. It gave its place in its list,
  refused and timed-out requests included, so ten refused comments read
  "Posted 10/10" before a receipt that listed them as failed; it now gives
  the number of items posted so far.
- **What can still stand above the summary.** A comment that a later
  publication posts (one sent again after it failed, one that automatic
  publication held for you, one placed after the PR's source moved) stands
  above a summary that is already on the pull request, and so can a comment
  whose sending timed out, if Azure DevOps completes it after the summary. A
  publication that stopped before its summary posts none; a later one that
  sends it sends it after the comments that are left. A thread someone
  replies to or changes may move, other clients may list threads otherwise,
  and a pull request commented on by an earlier version keeps its order:
  AZPR changes no comment it posted.

## 0.5.8 — 2026-12-05

The terminal panel has a scroll bar and keeps a finding's level on one row
in the summary table beside the conversation, and a drag from elsewhere that
ends on `close` or on a session's row no longer acts there. How a review is
made, the prompt files, the settings, the notices and the tested host
(OpenCode 2.4.2) are those of 0.5.7.

- **The panel shows where you are in a long report or preview, and the mouse
  takes you anywhere in it.** When the text is longer than the panel, a
  scroll bar (OpenTUI's own) is drawn in the panel's last column: drag its
  thumb, click its track to jump there, or turn the wheel, which now moves
  three rows a notch as OpenCode's own views do (it moved one). None of them
  takes the keyboard from the prompt, so you can read with the mouse and type
  the next command. The bar is drawn over the text's right margin, so no line
  is wrapped anew when it appears, and its track has the panel's own
  background, beside the conversation and full screen: only the thumb shows,
  in the colour of `close`. A panel whose text fits has no bar.
- **A drag from elsewhere that ends on `close` or on a session's row picks
  nothing there.** `close` closed the panel on any release of the button
  over it, and a session's row opened its session on any release: a drag
  from a step to `close` closed the panel, and one from a row to another
  opened both sessions. Both are now clicked as the steps at the panel's
  foot are: pressed and released on the same thing with the pointer still on
  it, so a drag that began elsewhere picks nothing where it ends (to let go
  of what you pressed, release the button off it). A click on a row opens
  its session as before, without giving the panel the keyboard first. A
  press on the scroll bar ends what was pressed elsewhere, so the release of
  a drag of the bar picks no step it ends on, also not a step whose earlier
  press lost its release. Finish a drag inside the panel: OpenCode covers
  the conversation only while the panel has the keyboard, which a press on a
  step, a row, `close` or the bar does not give it, so a drag from one of
  them released over the conversation can act there, and over OpenCode's
  answer to a permission request it can give the answer it is released on.
- **The summary table keeps a finding's level on one row.** Beside the
  conversation the summary table of a report or preview broke `Severity` and
  `🟡 medium` over two rows, because every column of a table wider than the
  panel was narrowed in proportion (OpenTUI's default for a table). Tables
  are now fitted with OpenTUI's balanced fitter: a column narrower than an
  even share of the table's width keeps its width, and only the wider ones
  are narrowed. So a level stays on one row with its icon wherever the panel
  is about 40 columns wide or more, which it is beside the conversation
  unless you make it narrower. Every table in the panel is fitted so, and a
  column a little wider than an even share can now wrap where it did not: at
  some widths a stage's name in the table of models at the end of a report
  takes two rows.
- **The recording of the terminal panel shows this version.** The recording
  at the top of the README and the panel's pictures on the demo page were
  made again with the 0.5.8 release candidate on OpenCode 2.4.2. The
  recording of adjusting findings, which posts comments on a test PR, still
  shows 0.5.7; `docs/DEMO.md` says which version each was made with. The
  renderer of the recordings now draws block and box-drawing characters to
  the edges of their cells, as a terminal does: with the font's glyphs
  alone, the scroll bar and every border showed a gap at each row. Every
  other picture and video of a terminal recording that shows such characters
  was rendered again from its recording, so none shows such a line in
  segments; nothing else in them changed. The earlier recording's walkthrough video,
  rendered again, is attached to this release.

## 0.5.7 — 2026-12-02

A review's sessions are named in plain words, in the terminal panel and in
OpenCode's session list, and the panel says first whether each one is done;
the npm package is published from GitHub Actions. How a review is made, the
prompt files, the settings and the tested host (OpenCode 2.4.2) are those of
0.5.6.

- **A review's sessions are named by reviewer and part, and a row of the
  panel begins with its state.** A reviewer session was `Review pass 1/2
  shard 3/7`, which read like a review that had passed, with its state last
  and dim. It is now `Review (reviewer 1 of 2, part 3 of 7)`: the first of two
  reviewers (a pass) on the third of seven parts of the changed files (a
  shard; a part that was split in two is `part 3a of 7` and `part 3b of 7`).
  The other stages say the same in the same way: `Duplicate check (group 1
  of 3)`, `Severity rating (batch 2 of 2)`, `Comment plan (page 1 of 2)`, and
  `…, attempt 2` after the name for a retry. The names are those of the
  sessions' titles in OpenCode's session list, the receipt's rows, the
  progress notices, the review's warnings and the headings of the reviewers'
  notes in a report. OpenCode's session list shows the name, not whether a
  stage completed: the panel and the receipt say that. In the terminal panel
  a session's row begins with its state (`running`, `finished`, or what the
  receipt says of its stage, such as `complete`, `partial` or `failed`) in
  the colour of its dot, and an interrupted stage has the colour of a failed
  one. Sessions that an earlier version created keep their names.
- **The npm package is published from GitHub Actions, with provenance.** A
  pushed release tag starts `.github/workflows/publish.yml`, which runs in an
  environment that accepts only `v*` tags, checks that the tag names the
  package version and a commit on `main`, waits until CI has passed on that
  commit, runs `npm run check` and `npm test`, and publishes a clean export
  of the tag through npm's trusted publishing (OpenID Connect) instead of a
  stored npm token. For each version it publishes, npmjs.com shows the commit
  and the workflow run it was built from. `docs/RELEASING.md`
  describes the step, and how a maintainer publishes by hand where the
  workflow cannot.
- **The recordings and pictures show this version.** The recording of the
  terminal panel at the top of the README, the recording of adjusting
  findings before publishing, the Azure DevOps comments that it posted and the
  pictures of the setup dialogs were made again with the 0.5.7 release
  candidate on OpenCode 2.4.2; `docs/DEMO.md` records how.

## 0.5.6 — 2026-12-01

A push to the PR no longer costs a review. Until 0.5.5 a review whose PR's
source branch received a commit while it ran ended `STALE`: it was not saved,
and none of its comments could be posted, however small the push; a review
whose PR moved after it could be previewed but not posted. The tested host
stays OpenCode 2.4.2. The prompt files are those of 0.5.5, no setting is new,
and settings and saved reviews are used as they are.

- **A COMPLETE review whose PR moved while it ran is saved and can be
  commented on.** A changed source commit no longer changes a review's
  status: it is COMPLETE where an answer was usable and PARTIAL otherwise (a
  PARTIAL review is not saved, as before), and it stays a review of the commit
  it read. The report opens with that commit, the one the PR was at when the
  review ended, and what Azure DevOps lists as changed between those two
  updates of the PR (the first 20 paths as literal text, and the reported
  findings in any of them); the receipt names the two commits (`Source
  notice`), and a preview of such a review says it inside the preview. None
  of this is given to AZPR's models. The comment step follows as for any
  COMPLETE review. No review ends `STALE` any more.
- **Publication places each comment on the PR's current commit.** Where the
  PR's source is not the reviewed commit, a publication you start reads each
  inline comment's file at both commits, as the bytes it holds, and sends the
  comment where the lines it quotes are now, only where every one of them is
  unchanged and they are still together; repeated text must be the same
  occurrence as before, and a comment for several places is sent only where
  every place it lists is still on the same lines. Any other comment is
  `CHANGED`: it is not sent, its row says why, and every later publication
  checks it again. The receipt opens with both commits and shows where a
  comment went that is not on the lines the preview shows; the attempt record
  keeps that place, so a later publication still shows it. What you approve
  in a preview is its text: after a push some of it may be left out, never
  added to or changed. A publication to a PR that did not move sends what
  0.5.5 sent.
- **Automatic publication waits for you when the PR moved.** With
  `afterReview: publish` or `--publish` after the PR URL, nothing is posted,
  not even the summary, if the source commit it reads is not the reviewed
  one: the run ends `PREVIEW`, and `/pr-comment <id> --publish` posts the saved
  preview, placed as above, without a model.
- **The summary names the reviewed commit.** Every summary planned from now on
  has a line with the reviewed source commit under its index, since the places
  it lists are that commit's.
- **The terminal panel draws every session with a solid dot.** A finished
  session had a hollow circle; its colour and the word after its name still
  say its state.

## 0.5.5 — 2026-11-29

What a command leaves when OpenCode ends while it runs (it is stopped, or the
machine or the WSL distribution restarts). Until 0.5.4 its private sessions
stayed in OpenCode's session list and the conversation never heard what
became of the command. The tested host stays OpenCode 2.4.2. The prompt files
are those of 0.5.4, no setting is new, and settings and saved reviews are used
as they are.

- **A command that OpenCode's end interrupted gets a receipt, and its
  sessions are dealt with.** Every run is now on record from its start until
  its cleanup is done (`runs/<id>.json` in AZPR's private state directory):
  the run, where its receipt goes, the project folder, the OpenCode process,
  and every private session with its stage's status. The run's `STARTED`
  notice waits for the record's first write, and a session's prompt for the
  write that names it; where the record cannot be written, the run goes on
  and its receipt says so. The next time AZPR loads in that project folder on that
  machine (in the same OpenCode workspace, where the command ran in one), it
  deals with a run whose process has ended: it deletes the run's
  sessions that no saved review or other record keeps (while debugging it
  keeps on record those the command had not already chosen to delete, like
  those of a review that did not complete; with `deletePrivateSessions:
  false` it leaves them), and delivers the receipt
  `INTERRUPTED` where the command would have answered. The receipt lists each
  session with the status its stage had, names a saved review of the run
  (`/pr-comment <id> --show`), and for a comment run says to read the preview
  before publishing again: comments it posted stay on the PR. One loader
  deals with a run, also where several OpenCode processes share the state
  directory, and a run that is still under way in another process is left
  alone.
- **A review or check is refused in a session that an earlier process left.**
  `/pr-review`, `/pr-deep`, `/pr-quick` and `/pr-check` are refused in a
  session that one of AZPR's records names or whose own agent is one of
  AZPR's private agents, as they were in the sessions AZPR knew from its own
  process; `/pr-comment` and the other commands work there as before.
- **A session whose deletion OpenCode never answered is tried again.** In
  0.5.4 it stayed among its review's sessions until the review was evicted,
  up to twenty reviews later. Now the run that asked for the deletion records
  the session as still to be deleted, and AZPR tries again after every later
  run until OpenCode says it is gone; meanwhile it takes none of the
  runtime's commands. A
  run that ended during its cleanup is dealt with by the next load as above.
  Such a session that 0.5.4 left still waits for its review's eviction.
- **A receipt says what its run could not save.** Where a save of the
  review, its preview, the record of what it posted, or the choice of the
  current review failed and no later save of the review carried it, the
  receipt says what that means after a restart (`Save notice`); a review that
  could not be saved has its report enclosed in the receipt as well, since
  the session that holds it may be deleted after a restart. Where the run
  could not be kept on record, a `Record notice` says that its sessions would
  not have been dealt with had OpenCode ended; where only a session was
  prompted before its record named it, it says that of that session.
- **The private state directory is checked.** It and the directories AZPR
  keeps directly in it must be the user's own and writable by no one else (a
  directory of the user's own is made so), and a file that decides a deletion
  or a receipt (a record of a run or of sessions, a saved review that is
  loaded) must be a regular file of the user's own that no one else can write
  to. A fallback directory of the predictable name under the system temporary
  directory that is not the user's own, or is a link, gives way to a private
  one.
- **The terminal panel shows an interrupted run.** `INTERRUPTED` ends its
  run in the panel but is not what happened last, like `REPLACED`: a command
  typed after the restart stays the panel's subject. Where it is all there is,
  the panel shows it, and the run's session rows say `interrupted`.
- **A host fixture for an OpenCode that ends while a review runs.**
  `tests/host-v2-restart.mjs` ends OpenCode during a review, once as the
  managed service (`opencode serve --service`) with debug on and once as
  `opencode serve` with debug off, and holds what the next load does: the
  receipt in the conversation, the session kept or deleted, and a check typed
  in that session refused, also where no record names it. CI runs it.

## 0.5.4 — 2026-11-28

Two fixes that the recheck for 0.5.1 found and left for the next version.
The tested host stays OpenCode 2.4.2. The prompt files are those of 0.5.3, no
setting is new, and settings and saved reviews are used as they are.

- **Typing a finding's ID in the list of findings selects that finding.** In
  the terminal panel's list of findings (**Adjust findings…**), OpenCode's
  own search listed the best match first: among twelve findings, `F-1`
  listed F-11 first, and Enter opened F-11. The list now answers by a search
  of AZPR's own: an ID typed in full (letters A to Z in either case, a
  hyphen and digits, which a word such as `UTF-8` is too) lists the finding
  of that ID alone, and no row where the list has none; anything else lists
  the rows whose title holds every word typed, in the order they are listed.
  The list is drawn without its headings ("Findings", "Then"), and each row
  still shows its level or "left out".
- **An answer that reaches the model's output limit is no longer taken for
  another message.** After a response that reached the model's output
  limit, OpenCode asks the model to go on, with a message of its own. AZPR
  0.5.3 took that message for someone else's: it failed the turn, ran the
  shard once more in a new session, which failed the same way, and its
  receipt spoke of another message. Now a response of the turn that reached
  the limit (`finish=length`) is the turn's own outcome: nothing of that turn
  is taken, and it fails as `output-limit` with an error that names the
  limit. Where the session then has no usable answer (its first answer was
  cut, say), a reviewer shard of several files is split in two, as for a full
  context. A stage that fails as `output-limit` is not run again in a new
  session, since the same input is likely to be cut again: a shard of one file, a
  duplicate check, a rating or a planning page fails then. A correction or
  follow-up that fails as `output-limit` leaves the latest usable answer
  standing, where there is one. A compaction attempted in the turn makes it
  `overflow` instead, as for a full context, so a shard of several files is
  split (0.5.3 failed such a turn for OpenCode's message where its marker
  said it succeeded). A person's interrupt, a later response that ended the
  turn otherwise (a provider's error, a broken stream), or another failure
  that ended its execution after the cut response decides as before; the
  error names the cut response all the same.
- **A host fixture for answers cut by the output limit.**
  `tests/host-v2-output-limit.mjs` runs two reviews on the real host with a
  fake model: one whose cut answer OpenCode has the model continue, and one
  where every answer is cut until OpenCode gives up. It holds the finish
  OpenCode records on such a step and the error it records when it gives up,
  and CI runs it.

## 0.5.3 — 2026-11-28

A turn of one of AZPR's sessions ends where the execution that took its
prompt ended, also at a step OpenCode ended by an interrupt. This removes a
known limitation of 0.5.2: with `shell: "ask"` or `"inherit"`, a shell request
that a person declined without a message left the turn open, and what OpenCode
then did in the session by itself could get a model request and tools. The
tested host stays OpenCode 2.4.2. The prompt files are those of 0.5.2, no
setting is new, and settings and saved reviews are used as they are.

- **A declined shell request ends its turn at the declined step.** Declined
  without a message (OpenCode's full-screen terminal UI and its desktop app
  give none in AZPR's sessions), OpenCode interrupts that step and records the
  end of its execution as a shutdown, which leaves no marker of the turn's end.
  AZPR 0.5.2 counted a turn to the first such marker, so where something woke
  the session meanwhile (the notice of a background command that ended, say),
  it let the model request and the tool calls of the execution that OpenCode
  started then through, refused the turn afterwards and tried the pass again in
  a new session. Now the declined step is the turn's end (`endsExecution` in
  `host.mjs`): its message carries OpenCode's error "Step interrupted", or,
  where another error came first in that step, the declined call carries
  OpenCode's decline. Nothing OpenCode starts in that session afterwards gets
  a model request, a retry or a tool, and the turn fails as interrupted
  (`failure=permanent`) and is not tried in a new session. A reviewer's first
  turn fails its pass, as it already did when nothing woke the session, and
  after a correction or follow-up turn the latest usable answer stands, where
  there is one, as for any turn that fails. Where the stage fails, its line
  says `terminal=interrupted` (for a plain decline it said
  `terminal=missing-idle`), also where a marker follows the step, which may be
  a later execution's. A decline with a message still lets the session go on.
- **A host fixture for declined requests.** `tests/host-v2-decline.mjs` runs
  four reviews on the real host with a fake model (a request declined without
  a message; one declined after a background command ended; the same where the
  declined step also ended with a finish reason OpenCode does not know; one
  declined with a message) and holds the forms of OpenCode that AZPR tells
  such an end by. CI runs it.
- **CONTRIBUTING names the fixture runs each kind of change needs.** It spoke
  of "the last two" runs where six runs of the terminal UI follow.

## 0.5.2 — 2026-11-27

AZPR is tested with OpenCode 2.4.2 instead of 2.4.1. OpenCode 2.4.2 was
compared with 2.4.1, the last version studied, and needs no change to how
AZPR runs a review: in the three smoke runs of the host fixtures, private
sessions were sent on 2.4.2 what they were sent on 2.4.1, request by request,
once what differs between any two runs (paths, IDs, times) is set aside. The prompt files
are those of 0.5.1, no setting is new, and settings and saved reviews are
used as they are.

- **`/pr-check` notes another OpenCode version instead of warning of it.** On
  an OpenCode other than the tested one, and on one that does not say its
  version, the OpenCode row is `ok` and names the tested release in a note.
  It was a WARNING, which read as if something were wrong: reviews run on an
  OpenCode V2 host that provides what AZPR needs, and what a host lacks is
  still reported where it matters (the Project boundary WARNING without the
  permission hook, a command's error or receipt that names a missing method,
  the host's plugin list; see [compatibility](docs/ARCHITECTURE.md#compatibility)).
  A script that looked for the OpenCode WARNING should read the OpenCode
  row's note instead.
- **A turn whose prompt is gone says what is known.** OpenCode 2.4.2's
  terminal UI can take the last prompt back (Esc twice before the model
  answered), and in a reviewer's session that prompt is AZPR's. Measured on
  2.4.1 and 2.4.2 by calling the routes the terminal UI uses, in its order,
  the turn fails as interrupted. Where the prompt is gone before AZPR reads
  the session, the error now says that the prompt is not among the session's
  messages exactly once and that it may have been taken back or removed by a
  compaction; before, it named only a compaction. [Debugging](docs/DEBUGGING.md#diagnosis-order) says how a prompt is taken back
  and what the receipt then shows. Stop a run with `/pr-stop`, not in one of
  its sessions.
- **Phone notifications.** From OpenCode 2.4.2 on, OpenCode's mobile app can
  notify a paired phone when a top-level session's run ends. AZPR's private
  sessions are top-level sessions, so one review can send several notices; a
  phone newly registered without settings gets them all. AZPR leaves these
  settings alone: set the phone to notify only when attention is needed, or
  mute the `[AZPR …]` sessions there. The README and the validation record
  now say so.
- Tested with OpenCode 2.4.2 (was 2.4.1). The tested release is one constant,
  `TESTED_HOST_VERSION` in `src/host.mjs`: CI installs the release it names,
  the installer's closing message and the contributor's instructions read it,
  and a test holds the README to it. Comments and documents date a host
  behaviour that AZPR relies on as "OpenCode A to the tested version", so a
  move of the tested release changes only what changed.
- OpenCode 2.4.2 offers image and video generation to a conversation as
  Code Mode tools instead of tools of their own. Private sessions are
  offered neither, as before; the host fixture now also checks every private
  request of its run for their names.
- Now documented (0.5.1 behaves the same): with `shell: "ask"` or
  `"inherit"`, a shell request of one of AZPR's sessions (a reviewer's, say)
  that a person declines without a reason fails that session's turn, and
  OpenCode's full-screen terminal UI and desktop app give none in AZPR's
  sessions (`opencode mini` asks for one, which the model then receives as
  the command's result). Where the decline ends the step, OpenCode records
  the end of that execution as a shutdown, which leaves no marker of the
  turn's end, so what the session does until a later marker, while AZPR
  waits for it, counts to that turn; AZPR takes no answer of it. See
  [debugging](docs/DEBUGGING.md#diagnosis-order) and the
  [validation record](docs/VALIDATION.md#known-limitations).

OpenCode 2.4.2 adds no database migration to 2.4.1, so going back to 2.4.1
needs no restored database. AZPR 0.5.1 also runs on 2.4.2 (with the OpenCode
WARNING row), so the order of the two upgrades does not matter.

Known and not changed by this release: those that 0.5.1 lists below (see the
[validation record](docs/VALIDATION.md#known-limitations)).

## 0.5.1 — 2026-11-26

AZPR is tested with OpenCode 2.4.1 instead of 2.3.2. OpenCode 2.3.1 to 2.4.1
were compared with 2.3.0, the last version whose interfaces had been studied
one by one, and what they change for AZPR is fixed here, together with
defects that were there on 2.3.0 too. The prompt files are those of 0.5.0,
no setting is new, and settings and saved reviews are used as they are. What
a private session is sent besides its prompt changed (see below), and no
review with a real model was run on this version.

**With OpenCode 2.4.0 or 2.4.1 and the terminal panel, upgrade**: the first
item below could post comments that nobody asked for.

OpenCode 2.4.x:

- **A release the terminal UI makes up no longer picks a step.** OpenCode
  2.4.0 and later end a mouse drag whose release they never saw (the pointer
  left the window with the button down, for instance) at the next press of
  the button, anywhere and any time later, with a release for the element
  that was pressed first. 0.5.0 took that for a click: a step that had been
  pressed and moved on a little was picked by a later click somewhere else.
  In a fixture, with the step **Post 3 comments…** and the next click where
  the question's "Yes" row appears, the three comments were posted. A release
  now counts as a click only within a second of the pointer's last movement
  with the button down; a button held still is a click for any time. The
  rows of the sessions and `close` follow the same rule. A release the
  terminal UI makes up within that second is still taken for a click (it is
  listed below among what is known and not changed). OpenCode 2.3.x makes no
  such release up.
- **A usage limit that a ChatGPT workspace's admin set is named and not
  retried.** OpenCode 2.4.0 reports it as a type of its own
  (`provider.chatgpt-workspace-limit`), which 0.5.0 did not know: a stage
  that hit it started a second session that failed the same way, and the
  receipt said only HTTP 429.
- **One of AZPR's commands that arrives as an ordinary prompt is stopped.**
  `opencode --prompt "/pr-review …"` can submit the text before the terminal
  UI has loaded the commands. With OpenCode 2.4.0 and 2.4.1 that happened in
  14 of 16 starts in a fixture (1 of 12 on 2.3.0 and 2.3.2), and in 10 of the
  14 the conversation ran on OpenCode's built-in free model, which would have
  been sent the PR URL and the context. AZPR now refuses a prompt that
  begins with one of its commands, before any model gets it, and says so in
  the conversation: also before a first setup and while settings of 0.4.x
  wait for their update, when the commands themselves only say that AZPR is
  not ready (not while AZPR is switched off, and not where OpenCode has not
  loaded the plugin). The terminal UI then reports a session
  that failed and may try again in new conversations, which stay empty.
  Start commands in the terminal UI once they are listed, or from a script
  with the command endpoint.
- Tested with OpenCode 2.4.1 (was 2.3.2); `/pr-check` warns on other
  versions. The terminal panel, the setup dialogs and the token field were
  exercised in the new design that 2.4.0 made the default and in the classic
  one.

Private sessions:

- **Local instructions stay out of private sessions.** OpenCode adds to every
  request what it collects for the conversation's directory: `AGENTS.md`
  (from 2.3.1 also `CLAUDE.md` and `~/.claude/CLAUDE.md`), the instruction
  files a configuration lists, and what MCP servers, references and skills
  say of themselves. All of it went to every reviewer, duplicate check,
  rating and comment planning session, although it describes the local
  directory and not the PR: with an instruction file of 54,000 characters,
  the system messages of a small review and its preview grew from 138,000 to
  625,000 characters. Private sessions now get AZPR's own instructions and
  OpenCode's date and environment. For `claude-agent` models, to which
  OpenCode hands its collected instructions another way, AZPR takes them out
  of what OpenCode hands over; what the Claude Code program reads by itself
  (the date and the environment, and possibly an instruction file of the
  working directory) is its own, and was not tried with the real program.
  Your own conversations are not
  touched. A reviewer can still read local files on purpose, and the
  environment names the directory as before. Where AZPR cannot tell these
  parts of a request apart (another plugin rewrote them, or a later OpenCode
  builds them another way), it sends them as it received them, as 0.5.0
  did, and the stage's debug record counts the request.
- **Reading a file beside a nested instruction file no longer fails the
  pass.** When a reviewer's native `read` reads a file of the local project
  in a directory that has an `AGENTS.md` of its own (from OpenCode 2.3.1 also
  a `CLAUDE.md`), OpenCode leaves that file in the session. 0.5.0 took it for
  someone else's message and failed the pass, and its retry too. Such a
  message is now kept from the model and ends no turn.
- **A reviewer's command that goes on in the background no longer fails its
  pass** (only with `shell` set to `ask` or `inherit`). From OpenCode 2.3.1 a
  command that outlasts its timeout, 120 seconds by default, is moved to the
  background, and OpenCode tells the session when it has ended. 0.5.0 took
  that notice for someone else's message: the pass failed, and its retry ran
  the command again. The notice of a command the session itself started is
  now part of the turn, once for each such command. A turn ends where the
  session's work on its prompt ends, which is when the session goes idle and
  not when it has answered: a command that ends before that, also right
  after the answer, is handed to the model in the same turn, which may
  answer once more; one that ends later wakes the session, which then gets
  no model request and no tool, and the answer stands.
- AZPR's tool definitions are no longer in the requests OpenCode builds for
  an ordinary conversation outside a turn (a summary, also the one it writes
  in the background, and a generation such as a side question): six
  definitions, 4,990 characters, that those sessions could never call.

Large inputs:

- **Rows that OpenCode's read returns whole.** A value too large for a prompt
  (a long PR description, the file list of a large PR, a large tool result)
  is handed to a model as a reference to pages, which it reads with OpenCode's
  native read. That tool cuts every line after 2,000 characters, and a row
  held up to 3,000 characters of text, so a model got about two thirds of
  what it read. Rows now fit. They are a file of this version's own beside
  the value; a review that an earlier version saved gets such pages when its
  values are used, and what that version wrote is left as it is. A value
  that this version saves has the same rows under the earlier name as well
  where a hard link can be made, so that its review can still be commented
  on after going back to 0.5.0; where it cannot (a file system without hard
  links, something else under that name) there is no such file, and a review
  is run again after going back.
  A value whose files cannot be made right is not handed to a model. The
  instructions to the models did not change.

Receipts:

- A review's receipt lists the stages by their place in the pipeline (the
  passes in their order, the duplicate checks, the rating), also in its
  inactivity notice, and the report is in the session of the last of them
  that did not fail. Until now these followed the order in which OpenCode had
  created the sessions, which differed between runs of one review.

Documentation:

- Install an exact version: OpenCode 2.4.0 and later update an entry such as
  `…@latest` by themselves, which ends a review that is running. A plugin
  that is loaded before AZPR reloads AZPR when it changes; list AZPR first.
- Corrected: with `claude-agent` models a session's local process ends five
  minutes after the session's last turn, not when OpenCode exits, and
  OpenCode 2.4.0 and later end it when the session is deleted. Claude Code
  keeps a transcript of every such session under its own configuration
  directory, which deleting the OpenCode session does not remove.
- Corrected: OpenCode writes background summaries by default from 2.3.1 on,
  not from 2.3.2.
- The team guide names three opt-in experiments of OpenCode 2.4 that reach
  AZPR's sessions (`full_codemode`, `sqlite_fts`, `home_memory`).

Known and not changed by this release (see the
[validation record](docs/VALIDATION.md#known-limitations)):

- A reviewer's answer that reaches the model's output limit fails its pass;
  the receipt names another message in the turn, not the limit.
- In the list that adjusts findings, typing an ID selects by OpenCode's fuzzy
  search: with ten or more findings, `F-1` selects `F-11`. Read the title of
  the dialog that opens before choosing.
- Page Up and Page Down close the token dialog of `/pr-setup`, as they close
  OpenCode's own dialogs; nothing is saved then.
- With `claude-agent` models, AZPR keeps the instructions OpenCode collected
  out of what OpenCode hands the Claude Code program; whether that program
  reads an instruction file of the working directory by itself (`CLAUDE.md`)
  was not tried with the real program.
- With `claude-agent` models, the note that AZPR adds to a comment planning
  session that has read much does not reach the model: OpenCode's Claude
  Code provider does not send what a plugin adds to a request's system
  parts. The planner then loses its tools for that request without being
  told why.
- Several OpenCode processes share AZPR's state directory, and each knows
  only its own running commands: one that saves a twenty-first review can
  remove the oldest saved review while another process is planning or
  posting its comments, and a process that starts can remove the data of
  another process's run that has gone on for more than a day.
- After a release was lost, a second press within a second of the pointer's
  last movement can still pick the step that was pressed. The second is
  measured where the terminal UI handles the two events: where its input
  waited meanwhile, a press made later counts the same.
- A step, a session's row or `close` that is pressed, moved on a little and
  released more than a second after the last movement is not taken (click
  again), also on OpenCode 2.3.x, which makes no release up.

## 0.5.0 — 2026-11-24

Every review now runs one pipeline: independent review passes, a duplicate
check and a severity rating, then comment planning as before. `/pr-review`,
`/pr-deep` and `/pr-quick` differ only in the models listed for them. The
verifier is gone, and so is the split into a functional and a risk reviewer.
This release changes how findings are produced, what reports and comments say
about them, and the layout of the settings file: the settings of 0.4.x are not
used until you confirm an update that `/pr-setup` shows first (see Upgrading).

For those who used 0.4.x, the change at a glance (the README carried this
table as "What changed in 0.5.0" until 2026-12-13):

| | 0.4.x | 0.5.0 |
| :--- | :--- | :--- |
| Who reviews | `/pr-review` and `/pr-deep`: a functional and a risk reviewer, each with a prompt of its own. `/pr-quick`: one reviewer. | Every mode: one reviewer prompt that covers both, run once per model you list (one to four passes). Each pass reviews every changed file on its own. |
| Checking findings | A verifier checked every finding with tools and could reject, merge, rewrite or add findings. | Each reviewer checks its own findings against the source before it answers. No stage checks them afterwards, and the report, the receipt and every comment say so. |
| Repeated findings | Merged by the verifier, with a short duplicate check after it. | Merged by a duplicate check where different passes reported the same defect. |
| Severity | Set by the verifier; a separate rating ran only with a named `rater`. | Set by a rating that sees only each finding's text, on by default; `"rater": false` keeps the reviewers' levels. |
| Modes | Different stages per mode. | The same stages in every mode; the modes differ only in their models. |
| Settings | A `functional`, a `risk` and a `verifier` model per mode; one reviewer model for `/pr-quick`. | `models.<mode>.reviewers`, a list, and `rater`. `/pr-setup` shows the update of a 0.4.x file and writes it only when you confirm ([upgrading](README.md#upgrading-from-04x)). |
| Finding IDs | `F-`, `R-` and `V-` by role. | `F-1 … F-n` for the whole review. |

Reviews that 0.4.x saved can still be shown, previewed and published. What
the change does to findings, cost and time is measured in the README's
[benchmark results](README.md#benchmark-results): on ReviewBench with its own
judge, and on Martian's Code Review Bench with Martian's.

Why: measured on ReviewBench's test set with two model strengths, a verifier
of the reviewers' own strength rejected 0 of 280 and 3 of 1,185 candidate
findings and added few of its own, for 30% and 54% of a review's cost; two
passes of one reviewer prompt found about as much as the functional and the
risk reviewer together. What is lost with the verifier is named there too:
its additions, and for the stronger model a rewrite that read better in about
one finding in eight. The runs, their judge (our own, not the benchmark's)
and their limits are in the [validation record](docs/VALIDATION.md).

Measured before the release with ReviewBench's own judge, against 0.4.6 with
GPT-6.2 Sol on 24 pull requests of its test set: two passes found about as
many reference issues (49.1% against 51.5%) at 58% of the cost, with 89.7% of
their findings judged valid against 93.2%; three passes matched 0.4.6 (51.2%,
93.2%) at 78% of the cost; four found more (54.8%, and 65.6% of the high and
medium ones against 60.6%) at about the same cost
([validation record](docs/VALIDATION.md#050-against-046-on-reviewbench-with-its-own-judge-2026-11-24)).

Reviews:

- **Passes instead of roles.** `models.<mode>.reviewers` lists one to four
  models (`provider/model` or `provider/model#variant`); each entry is one
  pass, and an entry may repeat. A pass is an independent reviewer session per
  shard that covers function and failure behaviour, reads beyond the diff and
  checks each of its findings against the source before it answers. Passes do
  not see each other's work, and all sessions of a review share
  `workflow.parallelSessions`.
- **No verifier.** Nothing checks a finding after its reviewer. The runtime
  checks what it can check without judging: every field is there, the
  location exists at the reviewed commit, and the session that reports a
  finding read that file. Findings that pass are `REPORTED`; the others are
  `NEEDS_INFO` and never commented on.
- **Finding IDs are `F-1`, `F-2`, … for the whole review**, numbered by place
  (HEAD before BASE, then path and lines) and then by pass. The IDs no longer
  say which reviewer found something, and they do not depend on which session
  finished first. A reviewer numbers its findings in a range of its shard
  (`F-1001`, …); where its text names one of its own findings, the text
  names that finding's review ID afterwards, or the finding it was merged
  into. Code in the text (a code span, a fenced block, an ID written between
  quotes) stays as written.
- **A duplicate check across sessions.** Where different reviewer sessions
  reported findings on one side of one file, a session of the first reviewer
  model compares them and merges repeated reports of one defect (the same root
  cause and the same correction). The same kind of mistake at several places
  stays several findings; one comment may still cover them, as since 0.4.6.
  The check never merges two findings of one session, also not through a
  third finding: the runtime refuses such a merge. A check that fails keeps
  every finding. The finding that stays records the reports it stands for.
- **A severity rating, on by default.** After the duplicate check, sessions
  without tools rate the reported findings from their text alone, without the
  level their reviewer gave them, so that the findings of different models
  stand on one scale. `models.<mode>.rater` is `""` (the first reviewer model
  rates), a model, or `false` (no rating; the reviewers' levels stay). The
  report shows the reviewer's own level where the rating changed it. In 0.4.x
  the rating ran only with a named rater.
- **`/pr-deep` and `/pr-quick` are the same review with other models.** An
  empty list leaves the mode off, which is the default for both; no mode falls
  back to another mode's models. Deep is for stronger models, a higher
  variant or more passes; quick is usually one pass of a fast model.
- **Coverage is two numbers** when a mode has several passes: the changed
  files reviewed in at least one pass, and those reviewed in every pass. A
  pass that fails costs depth, which the second number and a warning show; a
  file is unreviewed only when no pass reviewed it. A review is `COMPLETE`
  when at least one session gave a usable answer, `PARTIAL` when answers came
  but none was usable, and without a result when every session failed.

Reports, receipts and comments:

- A report states status, coverage and method separately, and says in its
  first lines that findings were checked by their reviewer and that no
  separate verification ran. A receipt's first line reads
  `COMPLETE; coverage complete; verification none` (with several passes:
  `coverage complete, 12/12 file(s) in every pass`; where not every changed
  file was reviewed, also how many were: `coverage incomplete, 11/12 file(s)
  reviewed, 10/12 in every pass`).
- Comments carry a new disclosure line: "Review method: findings checked by
  their reviewer against the source, no separate verification", followed by
  the models. Comments already on a pull request keep the line they were
  posted with, and AZPR recognises all three wordings as its own.
- Reviews saved by 0.4.x can still be shown, previewed and published. A
  review whose findings a verifier confirmed is planned with the wording of
  0.4.6 and its comments keep the old line.
- Comment planning, previews, adjustments, automatic comments and publication
  work as before, with the first reviewer model as the planner. A
  `/pr-comment --publish` that only posts a saved preview needs no model and
  does not read the model catalog.
- A correction turn that fails or gives no usable answer no longer costs a
  usable one, in any stage: the latest usable answer stands (a follow-up's,
  where it had one), and the items it would have repaired stay degraded. So
  does a follow-up whose context overflows on a shard of one file. A
  duplicate check that returns no list of merges counts as failed.

Settings (`version: 3`):

- New: `models.review.reviewers`, `models.deep.reviewers`,
  `models.quick.reviewers` (lists), and `models.<mode>.rater` for all three
  modes (`""`, a model, or `false`).
- Removed: `models.<mode>.functional`, `risk` and `verifier`,
  `models.quick.reviewer`, the documentation-only `models._help`, and
  `workflow.shardFindings`, which sized the verifier's batches.
- `/pr-check` shows each mode's passes and which model rates.

Upgrading from 0.4.x:

- The settings of 0.4.x (`version: 2`) are kept as they are and not used.
  Until they are updated, AZPR's commands only say that the settings need an
  update; no review and no Azure request starts.
- `/pr-setup` shows what the update changes before anything is written. In
  OpenCode's terminal UI it asks, in a list whose first row keeps the file.
  In other clients it prints the changes and the command that confirms them
  (`/pr-setup --migrate <word>`); the word belongs to the file as it was
  shown, so a file that changed meanwhile is shown again.
- The update turns the functional and the risk model of a mode into its two
  passes, in that order, and drops the verifier model. A quick reviewer
  becomes a list of one. A named rater stays. `/pr-deep` stays off when it
  was off, also when only some of its three models were set. Every other
  setting keeps its value. The update repairs nothing: a value 0.4.x could
  not use stays where it goes now, and so does a setting this version does
  not know, so that `/pr-setup` names it afterwards; a mode whose models
  already name `reviewers`, which 0.4.x refused, is kept as it is, and where
  it is written as this version writes a mode, the update shows the passes
  it then runs. A first setup's update is loaded at once; settings that are
  in use wait for a restart, as always.
- What changes without being asked for, and is named before you confirm: a
  mode without a rater now gets its findings rated by its first reviewer
  model (`"rater": false` turns that off), and with `afterReview` set to
  `publish` the comments of the new reviews are posted automatically although
  no verifier confirmed their findings.
- Source installations: `install.sh --replace` carries a version-2 settings
  file over byte for byte and says so (also one whose version reads `2.0`,
  as 0.4.x accepted); `/pr-setup` then updates it.

Setup:

- `--model M` on a first setup writes M twice for `/pr-review` and once for
  `/pr-quick`. `--review-model`, `--quick-model` and `--deep-model` take one
  model (the mode's usual passes: two, one and two), `M*N` for N passes, or
  entries separated by commas for different models; `off` turns quick or deep
  off.
- In the terminal UI a model row asks for one model and then for the passes:
  take what is shown, add a pass of the same or another model, or take the
  last one away. Picking the saved first model again starts from the saved
  passes.

Compatibility:

- Tested with OpenCode 2.3.2 (was 2.3.0); `/pr-check` warns on other versions.
- The private agents are now `azpr-<mode>-reviewer`, `-reviewerb`,
  `-reviewerc`, `-reviewerd`, `-dedupe`, `-rating`, `-comment-plan` and, for
  review and deep, `-comment-plan-verified`. The names of the 0.4.x roles
  stay reserved.

## 0.4.6 — 2026-11-21

One defect that a pull request makes at several places now gets one inline
comment that lists the other places, where each place had a thread of its own.
The reviewer and verifier instructions are those of 0.4.5, so a review finds
and verifies as before; the comment planner's instructions changed, and no
setting is new.

Comments:

- A mistake repeated in several places (the same wrong call in each handler,
  the same stale text in each copy) is one finding per place, since each place
  needs its own correction. Each of them used to get an inline thread with
  much the same text: twelve moved files with one inherited defect were twelve
  threads to read and resolve. The comment planner may now write one comment
  for such findings, at the place that shows the mistake most clearly.
- AZPR lists every other place under that comment, in a section
  `**📍 Also at** (the same defect; fix these places with it):` (in Chinese
  `**📍 其他位置**`): one row per other finding with its file, its lines and
  its ID. The rows are the findings' own locations, not text the planner
  wrote, and the list is plain: nothing is collapsed or linked, so its own
  markup holds nothing back in automatic publication (a file name is checked
  like any other text of the comment).
- Findings share a comment only when they have the same severity (high or
  medium), lie on different lines of files the pull request changes, and the
  planner says they are the same mistake with the same correction. Places
  that need different corrections keep their own comments, and when unsure
  the planner keeps findings apart. The preview shows a shared comment with
  all its findings and the planner's reason.
- A place is listed as its finding states it. The runtime therefore offers a
  finding only when the file has those lines at the reviewed commit and its
  name can stand in a list unchanged, and it accepts a shared comment only
  when its anchor touches the lines of exactly one of its findings, which is
  where the comment stands. A text that ends inside a code fence or a raw
  HTML block, which would take the list in, is sent back for correction.
- The review is unchanged: it still has one finding per place. Each keeps
  its row in the summary index, its ID, and can be left out or given another
  severity after a preview.
- A shared comment has a marker of its own, made of its file, the lines it
  quotes and the other places it lists. Publication skips it only when that
  marker is on the pull request, so `ALREADY_PRESENT` means that this very
  comment, with every place, is there. The markers of comments for one place
  are unchanged, and so is publication.
- Which findings may be such repeats is settled before the planning pages are
  made, and only when at least two of them have one severity and lie at
  different places. When all findings fit one page (at most four, within a
  page's text), that page is offered its findings of equal severity at
  different places. Otherwise, where two of them fit one page together, a
  grouping pass runs first: one more stage of the comment planner, usually
  one request, whose input is the findings that could share a page with
  another one of their severity, and which says which are one mistake at
  several places. A group then shares a
  page, which can hold more than four findings. A pass that fails costs only
  the grouping (a progress notice says so, and the comments are planned one
  per place), and a run that is stopped during it plans nothing more.
- Nothing posted is ever changed, and an item the PR already has is skipped
  as always. When a pull request with a shared comment is planned again, the
  planner is told which other places that thread says it covers, so they get
  no thread of their own; the list is read back only where AZPR wrote it, in
  the comment that opened the thread.
- A shared comment and a comment for one place are not put on the same
  quoted lines (a thread per place from an earlier version, say): when
  planning, the comment is sent back and the planner is asked for another
  place or to skip the finding as discussed, and a comment that still stands
  there is not planned, with the reason shown in the preview.

The README's benchmark section now says what each precision measures: the
share of comments on Martian's list of issues, next to the share of findings
that ReviewBench's judge rated valid.

## 0.4.5 — 2026-11-20

While a run is under way, the terminal panel offers to stop it. The reviewer,
verifier and comment-planning instructions are those of 0.4.4, and no setting
is new.

The terminal panel:

- A `STARTED` notice says how its run is stopped (`/pr-stop <run-id>`), but
  in the conversation, which a person who reads the panel does not watch, and
  with an ID to copy. While a run is under way (a review, a preview that is
  being planned, a publication, a check) the row at the panel's foot now
  offers **Stop this run…** (`s`), and nothing else.
- Stopping asks first, in a list whose first row is "No, let it run" and
  names the run. "Yes, stop it" sends `/pr-stop` with that run's ID to the
  session on screen, and AZPR takes it like a typed command; the run ends
  with its `CANCELLED` receipt, and requests that were already sent may still
  be billed.
- What is typed into such a question finds a row by the beginning of its
  title: `y` finds "Yes" and `n` "No". The key that opened the question,
  pressed once more than meant, is typed into it, and OpenCode's own search
  would find `s` in "Yes, stop it" alone and select it; now it leaves no row
  for Enter to take. The question before posting answers the same way.
- An answer is acted on only while the panel still shows that run as under
  way. If the run has ended, or the next run has started, while the question
  was open, nothing is sent and the panel says so; a step that reaches AZPR
  after its run has ended stops nothing, and no other run.
- That a run can be stopped comes from the runtime, like every other step: in
  the metadata of the run's `STARTED` notice, which no model reads (the run's
  ID). The text of that notice is unchanged, and progress notices and
  receipts are sent as before. A run that an earlier version started offers
  nothing; it is stopped by typing the command its notice shows.
- Where the panel has no report or preview to show, it said "No report or
  preview yet." also of a run that had ended, such as one that was stopped.
  Once the run has its receipt it now says "This run ended with no report or
  preview to show."
- A click on a step at the panel's foot could be lost (since 0.4.4). The
  steps were drawn anew whenever the panel worked its content out again,
  which every notice and every answer of the server causes, and OpenTUI finds
  what lies under the pointer in the frame it drew last: a press or a release
  that came before the next frame went nowhere. Each step now keeps its
  element, as the session rows do, and its highlight under the pointer.

Documentation:

- The recording at the top of the README and the pictures of the panel in
  the demonstration are new: a real review with the row at the panel's foot
  (the step that stops a run, then posting and adjusting), a review stopped
  from the panel, and the whole terminal in every frame. They showed the
  panel of 0.4.2.

## 0.4.4 — 2026-11-19

After a comment preview, the terminal panel lists what you can do next at its
foot, and picking one does it: post the comments, leave findings out or change
a level, reset that. A conversation used for a review is named after its PR,
and several texts of setup say more exactly what they mean. The reviewer,
verifier and comment-planning instructions are those of 0.4.3, and no setting
is new.

The terminal panel:

- A receipt ends with the commands for the next step, but the panel shows the
  document a receipt encloses, so those commands had to be found in the
  conversation and typed. After a comment preview the panel now lists them in
  one row at its foot, where reading ends: **Post N comments…**, **Adjust
  findings…**, and **Reset adjustments** once there are some. The row is on
  the panel's own ground under a line, stays in place while the text scrolls,
  is level with OpenCode's status bar, and wraps as whole items in a narrow
  panel. One of them is clicked, or picked with its key (`p`, `a`, `u`) while
  the panel has the keyboard; the keys are drawn dim while they would only
  type a letter into the prompt. A label that ends in `…` asks before
  anything is sent.
- Posting asks once more, in a list whose first row is "No, post nothing":
  a key pressed twice posts nothing.
- Adjusting opens the findings as a list with how each is published now.
  Pick one to leave it out or to choose its level; every change is applied
  with one command from the foot of the list (**apply**, `ctrl+s`), which
  stays in view however long the list is, or from the list's last row, and
  the preview is planned again.
- After a review that no preview follows by itself (`afterReview: none`, a
  review that was stopped, or one without findings to comment on) the row
  offers **Preview comments** (`c`) instead of posting, and the findings can
  be adjusted before that first preview.
- Each of them sends the `/pr-comment` command you would type, with the ID of
  the review the panel shows, to the session on screen; AZPR takes it like a
  typed command, so its checks, its `STARTED` notice and its receipt are the
  same. The panel sends nothing by itself and never a prompt. The steps are
  there only for the notice that happened last: once a run starts or another
  receipt arrives, they are gone.
- A click on one of them leaves the keyboard with the prompt: the host gives
  a panel the keyboard on a click, and a key of the panel would then act on
  what is typed next.
- Letting go of the mouse button at the end of a selection of text is no
  click. Text selected down the panel and let go over a session's row opened
  that session, and over `close` closed the panel (since 0.4.2); neither
  happens now, and a step at the panel's foot is not picked that way either.
  A step is picked by pressing and letting go of the left button on it:
  letting go after the pointer has left the step picks nothing.
- An answer is acted on only while the panel still shows what it was given
  for. If the preview is planned again, another session comes on screen or
  the panel is closed while a question is open, nothing is sent, and the
  panel says so: a preview is not posted unread.
- A panel knows only what its own conversation was told, and a command typed
  in a review's own session, or in another client, changes the review without
  a notice there. Each command the panel sends therefore ends with
  `--seen <word>`, which names the saved preview and the adjustments its step
  was offered for; AZPR refuses the command when they are others by now
  (`Review <id> is no longer as it was shown: …`), and `/pr-comment --show`
  shows the saved preview again with its steps. A command you type needs no
  such word and acts on the review as it is.
- What can be picked comes from the runtime, in the metadata of the notice
  that offers it (which no model reads), not from the text on screen: which
  review, whether its preview can be posted, and each finding with its level
  and whether it is left out. It goes with the document that notice encloses:
  under a report a preview is planned, never posted. The text of every other
  notice is unchanged. A review with more than 200 findings offers nothing
  to pick.
- A preview that is planned again is shown from its beginning, wherever the
  one before it was left, and the text that scrolls no longer touches the
  panel's header.
- A session whose model has answered is shown as `finished` until its run's
  receipt names its result (`complete`, `failed`). It was shown as `idle`,
  OpenCode's word for a session at rest, which read like a fault while the
  verifier was still working.

Comments:

- A run's receipt is written after its sessions were cleaned up, when another
  `/pr-comment` command may already have run. A preview that another command
  adjusted, planned again or posted in that moment was still shown in its
  run's receipt as the preview to post. Such a run now ends with a receipt of
  a status of its own, `REPLACED`, which shows nothing of that preview,
  offers nothing and does not make its review the current one; the other
  command's receipt is the one to read. The terminal panel takes it for the
  end of that run, not for what happened last.

Conversations:

- OpenCode names a conversation when its own model first runs there, which an
  AZPR command never makes it do, so a conversation used only for reviews
  stayed "New session" in the session list. A check or a review now names a
  conversation nobody named after the PR its URL names, for example
  `AZPR: PR #123 (repository)`. The PR's own title is not used.
- A name that is there stays. OpenCode has no rename that applies only to an
  unnamed conversation, and nothing ties a rename it reports to the call
  that made it, so AZPR's own name gives way wherever it can tell and also
  where it cannot: it follows the renames the host reports, and a name that
  a person or OpenCode's model gives in the same moment is written back
  where AZPR's write may have replaced it. One conversation is named by one
  watch at a time; the watch stays open for a few seconds after AZPR's
  write, is not closed while a write is under way, and is ended properly
  when the plugin is unloaded. A host that reports no renames gets no name
  from AZPR. With debug records on, `conversation-name.json` says how naming
  ended. What this cannot rule out (a person who gives a name and then
  exactly the words AZPR wrote, both in that moment, keeps the name given
  first) is said in `docs/ARCHITECTURE.md`, "Authorization and isolation".

Setup:

- Without usable settings, OpenCode's command list described every review
  command as "AZPR setup required; run /pr-setup", also in a project
  directory that only needed a restart because the settings had been saved
  from another one. It now says "AZPR is not ready here; run /pr-setup to see
  what it needs", which holds for both, and `/pr-setup` says which it is.
- The settings list says what each model is for (`for /pr-review`,
  `for /pr-quick`, `for /pr-deep`). The dialog of the deep model says what
  makes one: a model stronger than the review model, or the same model with a
  higher variant, which reasons longer; `/pr-setup --help`, the **Deep
  models** rows of `/pr-check` and the settings schema say the same.
- "Settings file" in the list, and `/pr-setup --help`, name the section of
  the README that describes every setting, with its address:
  [all settings and defaults](README.md#all-settings-and-defaults).

Documentation:

- The README shows the result and a recording first, then the first review,
  and keeps its reference part in sections that are named in one table;
  detail that is looked up, not read through, is folded. The settings
  reference is no longer folded.
- The quickstart shows a recording of the setup dialogs, and the README the
  list of settings.
- A source installation has one more file, `src/tui-actions.mjs`: 36 in all
  for manual copying.

## 0.4.3 — 2026-11-18

`/pr-setup` sets AZPR up in OpenCode's terminal UI: dialogs ask for the
organization, a proxy if the network needs one, the token and a model, check
the token with Azure DevOps and save it in a file only you can read; a first
setup needs no restart. Afterwards the same command lists the settings to
change. And after a review, the next thing you say in the same conversation
no longer costs one model request per AZPR notice. The reviewer, verifier and
comment-planning instructions are those of 0.4.2, and no setting is new.

Setup in the terminal UI:

- Until now a first setup meant creating the PAT file by hand in a terminal,
  typing a model ID into `/pr-setup`, editing JSON for a proxy, and
  restarting the OpenCode service. In OpenCode's terminal UI, `/pr-setup`
  without options now opens dialogs for it: the organization (its name, or
  the URL of a pull request), a proxy, the token, and a model picked from
  OpenCode's list.
- The proxy is asked before the token, because the token is checked over the
  network; Enter skips it. After a proxy, the CA certificate file of a
  company that inspects HTTPS is asked the same way.
- The token is typed or pasted into a field that shows only how many
  characters it holds. AZPR asks Azure DevOps once whether it works for the
  organization and says what was refused: the token, the organization, or
  the way there. When Azure DevOps cannot be reached, the proxy or the CA
  file can be set right there and the same token tried again; it can also be
  saved unchecked.
- The token is saved alone in a file only you can read (mode 600), in one
  step: a file made for it, `${XDG_CONFIG_HOME:-~/.config}/azpr/pat-<organization>`
  (with a number where that name is taken), which the settings then name;
  or, for a new token of the same organization, the token file the settings
  name already. Setup overwrites no other file: the default PAT file of
  setup with options, `azpr/pat`, may be the PAT file of several settings
  files, so the dialogs only read it. The token is in no conversation,
  notice or log.
- With settings in place, `/pr-setup` lists them with their values:
  organization, token, proxy, CA certificate file, the review, quick and deep
  models, output language, what follows a review, the report in the
  conversation, progress notices, the review panel and debug records. A
  change is saved at once. Posting comments without a preview asks once
  more, with "no" first. The command palette has the list too ("AZPR:
  settings").
- A saved token belongs to the organization it was checked for: it is never
  sent to another one, and another organization in the list asks for a token
  of its own, which is checked and saved together with it, in a new file
  beside the first. The earlier token's file is left as it is, and AZPR says
  where it is.
- When AZPR has no usable settings, the terminal UI says so once after it
  starts and names `/pr-setup`.
- The dialogs only ask: the plugin's server part checks every answer, writes
  the two files, and is the only part that contacts Azure DevOps. Other
  clients, such as the desktop app, do not load the dialogs; there
  `/pr-setup` prints its instructions as before.

Setup, in every client:

- A first setup is loaded at once, with the dialogs and with options: the
  review commands work without a restart of the OpenCode service, in the
  project directory where setup ran. Another project directory that the same
  OpenCode service had already opened without settings still needs the
  restart, and its review commands say so. A change to settings that are in
  use takes effect after a restart as before, and `/pr-setup` says so.
- `/pr-setup` takes options that change one setting each in existing
  settings, without `--replace`: `--proxy`, `--ca-file`, `--review-model`,
  `--quick-model`, `--deep-model`, `--language`, `--after-review`, `--report`,
  `--progress`, `--panel` and `--debug`. They can be combined, also with the
  options of a first setup (`--proxy` behind a company proxy, for example).
  `/pr-setup --help` lists them.
- A source installation has one more file, `src/tui-setup.mjs`: 35 in all
  for manual copying.

Notices and the conversation's model:

- AZPR's notices (`STARTED`, `PROGRESS`, the receipts) wait in the
  conversation's inbox and start no response of its model. Until now, when
  you then prompted that conversation, OpenCode 2.3.0 answered your prompt
  and after it gave each waiting notice a turn of the conversation's model:
  a review with its comment preview leaves about eight notices, so about
  eight more requests, each carrying the whole conversation, and the model
  replied to each notice. The notices are now left in the inbox the way
  OpenCode leaves its own notices about background shells, and the
  conversation's model reads all of them together with your prompt, in one
  request. In the terminal fixture, a prompt after 16 notices made 17
  requests of the conversation's model before and makes 1 now.
- A notice that arrives while the conversation's model is working is handed
  to it at its next step, or in one request right after its answer; before,
  each such notice took a request of its own after the answer.
- The notices themselves, the panel and the report session are as in 0.4.2,
  and a conversation used only for AZPR's commands still costs no request of
  its model. The text of the notices still enters the conversation's context
  once, when its model next runs.

## 0.4.2 — 2026-11-17

A panel in OpenCode's terminal UI shows the report and the comment preview
rendered instead of as Markdown source, and lists the sessions of the review
so that you can open one. A PR that was completed or abandoned takes comments
like an active one, and a new version writes the settings it brings into your
settings file. The reviewer, verifier and comment-planning instructions are
those of 0.4.1. One setting is new: `terminalPanel`.

Terminal panel (OpenCode's terminal UI only):

- OpenCode shows what a plugin tells a conversation as plain text, so a report
  or a comment preview appeared as Markdown source. A panel beside the
  conversation now shows the newest one rendered: headings, emphasis, lists,
  code and tables. A check's table is shown there too.
- The panel lists the sessions of the review with their state while they run,
  and afterwards those that still exist, first the one that holds the report.
  A click opens the session in a tab. Until now a reviewer session had to be
  picked from OpenCode's session list.
- It opens by itself when a review or a comment run starts and when a report
  or preview arrives, in the conversation on screen, and leaves the keyboard
  with the prompt. `/pr-panel`, its only command, shows and hides it.
- New setting `terminalPanel`: `auto` (the default) as above; `manual` opens
  the panel only with `/pr-panel`. The panel reads no settings file, so the
  runtime sends this setting along with its notices, as metadata no model
  sees; with the default nothing is added to them.
- A click inside the panel gives it the keyboard: the arrow keys or `j` and
  `k`, Page Up and Page Down, Home and End scroll, and Escape or `q` closes it.
- In a terminal with fewer than 108 columns, where OpenCode shows a panel in
  place of the conversation, it does not open by itself and says that
  something is ready; `/pr-panel` shows it full screen.
- The panel only reads: AZPR's notices in the conversation, the report queued
  to the review's session, and which sessions belong to the run. It sends no
  prompt, starts nothing and posts nothing.
- A report or preview that a notice encloses is shown exactly as it was
  written, also when it quotes the tag that ends the notice's block. For
  that, text which already holds the escaped form of that tag
  (`&lt;/azpr_report_data&gt;`, `&lt;/azpr_comment_data&gt;`) is now enclosed
  with one more `&amp;`; the tag itself is written as before.
- Other OpenCode clients, such as the desktop app, do not load the panel and
  show AZPR's notices as before.

Comments on a PR that is no longer active:

- `/pr-comment --publish` refused a PR that was completed or abandoned
  (`INCOMPLETE`, "The PR is completed; nothing was posted"), so a PR merged
  before its review was commented on could be reviewed but not commented on.
  The PR's status no longer stops a publication, typed or automatic: such a
  PR takes the comments like an active one, and the receipt names the status
  (`Publication (VERIFIED=3); the PR is completed:`). A changed source commit
  is still refused (`STALE`), and nothing is posted twice.
- `/pr-check` no longer reports `NOT_READY` for such a PR: its `PR metadata`
  row is a WARNING that names the status.

Settings:

- A version that brings a new setting now writes it into your settings file,
  at its default, when OpenCode first loads that version. Until now only a
  source installation added new settings; a settings file of the native
  package kept what `/pr-setup` once wrote, and a new setting had to be
  looked up and typed in. The defaults written are the ones that applied
  anyway, so nothing changes in how AZPR behaves. Your values and their
  order stay, the file is written with two-space indentation and readable by
  its owner only (mode 600), and `/pr-check` lists what was added (a
  `Settings` row).
- The file is replaced as `/pr-setup` replaces it: atomically, owner-only and
  only when it is a regular file of your own in a directory no one else can
  write to. What you save in an editor at that moment is kept. A settings
  file that is a symbolic link, invalid or switched off (`enabled: false`) is
  left as it is; where settings are missing and could not be added, the
  `Settings` row of `/pr-check` is a WARNING that names them and the reason.
- A setup lock that a process left behind is now named: the message says
  which file to delete when no setup is running.
- `/pr-setup` writes every setting from the start, those it does not ask for
  at their defaults.
- Going back to an earlier version after 0.4.2 completed the file needs one
  edit: remove `terminalPanel`, which earlier versions refuse as an unknown
  setting.

Package:

- The package has a second entry, `./tui`, which OpenCode's terminal UI loads
  by itself when the plugin is active. Installing and upgrading are as before;
  the package still has no dependency and runs nothing at installation.
- OpenCode 2.3.0 does not compile the JSX of a package it installed (restored
  in OpenTUI 0.9.0, which OpenCode has not shipped yet), so the package
  carries the compiled view next to its source. Building it needs a
  development dependency in the repository only.
- A source installation copies two more files, `tui-model.mjs` and `tui.js`;
  the manual-copy list in the README has 34 files.

Documentation:

- The README's 15-second recording is a real review on OpenCode 2.3.0 with
  the panel beside the conversation; the
  [demonstration page](docs/DEMO.md#the-terminal-panel) says how it was made.
  The recording of adjusting findings before publishing stays on that page.
- The recording tools write a GIF with Pillow alone where no FFmpeg is
  installed, and the recording guide says what to look for in a cast before
  publishing frames of the panel.

## 0.4.1 — 2026-11-16

AZPR is tested with OpenCode 2.3.0 instead of 2.2.4, and two things that went
wrong on 2.3.0 are fixed. The same release also passed its host fixtures on
OpenCode 2.2.4, where `/pr-check` shows the OpenCode WARNING row. The
reviewer and verifier instructions are those of 0.4.0, and no setting is new.

OpenCode 2.3.0:

- A review no longer wakes your conversation's own model. OpenCode 2.3.0
  hands every answer of a child session to its parent and lets the parent's
  model respond to it. AZPR's private sessions were children of the
  conversation, so on 2.3.0 that model, with its edit and shell tools,
  received the reviewers' raw output and AZPR's notices and answered each
  one: 7 of the 12 model requests of a 2-file review in the test fixture.
  Private sessions are now sessions of their own, created where the
  conversation is. What the reviewers, the verifier and the comment planner
  are sent did not change.
- A model stream that breaks off mid-answer no longer fails the stage.
  OpenCode 2.3.0 retries the interrupted step by itself instead of asking the
  model to continue. AZPR did not recognise that and ran the stage again in a
  new session, and a second interruption failed it. It now takes the retried
  step's answer; the receipt counts such steps as `step-retries`.
- The inactivity watchdog, the retry of a provider 503, the refused background
  summary and the context-overflow split work on 2.3.0 as before.

Private sessions in the session list:

- OpenCode lists a session without a parent like a conversation, so AZPR's
  private sessions now appear next to your conversations, titled
  `[AZPR <id>] …`; a plugin cannot archive them. When a review ends, AZPR
  therefore deletes its sessions at once, except the one that holds the report
  or draft, which the receipt names. A comment run keeps none: its receipt
  carries the preview or the publication result. Until now a completed review
  kept all of its sessions until it was evicted. The kept session is deleted
  with its review, as before (the newest 20 are kept).
- A review's receipt says how many sessions were deleted (`Session notice`).
- While `debug.enabled` is on, every session is still kept until the review
  is evicted, so each review adds all of its sessions to the list. Turn debug
  off for everyday use; `deletePrivateSessions: false` keeps everything too.
- A review that an OpenCode restart interrupts leaves its sessions in the
  list: AZPR had not recorded them yet. Delete those yourself.
- A session whose deletion failed or timed out stays on record: it is
  deleted with its review, or, when no review keeps it, tried again after
  every later run and closed to AZPR commands meanwhile. Such a session used
  to be forgotten. A command typed in a session that is being deleted is
  refused. A session OpenCode creates only after its stage was cancelled is
  deleted when it arrives.
- A new review cannot be started from a saved review's own session, also after
  an OpenCode restart; until now only the running process refused that.
- Each private session carries `metadata.azpr` with its run, role and
  conversation (and, for a comment run, the review), so tools that list
  sessions can tell AZPR's sessions from conversations without reading titles.

Tools:

- A reviewer's tool call that OpenCode stops ends at once instead of when its
  Azure DevOps request returns. The request only that call waits for (a folder
  listing of one level, the PR's threads) is aborted; a file, a recursive
  listing or the repository archive, which the run's other sessions may be
  waiting for too, is still read to the end and kept for them.

Documentation:

- A model entry that lets the provider choose the model for each session,
  such as GitHub Copilot's Auto in OpenCode 2.2.7 and later, cannot be an AZPR
  model: AZPR refuses a request on another model than the configured one, and
  `/pr-check` does not detect such an entry.
- While a provider's host cannot be reached, OpenCode 2.3.0 retries the
  request for up to an hour. AZPR allows those retries, so a review waits
  instead of failing; `/pr-stop` ends it.

## 0.4.0 — 2026-11-14

Two defaults change. They apply where a settings file does not name the
setting, as in the file `/pr-setup` writes; a file that names it, as one
installed with `install.sh` does, keeps its values.

- A comment preview now follows every COMPLETE review: `afterReview` is
  `preview` for each mode (it was `none`). The preview is planned with a model
  and posts nothing. Add `--no-comment` after the PR URL for a review without
  one, or set `afterReview` to `none`. Publication is still never a default.
- `workflow.parallelSessions` is 8 (was 4) and `azure.concurrency` is 6 (was
  3). They matter for a PR of more than one shard. Lower `parallelSessions`
  when your provider limits the request rate, or with OpenCode's claude-agent
  provider on a machine with little memory.

Commands:

- No `/pr-comment` command needs a review ID any more: `--exclude`,
  `--severity` and `--reset` act on the conversation's current review, as
  `--publish` and `--show` already did. The current review is the one that was
  completed or used there last, so naming a review by its ID once makes it the
  current one; in one of a review's own sessions it is that review.
- The start notice and the receipt of every comment run name the review and
  its PR, for example `Acted on review 1a2b3c4d (/pr-review) of PR #123 in
  project/repository`.
- A preview's receipt ends with the commands for the next step, without the
  review ID and with that review's finding IDs. Each adjustment list replaces
  the saved one, so an example keeps the adjustments already saved.
- New `/pr-comment --list`: the reviews saved for the conversation, with their
  IDs, PRs and state. No model or Azure DevOps request.
- Every command answers `--help` (or `-h`) with its usage and examples,
  without a model or Azure DevOps request.
- Command descriptions start with what the command is for and point to
  `--help`: OpenCode's command list shows one line of a description and cuts
  what does not fit.
- A review's receipt lists the comment commands without the ID first and keeps
  the ID form for acting on that review later.

Reports:

- A review that ran without content search says so. When the repository
  archive is larger than `azure.archiveMegabytes` allows, or is one AZPR cannot
  read (ZIP64, encrypted, damaged), `azpr_search_code` answers that search is
  unavailable; until now only the models saw that. The report's limitations
  and the receipt (`Content search notice`) state that sessions could find and
  read files but not search their contents, and name the setting's value where
  a larger one would help. The debug record's `result.json` lists the reasons
  under `searchUnavailable`.
- A verifier that confirms a finding whose suggestion is only a placeholder
  ("N/A", "No correction needed.") is asked in the same session to state the
  correction or to reject the finding. Left as it is after the correction
  turns, the finding is NEEDS_INFO: it stays in the report and gets no comment.

Documentation:

- The README's examples show several finding IDs in one list
  (`--exclude F-1,R-2`), and the `afterReview` row of the settings table has
  one value per line.
- The roadmap no longer lists three changes as planned that the work on 0.3.7
  examined and dropped, and says why. The README states what a smaller model
  in `models.review` costs in issues found.
- The instructions for reviewers and verifiers are unchanged, and an
  installation has the same set of files as 0.3.7. See
  [validation](docs/VALIDATION_HISTORY.md#040-release-candidate-acceptance-2026-11-14).

## 0.3.7 — 2026-11-12

- A change that breaks something that worked before is at least medium: an
  input, configuration or call that the base commit handled and that now fails
  or gives a wrong result, however rarely it is used. Documented steps that
  worked before the change and fail after it count as such a regression, even
  though the failure shows at once, and a question about intent is medium
  instead of low when the behavior stops something that worked. An easy fix
  and an effect the reviewer could not confirm are no longer reasons for a
  lower severity.
- The verifier no longer sees the reviewer's severity: candidates reach it
  without one, and it sets each finding's level from what it verified.
- New optional setting `models.review.rater` / `models.deep.rater`: a model
  for a **severity rating**. After verification, a session without tools reads
  the confirmed findings as they will be reported, 25 at a time, and sets each
  one's final severity; a finding it does not rate keeps the verifier's. Left
  out or empty, no rating runs and the verifier's severity is final. It is
  meant for a rater stronger than the reviewers' model.
- A finding states one defect. A second defect a reviewer notices on the way
  becomes its own finding instead of a clause in another one's evidence, and a
  merge in verification no longer drops a defect that only the merged finding
  named.
- Before asking whether the author meant a behavior, a reviewer looks for a
  statement of that intent in the tests, the comments and documents beside the
  code, the PR description and the commit messages.
- Before answering, a reviewer makes the read that would settle a suspicion.
- NEEDS_INFO is for behavior the verifier could not establish. A verified
  behavior that only the author, or a specification outside the repository, can
  call intended is confirmed as a question to the author instead.
- The reviewer rules above apply in every review mode. `/pr-quick` keeps its
  flow: no verifier, no rating, and the reviewer's severity.
- A source installation copies one more file, `src/prompts/rating.md` (32
  files). Upgrading with `install.sh --replace` adds the empty `rater` settings
  and changes nothing else in `settings.json`.
- The changes were run with `/pr-deep` and `/pr-review` on the ReviewBench test
  set before release, and ReviewBench's judging pipeline scored the Claude
  Opus 5.5 run; see
  [validation](docs/VALIDATION.md#severity-from-verified-harm-2026-11-11-and-12).

## 0.3.6 — 2026-11-10

- Reviewers file a correctness or security defect on lines the PR adds or
  moves even when the base commit had the same code elsewhere, such as a
  function moved to a new file, and say in the finding that the PR carries it
  over.
- A possible intention no longer keeps a defect out of the findings. Behavior
  that is wrong only if the author did not mean it, with nothing in the code,
  tests, documentation or PR text showing whether they did, is a low finding
  whose summary asks whether the author meant it, so the question also reaches
  the summary index, and whose suggested fix asks them to confirm or document
  the intent.
  Neither a possible intention nor identical base code is a reason for the
  verifier to reject a finding. Both reviewer rules apply in every review mode;
  `/pr-quick` has no verifier.
- Both changes were measured before and after with `/pr-deep` on Martian's
  Code Review Bench, which the wording was written from, and on the
  ReviewBench test set, which was not used to write it; see
  [validation](docs/VALIDATION.md#defects-in-moved-code-and-unknown-intent-2026-11-09).

## 0.3.5 — 2026-11-04

- A finding's severity says how much it matters to fix it before the change
  merges: high must be fixed before merging, medium should be fixed in this
  change and low can wait. Reviewers judge it from the harm their evidence
  shows and how often realistic use reaches it, not from their confidence, the
  size of the fix or the kind of issue. High is for realistic use that leaves a
  core function or what the change is for not working, or that causes a
  security breach, lost, corrupted or exposed data, or silently wrong results.
  A rare trigger lowers a finding's severity instead of keeping it out of the
  findings.
- Concrete gaps are rated by their effect instead of usually low: a document or
  example by what following it does, shipped configuration like code, and a
  missing or ineffective test low unless the test is what the change delivers.
  A missing test that hides a defect in the change is reported as that defect,
  with its own severity, and the test is named in its suggested fix.
- The verifier sets each confirmed finding's severity from the harm and trigger
  it verified and may raise or lower the reviewer's, giving the reason.
  `/pr-quick` uses the same scale. Publication is unchanged: high and medium
  findings get inline comments, and low ones stay in the summary index.
- The reviewer instructions state each shared rule once, and the shared tool
  guidance leaves what each tool returns to the tools' own descriptions.
- In a self-judged comparison on the public ReviewBench test set, `/pr-deep`
  with gpt-6.1-sol labeled many more of the issues the judges rated high as
  high, with about the same share of its high labels rated high by the judges,
  and labeled fewer findings that deserve an inline comment as low. What
  reviews found and the share of findings judged valid stayed within the
  variation between runs of the same instructions; `/pr-review` with
  gpt-6-luna stayed within its larger variation. The
  [validation record](docs/VALIDATION.md) describes the method and its limits.

## 0.3.4 — 2026-11-02

- Reviewers file concrete gaps as findings, usually low: a changed or added
  behavior that no test would catch where the project already tests comparable
  code, a test that cannot fail or checks the wrong thing, a comment, document,
  example, schema or configuration that now contradicts the code, and
  duplicated, dead, misleading or inconsistent code the change introduces.
  Design trade-offs and general advice without a specific defect or location
  stay in the report and the summary's improvement suggestions. Low findings
  stay in the summary index, as before.
- A mistake repeated in places that each need their own correction, such as
  parallel routes or handlers that make the same wrong call, is one finding per
  place, each at its own lines with the sibling places in its evidence, and
  reviewers check their other assigned files for the same mistake. Identical
  copies of one file among one reviewer's assigned files count as one place;
  copies that a large PR's shards give to different reviewers can each produce
  a finding. One wrong piece of shared code stays one finding at that code.
  `/pr-quick` follows the same rule.
- In a self-judged before-and-after comparison on the public ReviewBench test
  set, `/pr-deep` with gpt-6.1-sol matched more of the high- and
  medium-severity reference issues, including high ones, with more findings,
  mostly low, and somewhat longer reviews; the share of findings judged valid
  stayed about the same. `/pr-review` with gpt-6-luna matched slightly more,
  within the variation between runs. The
  [validation record](docs/VALIDATION.md) describes the method and its limits.

## 0.3.3 — 2026-10-31

- AZPR is tested with OpenCode 2.2.4 instead of 2.1.4. The runtime needed no
  change: on both hosts the same review sends byte-identical model requests.
  Upgrading OpenCode migrates its database irreversibly; stop the service and
  back up `opencode.db` first.
- `/pr-check` names the OpenCode version in a row of its own and warns when it
  is not the tested one; reviews still run. Receipts no longer end with a
  host notice.
- A used-up usage or spend limit stops the stage at once: AZPR refuses
  OpenCode's retries and starts no new session, and the receipt names the
  limit. This covers OpenCode 2.2.3's ChatGPT and OpenCode Go usage limits and
  OpenCode's spend limits besides the provider quota and the free-model limit;
  before, a used-up ChatGPT limit was retried as a rate limit.
- AZPR subscribes only to the session events that show a review progressing;
  OpenCode 2.2.0 and later deliver no others.
- On OpenCode 2.2.4, `NO_PROXY` always lists `127.0.0.1`, `localhost` and
  `::1`, and Bun honours `NO_PROXY` even for `azure.proxy`. Azure DevOps is
  unaffected; the company-network guide now says to keep `dev.azure.com` out of
  `NO_PROXY` when it must use the proxy. Test-only Azure DevOps base URLs may
  use any 127.0.0.0/8 address, so the proxy scenario can still be tested.
- The host smoke test adds a foreign MCP server behind CodeMode and an image
  model, and checks that private reviewers see neither those tools nor image
  generation while ordinary sessions keep them.

## 0.3.2 — 2026-10-30

- The README starts with actual Azure DevOps output: an inline comment with its
  code context and, in an expandable section, the complete PR summary from the
  same review. The first-review steps come before the 15-second recording, and
  a documentation table points to the guide for each task. The demo records how
  the screenshots were captured and edited, and lists the pictured comment
  bodies as text.
- Receipts say that COMPLETE means no source-commit change was detected. A
  final version recheck that fails adds a warning and leaves the review
  COMPLETE; publication still rechecks the PR before posting.
- The npm package contains only the runtime, README, changelog and license:
  32 files and about 170 KB instead of 76 files and 1.35 MB. Documentation,
  media, installers, the settings example and schema and the repository guides
  remain in the repository and the source archive; npmjs.com shows the
  README's links and images from GitHub.
- The README and architecture guide list the commands that answer without a
  background run, the README and commenting guide state that repeating the
  saved adjustments plans nothing, and the architecture guide counts AZPR's
  six tools.

## 0.3.1 — 2026-10-27

- Installation and upgrades are documented as they behave on OpenCode 2.1.4:
  `opencode plugin add` loads the plugin into a running service without a
  restart, and adding a second version leaves the first one running. The
  README's new Upgrading section adds the new version and removes the
  previous one only when the download succeeded. Saved settings still need a
  restart, and every message that asks for one names `opencode service restart`.
- `/pr-check` names the installation that answered and warns when another
  AZPR entry is configured but not running, such as a second version that
  OpenCode lists as a duplicate plugin ID. User names, passwords and query
  strings in package specifications are masked.
- `/pr-setup` takes the organization from a PR or organization URL and,
  without `--pat-file`, uses `${XDG_CONFIG_HOME:-~/.config}/azpr/pat` (or, with
  `--replace`, the PAT file already set); its receipt names both.
- The quickstart runs the terminal steps first and needs one restart. The team
  guide separates package downloads, model providers and Azure DevOps on
  company networks, and the Azure DevOps guide names the actual settings
  locations. Two links in the validation history now point at the version
  that still had their sections.

## 0.3.0 — 2026-10-26

- Choose what reaches the PR after reading a preview:
  `/pr-comment <review-id> --exclude F-1,F-2` leaves findings out, and
  `--severity F-3=low` changes their publication severity. Each option replaces
  its own saved list (`none` clears it); `--reset` clears both. The model plans
  a new preview without rerunning the review, and the original findings and
  report stay unchanged. A severity change does not verify a finding again.
- `/pr-comment [review-id] --show` displays the saved preview without calling
  a model or Azure DevOps. Excluding every finding plans and posts nothing.
- Adjustments and the invalidation of the earlier preview are saved together.
  A failed save reports failure and changes nothing; a new preview whose save
  fails is dropped. A review adjusted once, including one reset since, can be
  published only from a saved preview planned after its latest adjustment.
  Once publication starts, adjustments and re-planning are refused.
- The final preview is checked for excluded finding IDs, including summary
  rows rendered from retained findings. An unresolved reference holds
  publication. Existing PR comments are never edited; for an adjusted review,
  the receipt names those whose text differs from the new preview, including
  comments that appear only when AZPR reads the threads back.
- The README leads with control over published comments and a real OpenCode
  2.1.4 recording of adjusting findings and publishing; the first-review
  example and quickstart cover adjustments, the new preview and publication.
  The npm package, Git installation and source archive advance to 0.3.0. The
  package description mentions adjusting previews, and the npm package now
  includes the code of conduct that its README and contributing guide link to.
- CI actions are pinned by commit and updated with Dependabot. Validation
  starts with a summary and records the known limits of the review evidence.

## 0.2.3 — 2026-10-24

- The tested host is OpenCode CLI 2.1.4. OpenCode 2.1.3 and later embed Bun
  1.4.4, which reports a proxy that refuses the CONNECT tunnel as an
  `ERR_PROXY_TUNNEL` error instead of returning the proxy's answer. AZPR maps
  it to the earlier messages and retry rules: a missing proxy password is again
  explained as HTTP 407 without retries, and a refused tunnel never leaves a
  comment write uncertain.
- Azure DevOps calls keep the configured `azure.callTimeoutSeconds`. The
  runtime's fetch gave up on a silent request after about six minutes by
  itself, so a longer setting ended early with a retried network error.
- With OpenCode's opt-in `experimental.background_compaction`, a refused
  background summary no longer turns a later failure into a context-overflow
  split. A permanent error such as HTTP 401 stops the stage without new
  sessions, and a failed follow-up keeps the answer it followed.
- The README states that AZPR is an independent community project, not built
  by or affiliated with the OpenCode team.
- A fifth exact-host fixture covers background compaction followed by a
  permanent failure; CI runs it.

## 0.2.2 — 2026-10-23

- The README leads with reviewing Azure DevOps PRs from a URL without a local
  checkout, then explains source lookup, model choices, verification, comment
  control and corporate connection settings with their limits.
- The README and quickstart use the same first-review workflow:
  `/pr-review <PR URL> --preview`. Quick review remains an explicit lighter
  alternative, with model-request and cost guidance.
- Compatibility explicitly excludes OpenCode 1.x without implying a separate
  maintained AZPR product line. Detailed references remain folded with visible
  navigation targets, and the archive-limit link points to the relevant guide.
- The Azure Code Search description correctly distinguishes indexed branches
  from AZPR's searches at a selected commit.
- The npm package description reflects the URL-based workflow, and the
  `opencode-v2` keyword identifies its plugin API target.
- No runtime, prompt, settings or installation behavior change.

## 0.2.1 — 2026-10-23

- AZPR is published to the npm registry as `opencode-azure-devops-pr-review`:
  `opencode plugin add opencode-azure-devops-pr-review@0.2.1`. The versioned
  Git package and the source archive remain available with the same runtime,
  and npm and Git installations read the same external settings.
- The README shows CI, npm, license and tested-host badges. Installation and
  upgrade instructions cover the npm package, the Git package and moving from
  Git to npm.
- `tests/host-v2-smoke.mjs --native --package SPEC` runs the native fixture
  against a published package after a release.
- The repository adopts the Contributor Covenant 2.1 as its code of conduct,
  with an address for reports.
- No runtime, prompt or settings change.

## 0.2.0 — 2026-10-23

- `afterReview` sets, per mode (`quick`, `review`, `deep`), what follows a
  COMPLETE review: `none` (default, as before), `preview` or `publish`. The
  step runs as a separate comment command with its own run ID, `STARTED`
  notice and receipt, and `/pr-stop` stops it. A review without findings to
  comment on gets one notice and no planning or model request; a busy
  conversation or PR skips the step and names the command to run; a review
  stopped while its report is delivered stays COMPLETE but starts no step.
- One flag right after the PR URL of `/pr-review`, `/pr-deep` or `/pr-quick`
  (`--preview`, `--publish` or `--no-comment`) overrides `afterReview` for that
  run. Other option-like text there is refused, so a mistyped flag never falls
  back to the setting; `/pr-check` takes no flag.
- Automatic publication posts item by item. A comment whose text has an
  `@<…>` mention, an image, HTML that embeds content, runs a script or hides
  text (attributes read as a browser reads a tag), or a
  `javascript:`, `vbscript:`, `data:` or `file://` link (mentions and script
  links also when written with escapes or character references, script links
  also with a tab or line break inside) waits in the
  saved preview for a person, and the receipt names it; the other items are
  posted. Ordinary links, markup in examples and literal code (fenced code
  blocks and code spans, where the Markdown can be read only one way) are
  posted; mentions are checked in code too. A quick
  review's comments are posted with their "not independently verified"
  disclosure, also a high-severity finding or incomplete coverage (named in
  the summary); the verification hint is advisory. When every finding is
  already discussed on the PR, nothing new is posted (`NOTHING_TO_POST`), so
  re-reviewing an unchanged PR does not add a summary each time.
- The automatic-publication HTML checks read long tag-like text in linear
  time, avoiding repeated scans that could delay the plugin on large comments.
- `/pr-check` shows the `afterReview` of each mode and, for modes that publish
  automatically, who posts.
- `/pr-setup` and the blocked review commands name the settings problem found
  at load, without any setting value; an unknown settings key is named only
  when it looks like a setting name.

## 0.1.0 — 2026-10-22

First public release.

- Azure DevOps Services PR reviews in OpenCode V2, using repository content at
  exact commits and runtime-owned REST access.
- Quick reviews with one reviewer per shard, and review/deep modes with
  functional and risk reviewers followed by independent verification. Deep runs
  the same review with the stronger models of `models.deep`; `/pr-check` says
  when they are unset or repeat the review models.
- Bounded shards, context-overflow splitting, correction turns, transient
  retries (never for a used-up provider quota or free-model limit),
  cancellation and visible coverage gaps.
- Comment previews, explicit publication, stable duplicate markers and
  read-back of posted comments. Quick comments disclose that they were not
  independently verified. A comment someone deletes on the PR is reported as
  `DELETED` and not posted again.
- Two comment-planning pages at a time, with deterministic page-order assembly.
- Persistent private reports and publication records, plus Azure proxy and
  additional CA configuration.
- The PAT can live alone in an owner-only file (`azure.patFile`), so
  `settings.json` holds no secret; Code (Read) and Pull Request Threads
  (Read & write) are confirmed to cover every call AZPR makes.
- Native installation through OpenCode's Git package manager, with configuration
  outside the package cache and an explicit `options.settingsFile` override.
- `/pr-setup` validates one model and an existing PAT file and saves owner-only
  settings without a model or Azure request. Existing source installations and
  advanced settings remain supported.
- A first-review quickstart, real recorded demonstration, compatibility table,
  team data-handling guide, contribution guide and private vulnerability reporting.

The tested target is OpenCode CLI 2.1.2 on Ubuntu 22.04, with Azure DevOps
Services REST API 7.1. See [validation](docs/VALIDATION.md) for the distinction
between offline tests, host fixtures and live runs, including remaining gaps.
