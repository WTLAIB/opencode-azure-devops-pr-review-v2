# Reviews

This page describes what a review does: the sessions it starts, a review of
what changed after a push, when to stop, its stages, severity, its statuses
and receipt, and the terminal panel. The [README](../README.md) gives the
short version, and the [commenting guide](COMMENTING.md) what follows a
review.

## Sessions, model requests and cost

A review starts these private sessions:

- **Review:** one session per pass and shard. A shard holds up to
  `workflow.shardFiles` changed files (25), so a small PR is one shard:
  `/pr-review` with two passes starts two reviewer sessions, `/pr-quick` with
  one pass starts one. The panel and OpenCode's session list call a pass a
  reviewer and a shard a part of the changed files: `Review (reviewer 1 of 2,
  part 3 of 7)` is the first of two reviewers on the third of seven parts.
- **Duplicate check:** one session for each file (and side, HEAD or BASE) in
  which different reviewer sessions reported findings. None when no file has
  findings of more than one session, as with one pass over one shard.
- **Severity rating:** one session per 8 reported findings, which reads the
  code they are about. None when nothing was reported or `rater` is `false`.
- **Fix check**, only with [`--since`](#after-a-push-review-what-changed---since):
  one session for up to 20 of the earlier review's findings.
- **Comment planning** (the preview): one session per page of about four
  findings, and one grouping session before the pages when the findings need
  more than one page and some could be one defect at several places. A
  review without findings to comment on gets no automatic preview.

So a small PR with a few findings needs two reviewer sessions, a duplicate
check for each file in which both passes reported, one rating session and
one planning session with `/pr-review`; and one reviewer session, one rating
session and one planning session with `/pr-quick`.
**Sessions are not API requests:** each can make multiple requests, and
repairs, retries, larger PRs and extra planning pages add work. More passes
run side by side, within `workflow.parallelSessions`, so they mainly add
cost. See the [validation record](VALIDATION.md) for measured runs and
the version each was made with, rather than treating a session count as a
price guarantee.

## After a push: review what changed (`--since`)

When the PR gets new commits after a review, add `--since` to the same
command:

```text
/pr-review <PR URL> --since
/pr-review --since              the PR of this conversation's current review
```

AZPR takes the latest saved review of that PR that was made with the same
command, models and output language, and builds the new review on it. The
report says first what became of that review's findings, then what is new.

**Every finding that was still open is checked against the new code**, whether
its lines changed or not and whether it was posted or not:

| The report says | What it means |
| --- | --- |
| Still there | The defect is still in the code, or a reviewer of this review reported it again. |
| Partly fixed | A part of it was corrected, and the report says what is left. |
| Cannot tell | The check could not settle it, named no changed line, or failed; or the comparison with the new findings failed. The report says which. It counts as not fixed. |
| Fixed | The report names the lines that corrected it. The finding leaves the review and is not posted. |

A finding that is not fixed keeps its ID, its severity and your adjustments;
one that you excluded is checked too and stays excluded. Where a check failed
and findings can be checked again without a push, the receipt says how many
and gives the command.

**"Fixed" is a model's reading of the code.** The mode's first model compares
the commit where the finding was reported with the new one. AZPR accepts the
answer only where the diff between the two shows a change at a line the model
names and no reviewer of this review reported the defect again. No test is run
and nothing verifies the answer, so look at the lines before you rely on it;
no comment on the PR is answered or closed. How often it is right depends on
the model: of 63 findings that were not fixed, `gpt-6.1-terra` called 1 fixed
and `gpt-6-luna` 11, and of 16 that were fixed in part each called up to 5
fixed ([measured on this project's own reviews](VALIDATION.md#the-fix-check-on-ten-measured-cases)).

What else to know:

- **Files that did not change are not reviewed again**, unless a file of that
  review left the PR: then every file is (see below). A file counts as
  unchanged only where Azure DevOps lists it the same way for both commits (the
  same kind of change, earlier path and content), its own comparison of the two
  pushes does not name the file, and every pass of the earlier review covered
  it. Every other file is reviewed as in a full review, by every pass.
- **New findings take the next IDs**, so an ID names one finding along the
  whole chain of reviews. One that was fixed and is broken again comes back
  under a new ID.
- **Comments are not posted twice.** A finding whose comment the earlier
  review had posted when the new review was made, and that is still on the PR
  in the same thread, gets no second comment. The comment on a partly fixed
  finding that was not posted says what is left. `--exclude` and `--severity`
  made on the earlier review carry over for the findings that are not fixed;
  such a review is posted only by a person, from its preview. Each review's
  summary lists every current finding that was not excluded and says which
  were reported new. See
  [commenting](COMMENTING.md#comments-of-a-review-made-with---since).

It is also how to have files reviewed that the earlier review left out: it
reviews those as well.

Where it cannot build on the earlier review, AZPR reviews nothing and names
the command that reviews the whole PR. That happens above all when this
OpenCode process holds no saved review of the PR made with the current models,
rating and language; when the PR's target branch changed; when a file that
review listed, or has a finding on, was renamed since; and when nothing was
pushed since that review, no file is left to review and no finding is left to
check. (A PR that has no changed file left ends as it does for any review:
there is nothing to review.) A review of the whole PR is always the command
without the flag.

A rebase, an amended commit or any other force push is a push like any other,
as long as Azure DevOps still has the commit that was reviewed. Where a file
of that review left the PR (its change was taken back, or an added file was
deleted again), every file of the PR is reviewed again, since what left can
break the others. That costs what a new review of the PR costs; the round, the
earlier findings and what you left out go on.

<details>
<summary>What <code>--since</code> does not do</summary>

- It does not prove that a finding is fixed. A line that only moved counts as
  changed, as in any diff, and a correction that the check and the reviewers
  misjudge alike is called fixed. A finding on a file that is not reviewed
  again is judged by the check alone.
- It does not judge whether a finding was right. One you disagree with stays
  "still there" until you leave it out with `/pr-comment --exclude`, and so
  does a corrected one that a reviewer wrongly reported again.
- What a change does to a file that is not reviewed now is found only where
  the reviewer of the changed file follows it there, as between the parts of
  a large PR. After a merge of the target branch, what the target brought
  into files outside the PR is reviewed by nobody, as in a full review.
- Only reviews this OpenCode process holds count: the newest 20 on this
  machine, as loaded at start or completed since. Older saved reviews are not
  tried in place of the latest one.
- It gives no second opinion: where nothing was pushed to the PR since the
  earlier review, it reviews only the files that a pass of that review did
  not cover and those whose entry in Azure DevOps' list cannot be compared
  (an entry without an object ID, say), and checks only findings that review
  could not tell of. A source branch that was pushed elsewhere and back to the
  reviewed commit counts as pushed: its files are compared like any push's.
- A push that touches every file reviews every file.
- AZPR 0.5.0 to 0.7.2 list and show a review that this version made with
  `--since`, and cannot plan, adjust, publish or build on it; going back to
  0.4.x with such reviews on disk is not provided for.
- The comments have limits of their own, listed with them in
  [commenting](COMMENTING.md#comments-of-a-review-made-with---since).

</details>

## Round by round: what is left, and when to stop

AZPR is made to go round with: review, fix, push, review what changed, until
nothing that matters is left.

1. Review the PR with `/pr-review <PR URL>`.
2. Fix what is in the way. What you decide not to fix, leave out before the
   review's comments are posted: **Adjust findings…** in the [terminal
   panel](#terminal-panel), or `/pr-comment --exclude F-2,F-6`, which replaces
   the list saved before. The next round keeps left out what is left out of
   the review it builds on ([which
   one](#after-a-push-review-what-changed---since)).
3. Push.
4. Pick **Review new commits…** at the foot of the panel, or type
   `/pr-review --since`.
5. Read whether the PR can be wrapped up, and go back to step 2 where it
   cannot.

Every completed review says it. The report opens with it, the receipt has it
in its `Wrap-up notice:`, and a comment preview in its `Wrap-up note:`, there
with your adjustments as they are. After a second round it reads like this:

```text
Round 2 · reviewed up to 9f3c2e1a0b4d (the round before: 1a2b3c4d5e6f, review 1a2b3c4d) · 3 file(s) reviewed now, 4 carried

Earlier findings: 6
- Fixed (3): F-1, F-4, F-5
- Partly fixed (1): F-2 (medium) — what is left: `the timeout path does not release the lock yet`
- Still there (1): F-3 (low)
- Cannot tell, which counts as not fixed (1): F-6 (medium)

New findings: 2
- On code changed in this round, or not shown to be unchanged (1): F-7 (medium)
- On code not changed in this round (1): F-8 (medium)

Cannot be wrapped up yet: 3 medium (F-2, F-6, F-7).
Not in the way, and for you to decide: 1 medium on unchanged code (F-8); 1 low (F-3).
```

| In the way | Only listed |
| --- | --- |
| Findings of high severity | Findings of low severity, and those you left out |
| Findings of medium severity, partly fixed ones and those the check could not tell of included | Medium ones that were reported new on code that did not change since the round before |
| Changed files that no pass reviewed, and a list of the changed files that is not shown to be complete | Findings that need more information, and checks that a reviewer named as not finished |
| Commits that were pushed while the review ran, and a last look at the PR that failed | |

- **It is a count, and no approval.** AZPR works it out from the review's
  record, and no model is asked. It says what this review found and could
  settle: nothing verified the findings, a review can miss a defect, and what
  is pushed after the review ended is not in it. Nothing of it is posted on
  the PR.
- **New findings on unchanged code** were there to be found before, so whether
  a medium one belongs to this PR is for you to decide; a high one is in the
  way wherever it stands. Read them all the same: a change can break code that
  it does not touch. A finding counts as on unchanged code only where its
  lines, with three more on each side, are what they were at the commit of the
  round before, in a file that every pass of that round reviewed. A later
  round looks again: once those lines change, or its check says "partly fixed"
  or "cannot tell", a medium one is in the way like any other.
- **Comments you can close.** After a review made with `--since`, the report
  links AZPR's comments that are still open on the PR although every finding
  they are about was judged fixed, in that round or an earlier one. That is a
  model's reading of the code, so look at the correction, and at the comment,
  before you close one on the PR; AZPR closes and answers none. The link opens
  the comment's file in the PR's Files tab with the comment chosen (on a phone
  you see the file alone). Where the reviewed commit no longer changes that
  file, or deletes it, the link opens the PR's overview, which may not go to
  the comment.
- **Which round it is.** A review without `--since` is round 1. One made with
  `--since` after a push is the next round, and one made without a push
  belongs to the round before. "Or later" stands with the number where AZPR
  0.6.0 to 0.8.0, which did not count the rounds, made a `--since` review of
  the chain. A review that one of them saved does not say whether the PR can
  be wrapped up; the next review does.

## How reviews work

1. The runtime reads the PR deterministically from Azure DevOps: identity, the
   latest iteration's source commit and merge base, and the complete
   changed-file list. Reviewers read the repository through AZPR's own
   read-only tools at exact commits.
2. **Reviewer passes.** Each model in the mode's list
   (`models.<mode>.reviewers`) is one pass: an independent session for every
   **shard**, a bounded group of changed files. A reviewer covers function and
   failure behaviour, reads beyond the diff where a change reaches, and
   checks each of its findings against the source it read before it answers.
   Passes do not see each other's work. A shard that fills
   [its model's context](SETTINGS.md#how-much-context-a-session-may-use)
   is split in half and run again instead of failing, down to a single file;
   one that does not fit either is left out of that pass. Reviewer sessions
   never compact: AZPR also refuses OpenCode's background summary in them
   (`compaction.background`, on by default) before anything is sent, and that
   refusal ends nothing.
3. **The runtime's checks.** The runtime checks the form and the source of
   every finding, never whether the defect is real: its fields are there, its
   location exists at the reviewed commit, and the session that reports it
   read that file. An answer that breaks the output contract gets a short
   **correction turn** in the same session. A finding that still fails is
   NEEDS_INFO and is never commented on; the rest of the review is kept.
   Findings that pass are REPORTED. The runtime numbers the findings
   `F-1 … F-n` in a fixed order (by place, then by pass) and removes records
   that are identical in every field.
4. **Duplicate check.** Where different reviewer sessions reported findings
   on one side of one file, one session of the first reviewer model compares
   them and merges repeated reports of one defect: the same root cause and
   the same correction. It never merges two findings of one session, and a
   check that fails keeps every finding.
5. **Severity rating.** Sessions that read the PR's repository set the level
   of each reported finding by what the code shows: what reaches the defect,
   and what follows from it. AZPR does not tell them the level a reviewer
   gave, or how many reviewers reported the finding, so that the findings of
   different reviewers stand on one scale. A finding whose defect the rating
   does not see in the code gets the level low and stays in the report. Where
   the level is another than the reviewer's, the report gives the rating's
   reason under the finding: read it before you post the comments, since it can
   say that the case is handled elsewhere or that there is no such defect.
   `models.<mode>.rater` says which model rates: the first reviewer model
   (`""`, the default), a model you name, or none (`false`: the reviewers'
   levels stay). A finding without a usable rating keeps its reviewer's
   level.
6. The runtime rechecks the PR versions. A push during the review does not
   cost the review: it completes as a review of the commit it read, its report
   opens with the commit it reviewed, the one the PR moved to and what Azure
   DevOps lists as changed in between, and its comments can still be posted
   (see [Publication](COMMENTING.md#publication)). A moved base is reported as a warning.
7. `/pr-comment` plans a preview with the mode's first reviewer model. With
   `--publish`, the runtime posts the saved text itself, skipping comments
   that already exist and reading every created comment back from Azure
   DevOps. Re-running a publish is safe. A COMPLETE review is followed by a
   preview unless `afterReview` or a flag after the PR URL says otherwise
   ([automatic comments](COMMENTING.md#automatic-comments-after-a-review)).

**No stage verifies a finding.** Nothing re-checks a finding after its
reviewer; the rating reads the code for the level alone. The report says so in
its first lines, the receipt says `verification none`, and the disclosure line
of every posted comment reads
`Review method: findings checked by their reviewer against the source, no
separate verification`. More passes find more defects; a finding that two
passes reported is not confirmed by that.

With several passes, coverage has two numbers: the changed files reviewed in
at least one pass, and those reviewed in every pass. A pass that fails costs
depth, which the second number and a warning show; a file is unreviewed only
when no pass reviewed it.

`/pr-quick` and `/pr-deep` run this same review with the models listed for
them (`models.quick.reviewers`, `models.deep.reviewers`). An empty list leaves
the command off, and no mode falls back to another mode's models. `/pr-quick`
is meant for one pass of a fast model on small or routine PRs, `/pr-deep` for
stronger models, a higher variant or more passes on the PRs that need them.
`/pr-check` says when `/pr-deep` is off or its models repeat the review
models.

Readiness checks, reviews, comment planning, adjustments and publication
acknowledge `STARTED` and continue in the current OpenCode process; short
`PROGRESS` notices and a final receipt return to the invoking conversation.
They start no response of that conversation's own model; when you prompt it
later, it reads them together with your prompt, in one request. Use
the displayed `/pr-stop <run-id>` to cancel, or **Stop this run…** at the
foot of the [terminal panel](#terminal-panel). `/pr-setup` (including `--help`),
`/pr-stop`, `/pr-comment --show`, an adjustment that changes nothing and a
refused command answer directly, without a background run.
Completed reviews, previews and publication ledgers are saved privately and
survive an OpenCode restart.

See [current validation](VALIDATION.md) for what was tested and what was
not; [validation history](VALIDATION_HISTORY.md) links earlier runs.

## Severity and what counts as a finding

A reviewer's two focuses, function and failure behaviour, order its attention
and are not a filter: every reviewer files every concrete defect it finds, in
any area, as a finding. A finding's severity
says how much it matters to fix it before the change merges, judged from the
harm the evidence shows and how often realistic use reaches it, not from the
reviewer's confidence, the size of the fix or the kind of issue:

- **high** (must fix before merging): realistic use leaves a core function or
  what the change is for not working, or causes serious harm such as a
  security breach, lost or exposed data, or silently wrong results.
- **medium** (should fix in this change): realistic use hits a failure that
  people notice and recover from, a rare trigger causes serious harm, or the
  change breaks something that worked before, however rarely it is used.
- **low** (can wait): anything else, such as a recoverable failure that only a
  rare trigger reaches, or an issue with no effect on behavior.

<details>
<summary>More on severity, and on what counts as a finding</summary>

A rare trigger lowers the severity; it does not keep a defect out of the
findings. Neither does the code's history: a defect on lines the PR adds or
moves is a finding even when the same code existed before (a function moved to
a new file), marked as carried over. Nor does a possible intention: behavior
that is wrong only if the author did not mean it, with nothing showing whether
they did, is a low finding (medium when it stops something that worked before
from working) whose summary asks whether the author meant it and whose
suggestion asks them to confirm or document the intent. Before asking, a
reviewer looks for a statement of that intent in the tests, the comments and
documents beside the code, the PR description and the commit messages.
An easy fix and an effect the reviewer could not confirm are not reasons for a
lower level. The reviewer sets a first level; the severity rating then sets
the final one from the code, without being told the reviewer's level, and the
report shows both where they differ, with the rating's reason. With
`rater: false` the reviewer's level stays.
Concrete gaps the change leaves are findings too, rated by their
effect: a changed behavior no test would catch where the project already tests
comparable code, a test that cannot fail, a comment or document that now
contradicts the code, and duplicated or dead code the change adds. A
missing test is low unless the test is what the change delivers, and a
document is rated by what following it does; documented steps that worked
before the change and fail after it are a regression (medium) even though the
failure shows at once. A concern that a reviewer could not confirm from the
source goes into its report as an open question, not into the findings. A
finding states one defect: a
second one noticed on the way is filed on its own. A mistake repeated in places
that each need their own fix is one finding per place. Identical copies of one file
count as one place when one reviewer has them; in a large PR split into shards,
copies that different reviewers get can each produce a finding.

</details>

## Statuses and receipts

- **COMPLETE**: at least one review session produced a usable result (a
  parsed answer is not enough). Only COMPLETE reviews can be commented on.
  Where the PR's source moved while the review ran, the report says so first
  and the receipt has a `Source notice:` line: the review describes the commit
  it reviewed, and nothing after it was reviewed. AZPR versions before 0.5.6
  ended such a review **STALE** and kept no comments of it.
  For a review made with `--since`, COMPLETE means that a session of this run
  produced a usable result for the files reviewed now, or that no file had to
  be reviewed, whatever became of the earlier findings. Its receipt has a
  `Since notice:` line with the review it builds on, the two commits, how many
  files were reviewed, and how many of the earlier findings are still there,
  partly fixed, fixed or could not be told.
  The receipt of every COMPLETE review has a `Wrap-up notice:` line: whether
  the PR [can be wrapped up](#round-by-round-what-is-left-and-when-to-stop),
  what is in the way, and the command to go on with.
- **PARTIAL**: review sessions answered, but none produced a usable result;
  what they wrote is shown for reference only.
- **INCOMPLETE / CANCELLED / TIMED_OUT**: the command did not finish. A
  review ends INCOMPLETE when every review session failed; an INCOMPLETE
  review whose reviewers had answered keeps their observations as an
  unconfirmed draft. A `--since` that could not build on the earlier review
  ends INCOMPLETE before any model runs; its reason names the command for
  the whole PR.
- **INTERRUPTED**: OpenCode ended while the command ran, and AZPR, loaded
  again later, did not finish reporting it. Where a receipt of the same run
  arrived before it, that receipt stands. Otherwise a saved review that the
  receipt names was saved before OpenCode ended (`/pr-comment <id> --show`),
  and where it names none, run the review or the check again if you still
  need its result.
  For a comment run, read the review's preview with `/pr-comment <id> --show`
  first: an automatic publication may have held items for a person, which a
  `--publish` you type would post.

A finding is **REPORTED** when it passed the runtime's checks (its fields, a
location that exists at that commit, a file its session read), **NEEDS_INFO**
when it did not, and **MERGED** when it repeats another finding, which it
names. Only REPORTED findings can be commented on. None of these says that a
finding was verified: each was checked by its reviewer against the source and
by the runtime for form and source only.

A receipt states status, coverage and verification separately. It starts like
`[AZPR 1a2b3c4d] COMPLETE; coverage complete; verification none`, and with
several passes like `[AZPR 1a2b3c4d] COMPLETE; coverage complete, 12/12
file(s) in every pass; verification none`. Coverage says whether every changed
file was reviewed in at least one pass, so zero findings never hide unreviewed
files; the second number says how many files every pass reviewed, which a
failed pass lowers. The report names the files that either number leaves out
under its coverage line, and a `Coverage notice:` in the receipt says what to
change first and which command has them reviewed.

A reviewer whose answer is PARTIAL and names unfinished work is asked once, in
the same session, to continue (receipt `follow-up=completed`, `still-partial`,
`unusable` or `failed`); a follow-up that fails or gives no usable answer
keeps the answer it followed. In every stage, a correction turn that fails or
gives no usable answer keeps the latest usable answer, with the items it would
have repaired degraded (`repair=failed:<class>`). Each line of a stage names
its session (`session=ses_…`); paste that ID into the command palette of
OpenCode's terminal UI to open the session, a failed pass's say, while it
still exists (see [retention](ENTERPRISE.md#local-records-and-cleanup)).

A failed final version recheck adds a warning; it does not by itself prevent
COMPLETE in any review mode. Read the receipt warnings. Publication separately
reads the PR's source commit before posting.

## Terminal panel

OpenCode shows what a plugin tells a conversation as plain text, so a report
or a comment preview appears there as Markdown source. In OpenCode's terminal
UI, AZPR therefore adds a panel beside the conversation: it shows the newest
report or preview rendered, lists the sessions of the review so that you can
open one, and lists at its foot what you can do next (stop a run that is under
way; after a preview, post it or adjust its findings; after a push, have the
new commits reviewed), so that you pick a step instead of typing its command.
The [recording of a real review](DEMO.md#the-terminal-panel) shows the report
and the conversation side by side.

- **It opens by itself** when a review or a comment run starts and when a
  report or preview arrives, in the conversation that is on screen. The
  keyboard stays with the prompt, so the next command can be typed while the
  report is in view. To have it open only when you ask, set `terminalPanel`
  in the [settings](SETTINGS.md#all-settings-and-defaults):

  ```json
  "terminalPanel": "manual"
  ```

- **Sessions.** While a review runs, each of its sessions is a row that
  begins with its state, in the colour of its dot: `running` while its model
  works, `finished` once it has answered, and the stage's result (`complete`,
  `failed`, or `interrupted` where OpenCode ended before the run did) when the
  run's receipt names it. Then what the session does, such as
  `Review (reviewer 1 of 2, part 3 of 7)`, `Duplicate check (group 1 of 3)`,
  `Fix check`, `Severity rating` or `Comment plan (page 1 of 2)`; a session
  that runs a stage again says `, attempt 2` after it.
  Click a row to open that session; OpenCode opens it in a tab, and the
  panel is there again when you return to the conversation. After the review
  the rows are the sessions that still exist (see
  [retention](ENTERPRISE.md#local-records-and-cleanup)), first the one that holds the report.
  OpenCode's own session list has them too.
- **Report or preview.** Below the sessions: the report of the review, then
  the comment preview once one is planned, and the saved preview again after
  `/pr-comment --show`. A check (`/pr-check`) shows its table there too. A
  preview that is planned again is shown from its beginning. A review or a
  check that ends without a report (nothing was pushed for `--since`, you
  stopped it, or it failed before it had anything) leaves the panel as it was:
  what was there before is back, with its steps, under a line that names the
  run that ended. Its receipt in the conversation says why it ended.
- **What you can do next** is one row at the foot of the panel, where reading
  ends. It stays in place while the text scrolls and is level with OpenCode's
  status bar:

  ```text
  [p] Post 4 comments…   [a] Adjust findings…   [u] Reset adjustments…   [r] Review new commits…
  ```

  Click one, or press its key while the panel has the keyboard; the keys are
  drawn dim while they would only type a letter into the prompt. A label that
  ends in `…` asks before anything is sent: posting asks once more, with "No,
  post nothing" first, and adjusting opens the findings as a list, where you
  pick one to leave it out or to choose its level and then apply everything at
  once (**apply** at the foot of the list, `ctrl+s`, or the list's last row).
  **Reset adjustments…** is there once you have adjusted something and clears
  all of it; it asks first, with "No, keep them" first. After a review that no
  preview follows by itself (`afterReview: none`), the row offers **Preview
  comments** (`c`) instead of posting; that one is sent at once. Each of these
  sends the `/pr-comment` command you would type, for the review
  shown, and its STARTED notice and receipt follow as always. A click there
  leaves the keyboard with the prompt. If the preview is planned again, or
  another session comes on screen, while a question is open, the answer is not
  acted on and the panel says so. Each `/pr-comment` command also says which
  preview and adjustments it was picked for (`--seen`), and AZPR refuses it
  when they are others by now, for instance after a command typed in the
  review's own session or in another client: nothing is posted that you have
  not read.

  **Review new commits…** (`r`) starts the
  [next round](#round-by-round-what-is-left-and-when-to-stop) once you pushed.
  It is there after a review, after its preview and after its comments were
  posted, wherever `--since` can go on from there. It asks first: the question
  names the PR, its first row is "No, not now", and the other says what becomes
  of the comments (previewed, none made, or POSTED without another question),
  by the flag typed for the review shown or else by your
  [`afterReview`](COMMENTING.md#automatic-comments-after-a-review). Then it
  sends that review's command with the PR's URL, `--since` and that flag. With
  nothing pushed and nothing left to look at again, it says so and asks no
  model, and the step is there again for when you pushed.

  While a run is under way (a review, a preview that is being planned, a
  publication), the row offers one thing instead:

  ```text
  [s] Stop this run…
  ```

  It asks first, with "No, let it run" first, and then sends `/pr-stop` for
  that run, as if you had typed it: the run ends with its `CANCELLED`
  receipt, and requests that were already sent may still be billed. If the
  run has ended while the question was open, nothing is sent and the panel
  says so. A run that an earlier AZPR started is stopped by typing the
  command its STARTED notice shows.
- **Keys.** `/pr-panel` shows and hides the panel; it is the panel's only
  command. A click inside its text gives it the keyboard: the arrow keys or
  `j` and `k`, Page Up and Page Down, Home and End scroll, `p`, `a`, `u`,
  `c`, `r` and `s` pick what the foot offers, and Escape or `q` closes it.
- **Mouse.** When the report or preview is longer than the panel, a scroll
  bar in its last column shows where you are. Drag its thumb, click its
  track to jump there, or turn the wheel (three rows a notch, as in
  OpenCode's own views); none of them takes the keyboard from the prompt.
  A step, a session's row and `close` act only when clicked, pressed and
  released on them: a drag that began elsewhere picks nothing where it
  ends, and to let go of something you pressed, release the button off it.
  Finish a drag inside the panel: one released over the conversation can
  act there, and over OpenCode's answer to a permission request it can give
  the answer it is released on.
- **A narrow terminal** (fewer than 108 columns) has no room for two panes,
  and OpenCode would show the panel in place of the conversation. There the
  panel does not open by itself; it says that something is ready, and
  `/pr-panel` shows it full screen.

The panel shows what AZPR already put into your conversation and into the
session that holds a report. It sends nothing by itself and never a prompt:
the one thing it sends is the command of a step you pick (`/pr-comment`, a
review with `--since`, or `/pr-stop` for a run under way), which AZPR takes
like a typed one, and posting, resetting, reviewing and stopping always ask
first. It comes with the package and needs no setup; `terminalPanel` is its one
setting.
Other OpenCode clients, such as the desktop app, do not load it and show
AZPR's notices as before. The same terminal part brings the [setup
dialogs](SETTINGS.md#setup-in-the-terminal-ui).
