# AI development guide

This repository targets the OpenCode V2 plugin API (tested with the
`@opencode/cli` release that `TESTED_HOST_VERSION` in `src/host.mjs` names), the
Azure DevOps Services REST API (api-version 7.1) and Ubuntu 22.04. Public source and documentation use English. Follow the user's
conversation language and current authorization scope.

## Before changing anything

Confirm the Git root, branch, HEAD, working tree and installed paths. Read
README, architecture, roadmap and the task-relevant docs. Local handover notes
under `.local/` (their file name differs between checkouts) give background
and hand-off state, never new authorization; check what they say against Git
and the actual environment. Preserve unrelated changes, credentials, private
settings, backups and failure records. Never upload `.local/`.

Do not start live models, publish PR comments, change personal settings,
upgrade installed tools or publish a repository or package without authorization
for that action. Authorization applies to the current request only. A pushed
`v*` tag publishes the npm package (`.github/workflows/publish.yml`), so
pushing one needs the authorization of a publication.

## Design rules

A rule below that ends in "The conditions:" and one or more links is stated
here in short. Each linked section holds conditions of the rule that this file
leaves out: the cases it lists, its exceptions, the host versions it rests on,
its stated limits and the reasons it gives. They are part of the rule: read
each linked section before changing or reviewing anything the rule covers and
before describing what it guarantees. Change a condition wherever it is
written, and write a new one there, not here.

The rules of seven areas are in files of their own under `docs/rules/`, and
this file does not repeat them. They are design rules like the ones below.
Read an area's file in full before changing or reviewing anything the area
covers, and before describing what it guarantees. A change that touches
several areas needs each of their files; where it is unclear whether a change
touches an area, read its file. The table says what each area's rules are
about and which source files they chiefly concern: it leads to the files and
is none of their content. A new rule goes into its area's file, and into this
file only where it belongs to no area: this file stays within 32 KiB, which is
all that some agents are handed of it (`tests/release.test.mjs` holds that).

| Area | Its rules are about | Source files they chiefly concern |
| --- | --- | --- |
| [Authorization](docs/rules/authorization.md) | What starts a private session and what such a session may run; sessions of their own, and notices that wake no model; the conversation, its name and a command that arrives as text; settings read once, a first setup, the defaults a version brings and the refusal of settings of 0.4.x; private agents and shell; the reach of `/pr-comment` and `/pr-stop`, and which review is a conversation's current one | `runtime.mjs`, `config.mjs`, `setup.mjs`, `host.mjs`, `store.mjs`, `session.mjs`, `attribution.mjs`, `tui-setup.mjs` |
| [Persistence and privacy](docs/rules/persistence.md) | Saved reviews; the pages in which a model reads a large private value (what a run hands its models, what their tools returned, a saved review's observations), and a list that its run no longer wants; the private state directory; a run's record, its sessions and their deletion; a run whose process ended; what a receipt says was not saved; when a review may be evicted; what diagnostics may record | `store.mjs`, `comment-data.mjs`, `runtime.mjs`, `host.mjs`, `diagnostics.mjs`, `comment-work.mjs`, `review-tools.mjs`, `review-work.mjs`, `attribution.mjs` |
| [Private sessions](docs/rules/private-sessions.md) | What a private session is told and what is kept from its requests; the tools a request lists and where a tool may run; whose messages a turn may receive, and a turn that fails for them or for the output limit; where a turn begins and ends (an interrupt, a decline) and what is open during it; what a session read, which decides the files its findings may cite | `host.mjs`, `session.mjs`, `runtime.mjs`, `review-tools.mjs`, `review-work.mjs`, `config.mjs` |
| [Publication](docs/rules/publication.md) | Posting comments: the PR's head and a PR that moved, a PR that is completed or abandoned, the order of the requests, automatic publication and what it holds back, markers and attempt records, a person's adjustments, planning pages and the grouping pass, one comment for several places | `comments.mjs`, `comment-work.mjs`, `attribution.mjs`, `azure.mjs`, `runtime.mjs`, `diff.mjs`, `store.mjs`, `prompts/comment-plan.md` |
| [Reviews made with `--since`](docs/rules/since.md) | The review a `--since` review builds on and the command's grammar; when none is made; which files are carried; what becomes of the earlier findings (the fix check, what counts as fixed, a finding that is reported again); finding IDs along a chain; earlier findings in the duplicate check and the rating; coverage, and COMPLETE without a reviewer; its record and its texts; its comments around those already posted. Of every completed review: whether the PR can be wrapped up and what is in the way, the round, new findings on code that did not change, comments that can be closed, the next round's command | `since.mjs`, `wrap-up.mjs`, `fix-check.mjs`, `review-work.mjs`, `comments.mjs`, `attribution.mjs`, `azure.mjs`, `diff.mjs`, `output.mjs`, `runtime.mjs`, `comment-work.mjs` |
| [Terminal panel](docs/rules/terminal-panel.md) | What the panel shows and reads; the command of a step a person picks (the next round's is the runtime's), the word a comment step carries (`--seen`) and a preview that was replaced (`REPLACED`); clicks, keys and the scroll bar; the text and metadata of notices and receipts, which the panel reads; the view's JSX, which the host compiles, and what the package ships and depends on | `tui-model.mjs`, `tui-actions.mjs`, `tui-view.jsx`, `attribution.mjs`, `runtime.mjs`, `comments.mjs`, `output.mjs`, `session.mjs` |
| [Setup](docs/rules/setup.md) | `/pr-setup`: its options and dialogs; the token, its file and its check; the organization; the RPC; a first setup that is loaded at once; the commands of a process without usable settings | `setup.mjs`, `tui-setup.mjs`, `tui-view.jsx`, `azure.mjs`, `runtime.mjs`, `config.mjs`, `tool-queue.mjs` |

Some rules below are general, and an area's file holds what is particular to
that area. Before relying on one of these, read the file named with it:

- Finding IDs, duplicates, the rating's input, coverage and when a review is
  COMPLETE, for a review made with `--since`, which carries files of an
  earlier one and checks what became of its findings; and what every completed
  review says of wrapping the PR up:
  [Reviews made with `--since`](docs/rules/since.md).
- Which reads count for a finding, which tools a request lists, a turn that
  failed (someone else's message, an interrupt, the output limit) and the
  messages a turn may hold, next to the rule on recovered streams:
  [Private sessions](docs/rules/private-sessions.md).
- The token that setup saves and the queue of its access check, next to the
  rules on the PAT and the shared queue: [Setup](docs/rules/setup.md).
- What diagnostics may record:
  [Persistence and privacy](docs/rules/persistence.md). What the package ships
  and may depend on: [Terminal panel](docs/rules/terminal-panel.md).

Three subjects have rules in the files of several areas:

- Which review a conversation's commands act on:
  [Authorization](docs/rules/authorization.md) (who chooses it, and that the
  choice is saved), [Terminal panel](docs/rules/terminal-panel.md) (a
  `REPLACED` receipt chooses none; the word of a comment step, `--seen`),
  [Persistence and privacy](docs/rules/persistence.md) (a run's record is
  retired before the choice) and
  [Reviews made with `--since`](docs/rules/since.md) (the PR of a command
  without a URL).
- Settings: [Authorization](docs/rules/authorization.md) (the one read, a
  first setup, the defaults a version brings, the refusal of settings of
  0.4.x)
  and [Setup](docs/rules/setup.md) (how `/pr-setup` writes them and the token
  file).
- The next round of a review: [Reviews made with
  `--since`](docs/rules/since.md) (its command, and when `--since` can build on
  a review) and [Terminal panel](docs/rules/terminal-panel.md) (the step that
  sends it).

Keep the table and these two lists current: when a rule gains a subject, or a
file that implements it, say so here.

**Deterministic facts are code; judgment is model work.**
- PR identity, commit SHAs, the changed-file list, version rechecks, existing
  threads and all Azure DevOps writes go through `azure.mjs`, which calls the
  REST API with `azure.organization` and the PAT from AZPR's settings
  (`azure.pat`, or the owner-only file named by `azure.patFile`, which is read
  only through its symbolic-link, owner and mode checks). Keep
  REST paths and the pinned api-version in `azure.mjs` only; never log, echo or
  persist the PAT, and send it only to the organization's REST endpoint.
  `azure.proxy`, `azure.caFile` and `azure.verifyTls` shape only that
  connection; never show proxy credentials.
- Models read the repository only through the read-only tools in
  `review-tools.mjs`, registered with `codemode: false`; private roles see an
  explicit tool allowlist (AZPR's five repository tools alone for the `rating`
  role, without discussions and shell for the `fix-check` role) and ordinary
  sessions never see AZPR's tools: also not in the requests the host builds
  outside a turn, a summary or a generation, which pass the `compaction` and
  `generate` hooks instead of `context`.
- Models review, compare, rate, judge whether an earlier finding was fixed and
  plan comment text. They never echo identity or SHAs and never write to Azure
  DevOps.

**Every mode runs one pipeline and differs only in its models.**
- `/pr-review`, `/pr-deep` and `/pr-quick` run the same stages with the same
  system prompts: reviewer passes, a duplicate check, a severity rating and
  comment planning, and with `--since` a fix check beside the passes. A mode's
  models are a list (`models.<mode>.reviewers`, one to four entries, which may
  repeat): pass i of every shard is a session of its own with entry i, so each
  position has a role of its own (`reviewerRoles` in `config.mjs`), and the
  first entry also checks duplicates and earlier findings and plans the
  comments. An empty list leaves `/pr-deep` or `/pr-quick` off; no mode ever
  falls back to another mode's models.
- A pass receives what any other pass receives: nothing says which pass it is
  or what another one found. Every pass of every shard shares one session pool
  (`workflow.parallelSessions`).
- The review's finding IDs are the runtime's: every answer numbers its own
  findings in its shard's range (the same for every pass, so no pass's input
  differs), and once all passes have answered the runtime numbers them by
  place and source (`byPlaceAndSource` in `review-work.mjs`). Where an
  answer's text (its finding fields, notes and gaps) names one of its own
  findings by an ID the answer gave it (not one the parser had to give), the
  runtime puts that finding's review ID in its place (`renameReferences`):
  until the merges are settled the ID the finding was given, afterwards the
  finding that stays, so that the rating, the comments and every reader see
  one set of IDs, each of a finding a person can see and exclude. Code stays
  as written: a fenced block (closed by a line of its fence character), an
  inline code span, and an ID written directly between quotes are quoted
  text, not references; underscore emphasis is not a name. Nothing a later
  stage or a person sees may depend on
  which session finished first or on an ID a model wrote: also not the tool
  observations and limitations the planner is given, which follow the order
  of their content. Nor on which session the host created first: a run
  records its stages in that order, so a receipt, its notices, a draft and
  the choice of the session that holds the report take them by their place in
  the pipeline (`stagesInOrder` in `attribution.mjs`). Only the sessions of
  one label keep the order they were recorded in: they ran one after another,
  and each continuation of a planning page counts its attempts anew.
  The conditions: [Review, "The review's finding
  IDs"](docs/ARCHITECTURE.md#review).
- Add mode-specific or pass-specific instructions only with a measured
  benefit: deep-only prompt text and the split into a functional and a risk
  reviewer were both removed after runs showed no gain over repeating one
  reviewer prompt.
- Judge a change to a prompt, a stage or a check on models of the strength
  people review with. Never add prompt text, a check or a stage to steady a
  weaker model: that cost falls on every review, and the stronger models
  showed no need for it.

**No stage verifies a finding, and every review says so.**
- A reviewer checks each of its findings against source it read, since
  nothing does afterwards. The runtime checks only the form and source of a
  finding (fields, a location that exists at that commit, a file this
  session's own tools read); it never judges whether a defect is real.
  Passing findings are `REPORTED`, the rest `NEEDS_INFO`, and the review
  records `verification: "none"` and how its findings were produced (`method`).
- Never present findings as verified: the report and receipt state status,
  coverage and verification separately, and the comment disclosure line names
  the method. The review system prompts stay byte-identical unless a change to
  them is deliberate (a hash test locks them).
- That an earlier finding is fixed is no verification either: it is one
  model's reading of the code, of which the runtime shows only that lines it
  names changed. Nor does a review that says the PR can be wrapped up approve
  it: the program counts what is left from the record (`wrap-up.mjs`), and no
  text calls it more ([Reviews made with `--since`](docs/rules/since.md)).
- `reviewMethod` in `comments.mjs` is the one place that tells from the
  record alone how a saved review's findings were produced. A record of no
  known kind (one that 0.4.x saved among them) can be listed and shown, and
  is never planned, adjusted or published.
- A parsed answer without a usable review never makes a commentable COMPLETE,
  and zero findings never hide unreviewed files. Coverage is two numbers of
  the changed files: reviewed in at least one pass, and reviewed in every
  pass. A pass that fails costs depth, which the second number shows; only a
  file that no pass reviewed is unreviewed. The record keeps the lists the two
  numbers count (`fileCoverage` in `review-work.mjs`): the files each pass
  reviewed, in the order of the changed files, and an entry for each session
  whose answer stands (its latest usable one) and names unfinished work: its
  pass, its session, the files that session was given and that work as the
  report words it. Only the gaps such an answer names make an entry: an answer
  that left a file out without naming a gap makes none, nor does one that a
  follow-up replaced or one that is not usable, so a session without an entry
  is not thereby one that finished its files; which files count is what the
  passes' lists say. The review that holds them makes one thing of them: its
  report names the files that the two numbers leave out. What it says of
  going on asks them only whether `--since` could build on it (`unfit`), and
  no stage and no comment of it is made of them. A later review made with `--since` reads them:
  for the files it carries, the coverage it counts for those and the gaps it
  names for them.

**Duplicates: the runtime removes identical records; a model merges repeated reports.**
- The runtime itself merges only records identical in every field; findings
  on the same lines stay separate.
- The duplicate check compares what different reviewer sessions reported on
  one side of one file, one session per such file, and only merges: every
  finding it does not merge stays reported, and a failed check keeps them
  all with a warning. Two findings are duplicates only with the same root
  cause and the same correction; the same kind of mistake at several places
  is several findings (one comment may still cover them: see Publication).
- A reviewer session files one finding per place that needs its own
  correction, so the runtime refuses a merge that would put two findings of
  one session into one finding, directly or through a third
  (`evaluateDuplicates` in `output.mjs`). That rule is the program's, not the
  prompt's: it holds whatever model checks.
- The finding that stays keeps its own text (one of an earlier review can take
  the new one's: [Reviews made with `--since`](docs/rules/since.md)) and
  records what it stands for (`alsoReported`, `sessions`). Whether several
  passes reported a finding is never shown to the rating.

**A blind rating sets the final severity.**
- After the duplicate check, the `rating` stage sets the severity of every
  reported finding by what the code shows, and is told no earlier level, so
  that the findings of different reviewers stand on one scale. It runs with
  `models.<mode>.rater`, or with the first reviewer model where that is
  empty. `rater: false` turns it off: its role is not registered and the
  reviewers' levels stay.
- It reads the code because a text says little of what reaches a defect and
  what follows: rated from the text alone, a third to three fifths of the
  findings called high were not, depending on whose labels decide
  (docs/VALIDATION.md). That verifies no finding: its answer is
  one model's level, and a finding whose defect it does not see stays reported
  as low.
- It is on by default because the measured models scaled severity very
  differently, and a rating that does not see the earlier level corrected a
  model that underrated its own findings while changing nothing for one that
  rated well, at a small cost (docs/VALIDATION.md; one run, so keep the
  default under review). A model that underrates lowers other models'
  findings too: the first reviewer model, or the named rater, should be one
  whose scale is sound.
- The rating only sets levels: a finding without a usable rating, and every
  finding of a failed rating session, keeps its reviewer's severity with a
  warning. It never drops, adds or rewrites a finding, and the reviewer's own
  level stays on record beside it (`reviewerSeverity`). Where the two differ,
  the rating's reason stays there as well (`ratingReason`, on the finding's
  row and not in the finding): the report prints it, and AZPR hands it to no
  later stage and puts it in no preview or comment.
- AZPR tells it no level, session or count of reports, and gives it no way to
  them. Its input is finding text (`RATED_FIELDS` in `review-work.mjs`), the
  PR title and description and the changed files by path, all in the message
  itself. Its tools are AZPR's five for the PR's repository: not the PR's
  discussions, where AZPR's own comments name levels, and not the host's
  `read`, `glob` and `grep`, which reach AZPR's private files.

**Keep useful work; degrade per item.**
- Answers that break the output contract get a correction turn in the same
  session (`workflow.repairAttempts`) listing concrete problems. After that,
  degrade the affected item (NEEDS_INFO, a merge left out, a level kept, an
  earlier finding of which the review cannot tell, a skipped comment) and keep
  the rest. Never discard a whole review for one bad item or one failed pass,
  and never invent a decision, evidence or a location.
- A handler whose work is given up says so (`abandoned`: comment planning,
  once another page has failed), and the stage asks it before every further
  turn: no correction and no follow-up is asked for work that will not be
  used, and the answer that is there is taken as the last. A stage tells its
  handler of a failure that no new session will be tried for (`failed`) the
  moment it knows, before it awaits anything: the cleanup of the failed
  session takes time in which another stage would still ask.
- Each stage's handler says which answers it can use (`usable`: a reviewer
  answer that reviewed a file or holds a usable finding, a duplicate check
  that returned its list of merges, a rating that rated a finding, a fix check
  that settled a finding, a grouping or planning page that parsed). A turn
  after the first that fails, a correction turn or a follow-up, leaves the
  latest usable answer standing, and so does a correction turn whose answer is
  not usable; the items it would have repaired stay degraded, and the stage
  record names the turn (`repairFailure`, or the follow-up's outcome). Only a
  stopped run, and a context that overflowed where the handler can split its
  work (`splittable`: a reviewer shard of several files, a fix check or a
  rating of several findings), keep their rules.
- A reviewer whose usable answer is PARTIAL with named unfinished work
  gets one follow-up turn in the same session, within the same budget; a
  follow-up that fails or gives no usable answer never replaces the answer it
  followed.
- Transient execution failures retry once in a new session; overflow splits
  the shard, or the findings of a fix check or a rating, and so does a turn
  that fails as `output-limit` where the session has no usable answer. A stage
  of either class is not tried again in a new session as it was, and permanent
  failures and cancellations are not retried.
- An interrupted stream that OpenCode recovered by itself, by retrying the
  step, costs no new session. Accept an errored assistant message only as a
  failure that the `context` hook saw marked for retry (`retryEvidence`, its
  message and the time it failed) while it prepared a request of the turn
  after a retry that AZPR's `retry` hook allowed in that turn, each allowed
  retry used up by the request that follows it, and only with a complete,
  successful final answer on the granted agent and model; a retried step's
  answer is the final message alone. The host clears its mark once the
  retried step starts, so a session's message shows none afterwards, and a
  mark that is still there counts for nothing without that record. Never
  count a step by a number of retries: one allowed retry before any output
  leaves no errored message, and would stand for another step's error. A
  message that asks the model to continue an interrupted answer is someone
  else's message: its text is all that names it, and anyone can post it. The
  host's fixed request after an answer with nothing to see is the one
  exception ([private sessions](docs/rules/private-sessions.md)).
  The conditions: [Stage attempts](docs/ARCHITECTURE.md#stage-attempts).
- A changed source commit changes no status: a review is COMPLETE where an
  answer was usable and PARTIAL otherwise, whatever the PR did meanwhile, and
  stays a review of the commit it reviewed (its snapshot, findings, coverage
  and method). The final recheck records a move (`final.sourceMoved`: the
  reviewed commit and the one it saw, with their iterations, and what Azure
  DevOps lists as changed between the two iterations, matched with the
  reported findings); a failed recheck records none, as before. The report
  opens with it and lists the paths as literal text, the receipt names the
  two commits and nothing from Azure DevOps but their SHAs (the panel reads a
  receipt's own lines), and a preview of such a review says it inside its
  document. The list is advice for a person: nothing else depends on it, and
  no model of AZPR's is given it (it is not among the review's warnings, which
  comment planning is given); a receipt that encloses the report hands it to
  the conversation like the rest of the report. No review ends STALE any more; the
  panel still reads that word in notices of earlier versions.

**Bounded, recoverable execution.**
- All AZPR Azure DevOps traffic shares the queue in `tool-queue.mjs` (concurrency and
  per-call timeout). Release slots in `finally`; never depend on a hook running.
- A tool call the host stops ends at once (read the call's `signal` once).
  Abort only the request that call alone waits for; a read the run's sessions
  share (a file, a recursive listing, the repository archive) goes on.
- Large PRs are handled by sharding, not by compaction: private sessions may not
  compact, and a compaction the host attempts in a reviewer's turn means "split
  this shard". A refused background summary
  ends nothing, so the turn's own failure decides its class. An answer that
  reached the model's output limit is not whole: nothing of that turn is
  taken. The conditions: [Review, "Overflow"](docs/ARCHITECTURE.md#review).
- There is deliberately no default whole-run timeout and no per-stage step cap;
  see the roadmap's Deferred section before adding either.

**Compatibility.** Host response shapes and constants belong in `host.mjs`.
Detect capabilities; do not assume them. The terminal part runs in the TUI's
process: it checks the TUI plugin API it uses at setup and reads theme tokens
through fallbacks.
- The tested host is one constant, `TESTED_HOST_VERSION`. CI, the installer and
  CONTRIBUTING read it; the README's badge and Compatibility row show it, and
  `tests/release.test.mjs` holds the README to it. The earliest supported
  host is another, `MINIMUM_HOST_VERSION`, which the same row names: on an
  earlier release `/pr-check` warns in its OpenCode row and nothing is
  refused. Code and documents carry nothing that only an earlier host needs. Name the tested version
  nowhere else outside dated records (the dated sections of VALIDATION and
  its history, the changelog, release notes): refer to the constant or link
  the Compatibility row.
- Date a host behaviour that AZPR relies on as "OpenCode A to the tested
  version": seen from A on and still there in the tested release. Every move of
  the tested version checks each such fact again on the new release, with a
  source read or a probe that VALIDATION's table of those facts names. It is
  one table, changed in place: a row changes where its behaviour or its check
  did, and the study of that release says which rows those were; a behaviour
  that ends gets a closed range then. Keep a measurement as measured ("measured
  on 2.3.0 and 2.4.1") and a change between two releases with both ("through
  2.4.1 …; from 2.4.2 …"). Of a change that every supported release has behind
  it, the pages a person installs and works by say what holds now, without
  the releases; the table, the rules' reasons and dated records keep them.
- A study of a new host release starts from the last release studied, which is
  the tested one, and covers every release between the two; VALIDATION records
  each study. A study says what was measured and what AZPR does about it. A
  rule of the host's own on which no statement of AZPR's rests is named by
  its place in the host's source and not retold: a retold rule is one more
  statement that has to be right, in every document that repeats it.

## Verification and delivery

Run `npm ci` once, then `npm run check` and `npm test`; `npm run check` parses the
terminal panel's JSX and fails on a name
that a source, script or test file reads but declares nowhere
(`scripts/check-names.mjs`). For changes touching hooks, sessions, tools, Azure access or
publication, also run `node tests/host-v2-smoke.mjs <opencode binary>` (fresh and
`--replace`), `node tests/host-v2-comment-scale.mjs <opencode binary>`,
`node tests/host-v2-background-compaction.mjs <opencode binary>`,
`node tests/host-v2-decline.mjs <opencode binary>`,
`node tests/host-v2-output-limit.mjs <opencode binary>` and
`node tests/host-v2-restart.mjs <opencode binary>`, the scale and the
background-compaction fixture also with `--cleanup`. The fixtures keep debug on to read its records, and
debug keeps every private session: only the `--cleanup` runs and the restart
fixture's `opencode serve` scenario, with debug off, exercise the deletion of
a run's sessions on a real host.
What the fixtures hold of the host's forms, and what the runtime does where a form is not the one it knows,
is in [CONTRIBUTING](CONTRIBUTING.md#what-the-host-fixtures-hold): read it before changing what a fixture
expects of the host, and when one of their steps fails on another OpenCode.
For package entry points, first-run setup or settings-path changes, also run
`node tests/host-v2-smoke.mjs <opencode binary> --native`; this installs the
packed artifact through OpenCode's plugin manager in an isolated profile.
For changes touching the terminal part, or the text of notices and receipts,
also run `node tests/host-v2-tui-panel.mjs <opencode binary>` and the same with
`--native`; for changes touching setup, the terminal part or the settings
path, also `node tests/host-v2-tui-setup.mjs <opencode binary>` and the same
with `--native`. They drive the real terminal UI in `tmux`, which they need.
CI runs the checks, the unit tests and every fixture run that CONTRIBUTING
lists, in jobs side by side; the one check that `main` requires
(`Ubuntu 22.04 / Node 22`) is the job of a pull request's run that waits for
all the others and passes only where each of them passed. A push's run names
that job apart: GitHub creates it last, and a merge tried between two checks
of that name is refused and turns auto-merge off. Put a new fixture run into
CONTRIBUTING and a job, and a new job into that job's `needs`
(`tests/release.test.mjs` holds both).
Installer tests must preserve unrelated files and private settings, reject
conflicts and test rollback and archival uninstall. Keep the manual-copy list
of `docs/INSTALLING.md` exact.

Fake-service fixtures and live Azure/model runs establish different claims;
record exact versions, environment and limitations in `docs/VALIDATION.md`. A
superseded validation page leaves `main` as it was written, and
`docs/VALIDATION_HISTORY.md` links it in the last commit that held it; never
rewrite an earlier result.

A release says each thing once. Its record in `docs/VALIDATION.md` says what
was run, on what and with which result, and what was not verified; the
changelog entry and the release notes say what changes for a person who uses
AZPR and link the place that says the rest; a rule's conditions stand in one
document, and the others link it. `docs/RELEASING.md` lists what a release
writes and about how long each piece is. Nothing is listed a second time for
being done: the roadmap holds what is planned, deferred and still to
validate; the steps of an OpenCode upgrade are `docs/UPGRADING_OPENCODE.md`,
which a release that moves the tested version runs again and links; and
VALIDATION's summary changes only where a claim does.
