# Changelog

## 0.11.3 — 2027-01-01

What AZPR does between the models' answers takes less time. No setting, command
or flag is new.

- For the excerpts that a comment preview gives its planner, the files that a
  reviewer read come from the saved review and are no longer downloaded. Where
  Azure DevOps answers a request after
  150 ms, the preview of a PR of 20 files took 0.8 s and takes 0.2 s; of 300
  files, 8.6 s and 0.5 s.
- A review made with `--since` reads the files that place the earlier findings
  four at a time and, but for very large ones, once; `/pr-check` sends its
  last four reads together; and a publication repeated when every comment is
  on the PR lists the PR's threads once, where that one list shows them all
  and is no older than a second.
- A changed line of tens of kilobytes with an open quote could stop AZPR for
  seconds, and so could a quote that had moved in a very large file. Both now
  take time that grows with their length.
- Four things differ: what a comment planner is given where Azure DevOps
  refuses a file at the time of a preview, what the receipt of a publication
  that posts nothing says, how one kind of very long changed line is folded
  for a reviewer, and what a review made with `--since` says of wrapping up
  where a second read of a file would have failed. The release notes say how.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.11.3) ·
[Publication](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.11.3/docs/COMMENTING.md#publication)

## 0.11.2 — 2026-12-28

Bug fixes, and code that did no work is gone. No setting, command or flag is new.

- A comment could be posted twice where Azure DevOps had created it but its
  answer broke off. It is now `UNCERTAIN` instead of `FAILED`, and a later
  publication sends it again only where it is not on the PR and 15 minutes have
  passed since the attempt. When the publication itself finds such a comment on
  the PR, AZPR records it at once, so it is not posted again if someone deletes
  it afterwards.
- A file or repository archive whose download breaks off is read again.
- One saved review that could not be removed hid all the others after a start,
  and kept the other reviews over the limit from being removed.
- A file search with many wildcards could stop AZPR for seconds or longer.
- `/pr-setup` with options names the setting that is wrong, and with `--replace`
  its options can repair one.
- The source installer refuses to install beside a command of your own named
  `pr-panel`.
- The draft of an unfinished review leaves out no field that a model named
  `origin` or `shardId`, and a review stopped just as OpenCode creates a session
  leaves no empty session behind.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.11.2) ·
[Publication](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.11.2/docs/COMMENTING.md#publication)

## 0.11.1 — 2026-12-26

After a review made with `--since`, the report links the comments you can
close. Those links now go to the comment.

- They opened the pull request and often stopped short of the comment. They now
  open its file in the PR's **Files** tab, with the comment chosen. Where the
  reviewed commit no longer changes that file, they open the overview as before,
  and now mostly reach the comment there too.
- In a Chinese report, a click on such a link in OpenCode's terminal opened
  nothing. Now it opens the page.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.11.1) ·
[Comments you can close](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.11.1/docs/REVIEWING.md#round-by-round-what-is-left-and-when-to-stop)

## 0.11.0 — 2026-12-26

Reviewing a pull request round by round now survives a rebase and a long
conversation. No setting, command or flag is new.

- `--since` goes on after a rebase, an amended commit or any other force push,
  and where a file left the PR, as when its change was taken back: every file
  is reviewed again then, and the round, the earlier findings and what you left
  out go on. A renamed file still needs a review of the whole PR.
- When you open a conversation again in which much happened after the review,
  such as the fixes, the terminal panel shows the review and **Review new
  commits…**. It used to say that there was no run.
- After a comment planning that failed or was stopped, the panel offers
  **Preview comments** again.
- The question before comments are posted shows which pull request they go to.
- The models of a review can no longer open AZPR's other saved reviews with
  OpenCode's file tools, unless the project holds them, as your home directory
  does, or a symbolic link in it leads to them. Of a Git repository the project
  is all of it, not only the directory you open OpenCode in.
- A page that a company proxy sends in place of a file is no longer reviewed
  as that file.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.11.0) ·
[After a push](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.11.0/docs/REVIEWING.md#after-a-push-review-what-changed---since)

## 0.10.1 — 2026-12-25

Where the severity rating changed a finding's level, the report now says why.

- The reason stands under the finding. It can say what the finding does not:
  that another file handles the case, or that there is no such defect. So a
  false alarm is easier to see before you post comments.
- The commands that a review lists as examples for leaving findings out or
  changing a level name findings of that review. They said `F-1,F-2` and `F-3`
  whatever it had. A preview lists none once comments of the review are posted.
- An Azure DevOps URL right after `--since` is refused as before, and the
  message says what to type instead.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.10.1) ·
[How reviews work](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.10.1/docs/REVIEWING.md#how-reviews-work)

## 0.10.0 — 2026-12-25

The severity rating reads the code before it sets a level, so fewer findings
are marked high that are not. No setting, command or flag is new.

- It rated from a finding's text alone, which says little of what reaches a
  defect and what follows. In the measured runs with Claude Opus 5.5 it now
  marks about 40% fewer findings high, and of the 182 findings held against
  the rules it gets 29 wrong instead of 52.
- It still sets levels only and is not told the level a reviewer gave.
- Where your settings name a model as `rater`: it needs tool support now, and
  its provider receives the pull request's source.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.10.0) ·
[How reviews work](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.10.0/docs/REVIEWING.md#how-reviews-work)

## 0.9.2 — 2026-12-24

**Reset adjustments…** in the terminal panel asks before it clears anything.

- In the moment a run ends, the steps of the review take the place of **Stop
  this run…**. In a narrow panel **Reset adjustments** could stand there, and it
  was sent at once: a click meant to stop the run cleared every finding you had
  left out and every level you had changed.
- The question says how many adjustments would go and starts on "No, keep them".
  `/pr-comment --reset`, typed, works as before.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.9.2) ·
[Terminal panel](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.9.2/docs/REVIEWING.md#terminal-panel)

## 0.9.1 — 2026-12-24

A review or a check that ends without a report no longer empties the terminal
panel. That is one that was stopped, that failed before it had anything, or a
`--since` with nothing pushed, for instance after **Review new commits…**.

- The panel goes back to the report or preview it showed, with the same steps
  at its foot. Until now they came back only with `/pr-comment --show`.
- A line under the header names the run that ended and its status. Its receipt
  in the conversation says why, as before.
- In one of a review's own sessions the panel could fall back to what an
  earlier notice said, where the conversation was in no tab. It keeps up now.
- Chinese reports use the wording of a work document, such as 已達結案條件 for
  "can be wrapped up". What they say is unchanged.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.9.1) ·
[Terminal panel](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.9.1/docs/REVIEWING.md#terminal-panel)

## 0.9.0 — 2026-12-24

Every completed review says whether the pull request can be wrapped up, and
what is in the way. No setting, command or flag is new, and the models are
asked what they were asked with 0.8.0.

- In the way are high and medium findings that are neither fixed nor left out,
  changed files that no pass reviewed, and commits the review did not see. The
  report opens with it; the receipt and the preview have it in a line.
- A `--since` review says which round it is, and tells new findings on code
  that the last push did not change apart: a medium one there is only listed.
- The report links comments that are still open although their findings were
  judged fixed. AZPR closes none.
- **Review new commits…** at the foot of the terminal panel starts the next
  round, after a question.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.9.0) ·
[Round by round](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.9.0/docs/REVIEWING.md#round-by-round-what-is-left-and-when-to-stop)

## 0.8.0 — 2026-12-24

After a push, `/pr-review --since` says what became of each finding of the
review it builds on. No setting is new, and a review without `--since` runs as
with 0.7.2.

- The report says first which findings are still there, which are partly fixed
  and what is left of them, which are fixed and by which lines, and which it
  could not tell. New findings follow, and the receipt gives the counts.
- Only a fixed finding leaves the review. Until now one left when its lines
  changed and stayed when they did not, fixed or not.
- "Fixed" is a model's reading of the code. AZPR accepts it only where a line
  the model names changed and no reviewer reported the defect again. It runs no
  test and closes nothing on the pull request.
- A comment on a partly fixed finding says what is left; a fixed one is never
  posted.
- Earlier versions show a review that this one made with `--since`, and cannot
  post it or build on it.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.8.0) ·
[After a push](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.8.0/docs/REVIEWING.md#after-a-push-review-what-changed---since)

## 0.7.2 — 2026-12-23

Corrects what AZPR tells you after something went wrong. Reviews run as with
0.7.1, and no setting is new.

- The report names the changed files that were not reviewed, or not in every
  pass. The receipt only counted them.
- The receipt gives the command that has those files reviewed. Where a single
  file filled a model's context, it says whose limit to raise first.
- After a preview that failed, the receipt no longer tells you to run the
  command that posts the earlier preview.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.7.2) ·
[Files that do not fit a model's context](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.7.2/docs/SETTINGS.md#how-much-context-a-session-may-use)

## 0.7.1 — 2026-12-23

AZPR is tested with OpenCode 2.6.7 and fits it again. OpenCode 2.5.0 stays
the earliest supported release, and no setting is new.

- A reviewer whose answer holds no text keeps its session where OpenCode asks
  it again by itself (2.6.5 and later). Its session was discarded.
- `/pr-setup` neither offers nor accepts the variant `persistent`, with which
  every review failed.
- A free model that OpenCode refuses beside an OpenCode Go plan is not tried
  again, and the receipt says what to do.
- Where the provider says how long to wait after a used-up limit, the receipt
  names about when that ends.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.7.1) ·
[OpenCode 2.6 and your reviews](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.7.1/docs/releases/v0.7.1.md#opencode-26-and-your-reviews)

## 0.7.0 — 2026-12-23

Use the new `performanceMetrics` setting to see where reviews spend time,
how many tokens OpenCode reported and how often reads repeated. You can
collect these counts with debug logging off.

Existing version 3 settings still work. See
[upgrading](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.7.0/docs/INSTALLING.md#upgrading)
before returning to an earlier version.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.7.0) ·
[How it works](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.7.0/docs/DEBUGGING.md#performance-counters)

## 0.6.4 — 2026-12-23

During a review or comment run, AZPR can reuse the text of file and diff
pages requested again in that run. Repeated reads still count for the
session that asked for them.

This saves local rendering work. No setup change is needed. The amount
saved depends on which pages the sessions request.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.6.4) ·
[How it works](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.6.4/docs/ARCHITECTURE.md#rendered-source-pages)

## 0.6.3 — 2026-12-23

A review can use spare capacity when a shard splits. The two parts used to
run one after the other on the same worker.

The order of requests can change on a split. Your existing settings
and the initial division of files stay the same.

[Release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.6.3) ·
[How it works](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.6.3/docs/ARCHITECTURE.md#review)

## 0.6.2 — 2026-12-16

AZPR needs OpenCode 2.5.0 or later and no longer supports settings and
reviews of AZPR 0.4.x. On OpenCode 2.5.0 and 2.5.1, with settings of 0.5.0 or
later, a review runs as with 0.6.1: every role is given the same system
prompt, byte for byte, no setting is new or has another default, and
settings, the PAT file, and the reviews and previews that 0.5.0 or later
saved are used as they are. The
[release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.6.2/docs/releases/v0.6.2.md#before-you-upgrade)
say what to do before upgrading.

- **OpenCode 2.5.0 is the earliest supported release.** On an earlier one
  `/pr-check` shows a WARNING in its OpenCode row and no command is refused,
  but what only those releases needed is no longer in the code, and on 2.3.x
  the terminal part of an npm or Git package does not load: update OpenCode
  first, or keep AZPR 0.6.1 there. AZPR is tested with 2.5.1, as before.
- **Settings of 0.4.x (`"version": 2`) are refused**, by AZPR's commands and
  by `install.sh`, and `/pr-setup --migrate` is no option any more: update
  the file with AZPR 0.6.1 first, or move it away, install this version and
  set AZPR up anew ([upgrading from 0.4.x](docs/INSTALLING.md#upgrading-from-04x)).
  A review saved before 0.5.0 can be listed and shown, and nothing more: run
  a new review before commenting.
- **The package carries the terminal panel as JSX source**, which OpenCode
  compiles when it loads it, and no changelog: 34 files, 36 before. In the
  manual-copy list `src/tui-view.jsx` takes the place of `src/tui.js`.
- A receipt no longer has the counters `stream-continuations` and
  `continuation-restarts`, which no supported OpenCode produced.
- The README is an entry page; what it held is in
  [installing](docs/INSTALLING.md), [settings](docs/SETTINGS.md) and
  [reviews](docs/REVIEWING.md).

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
  [release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.6.1/docs/releases/v0.6.1.md#what-opencode-246-to-251-change-around-a-review)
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
[release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.6.1/docs/releases/v0.6.1.md#upgrading-opencode) give the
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
upgrade. The [release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.5.10/docs/releases/v0.5.10.md#upgrading-opencode)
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
| Settings | A `functional`, a `risk` and a `verifier` model per mode; one reviewer model for `/pr-quick`. | `models.<mode>.reviewers`, a list, and `rater`. `/pr-setup` shows the update of a 0.4.x file and writes it only when you confirm ([upgrading](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.6.1/README.md#upgrading-from-04x)). |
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

## 0.4.6 and earlier

The entries of 0.1.0 to 0.4.6 are in the
[changelog of 0.6.1](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.6.1/CHANGELOG.md#046--2026-11-21). The notes of every
version are on its [GitHub Release](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases).
