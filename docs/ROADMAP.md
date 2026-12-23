# Roadmap

Tested with the OpenCode CLI release the README's
[Compatibility](../README.md#compatibility) row names, the Azure DevOps
Services REST API (api-version 7.1) and Ubuntu 22.04. [Current validation](VALIDATION.md) records what this revision was tested
with; [validation history](VALIDATION_HISTORY.md) links earlier results.

## Implemented

What AZPR does is described in the [README](../README.md) and the pages it
links and, release by release, in the [changelog](../CHANGELOG.md). Through 0.6.1 this page listed
it a third time; that list is not continued, and is kept
[as it stood at 0.6.1](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.6.1/docs/ROADMAP.md#implemented-stability-revision).
This page lists what is planned, what was deferred and why, and what is
still to validate.

## Planned

- **When a round of fixes is the last one.** Which round a review made with
  `--since` is, what is left in it by severity, and whether that is little
  enough to stop; a step in the terminal panel for the next round; and which
  comments on the pull request belong to findings that are fixed.

Nothing else is scheduled. A change to what reviewers file or how findings
are checked is listed here once a measurement on more than one benchmark
supports it.

A run of Martian's Code Review Bench, in which every expected issue that no
run matched and a sample of the unmatched findings were checked against the
code (see [validation](VALIDATION.md#martian-code-review-bench-2026-11-05-and-06)),
pointed to five changes. Two are implemented: defects in moved code and
rejections for a possible intention. The other three were examined for 0.3.7
and are not planned; see
[Deferred](#three-changes-the-martian-benchmark-run-pointed-to).

## Deferred

### More for `--since`

Left out of 0.6.0 on purpose; each would need a measurement or a design of
its own.

- **After a rebase or a force push.** Where the reviewed commit is no longer
  in the source's history, nothing shows which lines a finding's file kept;
  `--since` refuses, reviews nothing and names the command that reviews the
  whole PR. Mapping findings across a rewritten history would have to
  compare contents without Azure DevOps' word on what moved.
- **Reviewing changed hunks only.** A changed file is reviewed whole, as in
  a full review: a reviewer that sees only the changed lines of a file
  misses what the change does to the rest of it.
- **Choosing the earlier review by ID, or trying older ones.** The latest
  review made with the current models is the one built on; a choice adds an
  ID to type and a way to build on a review that no longer fits.
- **Answering or resolving the comment of a fixed finding.** "Fixed" is a
  model's reading of the code. A wrong one would take an open problem off the
  pull request, in the name of the person whose PAT is used.
- **A publication record that knows a comment's finding.** The record knows
  a posted comment by its marker, which is made of the place and not of the
  finding. Recording the finding with each comment would close the narrow
  case [commenting](COMMENTING.md#comments-of-a-review-made-with---since)
  lists first among its limits; it changes the publication of every review.
- **Running `--since` by itself after a push.** Only a command a person
  types starts a review.

### A verifier as an optional stage

Through 0.4.6 a verifier re-checked every candidate finding of `/pr-review`
and `/pr-deep`, set its severity and merged duplicates. 0.5.0 removed it,
with the rules that existed only for it (decision rows, moved findings, a
confirmation that states its correction, UNREVIEWED findings,
`workflow.shardFindings`), and does not offer it as an option. The reason: in
the runs behind 0.5.0 a verifier of the reviewers' own strength rejected
almost none of their findings and added few, for a large share of a review's
cost (see [validation](VALIDATION.md)).

### Majority voting between passes

Declined: keeping only the findings that more than one pass reported, or
presenting them as more certain. Passes are run to find what another pass
missed, so a vote would remove exactly those findings, and agreement between
passes does not make a finding right. The record keeps which sessions
reported a finding; it is never used to drop or to rate one.

### A sandbox for reviewers' experiments

Not done: a prototype that let reviewer passes run commands in an isolated
sandbox (no network and no home directory, with copies of the PR's files),
to test a suspicion that reading leaves open, changed neither recall nor the
share of valid findings measurably, with GPT-6.1 Terra, which used it in 15%
of its passes, or with GPT-6.2 Sol, which used it in 80%. Most experiments
backed findings that reviewers without the sandbox filed as well, by
reading; see
[validation](VALIDATION.md#reviewers-running-code-in-a-sandbox-2026-11-25-and-26).

### Choosing the number of passes by PR size

Not done: the number of passes is what a person lists per mode, and
`/pr-deep` is where more passes go for the PRs that need them. There is no
data yet that ties the useful number to a PR's size or risk.

### The terminal panel and the host's JSX compiler

The package carries the panel's view as JSX source, which OpenCode compiles
when it loads it. A package that carried a compiled copy would not depend on
how a host transforms JSX, at the cost of a build script, a generated file of
the view's size and a check that held the two together; that copy went when
the earliest supported OpenCode became one that compiles the JSX of installed
packages. What to watch: the native terminal UI in OpenCode's source, which
has not shipped, documents that it compiles every plugin module with Bun's
transform, under which the view's properties would be read only once, so that
the panel could show a preview that is no longer the current one. The study
of a release that ships it runs the panel and setup fixtures before anything
else; nothing in the view checks the transform at run time.

The panel and the setup dialogs are for OpenCode's terminal UI. The desktop
app has a plugin entry of its own, which OpenCode still marks as experimental;
a panel and dialogs there wait for that interface to settle. Until then the
desktop app shows AZPR's notices as text and takes `/pr-setup` with options.

### Settings changes without a restart

A first setup is loaded at once, because nothing was loaded before it. A
change to settings that are in use still takes effect when the OpenCode
service restarts, and `/pr-setup` says so where the change is made. Loading
such a change in place would give up a property of today's rule: settings are
read once, so a settings file that something other than its owner edited
(an agent with file tools, say) changes nothing until a person restarts the
service. A reload would need its own answer to that, for example only for
changes that came through setup, and would have to wait for running reviews.
It is not planned until that restart proves to be in the way.

### The token in OpenCode's own credential store

OpenCode lets a plugin register a service for `/connect`, which then asks for
the key and keeps it. AZPR does not use it for the PAT. The token would live
in OpenCode's database beside the model keys, which `opencode auth export`
prints and every copy of the database carries, instead of alone in a file
that names its one purpose; setups that provision that file would have two
places to look; and `/connect` continues into a model choice after it. The
dialogs of `/pr-setup` give the same ease in the terminal UI and write the
same file as before.

### Questions as OpenCode forms

From OpenCode 2.4.5 a plugin can put a form to a person in a session
(`session.form`), which a client that supports forms shows and answers.
AZPR asks its questions (whether to post a preview, the dialogs of
`/pr-setup`) in dialogs of its terminal part, so another client has the
commands and their options only. Forms could carry those questions to other
clients, but each flow would be built again and would have to be tried in
every client that answers it, and not every client answers a form: a
non-interactive `opencode run` cancels it. It is not planned until a person
needs those steps outside the terminal UI.

### Default whole-run timeout and per-stage step cap

A default `runTimeoutSeconds` and a per-stage step limit that removes tools and
forces the model to finish were considered and **deliberately not adopted**.
Earlier versions removed the step cap after real large PRs repeatedly hit
whatever limit was chosen, and no step count worked across PR sizes and models.
`runTimeoutSeconds` therefore stays `null` by default and private agents carry no
`steps` value.

Mitigations now in place: per-call Azure DevOps timeouts, sharding that keeps each
session's work bounded, overflow splitting, `/pr-stop`, PROGRESS notices that
show whether a run is moving, the optional `runTimeoutSeconds`, and the stage
inactivity watchdog (`workflow.stageIdleSeconds`). The watchdog limits silence,
not work: it stops a stage only when nothing happened for the whole window, so
it never cuts a large PR that keeps working. It was added after four stages of
one run waited about 30 minutes on an approval (the cause, a native tool
outside the project, is refused at once since) and because OpenCode 2.0.22
waits up to 30 minutes for data on the OpenAI WebSocket transport.

Revisit when there is evidence from real runs, for example:

- a step budget that scales with the shard's file count or changed lines instead
  of a fixed number;
- a soft limit that first asks the model to finish (as comment pages already do
  after twelve requests) before any hard stop;
- per-stage wall-clock budgets derived from observed timings in `result.json`.

### Repository archives over 1 GB

Content search downloads the repository zip of the exact commit, up to
`azure.archiveMegabytes` (at most 1024). A repository with committed binaries
can be larger; it is reviewed without content search, which the report and
the receipt state. Raising the maximum alone
is not enough (measured on 2026-10-14):

- Azure DevOps sends the zip without a length, and the entries' local headers
  carry no sizes (data descriptors follow the data), so entries cannot be
  skipped while downloading; the central directory at the end is needed. The
  zip is held in memory and briefly doubled when the received chunks are
  joined, and a Bun 1.4.2 buffer holds at most 4 GiB.
- The download counts against `azure.callTimeoutSeconds` as total time, and a
  failed download is not remembered, so each later search starts it again.
- ZIP64 archives (over 4 GB or 65,535 entries) are refused.

A larger maximum would need the zip written to a private temporary file with
only its directory and text entries read back, ZIP64, an inactivity timeout for
the download and a failed download remembered for the run. Every run would
still download the whole archive. Revisit once the size of the repositories
that need it is known.

### Other credential sources

Only a PAT is supported, in AZPR's settings or in its own file
(`azure.patFile`). Microsoft recommends short-lived
Microsoft Entra tokens over PATs; an Entra or Azure CLI token source could be
added if organizations restrict PAT creation.

### Azure DevOps Server

The REST calls work with Azure DevOps Server 2022.1 or later (api-version 7.1),
but PR URLs and the base URL are limited to Azure DevOps Services.

### A second initial-review round

A round that reviews each shard again in a new session, given the findings
already filed on its files and asked only for defects they miss, was built and
measured together with the changes for moved code and unknown intent (0.3.6,
whose reviews had a verifier). With
Claude Opus 5.5 at medium effort on Martian's benchmark it found more of the
golden issues, but its extra findings lowered precision more, so F2 fell; it
posted 38% more comments and about doubled the tokens. It was removed. It
helped GPT-6 Luna in `/pr-review` more, which is no reason to bring it back:
a stage is not added to steady a weaker model; see
[validation](VALIDATION.md#a-second-initial-review-round-measured-and-removed).
The passes of 0.5.0 are something else: independent sessions that are not
given each other's findings.

### Three changes the Martian benchmark run pointed to

These stood under Planned until the work on 0.3.7 examined them (see
[validation](VALIDATION.md#severity-from-verified-harm-2026-11-11-and-12)).

- **Filing concrete issues that reviewers judged harmless.** Reviewers note
  some issues in their reports without filing them. A reviewer sentence that
  made minor issues and edge cases findings was measured and left out: it added
  findings without evidence that the additions were valid. What 0.3.7 kept is
  narrower: before answering, a reviewer makes the read that would settle a
  suspicion.
- **Fewer missing-test findings.** The two benchmarks disagree about them:
  Martian's counts a comment that matches none of its expected issues as a
  false positive, while ReviewBench's judge rated 97.4% of the findings of
  0.3.7's `/pr-deep` run valid. In AZPR a missing test for working code is a
  low finding, which appears in the summary and never as an inline comment,
  so withholding such findings would serve one benchmark's precision more
  than a reader. 0.3.7 kept one rule: a wrong test is stated as what it
  wrongly accepts, not as missing coverage.
- **Root cause first in comments.** Comparing AZPR's comments with other
  tools' comments on the same expected issues did not show the opening
  sentence as what kept a comment from matching. AZPR's comments were longer
  and often carried a second claim, which the benchmark counts as one more
  unmatched issue; 0.3.7's rule that a finding states one defect addresses
  that instead.

## Remaining validation work

The numbers in this list were measured before 0.5.0, with reviews of two
reviewers and a verifier, unless an item says otherwise. They are kept as the
record of those versions, whose runs are in
[validation history](VALIDATION_HISTORY.md); what was measured with 0.5.0 is
in [validation](VALIDATION.md).

1. Publication on other repositories and organizations. On the 316-file test
   PR an earlier revision published 24 items, all read back, re-ran without a write
   and reported comments deleted by hand as `DELETED`; the planner made no skip
   that relied on another finding there, and the correction turn for one was
   seen live in a preview (see [validation history](VALIDATION_HISTORY.md)).
2. Measure how often correction turns and retries happen per model, and tune
   `workflow` defaults from those numbers. On the 316-file PR,
   `parallelSessions` 8 with `azure.concurrency` 6 cut the review from 719 s
   (4 / 3) to 393 s with no provider retry or throttling; 8 with a queue of 3
   made the REST queue the bottleneck. The defaults are 8 / 6 since then, on
   that one measurement: other providers, API keys with low rate limits and
   other organizations have not been measured, and neither has a review of
   several passes, whose sessions share `parallelSessions`. With OpenCode's
   claude-agent provider each session has a local process of about 200 MB
   that ends five minutes after the session's last turn; OpenCode 2.4.0 and
   later also end it when the session is deleted. Many passes over many
   shards need memory for the sessions of the last five minutes, whatever
   `parallelSessions` is. Change `parallelSessions` and
   `azure.concurrency` together.
   Comment planning runs two pages at a time, which cut a nine-page plan from
   140–175 s to 71–90 s; more lanes were not measured.
3. Reduce input tokens further. Reading diffs with folded repeats cut the
   316-file review from 7.5–9.2 to about 5.5 million input tokens and a real
   35-file code PR from 6.15 to 0.55–0.79 million; reviewers still make 4–5.5
   model requests per session and each re-sends what was read. They already
   make 9–12 tool calls per round, so batch parameters for the read tools
   would save little and were not added (see
   [validation history](VALIDATION_HISTORY.md)).
   Prompt caching is the host's part: with the ChatGPT sign-in route the
   1-file PR read 4–5 % of its input from the cache on OpenCode 2.0.22, which
   sent no session headers, and 54 % on 2.0.32. The 316-file PR read 11–21 % on
   2.0.22 and 67–71 % on 2.0.32 in all three modes (see
   [validation history](VALIDATION_HISTORY.md)).
4. Cross-shard evidence: a new test in one shard that contradicts unchanged
   code in another shard is found with content search (`azpr_search_code`, over
   the repository zip of the exact commit) by gpt-6.1-sol in 2 of 2 runs and
   missed by gpt-5.6-luna and gpt-6-luna, even with high reasoning effort and
   the defective line in a search result. It is a model limit, so no runtime
   hints were added. The reviewers' model decides what is found, and
   `/pr-deep` is for that: the review with the stronger models of
   `models.deep.reviewers`, for selected PRs. Confirm on other real PRs. In
   those versions a verifier could not make up for it either: verifiers
   added 1 new finding in 616 decisions over 21 live runs, and gpt-6-luna as
   verifier rejected 3 known defects in 62 reviews, two of them with a reason
   that confirms the defect (gpt-6.1-sol none in 35).
5. Repeat host acceptance for future OpenCode versions; `host.mjs` is the place
   for shape changes, `azure.mjs` for REST changes.
6. One reviewer per shard without a verifier, which was `/pr-quick` in 0.4.x
   and is a pass of every review since 0.5.0: two runs per mode on the three
   test PRs with gpt-6-luna used
   36–50 % of the review's model requests and 34–68 % of its input with the
   same planted-defect results except one configuration defect (see
   [validation history](VALIDATION_HISTORY.md)). A quick review of the 1-file test PR was
   published and read back. Still open: other PRs and models, a published
   multi-shard review, and other multi-shard PRs: on the 316-file PR a
   shard's tests led its reviewer into another shard's changed files (8–9
   repeated defects in 32–35 findings), and comment planning combined 23 of 25
   such pairs into
   one comment over three runs; since 0.5.0 the duplicate check merges such
   repeats before planning, which has not been measured on that PR. The follow-up for unfinished work has
   not run live yet (no PARTIAL answer in 24 runs); the larger loss is a
   reviewer that answers after reading only the diffs, which on PR #4 misses
   the regression outside the diff. A prompt sentence asking to continue
   unfinished checks made such answers rarer on PR #4 for 37% more input there
   and was not adopted (see [validation history](VALIDATION_HISTORY.md)).
7. One comment for one defect at several places (0.4.6) ran with fake models
   on a real host. Still open with real models: how often the planner
   combines the right findings, combines different defects or leaves repeats
   apart, and a later plan of a PR that already carries such a comment (see
   [validation](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#limits-of-this-candidate)).
8. The pipeline of 0.5.0 (passes, the duplicate check, the blind rating) was
   measured with our own judge, not with the benchmarks' judges (see
   [validation](VALIDATION.md)). Open: the benchmarks' own judges, and models
   and pairs of models other than those measured.

## Quality principles

Keep deterministic facts in code and judgment in models. Prefer a correction
turn or a per-item downgrade over discarding useful work, and keep every
downgrade visible in the report. Preserve failed samples; a COMPLETE status or a
successful write does not prove factual quality. Say what was checked and no
more: no stage verifies a finding, so no report, comment or document says
that one was verified.
