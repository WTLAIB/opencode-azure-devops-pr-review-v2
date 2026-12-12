# Validation history

This archive preserves earlier validation records, failed experiments and retired
behavior, including the runtime and later presentation acceptances. Test counts, pending status,
permissions, settings, publication formats and instructions below apply to their
recorded revisions. They are not current setup or acceptance instructions.

Use [current validation](VALIDATION.md), [README](../README.md),
[project verification](VERIFICATION.md) and [commenting](COMMENTING.md) for the
maintained behavior. Later success does not rewrite an earlier failure, restore
publication authorization, or establish model accuracy for other PRs.

The page has two parts. The first, down to
[Host retries and stage inactivity](#host-retries-and-stage-inactivity-opencode-2022-debug-records),
holds what the current page carried until 2026-12-13: the acceptance of each
release from 0.5.11 back to 0.1.0, the comparisons of OpenCode releases up to
2.4.5, and the live runs and measurements of those versions, newest first,
as they were written there. Only links were changed, to name the page a
section is on now. It begins with two summaries that were carried elsewhere
until then, each in the words it had: the live runs that the current page's
summary listed, and the README's summary of 0.3.5 to 0.3.7 on ReviewBench.
The second part, from
[the archive as it stood before](#the-archive-as-it-stood-before-2026-12-13)
on, is older.

## Live runs by release, as the summary listed them through 0.6.1

Until 2026-12-13 the summary of the current page listed the live runs of the
releases in one paragraph, which grew with every release. The summary now
names the kinds of run and the latest one. The list is kept here in the
summary's words; it followed the sentences on the runs on OpenCode 2.1.4 and
2.1.2, which the summary still has.

On OpenCode 2.3.0 with AZPR 0.4.1, a gpt-6-luna review and its preview
completed on the 1-file and the 35-file PR, and with the 0.4.2 candidate
one more on the 35-file PR, with the terminal panel open. With AZPR 0.4.3,
a first setup in the dialogs against the live organization, and a
gpt-6-luna review and preview of the 1-file PR whose ten notices reached
the conversation's own model together with one prompt, in one request.
With AZPR 0.4.4, a gpt-6-luna review of the 1-file PR in the terminal UI,
whose preview was adjusted (one finding lowered to low) and then posted: a
summary and two inline comments, read back. With the 0.4.5 candidate, a
gpt-6-luna review of the 35-file PR stopped from the terminal panel, and a
second one to its preview. With the 0.4.6 candidate, 62 reviews of public
pull requests with three models, each followed by its comment preview,
against a local stand-in for Azure DevOps. With the 0.5.0 candidate, 24
reviews of ReviewBench's test set with two passes of GPT-6.1 Terra, against
the same kind of stand-in, after the
[development runs](VALIDATION.md#one-pipeline-passes-instead-of-roles-2026-11-22-and-23)
that the single pipeline rests on; with the release's review stages, the
same 24 pull requests with one to four passes of GPT-6.2 Sol, all 96
reviews COMPLETE. With the 0.5.2 candidate on OpenCode 2.4.2, a
gpt-6-luna review of each of the three test PRs and its preview, all
COMPLETE and nothing posted ([with a real model](#with-a-real-model-1)),
and the same with the 0.5.3 candidate, where the review without findings
started no preview ([with a real model](#with-a-real-model)). With the
0.5.6 candidate, a gpt-6-luna review of the 1-file PR whose preview was
posted after a push to the PR: the comments whose quoted lines had not
changed went to the lines those were on then, and the one whose line had
changed was left out
([0.5.6 acceptance](#056-release-candidate-acceptance-2026-12-01)). With
the 0.5.7 candidate, a gpt-6-luna review of the 35-file PR stopped from the
terminal panel and a second one to its preview, and a review of the 1-file
PR whose preview was adjusted in the panel and posted
([0.5.7 acceptance](#057-release-candidate-acceptance-2026-12-02)). With
the 0.5.8 candidate, a gpt-6-luna review of the 35-file PR stopped from the
panel and a second one to its preview, which was scrolled with the panel's
new scroll bar
([0.5.8 acceptance](#058-release-candidate-acceptance-2026-12-05)). With
the 0.5.9 candidate, a gpt-6-luna review of the 1-file PR whose preview
was posted: the Overview listed the summary first and the comments under
it in the order of its index
([0.5.9 acceptance](#059-release-candidate-acceptance-2026-12-05)). With
the 0.5.10 candidate, on an OpenCode service taken from 2.4.2 to 2.4.5 with
the release notes' commands, a gpt-6-luna review of the 1-file PR and its
preview, COMPLETE and nothing posted
([0.5.10 acceptance](#0510-release-candidate-acceptance-2026-12-06)). With
the 0.6.0 candidate, on a test PR made for it with a review that 0.5.11
had made and published there: two gpt-6-luna reviews with `--since`, each
after a push, the first one's comments posted and read back, and two
refusals without a session (nothing changed; a rewritten history)
([0.6.0 acceptance](VALIDATION.md#060-release-candidate-acceptance-2026-12-07)). With
the 0.6.1 candidate, on an OpenCode service taken from 2.4.5 to 2.5.1 with
the release notes' commands, a gpt-6-luna review of the test PR made for
0.6.0 and its preview, COMPLETE and nothing posted, and right after it a
`--since` refused without a session (nothing changed)
([0.6.1 acceptance](VALIDATION.md#061-release-candidate-acceptance-2026-12-13)).

## 0.3.5 to 0.3.7 on ReviewBench's test set, as the README summarized them

Until 2026-12-13 the README carried this summary under "Earlier releases on
ReviewBench". It is kept here in the README's words; the two records it cites
are on the [current page](VALIDATION.md).

Two releases of the earlier pipeline, with two reviewers and a verifier, were
checked on ReviewBench's test set, which was not used to write their changes:
recall stayed within the run-to-run variation, and agreement with the judge on
which findings deserve an inline comment rose from 70.0 (0.3.5) to 83.0
(0.3.7).

0.3.6 changed two reviewer instructions because of issues 0.3.5's run on
Martian's benchmark missed:
defects in code a pull request moves unchanged, and findings dropped because
the behavior might be intended. They were written after reading three of the
benchmark's expected issues, and in a local scoring run they raised its recall
by 2.5 points. To see whether they help only there, 0.3.5 and 0.3.6 also
reviewed the 25 pull requests of the
[ReviewBench](https://github.com/review-bench/ReviewBench) test set, which was
not used to write them, once each with `/pr-deep` and Claude Opus 5.5 at
medium effort. Both were scored with ReviewBench's own judging pipeline and
Claude Sonnet 5, the model that judges its leaderboard. We ran the pipeline
ourselves, so this is not a leaderboard result.

| ReviewBench test set | Issues found (recall) | Findings judged valid | High and medium found | Inline decisions (F1) |
| :--- | ---: | ---: | ---: | ---: |
| 0.3.5 | 35.5% | 95.6% | 55.3% | 70.0 |
| 0.3.6 | 39.5% | 96.5% | 55.3% | 65.5 |
| 0.3.7 | 37.5% | 97.4% | 54.7% | 83.0 |

For 0.3.6, none of the four measures fell by more than the run-to-run
variation allowed for in advance. The last one is agreement with the judge on
which findings deserve an inline comment; it fell because more findings the
judge rated medium or high were labeled low, 8 of them questions about intent,
which that release's rule rates low. Our local judge scored these runs and a pair with GPT-6.1
Sol. With Sol all four measures rose slightly; with Claude Opus 5.5 it rated
2.4 points fewer of 0.3.6's findings valid, more than allowed. The criteria,
both judges' results and the limits are in the
[validation record](VALIDATION.md#defects-in-moved-code-and-unknown-intent-2026-11-09).

0.3.7 changes how severity is set for that reason: a change that breaks what
worked before is at least medium, and the verifier sets each level without
seeing the reviewer's label. It reviewed the same pull requests once, with the
same setup, and was scored the same way. Agreement on inline comments rose
from 65.5 to 83.0: 27% of the findings the judge rated medium or high were
labeled low, against 51% for 0.3.6. Recall fell by 2.0 points and the high and
medium issues found by 0.6, both within the variation allowed for 0.3.6. The
runs and their limits are under
[severity from verified harm](VALIDATION.md#severity-from-verified-harm-2026-11-11-and-12).

## 0.5.11 after publication (2026-12-07)

- **The tag and the release.** The annotated tag `v0.5.11` points at the
  merge commit `8b942c2`, whose tree is the candidate `8e7711d` that passed
  the review. The GitHub Release carries the release notes, the source
  archive and `SHA256SUMS`; the downloaded archive matches its checksum, is
  byte-identical to the archive GitHub makes of the tag, and installed with
  the installer as the candidate's did. The CI of `main` and of the tag
  passed.
- **Published by the workflow.** Pushing the tag started the `Publish`
  workflow in the `AZPR` environment. It found the tag naming the package
  version and a commit on `main`, waited two minutes until a run of `ci.yml`
  that a push of that commit started had passed, ran `npm run check` and the
  938 tests, and published a clean export of the tag with npm 11.21.3
  through trusted publishing: no npm token was stored or used. The
  registry's integrity is the one the workflow's own pack of that export
  printed, and a pack of the tag's export on the maintainer's machine gave
  the same; the tarball downloaded from the registry has it too, its 35
  files are those of the tag's export (the files of 0.5.10), and `latest`
  names 0.5.11. Its provenance statement, also in the public transparency
  log, names this repository, `.github/workflows/publish.yml` at
  `refs/tags/v0.5.11`, the tag's commit, the workflow run and the package's
  SHA-512.
- **Installed from the registry and from the tag.** On OpenCode 2.4.5 the
  package passed the native smoke (129 model requests, 221 Azure DevOps
  calls), the panel (47, 73), the setup (0, 16) and the confirmed update of
  settings of 0.4.x (0, 7); installed from the Git tag, the same four with
  the same counts. Before the tag, the candidate's commit installed from
  GitHub passed the same four, its source archive installed with the
  installer (the runtime, the prompts and the license as in the archive, the
  settings kept byte for byte by `--replace`), and a clean export of it
  passed `npm ci`, `npm run check` and the 938 tests.
- **On one real machine.** The maintainer's machine went from
  `opencode-azure-devops-pr-review@0.5.10` to
  `opencode-azure-devops-pr-review@0.5.11` with the two plugin commands, its
  installed files those of the tag, without a restart of its OpenCode
  service. One `/pr-check` there, against Azure DevOps Services, was READY
  with every row `ok`, among them "OpenCode 2.4.5, the tested version" and
  "Running opencode-azure-devops-pr-review@0.5.11". No model ran and nothing
  was written to Azure DevOps.

## 0.5.11 release candidate acceptance (2026-12-07)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.5, with isolated OpenCode profiles and the fake model
and Azure DevOps services. 0.5.11 is one pull request on `d4cc218` (0.5.10).

0.5.11 changes no behaviour. A review records the files each of its passes
reviewed and, for each session whose answer stands and names unfinished
work, that answer's pass, session and files (`fileCoverage`); and the
mapping of a file's line ranges from one commit to another, which places
comments on a moved PR since 0.5.6, is a function of its own
(`rangeMapper`). No prompt changed (the hash test holds them), no setting is
new, and the package has the files of 0.5.10.

### Compared with 0.5.10

One scripted scenario was run twice on `d4cc218` and twice on the candidate,
with the unit tests' stand-ins for the host, the models and Azure DevOps: a
`/pr-review` of three files in two parts and two passes, in which one pass
leaves a file out of a part and names unfinished work (and gets its
follow-up turn), both passes report the same place in two files (two
duplicate checks, each merging a finding) and the rating runs; `/pr-comment`
for the preview; then, the PR's source having moved (a line added above one
quoted line, another quoted line changed), `/pr-comment --publish`, which
posts one comment on other lines than the preview shows and holds one back
as changed; and `/pr-comment --show`. Recorded for each run: every session
created and every prompt sent, every notice with its metadata (the report,
the receipts, what the panel is offered), every request to Azure DevOps with
its body, the threads created, and every file the run left (the debug
records with each stage's request, response and result, the comment data
and its page files, the attempt records, the saved review), but for the
copies of the prompt files that the test itself puts there.

The runs were compared as text, character for character: a prompt, a
notice, a request and a file as the characters they hold, the keys of a
recorded notice or call in their order, and the files by name. Before that,
what differs between two runs of one tree was replaced, and nothing else.
In one run that is the temporary directory (83 places), the IDs of the
three runs and of the review (197), the random suffixes of the debug and
data directories (73), times of day (89), the numbers under the nine keys
that hold a measured time (240; where such a key holds `null`, it stays),
the digest of the saved review's envelope (1), and the word a panel offer
carries (3). That word is a digest of the review's ID, the time its preview
was planned (none before a preview) and what a person excluded or rated
anew; it holds nothing of a preview's text. So replaced, two runs of
`d4cc218` are the same, and so are two runs of the candidate. A run of
`d4cc218` and a run of the candidate differ in one file, the saved review,
and the candidate's with `final.fileCoverage` taken out is the one
`d4cc218` wrote, character for character. (That last step parses the two
files; the serialization it uses first reproduced each of them as it was.)

The comparison was tried on a run changed in one place at a time. It
reports each of thirteen changes: the keys of a reviewer's request in
another order; in a stage's timing record a tool call recorded as failed,
another outcome of the response, a tool left unfinished, another tool, a
model round less, and a time where none was measured; a blank after a
prompt; two keys of a panel offer exchanged; one more query parameter in a
request to Azure DevOps; a publication row in another state; another digest
of a stored tool output; and a duration under another key. It reports none
of three changes to values it replaces. The first comparison made for this
release read JSON text as data and left out a stage's whole timing record,
and missed nine of the thirteen; what is stated here is the second
comparison's result, on four new runs.

What it does not show: this is one scenario with stand-ins. A path it does
not take (a failed pass, a split shard, a stopped run, automatic
publication, a review without findings, the terminal panel) rests on the
unit tests and the host fixtures alone, and a difference in a value that is
replaced, a duration say, would not be seen.

A review saved by the candidate was listed, previewed and posted by
`d4cc218`, whose own save of that review kept the record; a review saved by
`d4cc218` was listed, previewed and posted by the candidate.

### Offline

- `npm run check` passes, and `npm test` runs 938 tests (930 for 0.5.10),
  all passing. New: five tests of the range mapper (its direction; one read
  of a file per commit, also for ranges asked at the same moment, the
  earlier commit first and the later one only for a file that gave lines;
  why a file has no lines to map; lines compared as the bytes they hold; a
  read that failed for another reason rejects for every range of that file
  and is not made again); the order of the requests of a publication to a
  moved PR, for a comment for several places as planning assembles it and a
  comment of its own, a test that passes unchanged on `d4cc218`; and the
  coverage record, in two tests of the review itself (two passes with a
  failed session, an answer that is no review, an answer that left a file
  out and named unfinished work by a finding of its own; sessions made to
  finish in the reverse of their order, each held until the one after it
  has ended; the halves of a split shard, a path named twice, a path of
  another session and one that did not change; a pass without a usable
  answer, and one whose answers list a file as reviewed and are not usable)
  and in five tests of the runtime (after a follow-up turn that finished,
  one that stayed partial and one that gave no usable answer, and read back
  after a restart, where the records made in the shape of 0.4.x have none).
- Mutations: 71 changes to the new code and to the rules it now carries,
  each run against the unit tests. All 71 failed a test: 58 at once, three
  after a case was added for each (a mapper that takes blanks off the end
  of a line, one that ignores the case of letters, and a range accepted
  where its text occurs more often than before), and ten that were made
  after four tests were corrected (below). The tests as first written let
  four of those ten pass: an unusable answer's files counted for its pass
  or in its number, and the other places of a comment for several places
  not placed, told either way. Of the range mapping (28): the files kept by
  path or by commit alone, or not kept; the commits swapped, or one read
  twice; the later lines given first; text decoded instead of bytes, a byte
  order mark dropped; the reasons swapped or lost; both commits read at
  once; a failed read taken for a missing file, forgotten and made again;
  each half of the occurrence rule and the rule of consecutive lines
  dropped. Of the placement of comments (13): the commits or the reader's
  commit wrong, a mapper for every item or every range, another place
  allowed to move; the other places of a comment for several places not
  placed (told by its marker of lines, or by its findings) or placed before
  the comment's own lines; every item placed before the first is sent. Of
  the coverage record (30): another pass's files, their union or what all
  share; the passes or the entries in reverse or numbered from 0; the files
  in another order, or all of them; an entry with the files its answer
  listed, with the answer's own wording, for an answer without a gap, or
  for an answer that is no review; a file counted for a session that was
  not given it; an unusable answer's listed files counted for its pass or
  in its number, or its gaps recorded; an answer taken for usable without a
  list of findings; the sessions' outcomes, or the passes' files, in the
  order the sessions finished.
- The tests that were corrected: the sessions' reverse order rested on
  timers five milliseconds apart; the answer that is no review listed no
  file, so that counting an unusable answer's files went unnoticed; the
  order test's comment for several places was not one that planning
  assembles; and the records made in the shape of 0.4.x carried the new
  field. The 61 earlier mutations were run again on the corrected tests.

### On real hosts

The sixteen host fixture runs that CI makes passed on OpenCode 2.4.5 on a
copy of the candidate at version 0.5.11, with the counts of 0.5.10: smoke
fresh 123 model requests and 212 Azure DevOps calls, replacement 102 and
182, native 129 and 228; comment scale 36 and 125, with debug off 36 and
121; background summary 6 model requests, with debug off 12; output limit
13 and decline 13; the terminal panel 47 and 73 in both runs; setup none
and 16 in both runs, the update of 0.4.x settings none and 7 in both runs.
The copy held the code, the tests, the scripts and the package files that
are released: one digest of them before the runs, after them and at the
commit that records this. The documents changed after the runs. A first set
of the sixteen had passed on the same runtime code before the version
number changed.

### Reviews by a second model

The pull request was reviewed by a second model (GPT-6.2 Astra at its
highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone), after two reviews of the design summary of this
release and the next one before any code. The change assumes nothing new of
OpenCode or of Azure DevOps, so the materials were the candidate's measured
runs: the mutations, the comparison with 0.5.10 and the two directions of
going back.

The design reviews were about the next release's feature, a review of what
changed since an earlier review, and left this release's scope as proposed.
The first asked whether a review should also save the blob IDs that Azure
DevOps lists for its changed files; a check on Azure DevOps Services showed
that the list of an earlier iteration can be read again as it was, and the
second review agreed that nothing more need be saved.

Round 1, two independent reviews of the whole pull request at `f4306b5`:
neither found a fault in the runtime. 10 points once per cause, all in
tests and documents and all of which held; the reviewers named 7 to fix
before the release and I judged all 10, fixed in `8e7711d`. The comparison
with 0.5.10 claimed more than it compared: it read JSON text as data, so
that the order of keys and the spacing inside a prompt went unseen, and it
left out a stage's whole timing record. It was made again as text, on four
new runs, and tried on thirteen single changes
([Compared with 0.5.10](#compared-with-0510)). Four tests were weaker than
they read (Offline, above). And five statements said too much or too
little: what an entry of the coverage record is, what is new on disk, when
a publication reads a file and that one read can be several requests, what
the word of a panel offer is made of, and on which tree the sixteen host
runs had passed, which were made again on the tree at version 0.5.11. With
`src/` unchanged and only tests and documents to fix, the review passed at
`8e7711d` without another round.

### Not verified

No run with a real model: the record is made of the same answers as the two
numbers of a review's coverage, by the runtime alone, and nothing a model is
given changed. Nothing reads the record yet, so what a later version makes
of it is not part of this release.

## 0.5.10 after publication (2026-12-06)

- **The tag and the release.** The annotated tag `v0.5.10` points at the
  merge commit `9df4360`, whose tree is the candidate `8867361` that passed
  the review. The GitHub Release carries the release notes, the source
  archive and `SHA256SUMS`; the downloaded archive matches its checksum, is
  byte-identical to the archive GitHub makes of the tag, and installed with
  the installer as the candidate's did. The CI of `main` and of the tag
  passed.
- **Published by the workflow.** Pushing the tag started the `Publish`
  workflow in the `AZPR` environment. It found the tag naming the package
  version and a commit on `main`, waited two minutes until a run of `ci.yml`
  that a push of that commit started had passed (those of `main` and of the
  tag passed within a few seconds of each other), ran `npm run check` and the
  930 tests, and published a clean export of the tag with npm 11.21.3
  through trusted publishing: no npm token was stored or used. The
  registry's integrity is the one the workflow's own pack of that export
  printed, and a pack of the tag's export on the maintainer's machine gave
  the same; the tarball downloaded from the registry has it too, its 35
  files are those of the tag's export (the files of 0.5.9), and `latest`
  names 0.5.10. Its provenance statement, also in the public transparency
  log, names this repository, `.github/workflows/publish.yml` at
  `refs/tags/v0.5.10`, the tag's commit, the workflow run and the package's
  SHA-512.
- **Installed from the registry and from the tag.** On OpenCode 2.4.5 the
  package passed the native smoke (129 model requests, 221 Azure DevOps
  calls), the panel (47, 73), the setup (0, 16) and the confirmed update of
  settings of 0.4.x (0, 7); installed from the Git tag, the same four with
  the same counts. Before the tag, the candidate's commit installed from
  GitHub passed the same four, its source archive installed with the
  installer (the runtime, the prompts and the license as in the archive, the
  settings kept byte for byte by `--replace`), and a clean export of it
  passed `npm ci`, `npm run check` and the 930 tests.
- **On one real machine.** The maintainer's machine, which had gone to
  OpenCode 2.4.5 with the release notes' commands for the candidate's live
  run, went from the candidate's commit to
  `opencode-azure-devops-pr-review@0.5.10` with the two plugin commands, its
  installed files those of the tag, without a restart of its OpenCode
  service. One `/pr-check` there, against Azure DevOps Services, was READY
  with every row `ok`, among them "OpenCode 2.4.5, the tested version" and
  "Running opencode-azure-devops-pr-review@0.5.10". No model ran and nothing
  was written to Azure DevOps.

## 0.5.10 release candidate acceptance (2026-12-06)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.5 and 2.4.2 in disposable prefixes, with isolated
OpenCode profiles and the fake model and Azure DevOps services. 0.5.10 is
one pull request on `88512cd` (0.5.9).

0.5.10 moves the tested host to OpenCode 2.4.5 after the
[comparison with 2.4.2](#opencode-245-compared-with-242-2026-12-06). Its
runtime changes one rule: an errored step of a turn counts as a step the host
retried where it carries the host's retry mark (OpenCode 2.3.0 to 2.4.4), or
where AZPR's `context` hook saw that very failure marked (its message and the
time it failed, `retryEvidence`) while it prepared a request of the turn
after a retry that AZPR's `retry` hook allowed in that turn; each allowed
retry is used up by the request that follows it, and the stage record names
the messages so recorded (`retriedMarks`). The decline fixture holds the
forms of 2.4.5 and three more scenarios, and the comment-scale fixture holds
every row AZPR hands out to 2,000 characters. No prompt changed (the hash
test holds them), no setting is new, and the package has the files of 0.5.9.

### Before the change

Measured with 0.5.9 on 2.4.5 (see the comparison): 10 of the 16 host
fixture runs passed. The three smokes failed where OpenCode retried a step
whose stream broke, since 2.4.5 clears the mark AZPR asked for before AZPR
reads the turn: the pass was tried again in a new session. The comment-scale
runs failed at their control that the native read cuts a long line, and the
decline fixture at the forms of a declined step.

### Offline

- `npm run check` passes, and `npm test` runs 930 tests (926 for 0.5.9),
  all passing. New: an errored step without the host's mark counts
  only for the failure the turn recorded (its message and the time it
  failed) after a retry AZPR allowed in that turn, one or two such steps in
  a turn alike; it does not count where the host proposed no retry, where
  AZPR refused the retry the host proposed, where the host retried without
  asking the hook, where the retry was allowed in an earlier turn of the
  session (a correction turn), for a second errored step where one retry was
  allowed, or beside a retry before any output that left no errored step
  (the host keeps that step's message unfinished, and the attempt after it
  answers under the message's ID), whether the other step was retried
  without asking the hook or not at all; such a retry alone records nothing,
  and its answer stands without a new session; a mark that holds no whole
  number of attempts is no mark; a host that keeps the mark (before 2.4.5)
  needs no record, and a host of the earlier protocol (2.2.x) records none,
  also where it asked the retry hook; and a turn that a message the host
  found unfinished ends fails as interrupted.
- Mutations: 15 changes to the new rule, each run against the unit tests. 13
  failed a test (the record ignored; any record or as many records as steps
  taken for the step; a failure known by its message alone; evidence without
  a mark; the host's mark no longer enough; a record without the caller's
  consent; a record without an allowed retry, after a refused one, or with a
  retry not used up; a retry used up only by a request that recorded a
  failure; a record on a host of the earlier protocol; the record not passed
  on). Two cannot change a result: the latest message of the whole session
  instead of the turn's (an allowed retry needs a request of the turn before
  it, so the latest message is the turn's), and retries of the turn before
  kept into the next one (a turn's first request has no message of the turn
  to record).

### On real hosts

- **The tested host.** The 16 host fixture runs passed on OpenCode 2.4.5,
  with the counts of 0.5.9: smoke fresh 123 model requests and 212 Azure
  DevOps calls, replacement 102 and 182, native 129 and 228; comment scale
  36 and 125, with debug off 36 and 121; background summary 6 model
  requests, with debug off 12; output limit 13; the terminal panel 47 and 73
  in both runs; setup none and 16 in both runs, the update of 0.4.x settings
  none and 7 in both runs. The decline fixture, now of seven scenarios, made
  13 model requests. The smoke's positive control found image and video
  generation as Code Mode tools.
- **A retried step.** In each of the three smokes on 2.4.5, OpenCode retried
  the quick reviewer's step whose stream broke off, in the same session. The
  stage record names exactly that step's message among the failures AZPR saw
  marked (`retriedMarks`), OpenCode had cleared the mark by the time the
  fixture read the session, and the review was COMPLETE with `step-retries=1`
  and no new session. On 2.4.2 (below) the step kept its mark, and the record
  named the same message.
- **A declined shell request and a person's stop.** The decline fixture's
  seven scenarios passed on 2.4.5. A shell request declined without a message
  ends the turn at the declined step (the step's error, then the marker of a
  person's stop), and the pass fails as interrupted and is not tried again:
  also where the notice of a background command waited, for which OpenCode
  then started no execution, and where an error of the step came first. A
  request declined with a message reaches the model, and the review is
  COMPLETE. After a person's stop while such a notice waited (`stop`), and
  after the provider refused a request while it waited (`failed`), OpenCode
  started another execution for the notice, and AZPR's turn check refused its
  request before anything was sent; a notice that came after the run
  (`late`) woke the session, and its request was refused, no command being
  under way. In `stop` the turn check refused, in this run as in each of 25
  runs of that scenario on 2.4.5 while the change was made; the fixture also
  accepts a refusal by the authorization, which the host's order allows
  where AZPR's wait for the session ends first. With the turn check taken out
  of a copy (a request allowed while the command waits for the session,
  whatever its messages say), the fixture failed at `stop`: the execution
  OpenCode started for the notice reached the model and ended successfully.
- **What private sessions are sent.** The three smokes of the candidate ran
  on 2.4.5 in a copy that records every request body, placed as 0.5.9's runs
  on 2.4.2 of the comparison were. Compared request by request and whole, as
  in the [comparison](#opencode-245-compared-with-242-2026-12-06), the 121,
  100 and 127 requests of private sessions are identical to 0.5.9's on 2.4.2,
  and to the candidate's own on 2.4.2. The ordinary conversation's requests
  differ in the line of OpenCode's Code Mode catalog only. The comparison's
  check on changed copies, made of the candidate's run on 2.4.5, gave the
  comparison's results: each change reported as a difference of its group,
  a copy that only orders keys otherwise equal, one that names a
  placeholder refused.
- **The controls.** The 9 controls of 0.5.1 failed on 2.4.5 against the
  candidate, each at the step it is for, as in the comparison.
- **Another OpenCode.** The candidate ran on OpenCode 2.4.2, with the
  constant naming 2.4.2 and the smoke's check of the cleared mark turned into
  one that the mark is kept (one retried step, with its attempt). 13 of the
  16 runs passed, with the counts above. The comment-scale runs failed at
  their control that the native read returns a line of 2,001 characters
  whole (2.4.2 cuts it), after AZPR's rows had come back whole, and the
  decline fixture at the form of 2.4.5's declined step (2.4.2 leaves no
  marker after it). The same three fixtures of 0.5.9, which hold 2.4.2's
  forms, passed against the candidate on 2.4.2: comment scale 36 and 125,
  with debug off 36 and 121, and the decline fixture's four scenarios with 7
  model requests.
- **The upgrade's copy of OpenCode's data.** The release notes' commands, as
  they are written there, ran with `bash` and with `dash` in a sandbox: a
  home directory of its own (every XDG directory under it, so the managed
  service's registration and configuration too), the managed service on a
  port of its own, the real OpenCode 2.4.2 and 2.4.5, and an `npm` that only
  switched which of them `opencode` ran (or, to stand for an npm that
  installs into another place, switched nothing). A 2.4.2 profile with a
  session and a stored file went up: the backup (a directory of mode 700)
  held the database (in its `db` directory, mode 700) and the `blobs`
  directory, and 2.4.5 kept the session, gave the file a name made of its
  content and removed the earlier name. `opencode --version` of either
  release, which the commands run after each install, left the database
  byte for byte as it was. Going back moved the database of the time since
  the upgrade into a directory of its own (mode 700), and 2.4.2 started with
  its session and served the file again. Without the lines for `blobs`,
  2.4.2 answered 404 for that file; a profile without that directory went up
  and back. Where `blobs` was a link to a directory elsewhere, the backup
  held that directory, 2.4.5 renamed the file there, and going back put
  aside a link to that place and put the backup's directory in its place,
  from which 2.4.2 served the file; a backup made with `cp -pR` (no `-H`)
  held the link alone, and 2.4.2 answered 404 after going back. A link of a
  relative target was put aside as a link to the same place, through which
  the renamed file was found; moved as it was, as the commands of the
  candidate before the second review (1daeb34) did, it named nothing. With
  `OPENCODE_DB` naming a database in another directory, the backup held that
  database (by its own name), the service that the commands started used it
  on 2.4.5, going back restored it, and a database at the default place kept
  its bytes throughout. With `OPENCODE_DB` in the service's own settings and
  the same value set in the shell, the same held for the service's database;
  without it in the shell, the backup held the database at the default place
  while the service ran 2.4.5 on its own. A database named `blobs` was kept
  apart from that directory (the commands of 1daeb34 failed to copy the
  directory beside it, before the install). With `OPENCODE_DB` a link,
  SQLite kept its two files beside the file the link names and none beside
  the link; with those files left as a process that did not close them
  leaves them (a session in the WAL alone), the backup held all three, going
  back restored that session, and the link stayed a link (the commands of
  1daeb34 lost the session and put a file in the link's place). Where npm
  installed somewhere else, the upgrade made its backup and ended at the
  check after the install, still on 2.4.2 with the service stopped, and the
  go-back ended there with nothing moved (that of 1daeb34 reported a return
  to 2.4.2 while the service it started ran 2.4.5). With colours forced
  (`FORCE_COLOR=1`), `opencode --version` of either release styled its
  answer also into a pipe, and the commands, which ask with `NO_COLOR=1`,
  went up and back; those of the candidate before the third review (3d293cd)
  ended at their check after each install, and going back so left 2.4.2
  installed on the database of 2.4.5, where 2.4.2, started, answered 404 for
  the file. A database kept inside the `blobs` directory went up and back
  (2.4.5 left that file where it was); going back as 3d293cd did, copying
  the database before the directory, failed at that copy with both put
  aside. Without a database the
  upgrade made no backup and stopped and installed nothing (OpenCode, asked
  for its paths, made its empty directories and its log, as any of its
  commands does); without the backup, going back moved nothing and the
  service still answered. A failed install, and a copy that failed (before
  the install), left the service stopped, and `opencode service start`
  brought 2.4.2 back with its sessions. No process of the sandbox was
  left.

### Live, on Azure DevOps Services

- **A review and its preview on OpenCode 2.4.5.** The maintainer's OpenCode
  service went from 2.4.2 to 2.4.5 with the release notes' upgrade commands
  as written there (with `sudo` before `npm`): they backed up its database
  (171 MB; the profile has no `blobs` directory), installed 2.4.5, checked
  it and started the service on it. The candidate `8867361`, installed
  through the plugin manager from GitHub (its files those of the
  candidate), ran there with `gpt-6-luna` for every stage on the 1-file test
  PR: `/pr-check` was READY, a review with two reviewers COMPLETE in 50
  seconds (three findings, all medium after the rating; the file reviewed in
  every pass), and its automatic preview a summary whose index lists F-1,
  F-3 and F-5, with inline comments for F-3 and F-5 (F-1 skipped as already
  discussed on the PR). Nothing was posted. The stages' records show every
  model request as its turn's (12, none refused), the instructions part told
  apart, and no step retried.

### Reviews by a second model

The pull request was reviewed by a second model (GPT-6.2 Astra at its
highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone), after a review of the design summary before any
code. Its materials were the sources of OpenCode 2.4.2 and 2.4.5 (with the
`core`, `cli` and `tui` packages of 2.4.3 and 2.4.4 for the dates of
changes), the OpenTUI packages those tags pin, and the candidate's measured
runs: the host fixtures on 2.4.5 and on a copy pinned to 2.4.2, the
comparison of the private requests, the mutations and the sandbox of the
release notes' commands.

The design review named 3 points to fix and 4 to add, all of which held and
changed the design summary before code. The record of allowed retries
counted the errored steps that a turn's allowed retries could explain, so a
retry before any output, which leaves no errored step, could stand for
another step's error: it now names the failure that the next request still
sees marked, and each allowed retry is used up by the request that follows
it. The decline fixture's stop scenario takes either of the two orders in
which the host can end a stop and start a wake, and a new scenario
(`failed`) holds the refusal of a request outside the turn where the host's
order is fixed. The comparison of the private requests went back to the
whole-request comparison of 0.5.2, with the mutations it must catch. The
others: the wording of the rows' guarantee, the conditions of the host
features the documents name, three controls of the sandbox, and facts of
2.4.5 that a unit test or a dated statement now holds.

Round 1, two independent reviews of the whole pull request at `a917860`: 16
points once per cause, all of which held, fixed in `1daeb34`: two of the
release notes' backup commands (a database that `OPENCODE_DB` or the
service's environment moves; a `blobs` directory that is a link), the
record of allowed retries on hosts of the continuation protocol (a
diagnostic field only), two waits of the fixtures, and statements that said
too much: that 2.4.5 always gives an unfinished message the interrupt's
error, that a decline always withdraws the session's wakes, that Code
Mode's agents can run AZPR's private ones, that only shell may wait for an
approval, the default model's order, the reach of instruction files, where
a managed `tool.use` deny applies, and the cost a request records.

Round 2, one full review of the whole pull request at `1daeb34`: 11 points,
all of which held; the reviewer named 7 must-fix and I judged the same 7,
fixed in `3d293cd`. Five were in the release notes' commands: a database
that is a link (SQLite keeps its two files beside the file the link names),
an npm that installs into another prefix than the one `opencode` comes from
(each install is now checked with `opencode --version` before anything is
moved), a service with a database of its own, a `blobs` link of a relative
target, and a database named `blobs`. The other two were statements: what
a managed `experimental.tool.auto` deny makes wait in a private session,
and which unfinished message ends an execution. Three smaller points were
fixed in passing (the decline fixture's late notice is proved still held
back when the receipt arrives, a decline after a failed stream is dated
apart, the smoke compares the retry's attempt number); one waits: AZPR's
cleanup could interrupt the decline fixture's stop scenario, which 25 runs
never showed.

Round 3, the corrections: the reviewer found them sound and reported 6
points, all in the release notes' commands and their text, all of which
held; it named 5 must-fix and I judged 3, fixed in `8867361`. The paragraph
on a service with an environment of its own came after the first command
block and said to set the values, where an assignment alone does not reach
`opencode`: it now comes first and says to export them. With `FORCE_COLOR`
set, `opencode --version` styles its answer also into a pipe, so the check
refused the right version, and going back then left 2.4.2 on the database
of 2.4.5: the check now asks with `NO_COLOR=1`. And what a failed step
leaves is now said for the steps before the service starts: a start that
fails may leave a database that 2.4.5 has begun to change, so the commands
are not run again. Two more were cheap and fixed too: the commands are run
only where that npm installed the `opencode` the shell runs, and going back
restores `blobs` before the database, for a database kept inside that
directory. One is left as it is: a `blobs` link whose target's last name
ends in a line break. With `src/` unchanged and only documents to fix, the
review passed at `8867361` without another round.

### Not verified

- A real Claude Code program, a provider's content filter and a refused
  thinking signature, managed policies, phone notifications, OpenCode's
  experiments (`codemode_agents`, `home_memory`, `machines`, `mcp_skills`,
  `compaction_jobs`), the desktop app and its links to a session, macOS and
  Windows.
- On a real machine, the upgrade commands with a `blobs` directory, a link
  or a database of the service's own, and the commands that go back: those
  ran in the sandbox only.

## OpenCode 2.4.5 compared with 2.4.2 (2026-12-06)

The baseline is OpenCode 2.4.2, the tested host of 0.5.2 to 0.5.9 and the
last version studied ([OpenCode 2.4.2 compared with 2.4.1](#opencode-242-compared-with-241-2026-11-27)).
The study covers every release since: 2.4.3 (published on 2026-11-29, tag
`v2.4.3`, commit `4e517ca49`), 2.4.4 (2026-12-03, `5b84793fa`) and 2.4.5
(2026-12-04, `891bb1ba2`), 643 commits after `v2.4.2`.

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a. OpenCode CLI 2.4.2, 2.4.3, 2.4.4 and 2.4.5 were installed from npm into
disposable prefixes; all four binaries embed Bun 1.4.4 (`BUN_BE_BUN=1
opencode --version`), and OpenTUI moves from 0.9.9 (2.4.2 and 2.4.3) to
0.9.12 (2.4.4) and 0.9.13 (2.4.5). Every run used isolated profiles and the
fake model and Azure DevOps services; no real model or Azure request was
made. The upstream source of the four tags was read for each host behaviour
AZPR relies on: every fact in `src/host.mjs`, the hooks of `runtime.mjs` and
the calls of `session.mjs`; the release notes of the three releases were read
against it, and a change is dated by the first tag whose source has it. The
study ran AZPR 0.5.9 (`88512cd`) on 2.4.2 and, in a copy whose
`TESTED_HOST_VERSION` names 2.4.5, on 2.4.5, and then a first form of the
candidate (its count of retried steps and its read control) on 2.4.5; the
smokes of 0.5.9 on 2.4.2 and of that first form on 2.4.5 recorded every
request body. Each row says on which versions it was measured; "source"
means read in OpenCode's code and not run. What 0.5.10 itself was run on is
in [its acceptance](#0510-release-candidate-acceptance-2026-12-06).

| Check | Observed |
| --- | --- |
| The fixtures of 0.5.9 | 16 of 16 on 2.4.2, with the counts of 0.5.9. On 2.4.5, 10 of 16: the three smokes stopped at their step for a broken stream that OpenCode retried, the comment-scale fixture (in both runs) at its control that the native read cuts a line of 2,001 characters, and the decline fixture at the forms of a declined step (the next rows). The other ten passed with the counts they have on 2.4.2. |
| A step that OpenCode retried | OpenCode 2.3.0 and later retry a step whose stream broke in the same execution and mark the errored message with `retry`; AZPR accepts an errored step of a turn only as such a retry. Through 2.4.4 the mark stays on that message (source: the code that sets and keeps it is the same in 2.4.2, 2.4.3 and 2.4.4). From 2.4.5 the host clears it when the retried step starts under a new message ID, and again at the execution's idle marker (upstream PR 68113; source). Measured on 2.4.5 with 0.5.9: the errored message had no mark when AZPR read the turn, the turn was refused, and the pass was tried again in a new session (`failure=transient`). AZPR's `context` hook runs while the host prepares the retried step's request, before that step starts (source), and the candidate found the mark there: in the three smokes on 2.4.5 the request of the retried attempt saw that very message marked, and OpenCode had cleared the mark by the time the fixture read the session (see the acceptance). |
| Whole lines from the native read | Through 2.4.2 the native read cuts a line at 2,000 characters and says so only inside the line. From 2.4.3 it returns a line whole where the line fits a page of 50 KiB (counted in bytes); a page that starts on a longer line carries an excerpt of it (upstream PR 66927; source). Measured on 2.4.5: lines of 2,000 and 2,001 characters came back whole. AZPR's rows stay within 2,000 characters, which every host returns whole. |
| A declined shell request | Through 2.4.4 a step that a person ended by declining one of its tool calls without a message is recorded as a shutdown: it leaves no idle marker, and where something woke the session meanwhile (the notice of a background command) the host starts another execution at once, whose request AZPR refuses. From 2.4.5 the decline ends the execution as a person's stop does (upstream PR 68079; source): the step keeps its form (the error of type `aborted`, or another that came first in that step, and the decline text on the call), the marker of a person's stop follows it, and the wakes the session had then are withdrawn, so a notice that waited stays in the session's inbox and starts nothing. Where the step's response had failed first, the execution ends as that failure instead (the step's message keeps that error, the declined call its decline) and nothing is withdrawn, on 2.4.2 to 2.4.4 as on 2.4.5: their step runner returns a failed stream before it looks at a decline (source; not run). Measured with a research copy of the decline fixture: the earlier forms on 2.4.2 and 2.4.4, the new ones on 2.4.5, and on all three the outcome of 0.5.9 (the pass FAILED as interrupted, `failure=permanent`, and no request reached the model after the decline). A decline with a message is unchanged: the model receives the message, and the pass is COMPLETE. |
| A person's stop while a notice waits | The route that 2.4.5's terminal UI calls on Esc (`interrupt` with `resume`) ends the step and then wakes the session for what waits in its inbox. Measured with the same copy, after the reviewer's background command had ended: the host started an execution for the command's notice before AZPR's wait for the session ended, and AZPR's turn check refused its request (`refusedOutsideTurn` 1), in 1 run each on 2.4.2 and 2.4.4 and in 20 of 20 on 2.4.5 (5 alone, 15 three at a time). Where the wait ends before the host wakes the session, AZPR's authorization refuses that request instead (source). No request reached the model after the stop. Since a decline no longer reaches the turn check on 2.4.5, this is now the decline fixture's route to it; see the acceptance. |
| Unfinished assistant messages | From 2.4.5 the host settles an assistant message that it finds unfinished: at the start of every execution (one that a process left when it ended), with the error of type `aborted` that it gives an interrupted step, and at every idle marker the current one, with the execution's error where the execution failed and with that `aborted` error otherwise (source). Through 2.4.4 the start of an execution settled only the tool calls of such a message, and the marker settled nothing. AZPR takes such a message that carries the `aborted` error for the end of its execution, as it takes a step the host interrupted, so a turn that it ends fails as interrupted (a unit test holds it); one that carries a failed execution's error ends nothing of its own, and the failed marker after it ends the execution and decides the turn's outcome, as before (a unit test holds that too). The restart fixture, which kills the host while a reviewer's execution is under way, recorded the same messages on 2.4.2 and 2.4.5. |
| Model requests | The bodies of every request of the three smokes (123, 102 and 129 on each host) were compared request by request and whole, with the tool and the normalisation of the [comparison of 2.4.2 with 2.4.1](#opencode-242-compared-with-241-2026-11-27), restored from that study. The 121, 100 and 127 requests of private sessions are identical on both. The ordinary conversation's two requests differ only in a line of OpenCode's Code Mode catalog ("automation (5 tools, 1 shown)" is "none shown" on 2.4.5, upstream PR 68086). On changed copies of a recorded run of 2.4.5, the tool reported a difference of the right group for each of a tool offer dropped from a request or moved to another, tool results or first answers exchanged between requests, a result's call field renamed, two results that answer each other's call, and lines put right before the run's path; a copy that only orders keys otherwise compared equal, and one in which a result names a placeholder as its call was refused. |
| The controls of 0.5.1 | Each of the 9 controls takes one rule out of a copy of the candidate's first form and runs the fixture step it is for. On 2.4.5 each failed at that step: with the system parts left as they were, or the host's form no longer recognised, the step for the configured instruction file; with what the host wrote left in the requests, the nested file; without the refusal of one of AZPR's commands sent as a prompt, that prompt, also before a first setup; without the limit's type, the usage limit (the provider was asked again); without the reading of the session's messages, the step for the session's own word; with a made-up release taken for a click again, the panel's step; and with rows of 2,900 characters, the check that 0.5.10 adds that every row handed out is within 2,000 characters (it found one of 2,870), since 2.4.5 no longer cuts the line. |
| The probes of 0.5.1 | `n1`, `ca`, `upd`, `shell` and `turn-end` on 2.4.2 and 2.4.5, and `a5`, `goback` and `shell ask` on 2.4.5 against the records of the 2.4.2 study: the same stage results, and the same requests accepted and refused. Three differences, none of which changes what AZPR does: the result and the notice of a shell command without output say "(no output, exit code 0)" where 2.4.2 says "(no output)"; the Code Mode part of the ordinary conversation is shorter (above) and still exactly its sources joined; and where the `turn-end` probe lets a background command end 3 ms before the model's last answer (`edge:-3`), the command's notice came before the idle marker on 2.4.2 and after it on 2.4.5, in one run each, with the stage COMPLETE on both. |
| The terminal UI's commands | Through 2.4.2 the full-screen terminal UI ignores the announcement of commands that changed after a plugin was loaded, which comes without a location, so AZPR's terminal part reads the commands again on the RPC event `loaded`. From 2.4.3 the client reads its catalogs again on such an announcement, for every location it holds (upstream PR 66813; source). Measured with the setup fixture in a copy whose terminal part does not read the commands again: it passed on 2.4.3 and 2.4.5 and failed on 2.4.2 ("The TUI did not suggest /pr-check."). AZPR keeps the event for 2.3.0 to 2.4.2. |
| Instruction files | From 2.4.4 the host loads an instruction file beside a file a native read read only where the instruction file is at most 512 KiB, and also after a read on a paired machine (through 2.4.3 never): there from the directories above the read file up to that machine's home directory where the file is in it, and otherwise up to the root (source). On its own machine a read anywhere in the project's worktree loads them, from the directories between the read file and one that holds the location's directory (source). The message it leaves, and what AZPR takes out of a request, are unchanged (`n1` probe, `hide` control). A new instruction source exists only with the `codemode_agents` experiment (2.4.3); it is none of the sources AZPR keeps, so it stays out of private requests (source). |
| Requests the host repeats | From 2.4.4 a response that a provider's content filter ended passes the retry hooks like a failure (upstream PR 67757; source), so the host can retry it under AZPR's grant. From 2.4.5 a request that an Anthropic-compatible endpoint refused for a missing thinking signature is prepared once more under the same message, without the retry hook and without an errored step (upstream PR 68182; source): AZPR's `context` hook sees it as another request of the turn. Neither was run; the fake model produces neither. |
| Managed policies | A managed `tool.use` deny decides on permission requests, which OpenCode's own tools make and AZPR's tools do not: from 2.4.4 it refuses such a request before a plugin's permission hook is asked, and through 2.4.3 it is a permission hook of its own (source). From 2.4.4 a managed `experimental.tool.auto` deny turns a request that the hooks did not refuse into a question for a person, after the hooks (upstream PR 67687; source). A private session's question waits for someone to answer it in that session, or for the stage's inactivity watchdog. Not run. |
| Phone notifications | From 2.4.3 the notice of a run that ended carries the last 500 characters (Unicode code points) of the session's last answer, sealed for the phone, and leaves it out where the notice would be too large (upstream PR 66451; source). 2.4.4 adds a hook through which a server plugin sees each notice before it is sent and can skip it (`experimental.push`), and relays that a program embedding OpenCode names; from 2.4.5 a phone can be registered with any `https` relay whose address holds no credentials. A level set for one session, on the phone or on the server, decides before the phone's default, and a pause of the server stops every notice (source, 2.4.5). AZPR's private sessions are top-level sessions, so a notice can carry a reviewer's or a planner's answer; AZPR uses no part of this interface. Not run. |
| The default model | From 2.4.5 a session without a model of its own gets its agent's, then the model its own last answer used, then the configured default where that model is enabled, and otherwise the model of the most recently updated top-level session that is not archived and has one, in any project, where that model is enabled (upstream PR 68099; source). AZPR creates each of its sessions with the model of its stage, so during a review, and afterwards through the session that keeps its report, that can be a private session's. Not run. |
| Plugin interface | The hooks, events, session methods and message types AZPR uses are unchanged; the plugin package gained a `push` hook and a response that a `session.http.request` hook can give (2.4.4) and a `form` session domain (2.4.5), and from 2.4.3 the host carries out a plugin's `session.update` with `archived`, which 2.4.2 ignored (source). From 2.4.3 a tool can call another tool through `context.tool.call`; AZPR's tools check the grant, the role and the turn themselves. A new native tool, `cancel` (2.4.5), is not among the private roles' tools (source; the request comparison). |
| Experimental flags | From 2.4.3 the `codemode_agents` experiment lets Code Mode's `agent()` start any agent that is not a primary one (source); AZPR's admission refuses a session that runs one of its private agents without a command's grant (not run). From 2.4.4 `home_memory` reads the recent top-level sessions of every directory (through 2.4.3 only those of the home directory), AZPR's private sessions among them (source; not run). |
| Token counts | From 2.4.4, where a provider reports the size of a request's context, the host records the prompt's counts sized to that context; output and reasoning stay as billed, and the cost is the one the provider reports with the response where it reports one, and is otherwise computed from the billed counts (upstream PR 67833; source). AZPR's stage records take the counts the host records. |
| Startup prompt and command palette | From 2.4.5 `-p` is the short form of `--prompt` (upstream PR 68021; source); AZPR refuses one of its commands that arrives as a prompt whichever flag sent it (`early` and `stray` controls). From 2.4.4 the terminal UI's command palette opens a session by its ID (upstream PR 67779; source). |
| Terminal UI | OpenTUI's JavaScript for the mouse, the scroll box and its bar, selection and the keyboard is byte for byte the same from 0.9.9 to 0.9.13; 0.9.12 changes the console overlay and how a Markdown block shows its descendants again, and 0.9.13 only native code (source of the npm packages; the native part was not read). The panel and setup fixtures passed on 2.4.5 with the counts of 0.5.9, among the ten above, and the `click` control failed at its step. |
| Database | Six migrations are added: one in 2.4.3, four in 2.4.4 and one in 2.4.5 (64 on 2.4.2, 70 on 2.4.5; source). 2.4.4's move the files of OpenCode's blob store to names by their hash and delete the old names, which 2.4.2 reads. Going back from 2.4.5 to 2.4.2 therefore needs the database and the blob store as they were before the upgrade; the release notes copy both first (run in a sandbox, see the acceptance). |

Host behaviour that the candidate dates "OpenCode A to the tested version"
was checked on 2.4.5 as follows ("fixture", "control" and "probe" are the
runs above and those of the acceptance; "source" the reading of the tags);
a behaviour that ended in this range is dated with both ends:

| Behaviour | Checked on 2.4.5 by |
| --- | --- |
| A request's instruction part, built from sources kept as `{ key, text }` and joined with a blank line; what the host adds for a conversation's place to every request | `ca` probe; `parts` and `form` controls; the request comparison |
| The message the host leaves after a native read beside an instruction file, and the files its metadata names | `n1` probe; `hide` control; source for the limits of 2.4.4 |
| The host's update of an instruction source, a `system` message | `upd` probe |
| The prompt among the session's messages with its nonce, from the execution that takes it; one idle marker per execution, and none for the host's own shutdown | `turn-end` probe; `look` control; the restart fixture; source for the shutdown |
| A step the host ended by an interrupt: the error of type `aborted`, or the decline text on the call a person declined; through 2.4.4 such a step alone carries that type, from 2.4.5 also a message the host found unfinished; through 2.4.4 a decline is recorded as a shutdown, from 2.4.5 as a person's stop | the decline fixture (its first four scenarios); the decline probe on 2.4.4; source for the unfinished message |
| The executions the host starts by itself after a turn for a notice that a person's stop or a failure of the turn left waiting, and for one that came after the run | the decline fixture (`stop`, `failed`, `late`) |
| The notice that a background command ended, with the shell's ID and state | `shell` probe |
| A session's messages in a request: every user message with the ID of the stored one | source; `hide` control, for the ID of a load |
| The retry mark: kept through 2.4.4, cleared from 2.4.5 once the retried step starts | the smoke's step for a broken stream on 2.4.5, and on 2.4.2 with the candidate; source for 2.4.3 and 2.4.4 |
| The finish of a step whose response reached the output limit, and the error on the marker of an execution ended for it | the output-limit fixture |
| The native read returns at most 2,000 characters of a line through 2.4.2, and from 2.4.3 a line whole where it fits a page | the comment-scale fixture; `rows` control; source for 2.4.3 |
| Compaction in a turn once the context reaches the window less the larger of 15 % of it and, for a window of at least 32,000 tokens, 16,000 tokens, where no buffer is configured | source (the code was reorganised; no threshold changed); the comment-scale and background-summary fixtures |
| A command that throws answers `CommandExecutionError`, which the protocol sends with HTTP 500 | the smoke's step for a mode without models; source for the status |
| Commands that change after loading are announced without their location; the full-screen terminal UI ignores that through 2.4.2 | source (the server half is unchanged); the setup fixture; the setup fixture without the reload on 2.4.2, 2.4.3 and 2.4.5 |
| A startup prompt can reach a conversation as an ordinary prompt (`opencode --prompt`, from 2.4.5 also `-p`) | `early` and `stray` controls; source for `-p` |
| The plugin list names a second AZPR entry as a duplicate plugin ID | the native smoke's duplicate-entry step |
| Answer text and reasoning are published as delta events, what is pending every 100 ms and when a part ends | source (the file was renamed; the batching is unchanged); the smoke's inactivity step |
| Bun 1.4.4 | the four binaries (`BUN_BE_BUN=1 opencode --version`); the smoke's proxy and CA steps |
| The error of `session.get` and `session.remove` for a missing session | source |
| A conversation nobody named has no stored title | the smoke's naming step; source for the labels |
| An agent's default `external_directory` permission is `allow` | source |
| Image and video generation as Code Mode tools | the smoke's positive control |
| What the managed service does at boot in a session whose execution a killed process left under way | the restart fixture, as the service and as `opencode serve` |
| What the Claude Code provider's own `context` hook leaves in its instructions option before any plugin's hook runs | `ca` probe, with a stand-in for the Claude Code program (the option held exactly the place's sources joined, and AZPR emptied it); source: 2.4.5 hands provider options on under another name that is mapped back before the provider reads them (upstream PR 68322) |

## 0.5.9 after publication (2026-12-05)

- **The tag and the release.** The annotated tag `v0.5.9` points at the merge
  commit `ef37f5c`, whose tree is the candidate `18d67c7` that passed the
  review. The GitHub Release carries the release notes, the source archive
  and `SHA256SUMS`; the downloaded archive matches its checksum, is
  byte-identical to the archive GitHub makes of the tag, and installed with
  the installer as the candidate's did. The CI of `main` and of the tag
  passed.
- **Published by the workflow.** Pushing the tag started the `Publish`
  workflow in the `AZPR` environment. It found the tag naming the package
  version and a commit on `main`, waited ten and a half minutes until a run
  of `ci.yml` that a push of that commit started had passed (the tag's own,
  which finished first; the one of `main` passed too), ran `npm run check`
  and the 926 tests, and published a clean export of the tag with npm
  11.21.3 through trusted publishing: no npm token was stored or used. The
  registry's integrity is the one the workflow's own pack of that export
  printed, and a pack of the tag's export on the maintainer's machine gave
  the same; the tarball downloaded from the registry has it too, its 35
  files are those of the tag's export (the files of 0.5.8), and `latest`
  names 0.5.9. Its provenance statement, also in the public transparency
  log, names this repository, `.github/workflows/publish.yml` at
  `refs/tags/v0.5.9`, the tag's commit, the workflow run and the package's
  SHA-512.
- **Installed from the registry and from the tag.** The package passed the
  native smoke (129 model requests, 221 Azure DevOps calls), the panel (47,
  73), the setup (0, 16) and the confirmed update of settings of 0.4.x (0,
  7); installed from the Git tag, the same four with the same counts. Before
  the tag, the candidate's commit installed from GitHub passed the same
  four, its source archive installed with the installer (the runtime, the
  prompts and the license as in the archive, the settings kept byte for byte
  by `--replace`), and a clean export of it passed `npm ci`, `npm run check`
  and the 926 tests.
- **On one real machine.** The maintainer's machine, back on
  `opencode-azure-devops-pr-review@0.5.8` after the candidate's live
  publication, went to `@0.5.9` with the two plugin commands, its installed
  files those of the tag, without a restart of its OpenCode service. One
  `/pr-check` there, against Azure DevOps Services, was READY with every row
  `ok`, among them "OpenCode 2.4.2, the tested version" and "Running
  opencode-azure-devops-pr-review@0.5.9". No model ran and nothing was
  written to Azure DevOps.

## 0.5.9 release candidate acceptance (2026-12-05)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.2, with isolated OpenCode profiles and the fake model
and Azure DevOps services, and the maintainer's OpenCode 2.4.2 service, Azure
DevOps Services and `openai/gpt-6-luna` for the one live publication. 0.5.9
is one pull request on `85d18ed` (0.5.8 and one pull request that changed
only documents).

0.5.9 changes only the order in which a publication sends its items: the
inline comments first, in the reverse of the order in which the summary's
index lists their findings, and the summary last, since the Azure DevOps web
UI lists a pull request's newest thread first. The rows are those the summary
was rendered with (`summaryRows`), the whole index's also where only some
items are sent; a comment with no row, and every comment of a plan without a
summary, goes first. What needs no request (an item whose marker is on the
PR, one an earlier attempt created, one whose earlier attempt is still
settling) is recorded in the plan's order and saved before anything is read
or sent. A marker found on the PR is the thread's whose opening comment
holds it; a reply that quotes it counts only where no opening comment does.
The progress notice counts the items posted. The plan, its markers, the
preview, each request's body and the receipts' order are those of 0.5.8; no
prompt changed (the hash test holds them), no setting is new, and the package
has the files of 0.5.8.

### Before the change

Read from the source of 0.5.8: `publishPlan` sent the plan's items in its
order, the summary first. On the 1-file test PR, the two comments that 0.5.7
posted on 2026-12-01 (the summary created first, the inline comment 0.25 s
later) stood in the web Overview with the inline comment on top and the
summary under it. A reply that quoted one of AZPR's comments, marker and all,
in another thread was taken for that comment where its thread was listed
first; with the summary created last, a reply in an earlier inline thread that
quotes the summary would have been met first. The progress notice printed the
position in the plan, refused creates included.

### Offline

- `npm run check` passes, and `npm test` on the final candidate runs 926
  tests (915 for 0.5.8), all passing. New: for a review of this pipeline and
  for a verified and a quick review of 0.4.x, the literal rows of the
  rendered index, the shared row's text and the literal sequence of creates
  for an index whose order is neither the findings' nor the plan's; the
  preview read back from its saved form; request bodies compared by marker;
  one create at a time; a publication of some items (a held summary not sent
  by the first); a halt and a stop with items that need no request; the save
  of the first pass before any read; a publication halted after a create; the
  marker lookup in both list orders, with a quoting reply and with a thread
  someone opened; the thread of each recovered marker; the progress count
  with refused creates; the receipt and the note on earlier text in the
  plan's order; and the list of comments a moved PR did not place.
- The plans that 0.5.8 and the candidate make for one fixed input (a verified
  and a quick review of 0.4.x, each with and without a person's adjustments,
  a comment for two findings on the same lines and one for a defect at two
  places) and three summaries rendered with groups are byte-identical, on
  each commit of the pull request.
- Targeted mutations: 34 of the new rules each made a unit test fail and
  passed again when restored (19 with the first candidate, 10 more with the
  corrections of round 1, 3 with those of round 2, 2 with those of round 3).
  Six passed at first and got stronger tests: two that round 1 found (a
  summary sent whatever the items given, and recovered threads stored under
  each other's markers), the earlier-text order once the found items were
  recorded in the plan's order, the count of other AZPR comments once the
  opening comment decided a marker's thread, and two lookups of a thread's
  opening comment that round 3 found (the first comment without a parent
  where the comments are numbered, and that comment where comment 1 was
  deleted). On the comment-scale host
  fixture, 3 of 4 mutations failed it; the fourth (the plan's order reversed)
  passes there because that fixture's plan follows its index, and the unit
  tests hold it.

### On the real host

- **The host fixtures.** All 16 runs passed on OpenCode 2.4.2 on `087d412`,
  on `97e88c7` and on `9a80b44` with the release preparation, with the counts
  of 0.5.8 (fresh installation 123 model requests and 212 Azure DevOps calls,
  replacement 102 and 182, native 129 and 228; the panel runs 47 and 73). The
  comment-scale fixture now also checks that the summary is the last thread
  created, that its 18 inline comments were created in the reverse of the
  index's rows, and that the receipt lists the summary first. The commit that
  passed the review, `18d67c7`, changed only documents and tests after
  `9a80b44`; CI ran the 16 on it too.

### Live, on Azure DevOps Services

- **One publication.** The candidate `087d412` (round 1 changed what is
  recorded, not the order of the requests), installed through the plugin
  manager from GitHub on the maintainer's OpenCode 2.4.2 service,
  `gpt-6-luna` for every stage, on the 1-file test PR: a review with two
  reviewers COMPLETE in 45 seconds (three findings, one of them skipped as
  already discussed), its automatic preview (a summary whose index lists
  F-1, F-2 and F-4, and inline comments for F-2 and F-4), and one
  `/pr-comment --publish`: POSTED, three items VERIFIED, the receipt in the
  plan's order. The REST thread list then showed F-4, F-2 and the summary
  created in that order within 0.4 seconds, and the reloaded Overview listed
  the summary first, then F-2 and F-4, then the 0.5.7 comments and the
  pushes. The three comments stay on the test PR.

### Reviews by a second model

The pull request was reviewed by a second model (GPT-6.2 Astra at its
highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone), after a review of the design summary before any
code. Its instructions were the change, its purpose and what it relies on,
with what is known of the Overview's order (each item with how it is known,
the live publication among them from round 2 on), the text of a third-party
report, the plan comparison, the mutations and the candidate's fixture runs.

The design review reported 13 points; 6 changed the design summary before
code, within the settled scope: the rows are the plan's whole index and a
plan without a summary has none; the list of unplaced comments of a moved PR
follows the plan's order (a defect of the draft); the guarantees name the
order of the requests per call; a halt after a created thread and a summary
that failed are in the failure model; the boundary of what is said of the
host.

Round 1, two independent reviews of the whole pull request at `087d412`: 11
points once per cause; the reviewer named 8 must-fix and I judged the same 8,
fixed in `97e88c7`. The send loop checked a halt and a stop before what needs
no request, so in the new order a summary whose earlier create was settling,
or created and then deleted, became `FAILED` after a comment sent before it
halted, and a stop on a moved PR left a summary found there out of the
ledger, which could reopen adjustments while the summary was on the PR: what
needs no request is now recorded first. A reply in an inline thread that
quotes the summary, now created last, was met before the summary's own
thread: a marker is now the opening comment's. The progress count, the
documents' promise of the Overview's order for every thread (a create that
timed out can land after the summary) and of where later additions stand,
and four tests that did not hold their rules were the others. Three smaller
points were fixed in passing.

Round 2, the corrections: 7 points; the reviewer named 5 must-fix and I
judged 3, all from round 1's corrections, fixed in `9a80b44`: two document
statements that said too much (that the order changes no item's result, and
that the next publication posts a summary the PR lacks, which an earlier
create still settling defers for 15 minutes) and a test the new lookup had
made harmless. Four were fixed in passing: the first pass saves before
anything is read or sent (0.5.8 too saved such rows only with the next send),
the progress notice counts the items posted, a thread has one opening comment,
and a test reads the deleted row by its marker.

Round 3, one fresh review of the whole pull request at `9f1cf2c`, the release
documents included: 8 points; the reviewer named 5 must-fix and I judged 2,
both a document or a test, fixed in `18d67c7`. The release notes' headline
said that a reply quoting a comment of AZPR's no longer stands for it, which
is false where that comment was deleted (a quoting reply then counts, as
`AGENTS.md` states): it now says that the comment is found in its own thread,
also where a reply quotes it. The opener test did not hold the comment-1 rule
(two mutations of it passed): a thread whose comment 1 is deleted now quotes
a marker another thread opens with. Two smaller points were fixed in passing
(the preview's wording in the release notes, and the comments of 0.4.x
seeded summary first, as 0.4.x posted them). Two wait: a publication stopped
before its read-back records a comment someone deleted as `POSTED` again
until the next publication (no receipt shows it), and an older opening
comment edited to paste a newer comment's hidden marker takes that marker.
The Overview's filters are named among the known limitations. With `src/`
unchanged, the review passed at `18d67c7`.

### Not verified

- The Overview's order was seen in one browser on one test PR, after one
  publication of three threads with no other activity. Microsoft does not
  document it; whether replies or edits move a thread was not tried, and
  other clients (IDE extensions, e-mail, the REST list) were not looked at.
- Publications that halt, stop, time out or are retried were exercised with
  the fake Azure DevOps service only.

## 0.5.8 after publication (2026-12-05)

- **The tag and the release.** The annotated tag `v0.5.8` points at the merge
  commit `6f7802e`, whose tree is the candidate `25afc8f` that passed the
  review. The GitHub Release carries the release notes, the source archive,
  the walkthrough video of the demo page's earlier recording and `SHA256SUMS`;
  the downloaded archive and video match their checksums, the archive is
  byte-identical to the archive GitHub makes of the tag, and it installed with
  the installer as the candidate's did. The CI of `main` and of the tag
  passed.
- **Published by the workflow.** Pushing the tag started the `Publish`
  workflow in the `AZPR` environment. It found the tag naming the package
  version and a commit on `main`, waited ten minutes until a run of `ci.yml`
  that a push of that commit started had passed (the tag's own, which finished
  first; the one of `main` passed too), ran `npm run check` and the 915 tests,
  and published a clean export of the tag with npm 11.21.3 through trusted
  publishing: no npm token was stored or used. The registry's integrity is the
  one the workflow's own pack of that export printed, and a pack of the tag's
  export on the maintainer's machine gave the same; the tarball downloaded
  from the registry has it too, its 35 files are those of the tag's export
  (the files of 0.5.7), and `latest` names 0.5.8. Its provenance statement,
  also in the public transparency log, names this repository,
  `.github/workflows/publish.yml` at `refs/tags/v0.5.8`, the tag's commit, the
  workflow run and the package's SHA-512.
- **Installed from the registry and from the tag.** The package passed the
  native smoke (129 model requests, 221 Azure DevOps calls), the panel (47,
  73), the setup (0, 16) and the confirmed update of settings of 0.4.x (0, 7);
  installed from the Git tag, the same four with the same counts. Before the
  tag, the candidate's commit installed from GitHub passed the same four, its
  source archive installed with the installer (the runtime, the prompts and
  the license as in the archive, the settings kept byte for byte by
  `--replace`), and a clean export of it passed `npm ci`, `npm run check` and
  the 915 tests.
- **On one real machine.** After the release the maintainer's machine got back
  its OpenCode configuration and its AZPR settings, byte for byte, from the
  copies made before the recording, which brought back
  `opencode-azure-devops-pr-review@0.5.7` in place of the candidate installed
  from GitHub, and then went to `@0.5.8` with the two plugin commands, its
  installed files those of the tag, without a restart of its OpenCode service.
  One `/pr-check` there, against Azure DevOps Services, was READY with every
  row `ok`, among them "OpenCode 2.4.2, the tested version" and "Running
  opencode-azure-devops-pr-review@0.5.8". No model ran and nothing was written
  to Azure DevOps.

## 0.5.8 release candidate acceptance (2026-12-05)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.2, with isolated OpenCode profiles and the fake model
and Azure DevOps services, and the maintainer's OpenCode 2.4.2 service, Azure
DevOps Services and `openai/gpt-6-luna` for the recording. 0.5.8 is one pull
request on `b5583ab` (0.5.7 and one pull request that changed only
documents).

0.5.8 gives the terminal panel OpenTUI's own vertical scroll bar, shown while
the text is longer than the view and drawn over the content's right margin,
with its track on the panel's own ground and its thumb in the colour of
`close`; a notch of the wheel moves three rows. `close` and a session's row
are clicked as the steps are (pressed and released on that one thing, with
the pointer still on it, within a moment of the last movement), and a press
on the scroll box ends what was pressed elsewhere. A table wider than the
panel keeps a column that is narrower than an even share of the width at its
width, and only the wider ones are narrowed (OpenTUI's balanced column
fitter). No prompt changed (the hash test holds them), no setting is new, the
server part and the notices are those of 0.5.7, and the package has the files
of 0.5.7. The recording at the
top of the README and the panel's pictures on the demo page were made again.

### Before the change

Read from the source of 0.5.7 and tried in its real terminal UI: the panel's
scroll box had no bar, so a long report or preview gave no sign of its
length or of where the view stood, and a notch of the wheel moved one row.
`close` closed the panel on any release of the left button over it, and a
session's row opened its session on any release over it: a drag from a step
to `close` closed the panel, and one from a row to another opened both
sessions. A prototype measured before the change compared the bar's colours
in both presentations of the panel (beside the conversation and full screen)
with the host's own frame; its V2e colours (the thumb in `text.muted`, the
track on the panel's ground) are those of the change. A table wider than the
panel had every column narrowed in proportion, OpenTUI's default: beside the
conversation at 132 columns the report's summary table broke `Severity` and
`🟡 medium` over two rows, as the first take of the recording showed.

### Offline

- `npm run check` passes, and `npm test` on the final candidate runs 915
  tests (911 for 0.5.7), all passing. New: the bar's options as the view
  hands them to OpenTUI (OpenTUI's own bar, `position: "absolute"`, the
  content's right margin and none on the column, the track's colour in each
  presentation, the thumb's, the wheel's three rows); a press on the scroll
  bar, and its release, ending what was pressed elsewhere, so that a step
  whose release was lost is not picked by the release of a drag of the bar;
  and a session's row and `close` clicked like a step (pressed and released
  on that one thing, with the pointer still on it, a release the host made up
  after a moment without movement refused, a press of another button
  forgetting, the press stopped so that the host does not give the panel the
  keyboard); and the table options the view hands to its `<markdown>` (the
  grid, a cell padding of one, the balanced fitter).
- Targeted mutations: 56 of the view's rules, each made as written and in
  other plausible ways (29 with the first candidate, 24 more with the
  corrections of the reviews, 3 of the table options: the default fitter, the
  fitter left out, no cell padding), made a unit test fail and passed again
  when restored. One of the first (another button's press on a row that does not
  end what was pressed) was missed at first and got a stronger test; three
  of the last (a selection released on a row that is still pressed) were
  missed until the full review's test was added. In the real
  terminal UI, 22 mutations of the view (the bar's position, its presence,
  the margins, the track's and the thumb's colours, the wheel, the scroll
  box's `forget`, the click rule of `close` and of the rows as before,
  without the pointer check, for any button and without stopping the press,
  and the table's fitter set to the default or left out) each made the panel
  fixture fail with a message naming what it saw; the two of the table failed
  where the report's table showed `Severit` over `y`.

### On the real host

- **The host fixtures.** All 16 runs passed on OpenCode 2.4.2, on `7d32610`
  and again on `ff26914`, whose runtime is that of the released candidate,
  with the counts of 0.5.7 (fresh installation 123 model requests and 212
  Azure DevOps calls, replacement 102 and 182, native 129 and 228; the panel
  runs 47 and 73). The six runs of the terminal UI (the panel and the setup,
  each from source and installed, and the confirmed update of settings of
  0.4.x both ways) passed again on `68a02f0`, whose terminal part is the
  released one, with the same counts. The panel fixture
  now also reads the cells of the real terminal UI with their colours
  (`tmux capture-pane -e`): the bar is drawn only while the text is longer
  than the panel, in the column of the content's right margin, with its thumb
  at the top, in the middle and at the end as the text scrolls and in the
  colour of `close`, its track on the panel's ground beside the conversation
  and full screen and after the panel was widened and narrowed, and no line
  of the text wrapped anew; a notch of the wheel moves three rows, over the
  text and over the bar; a press on the track, a drag of the thumb and the
  wheel leave the keyboard with the prompt; a drag of the thumb that ends on
  a step, on `close` or on a step whose press lost its release picks
  nothing; a drag that ends on `close`, or begins there, does not close the
  panel, and a click on it does; a drag from one session's row to another
  opens neither, and a click on a row opens exactly that session. Beside the
  conversation at 132 columns, the report's summary table keeps its header
  `│ Severity │ Summary │ Location │` on one row, with a finding whose
  summary is long enough to make the table wider than the panel.

### Live, on Azure DevOps Services

- **The terminal panel.** The candidate `4960fc2`, installed through the
  plugin manager from GitHub on the maintainer's OpenCode 2.4.2 service,
  `gpt-6-luna` for every stage, on the 35-file test PR, preview only: a first
  review stopped from the panel showed `CANCELLED` half a second after the
  answer to the panel's question; a second one completed in 48 seconds from
  the command to the receipt (two reviewers on each of two parts, then the
  rating; 35 of 35 files in every pass; no stage ran again), and its preview
  followed 9 seconds later. Beside the conversation the report's table kept
  `Severity` and `🟡 medium` on one row each. In the preview the scroll bar
  showed, the wheel moved twelve rows in four notches, a drag of the thumb
  took the text to its end and a press on the track back to the top, and the
  prompt kept the keyboard throughout. The recording and the pictures were
  made of that run, with the renderer that draws block and box-drawing
  characters to the edges of their cells (`a9a04a9`: its rows are taller
  than the font's line, so with the font's glyphs the bar and every border
  had shown a gap at each row, which read like a fault of the bar). Every
  screen state of it (111) was read for the organization's name, the PR's
  address and local paths, and held none. A first take, of `89d6d5c` on
  2026-12-04 (71 seconds; one reviewer session failed with a transient error
  of the provider and ran again as `attempt 2`), was rendered again with
  that renderer (only cells of those characters changed: 133 in the preview,
  113 in the report, 66 in the stop picture) and then replaced, since its
  table broke `Severity` and `🟡 medium` over two rows.
- **The other pictures and the video.** The recording of adjusting findings
  and the setup pictures of 0.5.7, and the recording of 2026-10-22 with its
  walkthrough video, were rendered again from their original casts
  (`02b823c`): the first two with the current renderer, the last with the
  renderer of that day (`c54c9c6`) and only that change. Each was first
  rendered without the change and matched the published file byte for byte
  (the video too, with the FFmpeg 7.0.2 of that day's environment); with it,
  only cells of block and box-drawing characters changed (85 in the adjusted
  preview, 101 in the publication receipt, 104 in the list of settings, 143
  in the earlier review and in its preview), and the GIFs kept their frames,
  timing and loop. The video's read-back clip, which holds no such
  characters, is kept as published. The video is attached to the 0.5.8
  release, and the one attached to v0.2.0 is the earlier rendering.

### Reviews by a second model

The pull request was reviewed by a second model (GPT-6.2 Astra at its
highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone), after a review of the design summary before any
code. Its instructions were the change, its purpose and what it relies on,
with the source of OpenCode 2.4.2 (the parts of its terminal UI and plugin
API that matter), of OpenTUI 0.9.9 (core, Solid and the native scene that
paints the bar) and of OpenTUI 0.8.4, which OpenCode 2.3.x pins, the
prototype and the candidate's fixture runs with the mutations; not the
results of the other checks above.

The design review reported about 13 points; 7 changed the acceptance
criteria and the stated limits before code, within the settled scope, and
none the mechanism: the fixture reads where the thumb is as the text
scrolls, the colours in both presentations and after a resize, the keyboard
after each gesture, and the pick of a step whose press lost its release; the
rows are clicked in a run with two live rows and tabs; and the limits name a
lost release after a movement, a lost press without one, and OpenTUI's own
press on the bar that persists until a release reaches the scroll box.

Round 1, two independent reviews of the whole pull request at `89d6d5c`:
21 points, 13 once per cause; the reviewer named 8 must-fix and I judged 6,
all fixed in `31bb0bc`. OpenTUI 0.8 (OpenCode 2.3.x) can hand a step a press
made elsewhere while a drag is held, which armed the step: a press now
counts only where the pointer is on what it presses, and a row's only where
the scroll area shows that row. A long session label ran into the margin the
bar is drawn over: a row is now cut at its width. A drag released over the
conversation can act there, also on OpenCode's answer to a permission
request: the documents now say to finish a drag inside the panel. The advice
on letting go of a press was wrong, and two tests did not hold their rules.
Six more points were fixed in passing; one waits (the fixture reads a wide
glyph as one cell, a false failure only).

Round 2, the corrections and the commit that made the recording again: 6
points; the reviewer named 4 must-fix and I judged 3, fixed in `ff26914`.
The press handed from elsewhere, which the first correction no longer let
arm a step, still gave the panel the keyboard: it is now stopped as well.
The press side of a row's viewport check had no test of its own, and the
demo page attributed the recording of adjusting findings, which posts on a
pull request, to the 0.5.8 candidate. Three wordings were fixed in passing.
Five of the six points came from the corrections of round 1.

Round 3, one fresh review of the whole pull request at `ff26914`: 4 points,
all named must-fix by the reviewer; I judged one, a test (a selection
released on a row that is still pressed), fixed in `f6cf646`. The other
three wait: on OpenCode 2.3.x, after the release of a press on the bar is
lost, a press elsewhere can go to the bar and give the panel the keyboard
(stated among the known limitations; 2.3.x is not the tested host and its
source was read, not run); a release that follows a notch of the wheel
within one frame is judged on the layout after it (it can only open the
session that was pressed); and about ten nested quotes at the panel's
24-column minimum are drawn into the margin. Its must-fix was a test, with
`src/` unchanged, so the review passed at `f6cf646` without another round.
Round 4, the commits after it: the renderer fix and the pictures rendered
again (`a9a04a9`, `02b823c`, which change only `docs/`) and the table fitter
(`4960fc2`): 6 points; the reviewer named 3 must-fix and I judged 1. The
documents promised that a table keeps its narrow columns whole and that a
level stays on one row, which holds only where the panel is at least 41
columns wide (OpenCode lets a person narrow the docked panel to 24), and the
fitter applies to every table: they now say both (`25afc8f`). The reviewer
also showed that the balanced fitter wraps the stage names of the table of
models at a pane of 75 columns, and cuts `REPORTED` in the table of
decisions at 36, where the default did not. Both fitters, ported from
OpenTUI's code (the same in 0.8.4 and 0.9.9), were computed for the report's
tables at every pane width: from 61 to 120 columns (beside the conversation
of a terminal of 122 to 240) the default cuts or wraps the summary table's
level at 61 to 74 and the balanced one never does, while the balanced one
wraps a column of the table of models at a space at six widths (74 to 76, 78
to 80) where the default does not. The balanced fitter stays, the trade-off
is documented, and a fitter per table waits. The renderer paints a run's
background from truncated coordinates and a block from rounded ones, which
can leave a pixel of background between two blocks; no screen state of the
four recordings behind the published pictures has that case, so it waits
for the next rendering with three smaller points of the renderer (text
written right to left beside a block, a font without a full block, diagonal
strokes), none of which occurs in them. With `src/` unchanged, the review
passed at `25afc8f`. The new take of the recording (`68a02f0`) changes only
the media and the demo page's account of it.

### Not verified

- Only OpenCode 2.4.2 ran. OpenCode 2.3.x pins OpenTUI 0.8.4, whose bar
  options the source shows the same; it was read, not run.
- Only tmux drew the terminal UI; another terminal emulator may report the
  mouse otherwise.
- The fitting of tables other than the summary table, and of the summary
  table at widths other than 132 columns, was computed from OpenTUI's code,
  not seen in the real terminal UI.
- The bar's thumb is drawn in half cells; the fixture reads its rows in whole
  cells.

## 0.5.7 after publication (2026-12-02)

- **The tag and the release.** The annotated tag `v0.5.7` points at the
  merge commit `96d77e5`, whose tree is the candidate `bd84241` that passed
  the review. The GitHub Release carries the release notes, the source
  archive and `SHA256SUMS`; the downloaded archive matches its checksum, is
  byte-identical to the archive GitHub makes of the tag, and installed with
  the installer as the candidate's did. The CI of `main` and of the tag
  passed.
- **Published by the workflow.** Pushing the tag started the `Publish`
  workflow in the `AZPR` environment. It found the tag naming the package
  version and a commit on `main`, waited nine and a half minutes for the run
  of `ci.yml` that the push to `main` started, ran `npm run check` and the 911
  tests, and published a clean export of the tag with npm 11.21.3 through
  trusted publishing: no npm token was stored or used. The registry's integrity is
  the one the workflow's own pack of that export printed, the tarball
  downloaded from the registry has it too, its 35 files are those of the
  tag's export (the files of 0.5.6), and `latest` names 0.5.7. Its
  provenance statement, also in the public transparency log, names this
  repository, `.github/workflows/publish.yml` at `refs/tags/v0.5.7`, the
  tag's commit, the workflow run and the package's SHA-512.
- **Installed from the registry and from the tag.** The package passed the
  native smoke (129 model requests, 221 Azure DevOps calls), the panel (47,
  73), the setup (0, 16) and the confirmed update of settings of 0.4.x (0,
  7); installed from the Git tag, the same four with the same counts. Before
  the tag, the candidate's commit installed from GitHub passed the same four,
  its source archive installed with the installer (the runtime, the prompts
  and the license as in the archive, the settings kept byte for byte by
  `--replace`), and a clean export of it passed `npm ci`, `npm run check` and
  the 911 tests.
- **On one real machine.** After the release the maintainer's machine went
  from `opencode-azure-devops-pr-review@0.5.6` to `@0.5.7` with the two plugin
  commands, its installed files those of the tag, without a restart of its
  OpenCode service. One `/pr-check` there, against
  Azure DevOps Services, was READY with every row `ok`, among them "OpenCode
  2.4.2, the tested version" and "Running opencode-azure-devops-pr-review@0.5.7".
  No model ran and nothing was written to Azure DevOps.

## 0.5.7 release candidate acceptance (2026-12-02)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.2, with isolated OpenCode profiles and the fake model
and Azure DevOps services, and the maintainer's OpenCode 2.4.2 service, Azure
DevOps Services and `openai/gpt-6-luna` for the recordings. 0.5.7 is one pull
request on `a47cab7` (0.5.6 and two pull requests that changed only documents).

0.5.7 names a review's sessions in plain words and publishes the npm package
from GitHub Actions. A session's name is its stage, its label in parentheses
and, from a second attempt on, the attempt after them (`Review (reviewer 1 of
2, part 3 of 7)`, `Severity rating (batch 2 of 2)`, `Duplicate check (group 1
of 3)`, `Comment plan (page 1 of 2)`, `…, attempt 2`), in session titles,
receipt rows, progress notices, warnings and the headings of the reviewers'
notes; a row of the terminal panel begins with its state in the colour of its
dot. A pushed `v*` tag runs `.github/workflows/publish.yml`, which publishes a
clean export of the tag through npm's trusted publishing once CI has passed on
the tagged commit. No prompt changed (the hash test holds them), no setting is
new, and the package has the files of 0.5.6. The recordings and pictures of
the README and the demo page were made again.

### Before the change

Read from the source of 0.5.6: a reviewer session was titled `Review pass 1/2
shard 3/7` (a retry `… (attempt 2)`), the panel drew its rows as the dot, the
name and the state last in a muted colour, and an interrupted stage had the
colour of a finished one. The package was published by hand with a granular
access token that bypasses two-factor authentication; npm's changelog says
that such tokens lose direct publishing in January 2027.

### Offline

- `npm run check` passes, and `npm test` on the final candidate runs 911
  tests (902 for 0.5.6), all passing. New or changed: the names of every stage
  for one and two reviewers, one and several parts, a split part, several
  ratings and duplicate checks, planning pages and grouping, and a retry; the
  progress notices, warnings and report headings; a duplicate check of both
  sides of one file; labels of earlier versions, which still parse and sort;
  the order of the panel's rows (parts by number, a session before its later
  attempts and they before the halves of a split, also without a label, and a
  name a person gave as it is); the state word and its colour on real rows of
  the panel, and `toneOf` for every state word. The publish workflow: its
  trigger, environment, permissions, the absence of a stored token, the order
  of its steps and publication as the job's last step, and runs of its
  scripts: the guard (the tag and the version, a commit on `main`), the wait
  for CI (with the API's JSON, counting its requests: a pull request's run,
  a failed request, runs under way, a failure, a timeout) and the export (the
  tagged commit rather than HEAD or the working tree, and nothing published
  when the export fails); git in these tests runs without the caller's
  `GIT_*` variables.
- Targeted mutations: 101 of the rules (names, notices, order, tone, the
  workflow and its tests), each made as written and in other plausible ways,
  made a test fail and passed again when restored; one that did not at first
  (a retried session's title that loses its attempt) got a test. The 32 of the
  names, notices, order and tone, made once more on `ad87e5b`, each made a
  test fail, but one whose code a correction had replaced.

### On the real host

- **The host fixtures.** All 16 runs passed on OpenCode 2.4.2, on `9bd03c3`,
  `9e2c511`, `45ecbbb` and `bd84241`, the candidate that passed the review,
  with the counts
  of 0.5.6 (fresh installation 123 model requests and 212 Azure DevOps calls,
  replacement 102 and 182, native 129 and 228; the panel runs 47 and 73). The
  first run, on `3a72194`, failed one: the scale fixture with `--cleanup`
  still expected a rating session's old label.
- **The setup pictures.** The dialogs of a first setup and the list of
  settings were recorded in the real terminal UI of OpenCode 2.4.2, in a
  disposable profile, with a test organization and token and a stand-in for
  Azure DevOps; no model ran ([the record](DEMO.md#the-setup-dialogs)).

### Live, on Azure DevOps Services

- **The terminal panel.** The candidate `9e2c511`, installed through the
  plugin manager from GitHub on the maintainer's OpenCode 2.4.2 service,
  `gpt-6-luna` for every stage, on the 35-file test PR, preview only: a first
  review stopped from the panel ended `CANCELLED` half a second after the
  click, with its four sessions deleted; a second one completed in 44 seconds
  (four reviewer sessions, two reviewers on each of two parts, then the
  rating; 35 of 35 files by both), and its preview followed 6 seconds later.
  The panel showed each row with its state first and the new names.
- **Adjusting findings and publishing.** The same candidate on the one-file
  test PR: the review completed in 42 seconds (two reviewers, a duplicate
  check and the rating) with three findings; from the panel one was left out
  and another lowered to low, and the summary and one inline comment were
  posted and read back as `VERIFIED`; a second publication reported
  `ALREADY_PRESENT=2`. The two comments were kept: they are the ones in the
  README's Azure DevOps captures.

### Reviews by a second model

The pull request was reviewed by a second model (GPT-6.2 Astra at its
highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone), after a review of the design summary before any
code. Its instructions were the change, its purpose and what it relies on,
with the source of OpenCode 2.4.2, what npm's and GitHub's documentation said
on the day, the trusted publisher configured on npmjs.com and the repository's
`AZPR` environment; not the results of the checks above.

The design review reported 17 points; 11 changed the design before code,
within the settled scope: the attempt after the name, so that a session sorts
before its retries; counts named by what they count (`batch`, then `group`);
a wait for CI before publishing; a stated boundary of what "names a session"
covers; corrected claims about what reaches a model; and the steps when a
publication fails or its outcome is unclear.

The first round, two independent reviews, reported 18 and 19 points, 22 once
per cause; 16 were fixed, among them: the gate chose CI by a check's name
rather than by `ci.yml`, a retry's notices did not name its attempt, the
panel sorted a split part's halves before the part, the export was piped
without a check of its exit status, the release notes' upgrade commands
dropped an entry's options, and the panel's progress lines still spoke of
passes and shards. One is recorded for a later version. The second round
reviewed the corrections and reported 13 points, 12 fixed: the gate also
counted the CI run of a pull request (which tests a merge commit), the
release tests could reach a caller's Git repository through `GIT_DIR`, the
release notes' Git upgrade commands would have removed the only entry, the
duplicate check's progress counted groups as files, and several tests could
not fail (a state colour drawn on an empty row, a stand-in that ignored the
request it was sent, an export that equalled HEAD). One full review followed:
15 points. The 3 that needed a fix were tests and documents (a BASE-side
duplicate check that completes was not tested, the manual publication block
published before the checks it asks for, and the setup pictures had no
capture record); 6 smaller ones were fixed in passing and 6 are recorded for a
later version. With the runtime unchanged, the review ended at `bd84241`.

### Not verified

- Only OpenCode 2.4.2 ran.
- The colour of a row's state is held by the unit tests; the real-TUI
  fixture reads the panel's text only.
- The workflow publishes only for a pushed tag; it ran once, for 0.5.7
  (above).

## 0.5.6 after publication (2026-12-01)

- **The tag and the release.** The annotated tag `v0.5.6` points at the
  merge commit `f6c4c8d`, whose tree is the candidate `38a8a97` that passed
  the review. The GitHub Release carries the release notes, the source
  archive and `SHA256SUMS`; the downloaded archive matches its checksum, is
  byte-identical to the archive GitHub makes of the tag, and installed with
  the installer as the candidate's did. The CI of `main` and of the tag
  passed.
- **The npm package.** `opencode-azure-devops-pr-review@0.5.6` was
  published from a clean export of the tag, with the 35 files of 0.5.5. The
  registry's integrity and shasum are those of the package built from the
  tag, the tarball downloaded from the registry is byte-identical to it, and
  `latest` names 0.5.6. Installed from the registry, the package passed the
  native smoke (129 model requests, 221 Azure DevOps calls), the panel (47,
  73), the setup (0, 16) and the confirmed update of settings of 0.4.x (0,
  7); installed from the Git tag, the same four with the same counts. Before
  the tag, the candidate's commit installed from GitHub passed the native
  smoke, the panel and the setup with the same counts, its source archive
  installed with the installer (the runtime, the prompts and the license as
  in the archive, the settings kept byte for byte by `--replace`), and a
  clean export of it passed `npm ci`, `npm run check` and the 902 tests; so
  did a clean export of the tag.
- **On one real machine.** After the release the maintainer's machine went
  from `opencode-azure-devops-pr-review@0.5.5` to `@0.5.6` with the two
  plugin commands, without a restart of its OpenCode service. One
  `/pr-check` there, against Azure DevOps Services, was READY with every row
  `ok`, among them "OpenCode 2.4.2, the tested version" and "Running
  opencode-azure-devops-pr-review@0.5.6". No model ran and nothing was
  written to Azure DevOps.

## 0.5.6 release candidate acceptance (2026-12-01)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.2, with isolated OpenCode profiles and the fake model
and Azure DevOps services, and the maintainer's OpenCode 2.4.2 service and
Azure DevOps Services for the live check. 0.5.6 is one pull request on
`25c327a` (0.5.5 and a pull request that changed only the validation record).

0.5.6 keeps a review whose PR's source moved. A moved source commit no longer
makes a review `STALE`: it ends as its answers earn, is saved and hands on,
and records the reviewed commit, the one seen at the final recheck and what
Azure DevOps lists as changed between the two iterations (rendered in the
report; given to no model of AZPR's). A publication to a PR that moved reads
each inline comment's file at both commits as bytes, sends a comment only
where the lines it quotes are unchanged, on the lines they are on at the
commit it read, and leaves the others `CHANGED`; automatic publication posts
nothing then. The summary names the reviewed commit, and the terminal panel
draws every session with a solid dot. No prompt changed (the hash test holds
them), no setting is new, and the package has the files of 0.5.5.

### Before the change

Read from the source of 0.5.5: the final recheck made a review whose source
moved `STALE`; only a COMPLETE review was saved, so it had no review ID and
no comment step, and its data was discarded unless debug was on. Publication
refused a PR whose source was not the reviewed commit, also for a COMPLETE
review whose PR moved after it. Measured on Azure DevOps Services on
2026-10-10 (above): a thread created with a path and right-side lines and no
iteration context got the iteration context 1/1 from Azure DevOps, on a PR of
one iteration; no thread AZPR had created was on a PR of several.

### Offline

- `npm run check` passes, and `npm test` on the final candidate runs 902
  tests (886 for 0.5.5), all passing. New or changed: a review whose source moves after the snapshot
  (usable, unusable, a list that is cut at the page limit, a second page that
  fails, a rename, no later iteration to compare with, a moved base only);
  the report's warning in three languages and the receipt's notice, which
  names no path; the mapping of a range (unchanged, moved, a line inside it,
  a changed line, whitespace, line endings, repeated text whose occurrences
  change, the diff's limit); publication to a moved PR (a push to another
  file, lines added above, a quoted line changed, repeated text, a file
  deleted, a read that fails, a comment for several places, Latin-1 bytes, a
  byte order mark, an item already on the PR read without any file, a
  second publication after another push, the place in the attempt record when
  the POST is made and in a later row of the same thread only, a binary or
  oversized file at either commit); the comparison between the reviewed
  iteration and one several pushes later; the automatic
  hold (no request at all, the summary included), and an unmoved publication
  that sends what 0.5.5 sent; the summary's commit in English and both
  Chinese forms; the panel's solid dot.
- 63 targeted mutations of the new rules, each made as written and in other
  plausible ways (the rule removed, applied to the first line only, counting
  occurrences without their order, the move recorded for a moved base, the
  list read on its first page only, a place given to another thread), made a
  test fail and passed again when restored. Made once more on the candidate
  that passed the review, the 58 whose code was still there each made a test
  fail; the other 5 aimed at code that later corrections replaced.

### On the real host

- **The host fixtures.** All 16 runs passed on OpenCode 2.4.2, on `74e0e8a`,
  `d063ffd`, `301f426`, `8d5c25c` and `38a8a97`, the candidate that passed
  the review, with the counts of 0.5.5 (fresh installation 123
  model requests and 212 Azure DevOps calls, replacement 102 and 182, native
  129 and 228; the panel runs 47 and 73).

### Live, on Azure DevOps Services

- **Where a thread without an iteration context goes.** On the maintainer's
  test PR with one changed file, a push made the PR one of two iterations. A
  thread created as AZPR creates one (a path and right-side lines, no
  iteration context), on line 14 of the latest version, got the iteration
  context 2/2 from Azure DevOps and the lines sent; listed for the first
  iteration, the same thread was on line 12, the same code before the two
  lines the push added. The thread was deleted afterwards.
- **A publication to a PR that moved, end to end.** The release candidate
  (`d063ffd`) on the maintainer's OpenCode 2.4.2 service, `gpt-6-luna` for
  both passes: the review of the same PR completed on its second iteration,
  and its preview had three inline comments (lines 26, 31 and 39) and a
  summary that named the reviewed commit. A push then added two lines between
  the first and the second commented places and changed the third commented
  line. The publication sent the first comment on line 26 and the second on
  line 33, and sent nothing for the third (`CHANGED`: its quoted lines
  changed); its receipt named both commits and that one comment went to other
  lines. A read-back of the threads, independent of AZPR: both comments on the
  lines sent, which held the code they quote, with the iteration context of
  the third iteration, the one the publication read. Two items were at first
  `DELETED`: comments with the same markers from an earlier live run had been
  deleted on the PR, and AZPR does not post such a comment again. After those
  two attempt records were removed, a second publication of the same preview
  placed them as above and showed the place of the first comment, which was
  on the PR already, from its attempt record. The comments were deleted and
  the file restored afterwards.

### Reviews by a second model

The pull request was reviewed by a second model (GPT-6.2 Astra at its
highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone), after a review of the design summary before any
code. Its instructions were the change, its purpose and what it relies on of
Azure DevOps, with Microsoft's REST reference (api-version 7.1) and the
measured thread contexts; not the results of the checks above.

The design review reported 14 points. Ten changed the design before code,
all within the settled scope: placement stated against the head that a
publication reads, what approving a preview means, one mapping rule
(unchanged lines that stay together, the same occurrence of repeated text),
what the record of a move holds and how its list is read, adjustments of a
review whose PR moved, the order of a repeated publication and its attempt
records, what the receipt counts, the warnings where the terminal panel
shows them, a failure model that tells the reads that can fail apart, and the
rules of the development guide. Three made the acceptance checks specific
(the live check as an observation of where the threads went, a saved review
loaded again, an unmoved publication compared request for request), and
one, on the order of the work, was folded into the live check.

The first round, two independent reviews, reported 23 points, counted once
per cause. The 9 that needed a fix before the release were fixed, among
them: what changed after the reviewed commit was given to comment planning,
lines were compared after a lossy UTF-8 decoding, the place a comment was
sent to was kept only in a save that can fail and was dropped by a later
publication, documents still said that publication checks that the source
did not change, one test could not tell whether the markers on the PR were
looked at first, and a list cut at the page limit or failing on its second
page was not tested. 2 more were fixed in passing,
and the other 12, smaller, are recorded for a later version. The second
round reviewed the corrections and reported 9 points, 7 to fix (among them:
a byte order mark that one path dropped and another kept, which a read of
the file's own bytes for placement replaced, and a placement that a
read-back gave to another thread). The third reported 5, of which the 3 to
fix were documents and tests. One full review followed: 12 points, 6 fixed
(the outcome of a moved publication opens its document, its wording does not
date the push, the places left out are literal text, and what the guides
and the release notes said of manual publication, PARTIAL reviews and
renames), the others recorded or fixed in passing. Two rounds reviewed those
corrections: 5 points, 4 fixed (among them: the count of comments sent on
other lines is taken from what became of them, and the automatic hold opens
its document); then 3 points, 1 to fix, in documents, which ended the review
at `38a8a97`.

### Not verified

- Only OpenCode 2.4.2 ran.
- The automatic hold ran with the fake services only.
- A push while a publication posts (a stated limit) ran nowhere.
- A file that is no UTF-8 ran with the fake services only.

## 0.5.5 after publication (2026-11-29)

- **The tag and the release.** The annotated tag `v0.5.5` points at the
  merge commit `f3ce450`, whose tree is the candidate `3a681ac` that the
  person who settled the scope chose to release after the fourth review of
  the corrections. The GitHub Release carries the release notes, the source
  archive and `SHA256SUMS`; the downloaded archive matches its checksum and
  is byte-identical to the archive GitHub makes of the tag. The CI of
  `main` and of the tag passed.
- **The npm package.** `opencode-azure-devops-pr-review@0.5.5` was
  published from a clean export of the tag. The registry's integrity and
  shasum are those of the package built from the tag, the tarball
  downloaded from the registry is byte-identical to it, and `latest` names
  0.5.5. Installed from the registry, the package passed the native smoke
  (129 model requests, 221 Azure DevOps calls), the panel (47, 73), the
  setup (0, 16) and the confirmed update of settings of 0.4.x (0, 7);
  installed from the Git tag, the same four with the same counts. Before
  the tag, the candidate's commit installed from GitHub passed the native
  smoke, the panel and the setup with the same counts, its source archive
  installed with the installer (the runtime, the prompts and the license as
  in the archive, the settings kept byte for byte by `--replace`), and a
  clean export of it passed `npm ci`, `npm run check` and the 886 tests.
- **On one real machine.** After the release the maintainer's machine went
  from `opencode-azure-devops-pr-review@0.5.4` to `@0.5.5` with the two
  plugin commands, without a restart of its OpenCode service. One
  `/pr-check` there, against Azure DevOps Services, was READY with every row
  `ok`, among them "OpenCode 2.4.2, the tested version" and "Running
  opencode-azure-devops-pr-review@0.5.5". No model ran and nothing was
  written to Azure DevOps.

## 0.5.5 release candidate acceptance (2026-11-29)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.2, with isolated OpenCode profiles and the fake model
and Azure DevOps services. 0.5.5 is one pull request on `1ad976c` (0.5.4 and a
pull request that changed only tests and the checks). The host runs were made
on `da7902d`, and again on the candidate `3a681ac` with the same results; the
commits between them change tests and documents.

0.5.5 deals with what a command leaves when OpenCode ends while it runs. A run
is on record from its start until its cleanup is done (`runs/<id>.json`: the
run, where its receipt goes, the place, the process and every private session
with its stage's status); `STARTED` waits for its first write and a session's
prompt for the write that names it. The next load at that place on that
machine claims a run whose process ended, deletes its sessions that nothing
else owns (keeps them on record while debugging), and delivers `INTERRUPTED`
where the receipt would have gone. A review or check is refused in a session
that a record names or whose stored agent is one of AZPR's. A session whose
deletion OpenCode never answered goes on a retry record of the run that asked
for it. A receipt names what its run could not save. The state directory and
the files that decide a deletion must be the user's own, and so must the
directories AZPR keeps directly in it. No prompt changed
(the hash test holds them), no setting is new, and the package has the files
of 0.5.4.

### Before the change

Measured on OpenCode 2.4.2 with AZPR 0.5.4, with a probe that runs a review
of two files whose reviewer's model request is never answered, kills the host
with SIGKILL and starts it again on the same profile (debug off and on, as
`opencode serve` and as the managed service, `opencode serve --service`): the
reviewer session stayed in the session list, and no record named it; the
conversation had `STARTED` and two progress notices and no receipt, so the
terminal panel showed the run as running; `/pr-stop <run>` found no run; and
`/pr-check` typed in the leftover session ran. As `opencode serve`, the host
sent no model request after the restart. As the managed service, it took the
session's execution up again at its start, with a message that the server
restarted, and AZPR refused its request (no grant), so no model request was
made and the turn failed.

### Offline

- `npm run check` passes, and `npm test` runs 886 tests (840 for 0.5.4), all
  passing. New: a run's record (its first write before `STARTED`, a session's
  write before its prompt, a run stopped while a write is held sends no
  prompt, a record that cannot be made or written leaves the run as it was
  and says so, its retirement right before the receipt or its mark as ended
  where a session is still there and on no other record); the recovery (a
  process ended by its pid, start time or boot, a pid that another process
  took, another machine or place or workspace, a claim by another live
  process, two loaders at once, an inventory that cannot be read, a claimed
  record read again and one of another process under that name, what owns
  sessions read from disk then, a recovery cut off and taken up again by the
  next loader alone, what an earlier recovery kept handed on, a claim left on
  a run whose process is still there, a saved review taken up only where this
  process holds none and within the limit, debug on and off,
  `deletePrivateSessions: false`, records that contradict what a run is,
  among them a truncated boot ID and fields of other types than its writer
  writes, a saved review of the run's ID from another conversation, a review
  taken up and evicted at once); what an `INTERRUPTED` receipt says
  for a review, a check and a comment run, with and without a saved review;
  the agent rule in a session no record names, and a review or check that
  `/pr-stop` stops while its session is still being looked up, which gives
  the conversation's place up at once; a recovery that reads no session
  again, for any run, once OpenCode left a read unanswered (also on a clock
  of the test, with a reply on each side of the first deadline); the retry of
  a deletion that
  OpenCode did not answer, from the run's own record and whatever the
  review's record says, the recovery of the sessions a run chose to delete,
  and a closing session that 0.5.4 left, tried at its review's eviction; the
  save notices of the review, its preview and the choice of the current
  review, for each save that fails alone, a failure followed by a success and
  all failing, checked with a fresh runtime on the same state directory, a
  record notice where the record could not be made or a session was prompted
  before its write named it, and a receipt that encloses the report of a
  review that could not be saved and says that this review does not survive
  a restart; the private state directory and the files in
  it, and data that a review which is not loaded names, which the sweep
  keeps, and a directory, or a file made in it, that stays writable by
  others because its file system keeps no modes; a repeated automatic publication that says its plan
  is saved only where a save carried it; and the panel's `INTERRUPTED`.
- Targeted mutations, each taking one rule out of a copy or breaking it, in
  fifteen sets: 23 of the first implementation, 17 of the first review
  round's corrections, 15 of the second round's, 9 of the retry of a deletion
  that OpenCode did not answer, 12 of the third round's corrections, 6 of the
  first full review's, 2 of the second's, 3 of the third's, 2 of the
  fourth's, 7 of the fifth's, 4 of the sixth's, and 11, 9, 11 and 13 of the
  corrections that the four reviews of the corrections asked for. Each made a test fail on the code it was written for; three
  of the second round's did so only once a test checked their rule, and those
  tests were added.
- No undeclared names (part of `npm run check`), and the 407 local links
  and images of the documents resolve.

### On the real host

- **The host fixtures.** All 16 runs passed on OpenCode 2.4.2: the 15 of
  0.5.4 and `host-v2-restart.mjs`. The three smoke runs made the requests
  that 0.5.4 made on the same machine (fresh installation 123 model requests
  and 212 Azure DevOps calls, replacement 102 and 182, native 129 and 228),
  and the scale, background-summary, decline, output-limit, panel and setup
  runs passed with their usual counts.
- **An OpenCode that ends while a review runs.** `host-v2-restart.mjs` runs
  the probe's review in two scenarios and holds what the next load does. As
  the managed service with debug on: after the restart the host took the
  reviewer's execution up again (a user message, OpenCode's message that the
  server restarted, a failed turn) and AZPR refused its request; the
  conversation got `[AZPR <run>] INTERRUPTED`; the session was kept on a
  record of the recovery (`<run>i`); `/pr-check` typed in it was refused; and
  with that record removed and the host started once more, `/pr-check` there
  was still refused, by the session's stored agent. As `opencode serve` with
  debug off: the conversation got `INTERRUPTED`, the session was deleted and
  no record was left. The code of 0.5.4 with the same fixture fails at its
  first check: no record of the run exists while the review runs.
- **What OpenCode does.** Read from the source of OpenCode 2.3.0 and 2.4.2,
  the same in both: the managed service installs a step that, at its start,
  takes up again the executions that were under way when it ended
  (`session/execution/restart.ts`), with a message that the server
  restarted; `opencode serve` without `--service` does not. Measured on 2.4.2:
  `opencode serve` loads a plugin for a folder when a request needs it there
  (listing the commands, as a client that opens the folder does), not when a
  session of that folder is read.

### Reviews by a second model

The pull request was reviewed by a second model (GPT-6.2 Astra at its
highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone), after a review of the design summary before any
code. Its instructions were the change, its purpose and the host behaviour the
change relies on, with the source of OpenCode 2.4.2 and 2.3.0 and the measured
records; not the results of the checks above.

The design review reported 11 points, and 9 changed the design before code,
each within the settled scope: two command rules in place of "takes no
command" (a review or check is refused in AZPR's sessions, a session that is
still to be deleted refuses the runtime's commands), the place as directory
and workspace and the process with its boot and start time, the record's first
write before `STARTED` and a session's before its prompt, a record that stays
where its sessions could not be handed on, a receipt that claims only what the
record knows, the panel's status of a run, the retry of unanswered deletions
without writing a review, save notices by the last save, and a fixture that
keeps the session where the managed service resumes it. One more was a wording
of the host's behaviour, and one, to ship the command rule on its own first,
was judged not to hold: the defect is in every version, needs a person to type
a command into a leftover private session, where what runs is what that
person typed (a check that only reads, or a review that posts only with the
person's own `--publish` or settings).

The first round, two independent reviews of the whole pull request, reported
54 points, 31 once per cause; 27 were fixed (among them: the run's record is
retired before the choice of the current review, so that the receipt that
arrives last names the review that commands act on; a recovery reads its
claimed record again, and what owns sessions from disk; the state directory
must be private; a record that contradicts what a run is decides nothing; a
claim is given back wherever the run is not dealt with whole), 3 were recorded
for a later version (the lookup of a session's stored agent before the run is
registered, a record written whole at every stage, and a document point on
power loss, which the architecture now states as not covered), and one, the
split of the pull request again, was judged not to hold: both reviews made it
conditional on the recovery being delayed, which it is not.

The second round reviewed the corrections and reported 27 points, most of
them caused by the first round's corrections. 20 were fixed (among them:
records of runs are not used where their directory is not AZPR's own, a file
that decides a deletion is read only as a regular file of the user's own, a
recovery adopts the saved review it read and its newly found sessions, a claim
given back never replaces a record of that name), 2 were recorded for a later
version (an ended record that stays until a restart where a later save carried
its sessions, and a fallback state directory that the next load does not
find), and 5 showed that the settled retry of a saved review's closing
sessions does not converge: every process saves the whole review from its own
copy, so a pass that went by the review's record on disk could delete a
session that a cleanup had given back. The person who settled the scope chose
to record such a session where its deletion is asked for: the run that asked
puts it on a retry record of its own, a recovery deletes the sessions its run
chose to delete, and the pass reads no saved review.

The third round reviewed the second round's corrections and the new retry,
and reported 26 points, 17 of them caused by the corrections before. 9 had to
be fixed: a recovery replaced a review that this process held with the copy it
had read, so that a command made in the moment between could be undone; the
sweep took the data of a review whose file is not AZPR's own for unreferenced;
an `INTERRUPTED` receipt said that sessions other records own were kept; two
tests did not fail without their rule (both fixed while the round ran); no
test held the eviction of a closing session that 0.5.4 left; and three
document statements said more than the code does. 8 smaller points were fixed
with them (among them a boot ID of the form Linux writes, a record of a run
that is skipped whole where one of its records cannot be read, and a receipt
that says of a single session that it was prompted before its record named
it). 9 were recorded for a later version: cases that need a run ID of eight
hexadecimal digits to repeat, a crash between two file operations, records
planted in a state directory before 0.5.5 made it private, a recovery while
deletion is switched off, or a copy of a review that another process saved
from before a run's cleanup; a later version may record a cleanup's decision
in the run's own record.

A full review of the whole pull request with the release preparation
reported 31 points. 14 were points of the earlier rounds recorded for a later
version, which it named again; 5 had to be fixed: a test that could fail on
the timing of two passes, and four document statements (which sessions that
an earlier version left to delete by hand, what `--show` shows, which
directories are checked, and what a command typed in a leftover session
does). 8 smaller ones were fixed with them (among them a record of a run whose
fields are not of the types its writer writes, a saved review of the run's ID
from another conversation, and a sweep that opens only regular files). 3 more
were recorded for a later version (two gaps of the save notices, and a session
of an unfinished run whose deletion was not answered where its retry record
could not be written), and one was judged not to hold: a review that a
recovery takes up is the current one by the rule that names the review
completed or used last in its conversation, as after any restart.

A second full review reported 15 points. 8 were points recorded for a later
version, which it named again or with another example; 4 had to be fixed: a
directory on a file system that keeps no modes, which `chmod` cannot make
private and whose records the next load would not have read as AZPR's (it is
refused now, and the store falls back as for any directory it cannot use), a
receipt that said its plan was saved where the save had failed, and two
document statements (what a run chose to delete is deleted also while
debugging, but not where deletion is switched off; and how to treat sessions
that an earlier version left behind). One smaller point was fixed with them,
and 2 more were recorded for a later version.

A third full review reported 13 points. 7 were points recorded for a later
version, which it named again; 4 had to be fixed: a review that could not be
saved, whose receipt pointed to a session that a later load would delete with
the report in it (the receipt now encloses the report as well), a store whose
files show modes of their own while its directories do not, the upgrade
notes, which said that a receipt holds a copy of the report although by
default it names the session that does, and this record's statement of which
save notices were checked after a restart. 2 more were recorded for a later
version (a claim's name that a file system with short names refuses, and the
order of kept records when the clock goes back).

A fourth full review reported 15 points. 10 were points recorded for a later
version, which it named again; 2 had to be fixed: the comment steps of a
review that could not be saved, which said, in its receipt and in the report
the receipt encloses, that reviews survive a restart, and the release notes,
which did not name the file system whose short names keep a run from being
claimed. 3 more were recorded for a later version (reading a record through
the same open file that was checked, privacy on a file system that keeps no
modes, and a pass that reads every record of a run for the names of claims).

A fifth full review, which ran the cases it reported in the runtime's
fixture, reported 18 points. 6 were points recorded for a later version; 5 had
to be fixed: a review whose session was still being looked up, which
`/pr-stop` could not stop before it started (and then posted with
`--publish`), the report sent to the report session, which said that reviews
survive a restart where the save had failed, the advice on recovery, which
did not name the OpenCode workspace, and two tests that did not test what
they claimed (which review is current after a restart where the choice was
not saved; that a command which answers at once makes no record). 6 smaller
ones were fixed with them (a record checked and read through one open file, a
dropped preview that is still on disk, the reason of an `INTERRUPTED`
receipt, kept records counted only where all can be read, a gone session not
kept, and the order of kept records by the clock), and 1 more was recorded
for a later version.

A sixth full review, which ran its cases in the runtime's fixture too,
reported 12 points. 7 were points recorded for a later version; 5 had to be
fixed, 4 of them caused by the corrections of the fifth: a second review typed
while one ran, which waited for the lookup of its session instead of being
refused at once (after a stop of the first, it started and posted), the notice
of a dropped preview, which promised a saved preview that may not exist, the
lookups of a recovery one after another, which could make an unload wait for
minutes where the host stalls, a test that did not hold that a record is read
from the file that was checked, and the README's advice to run an
interrupted command again where an earlier receipt of it stands.

The full reviews found 5, 4, 4, 2, 5 and 5 points to fix, each round mostly in
failure paths that the corrections before it had opened, so the person who
settled the scope chose to end them there: the corrections made after the
sixth (`eb2489e` onwards) were reviewed on their own, and again after each
correction.

The review of the corrections made after the sixth (`eb2489e..d499700`)
found that two of them fixed their point and three did so only in part, and
reported 6 points, 5 to fix: a command that `/pr-stop` stopped while its
session was being looked up still held the conversation's place until that
lookup ended (a preview that a completed review handed on was skipped
meanwhile), the lookups of a recovery went on where the host left them
unanswered, the advice of an `INTERRUPTED` receipt and of the guides to run a
command again where an earlier receipt or a saved review stands, and two
tests that passed with their rule taken out (the record read after its name
went to another file, and a second command while one is being admitted,
whose session was looked up). The sixth, a test that left a held lookup
behind where an assertion failed, was fixed with them.

The second review of the corrections (`d499700..b2c233d`) found that five of
the six corrections fixed their point and one did so only in part, and
reported 5 points, all of them to fix before the release by its verdict: the
recovery's cutoff held for the lookups of one run only (each further run of
the same load, and a read after a refused deletion, read again where the host
had left a read unanswered), a test that could not tell a cutoff for all
lookups from one for the lookup that was given up alone, a test whose stopped
lookup could end before the next command took the conversation's place, and
two statements of the architecture that said more than the code does (that
every other command of the conversation is refused while a review is being
admitted, and that a reviewer's session starts nothing also where the lookup
of its agent fails).

The third review of the corrections (`b2c233d..1a8a704`) found that two of
the five corrections fixed their point and three did so only in part, and
reported 5 points. 4 were fixed: a test whose count of lookups depended on
how the timers were dealt with (a pause of the test process could make it
fail on correct code), a test that did not hold that a deletion after the
cutoff is still asked for, the architecture's account of a session that AZPR
knows as its own, which is refused without a lookup, and this record's count
of the previous review's points to fix. One was recorded for a later version:
the eviction that a saved review which a recovery takes up can cause reads a
session after a refused deletion without the recovery's cutoff, as every
eviction does; the architecture says so.

The fourth review of the corrections (`1a8a704..6fc5f90`) found that two of
the five corrections fixed their point, and reported 3 points, all to fix
before the release by its verdict and none in the runtime: a test that could
not show when the lookups stop (a cutoff at the first answered lookup, and a
place that looks up once more after a reply that came after the cutoff, both
passed it), and two statements of the architecture (that the recovery reads
no session of its runs again, where the eviction it can cause does, and that
only a record makes a session known as AZPR's, where one that this process
created is refused without a lookup too). The test now runs on a clock of
the test: a reply before the first deadline lets its place look up another
session, and one after it does not; both variants fail it. The runtime is
that of `da7902d`, which the third and the fourth review of the corrections
read; after the fourth, the person who settled the scope chose to release
with its corrections and no further review.

### Not verified

- Only OpenCode 2.4.2 ran; the source of 2.3.0 was read.
- No review with a real model ran for this release: what changed happens
  around a run, which the fake model shows.
- A state directory shared by several machines, by profiles with other
  databases or across PID namespaces, a machine that loses its power, and a
  claim that cannot be given back because the state directory stopped taking
  writes ran nowhere.

## 0.5.4 after publication (2026-11-28)

- **The tag and the release.** The annotated tag `v0.5.4` points at the
  merge commit `319f502`, whose tree is the candidate `b1b1105` that passed
  the last review. The GitHub Release carries the release notes, the source
  archive and `SHA256SUMS`; the downloaded archive matches its checksum and
  is byte-identical to the archive GitHub makes of the tag. The CI of
  `main` and of the tag passed.
- **The npm package.** `opencode-azure-devops-pr-review@0.5.4` was
  published from a clean export of the tag. The registry's integrity and
  shasum are those of the package built from the tag, the tarball
  downloaded from the registry is byte-identical to it, and `latest` names
  0.5.4. Installed from the registry, the package passed the native smoke
  (129 model requests, 221 Azure DevOps calls), the panel (47, 73), the
  setup (0, 16) and the confirmed update of settings of 0.4.x (0, 7);
  installed from the Git tag, the same four with the same counts. Before
  the tag, the candidate's commit installed from GitHub passed the native
  smoke, the panel and the setup with the same counts, and its source
  archive installed with the installer: the runtime, the prompts and the
  license as in the archive, the settings kept byte for byte by
  `--replace`.
- **On one real machine.** After the release the maintainer's machine went
  from `opencode-azure-devops-pr-review@0.5.3` to `@0.5.4` with the two
  plugin commands, without a restart of its OpenCode service. One
  `/pr-check` there, against Azure DevOps Services, was READY with every row
  `ok`, among them "OpenCode 2.4.2, the tested version" and "Running
  opencode-azure-devops-pr-review@0.5.4". No model ran and nothing was
  written to Azure DevOps.

## 0.5.4 release candidate acceptance (2026-11-28)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.2, with isolated OpenCode profiles and the fake model
and Azure DevOps services. 0.5.4 came as two pull requests: the list of
findings (`bdbc60b`, merged as `2ec43be`) and the output limit with the
release preparation (`a7ea808`). The first part's six terminal UI runs were
made on its `c8cdea6`, after which only documents and unit tests changed. All
15 runs were made on the second part's `9b641c1`, before the first part was
merged into it, on the candidate with both parts (`cef1ee2`), and again on
`a7ea808`, which holds the corrections of the later reviews, with the same
results. The controls ran on copies of 0.5.3 (`f156ce0`) with the new fixture
steps.

0.5.4 changes two things. The terminal panel's list of findings answers to
what is typed by a search of AZPR's own (`byWords`): an ID typed in full
(ASCII letters, a hyphen and digits, which a word such as `UTF-8` is too)
lists the finding of that ID alone, and no row where the list has none; anything
else lists the rows whose title holds every word typed, compared in lower case
with a Greek final sigma taken for a sigma, in the order they are listed. And a
response of a turn that OpenCode records with the finish `length`, the model's
output limit, is the turn's own outcome: `requestReview`
takes nothing of that turn and fails it as `output-limit`. A compaction
attempted in the turn makes it `overflow` instead; a person's interrupt, which
can end the turn by its marker alone, a later response that ended the turn
otherwise (a provider's error, a broken stream) and another failure that its
marker records decide as before, and the error names the cut response either
way. Where a turn fails as `output-limit` and
the session has no usable answer, the runtime splits a reviewer shard of
several files, and a stage that fails as `output-limit` is not run again in a
new session with the same input. No prompt changed (the hash test
holds them), no setting is new, and the package has the files of 0.5.3.

### Offline

- `npm run check` passes, and `npm test` runs 840 tests (833 for 0.5.3), all
  passing. New: the list's search (twelve findings, every ID in either case
  and with spaces around it, the list in reverse order, a summary that names
  another ID, IDs of 0.4.x reviews, an ID that is not offered, words in any
  order and case, a Greek sigma whose lower case depends on where it stands in
  a word, a German sharp s and a Turkish dotless i, `UTF-8`, a level and the
  description beside a title, which are not searched, and the row that applies
  the changes); a turn cut once and continued, cut until OpenCode gave up, cut
  with someone else's message as well, cut in a tool call, cut and then ended
  by a person's interrupt (by its marker alone, or of the response that went
  on), a used-up limit, a refused key, a stream that broke or a provider's
  filter, or by a failure that the marker records (the request that would
  go on refused), each with the cut named in its error, cut with a compaction
  attempted after the continuation, a cut in the turn before or after it and
  a cut whose turn before is gone, and OpenCode's message without a cut; the
  order of the classification; the split of a shard of several files, a
  shard of one file run once, a correction and a follow-up cut on a shard of
  two files, after which the answer before them stands, and a correction cut
  after an answer that was not usable, after which the shard is split.
- Targeted mutations: 14 of the list's search and 17 of the output limit's
  rules, each taking one rule out of a copy or breaking it; each made a test
  fail, and the tests passed again once it was restored.
- No undeclared names in the changed files (a scan with the repository's
  Babel), and the 406 local links and images of the documents resolve.

### On the real host

- **The host fixtures.** All 15 runs passed on OpenCode 2.4.2: the 14 of
  0.5.3 and `host-v2-output-limit.mjs`. The three smoke runs made the requests
  that 0.5.3 made on the same machine (fresh installation 123 model requests
  and 212 Azure DevOps calls, replacement 102 and 182, native 129 and 228),
  with the same result in every step apart from timings; the scale,
  background-summary, decline, panel and setup runs passed with their usual
  counts.
- **The list of findings.** In OpenCode's terminal UI (`host-v2-tui-panel.mjs`,
  installed from source and by OpenCode's plugin manager), typing `F-1` into
  the list of findings listed that finding alone, with its level and without
  a heading, although the words of F-3 hold a "1". The code of 0.5.3 with the
  same fixture fails at that step: OpenCode's own search listed F-1 and F-3.
- **An answer cut by the output limit.** `host-v2-output-limit.mjs` reviewed
  one pull request of two files in one shard, one pass, twice. Where the
  first answer was cut and OpenCode had the model go on, that session
  recorded its cut response with the finish `length`, OpenCode's message, the
  rest of the answer, and a marker of success. Joined as that session
  recorded them, the two make the answer that each half gave for its own
  file, for both files; AZPR took none of it, failed the turn as
  `output-limit` (not for another message) and split the shard, each half
  answered for its own file, and the review was COMPLETE. Where every answer
  was cut, OpenCode gave up after two continuations in each session, with its
  error for the limit on the marker; the shard and each of its halves failed
  once as `output-limit`, none was run again, and the review was INCOMPLETE.
  The code of 0.5.3 with the same fixture fails at its first review: both
  sessions of the shard failed as `transient` ("received another message"),
  and where every answer was cut, the shard ran twice and was not split.
- **What OpenCode does.** Read from the source of OpenCode 2.3.0 and 2.4.2,
  the same in both: a step whose response reached the model's output limit
  keeps the finish `length` on its message, unless OpenCode fails that step
  otherwise (a call in it that a person declined, say), which records
  `error` instead; with nothing else pending,
  OpenCode then writes a message of its own that asks the model to go on and
  runs another step, and when the three latest user or assistant messages
  all ended by the limit, it ends the execution instead, with an error of
  type `output-limit` on its marker; where tool calls of the
  step are pending, it goes on without that message. The plugin API passes a
  list's own search to the select dialog, which shows what it returns, in
  that order, without category headings, and shows a row's category in place
  of its footer. Measured on 2.4.2: the forms the fixtures hold.

### Reviews by a second model

Both pull requests were reviewed by a second model (GPT-6.2 Astra at its
highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone), after a review of the design summary before any
code. Its instructions were the change, its purpose and the host behaviour
the change relies on, with the source of OpenCode 2.4.2 and 2.3.0 and the
measured records; not the results of the checks above. The design review
asked for four changes before code, each within the settled design: a cut
correction or follow-up keeps the answer before it, a provider's HTTP status
decides before the limit, an ID that the list does not offer lists no row,
and a host fixture that counts the sessions of a split.

The list of findings, the first part: the first round, two independent
reviews, reported 6 points, counted once per cause, and all were fixed
(among them: the dating of the host behaviour the list relies on, a fixture
step that took a heading of the preview for a row, and the search described
as one of every word where it searches titles). The second round reviewed
the corrections and reported 4 points, all caused by them and all fixed (a
comparison in upper case that changed a German sharp s and a Turkish dotless
i, an ID told apart only after that). The third round, a full review, found
1 point to fix, in a document, and two tests were added for its minor
points; the fourth found nothing to fix.

The output limit, the second part with the release preparation: the first
round, two independent reviews, reported 18 points, 10 once per cause; 9
were fixed (among them: a compaction in a cut turn whose marker said it
succeeded, a stream that broke after a cut taken for the limit, a fixture
whose continuation sent a new whole answer, and documents that split a shard
after any cut), and one, a debug file name that a failed correction shares
with the first answer, which 0.5.3 has as well and which touches only debug
records, is recorded for a later version. The second round reviewed the
corrections and reported 9 points, all fixed: the error names the cut
response whatever decided the turn, and the documents say that keeping the
answer before it and splitting a shard hold for a turn that fails as
`output-limit`. Four full reviews followed. The first reported 6 points; 5
were fixed (the fixture compares each half's answer for its own file, the
release notes give the form of an ID, the validation record names the commit
of each run), and of the sixth the documents (none says any longer that a
compaction means a full context); the second 4, of which 3 were fixed; the
third 2, both fixed: a failure that the turn's marker records after a cut
response (the request that would go on refused) decides as before, and a
`length` finish can also mean a prompt that filled the model's context
window. The fourth
found nothing to fix. Its two minor points were a doubt about OpenCode
2.3.0, which that version's source settles (its own failure for the limit
reaches the marker as in 2.4.2), and a test for a shard without files,
recorded for a later version. One point that two full reviews named is
recorded for a later version too: where a person's own `/compact` in a
reviewer's session makes a cut turn `overflow`, the split's progress line
says that the shard reached its context limit, the text of 0.5.3 for every
overflow.

### Not verified

- Only OpenCode 2.4.2 ran; the source of 2.3.0 was read.
- No review with a real model ran for this release: an answer of a real
  model rarely reaches its output limit, and the list was measured in the
  real terminal UI with the fake model.
- A response cut in a tool call, and a cut turn that a person's interrupt, a
  compaction or a provider's error ended, ran in the unit tests only.

## 0.5.3 after publication (2026-11-28)

- **The tag and the release.** The annotated tag `v0.5.3` points at the
  merge commit `4e0050d`, whose tree is the candidate `0709bba` that passed
  the last review. The GitHub Release carries the release notes, the source
  archive and `SHA256SUMS`; the downloaded archive matches its checksum and
  is byte-identical to the archive GitHub makes of the tag. The CI of
  `main` and of the tag passed.
- **The npm package.** `opencode-azure-devops-pr-review@0.5.3` was
  published from a clean export of the tag. The registry's integrity and
  shasum are those of the package built from the tag, the tarball
  downloaded from the registry is byte-identical to it, and `latest` names
  0.5.3. Installed from the registry, the package passed the native smoke
  (129 model requests, 221 Azure DevOps calls), the panel (47, 73), the
  setup (0, 16) and the confirmed update of settings of 0.4.x (0, 7);
  installed from the Git tag, the same four with the same counts. Before
  the tag, the candidate's commit installed from GitHub passed the native
  smoke, the panel and the setup with the same counts, and its source
  archive installed with the installer: the runtime, the prompts and the
  license as in the archive, the settings kept byte for byte by
  `--replace`.
- **On one real machine.** After the release the maintainer's machine went
  from the candidate's Git commit to `opencode-azure-devops-pr-review@0.5.3`
  with the two plugin commands. One `/pr-check` there, against Azure DevOps
  Services, was READY with every row `ok`, among them "OpenCode 2.4.2, the
  tested version" and "Running opencode-azure-devops-pr-review@0.5.3". No
  model ran and nothing was written to Azure DevOps.

## 0.5.3 release candidate acceptance (2026-11-28)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.2, with isolated OpenCode profiles and the fake model
and Azure DevOps services. The host fixture runs below were made on the
candidate's commit `4fdab18`, and on `84fa523`, before the first review's
corrections, with the same results; the two controls ran on copies of
`84fa523`, and the unit tests and the targeted mutations on `4fdab18`. The
commits after `4fdab18` change only documents.

0.5.3 ends a turn where the execution that took its prompt ended, also at a
step OpenCode ended by an interrupt: one whose message carries OpenCode's
error "Step interrupted", or, where another error came first in that step,
whose declined call carries OpenCode's decline. `turnState` and
`requestReview` draw that line, and where such a turn fails its stage, the
stage line says `terminal=interrupted`. No prompt changed (the hash test holds them), no
setting is new, and the package has the files of 0.5.2.

### Offline

- `npm run check` passes, and `npm test` runs 833 tests (829 for 0.5.2), all
  passing. New: what ends an execution (a marker, OpenCode's step
  interruption, a declined call where another error came first) and what
  does not (a step OpenCode tries again, a call it stopped, a refusal with
  feedback, other forms); where a turn stands; how `requestReview` ends and
  classifies a turn that a step ended (without a marker, with a marker of a
  stop, a failure or an execution that had nothing to do after it, with a
  notice and a later execution after it, with another error first) and that
  such a step does not stand in for the marker of the turn before, while
  such a turn whose turn before is gone still fails by its own outcome first;
  the
  runtime's hooks after such a step (a request where it is prepared and
  where it is sent, a retry, a native tool, AZPR's tool called through
  OpenCode and directly);
  a correction turn that a decline ended, after which the first answer
  stands.
- Targeted mutations: 13, each taking one of the new rules out of a copy or
  breaking it; each made a test fail, and the tests passed again once it was
  restored.
- No undeclared names in the changed files (a scan with the repository's
  Babel), and the 404 local links and images of the documents resolve.

### On the real host

- **The host fixtures.** All 14 runs passed on OpenCode 2.4.2: the 13 of
  0.5.2 and `host-v2-decline.mjs`. The three smoke runs made the requests
  that 0.5.2 (`d53371d`) made on the same machine (fresh installation 123
  model requests and 212 Azure DevOps calls, replacement 102 and 182, native
  129 and 228), with the same result in every step apart from timings; the
  scale, background-summary, panel and setup runs passed with their usual
  counts.
- **A declined shell request.** `host-v2-decline.mjs` declined a reviewer's
  shell request through OpenCode's permission route in four reviews of one
  pass each. Declined without a message, the step's message carried "Step
  interrupted", no idle marker followed, and the pass FAILED as interrupted
  (`failure=permanent`, `terminal=interrupted`) without another session.
  Where a background command was running, the fixture let it end once the
  next request waited for a person (a gate file), and declined when its
  notice waited in the session's inbox: the decline ended the step as
  before, OpenCode started the next execution at once, and AZPR refused its request before anything
  was sent (`refusedOutsideTurn` 1; two primary requests authorized, none
  after the decline); the pass FAILED the same way. With a finish reason
  that OpenCode does not know in the declined step, its message carried
  that error (`provider.invalid-output`) and the declined call OpenCode's
  decline, and the turn ended there all the same, with the same results.
  Declined with a message, the model received the message as the command's
  result, went on, and the review was COMPLETE. On 0.5.2 the fixture fails
  at its first review (`terminal=missing-idle`); the probe it grew from
  recorded there, after the background command, three authorized requests
  in the declined session and a pass that a new session completed.
- **Controls.** In a copy without the declined call as a sign, the review
  with an unknown finish reason let OpenCode's next execution through, and
  the pass completed after a retry in a new session. In a copy whose
  `turnState` reads markers only, the review after the background command
  let that execution's request through and its answer was written to the
  session, while `requestReview` still failed the turn as interrupted and
  the review was INCOMPLETE. Each fails the fixture.
- **What OpenCode does.** Read from the source of OpenCode 2.3.0 to 2.4.2,
  the same in each: a step's message keeps the first error the step was
  failed with, and the only one of type `aborted` is "Step interrupted"; a
  decline without a message ends its step by an interrupt that OpenCode
  records as a shutdown, which leaves no marker; its text is written only
  while the session's location is open. Measured on 2.4.2: the forms the
  fixture holds.

### Reviews by a second model

The pull request was reviewed by a second model (GPT-6.2 Astra at its highest
reasoning effort through the Codex CLI 0.171.0, in a read-only sandbox on a
clean clone), after a review of the design summary before any code. Its
instructions were the change, its purpose and the host behaviour the change
relies on, with the source of OpenCode 2.4.2 and the measured records; not
the results of the checks above. The design review asked for four changes
before code, each within the settled design: the declined call as a second
sign of a step's end (for a step whose message keeps an error that came
first), no marker after such a step taken for the turn's, the turn's failure
at the scope of a turn, and the turn before left reading its marker. The
first round was two independent reviews of the whole change and reported 14
points, counted once per cause; 7 were fixed before the release (the turn's
own outcome before a missing turn before, the order the fixture tests
resting on timing, and documents). The second round reviewed the
corrections and reported 5 points; 3 were fixed, all in documents. The third
round, a fresh review of the whole pull request, reported 3 points, 2 of
them to be fixed before the release by its account: the README's `shell`
row promised no retry for a declined request, where the inactivity watchdog
can stop the stage first (two shell requests in one step, a long quiet
command approved and the other declined, a short `stageIdleSeconds`); and
the fixture checks a session's messages in an exact order, which fails where
a session's two requests straddle midnight and OpenCode adds an update of
its date instruction between them. Neither was judged to hold the release
back: the first is the watchdog's documented behaviour, which stops that
command without any decline, and the pull request of this record narrows the
row; the second is a test that can fail about once in ten thousand runs and
is recorded for a later version. A first attempt at the third round stopped
at the reviewer's usage limit before it reported anything.

### With a real model

After the last review, on the maintainer's machine: OpenCode 2.4.2 as the
background service, the candidate's commit `0709bba` installed by OpenCode's
plugin manager from GitHub, and Azure DevOps Services. On three test PRs of
the maintainer's organization (1, 35 and 316 changed files), `/pr-check`,
then `/pr-review` with GPT-6 Luna in both passes and the rating by the same
model, and the preview that `--preview` starts after it; nothing was posted.

- Each `/pr-check` was READY with all 12 rows `ok`, among them "OpenCode
  2.4.2, the tested version" and "Running" the candidate's commit.
- Each review was COMPLETE with every changed file reviewed in both passes
  (the 316 files in 13 shards per pass, where one shard's reviewer got its
  follow-up turn and completed), and no session failed.
- The previews of the 1-file and the 316-file PR were PREVIEW ("Nothing was
  posted"). The review of the 35-file PR reported no finding this time, so
  its automatic preview was skipped, as it is for every review without
  findings ("nothing was planned or posted and no model was used").
- From `/pr-check` to the last receipt the runs took 75 seconds, 45 seconds
  and 5.4 minutes.

The machine's settings deny shell, so no request was declined in these runs:
they show that the release runs a review from end to end on the tested host
with a real model, and the decline itself was measured with the fixture.

### Not verified

- Only OpenCode 2.4.2 ran; the source of 2.3.0 to 2.4.1 was read.
- A content filter that ends a step after a tool call was read from the
  source only: OpenAI-compatible responses drop unfinished tool calls then,
  and the fake model speaks that protocol.
- A location that closes while a request waits for approval did not run.

## 0.5.2 after publication (2026-11-27)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.4.2 and tmux 3.2a, in isolated OpenCode profiles with the fake model and
Azure DevOps services, except for the last item.

- **The merged tree.** The pull request was merged with a merge commit
  (`d9b067d`) whose tree is that of the commit the fifteenth review read
  (`46d2750`). CI passed on that commit, on `main` and on the tag.
- **Before the tag.** On `46d2750`: the offline suite passed on a clean
  export (829 tests), the source archive passed the clean-directory
  installation check, the package built from a clean export holds 35 files,
  all 404 local links and images of the 50 Markdown files resolve, and the
  public Git commit, installed by OpenCode's plugin manager, passed the native
  smoke, terminal panel and setup fixtures (129 and 221, 47 and 73, none and
  16 model and Azure DevOps requests).
- **Source archives.** The release's source archive, downloaded again, is
  byte-identical to the one built from the tag, and so is GitHub's own archive
  of the tag. It passed the clean-directory installation check: 23 runtime
  modules, 6 prompts and the license as in the archive, the view's JSX source
  not installed, and `--replace` keeping the settings file byte for byte.
- **The Git package.** `github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.5.2`,
  installed by OpenCode's plugin manager, passed the native smoke fixture
  (129 model and 221 Azure DevOps requests), the terminal panel's fixture (47
  and 73), the setup fixture (no model request, 16 Azure DevOps requests) and
  the update of 0.4.x settings (none and 7), the counts of 0.5.1.
- **The npm package.** The registry's integrity and shasum for 0.5.2 equal
  those of the package built from the tag, which holds the candidate's 35
  files; the tarball downloaded from the registry is byte-identical to it, and
  `latest` names 0.5.2. Installed from the registry, the package passed the
  same four fixtures with the same request counts.
- **The release notes' upgrade, on one real machine.** Before the run with a
  real model, the maintainer's machine went from OpenCode 2.4.1 to 2.4.2 with
  the upgrade commands as the release notes give them (with `sudo` for the
  global install, after a copy of the database that this upgrade does not
  need), and after the release from the candidate's Git commit to
  `opencode-azure-devops-pr-review@0.5.2` with the two plugin commands. One
  `/pr-check` there, against Azure DevOps Services, was READY with every row
  `ok`, among them "OpenCode 2.4.2, the tested version" and "Running
  opencode-azure-devops-pr-review@0.5.2". No model ran and nothing was
  written to Azure DevOps.

## 0.5.2 release candidate acceptance (2026-11-27)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and tmux
3.2a; OpenCode CLI 2.4.2, 2.4.1, 2.4.0, 2.3.2 and 2.3.0 in disposable
prefixes, with isolated OpenCode profiles and the fake model and Azure DevOps
services. The host runs below were made on the candidate's commit
`a74b82f` (the probe of a declined request on `cb509a7`), and the two commits
before it, `d52d209` and `a4b7c50`, gave the same results; the commits after
`a74b82f` change only a unit test, comments and documents, and the offline
checks were run on the last of them.

0.5.2 moves the tested host to OpenCode 2.4.2 after the
[comparison with 2.4.1](#opencode-242-compared-with-241-2026-11-27). Its
runtime changes two texts: the OpenCode row of `/pr-check`, which is `ok`
with a note on another release (it was a WARNING), and the error of a turn
whose admitted prompt is not among its session's messages exactly once. The
tested release is one constant that CI, the installer, CONTRIBUTING and the
README follow, and the smoke fixture accepts image and video generation as
Code Mode tools and checks every private request of its run for their names.
No prompt changed (the hash test holds them), no setting is new, and the
package has the files of 0.5.1.

### Offline

- `npm run check` passes, and `npm test` runs 829 tests (825 for 0.5.1),
  all passing. New: the OpenCode row for the tested release, for another
  release and for a host that reports no version (READY, no WARNING, and no
  review receipt naming either version); a host without a session method the
  review workflow needs (the command fails before STARTED and names it) and
  one without the model catalog (STARTED, then INCOMPLETE naming it); the
  error of a missing or doubled prompt (its text, and that it is not
  retried); the README's badge and Compatibility row, CI and CONTRIBUTING
  against `TESTED_HOST_VERSION`; and the installer's closing message.
- Mutations: 165 changes to `src/`, each run against the test file that
  should catch it, were all caught, 11 of them for this release (the note
  turned into a WARNING or a failure, the tested release left out of it,
  every host taken for the tested one, the tested row without its version, a
  review receipt that names the host's version or the tested one, the review
  workflow without `session.interrupt`, the readiness check without the model
  catalog, the old error text, the error retried).
  8 changes to the README, CI, CONTRIBUTING and the installer, each
  selecting or showing another release, were all caught by
  `tests/release.test.mjs` and `tests/install.test.mjs`.
- No undeclared name in the sources and tests (a scope analysis with the
  repository's Babel); all local links and images of the Markdown files
  resolve. CONTRIBUTING's command for a contributor's host, run as written in
  a copy of the checkout, installed OpenCode 2.4.2.

### On real hosts

- **The tested host.** The 13 host fixture runs passed on OpenCode 2.4.2,
  with the request counts of 0.5.1: smoke fresh 123 model and 212 Azure
  DevOps requests, replacement 102 and 182, native 129 and 228; comment scale
  36 and 125, with debug off 36 and 121; background summary 6 model requests,
  with debug off 12; the terminal panel 47 and 73 in both runs; setup none and
  16, the update of 0.4.x settings none and 7. The smoke's positive control
  found image and video generation as Code Mode tools.
- **What private sessions are sent.** The three smokes ran on 2.4.2 and on
  2.4.1 in copies that record every request body (on 2.4.1 with the
  constant naming it). Compared as in the
  [comparison of the hosts](#opencode-242-compared-with-241-2026-11-27),
  request by request and whole, the private requests are identical on both:
  121, 100 and 127. None of them names image or video generation, and each is
  offered exactly the tools of its role.
- **The controls.** The 9 controls of 0.5.1 failed on 2.4.2 at the step each
  is for, as in the comparison of the hosts, and the new one as well: with
  the context of the quick review naming `generate_image`, the smoke failed
  at its new last check (two quick reviewer requests named), and at nothing
  before it.
- **The probes.** The probes of 0.5.1 gave the candidate on 2.4.2 the
  outcomes 0.5.1 had on 2.4.1: the same stage results, and the same requests
  accepted and refused, apart from timing: in one run of the turn-end probe's
  case `own-m:1` (of the commit `d52d209`) a request the host made after the
  turn's end was refused and counted in the stage record
  (`refusedOutsideTurn`; the probe calls it `refusedAfterTurn`); six more
  runs of that case on both hosts had none, and the stage was COMPLETE each
  time. The take-back probe gave the results of the comparison of the hosts.
- **A declined shell request.** A probe written for this release
  (`decline`, `shell: "ask"`, one pass) declined a reviewer's shell request
  through OpenCode's permission route, with the commit `cb509a7` on 2.4.2 and
  2.4.1 and with 0.5.1 on 2.4.2; in each case the declined turn was the
  pass's first. Declined without a message, the reviewer's execution ended
  with no idle marker and with OpenCode's error ("Step interrupted") on its
  last message, and the pass FAILED as interrupted (`failure=permanent`; it
  was not tried again, and the review was INCOMPLETE). Where a background
  command of the reviewer (approved by the probe) had ended before the
  decline (the probe waited for the command's end and 1.5 seconds more, not
  for its notice), OpenCode started the next execution at once, AZPR
  let its model request through, refused the turn (`The session has no
  complete, successful final assistant response`, `failure=transient`), and
  the pass was COMPLETE in a new session. Declined with a message, the model
  received the message as the command's result, went on, and the pass was
  COMPLETE. The same in all three; see [Known limitations](VALIDATION.md#known-limitations).
- **Another OpenCode.** The candidate unchanged, on OpenCode 2.4.1: `/pr-check`
  READY with every row `ok`, the OpenCode row "OpenCode 2.4.1. Note: AZPR is
  tested with 2.4.2. Reviews run on an OpenCode V2 host that provides what
  AZPR needs; …", and the 10 fixture runs that do not assert the host's
  version (comment scale, background summary, terminal panel and setup) all
  passed. In copies whose constant names the host they run on, the 13 runs
  passed on 2.4.1 and 2.4.0, 10 on 2.3.2 and 9 on 2.3.0, stopping where 0.5.1
  stopped: the three smokes at the step for a used-up workspace limit, which
  these releases do not report as such, and on 2.3.0 also the background
  summary run with debug on, since 2.3.0 writes no background summary by
  default. This shows no support of every 2.x release.

### Reviews by a second model

The pull request was reviewed by a second model (GPT-6.2 Astra at its highest
reasoning effort through the Codex CLI 0.171.0, in a read-only sandbox on a
clean clone), after a review of the design summary before any code. Its
instructions were the change, its purpose and the host behaviour the change
relies on, with the source of OpenCode 2.4.1 and 2.4.2, the OpenTUI releases
they pin and the measured records; not the results of the checks above. The
first round was two independent reviews of the whole change, the next two
reviewed the corrections, and from the fourth on each round was a fresh
review of the whole pull request. They reported 26 points (the two reviews of
the first round, counted once per cause), 19, 6, 9, 4, 6, 5, 4, 3, 4, 2, 6, 2,
4 and 2. Every point was checked against the code and, where it concerned the
host, against OpenCode's source. The code changed after the first two rounds
and a unit test after the third; from the fourth round on, every correction
was to comments and documents (the sixth round's finding of a turn without
its end marker after a declined shell request became a known limitation, by
the maintainer's decision). Two passages kept drawing points about
OpenCode's own behaviour, the turn after a declined shell request and a
prompt taken back; after the eleventh and the fourteenth round each was
written as a general statement of what is certain. The later rounds found
nothing wrong in either statement; the fifteenth round's first point
concerns an aside next to the first one.

The fifteenth round named two points, one of them to be fixed before the
release: the architecture page said in passing that a shell request asks a
person with `shell: "inherit"` as with `"ask"`, where with `"inherit"` only a
command that OpenCode's own rules ask for does. Every place where the setting
is chosen says that correctly, the runtime does what they say, and the page is
not part of the npm package, so the point was judged not to hold the release
back: 0.5.2 was released with that sentence, and the pull request of this
record corrects it, together with the other point (the decline probe waited
for the background command's end and 1.5 seconds more, not for its notice).

### With a real model

After the fifteenth review, on the maintainer's machine: OpenCode 2.4.2 as
the background service, the candidate's commit `46d2750` installed by
OpenCode's plugin manager from GitHub, and Azure DevOps Services. On three
test PRs of the maintainer's organization (1, 35 and 316 changed files),
`/pr-check`, then `/pr-review` with GPT-6 Luna in both passes and the rating
by the same model, and the preview that `--preview` starts after it; nothing
was posted.

- Each `/pr-check` was READY with all 12 rows `ok`, among them "OpenCode
  2.4.2, the tested version" and "Running" the candidate's commit.
- Each review was COMPLETE with every changed file reviewed in both passes
  (the 316 files in 13 shards per pass), no session failed, and the
  duplicate check refused no merge. One shard's answer had a JSON slip that
  the runtime repaired, which that review lists among its warnings.
- Each preview was PREVIEW ("Nothing was posted").
- From `/pr-check` to the preview's receipt the runs took 75 seconds, 55
  seconds and 5.6 minutes.

This shows that the release runs a review from end to end on the tested host
with a real model; it says nothing about the findings themselves.

### Not verified

- A real Claude Code program, OpenCode's experimental flags (`machines`,
  `mcp_skills`, `compaction_jobs`), the delivery of phone notifications,
  key presses in a real terminal (the take-back was driven through the routes
  the terminal UI calls), the desktop app, macOS and Windows.

## OpenCode 2.4.2 compared with 2.4.1 (2026-11-27)

The baseline is OpenCode 2.4.1, the tested host of 0.5.1 and the last
version studied ([OpenCode 2.3.1 to 2.4.1 compared with 2.3.0](#opencode-231-to-241-compared-with-230-2026-11-24-to-26)).
OpenCode 2.4.2 was released on 2026-11-26 (tag `v2.4.2`, commit
`fc31a4853`).

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3 and tmux 3.2a. OpenCode
CLI 2.4.1 and 2.4.2 were installed into disposable prefixes; both binaries
embed Bun 1.4.4 (`BUN_BE_BUN=1 opencode --version`), and 2.4.2 moves from
OpenTUI 0.9.4 to 0.9.9. Every run used isolated profiles and the fake model
and Azure DevOps services; no real model or Azure request was made. The
upstream source of both tags (184 commits) was read for each host behaviour
AZPR relies on: every fact in `src/host.mjs`, the hooks of `runtime.mjs` and
the calls of `session.mjs`. The 47 entries of 2.4.2's release notes were
read against it. The study ran AZPR 0.5.1 (tag `v0.5.1`) in two copies whose
`TESTED_HOST_VERSION` names the host each ran on, since the smoke fixture
asserts that version first; the smokes of both copies also recorded every
request body, and their control for image and video generation was changed
as the next rows say. Each row says on which versions it was measured;
"source" means read in OpenCode's code and not run. What 0.5.2 itself was
run on is in [its acceptance](#052-release-candidate-acceptance-2026-11-27).

| Check | Observed |
| --- | --- |
| The fixtures of 0.5.1 | 13 of 13 on 2.4.1. On 2.4.2, 10 of 13: the three smokes stopped at their positive control that an ordinary conversation is offered image and video generation (next row); with that control accepting either form, 13 of 13. Each fixture sent the same number of requests to the fake model on both. |
| Image and video generation | 2.4.2 registers `generate_image` and `generate_video` as Code Mode tools (source): an ordinary conversation is offered `execute`, and the Code Mode catalog in its system text lists the two (measured). A private session has `execute` denied, so the host lists Code Mode tools directly, and AZPR's allowlist leaves them out (source, the same on both). Measured in the bodies of all requests of the three smokes on both hosts: none of the 348 private requests names either tool anywhere, the ordinary conversation's requests do, and every private request is offered exactly the tools of its role (the 9 of the reviewers' allowlist to reviewers, duplicate checks and planners; none to the rating). |
| Model requests | The same bodies (354 requests on each host) were compared request by request, grouped by what a request is for (told by its payload, so that the native smoke's first-setup review counts as private although its model also serves an ordinary conversation) and by model. Each request is compared whole, its keys sorted and its messages, tools and parts in their order; only values are normalised: the run's own fixture directory and copy of the tree (known from where its capture lies), ports, dates, times and host versions are replaced, and the IDs of sessions, messages, parts, tool calls, runs and run directories are numbered in the order the request first names them; the PR's commit SHAs and other long hex strings stay as they are. Within a request, which result answers which call and which review is named where count; which run or review two different requests name is not compared. A capture that already holds one of these placeholders is refused; none did. The 348 requests of private sessions are identical on both. The ordinary conversation differs in the tools of the row above and in what 2.4.2 tells a model of Code Mode (the description of `execute` and the catalog). The comparison was checked on changed copies of a recorded run: each of a tool offer dropped from a request or moved to another, two tool results or two answers exchanged between requests, a tool result's call field renamed, two results that answer each other's call, lines put right before a run's path and a reviewer request that names another HEAD commit is reported as a difference of its group; a copy that only orders a message's keys otherwise compares equal, and one in which a result names a placeholder as its call is refused. Earlier forms of the comparison (by parts; with field names normalised as well; with paths matched by pattern; with long hex strings numbered) missed some of these. |
| The controls of 0.5.1 | Each of the 9 controls takes one rule of 0.5.1 out of a copy and runs the fixture step it is for. On 2.4.2 each failed at that step, as on 2.4.1 in the 0.5.1 acceptance: with the system parts left as they were, or the host's form no longer recognised, the step for the configured instruction file; with what the host wrote left in the requests, the nested file; without the refusal of one of AZPR's commands sent as a prompt, that prompt (HTTP 200 and a user message), also before a first setup; without the limit's type, the usage limit (the step's own error: the provider was asked again after it reported the limit); with rows of 2,900 characters, the read (a row cut at 2,000); without the reading of the session's messages, the step for the session's own word; and with a made-up release taken for a click again, the panel's step. So 2.4.2 still does what these rules are for, and the rules still hold. |
| The probes of 0.5.1 | Instruction loads beside a read file (`n1`), the Claude Code provider's instructions option (`ca`), commands in the background (`shell`), the end of a turn at its edges (`turn-end`) and an instruction update (`upd`), on both versions: the same stage results, and the same requests accepted and refused. One case depends on timing: where the probe schedules a background command's end 8 ms after the model's last answer (its case `edge:8`), the host starts an execution for the command's notice, which AZPR refuses, and the report AZPR left for the session's model was delivered into the session within that execution in 2 of 5 runs on 2.4.2 and in none of 5 on 2.4.1, where it stayed in the inbox; the notice itself is in the session's history on both. The stage results are the same, and the panel reads a report from the messages as well when the inbox has none. Planning a review of 0.5.0 after the upgrade (`a5`), going back to 0.5.0 (`goback`) and a shell approval (`shell ask`) on 2.4.2: as on 2.4.1 in the [0.5.1 acceptance](#051-release-candidate-acceptance-2026-11-26). |
| Background summary | In the background-summary fixture AZPR refused the summaries the host asked for in the session of the reviewer that completed: one per run on 2.4.0 and 2.4.1 (also in the ten runs of the 0.5.1 acceptance), two per run on 2.4.2 (two runs), as on 2.3.2. The fixture counts that session's refusals, not when the host asked. No request reached the model, and the review was COMPLETE. The change was not traced to a single commit. |
| A prompt taken back | A person can take a prompt back in a session: OpenCode 2.4.2's terminal UI can do so on Esc pressed twice before the model answered, and `/undo` can (2.4.1 and 2.4.2). Once OpenCode carries the take-back out, the prompt is gone from the session's messages. `/undo` can also change files in the working directory (source; the probe ran with snapshots off). Measured on 2.4.1 and 2.4.2 by calling, in a reviewer's session, the routes the terminal UI calls for the double Esc, in its order (`probe-undo`), against a plain interrupt: AZPR read the session before the prompt was gone, so the pass FAILED as interrupted (`failure=permanent`) in all four runs, with the same receipts and stage records. The other order, the prompt gone before AZPR reads the session, was not produced: the turn then fails as well, with the error that 0.5.2 rewords. The key presses themselves were not sent in a real terminal UI. |
| Phone notifications | New in 2.4.2 (source, `packages/core/src/push/`): OpenCode's mobile app registers a phone, and OpenCode sends it a notice through OpenCode's own relay when a top-level session's execution ends ("Finished" after one that succeeded with a model step, "Failed" after one that failed, none after an interrupted one), when a model asks a question and when a permission is requested. A phone newly registered without settings gets everything (`all`; a registration renewed without settings keeps the phone's earlier settings); `attention` keeps only questions and permission requests, and a session can be muted. AZPR's private sessions are top-level sessions, so one review can send a notice for each of them. The server's plugin interface has no access to these settings; a terminal UI plugin's client does (`experimental.push`), and AZPR's terminal part leaves them alone. Not measured: the host accepts only two relay addresses of OpenCode's own, so a local receiver could not register. |
| Permissions and tool visibility | 2.4.2 evaluates permissions with a new policy (source): as before, the last matching rule decides for each resource of a call, and a call with several resources (a compound shell command, say) is denied where one of them is denied and asks where one asks; new, a tool is left out of a request when the host can establish that every outcome of its action is a denial, a conservative check that can keep a tool listed whose every call is denied. AZPR's rules hide the same tools under both readings; measured, each private reviewer is offered exactly its allowlist, and a call is refused where it is made, as before. |
| Plugin interface | The session methods, message types, hooks and events AZPR uses, the error of a missing session, the plugin list and the registration of commands and agents are unchanged (source). New: the Promise adapter's calls of the host's endpoints honour a `signal` in an options object given as their second argument (`{ signal }`; the plugin RPC adapter already did); AZPR passes none. An agent can carry `instructions`, which become an instruction source of their own; AZPR's roles carry none, and such a source would be left out of private requests like the other sources of a conversation's place. |
| Experimental flags | A session working directory with a `cd` tool and its own instruction files (`machines`), skills loaded from MCP servers (`mcp_skills`) and a compaction record of subagents and background work (`compaction_jobs`) are off in release builds (source); not run. |
| Terminal UI | The JavaScript with which OpenTUI 0.9.9 handles the mouse is the same as in 0.9.4, and the dialog interface plugins use is unchanged (source). Its native input parser now delivers a release that a terminal reports as button 3 while a button is held, which 0.9.4 dropped (source; a terminal that reports so, ConEmu for one, was not tried). Measured on 2.4.2: the panel fixture (2 runs) and the setup fixture (4 runs, the confirmed update of 0.4.x settings among them) as on 2.4.1, and the `click` control above. OpenTUI 0.9.4 to 0.9.8 could crash while laying out a Markdown list (upstream issue 65766), fixed in 0.9.9; whether the panel's documents could reach that path was not established. |
| Database | No migration is added: 64 on 2.4.0, 2.4.1 and 2.4.2 (source). Going back from 2.4.2 to 2.4.1 needs no restored database. |

Host behaviour that the candidate dates "OpenCode A to the tested version"
was checked on 2.4.2 as follows ("fixture" and "control" are the runs
above; "source" the reading of both tags):

| Behaviour | Checked on 2.4.2 by |
| --- | --- |
| A request's instruction part, built from sources kept as `{ key, text }` and joined with a blank line; what the host adds for a conversation's place to every request | `ca` probe; `parts` and `form` controls; the request comparison |
| The message the host leaves after a native read beside an instruction file, and the files its metadata names | `n1` probe; `hide` control |
| The host's update of an instruction source, a `system` message | `upd` probe |
| The prompt among the session's messages with its nonce, from the execution that takes it; one idle marker per execution, but none for an end the host records as a shutdown: its own, and the end of a step after a person declined one of its tool calls without a message | `turn-end` probe; `look` control; source for the shutdown; the `decline` probe (2.4.1 and 2.4.2) for the declined step |
| The notice that a background command ended, with the shell's ID and state | `shell` probe |
| A session's messages in a request: every user message with the ID of the stored one | source (`packages/core/src/session/runner/to-llm-message.ts` builds each user, synthetic and skill message with its stored ID before the hooks run); `hide` control, for the ID of a load |
| The native read returns at most 2,000 characters of a line | `rows` control |
| Compaction in a turn once the context reaches the window less the larger of 15 % of it and, for a window of at least 32,000 tokens, 16,000 tokens, where no buffer is configured (the fixtures' windows of 64,000 and 100,000 tokens: 16,000) | source; the comment-scale and background-summary fixtures |
| A command that throws answers `CommandExecutionError`, which the protocol sends with HTTP 500 | the smoke's step for a mode without models (the error, and that the answer is no success); source for the status |
| Commands that change after loading are announced without their location | source (the terminal UI's handling and the generated client are unchanged); the setup fixture |
| A startup prompt can reach a conversation as an ordinary prompt (`opencode --prompt`) | source (unchanged); `early` and `stray` controls |
| The plugin list names a second AZPR entry as a duplicate plugin ID | the native smoke's duplicate-entry step |
| Answer text and reasoning are published as delta events, what is pending every 100 ms and when a part ends, and of a tool call's input only its start and its end | source (also 2.0.0 and 2.3.0); the smoke's inactivity step, for an answer that streams text for longer than the window |
| Bun 1.4.4 | both binaries (`BUN_BE_BUN=1 opencode --version`); the smoke's proxy and CA steps |
| The error of `session.get` and `session.remove` for a missing session | source |
| A conversation nobody named has no stored title (the terminal UI labels it "New session", its session list with the time it was created) | the smoke's naming step; source for the labels |
| An agent's default `external_directory` permission is `allow` | source |
| Image generation offered to an agent that does not deny it (2.2.2 on; named `generate_image` from 2.4.0), and video generation (2.4.0 on), as Code Mode tools from 2.4.2 | the smoke's positive control |

## 0.5.1 after publication (2026-11-26)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.4.1 and tmux 3.2a, in isolated OpenCode profiles with the fake model and
Azure DevOps services.

- **The merged tree.** The pull request was merged with a merge commit whose
  tree is that of the candidate's last commit. CI passed on that commit, on
  `main` and on the tag. That commit adds only the record of the reviews to
  the commit the last review read (`591b16a`): the code and tests are those
  the thirteen host fixture runs passed on.
- **Before the tag.** On the candidate's last commit: the offline suite
  passed on a clean export (825 tests), the source archive passed the
  clean-directory installation check, the package built from a clean export
  holds 35 files, all 376 local links and images of the 49 Markdown files
  resolve, and the public Git commit, installed by OpenCode's plugin manager,
  passed the native smoke, terminal panel and setup fixtures.
- **Source archives.** The release's source archive, downloaded again, is
  byte-identical to the one built from the tag, and so is GitHub's own archive
  of the tag. It passed the clean-directory installation check: 23 runtime
  modules, 6 prompts and the license as in the archive, the view's JSX source
  not installed, and `--replace` keeping the settings file byte for byte.
- **The Git package.** `github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.5.1`,
  installed by OpenCode's plugin manager, passed the native smoke fixture
  (129 model and 221 Azure DevOps requests), the terminal panel's fixture (47
  and 73), the setup fixture (no model request, 16 Azure DevOps requests) and
  the update of 0.4.x settings (none and 7).
- **The npm package.** The registry's integrity and shasum for 0.5.1 equal
  those of the package built from the tag, which holds the candidate's 35
  files; the tarball downloaded from the registry is byte-identical to it, and
  `latest` names 0.5.1. Installed from the registry, the package passed the
  same four fixtures with the same request counts.
- **The release notes' upgrade, on one real machine.** The maintainer's
  machine went from AZPR 0.5.0 to 0.5.1 with the two plugin commands and then
  from OpenCode 2.4.0 to 2.4.1 with the upgrade commands as the release notes
  give them (with `sudo` for the global install): the backup directory holds
  the database, the background service came back, and one `/pr-check` there,
  against Azure DevOps Services, was READY with every row `ok`, among them
  "OpenCode 2.4.1, the tested version" and "Running
  opencode-azure-devops-pr-review@0.5.1". No model ran and nothing was written
  to Azure DevOps.
- **The earlier release's text.** The correction note that this release adds
  to the 0.5.0 release notes is now in the published text of the v0.5.0
  release; nothing else of that text changed.

No review with a real model ran for this release; see the
[release candidate's acceptance](#051-release-candidate-acceptance-2026-11-26)
for what was verified and what was not.

**OpenCode 2.4.2** was published on the day of this release. It is not the
tested version, and nothing is claimed for it: the
[comparison of the hosts](#opencode-231-to-241-compared-with-230-2026-11-24-to-26)
ends at 2.4.1, and 2.4.2 was neither read nor compared. On 2.4.2,
`/pr-check` shows the OpenCode WARNING row. One run of the thirteen host
fixtures on 2.4.2, with the tagged tree and its tested version set to 2.4.2,
says this much: the ten runs of comment scale, background compaction, the
terminal panel and setup passed, and the three smoke runs stopped at a
control of the fixture itself, that an ordinary conversation is offered
`generate_image` as a tool of its own. OpenCode 2.4.2 runs image and video
generation inside Code Mode instead (its release notes). The steps of the
smoke fixture after that control did not run on 2.4.2.

## 0.5.1 release candidate acceptance (2026-11-26)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.4.1 and tmux 3.2a, with isolated OpenCode profiles and the fake model and
Azure DevOps services. No review with a real model ran on this candidate.

0.5.1 moves the tested host to OpenCode 2.4.1 and changes what the
[comparison of the hosts](#opencode-231-to-241-compared-with-230-2026-11-24-to-26)
found. `host.mjs` has the tested version, the workspace limit among the
used-up limits, the length of a line the host's read returns, and what tells
the host's parts and messages apart and where a turn stands
(`withoutPlaceInstructions`, `claudeInstructions`, `isInstructionLoad`,
`isInstructionUpdate`, `hostInstructions`, `withoutHostMessages`, `promptOf`,
`turnState`). `runtime.mjs` reads a private session's messages before every
request, in its `context` hook: the request is the turn's only while the
turn's prompt, known by the nonce it was sent with, is among them and no idle
marker follows it; and what the host wrote of instructions into the session
is taken out of the request by that record, where the request holds it as the
host builds it: plain data, asked of each object's own properties (the forms
were read on OpenCode 2.3.0 and 2.4.1 from the requests themselves). Anything
else stays as it is, and no request is refused for what it holds. The stage's record counts two things it can see while a
request is prepared: system parts that could not be told apart, and a message
that still has a loaded file's ID without being that file as the host builds
it. That is no account of what went out: a text that was moved elsewhere is
not looked for, and a request that is counted may still be refused when it is
sent. What follows a request (the request
itself, a retry, a tool call) needs a request of the same turn that was
looked at so, and what a session read is what the assistant messages of its
accepted turns asked for. It keeps the place's
instructions out of private requests, takes AZPR's tools out of the requests
built outside a turn, refuses one of AZPR's commands that arrives as a
prompt, and puts the report into the last stage of the pipeline that did not
fail. `session.mjs` ends a turn at the first idle marker after its prompt,
looks at what reached the session since the turn before, judges a turn by its
own outcome first, and takes neither what the host wrote of instructions (its
updates, and the files it loaded after a native read of the session) nor the
notice of the session's own background command for someone else's input.
`comment-data.mjs` writes rows that fit (`pageRows`), in a pages file of this
version's own name and one layout (`pagesOf`), and makes a stored value ready
when it is put and each time a reference that a review saved is handed out
(`handed`): its object is what its name says by its bytes, and its pages are
there as this version writes them. The pages an earlier version wrote are
left as they are, and a value that has none of the earlier name gets these
rows under it too where a hard link can be made, for a review that is
commented on after going back to such a version.
`attribution.mjs` orders the stages (`stagesInOrder`), and `tui-view.jsx`
tells a made-up release from a click (`hold`). No prompt changed (the hash
test holds them), no setting is new, and the package has the files of 0.5.0.

### Offline

`npm run check` passes, and `npm test` runs 825 tests (783 for 0.5.0), all
passing. The new ones:

| Tests | What they establish |
| ---: | --- |
| 8 | The host's forms (`tests/compatibility.test.mjs`): the instructions part is rebuilt from the date and the environment, without changing the parts that were handed over, and comes back as it was when nothing can be left out; no such part, two of them, a text that is not its sources joined or sources of another form are not told apart. What a hook added to the part, to its metadata or to a source in plain sight stays with them where the part is made anew; a list of parts, a part, its metadata or a source that is no plain data (an array or an object of a class of its own, a field that is not listed or stands under a symbol, a value behind an accessor, an object that answers for another) is not looked into, nothing can be told apart then, a part of another plugin's that refuses to be read is left where it is, and nothing of a part's own is called; a value that was revoked, which throws at any question, is asked none, as a list of parts, as a part or inside its metadata; and where no source of the part stays, it goes only when it holds nothing but what the host gave it (a mark on the part, on its metadata or beside the sources leaves everything as it is); and a source that goes takes what it holds with it, so a mark on one that would go leaves everything as it is too, while a mark on one that stays, stays with it. A part of AZPR's own is added after the parts as a new list where they are an ordinary one, also one that cannot be changed, and none of the list's methods is called; where they are not, nothing is made of them. The Claude provider's option is the text that plain options hold of their own, also where it cannot be written (whether it can be emptied is what writing it answers): nothing where it stands behind an accessor (which is not asked), is inherited, of another kind, or in options that answer for another object. A tool is taken out of a request's list where the list is an ordinary object and lets it, and the filter says whether one that is not wanted is left: in a list that cannot be changed, with a tool that cannot be taken out, or in a list that answers for another object, which is asked nothing; what a hook keeps on the list unlisted is no tool and is left where it is. Options that are an object of a module's exports, which says of each export that it can be written and takes no value, are no plain data, like options of a class of their own or with something unlisted. An instructions part of another kind than text, or of none, is not the host's. The places of a request are taken once from the event's own descriptors, with whether each can be given another value: one that cannot be written still holds its value, one behind an accessor is not asked, one that is not listed is not looked at, both are said to be unread and are not written, and an event that answers for another object, or inherits them, has none. What the Claude Code provider keeps for a request is its sources but those two, joined. In a session's messages a load of instruction files is a synthetic message with an ID that names its paths, whatever its text, and an update a `system` message with an ID and a text, however the host marks it; what a request holds of them is neither. A load is the host's only after an assistant message of the session called the native read tool: not in a session that did not read, before its read, after the calls of other tools, or after a person's message that names the tool; an update needs no call. A request loses both where it holds them as the host builds them, by the session's record: the user message with a load's ID and its text as one plain text part, with the stored message's metadata (the same data, whatever plain objects hold it and in whatever order of keys) or without it and with no other field, and a system message of the host's form, its role and its content and nothing more, that holds exactly an update's text, every copy of it, with as many of two updates of one text counted as the request held; another hook's system message and a message that a hook added stay; the request that was handed over is not changed, and a session without such messages gets its request back as it is. What is not such a message as the host builds it stays as it is: a message with a load's ID whose text is a string or in two parts, whose text part carries another hook's mark, which itself carries a field of another hook's or metadata that is other data than the stored message's (a mark more, other files, nothing, a list of files with an empty place more or a place without a value, keys that are only inherited, a value that is no plain data, a list of files that is an array of a class of its own or carries something more), whose content is such an array or carries something more, whose text part or the message itself is an instance of a class, which has a field that is not listed, one under a symbol or one that is an accessor, whose content stands behind an accessor, whose ID, content, text or a place of whose list of files is not listed, or whose content, text part or metadata answers for another object, to which something was joined, of another role, with a part that is no text, or without content, and the result says so for the record; a load under another ID, without one or joined to the prompt, and an update written as a plain string, with another hook's mark on the message or on its text part, with a name, an ID or tools, with a field that is not listed or stands under a symbol (on the message or on its text part), with a content that is an array of a class of its own, with a text behind an accessor, a role or a text that is not listed, one that answers for another object or refuses to be read (as a load that does: nothing says what it is), or with something added, of which nothing says what they are; an update that is an instance of a class, as the host builds it, is taken out. The list of messages is looked at like everything in it: one of a class of its own, with something more on it, with an item behind an accessor, one that answers for another object or was revoked, and something that is no list are left whole (the very list comes back), counted, and asked nothing; where nothing is taken out the list that was handed over comes back; and a message, a content, a text part, metadata or a list of files that was revoked is something that is not the host's, with nothing thrown. Looking at a message calls nothing of its own and changes nothing: an ID that would work itself out when asked is not asked and stays to be worked out, and an object that answers for another is asked nothing. For a request as the host builds it from a session's messages, what is taken out is exactly what `hostInstructions` names, whatever plain data a load's metadata is (as the host writes it, other data beside the files, two hundred levels deep and two hundred thousand): metadata is compared to its end. A message of a load's form in a session that did not read natively stays like anyone's message. A turn's prompt is the session's one message of a person's type that has the turn's nonce and an ID (another type, no ID, two such messages or no nonce: none), and the turn stands before it, runs, or has ended at the first idle marker after it. In an existing test: only a whole version that names a release of 2.0.x to 2.2.x says that a host queues a message for a stream that broke; a host that does not say its version, a development build and a text that is no version (a number with a leading zero, an empty suffix, a missing number) are taken for a host that retries the step. |
| 14 | The hooks (`tests/runtime.test.mjs`). A private request keeps only the date and the environment, loses the loaded instruction file and the update and keeps a change of effort; an option of the Claude provider's name on another provider's request changes nothing of that; an ordinary session's request is untouched. For the Claude Code provider the sources are left out, and its option emptied, only where the option holds exactly what they give: written another way, with a source more or less, missing, not a text, holding something where nothing is to leave out, in options that cannot be written, or behind an accessor (which is not asked), the parts and the option stay and the stage record counts the request; and a request whose list of tools another plugin froze goes on with the list as it is. A place of a request that cannot be written leaves the request as it is there: messages that cannot be replaced stay whole while the parts are still made lean, parts that cannot be replaced stay while the messages are still taken out, a frozen event keeps both, a place behind an accessor is not asked, and a list of tools that answers for another object, was revoked, cannot be changed or stands behind an accessor keeps its tools; every such request goes on, and the stage's record counts it (`placeInstructionsNotToldApart`, `toolsLeftListed`). The two writes for the Claude provider are made together or not at all: with an event whose places say they can be written and take no value, the option that was emptied holds its text again. Only what was written is recorded as left out: a session whose one such request could not take new parts names no source. Parts in a place that a hook made unlisted stay as they are too. A planning session that was told to finish without tools, whose list of tools could not be emptied and whose parts could not take the note, goes on, has both counted (`toolsLeftListed`, `notesNotAdded`), and is refused the tools it calls all the same; its tools are taken out of the list that is there, which stays the same list with what a hook keeps on it that is no tool (something unlisted, something under a symbol). In an existing test: once a planning page has failed, the page that is still running is asked for no correction, also not for an answer that cannot be read, and that from the moment the stage knows of the failure: the other page answers, and its stage ends, while the failed session's stop is held open; such an answer gets its correction turn as long as no page has failed, also where a page's failure is tried again in a new session and the preview is planned. What the host wrote of instructions is taken out of a request where it is as the host builds it: with the update twice, with neither among its messages, with a user message that a hook added, and also where a hook dropped or repeated the turn's prompt, the request goes out without them, and the stage's record counts the load and the update; the same in a correction turn, for a load of the turn before. What another hook changed goes out as it is: a load with something joined to it, with its text as a string or in two parts, or as another role, stays and the record counts the request among those not told apart; a load under another ID or joined to the prompt, and an update as a plain string or with another hook's mark, stay with nothing counted; the request the host builds next is as always, and the review is COMPLETE. An update, and a load after the session's own native read, end no turn; a message without the host's list of paths, and one of the load's form in a session that did not read natively, are someone else's and fail it; AZPR's own prompt is no load, whatever another hook wrote on it. A private session gets a request and a tool only while a turn is open: between two turns the hook refuses a request, the tool hook a call and AZPR's own tool its execution, and nothing is read. At the end of a turn (the fixture's host leaves its marker as OpenCode does): asked again before the marker, because input reached the session while it was going idle, the turn goes on, and what it reads counts where an assistant message of the turn asked for it and not where a call names no message; asked again after the marker, with the wait for the session still pending, the session gets no request, no retry and no tool, and nothing is read. A request that the host built before the turn's prompt became a message is refused, like a model request, a tool call, AZPR's own tool and a retry at that moment, and the turn's own request then goes through. Where the session's messages cannot be read the request is refused and counted as that, not as a request outside a turn, and the pass runs again in a new session; a look that fails in the middle of a turn, and a request for another model than the session's, also end what an earlier request of the turn allowed, so that the session gets no tool and no retry until a request is looked at again, and so does a request that is sent without having been prepared (in an existing test), while a summary that the host attempts beside the turn is refused and ends nothing; a host whose prompt hook does not say which message the prompt became works like any other. What a session read is what its accepted turns read: a file that AZPR's tool returned in a correction turn counts when that turn's answer is taken, not when the turn fails after the read, not when the call names the assistant message of the turn before, and not when the host ran no hook for the turn's request, whose answer is not taken. A file that a reviewer reads in several windows, and whole after them, is saved for comment planning once, by the first of them, and two windows that are read at the same moment share that save: the file's text is hashed for one put. A message that asks the model to continue an interrupted answer, which hosts before 2.3.0 queued, is joined on such a host and is someone else's on 2.3.0, on 2.4.1, on a development build and on a host that does not say its version. A prompt that the host admits after the call that sent it has ended (the inactivity watchdog stopped the stage while the host was slow) is refused and no model is asked: before the prompt hook because the prompt is no longer waited for, inside it because the hook's read of the session ends with the stage; and a request that was prepared before the stage was stopped is not sent. One of AZPR's commands sent as a prompt is refused with a notice, for each of its eight commands; a question about a command, a longer name, an unknown name, an indented example and a command after a blank line or a tab are not. A hook that cannot be registered fails the load, also one for the requests built outside a turn. The receipt lists the passes in their order and the report goes to the last of them. |
| 8 | The turn (`tests/session.test.mjs`): a turn ends at the first idle marker after its prompt, whatever came before it: a marker right after the prompt is the end of the prompt's own execution (interrupted, failed, or with nothing answered), what another execution wrote afterwards is not the answer, and the turn keeps the outcome its own marker says. A follow-up turn is looked at from the idle marker of the turn before: someone else's message between the two turns fails it like one after the prompt, the end of an execution the host had begun there and the notice of this session's own command do not, a session's first turn is looked at from the session's beginning, and the turn before must still be where it was. What the host wrote of instructions is no step of a turn and no one else's input, wherever it stands: a load after a native read of the session, an update between two steps, between a step that broke and its retry and after the answer, both in an earlier turn, and both after the turn's marker; someone else's message beside it still fails the turn, and it excuses nothing else (a step that broke still needs its retry, and a turn without a marker is unfinished). A message of the load's form in a session that did not read, before its read, after another tool's call, or after the marker of a turn without a read is someone else's. A turn that did not succeed fails by its own outcome, whatever else reached the session: a used-up limit or an interruption keeps its failure with someone else's message before the prompt, in the turn or after it, and a turn that succeeded with such a message is refused for the message. The caller is told that the session is idle before anything is read, and the session's messages are read last. In existing tests: the continuation message of the earlier hosts is someone else's where the caller consents to retried steps alone, also after an update of the instructions. The notice of the session's own background command is no foreign input, whether the command completed, was cancelled or ended in error, also between a step that broke and its retry; a notice after the turn's marker leaves the answer before it, whatever the woken turn's outcome and whatever else of the host's lies between. A notice for a shell the session did not start, one before its call, one of another tool's or of a call that ended in the foreground, one without the host's marks, one that does not say the command ended, and a second one for a shell (in the turn, in a later turn, between two turns, after the turn) are foreign; the notice of a command that an earlier turn started is the session's own, in the later turn and between the two. On a host of the earlier protocol, an answer that the host continued ends with the message that completed it: where the notice of the session's own command woke the model once more, the later answer is the turn's and stands alone, with the recovered stream counted; where that later answer's stream broke and was continued as well, both recoveries are the host's and the answer is joined of its own fragments only; an earlier answer that the model began anew is counted as a restart though it is not the answer that stands; one answer may take several continuations; and where that notice is the last thing before the marker, or lies inside the recovery, the completed answer is joined of its fragments; on a host that retries steps the continuation message stays someone else's, fragments without the answer that ends them are no recovery, and a later answer that failed fails the turn. And the workspace limit is named and not retried. |
| 9 | Rows and stored values (`tests/comment-work.test.mjs`): for prose, code, one long line, quotes and backslashes, control characters and surrogate pairs, every row is at most 1,900 characters as written, the rows are the value, each continues the one before and none splits a pair; a row ends at a line break in its second half; an empty value has no row and an empty pages file, and an index of no observation is an empty value; and the pages file of a value that is put is `.rows.jsonl` beside its object, exactly what `pagesOf` gives of the text; a digest of those rows holds the layout to its name. A value is made ready when it is handed out, not when its store is opened: opening looks at the store's directory alone (one whose values cannot be listed opens and reads, one without its directory does not). The pages of an earlier version that these tests write are that version's own (its function, with its boundaries: a row ends at a line break in its second half and never inside a surrogate pair). A reference that 0.5.0 saved, which names that version's pages with rows the host's read cuts, is handed out with this version's pages, which are written for it, while the earlier pages keep their content and are not replaced. Pages of this version that are missing, empty, cut in a row, cut after a row, of another text, something else, with a row that says its text twice or with rows of another length are written again each time the value is handed out, and pages that are right are not touched (the same file before and after); pages that cannot be read are replaced like pages that are not there; the store holds no mark. A value that another writer has written (an earlier version with its pages, a writer cut off in the object or in the pages, an object that is something else) is made right when it is put, as the files show before anything is read through the store, with the earlier version's pages left as they were; so is a value that this very store put before and whose files were damaged since, and two puts of one value at once are one, which write its files once. A store that this version wrote is one an earlier version can use: every object has pages of the earlier name too (the same file as this version's rows) that give it whole, they are there before the object is (a put that cannot write its object has written them), and what stands under that name is never replaced, a value being ready without it. An object is what its name says by its bytes: one that lost its end and has no pages is not handed out, the other values are, and putting its value writes it again; with complete pages, of this version or of an earlier one and also without their last line end, an object that is damaged or gone is written again from them, after its pages under both names as a put writes it (where it cannot be written, the pages have been; a value that is handed out then has its pages looked at once, not twice), also where it was cut inside its last character and decodes like the whole text; a sound object is read without a look at its pages; pages are this version's by their bytes, so that a file which only decodes to its rows is written again; with pages that are cut as well the value is not handed out and nothing of it is changed; where this version's pages cannot be written the value is not handed to a model while the runtime can still read it, and it is ready again once the obstacle is gone. Only a reference to the store's own values is looked at: another store's, a path of someone's choosing, a name that is no digest and pages of another name are not. A value is stored as the text a file can hold: a lone surrogate becomes U+FFFD in the object and in the pages alike, as the put leaves them. The evidence a planner is listed holds only what the store can hand out when the list is made, each as it is handed out: an observation that 0.5.0 saved is listed with this version's pages; one whose object and pages were cut since, one whose files are gone and one of another store are left out; one whose object is gone and whose pages are complete is written again and listed; and one that another writer made right since is listed the next time. The values of a list are looked at eight at a time, each value once however many observations name it (twenty values for forty observations), in their order, and the observations a planner's comments are checked against are read the same way. Once a list is no longer wanted (its run was stopped, a planning page failed) no further value is looked at or read, and an index that no page will use is neither packed nor written, also where the run is stopped while its rows are made: its rows are made eight at a time, so that of twenty observations whose arguments must be packed a stop leaves twelve unpacked, and an observation whose arguments cannot be stored is left out while the others are listed. In a planning of two pages side by side, a page that is checking its comments when the other fails reads the eight values of its batch, of twenty-one, and is taken as it is: through the stage's own loop, which asks the page's handler before each correction whether its work was given up, the quote that was not found, in the file that was not read, asks no correction of the model, and neither does an answer that cannot be read at all, which is taken as its last turn would take it; while no page has failed, such an answer is corrected as ever. Where no hard link can be made (the link is refused as not supported), a value is ready all the same, nothing is left under the earlier name, and an object that is gone is written again from the pages. Within one run a value that the run has put is not put again: a second put, also of a value that is packed or one that is said to be of another format, is the first one's reference (with the format that was asked for) and reads no file, another run puts it anew, and a put that failed is tried again; planning two pages and a continuation puts the whole report once. |
| 2 | The order of stages (`tests/attribution.test.mjs`): three orders of creation give one list, for a review and for a comment run; the sessions of one label, among them a page's continuation after a retry, keep the order they ran in; the receipt's inactivity notice follows the same order. |
| 1 | Before a first setup (`tests/setup.test.mjs`): one of AZPR's commands that arrives as an ordinary prompt is refused by a process that has no runtime, in the runtime's own words, for every command AZPR has and for nothing else a person types; the refusal holds where the notice cannot be left and does not wait for it for long; with settings that cannot be used and with settings of 0.4.x that wait for their update it is the same; once a first setup has loaded the runtime, the runtime's own hook refuses and this one stands aside; a process that starts with usable settings has the runtime's hook alone, AZPR switched off registers nothing, and a host without session hooks still gets setup. |
| in an existing test | A made-up release (`tests/tui-view.test.mjs`): a release long after the last movement picks nothing and ends the gesture, which a later movement and release without a new press show; one right after a movement, and one after any time without a movement, is a click; a release a second after the movement is a click, and one a millisecond later is none, by either clock alone; a movement before the press does not count, and neither does one with another button; a session's row and `close` follow the same rule, also after another button was pressed or moved on them; and a clock that runs backwards is enough to refuse. The clocks are the test's. |
| in an existing test | The requests built outside a turn lose AZPR's tools (`tests/runtime.test.mjs`). |
| in an existing test | A saved review's object that was changed since is written again from its pages and read; with both changed, the read is refused (`tests/store.test.mjs`). |

One hundred and fifty-four changes that each take one of these rules out of
the code were tried against the tests, and each made one fail: the marker
rule, the look at
what reached a session between two turns, the turn's own outcome before
anything else, the session's messages read last, the three states of a turn,
the grant that closes only past the marker, what a model request, a retry and
a tool need of the turn, also after a request that was refused when it was
prepared or when it was sent, the prompt by its nonce, a load only after a native read, a message taken out only as the
host builds it, the whole message of it and its metadata as data, the continuation message only on a host
that writes one, every continued answer of a turn and its fragments only with the answer that ended them, the
reads credited by the asking message, a file saved once for its windows, the
stage's signal in a hook's read, and for a stored value: its bytes, the
pages of this version under their own name, in the one layout and as it
writes them, the pages of an earlier version left alone, the rows left under
the earlier name where there are none and before the object, also where an
object is written again, pages by their bytes, the reference that names it
and the one
that is handed out, every put of a run and every value of a list that is
handed out; and the refusal of a command that arrives as a prompt, with and
without a runtime. In the fourth round
three such changes passed at first, because a later read through the store
repaired what the change had broken before the test looked, and because no
test had a read that was asked for by a message of another turn; the tests
were changed until they failed. In the seventeenth round one passed because a
test's own gate called a helper its file did not define, and the code under
test took that error for a failed stop: the test now asserts that its gate
held, and a scan of the sources and tests for names that are used and never
declared found no other.

The other changed expectations are the tested version (`2.4.1`) and what
`/pr-check` says of it.

### On the real host

The thirteen host fixture runs passed on OpenCode 2.4.1. What is new in
them:

- **What a private request carries** (`tests/host-v2-smoke.mjs`, fresh,
  `--replace` and `--native`). The fixture's configuration names an
  instruction file. Its text is in the request of an ordinary conversation
  and in none of the 121 requests of private sessions in the fresh run
  (reviewers, duplicate checks, ratings, comment planning), and every stage's
  record names the source that was left out and counts no request that could
  not be told apart.
- **The session's own word.** Before every request of a private session its
  messages are read from inside the `context` hook: the request is the
  turn's only while the turn's prompt, found by its nonce, is among them and
  no idle marker follows it. Every stage's record of that review counts as
  many such readings as requests, and none refused. The reviewers' records
  count what their sessions read, which the runtime credits by the assistant
  message that OpenCode names to a tool for each call.
- **A local read beside an instruction file.** A quick review whose reviewer
  reads a file of the project with the native read, in a folder that has an
  `AGENTS.md`. The host leaves that file in the reviewer's session, which the
  fixture reads back to see, after an assistant message that holds the call
  of the native read; no request carries its text, the review is COMPLETE
  with one reviewer session, and the stage's record counts the load and no
  request that went out as it was.
- **A command sent as a prompt.** `/pr-check <URL>` posted to the prompt
  endpoint of a new conversation is refused (the host answers HTTP 500
  without the reason), the conversation holds AZPR's notice and no user
  message, no model is asked, also not for a title, and the command then
  runs there. With `--native` the same holds before the first setup, when
  AZPR has no settings and its commands only say so: refused, one notice, no
  message of the conversation and no model request.
- **A workspace's usage limit.** Every request of a quick review is answered
  with HTTP 429 and the code of that limit: one request, one session,
  `failure=permanent`, OpenCode's retry refused, and the receipt names the
  limit.
- **Rows read with the host's read** (`tests/host-v2-comment-scale.mjs`, with
  debug on and off). The first planning page reads two rows of the list of
  120 changed files, which its input names as private data, with the native
  read: the host returns both whole (1,893 characters at most), and their
  texts are the value's beginning. It also reads a file of the project with
  a line of exactly 2,000 characters and one of 2,001: the host returns the
  first whole and cuts the second after 2,000, which is the limit a row is
  kept under.
- **A release the host makes up** (`tests/host-v2-tui-panel.mjs`, from source
  and `--native`). In the real terminal UI, **Reset adjustments** is pressed,
  moved on by a cell and not released, and 2.5 seconds later something else
  is clicked: the conversation gets no notice and the preview stays. The same
  for `close` at the end of the run. The panel measures the moment where it
  handles the events, so the fixture counts the 2.5 seconds from when the
  terminal UI is seen to have handled the movement (a word typed into the
  prompt after it appears there), and reads the result once it has handled
  the click in the same way.
- **A token that is typed** (`tests/host-v2-tui-setup.mjs`): the second token
  is typed key by key, with a Backspace and `ctrl+u` on the way, where the
  fixture only pasted before.
- **The host's tools** (smoke): the image tool under its new name, and a
  video model in the fixture's catalog, so that the check that private roles
  see their allowlist and nothing else runs against tools OpenCode 2.4.1
  really offers to ordinary sessions.

Each new step failed when the change it is for was taken out of a copy of the
tree: with the system parts left as they were, or the host's form no longer
recognised, the step for the configured file; with what the host wrote left
in the requests, the nested file (the review was COMPLETE, and the file's
text was in a request); without the refusal, the prompt (HTTP 200 and a user
message), and without the refusal of a process that has no settings, the
prompt before the first setup (the same); without the limit's type, the
usage limit (a second request); with
rows of 2,900 characters, the read (a row cut at 2,000); without the reading
of the session's messages, the step for the session's own word (no reading in
the record); and with a made-up release taken for a click again, the panel's
step (the step that was pressed long before was picked).

Model and Azure DevOps requests of the runs: smoke fresh 123 and 212,
replacement 102 and 182, native 129 and 228; comment scale 36 and 125, with
debug off 36 and 121; background compaction 6 model requests, with debug off
12; the terminal panel 47 and 73 in both runs; setup none and 16, the update
of 0.4.x settings none and 7.

The same tree ran on three other versions, with only its tested version set
to the host's: people upgrade AZPR before OpenCode. On 2.4.0 all thirteen
runs passed. On 2.3.2 and 2.3.0 the comment scale runs, the six runs in the
terminal UI and the background compaction runs passed, except, on 2.3.0, the
background compaction run with debug on, which waits for a background summary
that 2.3.0 does not write by default. The smoke fixture checks the tested
host's own error types and tool names, so on 2.3.2 and 2.3.0 its three runs
stop at the step for a workspace's usage limit, a type those versions do not
have; what comes before that step passed there, among it the review of two
passes, the configured instruction file and the instruction file beside a
local read.

Four probes outside the repository's tests ran on the candidate with a real
host and the fake services. The Claude Code provider, with a stand-in for the
`claude` program, on 2.3.0 and 2.4.1 (see the comparison of the hosts).
Messages in a reviewer's turn, on 2.3.0 and 2.4.1: a native read beside an
`AGENTS.md`, beside a `CLAUDE.md`, in two such folders, and in a correction
turn, each COMPLETE in one session with the file kept from the model; an
instruction file edited while the review ran, with the file watcher on, whose
update the host wrote into the session and no request held; a message of the
load's form that someone else posted, kept from the model as well; and
someone else's ordinary message, which fails the pass as it should. Shell
allowed, on 2.3.0, 2.3.1 and 2.4.1: a command that ends at once, one in the
background that ends during the turn, one that outlasts its timeout, one that
ends six seconds after the answer and one that ends between a first answer
and its correction turn (three runs) each gave a COMPLETE review in one
session with the command run once; so did, on 2.4.1, a background command
under `shell: ask` that was approved through the API. And a review saved by
0.5.0 on 2.4.1, with a finding on the BASE side, then the candidate installed
over it and `/pr-comment`: the saved value's pages as 0.5.0 wrote them, 14
rows of up to 3,243 characters, were left as they were; the planner was
handed the index of the review's observations, which lists that value with
pages of this version, 24 rows of at most 1,879 characters that were written
for it then; the planner read two of those rows with the host's read (1,853
characters at most, whole, the value's beginning); and the preview was
planned. The other way round, also on 2.4.1: a review that the candidate
saved and planned, then 0.5.0 installed over it and `/pr-comment` again.
0.5.0 handed its planner the evidence index under the name of its own pages,
the host's read returned its rows, and the observation listed there was read
whole (two rows, 1,853 characters at most); the preview was planned. With a
copy of the candidate that leaves nothing under the earlier name, the same
read answered `File not found`.

What the reading of a session's messages before every request costs was
timed on 2.4.1, with a copy of the candidate that measures it. In sessions of
21, 81 and 161 requests whose messages grew to 0.8, 3.2 and 6.4 million
characters, all readings of a session together took 59, 525 and 1,667 ms: 3 to
10 ms each, 52 ms at most, about 3 ms for each million characters the session
holds. In the smoke fixture's main review and the reviews after it, 68
readings in 34 stages took 85 ms. (That copy was of the fourth commit; the
reading itself has not changed since.)

A fifth probe looked at the end of a turn, on 2.3.0, 2.3.1, 2.4.0 and 2.4.1,
with shell allowed and a reviewer that starts a background command. A second
plugin, loaded before AZPR, admitted the notice for that command itself at
chosen moments around the end of the reviewer's work: inside OpenCode's idle
hook, which runs when a session's work is done, or a microtask, a turn of the
event loop or a millisecond after it. Where the notice reached the session
while it was going idle (three of eight such runs on 2.4.1, one of three on
each other version), the same execution went on: the session's messages held
no marker after the prompt, the request went through, the model was asked
once more, and the review was COMPLETE with the notice counted on its stage.
In the other runs the execution had ended: the session held its marker before
the notice, and the execution the host started then got no request (the
provider was asked nothing more); the review was COMPLETE with the answer
before the marker. In three of those runs, one each on 2.4.1, 2.4.0 and
2.3.0, that execution began while the stage still had its grant, and the
stage's record counts the refusal. With the command's own notice, timed from
40 ms before to 40 ms after the model's last answer (eight runs on 2.4.1,
three on each other version), every review was COMPLETE in one session with
the command run once: the notice was handed to the model as input that waited
(four of eight on 2.4.1, one of three elsewhere), or came after the marker.
In all 34 runs every request that was sent, 115 of them, was looked at
first. Which side of the marker a notice falls on differs from run to run at
the same setting. The moment in which OpenCode starts another execution while
the wait for the turn still covers it and the grant is still open was not
produced on a real host: it is a few awaits wide, and what AZPR does in it
(it reads the session's messages, finds the marker and refuses) is shown by
the unit test with the fixture's host.

### Reviews by a second model

The pull request was reviewed nineteen times by a second model (GPT-6.2 Astra
at its highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone). Its instructions were the change, its purpose and
the host behaviour the change relies on, which the reviewer cannot see for
itself; not the results of the checks above. Each correction was reviewed
again. The reviewer ran the build check and the tests that write nothing; the
tests that write files, the host fixture runs and the probes ran here, on
each tree that was sent to a review. The reviews reported 24, 24, 16, 18, 17,
14, 12, 9, 9, 11, 12, 11, 7, 6, 5, 8, 6 and 3 points, and the nineteenth
none. Every point was
checked against the code and, where it concerned the host, against OpenCode's
source for 2.3.0 to 2.4.1. From the ninth round on the reviewer was asked to
say which points had to be corrected before a release, and named 2, 3, 3, 3,
4, 4, 4, 5, 2 and 1 of them; all points of those rounds were corrected, not
only the named ones.

Four questions took several designs each.

1. **Where a turn ends, and what is open during it.** The first commit opened
   a private session's grant when its prompt was admitted and closed it when
   the wait for the session ended. The first review found that the wait also
   covers what the host starts right after a turn (a background command that
   ended wakes the session), so that a file read then counted for an answer
   given before. The first correction took "the first idle marker after an
   answer" for the turn's end, a rule that rested on the unit tests' host and
   not on OpenCode's, where a prompt becomes a message only in the execution
   that takes it; the second closed the grant at the host's idle hook, which
   does not run when a turn fails. As it stands since the fifth commit, the
   session's own messages say where a turn stands, before every request: the
   turn's prompt is among them and no idle marker follows it. What follows a
   request needs a request of that turn that was looked at so, and what a
   session read is settled by the assistant message that asked for each call.
2. **What the host writes into a session by itself.** The first commit told a
   loaded instruction file by the form of a request's message and remembered
   which it had hidden. Four reviews found, each time, another way in which a
   hook of another plugin could have changed a request so that this record
   said more than was true, and the corrections went from a record of what
   was shown, to a proof that a request was the session's messages one for
   one, to a search of every request for the host's texts with a refusal
   where one was found. The fifth review found the gaps of that search, and
   the kind has no end: a plugin's hook may add to a request, so no check of
   what a request holds can be complete, and a request refused for its form
   fails every review on a host that builds requests another way. As it
   stands, which messages are the host's is the session's own word (an
   update by its type; a load by the metadata the host itself goes by, after
   the session's own native read), a request loses what is such a message as
   the host builds it, anything else stays as it is and is counted, and AZPR
   does not police other plugins, which the documents say in those words.
3. **What "as the host builds it" means.** That was then asked of one level
   at a time, and four rounds each found the next one: a text part that
   carried another hook's mark, a message that did, metadata with a list of
   another length or a value it only inherited, a list of another class and
   a field that is not listed. The twelfth round ended that with one
   definition, taken from the requests of OpenCode 2.3.0 and 2.4.1 logged
   property by property: what the host builds is plain data, asked of an
   object's own properties through their descriptors, so that nothing of a
   request's own is called; whatever is not is no longer the host's and
   stays. The rounds after it held every place where the hook touches a
   request to that rule (the list of messages, the system parts, the Claude
   provider's option, the list of tools, the event's own places) and to what
   a change may do there: only what can be made whole, with what a write
   answers looked at. One of them found the one case in which the rule's own
   fallback was wrong, in the tree of the round before: metadata too deep to
   compare left a posted message in the request while the turn's check took
   it for the host's, so that a model would have answered someone else's
   text and the answer been accepted. Metadata is compared to its end now.
4. **When a stored value is ready, and whose pages a model reads.** The
   first commit marked a store whose pages it had written again. The reviews
   found that an earlier version that still runs writes into the same
   directory after the mark, that a check when a store is opened says nothing
   of a value handed out later, and that a store which fails to open for one
   damaged value keeps every other value from a review. A value was then made
   ready wherever it was handed on, and the reviews asked for that at more
   and more places; the sixth round drew the line once (at every put, and
   each time a reference of a saved review is handed to a model; within a
   run a value is what the put made it), and the eighth added that a run
   puts a value once. The ninth found that writing an earlier version's
   pages again in place, with shorter rows, changes the layout under a model
   of that version that is reading them row by row. As it stands, this
   version's pages are a file of their own name, in one layout for one text
   and right by their bytes; a file of the earlier name is never changed.
   Reading that correction again showed the other direction: 0.5.0 hands out
   the pages of its own name for every object it finds and writes none, so
   after going back to it a review that this version had saved named a file
   that did not exist (a probe on a real host answered `File not found`). A
   value therefore has these rows under the earlier name too, as a hard
   link, before its object is written; the tenth review found the one path
   where that order was not kept (an object written again from its pages)
   and that the documents promised going back also where no link can be
   made.

The other corrections that stand:

- The notice of a background command is the session's own only for a shell
  that a call of this session reported as running, once for each such shell
  and only when it says that the command ended.
- A turn that did not succeed fails by its own outcome, whatever else reached
  the session, so that a used-up limit is not tried again in a new session.
- A prompt that the host admits after the call that sent it has ended opens
  no turn, and what a hook reads of the host it reads until its stage ends.
- On hosts before 2.3.0, every continued answer of a turn is recognised and
  the turn's answer is joined of its own fragments only.
- For the Claude Code provider the sources are left out only where its option
  holds exactly what they give, parts and option are changed together or not
  at all, and the documents claim this for what OpenCode hands the Claude
  Code program and no further.
- One of AZPR's commands is refused as a prompt only at the first character
  of the text, as OpenCode's prompt box takes a command, for every command
  AZPR has, and also by a process that has no settings yet. The last was a
  stated limit until the eighteenth review named it; the rule needs no
  settings.
- Once a planning page has failed for good, no other page is asked for a
  correction: a stage asks its handler before every further turn and tells
  it of such a failure before the failed session is cleaned up. A planning
  session that was told to finish without tools is refused a tool where it
  calls one, and its list of tools is emptied in place.
- A release counts as a click by two clocks, only a left press begins a
  gesture and only a left drag moves it.
- A review's receipt, its inactivity notice and the choice of the report's
  session follow the order of the pipeline; the sessions of one label keep
  the order they ran in.
- Two pieces of advice in the documents would have cost a person data, and
  both were the reviewer's finds: deleting Claude Code's folders for the
  working directory, which also hold the person's own conversations there,
  and deleting OpenCode's database before a backup is put back. The first is
  advice against it now; the upgrade and go-back commands of the release
  notes back the database up into a directory of their own, stop when that
  fails, move what they replace aside, and were run as written in a sandbox
  with stand-ins for the programs they call.

Not changed: the second that tells a made-up release from a click is measured
where the terminal UI handles the two events, since an event carries no time;
the terminal part is not told the host's version before 2.4.0, so the rule
also refuses a slow click on OpenCode 2.3.x; who wrote a message cannot be
proved; several OpenCode processes that share AZPR's state directory know
only their own commands; and the note that tells a planning session to finish
does not reach a `claude-agent` model. Each is among the known limitations or
in the architecture guide.

The nineteenth review found nothing to correct, so the tree it reviewed is
the one that stands; the commit after it adds this record only.

### Not verified

- A review with a real model on this candidate, and what a real model does
  after the notice of a background command.
- The moment in which OpenCode starts another execution in a private session
  while the wait for its turn still covers it and the grant is still open
  (the fifth probe above).
- Another plugin beside AZPR. AZPR does not police other plugins: what
  another plugin's hook makes of a private session's request or of a tool's
  result is neither seen nor corrected. What AZPR leaves as it is, and what
  it counts, when a hook has changed a loaded instruction file in a request
  is the unit tests'; on real hosts every request was as OpenCode builds it.
- The Claude Code provider with a real Claude Code: a stand-in recorded what
  it would be given, for the reviewer role only; nested instruction files and
  updates with that provider were not run.
- What a real ChatGPT workspace answers at its limit, and an automatic plugin
  update against a registry.
- Real terminal emulators: every mouse gesture and key was injected in tmux.
- The refused prompt in the desktop app and other clients.
- A store that 0.5.0 saved, used by this version on a host, and one that
  this version saved, used by 0.5.0, beyond the two runs named above.
- macOS, Windows and the desktop app.

## OpenCode 2.3.1 to 2.4.1 compared with 2.3.0 (2026-11-24 to 26)

The baseline is OpenCode 2.3.0, the last version whose interfaces were
[studied one by one](#opencode-230-compared-with-224-2026-11-15-and-16).
0.5.0 named 2.3.2 as the tested host after its fixtures passed there; what
2.3.1 and 2.3.2 change had not been studied. This section covers 2.3.1,
2.3.2, 2.4.0 and 2.4.1 against 2.3.0.

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3 and tmux 3.2a. OpenCode
CLI 2.3.0, 2.3.1, 2.3.2, 2.4.0 and 2.4.1 were installed into disposable
prefixes; all embed Bun 1.4.4, and 2.4.0 moves from OpenTUI 0.8.4 to 0.9.4.
Every run used isolated profiles and the fake model and Azure DevOps services.
No real model or Azure request was made, with one exception that the table
names (the processes of the `claude-agent` provider). The upstream source of
the five tags was read for each host interface AZPR uses, and the 236 entries
of the four releases' notes were read against it. "0.5.0" below is the
released tree; "the candidate" is 0.5.1. Each row says on which versions it
was measured; "source" means read in OpenCode's code and not run.

| Check | Observed |
| --- | --- |
| The fixtures of 0.5.0 | The thirteen host fixture runs of 0.5.0, unchanged: 12 of 13 on 2.3.0 (the background-summary run fails there, since 2.3.0 writes no such summary by default), 13 of 13 on 2.3.1 and on 2.3.2. On 2.4.0 and 2.4.1 they pass once the tests follow two changes of the host: the image tool is `generate_image` (was `experimental_image_generate`), and lists mark the current choice differently in the terminal UI's new design. |
| Model requests | Every request a 0.5.0 fixture review sends to the fake model was recorded and compared part by part between versions. 2.3.1: the host's own `read` tool description is one sentence shorter. 2.3.2: identical to 2.3.1. 2.4.0: the environment block no longer has a sentence about worktrees. 2.4.1: identical to 2.4.0. AZPR's system prompts and tool definitions are the same on all five. |
| What the host adds for a conversation's place | Measured on 2.3.0, 2.3.1 and 2.4.1 with 0.5.0, a review of 6 files with two passes and its preview (9 private requests in 7 sessions). Characters added to every private request, against a directory with no instruction source: an `AGENTS.md` in the conversation's directory (AZPR's own, 53,853 bytes) 54,085 on all three; the same text as `CLAUDE.md` there, or as `~/.claude/CLAUDE.md`, nothing on 2.3.0 and 54,085 and 54,120 from 2.3.1; an MCP server that says 2,100 characters about itself 2,144; a file the configuration lists under `instructions` 1,988; a reference 476; the last three on 2.3.0 too. With the `AGENTS.md`, the system messages of the nine requests came to about 625,000 characters instead of 138,000; the rating, which has no tools and a prompt of 5,226 characters, received the whole file. |
| The candidate and those sources | Same runs, 2.3.0, 2.3.1 and 2.4.1: in all eight arrangements the private requests carry the date and the environment only, their system messages are back at the size of a directory without sources, an ordinary conversation's request still has every source, and the review, the preview and the number of requests are as before. |
| Instruction files beside a file that was read | Measured on 2.3.0, 2.3.1 and 2.4.1: a reviewer's native `read` of a file in a directory with its own `AGENTS.md` makes the host leave that file in the session as a message, which reaches the model. 0.5.0 then fails both of the pass's sessions (`The session received another message during this turn`) and the review is INCOMPLETE; with a `CLAUDE.md` instead, only from 2.3.1. The candidate on the three versions: COMPLETE with one session, also after two such directories and when the load falls into a correction turn, and the file's text is in no request. A message of the same form that someone else sends is kept from the model as well; any other message still ends the turn. |
| An instruction file that changes during a review | Measured on 2.3.0 and 2.4.1: the host writes an update into the session, which 0.5.0 passes to the model (`<system-update>The instructions changed: …`). The candidate keeps it out of private requests. |
| The Claude Code provider | OpenCode's `claude-agent` provider does not send the system parts. Its own hook, which runs before any plugin's and before the built-in hooks that add the model's identity and a hint about worktrees, joins the instruction sources but the date and the environment into one text, and Claude Code is handed that text after the agent's prompt (source, all five tags). Measured on 2.3.0 and 2.4.1 with a stand-in for the `claude` program that records what it is given, so that no model ran, and with an `AGENTS.md`, a configured instruction file and an MCP server's text in place: 0.5.0's private reviewer session was handed all three, in a system prompt of 18,856 characters. So was a first form of the candidate, which worked that text out again from the parts as a plugin sees them, matched nothing, left the request as it was and counted it. The candidate takes the sources it leaves out of the parts out of that text as well: the reviewer's system prompt has 18,117 characters, none of the three and AZPR's role prompt as before, the stage record names the two sources, and an ordinary conversation on the same model keeps all three. Only the reviewer role ran, and no real Claude Code. For the same reason, what AZPR itself adds to the system parts (the note that ends a comment page's reading) does not reach a `claude-agent` model, as before this release (source). |
| A usage limit of a ChatGPT workspace | The provider's answer carries the code `subscription_sharing_workplace_individual_usage_limit_exceeded`. OpenCode's own ChatGPT plugin refuses to retry it on all five versions (source, and upstream's test). Measured with HTTP 429 from the fake provider and a stand-in for that plugin's decision: 2.3.0 to 2.3.2 report `provider.rate-limit`, or `provider.quota` where the answer's text also speaks of a usage limit; 2.4.0 and 2.4.1 report `provider.chatgpt-workspace-limit` either way. 0.5.0 on 2.4.x: two sessions, both `failure=transient`, a receipt that names only HTTP 429. The candidate on 2.4.0 and 2.4.1: one session, `failure=permanent`, the limit named. What a real workspace answers was not seen. |
| AZPR's tools outside a turn | Measured on 2.3.0, 2.3.1 and 2.4.1: in an ordinary conversation, a generation, a manual summary, a background summary and a compaction in the turn each carried 18 to 20 tool definitions, 6 of them AZPR's (4,990 of 22,780 characters on 2.4.1); a turn's own requests carried none. The candidate: none in any of them. |
| The read tool's line limit | The native `read` returns at most 2,000 characters of a line and appends `... (line truncated to 2000 chars)` (source, 2.3.0 and 2.4.1). Measured on both with a PR description of 9,000 characters, which a reviewer and a comment planner each got as a reference: of every row of 3,000 characters, 1,910 could be read. The candidate's rows are at most 1,900 characters as written; the same reads return them whole. A value of 12,000 characters has 7 rows instead of 4. |
| The order of stages | A run records a stage when the host has created its session. Six reviews of one PR, two passes over three shards: 0.5.0 listed the stages in 4 different orders on 2.3.0 and in 6 on 2.4.1, and the report was in one of two sessions. The candidate: one order and one session on both. |
| A command in the background | Shell allowed (`inherit`, and `ask` with an approval through the API), measured on 2.3.0, 2.3.1 and 2.4.1. A command the model starts with `background: true` and that ends while the turn runs: 0.5.0 fails both sessions of the pass on all three, and the command runs twice. A command that outlasts its `timeout`: stopped on 2.3.0, so the review completes; moved to the background from 2.3.1 on, with the same failure. The candidate: COMPLETE, the command once, on all three; also where the notice arrives between a first answer and its correction turn (three runs each). A notice after the last answer wakes the session that keeps the report; AZPR refuses that request, and the session is left in a failed state. |
| A shell command the host cannot analyze | `alias p=true; …`: a tool error of the host's scanner on 2.3.0 and 2.3.2; on 2.4.0 and 2.4.1 the host asks for every directory instead, which AZPR's project boundary refuses, so the command does not run on any of them. The candidate says why in that case. |
| A shell request nobody approves | `shell: ask`, measured on 2.3.0 and 2.4.1 with `workflow.stageIdleSeconds` at 60: both sessions of the pass wait their window and fail as idle, 120 s in all. The request belongs to the reviewer's session. |
| Reloading plugins | Measured on 2.3.0 and 2.4.1 with the file watcher on and a review under way: a plugin that is loaded before AZPR changes, and AZPR is unloaded and loaded again; the review ends `CANCELLED` within 0.25 s (`OpenCode V2 plugin unloaded`). A plugin loaded after AZPR, or an unrelated key of the configuration, leaves it running. Local plugins of the configuration directory are loaded before the entries of `plugins`. |
| Automatic plugin updates | Source only: 2.3.x check every 24 hours and mark a plugin as updatable; 2.4.0 and later install the newer version of an entry that follows one (`@latest`, a range, a Git branch, a `#semver:` range) when the service starts and every 24 hours, and reload. An exact version is not even checked, and a Git tag or commit is not changed. Not run against a registry. |
| Commands at startup, over HTTP | `/pr-check` sent to the command endpoint as soon as the server listened: READY in 10 of 10 starts on each of 2.3.0, 2.3.2, 2.4.0 and 2.4.1. On 2.4.x the model list answers before plugins are loaded (empty in those 10 starts), which a command does not depend on: it waits for the plugins. |
| Commands at startup, in the terminal UI | `opencode --prompt "/pr-check <URL>"` with a project directory the server had not loaded: sent as an ordinary prompt in 1 of 6 starts on 2.3.0, 0 of 6 on 2.3.2, 5 of 6 on 2.4.0 and 9 of 10 on 2.4.1; in 5 and 5 of those on 2.4.x the conversation's model was the built-in `opencode/big-pickle`, not the configured one (requests to it were blocked in the fixture). With the directory already loaded: 0 of 4 on 2.3.x, 1 of 4 on each of 2.4.0 and 2.4.1. |
| The candidate and such a prompt | 2.4.0 and 2.4.1, 22 starts: 5 ran as a command and 17 were refused; a refused prompt left no user message and no model request, also no title request. The terminal UI then showed `Failed to set up session` and tried again in a new conversation, two to four in all; where a retry found the commands loaded, the command ran. 2.3.0, 6 starts: all ran as a command. |
| A release that was lost | OpenTUI 0.9.4 ends a drag whose release never arrived at the next press of the left button, with a release for the element that was pressed, at the place of the last movement (source). Measured with injected mouse sequences in tmux on all five versions, and on 2.4.1 in both designs: a step that is pressed, moved on by one cell and not released is picked by a later click elsewhere on 2.4.0 and 2.4.1 with 0.5.0, never on 2.3.x. With **Post 3 comments…** and that click where the question's second row appears, the three comments were posted to the fake service. A session's row and `close` were triggered the same way. The candidate, on 2.3.0, 2.4.0 and 2.4.1: none of it; an ordinary click, and one with a movement of a cell, pick as before. How often a real terminal loses a release is not known. |
| Typing a token | The setup fixture only pasted. Thirty steps of typing, keys of the Kitty and xterm protocols, pasting and keys that must change nothing passed on all five versions and in both designs, with no change to the code. Page Up and Page Down close the dialog on all of them (the host's handler for scrolling the transcript clears dialogs). |
| Screens | The panel and the setup dialogs were walked through on 2.4.1 (new design, classic design, light theme) and on 2.3.0, and 228 screens were rendered as pictures from tmux captures; about 55 were looked at, the rest compared as text. Nothing is wrong on 2.4.1 that is right on 2.3.0. The same on both: typing `F-1` into the list of adjustments selects `F-11` when there are twelve findings; a panel that fills a narrow terminal shows the Markdown's background as bands; a question's second line is cut at the dialog's width. |
| Markdown | 2.4.0 renders Markdown with a native engine (source): character references in running text are decoded, and struck-through text is drawn so. The summary table, whose cells AZPR decodes itself, reads the same on 2.3.0 and 2.4.1 (screens). |
| Compiled view | A package whose terminal part is the JSX source does not load on 2.3.0 (measured) and loads and passes the panel and setup fixtures on 2.4.1 (measured). 2.3.1 and 2.3.2 have 2.3.0's OpenTUI (source). The compiled file loads on all five. |
| Processes of the `claude-agent` provider | The one measurement with a real model: `claude-agent/haiku` on 2.3.2 and 2.4.1, ten one-word prompts and two reviews of a two-file fixture PR. Each session has a local `claude` process of 200 to 230 MB. It ends about five minutes after the session's last turn on both (the provider's idle timer, in all five tags). Deleting the session ends it within 2 s on 2.4.1 and not at all on 2.3.2: after a review with debug off, five processes were left on 2.3.2 and one on 2.4.1. When OpenCode stops, the processes end with it. Claude Code's transcript of each session stays under its configuration directory on both. |
| Background summary | On by default from 2.3.1 (`compaction.background`; 2.3.0 has `experimental.background_compaction`, off). The thresholds are those of 2.3.0 on all five (source). |
| Plugin interface | The session methods, message types, hooks, events, the error of a missing session, the plugin list and the registration of commands and agents that AZPR uses are unchanged from 2.3.0 to 2.4.1 (source). A change of commands a plugin makes after it was loaded is still announced without its location. |
| Database | 2.3.1 adds three migrations and 2.4.0 two, and 2.4.0 stores an answer's parts in rows of their own (source): going back to an earlier version needs a backup. |
| Requests to OpenAI-style providers | From 2.3.2, models reached through the Responses interface get the system prompt as a developer message (source). The fake provider speaks another interface, so no fixture shows it, and its effect on reviews is not measured. |

How often real models read local files was counted in the debug records of
about 4,900 earlier runs, nearly all of them benchmark reviews. In the runs
of ReviewBench's pull requests, reviewer sessions called the native `read` in
9% of the sessions of GPT-6.1 Sol (158 of 1,729), 15% of GPT-6.2 Sol, 3% of
GPT-6 Luna and 4% of GPT-6.1 Terra; in the other sets none did. The failure
that a nested instruction file causes appears once in those records.

Not covered: reviews with real providers on 2.3.1 to 2.4.1. The benchmark
runs of 0.5.0 ran on 2.4.0 before this comparison, and the one measurement
with a real model in the table (`claude-agent/haiku` on 2.3.2 and 2.4.1)
looked at how long a local process lives, with 0.5.0: it says nothing of what
a review finds, and nothing of this candidate. Also not covered: the answer a
real ChatGPT workspace gives at its limit; an automatic plugin update itself;
real terminal emulators and their mouse and keyboard reporting; the desktop
app, macOS and Windows; and the native terminal UI in OpenCode's source,
which has not shipped.

## 0.5.0 after publication (2026-11-24)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.3.2 and tmux 3.2a, in isolated OpenCode profiles with the fake model and
Azure DevOps services.

- **The merged tree.** The pull request was merged with a merge commit whose
  tree is that of the candidate's last commit. CI passed on that commit, on
  `main` and on the tag. That commit changes only documentation against the
  last commit of the review (`e560de3`): the code and tests are those the
  thirteen host fixture runs passed on.
- **Before the tag.** On the candidate's last commit: the source archive
  passed the clean-directory installation check, the package built from a
  clean export holds 35 files, all 350 local links and images of the 48
  Markdown files resolve, and the public Git commit, installed by OpenCode's
  plugin manager, passed the native smoke, terminal panel and setup fixtures
  and the setup fixture's update of 0.4.x settings.
- **Source archives.** The release's source archive, downloaded again, is
  byte-identical to the one built from the tag, and so is GitHub's own archive
  of the tag. They passed the clean-directory installation check: 23 runtime
  modules, 6 prompts and the license as in the archive, the view's JSX source
  not installed, and `--replace` keeping the settings file byte for byte.
- **The Git package.** `github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.5.0`,
  installed by OpenCode's plugin manager, passed the native smoke fixture
  (124 model and 203 Azure DevOps requests), the terminal panel's fixture (47
  and 73) and the setup fixture (no model request, 16 Azure DevOps requests).
- **The npm package.** The registry's integrity and shasum for 0.5.0 equal
  those of the package built from the tag, which holds the candidate's 35
  files; the tarball downloaded from the registry is byte-identical to it, and
  `latest` names 0.5.0. Installed from the registry, the package passed the
  same three fixtures with the same request counts, and the update of 0.4.x
  settings (no model request, 7 Azure DevOps requests).

The runs with real models were made with the candidate; see
[0.5.0 against 0.4.6 on ReviewBench](VALIDATION.md#050-against-046-on-reviewbench-with-its-own-judge-2026-11-24)
and the [release candidate's acceptance](#050-release-candidate-acceptance-2026-11-23)
for them and for what was not verified.

## 0.5.0 release candidate acceptance (2026-11-23)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.3.2 and tmux 3.2a, with isolated OpenCode profiles and the fake model and
Azure DevOps services for the tests and host fixtures. Real models ran
afterwards against the Git-backed stand-in for Azure DevOps of the
[research page](VALIDATION.md#one-pipeline-passes-instead-of-roles-2026-11-22-and-23).

0.5.0 replaces the reviewer roles and the verifier with one pipeline for every
mode (see [how reviews work](../README.md#how-reviews-work)). `review-work.mjs`
runs the passes of every shard in one session pool, numbers the findings once
all passes have answered, removes identical records, runs the duplicate check
per file and side, and the rating; `output.mjs` refuses a merge that would
join two findings of one session; `comments.mjs` tells the three kinds of
saved review apart (`reviewMethod`); `config.mjs` has the version-3 settings
and the pure update of a version-2 file (`migrateSettings`), which
`setup.mjs` shows and writes only for the word that names it, and
`tui-setup.mjs` asks for in the terminal UI. Of the prompts, `review.md` is
new (the reviewer prompt of the development builds), `functional.md`,
`risk.md`, `final.md` and `quick.md` are gone, and `common.md`, `dedupe.md`,
`rating.md`, `comment-plan.md` and `comment-policy.md` changed. The hash test
holds the system prompts of five review roles in two configurations; the
verified planner's two hashes are those of 0.4.6's comment planner. The tested
host moves to OpenCode 2.3.2.

### Offline

`npm run check` passes, and `npm test` runs 783 tests (686 for 0.4.6), all
passing, on the final code (commit `e560de3`, 2026-11-24). Among them, for what is new: the order of finding IDs whichever
session answers first (`tests/review-work.test.mjs`, `tests/runtime.test.mjs`);
the duplicate check's refusal of a merge within one session, directly and
through a third finding (`tests/output.test.mjs`); the rating's input, which
holds no level, session or count, its three states and what a failed rating
keeps; the coverage numbers with one and with several passes; a mode that is
off; the three kinds of saved review, what each may comment on and with which
planner and disclosure line (`tests/comments.test.mjs`,
`tests/comment-work.test.mjs`); a review of this version that finds the
comments a review of 0.4.x posted and posts none of them again; and the
update of settings of 0.4.x (`tests/setup.test.mjs`,
`tests/tui-setup.test.mjs`): only the confirmed word rewrites such a file,
also one with a fault; a word holds only for the file it was shown for and
for the process that showed it; the update is written under the setup lock,
in one step and owner-only; what it shows names every change in behaviour;
no value that is not a model ID, and no token, leaves a model row; and the
installer carries such a file over byte for byte (`tests/install.test.mjs`).

### On the real host

The thirteen host fixture runs passed on the final code (commit `e560de3`,
2026-11-24), as on every commit of the review that led to it; two of them are
new.

- **Two passes of two models** (`tests/host-v2-smoke.mjs`, fresh,
  `--replace` and `--native`). A review runs four private sessions of their
  own (both passes, the duplicate check of the file both reported, which
  merges their finding after a correction turn, and the rating on its own
  model without tools); the comments are previewed, posted, found after a
  host restart and not posted twice. `/pr-quick` runs one reviewer session
  and its rating, `/pr-deep` without reviewer models is refused before any
  request, and the native installation's first setup writes the model twice
  for `/pr-review` and once for `/pr-quick`. The fixture's other checks
  (automatic comments, cancellation, a provider 503 and a cut stream that
  OpenCode retries in place, the inactivity watchdog, the proxy) passed as
  before.
- **At scale** (`tests/host-v2-comment-scale.mjs`, with debug on and off).
  120 files in two passes: the first pass's 24-file first shard reaches its
  context and is split in two (`pass 1/2 shard 1/5a`, `1/5b`); the duplicate
  check merges the one finding both passes report at one place (31 reports,
  30 findings); the rating sets every level (20 high, 10 low, from reviewers
  that filed all of them as medium); 18 inline comments, three high findings
  sharing one, and the summary are posted, and a second publication finds
  all 19. With debug off the run's 15 sessions are deleted but the one
  holding the report.
- **A pass that fails** (`tests/host-v2-background-compaction.mjs`, with
  debug on and off). The first pass's reviewer fails with HTTP 401 after the
  host asked for a background summary, which AZPR refused: no split and no
  retry. The second pass completes, so the review is COMPLETE, and its
  receipt says `coverage complete, 0/4 file(s) in every pass`. OpenCode
  2.3.2 has no `experimental.background_compaction`: its background summary
  is `compaction.background`, on by default, so the fixture now runs with the
  host's defaults. Measured on 2.3.2 with a 100,000-token window: a summary
  from about 42,000 tokens, an in-turn compaction (the shard split) at
  84,000, the same rule as 2.3.0's. With debug off, a second review in which
  no session gives a usable answer is PARTIAL and keeps the session holding
  its draft on the run's record.
- **The terminal panel** (`tests/host-v2-tui-panel.mjs`, from source and
  `--native`). The panel opens on STARTED with the four reviewer sessions of
  two passes over two shards, shows the report from the rating's session,
  counts the five deleted sessions, and posts and adjusts from its foot as
  before.
- **Setup and its update** (`tests/host-v2-tui-setup.mjs`, from source and
  `--native`, each without and with the new `--migrate`). The first setup
  writes the lists, and a model row's editor asks for one model and then for
  its passes. With `--migrate` the profile starts with a settings file of
  0.4.6: nothing rewrites it by itself (from source the installer carries it
  over unchanged), AZPR's commands say only that the settings need an update,
  `/pr-setup` shows the change and a list whose first row keeps the file
  (leaving and that row write nothing), and confirming writes the complete
  file of this version, which AZPR loads at once: `/pr-check` is READY
  without a restart. Neither run makes a model request.

### With real models

Before the rest of the release work, one pull request of ReviewBench's test
set (PierreJanineh/TechDebtMCP#135) was reviewed with two passes of
GPT-6.1 Terra: COMPLETE in 54 seconds, two duplicate checks that merged three
reports, the rating, 4 findings, and a report and receipt that state the
method and both coverage numbers.

Then the candidate reviewed the 24 pull requests of the research page with
two passes of GPT-6.1 Terra and the default rating (the first reviewer model),
scored by the same local judge:

| Per pull request | Findings | Judged valid | Reference issues found | High and medium found | Cost | Time |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.4.6, Terra in all three roles | 7.3 | 90.2% | 29.5% | 50.3% | US$0.15 | 94 s |
| Development build, two passes of Terra, no rating | 7.5 | 91.1% | 29.2% | 48.5% | US$0.13 | 73 s |
| **This candidate, two passes of Terra** | **7.2** | **93.0%** | **29.8%** | **50.9%** | **US$0.12** | **67 s** |

- All 24 reviews completed. 54 reviewer sessions filed 295 reports; the
  duplicate check (68 sessions) merged 123 of them, refused no merge and did
  not fail; 24 rating sessions rated the 172 findings that were left. No
  stage needed a correction turn; two reviewer sessions answered PARTIAL with
  named gaps, got their one follow-up turn and stayed PARTIAL.
- The candidate matches the development build within the variation between
  runs, and 0.4.6's three roles at 80% of their cost.
- The rating, by the same model that reviewed, changed the level of 22 of the
  102 findings that match a reference issue but the inline decision of only
  4, two of them rightly (inline F1 91.0 before, 90.9 after; reference high
  or medium issues labelled low 4 and 5 of 85). That is what the research
  page found for a model whose scale is sound: the rating makes no measurable
  difference there, at US$0.005 per pull request.

The duplicate check was also replayed with the candidate on the stored
reviewer findings of the three development runs of the research page, which
had been replayed with a build that split a file's findings into batches of
15. Without batches: 684 of the 695 stored merge groups unchanged (98.4%,
against 98.7% with batches), 1.5% more findings kept, the wrong merge of
three places in one workflow file kept apart, no merge refused, no check
failed, and no further reference issue lost.

Cost of these runs at list prices: US$6.10 (the benchmark run 2.94, the
replays 3.05, the single review 0.11).

### Limits of this candidate

- One run of the candidate with real models, with one model; the rows it is
  compared with are one run each as well. The local judge, not
  ReviewBench's: none of the public benchmark numbers of the README was
  measured anew.
- The passes of different models, the two-pass deep default and the rating
  by a different model were measured with the development builds, not with
  the candidate.
- The host fixtures prove orchestration with fake models, not review quality;
  the terminal fixtures read the screen of one terminal size.
- An update of settings of 0.4.x was checked with fixtures and fake services;
  no live settings file was updated.

## 0.4.6 after publication (2026-11-21)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.3.0 and tmux 3.2a, in isolated OpenCode profiles with the fake model and
Azure DevOps services.

- **The merged tree.** The pull request was merged with a merge commit whose
  tree is that of the candidate's last commit. CI passed on that commit, on
  `main` and on the tag. The three commits after the thirteenth review change
  this page only; the code and tests are those of the tree that review read
  and that the eleven host fixture runs passed on.
- **Before the tag.** On the candidate's last commit: the source archive
  passed the clean-directory installation check, the package built from a
  clean export holds 38 files, all 309 local links and images of the 50
  Markdown files resolve, and the public Git commit, installed by OpenCode's
  plugin manager, passed the native smoke, terminal panel and setup fixtures.
- **Source archives.** The release's source archive, downloaded again, is
  byte-identical to the one built from the tag, and so is GitHub's own archive
  of the tag. Both passed the clean-directory installation check: 23 runtime
  modules, 9 prompts and the license as in the archive, the view's JSX source
  not installed, and `--replace` keeping the settings file byte for byte.
- **The Git package.** `github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.4.6`,
  installed by OpenCode's plugin manager, passed the native smoke fixture
  (110 model and 194 Azure DevOps requests), the terminal panel's fixture
  (30 and 57, with one request of the conversation's model; four of its five
  previews start with a grouping pass) and the setup fixture (no model
  request, 16 Azure DevOps requests).
- **The npm package.** The registry's integrity and shasum for 0.4.6 equal
  those of the package built from the tag (38 files), which is the package
  built from the candidate before the merge; the tarball downloaded from the
  registry is byte-identical to it, and `latest` names 0.4.6. Installed from
  the registry, the package passed the same three fixtures with the same
  request counts.

The runs with real models were made with the candidate; see
[which findings share a comment](#with-real-models-which-findings-share-a-comment)
and [the public benchmark](#martians-code-review-bench-measured-again) for
them, and the [limits](#limits-of-this-candidate) for what was not verified.

## 0.4.6 release candidate acceptance (2026-11-21)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.3.0 and tmux 3.2a, with isolated OpenCode profiles and the fake model and
Azure DevOps services for the tests and host fixtures. Real models ran
afterwards, against a local stand-in for Azure DevOps
([which findings share a comment](#with-real-models-which-findings-share-a-comment),
[the public benchmark](#martians-code-review-bench-measured-again)); what
is left open is under [limits](#limits-of-this-candidate).

0.4.6 lets one inline comment hold one defect that a pull request makes at
several places (see
[one defect at several places](COMMENTING.md#one-defect-at-several-places)).
`comment-work.mjs` settles before the planning pages which findings may be
such repeats, with a grouping pass when there are several pages, and reads
the list of places back from AZPR's own comments on the PR for a later plan.
`comments.mjs` checks the groups and the comments that combine them, gives
a shared comment a marker of its own, and keeps a shared comment and a
comment for one place off each other's quoted lines when planning;
`attribution.mjs` renders the list of other places and reads it back, and
`runtime.mjs` labels the grouping pass's stage and gives it a checkpoint text
of its own. Publication (`publishPlan`) is unchanged but for one count: the
other AZPR comments of a PR are counted by thread (`threadMarkers` in
`azure.mjs`), not by marker. Of the
prompts, `comment-plan.md` and `comment-policy.md` changed. The hash test
holds the system prompts of the six review roles in two configurations
(shell denied with English output, shell on request with Traditional Chinese
output): the two hashes of the comment-plan role changed, and the ten of the
reviewers, the verifier, the duplicate check and the rating are as for
0.4.5. The deep roles are compared with the review roles and are identical
to them; the quick planner gets the same new instructions and is checked for
its wording, not by a hash. No setting and no file of the package is new.

### Offline

`npm run check` passes, and `npm test` runs 686 tests (654 for 0.4.5), all
passing.

| Tests | What they establish |
| ---: | --- |
| 10 | The rules (`tests/comments.test.mjs`): a comment that names several findings of a listed group stands at the one finding whose lines its anchor touches and carries the others as places, in the order of the page, whatever order the planner wrote; nothing is combined unless the planner says so. A combination is refused outside a listed group, across two groups, without a reason, across severities, for findings on the same lines, for lines that end before they begin, for a file name a list cannot hold as it is, for a place that is not on lines of a changed file as the runtime read it at HEAD (an unchanged file, a line beyond the file's end, a file the page could not read), when the anchor touches no member's lines and when it reaches from one member's lines into another's (one that reaches beyond a single finding's lines still stands at that finding); after the correction turns it is dropped and every finding it named is skipped with that reason. A shared comment's quote must be found in the HEAD text also in a verified review (a quote of a line the file does not have is refused; one found at other lines is moved there; one that adds a blank line after the file's last line is refused as reaching past its end), while a single comment keeps its declared lines as before. A quick review keeps both kinds apart (the same lines twice, and several places). A planner's text that holds the heading of the list of other places is sent back and then not planned, in a comment for several places and in one for one place, however the heading is indented, quoted or continued. A shared comment whose text leaves a block open that would take the list in is sent back and then not planned: a code fence without its closing fence at the top level, or raw HTML that waits for its own end (`<pre>`, `<script>`, `<?…`, `<!…`, CDATA). The test holds 22 texts that are sent back and 27 that are not: a fence in a list item or a quote ends with it, a fence line after it stands at the top level (an unindented one under an item, one indented less than the item's text, one after a quote), a paragraph is interrupted only by some list items, raw HTML that ends at a blank line holds a fence line as text (a line that is one whole tag starts it, `<pre/>` too), a tag in code or within a sentence opens nothing, and a line ends at a line feed or a carriage return only (U+2028 is a character of its line). A comment for one place with an open fence is planned as before. The assembled text is the planner's text, the list, the attribution and the comment's two markers, in English and Chinese; each place keeps its row and its count in the summary index; and automatic publication holds nothing of the list's own markup. A shared comment's own marker follows its file, its quoted lines and its other places, whatever order the planner names the findings in; other places, another quote or another file give another one, and so does the second of two defects at the same places, whose comments quote the same line and list the same place; what a marker is made of is kept apart (a quote of two lines is not a quote of one line with a place listed); its second marker follows the file and the quoted lines only; and the markers of comments for one place and the summary's are as before, whichever kind comes first in the plan. A shared comment on quoted lines that already carry a comment of AZPR's is refused with the thread and the ways out: a comment for one place (also when the first comment of those lines is gone and a later one is there) or a shared comment with other places; it is accepted when the PR has this very comment or its twin, when it stands at another place, next to a comment of the same plan on those lines, and when the PR's comments are unknown. The other way round, a comment for one place on quoted lines that carry a shared comment is sent back and then skipped with that reason, unless a comment for one place is there as well. After the correction turns a refused shared comment is dropped and its findings are skipped with that reason. The grouping pass's answer is checked by the same rules: unknown findings, a finding in two groups, mixed severities and findings on the same lines are reported, then dropped; a status other than READY, or none, is sent back, and so are an answer without `groups` and an entry whose findings are no list (a string, another field); after the correction turns the groups it named stand, and what was malformed counts as none. |
| 16 | Planning and publication (`tests/comment-work.test.mjs`): which findings are eligible (high and medium, on lines of a changed HEAD file, with a place a list can hold, not already a quick merge candidate) and which sets can hold a repeat (one severity, two places or more). Only a place whose lines the file has at HEAD is offered: a finding beyond the file's end or on a file that cannot be read is planned alone, on one page and in the pass's input, and without the files' text nothing is offered. Those files are read before the pages, each once, in the order of the findings and never more at a time than pages are planned (one, two or three). On one page the sets are offered without a grouping pass and the page keeps its order; findings that share lines are offered nothing, and their planning input is as before. With several pages one pass runs first, sees only the findings that fit a page together with another one of their severity at a different place (not a finding longer than a page, nor the only one of its severity, for which no file is read ahead either), and its group shares a page of five findings; a pass that finds nothing leaves the pages exactly as without it. No pass is asked where no two findings of a set fit one page together (two findings with 6,500 characters of evidence each), and no file is then read ahead of the pages; one is asked once a shorter third makes a pair. The pass reads its findings inline: 40 findings with long evidence go without the evidence, and a list too long even then is not grouped, with a notice. The pass gets two correction turns like a page, and a group that stays wrong is dropped. A pass that fails costs only the grouping, with a progress notice; a stopped run starts no page, one stopped while the files are read ahead of the pages reads no further file and asks no pass, and one stopped while the pass was ending prepares no page. A group larger than a page's text is planned in parts of two or more findings, none larger than a page; a long finding is planned alone. A page continued in a new session is offered what is open of a group while two of its findings at different places are. A shared comment planned onto lines that already carry a comment of AZPR's goes back to the planner, which moves it; once that comment is on the PR, the same plan made again is that very comment and nothing is sent back. At publication a shared comment is another comment than one for its place alone: it is posted in full next to it, the earlier comment is as it was, and the receipt has the usual row; published again it is found by its own marker, and its attempt record is under that marker alone; other places give another marker and the same places the same one in any order; with a person's adjustments the other AZPR comments of the PR are counted by thread, so a shared comment with its two markers is one, a reply that quotes another thread's marker hides no thread, and the count does not depend on the order of the threads; two defects at the same places are two threads; and with the shared comment on the PR, a plan that comments on its place alone is sent back and then skips that finding. The list is read back only in the runtime's form (its heading as a line, rows of a place and a finding ID directly under it, and after them the comment's two markers, or a rule, the attribution's line and the two markers, with nothing in between; CRLF; the last heading when a text quotes a list): a single marker, a third one, a row that writing its place and ID again under that heading does not give to the character (another ID, no lines, lines out of order, two code spans, other spacing, the other language's brackets, anything after the row), an attribution that is not the whole line the runtime writes (a sentence before or after the models, a code span that is no model reference as settings take one: a sentence, a placeholder, an overlong name), or a comment continued after its attribution reads as no list; every listable place reads back as written, whatever its file is called, in three languages, and so does what `commentAttribution` writes for a verified and a quick review in each language. In a thread the list is read only from the comment that opened it, wherever that comment stands among the thread's comments, not from a reply that quotes one; the thread's author and excerpt are that comment's too, so the places never stand next to the words of a reply. The opener is comment 1 of its thread, as publication takes it: when it is gone, the thread is described by the first comment left, as before, and no later comment's list is read, whatever that comment says of its parent. |
| 1 | The list (`tests/attribution.test.mjs`): one row per place with its ID, in English, Traditional and Simplified Chinese; a path stays inside its code span whatever characters it holds; nothing is collapsed or linked. |
| 5 | The runtime (`tests/runtime.test.mjs`): a review whose reviewers report one defect in three files plans its comments with a grouping stage of its own (titled "Comment plan grouping") and two pages; the preview shows one comment for the three places with the two others listed, four inline comments instead of six and six rows in the index; `/pr-comment --publish` posts that text, and the receipt names the three findings of the shared thread. A preview's shared comment, with a comment for its place alone posted meanwhile on the same lines: publication leaves that comment as it is and posts the shared one in full, as a comment of its own; planned again it has the same marker, no correction turn is taken, and its publication finds it (`ALREADY_PRESENT`, nothing posted twice). A plan that combines three findings while the PR already has AZPR's comment for the first place: the page is sent back once with that thread named, the comment stands at the second place, and its publication adds one thread there. A grouping pass that takes twelve model requests gets a thirteenth without tools and the instruction to return READY with its groups, where a page is told to return READY or CONTINUE. A grouping pass that the provider refuses leaves a preview of six separate comments and a FAILED stage; `/pr-stop` during the pass ends the run as CANCELLED, with the pass's session interrupted, no page session made and no "grouping failed" notice. |

The other changed expectations are in existing tests: the two comment-plan
prompt hashes (`tests/config.test.mjs`), the message for a combination outside
a listed group, three runtime tests whose reviews now run a grouping pass
before their pages, and two planning tests about pages that run side by side,
whose findings now have severities that rule a shared comment out, so that
the reads they order are the pages' own (a wait that runs out there now fails
the test).

Whether a shared comment's text leaves a block open is decided by reading its
lines (`openBlock`). That reading was also compared, outside the repository,
with two Markdown parsers: commonmark.js 0.31.2 and markdown-it 14.1.0 (HTML
on), on Node.js 22.23.3. Each of 730,216 generated texts (one to seven lines
drawn from 58 to 132 forms of line: fences, list items, quotes, raw HTML,
headings, tabs) was followed by the list of other places and parsed, and the
list counted as taken in when it was not a paragraph followed by a list at
the top level. The reading agreed with commonmark.js on all but 13 texts:
eight with a list nested in a list item, which the reading takes as that
item's text, and five with a link reference definition, where the two
parsers disagree with each other (on 228 texts in all). The 49 texts of the
test are as both parsers read them. The package has no dependency, so this
comparison is not part of `npm test`, and it says how these two parsers read
a text, not how Azure DevOps renders it.

### On the real host

The eleven host fixture runs passed on one tree (the hash of the code and
tests was the same before and after).

- **One defect in three files, at scale** (`tests/host-v2-comment-scale.mjs`,
  with debug on and off). The review of 120 files leaves 29 findings: 19
  high ones in different files and 10 low ones. Their plan has eight pages,
  so a grouping pass runs first, in a session of its own; the fake planner
  answers that the first three high findings are one lost guard in three
  files. The three share a page and one comment. Publication creates 18
  threads where 0.4.5 created 20: 17 inline comments and the summary. The
  shared thread stands at the first finding's file and lists the two other
  files with their lines and finding IDs; the receipt names the three
  findings together; and each of them still has its row in the summary
  index. A second publish writes nothing. The run made 35 model requests
  (34 for 0.4.5: the pass) and 73 Azure DevOps requests (75: two threads
  fewer), with at most two planning pages in flight. With debug off, the
  planner's sessions, the pass's included, are gone when the preview's run
  ends, and the host lists the report session alone (35 model and 69 Azure
  DevOps requests).
- **The terminal panel** (`tests/host-v2-tui-panel.mjs`, from source and as
  the package). It plans five previews. Four of them have two pages and high
  findings in several files, so each now starts with a grouping pass, which
  finds nothing there; the fifth, after two findings were left out, fits one
  page and has none. The panel lists a pass's session like a page's, and
  every step of the fixture passes as for 0.4.5. The runs made 30 model
  requests by AZPR's sessions (26 for 0.4.5: the four passes), 57 Azure
  DevOps requests and still exactly 1 request of the conversation's own
  model.
- **Unchanged**: setup no model request and 16 Azure DevOps requests; smoke
  fresh 110 model and 194 Azure DevOps requests, replacement 92 and 164,
  native 110 and 201; and background compaction 8 model requests in both
  runs, all as for 0.4.5. The smoke fixtures plan comments for a single
  finding on one page, so no pass runs there; the setup fixtures run setup
  and `/pr-check`, and the background-compaction fixtures only `/pr-review`,
  so neither plans a comment at all.

`npm pack --dry-run` lists 38 files, as for 0.4.5. `package.json` has no
dependency and no lifecycle script.

### Reviews by a second model

The pull request was reviewed thirteen times by a second model (GPT-6.2 Astra
at its highest reasoning effort through the Codex CLI 0.171.0, in a read-only
sandbox on a clean clone; its instructions were the change and its purpose,
not the results of the checks above). Each commit after the first corrects
what the review before it reported, and each was reviewed again. The reviewer
ran the build check and the tests that write nothing; the tests that write
files and the eleven host fixture runs ran here, on every tree. The reviews
reported 13, 12, 7, 11, 9, 12, 8, 6, 5, 4, 3, 5 and 4 points.

One question took three designs. The first review found the one serious
defect of the first commit: publication skipped a shared comment whose marker
the pull request already had, and the receipt counted every finding of it as
posted, also when the comment found there was an earlier one for that place
alone.

1. The first answer worked out, from the comment found under the marker,
   which places it listed, and reported the rest. Each of the next four
   reviews found another path on which that inference said more than the pull
   request held: a marker found in a reply, a list that someone had edited, a
   comment deleted while publication ran, a record written before the answer.
2. The second answer gave a shared comment a marker of its own next to the
   marker of its place. The second marker then had to be kept in step with
   the counts of comments on the same lines and with the records of attempts,
   and two reviews found where it was not.
3. As it stands since the eighth commit, a shared comment is known to
   publication by its own marker alone, publication is that of 0.4.5 but for
   one count, and the two kinds of comment are kept off each other's quoted
   lines when planning. The six reviews of this design reported 6, 5, 4, 3, 5
   and 4 points, and the last one found no duplicate write and no false
   receipt in the publication path.

The other corrections that stand:

- A place is checked against the file as the runtime reads it at the reviewed
  commit, when findings are offered and again on the page; the anchor of a
  shared comment must be found in that text, end within the file and touch
  the lines of one finding only.
- The list is read back only from the comment that opened a thread (its
  comment 1), and only in the very form the runtime writes: rows that write
  back as they stand, the whole attribution line, the two markers. The
  thread's author and excerpt are that comment's too.
- A planner's text may not hold the list's heading, and a shared comment's
  text may not end inside a code fence or a raw HTML block.
- A page that continues in a new session keeps what is open of its groups,
  and a group cut to a page's text never exceeds a page.
- The grouping pass has an answer of its own form (an explicit READY, a list
  of groups, entries that are lists) and a checkpoint text of its own; it
  reads its findings inline, and is asked only about findings that could
  share a page with another one.
- The files read ahead of the pages are read a few at a time and not at all
  once the run was stopped; a stop while the pass is ending prepares no page.
- With a person's adjustments, the other AZPR comments of a pull request are
  counted by thread.
- Several statements of this record and of the documentation were narrowed
  to what was run.

Left as they are, and stated under the limits below: a marker holds no line
numbers, comments that quote the same lines are told apart by their order in
the plan, a marker counts wherever a live comment holds it, thread positions
are not compared, and of two defects at the same places the second passes the
rule that keeps comments off occupied lines. One point of the twelfth review
was not taken: a line that holds `<pre/>` alone starts raw HTML in both
parsers the reading of blocks was compared with, whatever the wording of the
specification.

The thirteenth review reported four points that change nothing a pull request
gets, so the tree it reviewed is the one that stands; the commit after it
adds this record only.

- `listablePlace` would admit a file name with a colon, which `listedPlaces`
  does not read back. No such place is listed: a finding's location is not
  read with a colon in its path, as in every earlier version, where such a
  finding has no inline comment either.
- A thread listed without its comment 1, in which a later comment names no
  parent, would have that comment's list read. Azure DevOps keeps a deleted
  comment in the listing, and that case is handled.
- On a single page, the file of a finding without a partner is read ahead of
  the page with the others. It is the read the page makes anyway.
- The planner's policy states the shared comment as a rule, where the page's
  instructions give its conditions and the runtime holds them.

### With real models: which findings share a comment

After the reviews above, the candidate planned comments with real models, in
three runs on public pull requests: OpenCode 2.3.0 in a profile of its own,
the package built from the tree named below, and the benchmark harness's
local service in the place of Azure DevOps, which serves each pull request's
real files at its commits. Each task reviewed one pull request and then
planned its comments; nothing was posted. The shared comments and the
findings they hold were read one by one by the author of this change. No
benchmark judge took part in that reading.

| | `/pr-review`, `openai/gpt-6-luna` | `/pr-deep`, `openai/gpt-6.1-sol` | `/pr-deep`, `claude-agent/opus#medium` |
| --- | --- | --- | --- |
| Tree | `2cee3dd` | `f6a3d8a` | `d7b5ab3` |
| Pull requests | 8 | 4 of those 8 | the 50 of Martian's Code Review Bench |
| Reviews | 8 COMPLETE, 24 findings | 4 COMPLETE, 37 findings | 50 COMPLETE, 341 findings |
| Grouping passes, one request each | 1 | 2 | 23 |
| Shared comments | 2, of 2 findings each | 3, of 2, 2 and 3 findings | 7, of 16 findings |
| Shared comments that held different defects | 0 | 0 | 0 |
| Correction turns that a rule of the shared comment caused | 0 | 0 | 0 |
| Clear repeats that got a comment each | 1 | none found | not looked for |

The eight pull requests are those of the benchmark's 50 where an earlier run
had reported the most findings with a common cause: calcom/cal.com 11059,
10967, 8087 and 7232, keycloak/keycloak 37038, 37634 and 37429, and
grafana/grafana 107534. The three trees differ in what the reviews by a
second model corrected, not in the planner's instructions for a shared
comment.

- **What was combined.** In cal.com 11059 GPT-6 Luna and GPT-6.1 Sol each
  gave one comment to the two Zoho adapters that read a Fetch response as an
  Axios response. Luna also combined the two Lithuanian message files of
  keycloak 37429 that hold Italian text. Sol combined the two query-splitting
  paths of grafana 107534 that apply filters before a second interpolation,
  and the three reschedule implementations of cal.com 8087 that discard the
  promises of an asynchronous `forEach` callback, while it left a fourth
  finding of that page, whose correction differs, on its own. Claude Opus 5.5
  combined, among others, three calls that cancel a reminder at once
  (cal.com 7232), the update and the delete of one calendar adapter that
  share a fallback which never matches (cal.com 10967), a desktop and a
  mobile stylesheet with the same slip, and the background writes of Create,
  Delete and Update that inherit a request's cancellation (grafana 90045).
  Its 50 previews hold 147 inline comments where a comment per place would
  have made 156; 39 correction turns were for a text over the length limit,
  2 of them texts of shared comments.
- **What was left apart.** For the three implementations of cal.com 8087,
  Luna wrote three comments with nearly the same text, although the page
  listed them as possible repeats. Two variants of the instructions were
  then tried with Luna on the same eight pull requests, outside this tree: a
  sentence that names such comments as the case for one comment, and a
  grouping pass also where all findings fit one page. Neither made it
  combine them, and neither is part of this release. How often repeats share
  a comment therefore depends on the planner's model, which is the one of
  the risk reviewer (`models.<mode>.risk`).
- **What this does not show.** These are 62 reviews read by one person, of
  pull requests that are public and partly chosen for their repeats: no rate
  of wrong or missed combinations follows from them. Publication was not
  part of these runs, and neither was a later plan on a pull request that
  already has a shared comment.

### Martian's Code Review Bench, measured again

The figures of the [public benchmark](VALIDATION.md#martian-code-review-bench-2026-11-05-and-06)
are those of 0.3.5, and two releases since changed what the reviewers and the
verifier are told (0.3.6 and 0.3.7; this candidate changes comment planning
only). So the benchmark was run once more with this candidate, in the same
way.

- **Review.** On 2026-11-21, the tree `d7b5ab3` of this candidate (its code is
  that of `bae12e7`), packed as the npm package is, on OpenCode 2.3.0. Every
  pull request ran `/pr-deep` with `claude-agent/opus#medium` for all three
  roles (Claude Code CLI 2.1.314, the version of 2026-11-05), four pull
  requests at a time, with English output, against the same 50 pull requests
  at the same commits and the same local implementation of the Azure DevOps
  calls. All 50 reviews were COMPLETE; the run took about an hour, the median
  review 156 seconds and the longest 323. They hold 341 confirmed findings:
  26 high, 133 medium and 182 low (0.3.5: 323, of them 30, 81 and 212).
- **Scoring.** As on 2026-11-06: each confirmed finding is one inline comment
  with its summary, evidence and suggested fix, scored by the benchmark's
  pipeline at commit `e616e84` and the dashboard's judge, Claude Opus 4.5
  (`claude-opus-4-5-20251101`, temperature 0), through Anthropic's
  OpenAI-compatible endpoint. The pipeline reported no error.

| Core golden comments, one run each | Comments | Issues per PR | Precision | Recall | F2 | High and Critical recall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| AZPR 0.3.5 (2026-11-06) | 323 | 7.6 | 30.0 | 67.7 | 54.1 | 74.2 |
| This candidate (2026-11-21) | 341 | 8.1 | 27.2 | 67.1 | 51.9 | 75.8 |

The candidate matched 106 of the 158 core golden comments (0.3.5: 107) and 50
of the 66 High and Critical ones (49); 283 extracted issues matched no golden
comment (250). On the dashboard's default view that is still the highest
recall of its 21 tools, by one golden comment (copilot-v2 66.5), now the
highest High and Critical recall alone (qodo-extended-v2 and augment 74.2),
and the eighth F2 instead of the sixth: after gemini-v2 (52.8) and gitlab
(52.7), ahead of sourcery (51.5).

What this shows and what it does not:

- **No measurable change in what is found.** With 158 golden comments one
  run's recall has a sampling error of about 3.7 points and its precision of
  about 2.3, so neither figure differs from that of 0.3.5 by more than one
  run does from the next. The benchmark does not show these releases finding
  more or less of its list.
- **More findings, the same matches.** The candidate files 18 more findings
  and labels more of them medium, as 0.3.7's severity rules intend. The
  benchmark's precision counts every issue outside its list, accurate or
  not, so more findings with the same matches lower it. Medium findings did
  not match the list more often than low ones: by the finding each issue
  most resembles, 45% of the issues from high findings were counted as
  matched, 26% of those from medium ones and 31% of those from low ones.
- **Where the additional unmatched issues come from.** The reviewers filed
  572 candidates (563), and the verifier merged 216 of them into others as
  duplicates (227) and confirmed 342 (323). Sorted by what a finding's
  summary says, again by the finding each issue most resembles: 26 findings
  ask whether a behavior is intended, as the instructions since 0.3.6 tell
  the reviewers to do instead of leaving such a finding out, where the 0.3.5
  run has none; their issues are 7 matched and 24 unmatched ones. Findings
  about documentation rose from 7 to 13, with 12 more unmatched issues. For
  the other findings the number of unmatched issues is as it was (244 and
  241). The questions are not noise for this benchmark: counting the
  recorded verdicts without them gives precision 27.9 and recall 63.3, so
  they hold six of the matched golden comments.
- **The change of this candidate is not in the score.** The comments scored
  are the findings, one per place, as for 0.3.5. Each review of this run was
  also followed by a comment preview, which the score does not use: 147
  inline comments for the 156 high and medium findings with an inline
  location, 7 of them for several places (16 places), after 23 grouping
  passes of one request each. Scored as they would be posted, the shared
  comments could remove at most 9 of the 404 extracted issues.

**The benchmark's corrected counting.** On 2026-11-20 the benchmark changed
how its last step counts (pull request 75 of its repository, in `23a35d0` of
2026-11-21). An issue that the judge matched to a golden comment used to
count as unmatched when another issue already held a match of the same or a
higher confidence for that comment; now every issue the judge matched counts
as matched. The steps that extract issues and group duplicates are unchanged,
and the results the dashboard shows are those of 2026-08-30, counted the
earlier way, so the table above is the one that compares with the dashboard.

The candidate's issues were judged a second time with the corrected step,
with the judge's 1,694 verdicts recorded. Of the 283 unmatched issues, 17
are issues the judge had matched:

| This candidate, core golden comments | Precision | Recall | F2 | High and Critical recall |
| --- | ---: | ---: | ---: | ---: |
| Counted as the dashboard's results are | 27.2 | 67.1 | 51.9 | 75.8 |
| With the benchmark's corrected counting | 28.5 | 67.1 | 52.8 | 75.8 |

Counting the recorded verdicts the earlier way gives the first judging's
numbers exactly, and counting them the corrected way gives the pipeline's own
output, pull request by pull request. No other tool's results were counted
again, so the second row compares with nothing on the dashboard.

Limits: one run of one model combination; the judge model is scheduled for
retirement (not before 2026-11-24), after which these figures cannot be
reproduced with it; the pull requests are public ones of well-known
repositories; and the two judgings cost about US$31 at list prices, by our
estimate from the number of judged pairs.

### Limits of this candidate

- **A small sample with real models.** In the fixtures the fake planner
  groups what the fixture tells it to. With real models, no shared comment of
  [62 reviews](#with-real-models-which-findings-share-a-comment) combined
  different defects, as read by one person; how often a planner does, and
  how often it leaves repeats apart, is not a rate these runs give, and a
  weaker planner left clear repeats apart. The runtime cannot tell a
  well-formed but wrong combination; the preview shows each shared comment
  with its findings and the planner's reason, and each finding keeps its row.
- **The grouping pass is given finding text only**, not source; it has the
  planner's read-only tools, but its instructions say that it needs none.
  The page that writes the comment sees the source of every place and
  decides again.
- **One severity.** Places of one defect that were given different severities
  are not combined, and low findings have no inline comment to share.
- **Large groups.** A group larger than a page's text is planned in parts, so
  it gets a comment per part, each listing the places of its part.
- **One thread, several places.** A thread's status cannot say which of its
  places were fixed. A comment that was posted is never changed, so a place
  fixed later stays in its list.
- **Re-reviews.** A later plan is told which places a posted shared comment
  covers; whether a real planner then skips those places was not run.
- **A place is a file and its lines.** A shared comment's own marker takes
  its other places as written. After their lines moved, a later comment for
  the same defect is another comment than the one posted before, and it is
  planned away from the lines of the earlier one: this errs towards one more
  thread, never towards a finding without one.
- **A marker does not hold line numbers.** The same lines of text elsewhere
  in the same file share it, as for every comment since the first version,
  and comments that quote the same lines are told apart by their order in
  the plan. Thread positions are not compared, since they go stale when
  lines move.
- **Two kinds of comment on the same lines are kept apart at planning
  only.** A shared comment and a comment for one place do not find each
  other by marker, and the rule that keeps them off each other's quoted
  lines uses the threads read before planning. A comment that appears on the
  PR between a preview and its publication (also one that Azure DevOps has
  created but not listed yet), or threads that could not be read, leave the
  later comment to be posted next to the earlier one: one more thread, never
  a finding counted as posted that is not. And the rule lets a shared
  comment stand where the PR has a shared comment with the same file, quoted
  lines and other places: of two defects at the same places, whose comments
  differ by a count given only when the pages are assembled, the second
  passes too and is posted next to what is there.
- **The text above the list is the planner's Markdown.** The runtime checks
  only that it does not end inside a code fence or raw HTML that waits for
  its own end, as CommonMark reads blocks. What is nested inside a list item
  or a quote is read as its text, an inline tag that was left unclosed is
  not checked, and how Azure DevOps renders a text was not compared.

## 0.4.5 after publication (2026-11-20)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.3.0 and tmux 3.2a, in isolated OpenCode profiles with the fake model and
Azure DevOps services, except for the last item.

- **The merged tree.** The pull request was merged with a merge commit whose
  tree is that of the candidate's last commit. CI passed on that commit, on
  `main` and on the tag. That last commit adds the record of the reviews to
  this page and nothing else; the third review was of the tree before it.
- **Source archives.** The release's source archive, downloaded again, is
  byte-identical to the one built from the tag, and so is GitHub's own archive
  of the tag. Both passed the clean-directory installation check: 23 runtime
  modules, 9 prompts and the license as in the archive, the view's JSX source
  not installed, and `--replace` keeping the settings file byte for byte.
- **The Git package.** `github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.4.5`,
  installed by OpenCode's plugin manager, passed the native smoke fixture
  (110 model and 194 Azure DevOps requests), the terminal panel's fixture
  (26 and 57, with one request of the conversation's model) and the setup
  fixture (no model request, 16 Azure DevOps requests). In the terminal UI a
  review was stopped from the panel's foot: the step was clicked and
  declined, picked again with its key, the key pressed once more left no row
  of the question to take, and "Yes" ended the run `CANCELLED`.
- **The npm package.** The registry's integrity and shasum for 0.4.5 equal
  those of the package built from the tag (38 files), the tarball downloaded
  from the registry is byte-identical to it, and `latest` names 0.4.5.
  Installed from the registry, the package passed the same three fixtures
  with the same request counts.
- **On the maintainer's everyday service**, which runs the npm package since
  the release, the 38 installed files are those of the package built from the
  tag, and `/pr-check` of the 1-file test PR reported `READY` and named
  0.4.5; its `STARTED` notice carried the offer to stop the run, as data. No
  model ran.

The step that stops a run was used once on a run of a real model, with the
candidate, for the recording; see the acceptance below for that run and for
what was not verified.

## 0.4.5 release candidate acceptance (2026-11-20)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.3.0 and tmux 3.2a, with isolated OpenCode profiles and the fake model and
Azure DevOps services, except where a real model is named
([the recording](#with-a-real-model-a-review-stopped-from-the-panel-and-the-recording));
what 0.4.4 showed with a real model is in the next section.

0.4.5 lets the terminal panel offer to stop the run under way (see
[what can be done next](ARCHITECTURE.md#what-can-be-done-next)). Of the
server part, `runtime.mjs` sends the run's ID with its STARTED notice, as
metadata, and nothing else changed there. Of the terminal part,
`tui-model.mjs` reads that offer and checks it (`stopOf`), `tui-actions.mjs`
makes the step, its question and the `/pr-stop` command, and `tui-view.jsx`
binds its key, says of a run that has ended that it left nothing to show,
and draws the steps from their names, so that each keeps its element. No
prompt, no setting and no file of the package is new.

### Offline

`npm run check` passes, and `npm test` runs 654 tests (646 for 0.4.4),
all passing.

| Tests | What they establish |
| ---: | --- |
| 3 | The step (`tests/tui-actions.test.mjs`), with scripted dialogs: a run under way offers one step, with its key, which is not the step anything leads to; its command is `/pr-stop` with the run's ID and nothing else; stopping asks first with "No, let it run" first, names the run and its command, and sends nothing unless a person says yes; a review or a preview does not offer it, and a run under way offers nothing else; an answer for a run that ended while the question was open sends nothing and says so; a stop the server part refused is said with its reason; one action at a time; nothing is asked or sent after the part was unloaded. And what is typed into the question finds a row by the beginning of its title: with nothing typed both rows, the one that keeps the run first; `s`, typed once or more, and other stray letters find none; `y` and `n` find their rows; the question before posting answers the same way, and the lists of findings are searched as the host searches. |
| 1 | What the panel shows of it (`tests/tui-model.test.mjs`): the ID is taken only in its form and as the ID of the run the very notice starts; the offer holds from the STARTED notice until the run's receipt, whatever progress follows, with the same notice offering; every command that starts a run is named, and one the panel does not know is not; a notice of an earlier version, one that names another run and one that carries a preview's offer offer nothing; what the runtime answers to a stop is not the run's end; after any receipt nothing is stopped, and a review that no preview follows then offers its own steps; the comment run that follows a review is another run with a notice of its own; a run that starts after a preview takes the preview's steps away; in one of AZPR's own sessions the conversation's run and a run typed there are both offered to be stopped. |
| 3 | The view (`tests/tui-view.test.mjs`): the step is alone in the row at the foot, with its key in brackets and not bold; its key and a click ask first and then send `/pr-stop` for that run to the session on screen, and the left button's press is stopped, so the keyboard stays where it was; the end of a selection of text and the right button pick nothing; an answer is not acted on once the run's receipt arrived or the next run started; a release picks nothing when the run ended while the button was held, also when the next run's step, which the same element draws, is there by then, and still picks after progress of the same run; an action that is open when the part is unloaded sends nothing. And in place of a document the panel says "No report or preview yet." of a run under way and "This run ended with no report or preview to show." of one that has its receipt. And the row is drawn from the steps' names, which stay the same values when the panel's content is worked out again, while what a step shows is read when it is drawn: a preview planned again with another count is said by the element that is there. |
| 1 | The runtime (`tests/runtime.test.mjs`): the STARTED notice of a run carries that run's ID as the one thing it offers, and its progress notices carry nothing; the panel's model offers the step while the run is under way, and the command the step makes stops the run when it is sent to the conversation and nothing when it is sent from another one; the run ends `CANCELLED` and offers nothing; the same command sent after its run has ended stops nothing, and the run that started since goes on. |

The other changed expectations are in existing tests: which notices carry
metadata (a run's STARTED notice now does, with and without
`terminalPanel: manual`), the rule that the terminal part sends a command in
one place, `/pr-comment` or `/pr-stop` and no other, with `/pr-stop` made of
the run's ID alone (`tests/release.test.mjs`), the labels that ask first, and
that a run under way offers nothing on a host that cannot send a command or
has no list dialog, or when an earlier version started it
(`tests/tui-view.test.mjs`).

### In the real terminal UI

The eleven host fixture runs passed on one tree (the hash of the code and
tests was the same before and after).

- **Stopping a run from the panel** (`tests/host-v2-tui-panel.mjs`, from
  source and as the package, in a terminal of 170 by 46). A first review
  starts and its four reviewers are held. The panel lists them as running
  and offers **Stop this run…** at its foot, and nothing else; the step is on
  the line of OpenCode's status bar, under a line that crosses the panel. The
  STARTED notice in the conversation's inbox carries the run's ID as its
  offer. A click on the step asks "Stop this run?", with "No, let it run"
  and the run's ID and command first; Enter takes that row: nothing is sent,
  the run goes on, and what is typed next goes to the prompt. With the
  keyboard in the panel, `s` asks again. `s` pressed once more is typed into
  the question: it then lists no row ("No results found"), Enter does
  nothing, and with the letter deleted both rows are back. "Yes" ends the
  run: the panel
  shows `CANCELLED` within a second (0.2 s in these runs), offers nothing,
  counts the four deleted sessions and says that the run left nothing to
  show, and the conversation holds the runtime's answer to `/pr-stop` and the
  run's receipt. The fixture then goes on as before with a second review,
  whose notices show that with the default setting only the notices that
  offer a step carry metadata: the start of a run, the receipt of a review
  that no preview follows, each preview and the saved preview shown again.
  The runs made 26 model requests by AZPR's sessions (18 for 0.4.4; the
  other 8 are those of the review that was stopped) and 57 Azure DevOps
  requests (49), and still exactly 1 request of the conversation's own
  model.
- **Unchanged**: setup no model request and 16 Azure DevOps requests; smoke
  fresh 110 model and 194 Azure DevOps requests, replacement 92 and 164,
  native 110 and 201; comment scale 34 and 75, with debug off 34 and 71; and
  background compaction 8 model requests in both runs, all as for 0.4.4.

`npm pack --dry-run` lists 38 files, as for 0.4.4. `package.json` has no
dependency and no lifecycle script.

### A click that was lost

In one run of this fixture as the package, the click on **Stop this run…**
did nothing: no question within a minute, and nothing in OpenCode's log. The
run from source had passed, and so had the same click in the package's run
before it.

OpenTUI 0.8.4 sends a press and a release to what its last drawn frame has
under the pointer. The panel drew its steps from a list of objects that
`actionRows` makes anew each time the panel's content is worked out, which
every notice and every answer of the server causes, so the renderer made the
steps anew each time; a step made after the last frame is not in that frame,
and a press or a release then goes nowhere. 0.4.4 has this too, for the steps
of a preview; there the panel is mostly at rest when a person clicks, and
right after a run starts it is not.

To see whether that was it, two copies of the candidate were made to work
the panel's content out again every 5 milliseconds, one drawing the steps as
before and one from their names, and each ran the fixture four times:

| Steps drawn | Result of four runs |
| --- | --- |
| From objects made anew (as 0.4.4) | 4 failed, each at a click that did nothing: three at **Stop this run…**, one at **Adjust findings…** |
| From their names (the candidate) | 4 passed |

The candidate draws them from their names, as it already drew the session
rows from their IDs. This is no test of the package: the copies exist only
for it, and the offline test holds that the row is drawn from names.

### Reviews by a second model

Three reviews of the pull request (GPT-6 Astra at its highest reasoning
effort through the Codex CLI, in a read-only sandbox on a clean clone): of
the first commit, of the correction described below, and of the tree with the
recording; the commit after that one adds this record only. The reviewer ran
the build check and the tests that write nothing, and probes of its own (a
press under one run and a release under the next, on the element both share;
an answer after the session changed or the panel closed); the tests that
write files and the host fixtures ran here, on every tree. None of the three
reported a defect.

One defect was found by reading the change again while the first review ran,
and corrected before the second. The question before a stop is a list the
host lets a person search, and what is typed into it includes the key that
opened it, when that key is pressed once more than meant. The host's search
finds a letter anywhere in a title and selects the best match; `s` is in
"Yes, stop it" and not in "No, let it run", so "yes" was the only row left,
selected, for Enter to take. The two questions (before a stop and before
posting) now give their list a search of its own, by the beginning of a row's
title. On OpenCode 2.3.0, in the panel's fixture: after the second `s` the
question lists no row, Enter does nothing, and with the letter deleted both
rows are back.

### With a real model: a review stopped from the panel, and the recording

The recording at the top of the README and the pictures of the panel in
[the demonstration](DEMO.md#the-terminal-panel) were made with the candidate
(the public Git commit `4427f75`, installed by OpenCode's plugin manager) on
the maintainer's everyday OpenCode 2.3.0 service, with `openai/gpt-6-luna`
for every review role, on Test PR 4 of the maintainer's Azure DevOps test
project (35 changed files). The settings were changed for it
(`outputLanguage: en`, no debug records) and put back afterwards, byte for
byte, with the released plugin. Nothing was posted.

| Step | Result | Time |
| --- | --- | ---: |
| `/pr-review <URL>`, then **Stop this run…** clicked in the panel and "Yes, stop it" | `CANCELLED`: the four reviewer sessions were stopped and deleted, and the panel said that the run left nothing to show | under 1 s from the answer |
| `/pr-review <URL>` again | `COMPLETE`: 4 reviewer sessions, 2 candidate findings, 1 confirmed (medium); the panel offered to stop the run throughout | about 70 s |
| The preview that follows | `PREVIEW`: a summary and 1 inline comment; the panel offered to stop that run as well, then **Post 2 comments…** and **Adjust findings…** | 7 s |
| **Adjust findings…** clicked | The list of findings, left with Escape; nothing changed | |

The commands were sent through OpenCode's command API and the clicks to a
terminal UI attached to that conversation, which the recording shows; every
screen state of the cast was read for the organization's name, addresses of
Azure DevOps, local paths and account names, and none is on screen. This is
one stop of one run, with one model.

### Not verified

- The step was used on one run of a real model, above. A stop while comments
  are posted, and a stop from one of a review's own sessions, were not tried
  with a real model; the runtime's side of both is the `/pr-stop` command
  earlier versions have.
- A run that the panel shows as running after the OpenCode process that ran
  it was restarted cannot be stopped, since nothing runs; that the runtime
  then answers that no active review matches was read in the code and is
  what the test of a step that arrives late shows, not a restart.
- Other OpenCode clients (the desktop app) were not run; they load no
  terminal part.

## 0.4.4 in use: a review, an adjusted preview and its publication with a real model (2026-11-19)

Environment: the maintainer's everyday OpenCode 2.3.0 background service on
Ubuntu 22.04.5 under WSL2, with `opencode-azure-devops-pr-review@0.4.4` from
npm, the maintainer's Azure DevOps test organization and `openai/gpt-6-luna`
for every review role; a preview after each review (the default), debug on,
`outputLanguage: zh-TW`. 0.4.4 was released without a review by a real model
and without its steps used against a live organization (see
[its acceptance](#044-release-candidate-acceptance-2026-11-19)). The
maintainer did both in the terminal UI on the evening of the day it was
published, and reported that lowering a level and posting the comments from
the steps at the panel's foot worked without a problem.

What was on screen was not recorded. What follows was read afterwards from
the conversation's notices and from the debug records of the four runs, on
Test PR 2 of the maintainer's Azure DevOps test project (a draft PR with 1
changed file):

| Step | Result | Time |
| --- | --- | ---: |
| `/pr-review <URL>` | `COMPLETE`: 2 reviewer sessions, 6 candidate findings, 3 confirmed (the other 3 merged into them), all medium | 72 s |
| The preview that follows | `PREVIEW`: a summary and 3 inline comments; nothing posted | 15 s |
| An adjustment, three minutes later: one finding from medium to low | `PREVIEW` again: a summary and 2 inline comments, the lowered finding in the summary only; nothing posted | 22 s |
| Posting that preview, four minutes later | `POSTED`: the summary and the 2 inline comments (lines 29 and 37 of the changed file), then the PR's threads read back; 7 Azure DevOps requests, none retried | 2 s |

- **The offer.** The notice of each preview carried what can be done next in
  its metadata (`azpr.next`), as the panel reads it: after the first preview,
  posting 4 items and adjusting 3 findings, all medium; after the second,
  posting 3 items, with one finding low that was medium. No other notice
  carried one.
- **The adjustment.** The planner's input of the second preview holds the
  adjustment (one severity change, with the rule that it is final) and the
  finding at its new level; the first preview's input holds none. The saved
  review still holds that finding at medium, with the adjustment beside it.
- **The name.** The conversation was new and nobody had named it; the review
  that started in it named it after the PR, `AZPR: PR #2 (<repository>)`.
- **The conversation's own model** never ran: the conversation has no
  message, and the 14 notices of the four runs are in its inbox, each
  steered.

**Limits.** One review of a 1-file PR, with one model. The run records keep
no arguments of a command, so they do not tell a step picked in the panel
from the same command typed: that the adjustment and the publication were
picked there is the maintainer's report, not something the records show.
What the findings and the comments say was not judged here. The comments are
on the test PR.

## 0.4.4 after publication (2026-11-19)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.3.0 and tmux 3.2a, in isolated OpenCode profiles with the fake model and
Azure DevOps services.

- **The merged tree.** The pull request was merged with a merge commit whose
  tree is that of the candidate's last commit. CI passed on that commit, on
  `main` and on the tag. That last commit changed two documents after the
  ninth review; a tenth review, of the tree that was merged, found nothing to
  change either.
- **Source archives.** The release's source archive, downloaded again, is
  byte-identical to the one built from the tag, and so is GitHub's own archive
  of the tag. Both passed the clean-directory installation check: 23 runtime
  modules, 9 prompts and the license as in the archive, the view's JSX source
  not installed, and `--replace` keeping the settings file byte for byte.
- **The Git package.** `github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.4.4`,
  installed by OpenCode's plugin manager, passed the native smoke fixture
  (110 model and 194 Azure DevOps requests), the terminal panel's fixture
  (18 and 49, with one request of the conversation's model) and the setup
  fixture (no model request, 16 Azure DevOps requests). In the terminal UI
  the steps at the panel's foot were clicked and picked with their keys, an
  adjustment was applied from the foot of its list, a preview was posted
  after the question, and neither a selection of text let go over a step nor
  a step that was pressed and then left picked anything.
- **The npm package.** The registry's integrity and shasum for 0.4.4 equal
  those of the package built from the tag (38 files), the tarball downloaded
  from the registry is byte-identical to it, and `latest` names 0.4.4.
  Installed from the registry, the package passed the same three fixtures
  with the same request counts.

No review with a real model ran on 0.4.4, and the steps at the panel's foot
were not used against a live Azure DevOps organization; see what the
acceptance below lists as not verified.

## 0.4.4 release candidate acceptance (2026-11-19)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.3.0 and tmux 3.2a, with isolated OpenCode profiles and the fake model and
Azure DevOps services. Nothing here used a real model or Azure DevOps; what
0.4.3 showed with both, the day before, is in the next section.

0.4.4 lets the terminal panel offer the next step after a review or a preview
in one row at its foot, whose steps send the command, names a conversation
nobody named after its PR, and changes several texts of setup (see
[what can be done next](ARCHITECTURE.md#what-can-be-done-next)). Of the
server part, `comments.mjs` gained `previewActions`; `runtime.mjs` sends that
with the notices that offer a step, holds it to the preview its notice shows,
and names an unnamed conversation while it follows the renames the host
reports; `host.mjs` tells an unnamed conversation, `attribution.mjs` writes
its name, and `setup.mjs` describes what each model is for and where every
setting is described. The terminal part gained `src/tui-actions.mjs`;
`tui-model.mjs` reads the offer and checks it, and `tui-view.jsx` draws the
row. `install.sh` copies one more file. No prompt and no setting changed.

### Offline

`npm run check` passes, and `npm test` runs 646 tests (612 for 0.4.3),
all passing.

| Tests | What they establish |
| ---: | --- |
| 10 | What the steps do (`tests/tui-actions.test.mjs`, new), with scripted dialogs: what a notice offers, each with its key, and the step the others lead to; a label that ends in "…" asks before anything is sent, and one that does not is sent at once; a command is made only of a review ID, finding IDs, level names and the word for the review's comments, and is read by the same parser as a typed one; posting asks first with "no" first and sends nothing otherwise; findings are adjusted in a list whose last row applies every change with both lists in full, and what is saved is where a person starts; the same from the foot of the list, which acts once and only while that list is open, also where a dialog that was closed answers nothing; an answer for what the panel no longer offers sends nothing and says so, for every step, and a finding picked from the list of an offer that is gone is not asked about; a command that was refused or did not get there is said with its reason, on one line; one action at a time; nothing is asked or sent after the part was unloaded. |
| 3 | What the panel shows of it (`tests/tui-model.test.mjs`): every value of an offer is checked, and anything unexpected, or an offer without the word for the review's comments, offers nothing; the offer is taken from the notice that happened last, for the review shown, from the inbox and from a delivered message alike, goes with its kind of document (a preview is planned under a report and never posted from there), names its notice, and is gone once a run starts or another receipt arrives; the receipt of a run whose preview was replaced (`REPLACED`) ends that run in a panel that showed it running, with no progress and nothing offered, but is not what happened last, so another command's preview stays in view; a session at rest is `finished` until a receipt names it, and stays so where none does. |
| 4 | The view (`tests/tui-view.test.mjs`): the steps are one row at the foot, each with its key in brackets and the main one bold, wrapping as whole items under a line; a click and the key ask first and then send `/pr-comment` with the review's ID and the word to the session on screen; a left mouse-down on a step is stopped, so the keyboard stays where it was, and a key is dim while the prompt has the keyboard; the release that ends a selection of text picks no step, also not the one that asks nothing, and neither does a release without its press on that step, one for an offer that changed while the button was held, one after the pointer left the step, or one whose press was given up (by the release of a selection, another button, or a press or release elsewhere in the panel); an answer counts only while the panel still shows that offer there (not after another notice, a run that started, a closed panel, another session, another plugin's panel or a panel no longer drawn); nothing is offered while a run is under way, for a notice without the data, or on a host that cannot send a command or has no list dialog; an action that is open when the part is unloaded sends nothing. |
| 13 | The runtime (`tests/runtime.test.mjs`): a preview's notice, the saved preview shown again, and the receipt of a review that no preview follows carry the offer as the review is at that moment (after an adjustment, after publication started, held, or with nothing left to post), and a review that a preview follows carries none; the commands of the steps adjust and post like typed ones; after a command typed in the review's own session planned the preview again, the conversation's panel still shows the first preview, and each of its steps is refused before anything is posted, adjusted or planned, while the saved preview shown again offers steps that are taken and a typed command acts as before; a preview that another command adjusted or posted while its run's sessions were deleted (also one posted after an earlier publication of that review) is neither enclosed nor offered, its run ends with a receipt that says `REPLACED`, and the panel's model is the same before and after that receipt; such a run does not make its review the current one (a command without a review ID still acts on the review that was used last), and a panel that showed it running sees it end; a preview that is planned again while the first run saves the record after its receipt was made leaves that receipt offering the preview it shows, whose step is then refused; a step refused for its word leaves the conversation's current review as it is, in the process and on disk, so that a command without an ID still posts to the other pull request; a review's receipt offers nothing once a preview of that review was planned during its cleanup; a conversation nobody named is named after the PR by a check or a review, a name that is there stays, a refused command names nothing, and a host that cannot rename, fails or does not answer holds no command up. The renames the host reports decide, in scripted orders that the tests follow by the naming's own events (the turn in which the host answers a write of a name), not by how long a command takes: a name given between the read and the write is written back, also when it is given twice; so is a name that follows someone's choice of AZPR's very words while AZPR's write is under way, whether the host reports all of it at once or a little later, and a name that is followed by AZPR's words afterwards (in doubt the other name stays); of several names in a row the last one is written back, in one write when the host has reported all of them, and AZPR's own words are never written back as someone's name, also when the report of AZPR's first write comes after a name was written back; once that write-back was reported, someone's own choice of AZPR's words stands; AZPR writes four times at most; a rename reported during the read stops the naming, also when the host reported other conversations' renames before it; another conversation's rename is ignored and does not put a write-back off; a host without the feed gets no name, one that never reports AZPR's own rename or refuses the write ends the watch by itself, a feed that fails while the conversation is read leaves no rejection without a handler, a second command starts no second watch of the same conversation, and a write that the host answers long after the watch would have closed is still followed by the name it replaced. Unloading the plugin waits for a write that is under way and writes back the name it replaced, ends a watch that only waits within a moment, and does not wait without end for a host that never answers. In each case the subscription is closed. |
| 2 | `previewActions` itself (`tests/comments.test.mjs`): the offer for an unadjusted, an adjusted, a held, an unplanned and a published review, a summary cut to 160 characters, and no offer beyond 200 findings; and the word for a review's comments: the same from the saved record, another one for another preview, no preview, another review or other adjustments, whatever order they were typed in, and unchanged by posting. |
| 2 | The name a conversation gets, from the URL alone, without the organization or the PR's own title (`tests/attribution.test.mjs`); and that the sections of the README which the runtime names are there (`tests/release.test.mjs`). |

The other changed expectations are in existing tests: the `--seen` option of
`/pr-comment` (`tests/output.test.mjs`), the description of the commands of
an AZPR without settings, the hints and the search lines of the
model rows, the section of the README that "Settings file" and `--help` name
(a test also checks that the README has that heading), the **Deep models**
rows of `/pr-check` (the same model with a higher variant is not a repeat),
the untitled rule and the new host capability, and the rule that the terminal
part sends a command in one place, `/pr-comment` alone
(`tests/release.test.mjs`).

### In the real terminal UI

The eleven host fixture runs passed on one tree (the hash of the code and
tests was the same before and after).

- **The steps at the panel's foot** (`tests/host-v2-tui-panel.mjs`, from
  source and as the package, in a terminal of 170 by 46). After a review that
  no preview follows, the row offers **Preview comments** and the adjustment,
  and no posting. After a preview it offers **Post 5 comments…** and the
  adjustment, and nothing to reset; the row is on the line of OpenCode's
  status bar, the line above it is level with the lower edge of the prompt,
  and nothing is drawn under it. The panel is then read to its end, where the
  row is still in its place, and the keyboard is given back to the prompt: a
  `p` typed there is a letter and asks nothing. A click on the adjustment
  opens the list of findings, with nothing to apply yet; typing filters it;
  one finding is left out, and a click on **apply** at the foot of the list
  applies it: the runtime answers in the session on screen with a new preview
  that says what a person left out, the panel shows it from its beginning and
  offers 4 comments and the reset, and what is typed next still goes to the
  prompt. Text is then selected with the mouse from the preview's heading
  down to the row and let go over **Reset adjustments**, which asks nothing:
  no command is sent and the panel shows what it showed. (With the release
  taken for a click, as the candidate had it until then, the same step of
  this fixture failed on OpenCode 2.3.0: the reset was sent.) The button is
  then pressed on **Reset adjustments** and let go after the pointer has
  left it: nothing is sent either. (Without a look at where the pointer is,
  that step failed as well: OpenTUI sends the release to the step that was
  pressed.) With the keyboard in the panel, `a` opens the list again, a second
  finding is left out, and `ctrl+s` applies it. The key `p` asks before
  posting with "No, post nothing" first: Enter posts nothing, and "Yes" ends
  in `POSTED` with the summary and two comments on the fake PR, after which
  nothing is offered. With the default setting only the notices that offer a
  step carry metadata, and only that offer; with `terminalPanel: manual` they
  carry both. The runs made 18 model requests by AZPR's sessions
  (15 for 0.4.3; the others plan the two adjusted previews) and
  49 Azure DevOps requests (31), and still exactly 1 request of
  the conversation's own model.
- **Setup** (`tests/host-v2-tui-setup.mjs`, from source and as the package).
  Without settings the command list describes the six review commands as
  "AZPR is not ready here; run /pr-setup to see what it needs". The settings
  list shows `Review model for /pr-review` and `Deep model for /pr-deep` with
  their values; the deep model's dialog says "Stronger than the review model,
  or a higher variant" in its search line, the variant dialog "A higher
  variant reasons longer", and leaving them saves nothing. "Settings file"
  names the README's section "All settings and defaults" and its address. No
  model request and 16 Azure DevOps requests, as for 0.4.3.
- **A conversation's name** (`tests/host-v2-smoke.mjs`, fresh, replacement
  and native). A conversation created without a title has none on OpenCode
  2.3.0; after `/pr-check` in it its title is `AZPR: PR #123 (repository)`,
  the conversation that was created with a title keeps it, and no model was
  asked. The check's debug record says `named`: OpenCode 2.3.0 reported
  AZPR's rename to the plugin's subscription, which is what the guard against
  replacing a name given in the same moment rests on; the record of the check
  in the named conversation says `kept`. That check adds 7 Azure DevOps
  requests to each run: fresh 110 model and 194 Azure DevOps requests,
  replacement 92 and 164, native 110 and 201.
- **Unchanged**: comment scale 34 and 75, with debug off 34 and 71,
  and background compaction 8 model requests in both runs, as
  for 0.4.3.

`npm pack --dry-run` lists 38 files (37 for 0.4.3); `src/tui-actions.mjs` is
new. `package.json` has no dependency and no lifecycle script.

### How the row got its place

The first candidate drew the steps as rows of full sentences under the
panel's header, each with the command it sends beside it. The maintainer
installed that candidate (the pull request's commit, as a Git package) and
used it: after a preview was read to its end, what could be done with it was
at the other end of the panel. Three layouts were then recorded in the real
terminal UI with stand-in services and read as text, row by row, before one
was chosen: the same block at the foot of the panel, a band as tall as the
prompt area beside it (at 150 by 42, 120 by 32 and 200 by 50), and one row on
the panel's own ground (at 150 by 42 and 120 by 32). The row is what this
candidate has. The same
recordings showed three things the fixtures now check: a click on a step
gave the panel the keyboard, so that the next key typed was taken for the
panel's; a preview that was planned again arrived scrolled to where the one
before it was left; and text that scrolled touched the panel's header.

### The pictures of setup

`docs/assets/setup-dialogs.gif` and `docs/assets/setup-settings.png` show
AZPR's dialogs in the real terminal UI of OpenCode 2.3.0, with this
candidate installed from source. They were recorded with
`docs/assets/record-terminal.py` and rendered with
`docs/assets/render-terminal-demo.py`, as the other recordings are, but not
against Azure DevOps: the organization (`contoso`) and the token are test
values, a stand-in on the same machine answered the one request that checks
the token, and two of the listed models are entries of the recording's
configuration. A live recording would show the maintainer's organization.
Both pictures say so in the line above the terminal and in the line below it;
the terminal's status bar is cropped. The recording opens the dialogs from
the command palette, so that the conversation holds no notice with a path of
the recording machine; every frame shown was read as text for paths and
names before it was used.

### Reviews by a second model

Nine reviews of the pull request followed (GPT-6 Astra at its highest
reasoning effort through the Codex CLI, in a read-only sandbox on a clean
clone), each of the tree as corrected after the one before. The reviewer ran
the build check and the tests that write nothing, and reproduced what it
found with probes of its own; the tests that write files and the host
fixtures ran here, on every corrected tree. The first eight reviews reported
nineteen defects (3, 4, 2, 3, 2, 2, 2 and 1), each confirmed against the code
and corrected, with a regression test where the defect was in the code; the
ninth, of the code described above, found nothing to change:

- **An answer for what the panel no longer offered was acted on** (first
  review; one more step in the sixth, and the mouse in the seventh and the
  eighth). A dialog can stay open for any time.
  When the preview was planned again meanwhile, "Yes" still sent the command,
  which would have posted a preview nobody had read; a panel that was closed,
  or another session on screen, changed nothing either. Each step now comes
  with a check that the panel still shows that notice's offer in that
  session. The sixth review found that a finding picked from the list of an
  offer that was gone still opened the question about that finding (nothing
  could be sent from it, but the action went on); the list's answer is
  checked as well now. The seventh found that an offer which changed while
  the mouse button was held on a step let the release act on the new one:
  **Reset adjustments**, which asks nothing, would have reset a preview that
  was not the one pressed. A click is now the press and the release on one
  step of one offer. The eighth found that a press which was given up (its
  release was the end of a selection, or never reached the step) stayed on
  record and could make a later release a click; a press now ends with every
  other press or release the panel sees.
- **A command was bound to its review, not to the preview on screen** (second
  review). That check knows only what its conversation was told: after a
  command typed in the review's own session had planned the preview again,
  the conversation's panel still offered the first one, and posting from it
  posted the second. Every command of the panel now names the preview and the
  adjustments it was picked for (`--seen`), and the runtime refuses it when
  they are others. The fifth review found that a step refused like that had
  already made its review the conversation's current one, so that the next
  command without an ID could act on another pull request than the one used
  last; the word is compared first now, and a refused step changes nothing.
- **A late receipt showed one preview and offered another** (first review;
  two consequences of the correction in the fourth, one more in the fifth). The command locks are
  released before a run's sessions are cleaned up, and the offer was read
  after that. A preview that another command replaced or posted before its
  receipt is neither shown nor offered now. The fourth review found that
  such a run still made its review the conversation's current one, so that a
  command without a review ID acted on another review than the panel showed,
  and that a panel which showed the run as running never saw it end when the
  other command was answered in another session: the run now ends with a
  receipt of its own status, `REPLACED`, which changes neither. That
  correction had put the save of the record between the look at the review
  and the receipt, and the fifth review showed that a preview planned again
  during that save was offered under the text of the one before. The
  receipt's text and offer are made in one moment now, and the record is
  saved after them.
- **Naming a conversation could replace a name given in the same moment**
  (first review; three more cases in the second, two in the third and one in
  the fourth). The
  title was read and then written. The host has no rename that applies only
  to an unnamed conversation, and nothing ties a rename it reports to the
  call that made it, so no plugin can rule this out; the renames the host
  reports now decide, and AZPR's own name gives way wherever there is doubt.
  The second review found that a read of that report could reject with
  nobody listening, that two commands in a row could each watch the same
  conversation, and that the watch gave up while its own write was still
  under way. The third found that a report with AZPR's own words was taken
  for AZPR's write although someone else could have chosen the same words,
  and that unloading the plugin closed a watch whose write was still under
  way. The fourth found an order of three renames in which AZPR's own words
  were written back as if they were someone's name. Each is corrected; what
  remains is said in
  [the architecture](ARCHITECTURE.md#authorization-and-isolation): a person
  who gives a name and then exactly the words AZPR wrote last, both in that
  moment, keeps the name given first.

- **The naming tests depended on how long a command took** (sixth review;
  one case left over in the seventh).
  Several cases looked at the watch after the check's receipt and expected it
  open, which holds only while the check ends within the 60 ms the watch
  stays open there; a busy machine would have failed them. They follow the
  naming itself now: the fixture's host says in which turn it answered a
  write of a name, what has to happen is waited for, and what must not happen
  is given a pause in which it would have. Run eight times at once with every
  processor kept busy, they passed each time; four earlier defects put back
  into the code one at a time each made them fail.

Between the reviews the corrections, and what they touch, were read again
here, which found five more defects; each has a test that fails without its
correction:

- The release of the mouse button that ends a selection of text was taken for
  a click. OpenTUI sends that release to whatever lies under the pointer, so
  text selected down the panel and let go over **Reset adjustments**, which
  asks nothing, sent that command; the fixture's step showed it on OpenCode
  2.3.0 before the correction. The same release over a session's row opened
  that session, and over `close` closed the panel, since 0.4.2; both were
  seen on that host with the earlier handlers.
- A step that was pressed and then left was still picked when the button was
  let go elsewhere, since OpenTUI sends that release to the element that was
  pressed; the fixture showed this as well.
- The check for a rename that the host reports while the conversation is read
  looked only at the first event the feed held, so a name of this
  conversation behind another conversation's rename was missed, written over
  and then written back.
- The moment AZPR waits before it writes a name back began again with every
  event of the feed, so other conversations' renames could put the write off.
- Whether a preview was posted since it was rendered was told by whether
  publication had begun: a review published before, planned again and posted
  by another command while that run ended still got a receipt that said
  `PREVIEW`.

### Not verified

- The steps at the panel's foot were not used against a live Azure DevOps
  organization or after a review by a real model. The candidate the
  maintainer used at home was the first one, with the rows under the header.
- That a name given in the very moment AZPR names a conversation is written
  back was shown with scripted orders of renames; on the real host only that
  the renames are reported was checked. A host that reported renames in
  another order than they took place would mislead it.
- The recording at the top of the README predates the row; it shows the panel
  of 0.4.2.
- The pictures of setup show stand-in services, as said above.
- Other OpenCode clients (the desktop app) were not run; they load no
  terminal part.

## 0.4.3 in use: a first setup and a review with a real model (2026-11-19)

Environment: the maintainer's everyday OpenCode 2.3.0 background service on
Ubuntu 22.04.5 under WSL2, with `opencode-azure-devops-pr-review@0.4.3` from
npm, the maintainer's Azure DevOps test organization and `openai/gpt-6-luna`.
0.4.3 was released without these two checks (see
[its acceptance](#043-release-candidate-acceptance-2026-11-18)); they were
made the day after. Nothing was posted.

**A first setup in the dialogs.** The plugin entry and the settings file
were removed (after backups) and the service restarted, so that it had no
AZPR command and no private role. The maintainer then installed 0.4.3 with
`opencode plugin add`, opened the terminal UI and answered the dialogs:
organization, no proxy, the token, a model. What the dialogs showed was not
recorded; what they left was read afterwards:

- The settings file, complete and readable by its owner only (mode 600), and
  a token file made for it, `pat-<organization>` beside it (mode 600), with
  the same bytes as the token file used before. So the token Azure DevOps
  was asked about is the one that was saved.
- In the project directory where the setup ran, the seven commands and seven
  private roles (five of the review profile, two of the quick profile; the
  deep profile has no model after a first setup), without a restart.
- In another project directory, which the service had opened before the
  package was added, the review commands were still the ones that only say
  so. This is as designed: settings saved from another directory are read
  after a restart. But the command list described them as "AZPR setup
  required", although setup was done and only the restart was missing.
  0.4.4 changes those words. After a restart both directories had the
  commands and the roles.

**A review with a real model.** The review and quick models were then set to
`openai/gpt-6-luna` and the service restarted; the other settings were those
a first setup leaves (`outputLanguage: en`, debug off, a preview after each
review). On Test PR 2 of the maintainer's Azure DevOps test project (1
changed file), through OpenCode's HTTP API:

| Step | Result | Time |
| --- | --- | ---: |
| `/pr-check` | `READY` | 5 s |
| `/pr-review <URL> --preview` | `COMPLETE`: 2 reviewer sessions, 5 candidate findings, 3 confirmed, all medium | 60 s |
| The preview that follows | `PREVIEW`: a summary and 3 inline comments; nothing posted | 10 s |

With debug off the run deleted its two reviewer sessions when it ended and
kept the verification session, which holds the report; the comment run kept
none.

**The notices and the conversation's own model.** During the three commands
the conversation's model never ran: the conversation had no message, and ten
notices waited in its inbox, each steered and none waking a model. One
ordinary prompt was then sent to that conversation, with its model set to
`openai/gpt-6-luna`. Its messages afterwards, in order: the model switch,
the ten notices, the prompt, one answer of the model (19,505 input and 89
output tokens), and the end of the turn. The inbox was empty, 15 seconds
after the prompt. The answer named the three findings and said that the
preview was not posted. With notices queued as before 0.4.3, OpenCode would
have given each a turn of its own, eleven in all (measured only in the
fixtures: 17 requests for 16 notices and a prompt).

**Limits.** One run each, on a 1-file PR. The review was driven through the
HTTP API, so the terminal panel was not on screen. The steps of the
maintainer in the dialogs were not recorded, and the dialogs were not used
to change an existing setup. The earlier settings were put back afterwards.

## 0.4.3 after publication (2026-11-18)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9, OpenCode
2.3.0 and tmux 3.2a, in isolated OpenCode profiles with the fake model and
Azure DevOps services.

- **The merged tree.** The pull request was merged with a merge commit whose
  tree is that of the candidate's last commit. CI passed on that commit, on
  `main` and on the tag.
- **Source archives.** The release's source archive, downloaded again, is
  byte-identical to the one built from the tag, and so is GitHub's own archive
  of the tag. Both passed the clean-directory installation check: 22 runtime
  modules, 9 prompts and the license as in the archive, the view's JSX source
  not installed, and `--replace` keeping the settings file byte for byte.
- **The Git package.** `github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.4.3`,
  installed by OpenCode's plugin manager, passed the native smoke fixture
  (110 model and 187 Azure DevOps requests), the terminal panel's fixture
  (15 and 31, with one request of the conversation's model) and the setup
  fixture (no model request, 16 Azure DevOps requests): the dialogs set AZPR
  up from a profile without settings, and the review commands worked without
  a restart.
- **The npm package.** The registry's integrity and shasum for 0.4.3 equal
  those of the package built from the tag (37 files), and the tarball
  downloaded from the registry is byte-identical to it. Installed from the
  registry, the package passed the same three fixtures with the same request
  counts.

No review with a real model ran on 0.4.3, and its dialogs were not used
against a live Azure DevOps organization; see the acceptance below for what
was probed live.

## 0.4.3 release candidate acceptance (2026-11-18)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, OpenCode 2.3.0 and
tmux 3.2a, with isolated OpenCode profiles and the fake model and Azure DevOps
services. One read-only probe, described below as live, sent a few `GET`
requests to the maintainer's Azure DevOps test organization; everything else
used neither a real model nor Azure DevOps. Nothing was posted.

0.4.3 brings setup into OpenCode's terminal UI and changes how AZPR leaves
its notices in a session's inbox (see [architecture](ARCHITECTURE.md#setup)
and [commands and workflows](ARCHITECTURE.md#commands-and-workflows)). Of the
server part, `setup.mjs` was largely rewritten (the table of rows, the RPC,
the access check, the token file, the loading of a first setup),
`azure.mjs` gained `access` and an option of `request` (how often a read is
repeated), `config.mjs` exports its single-value checks, `runtime.mjs`
exports the reading of the CA file (a regular file only, now) and says with
the rule of its preflight whether the settings and the PAT file are still
what it loaded, and `session.mjs` leaves notices steered.
The terminal part gained `src/tui-setup.mjs`, and `tui-view.jsx` the token
field and the wiring of the dialogs. `install.sh` copies one more file. No
prompt and no setting changed.

### Setup in the terminal UI

**What the terminal UI offers a plugin.** Read from OpenCode 2.3.0's source
and then used on the real host: the TUI plugin API has the host's own dialogs
(a searchable list with groups, a one-line text prompt, a confirmation, an
alert), a plugin's terminal part can call RPC methods its server part
registered, and a plugin's own dialog can take keys and pastes itself. The
host's text prompt shows what is typed, and OpenTUI 0.8.4's text fields have
no hidden mode: OpenCode's own `/connect` shows a pasted API key. A token
field that draws only bullets and a count is therefore AZPR's own.

**The request that checks a token, live.** `GET
https://dev.azure.com/{organization}/_apis/git/pullrequests?$top=1&api-version=7.1`
with a PAT that has only Code (Read) and Pull Request Threads (Read & write):

| Sent | Answer |
| --- | --- |
| The valid PAT | 200, JSON with a list of at most one pull request (2.6 KB) |
| A token Azure DevOps does not know | 401, no content, with Azure DevOps's own response header |
| The same, for an organization that does not exist | 404, `text/plain`, with that header |

`_apis/git/repositories` answered the same way but ignores `$top`, so its
answer grows with the organization. `_apis/connectionData`, which names the
token's owner, answered `api-version=7.1` with 400
(`VssInvalidPreviewVersionException`): it exists only as a preview version,
so AZPR does not use it and names no account. The valid PAT was sent only to
its own organization.

**Offline.** `npm run check` and 612 tests (554 before this work). New:

| Tests | What they establish |
| --- | --- |
| 21 | What the dialogs ask and in which order (`tests/tui-setup.test.mjs`), with scripted answers and a stand-in for the server part: organization, proxy, token, model, one save; the CA file only after a proxy; leaving at any step saves nothing; a refused answer is asked again with its reason and the text typed; a refused token and an unknown organization; an unreachable Azure DevOps offers the proxy or the CA file and checks the same token again; unchecked saving, and a saved token kept unchecked; the settings list, its values and the restart note; the confirmation of posting without a preview, with the safe answer first; models with variants, and a model that may be off switched off also where OpenCode offers none; a token saved with the organization it was checked for, and another organization asking for a token of its own, both saved together or neither, with the place of the earlier token shown; one server part for a setup from its first question to its save; a setup that is stopped ending at its next step without saving; one setup at a time; the hint once. No dialog text and no toast holds a token. |
| 28 | The server part (`tests/setup.test.mjs`): the dialogs against the real handlers, ending in an owner-only token file named for its organization, complete owner-only settings and a loaded runtime; the access check for each kind of refusal, each one request, and nothing sent for an answer that is not text or for a token with quotes or other signs in it, which setup could not replace later; the saved token sent only to its organization, through the saved proxy and with the saved CA file; answers checked without being saved, a CA file that is no regular file refused, and a proxy's user name and password in no answer, the saved one's or a newly typed one's; one setting saved at a time and the restart state, and a value that is chosen again writing nothing; the restart state following the runtime's own rule (another token in the PAT file, any other settings text, defaults another load wrote in), whoever made the change; the token file these settings name for their organization replaced in one step, and refused for a symbolic link, a directory others can write to and a file that holds something other than one token (a private key, a line of JSON, a KEY=VALUE pair, a path, a short word); the token and the settings written under one lock, so that two setups saving at the same moment leave no organization with the other's token; every other token in a file that did not exist: two settings files that share AZPR's directory, also for one organization, a name another settings file already uses, a token file named without an organization, the default PAT file of setup with options, and another organization, with the settings switching organization and token in one write, the earlier pair intact when that write fails, a failed save taking away only the file it made, and settings and a token that are in place staying reported as written when the cleanup after them fails; a token saved only for the organization it names, and an organization asked for a token of its own also while the earlier token's file cannot be read, and where the settings named a token but no organization; the default PAT file neither taken for a saved token nor written unless the settings name it; a settings file removed while AZPR runs; a settings file setup cannot change; the options of `/pr-setup`; a process that found no settings loading none when another process saves them, also after a save of its own, and settings or a token that took the place of the ones this setup saved (after a load that failed, in the moment its save ended, or in the moment before the load), settings its save left unusable (also where the token arrives right after the one look at its file, in the dialogs' save and in `/pr-setup --replace`), and settings switched off during the load, all left for the restart; one save at a time through the RPC and the options, until the load that follows it has ended; a first setup that cannot be loaded, a host call that fails on the way, a command name another plugin took (while AZPR starts, before a load, or at the last moment) left to that plugin, no command registered where the host cannot say which names are taken, a `/pr-setup` during a load putting nothing in its way, the commands that say "setup required" never put back over a runtime that was loaded meanwhile, and a save that ends after the plugin was unloaded. |
| 8 | The view itself (`tests/tui-view.test.mjs`, which loads the compiled `src/tui.js` with stand-ins for what the host provides). The wiring of the dialogs: the dialogs of one setup talk to the server part of the project whose session was on screen when they opened, also when a session of another project comes on screen before the save; they open only for the marked notice in the session on screen; a setup that is open when the part is unloaded saves nothing afterwards; a loaded first setup makes the terminal UI read that project's commands again; the hint's timers end with the part; and on a host without the dialogs or the RPC the part does nothing. The token field: typed characters, a paste with blanks and line breaks, keys that are no characters, backspace and ctrl+u; nothing it shows holds four characters of what was entered in a row, only bullets and a count; Enter hands the value on once; at most 2,048 characters are kept; an empty value is given only where a saved token may be kept; and the field forgets the value when it is unmounted. |
| 1 | `access` in the REST client: its request, one attempt also for transient failures, and the kind of each refusal, including the answers the live probe saw. |

**In the real terminal UI** (`tests/host-v2-tui-setup.mjs`, new). OpenCode's
TUI runs in a detached tmux session of 150 by 44 cells, and the fixture reads
its screen and types and pastes into it. AZPR starts without usable settings:
from source the installer's placeholder file, as the package no settings
file at all. Both installations passed every step:

| Step | Seen on the screen and on disk |
| --- | --- |
| The TUI starts | It says once that AZPR is not set up and names `/pr-setup`; every review command is described as "setup required". |
| `/pr-setup` | The organization dialog opens. An answer that names no organization is refused in the dialog; the URL of a pull request is taken. |
| Proxy | Asked next, with the note that Enter skips it; skipped. |
| Token | The dialog names where to create one for this organization. A pasted token appears as 16 bullets and its length. A token the fake Azure DevOps refuses is reported there and asked for again. |
| Azure DevOps unreachable | With every connection dropped, the dialogs report that Azure DevOps could not be reached, offer the proxy, and after it check the same token again, which is accepted. |
| Model | The host's models under their provider's name; typing filters them; the model's variants follow, with its own default first. |
| Saving | A summary, then the result with the next commands. The token file, made for it and named for the organization (`pat-fixture` in AZPR's directory), holds the token alone with mode 600 in a directory of mode 700; the settings file is complete, mode 600, and names it. Azure DevOps was asked twice: for the refused token and for the accepted one. |
| No restart | The review commands are the real ones, in the server's list and in the TUI's suggestions, and `/pr-check` answers READY. |
| `/pr-setup` again | The settings as a list with their values; typing filters them. The output language is changed: it is saved, a toast and the list's title name the restart, and `status` says `restart`. |
| After a restart | The change is in use, `/pr-check` is READY, and the TUI gives no hint. |

Setup asked no model. Neither token is on any screen the fixture read, in the
host's log, or in the conversation's inbox or messages; of everything the
fixture's OpenCode wrote (configuration, data, cache, state and home), only
the token file holds the accepted token, and nothing holds the refused one.

Two things about the host surfaced while this fixture was written. A change
of commands that a plugin makes after it was loaded is announced without a
location, and the terminal UI then keeps the suggestions it has: the server
part now publishes an event of its own, and the terminal part reads the
commands again. And the runtime's `fetch` tries a dropped connection again by
itself, so a fixture must drop every connection to be unreachable.

### Notices and the conversation's own model

**How OpenCode 2.3.0 hands waiting notices to a conversation's model.**
Measured on the real host without any plugin, with a fake model that records
each request: synthetic notices admitted through the HTTP API with
`resume: false`, queued or steered, then the conversation's model made to
run.

| Situation | Queued notices | Steered notices |
| --- | --- | --- |
| Idle conversation, 3 notices, before any prompt | 0 requests | 0 requests |
| The same, then one prompt | 4 requests: the prompt, then one per notice | 1 request: the 3 notices and the prompt together |
| The same, the prompt itself sent queued | 4 requests | 2 requests: the notices, then the prompt |
| 2 notices arrive while the model answers (one step) | 2 further requests after the answer, without a prompt | 1 further request |
| 2 notices arrive while the model is between tool calls | 2 further requests after the turn | none: both notices are in the turn's next request |
| Idle conversation, 2 notices, interrupted with `resume: true` | 0 requests; the notices wait | 0 requests; the notices wait |
| Idle conversation, 2 steered notices, the host restarted | — | 0 requests after the restart; 1 with the next prompt |

So a notice starts no model response only in an idle conversation, queued or
steered; that was already so before 0.4.3. What the change removes is the
request per notice. The terminal panel's fixture now requires it: after a
review, a comment run and the saved preview shown again, 16 notices wait in
the conversation's inbox; the fixture's one prompt then makes exactly 1
request of the conversation's model (17 with 0.4.2), and the inbox is empty
afterwards. The panel reads the same notices as before, from the inbox and
from the delivered messages.

### The host fixtures

The eleven host fixture runs passed on one tree (the hash of the code and
tests was the same before and after), the nine that existed with the request
counts of 0.4.2: fresh 110 model and 187 Azure DevOps requests, replace 92
and 157, native 110 and 194, comment scale 34 and 75, and with debug off 34
and 71, background compaction 8 and 8, and the terminal panel 15 model
requests by AZPR's sessions and 31 Azure DevOps requests, from source and as
the package. The two new setup runs made no model request and 16 Azure DevOps
requests each. In the native smoke run `/pr-setup` with options now ends in a
loaded runtime: its answer says so, the private roles are registered and
`/pr-review --help` answers, before the host is restarted.

`npm pack --dry-run` lists 37 files (36 for 0.4.2); `src/tui-setup.mjs` is
new. The native fixtures install that package. `package.json` has no
dependency and no lifecycle script.

### Reviews by a second model

Thirteen reviews of the pull request followed (GPT-6 Astra at its highest
reasoning effort through the Codex CLI, in a read-only sandbox on a clean
clone), each of the tree as corrected after the one before. The reviewer ran
the build check and the tests that write nothing, and reproduced what it
found in memory; the tests that write files and the host fixtures ran here,
on every corrected tree. The first twelve reviews reported 33 defects (5, 5,
4, 3, 3, 2, 2, 3, 1, 2, 2 and 1), each confirmed against the code and
corrected with a regression test; the thirteenth, of the code described
above, found nothing to change. All 33 were in setup, which is new in this
release, and none in the notices:

- **Which token belongs to which organization, and which file holds it**
  (11). Token and settings were not written under one lock. A token checked
  for one organization could be saved under another, and a check could read
  organization and token on either side of a save. A change of organization
  overwrote the earlier organization's token file before the settings were
  written. A first setup wrote the default PAT file, which several settings
  files of one person share, then a file of a name that other settings
  could already use, and two first setups for one organization chose one
  file, of which the failing one deleted the other's token. A token file
  that settings named without an organization was overwritten, and an
  organization could be given to such settings without a token of its own.
  Whether another organization needed its own token was decided by whether
  the token file could be read at that moment. A token in the default file
  was offered as saved although the save then failed.
- **Loading a first setup, and what setup reports as loaded** (9). `status`
  said ready where the runtime's preflight refuses new runs. Whether a save
  made the settings usable was judged on an earlier read; a save that left
  them unusable still made them the setup's own; what a save left was read
  from the files afterwards, and whether the settings could be used and
  which token went with them came from two looks at the token file (in the
  dialogs' save and in `/pr-setup --replace`). After a load that failed, a
  later save loaded whatever the settings file held by then. A load that
  loaded nothing (settings switched off meanwhile) counted as a load. A
  save through the dialogs and one through the options could overlap.
- **Other plugins' commands** (5). The commands that say "setup required"
  replaced a command that another plugin had registered under a review
  command's name: after a failed load, between AZPR's look and the
  runtime's, at startup, where the host could not list the commands, and
  after a load that succeeded while they were being put back.
- **What a save takes, reports and replaces** (4). One line of JSON passed
  for a token file and was replaced. A token with quotes around it was
  written and could then not be replaced. A settings write and a token
  replacement that had taken place were reported as failed when a
  temporary file could not be removed afterwards; in one case the token
  file was then deleted.
- **The terminal part** (3). The server part to talk to was chosen anew for
  every call, so a session of another project that came on screen got the
  save. A setup that was open when the part was unloaded went on to save. A
  model that may be off could not be switched off when OpenCode offered no
  model.
- **The answers of the RPC** (1). `validate` returned a newly typed proxy
  with its user name and password.

Between the reviews, a reread of the same code by its author changed
fourteen more things. The weightiest: a check without a token goes only
through the saved proxy and with the saved CA file, since a proxy and a CA
file of the caller's choosing could otherwise read the saved token; a CA
file must be a regular file; the default PAT file is no saved token unless
the settings name it; and a process loads only settings that a save of its
own setup made usable, where the first version loaded whatever was usable
after any save of its own. `tests/tui-view.test.mjs` came out of the second
finding about the terminal part: it loads the compiled view with stand-ins
for what the host provides, so that the wiring of the dialogs and the token
field are tested without a terminal.

Not covered: the dialogs against a live Azure DevOps organization (only the
request they send was probed); a real model's answer to a prompt that arrives
together with notices; terminal emulators other than tmux, and their way of
pasting; several settings files and several OpenCode processes on a real
host (the unit tests run them against the real handlers and file system);
other OpenCode versions.

## 0.4.2 after publication (2026-11-17)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
2.3.0, in isolated OpenCode profiles with the fake model and Azure DevOps
services.

- **The merged tree.** The pull request was merged with a merge commit whose
  tree is that of the candidate's last commit. CI passed on that commit, on
  `main` and on the tag.
- **Source archives.** The release's source archive, downloaded again, is
  byte-identical to the one built from the tag, and so is GitHub's own archive
  of the tag. Both passed the clean-directory installation check: 21 runtime
  modules, 9 prompts and the license as in the archive, the view's JSX source
  not installed, and `--replace` keeping the settings file byte for byte.
- **The Git package.** `github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.4.2`,
  installed by OpenCode's plugin manager, passed the native smoke fixture
  (110 model and 187 Azure DevOps requests) and the terminal panel's fixture
  (15 and 31), the compiled view loading from the package cache.
- **The npm package.** The registry's integrity and shasum for 0.4.2 equal
  those of the package built from the tag (36 files), and the tarball
  downloaded from the registry is byte-identical to it. Installed from the
  registry, the package passed the same two fixtures with the same request
  counts.

## 0.4.2 release candidate acceptance (2026-11-17)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, OpenCode 2.3.0 and
tmux 3.2a, with isolated OpenCode profiles and the fake model and Azure DevOps
services. One review, described below as live, ran with a real model on the
maintainer's OpenCode service and a test PR of an Azure DevOps organization;
everything else used neither. Nothing was posted.

0.4.2 adds the terminal panel (see [architecture](ARCHITECTURE.md#terminal-panel)),
lets a completed or abandoned PR take comments, and writes the settings a
version brings into the settings file. `src/` gained `tui-model.mjs`,
`tui-view.jsx` and the compiled `tui.js`. Of the server part, `config.mjs`
(one table of defaults, the setting `terminalPanel`), `setup.mjs` (the
completion of the settings file at load), `session.mjs` and `runtime.mjs`
(metadata on notices, two `/pr-check` rows), and `comment-work.mjs` and
`attribution.mjs` (publication and its receipt) changed; the prompts did not.
`install.sh` copies two more files, and `package.json` gained the `./tui`
entry and two development dependencies.

The candidate was built in two steps. The first held the panel alone, with
three commands and a preference kept by the terminal UI, and no change to the
server part; the nine fixture runs passed on it. The second reduced the panel
to `/pr-panel` and the setting `terminalPanel`, and added the two other
changes. What follows was run on the final tree unless it says otherwise.

- **Offline.** `npm run check`, which now also compiles `tui-view.jsx` and
  compares the result with `src/tui.js`, and 554 tests (489 for 0.4.1). Of the
  65 new tests:

  | Tests | What they hold |
  | --- | --- |
  | 30 | What the panel shows (`tests/tui-model.test.mjs`), one of them against the runtime's own `renderReceipt`: which run, status, rows and document for sequences of notices; a notice marked `terminalPanel: manual` opens nothing; only the runtime's own lines name sessions, and a session is a row or read only when it says itself that it is this conversation's and that run's; a run's other notices change nothing; a saved preview shown again is about its review, and a status never stands above another review's document; a comment run that ends without a preview leaves the report in view; commands typed in a review's own session; a quoted code block is shown as saved and a summary cell literally; a document that quotes its block's closing tag, or the form the runtime writes that tag in, is shown as it was written; a session counts as deleted only on the server's word, and then whatever the host still holds of it. |
  | 15 | What the panel reads of other sessions (`createReader`), with answers and waits that end when the test says so: a session is looked up before anything it holds is read; the inbox is read before the delivered messages, and its answer is held when the messages cannot be read; a notice the host reports is kept from the moment a session's notices are asked for, also when no request succeeds; a report is looked for in the inbox and then among the messages; a failed request is made again and a not-found answer is final; a lookup that failed waits for its next attempt however often it is asked for; a session reported as deleted stays gone when a lookup of it answers later; what was asked before a reconnection is dropped and read anew; the sessions read last are held, and one let go while its own read ended is read again; a session is not let go while a read of it is under way, however many others are read meanwhile, so that what its requests answer is held together; what was read stays held, and is not asked for again, while as many other reads as sessions are kept wait for their answers; a conversation's sessions are asked for once, page by page; nothing is asked after the plugin was unloaded. The last of them draws the order of events from fixed seeds: 240 runs of 160 steps, in which a small model of the server answers or fails the reader's requests while notices arrive and are delivered, sessions are deleted, waits end and the server reconnects, with 1, 2 or 3 sessions kept. After every step what the reader holds is compared with what it was told and with what the server has, and a read that ended must be marked as read; each of nine defects put back into the reader for a trial, eight of them ones that the reviews of this pull request had reported, failed it. The same model ran 12,000 further orders once, also with 24 sessions kept. |
  | 5 | Whole runs through the runtime, their notices read with the panel's model: a review, a preview, `--show` and a check; a review without findings and the note that no preview follows; a comment run typed in the session that holds the report, with `returnReport: full`; a comment run whose planning fails; a comment that quotes the closing tag of AZPR's own notice, which the preview, `--show` and the panel show as publication posts it. |
  | 1 | The text of a notice's block (`enclose`): it never holds the block's closing tag, and one level taken off gives back exactly the text, for the tag, the escaped form, forms escaped further or by halves and the other block's tag. |
  | 1 | The compiled file: no JSX left; imports only from `@opentui/solid`, `@opentui/core`, `solid-js` and the model beside it; no file or environment access; one slash command; nothing stored. |
  | 3 | The defaults: `terminalPanel`; one table of defaults that equals the settings example and the schema; a completed file validates to exactly what the file did, keeps every value and the order of its names, and lacks nothing afterwards. |
  | 8 | The completion at load: a file as 0.4.1's `/pr-setup` wrote it is completed, with mode 600 and no lock or temporary file left, and `/pr-check` is READY and lists what was added; a complete file is not replaced; a file that is switched off, invalid or a symbolic link is never rewritten, and `/pr-check` names what the link leaves out; a held lock is waited for, a lock left behind is not, and an unsafe directory or a hard link is refused with a reason that names no value; sixteen loads at once, in 25 rounds, write the file once per round and all read the same text; a save made by an editor while the file is completed is kept; a file switched off meanwhile is not rewritten; a load that stopped waiting accepts the completed file later, while a changed value still blocks. |
  | 1 | A completed and an abandoned PR: `/pr-check` READY with a WARNING row, the review, the preview, a typed and an automatic publication, each receipt naming the status; an active PR's check row and receipt as before. |
  | 1 | With `terminalPanel: manual` every notice of a review, a preview, `--show` and a check carries the mark; with the default no notice has metadata, and its fields are those of 0.4.1. |

  The publication test of 0.4.1 that expected a refusal for a completed PR now
  expects the comments, the status in the result and no second post; a changed
  source commit of such a PR is still STALE.
- **Loads at the same time.** The runtime compares the settings file with the
  text it read at load, so loads that happen together must all end up with
  the completed text. A first version failed the offline suite once in
  several runs: a load that opened the file just before another load replaced
  it found a file without a name and reported that the settings file was not
  a regular one. The file itself was complete and every load read it; the
  report would have been a false WARNING row in `/pr-check`. A stress script
  reproduced it, 11 such reports in 7,200 loads (300 rounds of 24). Since a
  load reads the file that is there now in that case, 900 rounds of 24 and of
  64 loads in one process, and 60 rounds of 8 separate Node processes started
  at the same moment, gave one writer per round, the final text for every
  load, no report and no file left behind.
- **The server part on the host.** The seven existing fixture runs passed with
  the request counts of 0.4.1: fresh 110 model and 187 Azure DevOps requests,
  replace 92 and 157, native 110 and 194, comment scale 34 and 75 (largest
  request 38,240 characters), background compaction 8, and with debug off 34
  and 71, and 8. The smoke fixture's own terminal step, which types
  `/pr-review` and `/pr-stop` into a real TUI, passed with the panel loaded.
  In the native run `/pr-setup` wrote a settings file that names every
  setting, and the host then loaded it unchanged.
- **The panel in the real terminal UI** (`tests/host-v2-tui-panel.mjs`, new).
  OpenCode's TUI runs in a detached tmux session of 170 by 46 cells; the
  fixture reads the screen and sends keys and mouse clicks. A 6-file review is
  typed into the TUI, and its reviewers are held until the panel was seen.
  The settings file starts without `terminalPanel`, `deletePrivateSessions`,
  `progressNotices` and `workflow.stageIdleSeconds`, as a version before them
  would have left it. Checked for a source installation and for the package
  as OpenCode's plugin manager installs it:

  | Step | What was seen |
  | --- | --- |
  | The host loads AZPR | The four settings are in the file at their defaults, the other values are unchanged, the file has mode 600 and no lock or temporary file is left. The review that follows starts, so the runtime read the completed file. |
  | A review starts | The panel opens by itself with the four reviewer sessions as running; text typed at that moment arrives in the prompt. |
  | A click on a session row | That session opens in a tab; back in the conversation the panel is there again. |
  | The review completes | Status COMPLETE; the report's table drawn as a grid; the report session listed; "4 session(s) were deleted". The receipt did not enclose the report (`returnReport: receipt`): the panel read it from the report session's inbox. |
  | `/pr-comment` | The panel opens again and shows the preview, named by its run and its source review; nothing was posted. |
  | Keyboard | After a click in the panel, Page Down scrolls, Home returns and Escape closes it. |
  | `/pr-panel` | The panel is shown and hidden; `q` closes a panel that has the keyboard. The TUI suggests no `/pr-panel-auto` and no `/pr-sessions`. A `--show` answer opens the panel again, and no notice in the conversation has metadata. |
  | 100 columns | A `--show` answer does not open the panel: a toast says that something is ready and the conversation stays on screen; `/pr-panel` shows the panel full screen, and Escape gives the screen back. |
  | `terminalPanel: manual` | The host is stopped, the setting changed and the host and the TUI started again. A comment run that starts, the preview it returns and a `--show` answer each carry `metadata.azpr.panel: "manual"` in the conversation's inbox, and the panel stays closed without announcing itself; `/pr-panel` then shows the newest preview. |
  | The TUI started in the report session | The conversation is neither on screen nor in a tab, and its notices were delivered beforehand (the fixture prompts the conversation's own model once). `/pr-panel` shows what the conversation was told last, read from the server, and lists the session on screen as the one holding the report. `/pr-comment` typed there is answered in that session, and the panel shows the new preview; the conversation is told nothing more. |

  Each run made 15 model requests by AZPR's reviewers, verifier and planner
  and 31 Azure DevOps calls. The panel asked no model. The conversation's own
  model ran only when the fixture prompted it before the last step; OpenCode
  2.3.0 then answered the prompt and gave each of the 16 notices waiting in
  the conversation's inbox a turn of its own (17 requests).
  The host's log has no `plugin operation failed` line. With the package, the
  compiled view loaded from OpenCode's package cache, and the cache held
  neither `@babel` nor `babel-preset-solid`. On the first step of the
  candidate the fixture had passed nine times, with 11 model requests and 17
  Azure DevOps calls; its first run on GitHub's runner then failed before the
  TUI started, because the checkout's path made tmux's socket path longer
  than a Unix socket allows. The socket is now created in a short temporary
  directory.
- **Settings closer to an everyday installation**, by hand in the same kind of
  profile, on the first step. With `debug.enabled`, `afterReview: preview` and
  `returnReport: full`, the panel showed the preview that followed the review
  by itself, and listed all seven sessions of the review and its preview. The
  TUI was closed and started again while a review ran: `/pr-panel` then listed
  that run's sessions, which it found through the server.
- **A receipt of a live run**, on the first step. The preview receipt of the
  1-file PR from the 0.4.1 live runs (zh-TW, with a three-column table) was
  queued into a fixture conversation. The panel drew the table with the CJK
  text aligned and showed the escaped table cells (`&#96;reserve&#96;`) as
  their characters.
- **A live review with the panel.** Commit `74d450d` of the candidate was
  installed through the plugin manager on the maintainer's OpenCode 2.3.0
  service, with every role on `openai/gpt-6-luna`, `afterReview: preview`,
  `returnReport: full`, English output and no debug records. The TUI was
  attached to a conversation in a recorded terminal of 132 by 38 cells, and
  `/pr-review` of the 35-file test PR was sent to that conversation through
  the host's command API.

  | Moment | What the panel showed |
  | --- | --- |
  | The run starts | It opens by itself beside the conversation: the run as RUNNING, then the four reviewer sessions (two roles, two shards) as running and, one by one, as idle, and the verifier. |
  | The review completes, after 76 seconds | The report rendered, with its summary table; the session that holds the report; "4 session(s) were deleted when their run ended". The four reviewers had reported no candidate; the verifier found the seeded regression in `json_schema.py` itself, one medium finding. |
  | The automatic preview, 8 seconds later | The comment run with its planning session while it ran, then the preview in the report's place: a summary and one inline comment. Nothing was posted. |
  | A click in the panel, Page Down, Home | The preview scrolled to the inline comment and back to its top. |

  With `returnReport: full` the receipt encloses the report, so the panel
  took it from there; reading it from the report session's inbox, the path
  of the default setting, ran in the fixtures only. No session row was
  opened. The [demonstration](DEMO.md#the-terminal-panel) is an edit of this
  recording. The service's plugin entry and settings were then restored from
  their backups, byte for byte.
- **Package.** `npm pack --dry-run` lists 36 files (33 for 0.4.1); the three
  files of the terminal part are new. The native fixtures install that
  package. `package.json` has no dependency and no lifecycle script.
- **Reviews by a second model.** Ten reviews of the pull request followed the
  second step (GPT-6 Astra at its highest reasoning effort through the Codex
  CLI, in a read-only sandbox on a clean clone), each of the tree as
  corrected after the one before. The first nine reported 33 defects (8, 5,
  7, 3, 3, 4, 1, 1 and 1); the tenth, of the tree to which only the
  recording and its documentation were added afterwards, found nothing to
  change. Three were in the completion of the settings file: a save from an
  editor while the file was completed was overwritten, a load that had
  stopped waiting later refused every command over the defaults another load
  wrote, and a file switched off meanwhile was still rewritten. The other 30
  were in the panel, which is new in this release:
  - What it is about. A status stood above another review's report; a saved
    preview of an older review was shown under the newest run; a run's note
    after its receipt was taken for the receipt; the empty preview block of a
    comment run that failed blanked the panel.
  - What it takes as fact. Stage lines and the report session were read from
    the enclosed report as well, whose text a model wrote; an inbox was read
    before its session had proved to be this conversation's, and a report
    from a session of another run; a session of 0.4.0 was taken for a
    conversation.
  - What it reads of other sessions. The notices of a command typed in a
    review's own session, of a conversation after the TUI was restarted, and
    those already delivered were not read; a notice that arrived during a
    read, between its two requests or after requests that failed was lost;
    an answer from before a reconnection was kept; a session counted as
    deleted after a request that had merely failed, and a deleted one came
    back when a lookup answered late; the attempts of a lookup that failed
    were used up at once; paging went on after the plugin was unloaded; a
    session was let go between the two requests of its own read, and, once
    that was corrected, a session just read lost its place to reads that
    were waiting and was read again and again.
  - What it shows of a document. References and markers were decoded or
    removed inside quoted code; decoded underscores became emphasis; a
    document that quotes its block's closing tag was shown in the escaped
    form of the notice.
  - Its timers could act on another plugin's panel after it had closed.

  The corrections moved the panel's reading of other sessions out of the view
  into `createReader`, where its order and its races are tested with answers
  that arrive when the test says so, and added the test that draws the order
  of events from fixed seeds.

What the development of the panel showed about OpenCode 2.3.0, each handled in
the code and described in the architecture page:

| Observation | Consequence |
| --- | --- |
| A `.tsx` terminal entry in a package that the plugin manager installed fails to load ("Cannot find package 'react'"): OpenTUI 0.8.4 compiles no JSX under `node_modules`. | The package ships the view compiled. anomalyco/opentui#2051 restores the compilation in OpenTUI 0.9.0; OpenCode's `dev` branch still pinned 0.8.4 on 2026-11-17. |
| The host gives the keyboard to a panel that opens. | The panel hands it back with the host's `pane.focus.left` command, and withdraws where that is not possible. |
| The host drops the messages and the inbox of sessions that are neither on screen nor in a tab, also after a plugin loaded them. | A first version read the report from the host's cache and intermittently found none. The panel reads the report session's inbox from the server. |
| The host closes a panel when the screen leaves its session. | The panel opens again when the screen returns. |
| A toast wraps at about fifty characters. | The panel's messages fit one line. |

Not covered: more than one review with a real model and the panel open, and
such a review with the default `returnReport`; terminal emulators
other than tmux, in particular their mouse reporting; a change of theme while
the panel is open; a review with dozens of sessions in the panel; OpenCode
versions other than 2.3.0; the desktop app, which does not load the panel;
comments on a completed or abandoned PR of a real Azure DevOps organization
(the fake service accepts a thread on any PR; if Azure DevOps refused one, the
item would be FAILED with its error in the receipt); the completion of a
settings file by several OpenCode processes at once on a real host (the
stress runs above used loads in one process and separate Node processes).

## 0.4.1 after publication: live reviews and session cleanup on real hosts (2026-11-16)

Environment: Ubuntu 22.04.5 under WSL2 and Node 22.23.3. AZPR 0.4.1 was
installed from npm as a native package on the maintainer's OpenCode service,
first on OpenCode 2.2.4 and, after that host was upgraded, on 2.3.0. Every
role used `openai/gpt-6-luna`, `afterReview` was `preview`, and nothing was
posted to Azure DevOps. The fixture runs at the end used isolated profiles
and the fake model and Azure DevOps services.

- **Publication.** The registry's integrity and shasum for 0.4.1 equal those
  of the package built from the tag, and the tarball downloaded from the
  registry is byte-identical to it. The native smoke fixture passed with the
  package installed from npm and with the Git package at the tag, each with
  110 model and 187 Azure DevOps requests. The release's source archive and
  GitHub's archive of the tag passed the clean-directory installation check.
- **Live reviews.** `/pr-review` with its automatic preview, once per PR and
  host:

  | OpenCode | PR | Review | Stages | Confirmed | Preview | Cached input |
  | --- | --- | --- | --- | --- | --- | --- |
  | 2.2.4 | 1 file | COMPLETE, 75 s | 3 | the 3 known defects | PREVIEW | 58% |
  | 2.2.4 | 35 files | COMPLETE, 65 s | 5 | seeded defect 1 of 2, one test weakness | PREVIEW, 1 inline comment | 52% |
  | 2.3.0 | 1 file | COMPLETE, 70 s | 3 | the 3 known defects | PREVIEW | 57% |
  | 2.3.0 | 35 files | COMPLETE, 65 s | 5 | seeded defect 1 of 2 | PREVIEW, 1 inline comment | 55% |

  Times are to the nearest 5 seconds. Every stage completed in its first
  session, without a tool failure, a retried step or a continuation, and
  Azure DevOps calls needed no retry.
  Every private session had no parent, AZPR's metadata and the
  conversation's directory. On both hosts the conversation itself made no
  model request: its session had no messages and no tokens. The seeded defect
  that was missed is the one gpt-6-luna has missed before (see
  [known limitations](VALIDATION.md#known-limitations)). On 2.3.0 `/pr-check` showed the
  OpenCode row as the tested version; on 2.2.4 it showed the WARNING row. The
  commands without a review ID (`--list`, `--help`, `--show` and
  `--exclude F-1`, which planned a new preview) were used in the 1-file
  conversation on 2.2.4.
- **Prompt cache.** Cached tokens were 52% to 58% of the input in these four
  reviews. The last review of the 1-file PR with child sessions (the 0.3.7
  candidate on OpenCode 2.2.4, same prompts and model) had 65%, and earlier
  reviews of the 35-file PR with child sessions, on other AZPR versions and
  hosts, had roughly 40% to 70%. With one run per case this does not separate
  an effect of sessions of their own from the variation between runs.
- **Deletion with a real provider.** The reviews above ran with
  `debug.enabled`, which keeps every session. One more review of the 1-file
  PR ran on OpenCode 2.3.0 with debug off: the receipt reported 2 reviewer
  sessions deleted, the service no longer had the two reviewers' sessions,
  the session holding the report was still there, no session of the
  automatic preview's run was listed afterwards, and the saved review named
  one session and none still to be deleted.
- **Deletion in the host fixtures.** Until now every host fixture ran with
  debug on, to read its records, so the deletion of a run's sessions was
  covered by the offline tests and had not run on a real host. The
  comment-scale and background-compaction fixtures now have a `--cleanup`
  mode with debug off, which CI runs. On OpenCode 2.3.0: the 120-file review
  named 15 sessions in its receipt, 14 were deleted and counted in the
  `Session notice`, and the host listed one private session, the report; a
  preview planned in 8 sessions and left none; publication from that preview
  created the 20 threads; a command typed in the report session was
  answered; no session record was left (34 model and 71 Azure DevOps
  requests). The review that ends PARTIAL named 3 sessions, 2 were deleted,
  and the session holding the draft was the only one left, named by the
  run's record of kept sessions (8 model requests). The default modes of both
  fixtures passed unchanged (34 and 75 requests, largest 38,240 characters;
  8 model requests). Before the host was upgraded, the same checks, made
  with a copy of the released tree, passed on OpenCode 2.2.4 with the same
  session counts.

Not covered: the 316-file PR, `/pr-quick`, `/pr-deep`, publication and other
models on OpenCode 2.3.0; a person stopping a private session's tool call;
and repeated runs that would measure the prompt cache.

## 0.4.1 release candidate acceptance (2026-11-16)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.3.0, installed into a disposable prefix next to the system's 2.2.4. The
candidate moves the tested host to OpenCode 2.3.0. It changes how private
sessions are created and which of them are kept, how a model stream that
OpenCode recovered by itself is read, and how a stopped tool call ends, as
described under
[OpenCode 2.3.0 compared with 2.2.4](#opencode-230-compared-with-224-2026-11-15-and-16).
The prompts under `src/prompts` are those of 0.4.0, byte for byte, so the
locked prompt hashes did not change.

- `npm run check` and **489 offline tests** passed (449 for 0.4.0). Of the 40
  new tests, 13 cover the changes themselves: a session of its own at the
  conversation's location, with AZPR's metadata and no parent, and what
  creation refuses; a cancellation while the conversation is read; a
  completed review that keeps only the session holding its report, while its
  other sessions and those of a comment run are deleted, and debugging, which
  keeps them all; a deletion that fails and stays on record, for a completed
  and for an unfinished review; a step the host retried, alone, after tool
  calls, twice in a row and next to a continuation, and 18 altered turns it
  must not excuse; the `step-retries` counter; and a stopped tool call whose
  own request is aborted while a read the run shares goes on. The other 27
  were added with the corrections described below.
- All five real-host fixtures passed on OpenCode 2.3.0 with isolated profiles
  and fake model and Azure services: fresh 110 model and 187 Azure DevOps
  requests, replacement 92 and 157, native packed package installation 110
  and 194, the comment-scale fixture 34 and 75 (largest provider request
  38,240 characters) and background compaction 8 model requests. These are
  the counts of 0.4.0 plus the new stream-cut step (3 model and 7 Azure
  DevOps requests) and one more read in the background fixture. In the smoke
  fixture the conversation's model received no request while the review ran,
  each of the review's four private sessions had no parent, the
  conversation's location and AZPR's metadata, a quick answer that broke off
  mid-stream was retried by OpenCode in the same session (3 requests,
  `step-retries=1`), and the TUI step told its conversation from the private
  sessions by that metadata.
- The same tree passed all five fixtures on OpenCode 2.2.4 with the same
  request counts, in a copy whose tested-version constant was 2.2.4 and whose
  stream-cut step expected what that host does (a continuation notice,
  `stream-continuations=1`).
- `npm pack --dry-run --json` lists **33 files** (about 202 KB), the same
  files as 0.4.0.
- The 230 local Markdown links, images and anchors outside code examples
  resolve.
- Seven reviews of the pull request by a second model followed, each of the
  tree as corrected after the one before. The first six reported 17 defects,
  and three more of the same kind were found while correcting them; the
  seventh found nothing to change. One defect was in the stopped tool call:
  a call stopped while the text it had read was being saved for comment
  planning waited for that save and was credited with the read. One was a
  sentence in the README and the changelog. The others were in the cleanup
  of private sessions, which is new in this release. They needed a command
  typed in a reviewer session while its run ended, an OpenCode that is slow
  or fails to delete a session, or a process that ends during a cleanup:
  - A session that a running command still answered in was deleted.
  - A review, or an unfinished run's record of its sessions, was evicted
    while its cleanup, its receipt or the comment step after it still needed
    it, and a later save could bring an evicted review's record back.
  - Sessions were deleted before a record named them, or a record was removed
    before its sessions were gone, so a process that ended in between forgot
    them. A session that could not be deleted was not tried again, or was
    recorded as one its run keeps.
  - A deletion OpenCode had not answered in time counted as settled, so the
    session took commands again, also after a plugin reload.
  - A review could be started from a private session once the review that
    kept it was evicted.
  - Two were introduced by corrections. A comment run whose planning had
    failed erased the preview that a later command saved while the first
    run's sessions were being deleted. Its correction then let a run choose
    its review as the conversation's current one before that wait, so that
    its receipt could arrive last while a command without an ID acted on
    another review and its PR.

  The cleanup as it is now is described under
  [authorization and isolation](ARCHITECTURE.md#authorization-and-isolation).
  The 27 offline tests added for these cases include a restart during a
  cleanup, deletions that OpenCode refuses, never answers or answers with
  `Session.NotFoundError`, 20 later runs while a cleanup waits, and commands
  typed while sessions are being deleted. On a copy of the tree each
  correction was removed in turn and a test failed, except for safeguards
  that another check also covers.
- The final tree passed `npm run check`, the 489 offline tests and the five
  real-host fixtures again, on OpenCode 2.3.0 and, in the copy described
  above, on 2.2.4, with the request counts above.
- The Git archive of the final code commit, extracted into a clean directory,
  installed with `install.sh`: the 19 runtime modules, 9 prompts and the
  license match, and `--replace` kept the settings byte for byte with mode
  600 and an unrelated file in place. The link and package checks above
  passed on that archive too.
- That commit, installed from GitHub as a public Git package in an isolated
  profile on OpenCode 2.3.0, passed the native smoke test with 110 model and
  187 Azure DevOps requests.
- No live review with a real model ran on this candidate, on either host, and
  nothing was posted to Azure DevOps. The effect of sessions of their own on
  a provider's prompt cache is therefore not measured.

This is a pre-publication record. Registry integrity and installation from npm
are checked only after publication, following the
[releasing guide](RELEASING.md).

## OpenCode 2.3.0 compared with 2.2.4 (2026-11-15 and 16)

Environment: Ubuntu 22.04.5 under WSL2 and Node 22.23.3. OpenCode CLI 2.3.0
(published 2026-11-13, 908 commits after 2.2.4) was installed into a
disposable prefix next to the system's 2.2.4; both embed Bun 1.4.4. Every run
used isolated profiles and the fake model and Azure DevOps services; no real
model or Azure request was made. The upstream source of both tags was read
for each host interface AZPR uses. "0.4.0" below is the released tree and
"the candidate" is 0.4.1.

| Check | Observed |
| --- | --- |
| Sessions with a parent | OpenCode 2.3.0 hands every answer of a session that has a parent to the parent as a `<subagent>` message and wakes the parent's own model; 2.2.4 does not. 0.4.0, whose private sessions are children of the conversation, on 2.3.0 with a 2-file review: 12 model requests, 7 of them by the conversation's own model (agent `build`, offered 12 tools, among them edit, shell and write), which received three `<subagent>` messages with reviewer and verifier output and answered each AZPR notice. With the 120-file fixture, one run made 64 model requests instead of 34 (the number varies with timing), the largest 66,776 characters instead of 38,266. The candidate on 2.3.0: 5 requests, none by the conversation, and its five notices stayed in the conversation's inbox. |
| Model requests | The comment-scale fixture's 34 requests are byte-identical between 0.4.0 (children) and the candidate (sessions of their own) on OpenCode 2.2.4, once per-run values (paths, IDs, dates) are normalised. Between 2.2.4 and 2.3.0 the candidate's system prompts and AZPR tool definitions are identical; every request differs only in the host's own `read` tool definition, which is 12 characters shorter on 2.3.0. |
| Interrupted stream | OpenCode 2.3.0 no longer queues a continuation notice after a stream breaks off. It retries the step: the errored assistant message stays, marked for retry, and the next assistant message is the retried step, sent with the step's tool calls that ran and without the text that was cut off. 0.4.0 on 2.3.0, a quick review whose answer broke off once: both sessions FAILED as transient and the review was INCOMPLETE. The candidate: COMPLETE in the same session with 3 requests, `step-retries=1` on 2.3.0 and `stream-continuations=1` on 2.2.4. |
| Session placement | A session created without a parent takes the location it is given, otherwise the plugin instance's. The candidate passes the conversation's location; the created sessions reported the conversation's directory on both hosts. |
| Session list and archive | OpenCode lists sessions without a parent that are not archived. On 2.3.0 a plugin's `session.update({ archived: true })` is accepted and has no effect (the HTTP API does archive), so AZPR deletes instead. Session metadata set at creation is returned by the session API on both hosts. |
| Missing sessions | A probe plugin created a session, deleted it, deleted it again and read it. On both hosts the second deletion and the read, like the read of an ID that never existed, were rejected with an error whose `_tag` and `name` are `Session.NotFoundError`. The candidate takes only that answer, or a confirmed deletion, as a session that is gone. |
| Background summary | 2.2.4 starts one at 85% of the compaction ceiling; 2.3.0 starts one within 60,000 tokens of the ceiling, at most half the room the session began with, so a single response never reaches it. The fixture's functional reviewer now reads two files and reports the large context with its second response; the refused summary and the permanent failure that follows are as before on both hosts. |
| Full workflow | The fresh smoke fixture made 110 model and 187 Azure DevOps requests on both hosts, replacement 92 and 157, native 110 and 194; the inactivity watchdog stopped a stalled stream after 60.0 s on both, and a provider 503 was retried in the same session. |
| Tool scopes | Private reviewers saw the six AZPR tools plus `read`, `glob` and `grep` on both hosts, also with a foreign MCP server behind CodeMode and an image model configured. |
| Stopping a tool call | On both hosts a tool's `signal` aborts when its call is interrupted. On 2.3.0 a tool that read the signal is also told when a person stops the call, and is interrupted if it has not settled 5 seconds later (source). The candidate reads the signal once per call; this path is covered by an offline test, not by a host fixture. |
| Unreachable provider | With a provider host name that does not resolve, 2.2.4 gave up after 10 retries in each session (89 s and 82 s), and the review was INCOMPLETE after 172 s and two sessions. 2.3.0 retries such failures on a budget of its own, with gaps up to 30 s for up to an hour (source): after 161 s the first session was still retrying (9 retries, all allowed by AZPR), and `/pr-stop` ended the review as CANCELLED. |
| Cache warming | With warming every 3 seconds for 20 seconds configured, no provider request followed the two of a quick review of the candidate on 2.3.0. |
| Routing models | 2.2.7 added GitHub Copilot's Auto, which resolves a session's model through the `experimental.model.resolve` hook; the session hooks then receive the routed model (source only, not run with a Copilot account). AZPR refuses a request on another model than the configured one, so such an entry cannot be an AZPR model. |
| Plugin loading | On 2.3.0, `opencode plugin add …@0.3.7` while the server ran: the seven commands appeared 0.5 s later. Adding 0.4.0 and removing 0.3.7: 0.4.0 was the only active entry 0.5 s later, without a restart. A server started with `OPENCODE_DISABLE_FILEWATCHER`, as the fixtures' servers are, did not pick up the change. |
| Plugin API | Otherwise additive in the parts AZPR uses: a `fork` session hook, the experimental `experimental.model.resolve` hook, freeform tools, the cooperative stop above, and a `session.step.first-token` event. The hooks, session methods, request kinds, message types, permission actions and plugin list AZPR uses are unchanged. |
| Proxies | 2.3.0 still adds `127.0.0.1`, `localhost` and `::1` to `NO_PROXY`; the smoke fixture reached its proxied Azure DevOps service on 127.0.0.2 through one `CONNECT` tunnel. |
| Database | No migration was added between 2.2.4 and 2.3.0 (the same 59 migration files). |
| Terminal UI | `opencode --prompt "/pr-review …"` can still submit before the command catalog loads (the same source path; see [debugging](DEBUGGING.md)). The fixture's interactive submission and `/pr-stop` in new and existing conversations passed. |

Not covered: real providers and Azure DevOps on 2.3.0, a provider's prompt
cache with sessions of their own, a person stopping a private session's tool
call in the TUI, GitHub Copilot's Auto with a real account, and Desktop
features.

## 0.4.0 release candidate acceptance (2026-11-14)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.2.4. The candidate changes command texts, which review a `/pr-comment`
command without an ID acts on, two defaults and two reports, as described
under [commands without review IDs](#commands-without-review-ids-a-preview-by-default-and-two-report-checks-2026-11-13-and-14).
The prompts under `src/prompts` are those of 0.3.7, byte for byte, so the
locked prompt hashes did not change.

- `npm run check` and **449 offline tests** passed (432 for 0.3.7).
- All five real-host fixtures passed on OpenCode 2.2.4 with isolated profiles
  and fake model and Azure services, with the request counts of 0.3.7: fresh
  107 model and 180 Azure DevOps requests, replacement 89 and 150, native
  packed package installation 107 and 187, the comment-scale fixture 34 and 75
  (largest provider request 38,252 characters) and background compaction 7
  model requests. The fixtures set `afterReview` to `none` and start each
  comment step themselves; the default preview is covered by the offline
  tests. In the smoke fixture the OpenCode TUI, 160 columns wide, lists
  `/pr-review` with the start of its new description before the command is
  typed. On the first run the three smoke fixtures failed at that step, which
  still waited for the earlier description; they passed once it waited for the
  new one.
- `npm pack --dry-run --json` lists **33 files** (about 193 KB), the same
  files as 0.3.7.
- The 223 local Markdown links, images and anchors outside code examples
  resolve.
- The Git archive of the first release commit, extracted into a clean
  directory, installed with `install.sh`: the 19 runtime modules, 9 prompts
  and the license match, and `--replace` kept the settings byte for byte with
  mode 600 and an unrelated file in place. The link and package checks above
  passed on that archive too.
- That commit, pushed and installed from GitHub as a public Git package in an
  isolated profile, passed the native smoke test with 107 model and 180 Azure
  DevOps requests.
- A review of the pull request then found that looking at a saved preview
  with `--show`, or repeating a review's adjustments, made that review the
  current one in the running process only. Reproduced offline with two PRs
  behind the fake service: after a restart, `/pr-comment --publish` without
  an ID acted on the conversation's other review and posted to its PR. The
  choice is now saved when it is made; a comment run makes its review the
  current one when it ends, which the automatic preview did not do although
  its receipt says no ID is needed; and the times that order reviews come
  from a counter that never repeats or runs backwards. Three offline tests
  cover two PRs with a restart before a publication without an ID, an
  automatic preview that ends after another review was looked at, and a
  saved review whose time of use lies ahead of the clock. The corrected tree
  passed `npm run check`, the 444 offline tests and the five real-host
  fixtures again, with the same request counts. Both installation checks
  above were repeated on the corrected commit and passed: its Git archive in
  a clean directory, with the link and package checks, and the commit
  installed from GitHub as a public Git package, again with 107 model and 180
  Azure DevOps requests.
- A second review found the same loss when commands overlap: a choice made
  while the save of an earlier choice of that review was under way shared
  that save, which had read the review before, so the record kept the earlier
  choice. Reproduced offline: `--show` of A, B and A again, without waiting;
  after a restart B was current and `/pr-comment --publish` posted to B's PR.
  Every write of a review's record now goes through one queue per review, and
  a selection is saved by a write that reads the review when it starts: a
  choice made while a save writes gets a save of its own after it. The removal
  of an evicted review uses the same queue, so a save under way cannot bring
  its file back. Five offline tests were added: the overlap with and without
  the first save already writing, which both failed on the earlier commit
  (the second takes the path where a choice arrives during a save, checked
  with a temporary log), a command refused because another one is running
  that still saves its choice, and three tests of the queue with saves the
  test finishes by hand. The corrected tree passed `npm run check`, the 449
  offline tests and the five real-host fixtures with the same request counts.
  Both installation checks were repeated on that commit and passed: its Git
  archive in a clean directory, with the link and package checks, and the
  commit installed from GitHub as a public Git package, with 107 model and
  180 Azure DevOps requests.
- No live review with a real model ran on this candidate, and nothing was
  posted to Azure DevOps.

This is a pre-publication record. Registry integrity and installation from npm
are checked only after publication, following the
[releasing guide](RELEASING.md).

## Commands without review IDs, a preview by default and two report checks (2026-11-13 and 14)

0.4.0 changes how commands are typed and what two reports say; it does not
change what reviewers and verifiers are told.

- A `/pr-comment` command without a review ID, adjustments included, acts on
  the conversation's current review: the one completed or used there last, or
  in one of a review's own sessions that review. The start notice and the
  receipt of a comment run name the review and its PR by number and
  repository; the PR's title, which is text from the PR, stays inside the
  report's data block. A preview's receipt ends with the next commands.
- `/pr-comment --list` and `--help` of every command answer without a run.
- `afterReview` defaults to `preview` for every mode, `workflow.parallelSessions`
  to 8 and `azure.concurrency` to 6.
- A review whose content search was refused states that among its limitations
  and in its receipt.
- A verifier's confirmation whose suggestion is only a placeholder gets a
  correction turn and is NEEDS_INFO if it stays that way.

What supports them:

- **Offline tests** drive the runtime with a fake host and a fake Azure DevOps
  service: two reviews in one conversation, where commands without an ID
  follow the review used last, also from a review's own session and after a
  restart, with two PRs and a publication without an ID after the restart, also
  when the commands overlap; the receipt lines and next steps, including examples that keep
  saved adjustments; `--list` and `--help` without a model or Azure DevOps
  request; a review followed by a preview where the settings do not name
  `afterReview`, and `--no-comment`; and a review of a repository whose
  archive exceeds a 1 MB limit, with the notice in the receipt, the saved
  review and the debug record.
- **The placeholder check, replayed on stored results.** We ran the check over
  the verifier results of our stored benchmark runs (the ReviewBench test set
  and Martian's benchmark, with 0.3.4 to 0.3.7 and experimental builds):
  15,376 confirmations, 6,136 by Claude Opus 5.5, 5,921 by GPT-6.1 Sol, 2,752
  by GPT-6 Luna and 567 by other models. It sent back 3, all from GPT-6 Luna:
  their suggestions were "N/A", "Not applicable." and "No correction needed.",
  and in each the verifier's own reason refuted the finding. Two of the three
  were medium and would have received an inline comment. No other confirmation
  matched, so the check added no correction turn to a GPT-6.1 Sol or Claude
  Opus 5.5 review.
- **Parallelism** rests on the earlier
  [parallelism runs](#live-runs-parallelism-and-the-corrections-review-only):
  one 316-file PR, one provider and one organization. Nothing new was
  measured.

Limits:

- No live model run used this build. The comment commands, the default
  preview and both report checks were exercised with fake models only, and the
  content-search notice was not seen against Azure DevOps Services.
- The placeholder check reads a few fixed spellings in English and Chinese and
  only a verifier's confirmations. In the same stored runs, 21 of 3,936
  findings filed by GPT-6 Luna reviewers carried such a suggestion (none of
  about 17,800 from GPT-6.1 Sol and Claude Opus 5.5); verifiers rejected 19 of
  them. `/pr-quick` has no verifier and is not covered: too few quick results
  are stored to measure it.
- The real-host fixtures do not run the default preview, and the TUI step
  shows only `/pr-review`'s description at one terminal width. In a screenshot
  of a narrower terminal the list showed 58 characters of a description; the
  new descriptions say what a command is for within 52.
- Which review is current depends on the order of commands in a conversation;
  a command copied from an older receipt without an ID acts on the current
  review, which is why receipts keep the form with the ID.

## 0.3.7 release candidate acceptance (2026-11-12)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.2.4. The candidate changes the reviewer and verifier instructions, hands
candidates to the verifier without the reviewer's severity and adds an
optional severity rating, as described and run under
[severity from verified harm](VALIDATION.md#severity-from-verified-harm-2026-11-11-and-12).
Without a rater a review runs the same stages as in 0.3.6, and `/pr-quick`
keeps its flow.

- `npm run check` and **432 offline tests** passed (424 for 0.3.6). The locked
  prompt hashes changed for the functional, risk, verifier and duplicate-check
  roles in both checked variants, and the rating role has its own; the
  comment-plan prompts are unchanged.
- All five real-host fixtures passed on OpenCode 2.2.4 with isolated profiles
  and fake model and Azure services. The smoke fixture names a rater with a
  model of its own. Its fresh run made 107 model and 180 Azure DevOps requests
  (99 and 180 for 0.3.6; the eight additional model requests are the
  rating's), replacement 89 and 150 (83 and 150; six for the rating) and
  native packed package installation 107 and 187. The rating session was
  offered no tool and received the confirmed finding without a severity. The
  comment-scale fixture names no rater: no rating session ran and no rating
  role was registered (largest provider request 38,252 characters, 37,119 for
  0.3.6, from the longer instructions). Background compaction passed too.
- A clean copy of the candidate tree installed with `install.sh`: the 19
  runtime modules, 9 prompts and the license match, and `--replace` kept the
  settings byte for byte with mode 600 and an unrelated file in place. For
  settings written by an earlier version, the offline tests check that
  `--replace` adds the empty `rater` entries and keeps every other value. The
  214 local Markdown links, images and anchors outside code examples
  resolve.
- `npm pack --dry-run --json` lists **33 files** (about 184 KB): the 32 of
  0.3.6 and `src/prompts/rating.md`.
- A review of the pull request found that the README still gave the session
  count of a build in which the rating ran by default; it now says three
  sessions, or four with a rating model.
- The pushed release commit, installed from GitHub as a public Git package in
  an isolated profile, passed the native smoke test with 107 model and 180
  Azure DevOps requests. Its Git archive, extracted into a clean directory,
  passed the installation, link and package checks above again.
- Live, with a comment preview (2026-11-12): the candidate, installed from its
  public Git commit in the home OpenCode 2.2.4 service, ran with
  `openai/gpt-6-luna` on the 1-file test PR, with settings written by 0.3.6
  that name no rater. `/pr-check` was READY in 5 s. `/pr-review` was COMPLETE
  in 70 s with three sessions, no rating session, no retry and no repair
  turn: it confirmed the PR's three known medium defects (reservation
  atomicity, snapshot isolation and absolute-time ordering) and merged the
  three other candidates into them. The comment preview, planned with the same
  model, proposed the summary and no inline comment, since existing threads
  on the PR already discuss all three findings. Nothing was published; the
  service then returned to 0.3.6.
- After these checks, ReviewBench's judge
  [scored the Claude Opus 5.5 run](VALIDATION.md#scored-by-reviewbenchs-judge-2026-11-12),
  and the README, the release notes and this record were updated with its
  scores; `src/` did not change. The updated tree passed `npm run check`, the
  432 offline tests, the link check (217 links) and the five real-host
  fixtures again.
  The `v0.3.7` tag, first created before this update, was moved to the commit
  that includes it before the npm package was published.

This is a pre-publication record. Registry integrity and installation from npm
are checked only after publication, following the
[releasing guide](RELEASING.md).

## 0.3.6 release candidate acceptance (2026-11-10)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.2.4. The candidate changes only reviewer instructions: the shared ones
(`src/prompts/common.md`) and the verifier's (`src/prompts/final.md`), as
described and measured under
[defects in moved code and unknown intent](VALIDATION.md#defects-in-moved-code-and-unknown-intent-2026-11-09).
The runtime logic, settings and installers are those of 0.3.5.

- `npm run check` and **424 offline tests** passed, with the locked prompt
  hashes updated for the functional, risk, verifier and duplicate-check roles
  in both checked variants; the comment-plan prompts are unchanged.
- All five real-host fixtures passed on OpenCode 2.2.4 with isolated profiles
  and fake model and Azure services. The fresh run made 99 model and 180 Azure
  DevOps requests, replacement 83 and 150 and native packed package
  installation 99 and 187, all as for 0.3.5. Comment scale (largest provider
  request 37,119 characters, 36,027 for 0.3.5, from the longer instructions)
  and background compaction passed too.
- A clean copy of the candidate tree installed with `install.sh`: the 19
  runtime modules, 8 prompts and the license match, and `--replace` kept the
  settings byte for byte with mode 600 and an unrelated file in place. The 207
  local Markdown links, images and anchors outside code examples resolve.
- A review of the candidate found that a question about intent could be lost
  in publication: a low finding gets no inline comment, the summary index
  shows only each finding's summary, and the comment planner's further details
  are optional. Reviewers and the verifier now ask the question in the summary
  itself. With `/pr-deep` and Claude Opus 5.5 on five ReviewBench PRs where
  the earlier runs had asked about intent, all 13 findings that asked the
  author about intent did so in their summary (for example, "Is replacing the
  existing note intended?"); in the Claude Opus 5.5 run measured below, none
  of the 12 such findings did. With Claude Opus 5.5 as the `/pr-quick`
  reviewer on the same PRs, and with GPT-6 Luna in both modes, no finding
  asked about intent, so those summaries were not exercised.
- `npm pack --dry-run --json` lists **32 files** (about 180 KB), as for 0.3.5.
- The pushed release commit, installed from GitHub as a public Git package in
  an isolated profile, passed the native smoke test with 99 model and 180 Azure
  DevOps requests.
- Live, with a comment preview (2026-11-10): the candidate, installed from its
  public Git commit in the home OpenCode 2.2.4 service, ran with
  `openai/gpt-6-luna` on the 1-file test PR. `/pr-check` was READY in 5 s.
  `/pr-review` was COMPLETE in 65 s with three sessions, no retry and no repair
  turn, as before the summary change above: it confirmed the PR's three known
  medium defects (reservation atomicity, snapshot isolation and absolute-time
  ordering), merged the three other candidates into them and added no low
  finding. The comment preview, planned with the same model, proposed the
  summary and no inline comment, since existing threads on the PR already
  discuss all three findings. Nothing was published; the service then
  returned to 0.3.5.

This is a pre-publication record. Registry integrity and installation from npm
are checked only after publication, following the
[releasing guide](RELEASING.md).

## 0.3.5 release candidate acceptance (2026-11-04)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.2.4. The candidate changes only reviewer instructions: the severity scale
and the rating of gaps in the shared instructions (`src/prompts/common.md`),
how the verifier sets severity (`src/prompts/final.md`), the role prompts
(`functional.md`, `risk.md`, `quick.md`), which no longer repeat shared rules,
and the shared tool guidance in `src/config.mjs`, which leaves what each tool
returns to the tools' own descriptions. The runtime logic, settings and
installers are those of 0.3.4.

- `npm run check` and **424 offline tests** passed. The locked prompt hashes
  were updated for every review role, comment planning included, in both
  checked shell and language variants; the comment-plan prompts changed only
  in the shared tool guidance. With shell denied and English output, each
  review role's system prompt is 970 to 1,380 characters longer than in
  0.3.4, since the severity guidance adds more than the cleanup removes, and
  each comment-plan prompt is 815 characters shorter.
- All five real-host fixtures passed on OpenCode 2.2.4 with isolated profiles
  and fake model and Azure services. The fresh run made 99 model and 180 Azure
  DevOps requests, replacement 83 and 150 and native packed package
  installation 99 and 187, all as for 0.3.4. Comment scale (largest provider
  request 36,027 characters, 34,633 for 0.3.4, from the longer review
  instructions) and background compaction passed too.
- A clean copy of the candidate tree installed with `install.sh`: the 19
  runtime modules, 8 prompts and the license match, and `--replace` kept the
  settings byte for byte with mode 600 and an unrelated file in place. The 186
  local Markdown links, images and anchors outside code examples resolve.
- `npm pack --dry-run --json` lists **32 files** (about 176 KB), as for 0.3.4.
- The pushed release commit, installed from GitHub as a public Git package in
  an isolated profile, passed the native smoke test with 99 model and 180 Azure
  DevOps requests. Later commits on the branch change only documentation.
- Live, with a comment preview (2026-11-04): the candidate, installed from its
  public Git commit in the home OpenCode 2.2.4 service, ran with
  `openai/gpt-6-luna` on the 1-file test PR. `/pr-check` was READY in 10 s.
  `/pr-review` was COMPLETE in 80 s with three sessions, no retry and no repair
  turn: it confirmed the PR's three known medium defects (snapshot isolation,
  reservation atomicity and absolute-time ordering), each with the verifier's
  own severity, merged the three other candidates into them and added no low
  finding. The comment preview, planned with the same model, proposed the
  summary and no inline comment, since existing threads on the PR already
  discuss all three findings. Nothing was published; the service then returned
  to 0.3.4.

This is a pre-publication record. Registry integrity and installation from npm
are checked only after publication, following the
[releasing guide](RELEASING.md).

### Severity compared on the ReviewBench test set

The new instructions were compared with those of 0.3.4 before release, with
the harness and judging described for
[0.3.4](#reviewer-instructions-compared-on-the-reviewbench-test-set):
`/pr-deep` with `openai/gpt-6.1-sol` and `/pr-review` with `openai/gpt-6-luna`
on the public ReviewBench test set, in isolated OpenCode 2.2.4 profiles behind
a fixture of the Azure DevOps API, scored with ReviewBench's matcher and
classifier rubric by Claude Opus 5.5 subagents instead of the benchmark's
official judge. Before is the run measured for 0.3.4. Each valid finding's
severity was compared with the judged severity: that of the reference issue
it matched or, for a valid finding outside the reference set, the
classifier's. Three questions were asked: were issues judged high labeled
high, were findings that deserve an inline comment (judged high or medium)
labeled high or medium, and did what reviews found change.

The instructions changed in two steps: the severity scale, then a cleanup that
states each shared rule once and shortens the tool guidance. To tell a change
from the variation between runs, the severity-scale instructions ran twice
with each model, and swapping the two runs' results PR by PR gave the
variation of each measure. The cleanup was accepted only if, with
gpt-6.1-sol, none of five measures fixed in advance (recall of the reference
issues, the share of findings judged valid, recall of high and medium
reference issues, and agreement on the inline decision and on high labels)
fell below the mean of those two runs by more than that variation allows.

- With gpt-6.1-sol, many more of the issues the judges rated high were
  labeled high, and fewer findings that deserve an inline comment were labeled
  low; both differences exceed the variation between runs. The share of high
  labels that the judges also rated high stayed about the same, so with more
  high labels, more findings are labeled high that the judges rated medium or
  lower.
  Findings labeled medium that the judges rated low stayed about as frequent
  as with 0.3.4, and agreement on the inline decision improved only within the
  variation between runs.
- What reviews found did not change beyond that variation: recall of the
  reference issues, including the high and medium ones, and the share of
  findings judged valid. Reviews used about as many tokens as with 0.3.4.
- The cleanup passed its check: all five measures stayed within the variation
  between runs, and reviews used slightly fewer tokens and no more source
  reads.
- With gpt-6-luna, which reports far fewer findings, every measure stayed
  within the variation between runs, which is large for this model: two runs
  of the same instructions differed widely in their agreement on high labels.
  The one run of the final instructions had more findings judged invalid than
  the earlier runs, still within that variation.
- Limits: at most two runs per instruction version, and one each of 0.3.4 and
  of the final instructions; severity is a judgment on which the reference
  labels, the classifier and AZPR's reviewers can each reasonably differ; the
  test set holds few high reference issues. In one PR, four menu and
  key-binding handlers each start their own thread for repository operations
  that should run one at a time; the final instructions reported each handler,
  where earlier runs reported one finding. This follows the rule of one
  finding per place that needs its own fix, but adds comments. `/pr-quick` and
  comment planning were not measured, and the fixture API does not exercise
  comment publication.

## 0.3.4 release candidate acceptance (2026-11-01)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.2.4. The candidate changes the reviewer instructions shared by all review
modes (`src/prompts/common.md`) and the matching line of the quick reviewer's
checklist; the runtime modules, settings and installers are those of 0.3.3.

- `npm run check` and **424 offline tests** passed. The locked prompt hashes
  were updated for the functional, risk, verifier and dedupe prompts in both
  checked shell and language variants; the comment-plan prompts are unchanged.
- All five real-host fixtures passed on OpenCode 2.2.4 with isolated profiles
  and fake model and Azure services. The fresh run made 99 model and 180 Azure
  DevOps requests, as for 0.3.3. Replacement, native packed package
  installation, comment scale (largest provider request 34,633 characters,
  33,419 for 0.3.3, from the longer shared instructions) and background
  compaction passed too.
- A clean copy of the candidate tree installed with `install.sh`: the 19
  runtime modules, 8 prompts and the license match, and `--replace` kept the
  settings byte for byte with mode 600 and an unrelated file in place. The 161
  local Markdown links and images outside code examples resolve.
- `npm pack --dry-run --json` lists **32 files** (about 175 KB), as for 0.3.3.
- The first pushed release commit (`5aea254`), installed from GitHub as a
  public Git package in an isolated profile, passed the native smoke test with
  99 model and 180 Azure DevOps requests. The final commit is checked the same
  way before tagging.
- Live, review only (2026-11-02): commit `5aea254`, installed from GitHub in the
  home OpenCode 2.2.4 service, ran with `openai/gpt-6-luna` on the 1-file test
  PR. `/pr-check` was READY in 5 s. `/pr-review` was COMPLETE
  in 92 s with three sessions and no retry: it confirmed the PR's three known
  medium defects (snapshot isolation, reservation atomicity and absolute-time
  ordering), merged the two other candidates into them and added no low
  finding, after one repair turn in which the verifier corrected its answer.
  No comment was published; the service then returned to 0.3.3.
- Live, quick only (2026-11-02): after the identical-copies rule was limited to
  one reviewer's assigned files, the candidate, installed in the same service
  as a local Git package of the working tree, ran `/pr-quick` with
  `openai/gpt-6-luna` on the 1-file test PR. It was COMPLETE in 36 s with one
  session and complete coverage, and reported the same three known medium
  defects and nothing else. No comment was published; the service then
  returned to 0.3.3.

This is a pre-publication record. Registry integrity and installation from npm
are checked only after publication, following the
[releasing guide](RELEASING.md).

### Reviewer instructions compared on the ReviewBench test set

The new instructions were compared with 0.3.3 before release on the public
[ReviewBench](https://github.com/review-bench/ReviewBench) test set. A local
harness served each PR's public repository to an isolated OpenCode 2.2.4
profile through a fixture of the Azure DevOps API built from its Git history,
ran `/pr-deep` with `openai/gpt-6.1-sol` and `/pr-review` with
`openai/gpt-6-luna` at their default reasoning effort, and converted the
findings AZPR would comment on into ReviewBench's judging input. Before is the
published 0.3.3 package, after is a package built from this change.

The findings were scored with ReviewBench's matcher and classifier rubric by
Claude Opus 5.5 subagents that saw the rubric, the PR and the findings, but not
the reference labels or which candidates AZPR's verifier had rejected. This is
not the benchmark's official judge, so the comparison shows the direction of
the change between the two instruction versions, not a leaderboard result.

- With gpt-6.1-sol, 0.3.4 matched more of the high- and medium-severity
  reference issues than 0.3.3, including high ones, and clearly more in the
  testing category. Most added findings are low: missing tests where the
  project tests comparable code, stale comments and documents, and the same
  mistake at each place that needs a fix. The share of all findings judged
  valid stayed about the same, while a few more findings matched reference
  issues labelled as false alarms. Reviews took somewhat longer and used
  somewhat more tokens.
- In one PR, several routes built an OAuth URL from the internal request
  origin. 0.3.3 matched the high reference issue of only one route; 0.3.4
  reported each route and matched all of them. Before the identical-copies
  rule, a documentation example copied into many templates produced a finding
  for each copy; with the rule each initial-review shard reported it once, so
  copies in different shards still kept a finding each, without losing high
  matches. The rule therefore promises one finding per reviewer's assigned
  files, not per PR.
- With gpt-6-luna, `/pr-review` matched slightly more, within the variation
  between runs, and high matches stayed the same.
- Limits: the comparison has few runs per configuration and runs of the same
  configuration vary noticeably; the test set holds few high reference issues.
  `/pr-quick` was not measured, and the fixture API does not exercise comment
  publication.

## 0.3.3 release candidate acceptance (2026-10-31)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.2.4 installed into a disposable prefix. The candidate moves the tested
host to OpenCode 2.2.4 and contains the changes listed in the
[changelog](../CHANGELOG.md); prompts and settings are those of 0.3.2, and the
installers differ only in the target host they print.

- `npm run check` and **424 offline tests** passed, including the `/pr-check`
  OpenCode row for the tested and for another version, a used-up ChatGPT
  usage limit whose host retry is refused, the progress-only event
  subscription and test-only base URLs anywhere in 127.0.0.0/8.
- All five real-host fixtures passed on OpenCode 2.2.4 with isolated profiles
  and fake model and Azure services. The fresh run made 99 model and 180 Azure
  DevOps requests, as on 2.1.4; it reached the proxied Azure DevOps fixture
  on 127.0.0.2 through one `CONNECT` tunnel, and private reviewers saw neither
  the tool of the foreign MCP server behind CodeMode nor image generation.
  Replacement, native packed package installation, comment scale (largest
  provider request 33,419 characters, as for 0.3.2) and background compaction
  passed too. The changed smoke test also passed on OpenCode 2.1.4.
- A clean archive of the candidate installed with `install.sh`: the 19 runtime
  modules, 8 prompts and the license match, and `--replace` kept the settings
  byte for byte with mode 600 and an unrelated file in place. The 189 local
  Markdown links and images resolve, apart from an image path inside an inline
  code example.
- `npm pack --dry-run --json` lists **32 files** (about 174 KB), as for 0.3.2.
- Live, review only: the candidate, installed as a local Git package in the
  home OpenCode service (still OpenCode 2.1.4), ran with `openai/gpt-6-luna`
  on the 1-file test PR. `/pr-check` was READY in 5 s with the OpenCode WARNING
  row for 2.1.4 and without a host notice. `/pr-review` was COMPLETE in 86 s
  with three sessions and no retry: it confirmed the PR's three known medium
  defects (snapshot isolation, reservation atomicity and absolute-time
  ordering), after one repair turn in which the verifier supplied two missing
  decisions. No comment was published; the service then returned to 0.3.2.
  A live run on OpenCode 2.2.4 follows once that host is installed.

This is a pre-publication record. Public Git installation is checked once the
candidate is pushed; registry integrity and installation from npm are checked
only after publication, following the [releasing guide](RELEASING.md).

## OpenCode 2.2.4 compared with 2.1.4 (2026-10-31)

Environment: Ubuntu 22.04.5 under WSL2 and Node 22.23.3. OpenCode CLI 2.2.4
(published 2026-10-30, 963 commits after 2.1.4) was installed into a
disposable prefix next to the system's 2.1.4; both embed Bun 1.4.4 (revision
`38afee6c`). Every run used isolated profiles and the fake model and Azure
DevOps services; no real model or Azure request was made. The upstream source
of both tags was compared for each host interface AZPR uses.

| Check | Observed |
| --- | --- |
| Plugin API | Additive only: session instruction entries, `experimental.generate`, typed `event.subscribe({ types })`, the experimental `experimental.idle` session hook and artifact providers. The hooks, session methods, request kinds, continuation text, session events, message types, permission actions and plugin list AZPR uses are unchanged. |
| Model requests | The comment-scale fixture, run on both hosts from the same unchanged 0.3.2 revision, sent 34 requests that were byte-identical once per-run values (paths, IDs, review ID, date) were normalised; all 15 counters matched (75 Azure calls, largest request 33,445 characters in that checkout). |
| Full workflow | The fresh smoke fixture made 99 model and 180 Azure DevOps requests on both hosts; only retry and watchdog timings differed. |
| Tool scopes | Private reviewers saw the six AZPR tools plus `read`, `glob` and `grep` on both hosts, also with a foreign MCP server behind CodeMode. With an image model configured, OpenCode 2.2.4 offered `experimental_image_generate` to an ordinary session but not to private reviewers. |
| Plugin loading | `opencode plugin add …@0.3.1` while the server ran: the seven commands appeared 0.5 s later. Adding 0.3.2 and removing 0.3.1: 0.3.2 was the only active entry 0.5 s later, without a restart. |
| Proxies | OpenCode 2.2.4 merges `NO_PROXY` and `no_proxy` and adds `127.0.0.1`, `localhost` and `::1`. Bun skips even an explicit `proxy` option for a listed host: 127.0.0.1 and localhost were fetched directly, 127.0.0.2 through the proxy. The smoke fixture's proxied Azure DevOps service therefore listens on 127.0.0.2, which the test-only base URL check now accepts with the rest of 127.0.0.0/8. |
| Provider errors | OpenCode 2.2.0 added `provider.budget-limit` and `provider.model-budget-limit`; 2.2.3 reports a used-up ChatGPT usage limit as `provider.chatgpt-limit` (previously a rate limit) and the OpenCode Go limit as `provider.go-limit`. Retry hooks receive the error type. |
| Database | Nine migrations between 2.1.4 and 2.2.4 create, drop and move tables; they cannot be undone, so the database is backed up before an upgrade. |
| Terminal UI | `opencode --prompt "/pr-review …"` can still submit before the command catalog loads (see [debugging](DEBUGGING.md)). |

Not covered: real providers and Azure DevOps on 2.2.4, a ChatGPT usage limit
actually being reached, and Desktop features.

## 0.3.2 release candidate acceptance (2026-10-30)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.1.4. The candidate contains PR #32: the results-first README and demo
(commits `2a48d5c` and `792836b`), their follow-up documentation (`2385e15`),
the receipt's status sentence (`aa5cb36`) and the smaller npm package
(`6de34ad`). Release preparation changes the package version, changelog,
release notes, version pins and this record. Apart from that sentence, the
runtime, prompts, settings and installers are those of 0.3.1.

- `npm run check` and **421 offline tests** passed, including a final version
  recheck that fails after the snapshot: the review stays COMPLETE and its
  report lists the warning. A release test fixes the npm `files` list.
- All five real-host fixtures passed with isolated profiles and fake model and
  Azure services: fresh source installation, replacement installation, native
  packed package installation, comment scale and background compaction. The
  native run installed the 32-file package. The scale fixture's largest
  provider request was 33,419 characters, as for 0.3.1.
- `npm pack --dry-run --json` lists **32 files** (about 170 KB):
  `package.json`, `server.js`, the 27 runtime and prompt files, the README,
  the changelog and the license. Documentation, media, installers, the
  settings example and schema and the repository guides are left out;
  npmjs.com resolves the README's relative links and images against the
  GitHub repository, as checked on the 0.3.1 package page.
- No paid-model request or real Azure publication was made for the candidate.
  The README and [demonstration](DEMO.md#actual-azure-devops-comments)
  screenshots come from a live English run on 2026-10-29 with AZPR 0.3.1,
  OpenCode 2.1.4 and `openai/gpt-6-luna` on the 1-file test PR: the review
  confirmed three medium findings, and publication posted a summary and three
  inline comments, all four read back as `VERIFIED`.

This is a pre-publication record. Public Git installation and clean-source
archive acceptance are checked on the release candidate; registry integrity
and installation from npm are checked only after publication, following the
[releasing guide](RELEASING.md). After publication on 2026-10-30, the registry
package's integrity matched the package built from the tag, and installing
`opencode-azure-devops-pr-review@0.3.2` and the `v0.3.2` Git tag passed
`host-v2-smoke.mjs --native --package`.

## 0.3.1 release candidate acceptance (2026-10-27)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.1.4. The candidate contains the installation, setup and upgrade changes
of PR #31 and the fixes from its review (commits `6e2c71e` and `4b3b6af`).
Release preparation changes the package version, changelog, release notes,
version pins and documentation; the runtime, prompts, settings and installers
are those of the reviewed commits.

- `npm run check` and **420 offline tests** passed, including the `/pr-check`
  AZPR row, masked package specifications and the `/pr-setup` defaults.
- All five real-host fixtures passed with isolated profiles and fake model and
  Azure services: fresh source installation, replacement installation, native
  packed package installation, comment scale and background compaction. The
  native run also covers setup with the default PAT file and a PR URL, the
  AZPR row and a second AZPR entry that stays unloaded. The scale fixture's
  largest provider request was 33,419 characters, as for 0.3.0.
- `npm pack --dry-run --json` lists **76 files**, adding the 0.3.1 release
  notes. Tests, private settings and `.local/` records are excluded.
- No paid-model request or real Azure publication was made: setup and the
  AZPR row make neither, and reviews and publication are unchanged from 0.3.0.

This is a pre-publication record. Public Git installation and clean-source
archive acceptance are checked on the release candidate; registry integrity
and installation from npm are checked only after publication, following the
[releasing guide](RELEASING.md). After publication on 2026-10-27, the registry
package's integrity matched the package built from the tag, and installing
`opencode-azure-devops-pr-review@0.3.1` and the `v0.3.1` Git tag passed
`host-v2-smoke.mjs --native --package`.

## Installation, setup and upgrades on OpenCode 2.1.4 (2026-10-27)

Environment: Ubuntu 22.04.5 under WSL2, OpenCode CLI 2.1.4 and the published
packages 0.2.2, 0.2.3 and 0.3.0 from npm. Each probe used an isolated profile
(its own `XDG_*` directories and `OPENCODE_CONFIG_DIR`) with `opencode serve`
and OpenCode's file watcher on, as in a normal installation. Where a proxy was
set, a loopback proxy recorded and refused every request. No model or Azure
DevOps request was made.

| Step | Observed |
| --- | --- |
| `opencode plugin add …@0.2.3` while the server runs | Installed in 1.2 s; the running server listed the seven commands 0.5 s later, without a restart. |
| `opencode plugin add …@0.3.0` with 0.2.3 configured | A second entry: 0.2.3 kept running and 0.3.0 was listed as failed with `Duplicate plugin ID: azpr`. |
| `opencode plugin remove …@0.2.3` | 0.3.0 was running 0.5 s later, without a restart. |
| `/pr-setup` saved settings | The commands still answered `SETUP REQUIRED` until the plugin was loaded again. |
| Changing the version in the `plugins` entry | The running server switched versions within 0.5 s. A long-running managed service on the same machine had likewise loaded each of three earlier entry changes before its planned restart. |
| The same change to a version not yet installed, with the server behind the refusing proxy | The server downloaded it itself (`CONNECT registry.npmjs.org:443` through its proxy). AZPR's commands disappeared, and installing the package from the terminal did not bring them back until the server restarted. |
| `plugin add` with `HTTPS_PROXY`, `npm_config_https_proxy` or `https-proxy` in `~/.npmrc` | Each sent `CONNECT registry.npmjs.org:443` to the proxy, and the refusal failed the command (HTTP 403). `plugin add` writes the configuration only after a successful download. |

`tests/host-v2-smoke.mjs --native` now also checks on the exact host that
`/pr-setup` takes the organization from a PR URL and uses the default PAT file
without `--pat-file`, that `/pr-check` names the running package, and that a
second AZPR entry stays unloaded (`Duplicate plugin ID: azpr`) while
`/pr-check` warns about it. The fresh and replacement runs check that the row
names a local source installation.

Not covered: the terminal UI's command list after a reload, what a reload does
to a command that is running, authenticating or NTLM proxies and company CAs
for package downloads, Git-package downloads through a proxy, and proxy
inheritance between Windows and WSL.

## 0.3.0 release candidate acceptance (2026-10-26)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3, npm 10.9.9 and OpenCode
CLI 2.1.4. The candidate contains the finding-adjustment workflow merged in
PR #29, including the final fixes in `d4fd8dd`. Release preparation changes
the package version, description, documentation and recording tool, and adds
the code of conduct and a recorded demonstration to the npm package; the
runtime, prompts, settings and installers are unchanged from that reviewed
revision.

- `npm run check` and **417 offline tests** passed, including the adjustment
  save failure, the final summary's excluded-ID check, and an earlier comment
  read back after a refused write without a local publication record.
- All five real-host fixtures passed with isolated profiles and fake model
  and Azure services: fresh source installation, replacement installation,
  native packed package installation, comment scale and background compaction.
  Fresh and native runs cover the authenticating proxy, custom CA, external
  settings, restart and idempotent publication. The scale fixture reviewed
  120 files with one overflow split and eight planning sessions, at most two
  in flight; its largest provider request was 33,419 characters. The
  background-compaction fixture classified the failure as permanent and ran
  one functional session.
- `npm pack --dry-run --json` lists **75 files**, including the entry, runtime,
  prompts, configuration example and schema, license, code of conduct, 0.3.0
  release notes and the new demonstration media. Tests, private settings and
  `.local/` records are excluded.
- These release fixtures make no paid-model request or real Azure publication.
  The live adjustment runs below used the earlier `cbbed6b` implementation;
  the subsequent persistence, read-back and final-summary fixes have offline
  regression tests. Host fixtures exercise the surrounding workflow.
- A live run on the candidate's runtime was recorded for the
  [demonstration](DEMO.md): OpenCode 2.1.4 with `openai/gpt-6-luna`, the plugin
  installed from public Git commit `dfba561`, on the 1-file test PR. The review
  completed in 66 seconds with three confirmed findings and two merged
  duplicates, and its automatic preview took 14 seconds. `--exclude F-3
  --severity F-2=low` planned a new preview in 8 seconds with one inline
  comment and F-2 in the summary only. Publication posted the summary and that
  comment, both read back as `VERIFIED`, and a repeated publication reported
  `ALREADY_PRESENT=2`. This run took the normal adjustment and publication
  path; the failure paths of the later fixes are covered by the offline tests.

This is a pre-publication record. Public Git installation and clean-source
archive acceptance are checked on the release candidate; registry integrity
and installation from npm are checked only after publication, following the
[releasing guide](RELEASING.md). This record does not claim a published 0.3.0
package has been tested. After publication on 2026-10-26, the registry
package's integrity matched the package built from the tag, and installing
`opencode-azure-devops-pr-review@0.3.0` and the `v0.3.0` Git tag passed
`host-v2-smoke.mjs --native --package`.

## Adjusting findings after a preview (2026-10-25)

Commit `cbbed6b` (branch `comment-adjustments`) was installed through
OpenCode's plugin manager as `github:WTLAIB/opencode-azure-devops-pr-review-v2#cbbed6b…`
on the OpenCode 2.1.4 service (its 29 installed files equal the commit), with
gpt-6-luna for every review and quick role, gpt-6.1-sol for every deep role,
output in zh-TW and `afterReview` none for every mode; the service was restored to the published 0.2.3 package
afterwards. Every command ran in the conversation of its review unless noted.
Before the runs that publish, the earlier AZPR comments of the 1-file PR were
deleted and the local publication records of the 1-file and 316-file PRs were
moved aside, so that comments on the same lines were posted again instead of
being reported as `DELETED`.

**Preview only, with the earlier comments still on the 1-file PR.** Its four
AZPR threads made the planner skip all three findings as already discussed, so
these previews had no inline comment.

| Command | Planner input | Result | Planning |
| --- | --- | --- | --- |
| `/pr-review <URL>` | — | COMPLETE in 89 s: 6 candidates, 3 confirmed medium findings F-1, F-2, F-3 (the 3 known defects) | — |
| `/pr-comment` | F-1, F-2, F-3; no `adjustments` field | Index medium 3; the review note named the snapshot, reservation and ordering contracts | 1 request, 9 s |
| `/pr-comment <id> --show` | — | The saved preview; no model or Azure DevOps request | — |
| `/pr-comment <id> --exclude f1` | F-2, F-3; `adjustments.excludedFindings` F-1 | Index medium 2; F-1 named nowhere, and the note no longer mentioned the snapshot contract | 1 request, 12 s |
| `/pr-comment <id> --severity F-2=low,F-3=high` | F-2 low, F-3 high; F-1 still excluded; `severityChanges` | Index high 1, low 1; F-2 skipped as low severity | 1 request, 5 s |
| The same adjustments again | — | "already has these adjustments; nothing was planned"; no model | — |
| `/pr-comment <id> --reset` | F-1, F-2, F-3; no `adjustments` field | Index medium 3, as before the adjustments | 1 request, 8 s |

**The 1-file PR without earlier comments** (three reviews, each COMPLETE in
86–93 s):

- Review A: excluding all three findings answered `NOTHING_TO_POST` in 3 s
  without a model, and `--publish` posted nothing. `--exclude none` stopped
  with `/pr-stop` while it was planned ended `CANCELLED` with the adjustment
  saved and no preview: `--publish` was refused ("was adjusted and has no
  preview planned since") and `--show` reported no saved preview. Setting all
  three to low then planned a summary without inline comments, which was posted.
- Review B, of the same commit: excluding one finding and setting the other two
  to low gave a summary with the marker of review A's summary. Publication
  skipped it as `ALREADY_PRESENT`, and the receipt said that the PR keeps its
  earlier text, which may still list findings you excluded. Afterwards
  `--exclude none` and a plain `/pr-comment <id>` were refused, `--show` said
  that publication had started, and `--publish` again changed nothing.
- Review C confirmed five medium findings, two pairs of them the same defects
  from both reviewers (F-1 and R-1, F-2 and R-3). `--exclude R-1,R-3 --severity
  R-2=high,F-2=low` planned 2 inline comments (R-2 high, F-1 medium) and a
  summary with high 1, medium 1, low 1; all three were posted and read back,
  and no posted text names R-1 or R-3. They were deleted again before the deep
  run below.
- `/pr-deep` COMPLETE in 116 s: 6 candidates, 3 confirmed medium findings
  (the verifier merged the duplicates). `--exclude F-3 --severity F-1=high`,
  planned by gpt-6.1-sol in 19 s (1 request, no correction turn), gave 2 inline
  comments (F-1 high, F-2 medium) and a summary with high 1, medium 1; all
  three were posted and read back with the gpt-6.1-sol disclosure, and no
  posted text names F-3. Afterwards an adjustment was refused and `--publish`
  again reported `ALREADY_PRESENT` for all three. These comments are kept on
  the PR.

**The 316-file PR** (no comments before):

- `/pr-quick` COMPLETE in 186 s (48 findings reported), preview with 25 inline
  comments, 13 of them combining findings of two shards. `--exclude Q-11001
  --severity Q-12014=medium,Q-1013=low` (preview only, 102 s): Q-1001, combined
  with Q-11001 before, got a comment of its own; Q-12014, raised from low, was
  combined with Q-1022 on the same line; Q-1013 stayed in the summary only; the
  disclosure still says the review was not independently verified, and the
  preview names Q-11001 nowhere.
- `/pr-review` COMPLETE in 333 s: 27 confirmed (37 merged), preview with 26
  inline comments and 1 low finding in the summary. R-1009, R-1010 and R-1011
  repeat F-1009, F-1010 and F-1011 from the other reviewer.
- Refused without a change: the same command from another conversation ("No
  completed review is available for this conversation"), `--exclude F-9999`
  ("not a finding of review …", listing the IDs that can be adjusted) and
  `--exclude R-1001` ("was merged into F-1001; adjust F-1001 instead").
- `--exclude R-1009` with the OpenCode service restarted while it was planned:
  the service reloaded in 7 s; `--show` reported no saved preview and
  `--publish` was refused. A plain `/pr-comment <id>` then planned the preview
  with R-1009 still excluded (85 s).
- `--exclude R-1009,R-1010,R-1011 --severity F-1013=high,F-1016=low,F-1022=medium`
  (63 s) planned 23 inline comments and a summary with high 5, medium 18, low 1:
  F-1013 titled high, F-1022 (raised from low) with an inline comment, F-1016
  in the summary only. All 24 items were posted and read back; the three
  repeated defects have one comment each, and no posted text names R-1009,
  R-1010 or R-1011. After publication, adjustments and a plain re-plan were
  refused and `--publish` again reported `ALREADY_PRESENT` for all 24 items.
  These comments are kept on the PR.

No planning stage of these runs needed a correction turn, and the runtime's
check for published text that names an excluded finding never had to act: the
model left excluded findings out of its text. That check, and the receipt line
that counts other AZPR comments of the PR, are covered by the offline tests
only.

## 0.2.3 release acceptance (2026-10-24)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3 and OpenCode CLI 2.1.4.
This release carries the OpenCode 2.1.4 changes recorded
[below](#opencode-214-the-tested-host-2026-10-24): the refused-tunnel mapping,
the Azure DevOps call timeout and the overflow classification after a refused
background summary. Prompts, settings and installers are unchanged from 0.2.2.

- `npm run check` and **394 offline tests** passed.
- All five real-host fixture runs passed with isolated profiles and fake model
  and Azure services: fresh source installation, replacement installation,
  native packed package installation, comment scale, and background
  compaction followed by a permanent failure. The fresh and native runs
  include the authenticating proxy, the untrusted certificate and the 407. The
  scale fixture split the overflowing shard and used eight planning sessions
  with at most two in flight; its largest provider request was 33,419
  characters. The background-compaction fixture ran one functional session,
  classified permanent.
- `npm pack --dry-run --json` lists **70 files** (about 882 KB), including the
  entry, runtime, prompts, configuration example and schema, license and the
  new release notes. It excludes tests, private settings and `.local/` records.
- The release notes use absolute HTTPS links; the relative links and anchors
  of the README, quickstart, changelog and the changed guides resolve.
- These fixtures make no paid-model request or real Azure publication. The
  live reviews on 2.1.4 preceded the call-timeout and background-summary
  changes. Public Git installation, archive acceptance, and post-publication
  registry integrity and native installation are checked on the pushed commit
  and the published package as the [releasing guide](RELEASING.md) describes.

## 0.2.2 release acceptance (2026-10-23)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3 and OpenCode CLI 2.1.2.
This release updates documentation and package metadata. The runtime, prompts,
settings and installers are unchanged from 0.2.1.

- `npm run check` and **392 offline tests** passed.
- All four real-host fixtures passed with isolated profiles and fake model
  and Azure services: fresh source installation, replacement installation,
  native packed package installation and comment scale. The native fixture
  covers first-run setup, default external settings and `options.settingsFile`.
  The scale fixture used eight planning sessions with at most two in flight;
  its largest provider request was 33,479 characters.
- `npm pack --dry-run --json` lists **69 files**, including the entry, runtime,
  prompts, configuration example and schema, license and the new release notes.
  It excludes tests, private settings and `.local/` records.
- The release notes use absolute HTTPS links. Current installation commands,
  local documentation links and anchors were checked, and the existing
  demonstration remains linked to its original v0.2.0 release.
- These fixtures make no paid-model request or real Azure publication. Public
  Git installation, archive acceptance, and post-publication registry integrity
  and native installation results are not included in this pre-publication
  record; they are recorded separately under the [releasing guide](RELEASING.md).

## 0.2.1 release acceptance (2026-10-23)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3 and OpenCode CLI 2.1.2.
The release publishes the 0.2.0 runtime to the npm registry as
`opencode-azure-devops-pr-review`; it changes package metadata, documentation
and test tooling only.

- `npm run check` and **392 offline tests** passed. New tests check that the
  package is publishable (no private flag, dependencies or install scripts),
  that the changelog, release notes, README and quickstart name its version,
  and that release notes, which become the GitHub Release body, link only
  absolute URLs.
- All four real-host fixtures passed with isolated profiles and fake model
  and Azure services: fresh source installation, replacement installation,
  native packed package installation and comment scale (eight planning
  sessions with at most two in flight; largest provider request 33,419
  characters). The native fixture now also checks that the copy OpenCode
  installed in its package cache holds no settings.
- `--native --package` installed the public v0.2.0 Git tag through the plugin
  manager and passed the same native workflow; this is the option used to
  check the published npm package.
- `npm pack --dry-run --json` for `opencode-azure-devops-pr-review@0.2.1`
  lists 68 files (about 874 KB): the entry, runtime, eight prompts,
  configuration example and schema, license and release notes. No private
  settings, tests or `.local/` files are included.
- Relative links and anchors in the changed documentation resolve.
- Publication to npm and the checks after it (registry integrity, the native
  fixture against the registry package) follow the [releasing guide](RELEASING.md)
  once the tag exists; they are not part of this record. No live model request
  or Azure publication was made.

## 0.2.0 release acceptance (2026-10-23)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3 and OpenCode CLI 2.1.2.
The release packages the automatic-comment implementation merged in PR #18;
release preparation changes version metadata and documentation only.

- `npm run check` and **389 offline tests** passed.
- All four real-host fixtures passed with isolated profiles and fake model
  and Azure services: fresh source installation, replacement installation,
  native packed package installation and comment scale. They exercise
  automatic preview/publication, held items, no-findings and repeated-summary
  handling, cancellation, restart, overflow splitting and idempotent writes.
  The scale fixture used eight planning sessions with at most two in flight;
  its largest provider request was 33,470 characters.
- `npm pack --dry-run --json` includes the entry, runtime, eight prompts,
  configuration example/schema, license and release notes. No private settings
  or `.local/` files are included.
- A clean Git archive passed fresh and replacement source installation,
  runtime/entry, license and prompt checks. An actual v0.1.0 source installation
  upgraded with `--replace`, preserving its settings and adding `afterReview`
  as `none` for every mode. Unrelated files and owner-only settings permissions
  were preserved. Archive-relative documentation and image links were checked;
  two obsolete MCP links in the historical record now point to the original
  version of that document.
- The release reuses the inspected v0.1.0 demonstration video unchanged. Its
  recording date, source commit and manual workflow remain explicit in the
  demo guide. No live model request or Azure publication was made for this
  release acceptance; the development evidence below records earlier live runs.

## Automatic comments after a review (0.2.0 development, 2026-10-22 and 23)

Environment as below (Ubuntu 22.04.5 under WSL2, Node 22.23.3, OpenCode CLI
2.1.2). `afterReview`, the review commands' `--preview`, `--publish` and
`--no-comment` flags, the safeguards of automatic publication and the setup
problem messages were added on top of 0.1.0; review prompts were unchanged.

- `npm run check` and **387 offline tests** passed. The new tests cover the
  setting (defaults, partial objects, values never echoed), the flag parser
  (one flag right after the URL, refused typos, dashes and second flags,
  `/pr-check` taking none, context starting after the flag), the hand-off
  (a COMPLETE review previews or publishes in a run of its own; STALE and
  cancelled reviews hand on nothing; a review without findings gets one
  notice and no model request; a flag overrides the setting both ways), the
  safeguards item by item (an `@<…>` mention, an image, HTML that embeds
  content or runs a script, or a `javascript:`, `vbscript:`, `data:` or
  `file://` link in the summary or an inline comment holds back that item
  while the others are posted and read back, and a typed `--publish` then
  posts it; mentions and script links also when written with backslash
  escapes or character references; when every item is held nothing is
  posted; when the PR changed before publication the run is STALE, posts
  nothing and does not offer the held items), what passes (ordinary links, also encoded, protocol-relative, in
  reference definitions inside block quotes and list items, `mailto:` and
  email autolinks; markup such as `<input name="id">` or `<a href>`;
  generics, decorators, AZPR's marker and its own `&lt;!--` escaping), a
  quick review whose high-severity finding or incomplete coverage is posted
  with the quick disclosure and an advisory hint, a plan that would only
  repeat the summary because every finding is already discussed on the PR
  (`NOTHING_TO_POST`, while a typed `--publish` still posts it), a
  `/pr-stop` that arrives while a finished review's report is delivered (the
  review stays COMPLETE and nothing follows), a PR held by another comment
  command, `/pr-stop` of the automatic step, the `/pr-check` row (information,
  no warning), the installer adding `afterReview` and setup naming the problem
  without values. Removing any one safeguard, the per-item filter, the
  nothing-new rule, the no-findings check, the busy-lock handling, the typo
  refusal or the setting itself makes a test fail; so does holding ordinary
  links or `<a>` again, or offering held items for publication after a STALE
  check (14 mutations of this revision's changes, all caught).
- All four real-host fixtures passed on OpenCode 2.1.2 with fake model and
  Azure services: fresh, replacement and native installation, and comment
  scale. The smoke fixture additionally ran `/pr-review <URL> --preview`
  (COMPLETE, then a PREVIEW in a run of its own, nothing posted),
  `/pr-quick <URL> --publish` with a high-severity finding (POSTED, no item
  held; its markers were settled by an earlier step, so nothing new was
  created), `/pr-review <URL> --publish` with an image in its inline comment
  (the summary POSTED and read back, VERIFIED=1, that comment held back with
  the reason; a typed `/pr-comment <id> --publish` then posted it with the
  summary ALREADY_PRESENT and no model request), a quick review without
  findings (one notice and no further provider request), and, after a restart
  with `afterReview.review: publish`, a plain `/pr-review` whose automatic
  publication was POSTED and read back (VERIFIED=2), then the same review
  again with every finding planned as already discussed by that comment:
  `NOTHING_TO_POST`, no second summary.
- The 15 comment previews saved from real reviews (76 items) contain none of
  the held constructs, so the item checks hold back nothing in them. The
  earlier quick-review rule would have held back one of them in full: a quick
  preview of the 316-file test PR with two high-severity findings (24 items),
  which is now posted with the quick disclosure.
- **Live** with this revision installed in the user's OpenCode 2.1.2 service:
  gpt-6-luna for every role, `afterReview` none for every mode and `--preview`
  on the command, so nothing was posted. Times are from first stage start to
  last stage end.
  - The one-file test PR: `/pr-quick <URL> --preview` was COMPLETE in 36 s
    with two REPORTED findings (two of the three known defects), and its
    automatic preview took 6 s.
    `/pr-review <URL> --preview` was COMPLETE in 93 s with the three known
    defects confirmed, and its automatic preview took 24 s. Both previews
    proposed no inline comment: each finding was skipped as `existing-thread`,
    naming the demo threads that already discuss it.
  - The 35-file test PR: `/pr-quick <URL> --preview` was COMPLETE in 44 s
    with no finding (both seeds missed). It got the one notice (`Automatic preview skipped: the
    review has no findings to comment on …`) and no planning session.
    `/pr-review <URL> --preview` was COMPLETE in 88 s with the seeded
    millisecond-format regression confirmed; the other seed was missed, as
    in earlier gpt-6-luna runs. Its automatic preview took 10 s and proposed
    one inline comment.
  - Each automatic preview started less than a second after its review's
    last stage, as a run of its own. Its STARTED notice and receipt named the
    source (`--preview`), and its Azure DevOps calls were reads only.
    `/pr-check` was READY with the new `Automatic comments` row
    (`afterReview: review none, deep none, quick none (no automatic
    comments)`).
  - Earlier attempts that day failed before any model request
    (`provider.auth`: the OpenAI sign-in could not be refreshed until it was
    renewed). Those INCOMPLETE reviews started no comment step.
- **Live automatic publication**, with the user's consent, on the 35-file test
  PR: gpt-6-luna, `/pr-review <URL> --publish`. Before the first run the PR's
  publication record was moved aside: it held seven comments from an earlier
  test that had been deleted on the PR, and with it AZPR would have reported
  matching items as `DELETED` instead of posting them.
  - The first review was COMPLETE in 92 s with the millisecond-format seed
    confirmed. Its automatic publication, a run of its own, planned the
    summary and one inline comment on `json_schema.py:874` and posted both in
    10 s: VERIFIED=2, read back from Azure DevOps, and an independent thread
    listing went from 0 to 2 live AZPR comments. No safeguard applied:
    the findings were verified, and the text had no link, mention, image or
    HTML.
  - A second `/pr-review <URL> --publish` of the unchanged head confirmed the
    same finding (76 s). Its planner skipped the finding as `existing-thread`,
    naming the inline comment just posted, so no inline comment was repeated.
    The summary's marker depends on the set of inline comments, though, so
    the summary differed from the first one and was posted again (VERIFIED=1,
    3 live AZPR comments).
  - That repeated summary led to the repeated-summary rule: automatic
    publication posts no summary for such a plan (no inline comment, every
    finding skipped as `existing-thread` with a live thread). It first kept
    the plan to a preview; it is now `NOTHING_TO_POST` (below).
- **Live, with the review fixes** (the repeated-summary rule, links and
  mentions checked after decoding, and no hand-off after a stop during report
  delivery), on the same PR with those comments deleted and its record moved
  aside again, six more `/pr-review <URL> --publish` runs:
  - Two reviews confirmed the millisecond-format seed. The first was posted
    automatically in 9 s (summary and one inline comment,
    VERIFIED=2, two thread creations). The decoded checks found nothing in
    the real comment text.
  - The second, run while that inline comment was live, was held back to a
    preview in 4 s with "every finding is already discussed on the PR
    (thread …), so there is no new inline comment and only a repeated
    summary would be posted", and created no thread (the behavior of that
    revision; see below for `NOTHING_TO_POST`).
  - Four reviews confirmed no finding: three had no candidate and one had a
    candidate that verification did not confirm. Each got only the
    "Automatic publication skipped: the review has no findings to comment on"
    notice, with no planning session and no write.
  - A stop during report delivery and encoded links cannot be produced on
    demand with a real model; those cases are covered offline. The test
    comments were deleted afterwards.
- **Live, with the per-item safeguards** (the revision before the literal-code
  rule below), on the same PR with those comments deleted and its record
  moved aside again, two `/pr-review <URL> --publish` runs with gpt-6-luna:
  - The first review was COMPLETE in 73 s with the millisecond-format seed
    confirmed. Its automatic publication posted the summary and one inline
    comment on `json_schema.py:874` in 9 s: VERIFIED=2, no item held, and an
    independent thread listing went from 0 to 2 live AZPR comments.
  - The second review of the unchanged head confirmed the same finding
    (84 s). Its automatic run took 7 s: the planner skipped the finding as
    already discussed in the inline comment just posted, and the run ended
    `NOTHING_TO_POST` with "Automatic publication found nothing new to post:
    every finding is already discussed on the PR (thread …). The plan is
    saved." It made two Azure DevOps reads and no write; the listing stayed
    at 2 live AZPR comments.
  - The real comment text again had none of the held constructs. The test
    comments were deleted afterwards.
- **Literal code** (the revision before the closed gaps below, after an
  external review found that a code example such as `` `<img src="avatar.png">` ``
  or a fenced `<script>` example still held back its comment): the checks
  other than mentions now skip fenced code and code spans where every reading
  of the Markdown agrees.
  - `npm run check` and **388 offline tests** passed. The review's four
    examples are posted; texts whose backticks or fences could be read
    another way stay checked (an escaped backtick, a span across lines or a
    heading, a link destination, attribute value, math or bare address that
    takes a backtick, a backslash that a linked address takes along, a pipe
    in a table cell, an HTML block, a fence in a list or indented, a table
    header, a backtick in the info string, CRLF closers, UTF-16 offsets after
    emoji), and mentions stay checked in code. Removing any one of those
    rules, or blanking nothing, makes a test fail (18 mutations); the 13
    mutations of the previous revision are still caught. A 176,000-character
    summary is checked in 15 ms, and the check is linear (a 400,000-character
    line of code spans: 150 ms).
  - Differential fuzzing against commonmark.js 0.31.2 and markdown-it 14.1.0
    (`html` and `linkify` on), outside the repository: 1,000,000 generated
    texts, half random tokens and half templates that put a backtick-taking
    construct before code with markup, blanked about 240,000 code spans and
    124,000 fenced lines; on its source line none of them was raw HTML, a
    link or image destination, or image text for either renderer. Copies
    with one rule removed were caught each time (from 24 to 2,191 hits per
    100,000 texts); two such cases found this way, a backslash or escaped
    backtick taken into a linked address, are fixed and tested.
  - Rendering both renderers' HTML with parse5 7.1.2 over 300,000 texts:
    about 6,600 per 100,000 that the previous revision held are now posted,
    and all but 0 to 6 of them render no active markup. Those few contain
    `<!X…>` or `<?…>`, which browsers turn into comments and no rule checks;
    the previous revision held them only because of code elsewhere in the
    text. The same run found the gaps closed below.
  - All four real-host fixtures passed on OpenCode 2.1.2. The 15 previews
    saved from real reviews still have no held item. No live run: real
    comment text has not contained the held constructs, in code or not.

- **Closed gaps of the literal HTML checks** (the revision before script links
  with a tab or line break, below): HTML that
  hides text (a comment, `<!…>`, `<?…>` or `</` without a tag name, which a
  browser turns into a comment) is a kind of its own; attributes are also read
  the way a browser reads a tag (a quoted value may hold `<` and `>`, a slash
  separates attributes, a tag name runs to a space, slash or `>`, and every
  `<` may start a tag, since a renderer may show an earlier one as text); and
  code in a paragraph that runs into the first line where blanking stops is
  checked as written.
  - That last rule closes a literal-code case the previous revision posted:
    once a link label's lookahead in markdown-it 14.1.0 reaches an unpaired
    backtick later in the paragraph, markdown-it reads every earlier backtick
    as text, so `` [`![a](b.png)` x `` followed by `<b>`` ` `` on the next line
    renders an image. Extended fuzz templates found it; a copy without the
    rule has 244 such cases per 100,000 texts.
  - `npm run check` and 388 offline tests passed. 11 mutations of these rules
    (each hidden-text form, the browser reading of attributes and its every-`<`
    start, attribute-name case, the shared attribute list, the paragraph at a
    stop) are caught, as are the 18 and 13 of the two revisions before.
    Reading attributes from every `<` stays linear: 100,000-character
    adversarial texts take 12 to 40 ms.
  - Gap statistics with parse5 over both renderers' HTML (100,000 texts each,
    random tokens and templates): the previous revision missed 2,235 hidden
    comments and 1,344 active attributes behind quotes or unusual tag names;
    this revision misses none of either. Against the previous revision, no
    text that it held is posted now (200,000 texts). The exact check of
    blanked code found nothing active in 1,000,000 texts.
  - All four real-host fixtures passed on OpenCode 2.1.2. No live run.

- **Script links with a tab or line break** (the revision before linear
  attribute reading, below): a browser drops
  tabs and line breaks from a URL, so `<a href="java&#9;script:…">`, or one
  with a raw tab or line break inside the scheme, is a script link. The
  script-link check now also reads the text, as written and decoded, without
  them, and character references are decoded as a browser decodes them in
  raw HTML: numeric ones with any number of digits or without a semicolon,
  and `&Tab;` and `&NewLine;`.
  - `npm run check` and 388 offline tests passed. 7 mutations of these rules
    are caught, as are the 19, 10 and 13 of the revisions before.
  - The fuzz detector now reads a URL as a browser does (leading and trailing
    control characters and spaces trimmed, tabs and line breaks removed).
    With it, the previous revision missed 674 such links per 100,000 texts;
    this revision misses none, and over 500,000 texts the gap statistics
    found no active construct that the checks miss. No text the previous
    revision held is posted now (200,000 texts), and the exact check of
    blanked code found nothing active in 300,000.
  - All four real-host fixtures passed on OpenCode 2.1.2. The 15 previews
    saved from real reviews still have no held item. No live run.

- **Linear attribute reading** (this revision, after an external review found
  that reading attributes from every `<` rescanned the rest of a tag name
  each time): a tag name runs to a space, slash or `>`, so a long run such as
  `<a<a<a…`, also inside a quoted value, took quadratic time and blocked the
  plugin while the check ran. The end of every tag name, attribute name and
  value is now looked up in tables built once per text, and each point
  between attributes is read once. Attributes are separated by ASCII
  whitespace only, as in a browser, since a no-break space ending a value
  could pair quotes differently and hide an `on…=`.
  - Measured on the same machine for `<a` repeated: 212, 854 and 3,439 ms for
    32,000, 64,000 and 128,000 characters before; 20, 18, 32 and 62 ms for
    32,000 to 256,000 characters now. The same inside a quoted value: 245 and
    883 ms for 32,000 and 64,000 characters before; 65 and 136 ms for 64,000
    and 256,000 now. Other repeated tag-like units of 256,000 characters take
    47 to 122 ms, and 40 random 100,000-character tag-like texts at most
    56 ms.
  - `npm run check` and **389 offline tests** passed, among them a test that
    bounds the time for five long tag-like texts and one for the no-break
    space. 9 mutations of the reading (the tables, the quoted values, slashes,
    name case, every `<` as a start, ASCII whitespace, the read points, long
    event-handler names, a rescanned tag name) are caught, the slow ones by
    the time bound, as are the 19, 7 and 13 of the revisions before.
  - Fuzzing: no gap over 200,000 texts, the same holds as the previous
    revision on 200,000, and nothing active in blanked code on 100,000. All
    four real-host fixtures passed on OpenCode 2.1.2. No live run.

## 0.1.0 release acceptance (2026-10-22)

Environment: Ubuntu 22.04.5 under WSL2, Node 22.23.3 and OpenCode CLI 2.1.2.
The native package entry and first-run setup were added on top of the merged
2.1.2 compatibility revision (`e1597ca`); review prompts were unchanged.

- `npm run check` and **367 offline tests** passed. The ten setup tests cover
  settings-path precedence, literal argument parsing, unavailable models and
  variants, private PAT-file validation, refusal to overwrite without
  `--replace`, preservation of advanced settings, atomic saves and blocked
  review commands before setup. They make no model or Azure requests.
- All four real-host fixtures passed with isolated profiles and fake model
  and Azure services: fresh source installation, replacement installation,
  native package installation and comment scale. The native fixture packs the
  package, installs an isolated Git commit through `opencode plugin add`,
  configures it with `/pr-setup`, restarts the host and exercises the review
  and publication workflow. Both the default external settings path and
  explicit `options.settingsFile` work; the file remains mode 600 and is
  outside the package cache.
- A separate clean profile installed public GitHub commit `f323aaa` with the
  documented `github:WTLAIB/opencode-azure-devops-pr-review-v2#COMMIT` syntax.
  The actual cached entry loaded, setup blocked reviews until configuration,
  and restart enabled the review and quick agents with the external settings
  unchanged. This acceptance made zero model or Azure requests. A clean source
  archive also passed fresh and replacement installation, entry loading,
  license and prompt checks, and preservation of settings and unrelated files.
- The scale fixture reviewed 120 changed files, recovered one overflow split,
  used seven functional, five risk and two verifier sessions plus one duplicate
  check, and planned eight pages with at most two in flight. Its largest
  captured provider request was 33,488 characters. It created 20 fake Azure
  threads and re-published without duplicates. These are controlled fixture
  measurements, not a bound on arbitrary real PRs or model behavior.
- A separate **live** run used `openai/gpt-6-luna` for all three review roles
  against the dedicated one-file Azure test PR #2, head `e8fc383` and base
  `406f5b2`. Review `268cc3f3` completed in 65.0 seconds: six initial candidates,
  three CONFIRMED findings and three MERGED duplicates. The findings matched
  the fixture's seeded atomicity, snapshot-isolation and timestamp-ordering
  regressions. The reviewers did not execute the fixture's tests.
- Its comment preview completed in 15.6 seconds with three inline comments
  and no skipped finding. Explicit publication took 1.5 seconds and read back
  four VERIFIED threads (one summary and three inline comments). A repeated
  publish took 0.5 seconds and reported four ALREADY_PRESENT items. An
  independent Azure REST GET also found exactly those four active threads;
  they were retained on the test PR. No active comment existed before this
  run, and historical deleted comments were left alone.

The [demo](DEMO.md) uses the actual terminal output and actual Azure comment
read-back from this run. It shortens waits and navigation, as documented with
the recording. It is evidence of this workflow on this test PR, not a claim of
general model accuracy, and the Azure read-back is terminal output rather than
an Azure web UI screenshot. The live run used an isolated source installation;
native setup and package loading were tested separately by the host fixture.

The first CI native-package run failed before the TUI admitted its startup
command. Local failure traces and the OpenCode 2.1.2 source identified a startup
race: `--prompt` can run before plugin commands reach the TUI catalog and become
an ordinary model prompt. CI did not retain its raw terminal capture, so that
run's cause cannot be established from its log alone. The fixture now waits for the actual native command in
slash completion and submits it interactively, preserving both new/existing
conversation and same-TUI cancellation checks. The runtime was unchanged;
the [troubleshooting note](DEBUGGING.md#a-startup-slash-command-becomes-an-ordinary-prompt)
records the host limitation.

## Onboarding and source distribution (2026-10-19)

The `codex/project-launch` changes, based on `d7cd0ac`, add onboarding,
synthetic demo assets, an MIT license and release preparation. The installer
now includes the license in the installed package; the documented minimal
source package contains 31 files (30 since `deep.md` was dropped, see
[deep versus review](#deep-versus-review-2026-10-19)). Review and publication
runtime code and prompts are unchanged.

- `npm run check` and all **345 tests** passed, including the updated manual
  source-package list, directory loading and installed license contents.
- Fresh and replacement installation passed with **OpenCode 2.0.32**. The
  comment-scale fixture passed with 120 changed files, eight planner sessions,
  at most two planning sessions in flight and 20 fake Azure threads.
- These host tests use loopback fake Azure DevOps and model services in
  isolated directories. No live model or Azure publication was run for this
  documentation/distribution change.
- Local guide links and anchors were checked. The demo's synthetic finding
  passes the actual comment-plan validator and renderer; the SVG and GIF were
  inspected visually. They demonstrate presentation, not model accuracy or
  real Azure UI rendering.

At that point, the 0.1.0 release notes were still a draft. See the release
acceptance above for the subsequent native package and recorded live run.

## Environment

Ubuntu 22.04.5 LTS (WSL2, kernel 6.18), Node 22.23.3, OpenCode CLI 2.0.22,
Azure DevOps Services REST api-version 7.1. Date: 2026-10-10. From
2026-10-17 the tested host was OpenCode CLI 2.0.32
([below](#opencode-2032-2026-10-17)), from 2026-10-22 2.1.2
([below](#opencode-212-2026-10-22)); since 2026-10-24 it is 2.1.4
([below](#opencode-214-the-tested-host-2026-10-24)).

## Offline tests

`npm run check` and `npm test` pass: 384 tests across settings (including the
`mcp` → `azure` migration, the proxy and TLS settings and `afterReview`), host helpers, session
transport, the shared queue,
the REST client (change paging, merge base, error classes, retries, timeouts
that abort requests, binary and oversized files, the per-run cache, PAT never
logged, commit messages, the repository zip with a streaming size limit, proxy
and TLS options on every request, certificate, proxy-authentication, gateway and
Bun connection errors, proxy credentials never logged),
content search (zip reading, refused ZIP64, encrypted and damaged archives,
literal, case and whole-word matching, path filters, result bounds, one archive
per run and commit), line diffs (minimal edits checked against brute force on random
inputs, context, enclosing blocks, folded repeats, and every changed line shown
in a hunk or a folded repeat on random inputs), the reviewers' tools
(diffs of edited, added, deleted and renamed files, paging, file and content
search, optional arguments sent as null or blank text),
output acceptance and correction prompts (including verifier rows judged by
their own fields, confirmations that move a finding to another file and the
same-file duplicate check), comment validation and markers (including skips
that rely on another finding, and skip causes checked against the finding, the
page's source excerpts and the live threads, and pages of a large PR carrying
only their own files and dispositions), planning and publication, review sharding,
persistence, rendering, installation (including an output pipe closed
mid-install, which used to leave the lock and a staged copy of the previous
settings) and the runtime integration (fake host plus a fake Azure DevOps REST
service, including session deletion when the host never confirms one, a host
retry that OpenCode prepares again, the stage inactivity watchdog stopping,
naming and retrying a stalled stage while steady activity, streamed output, a
slow AZPR tool and an announced retry wait are never stopped, a PR without changed files, a
review without candidate findings that still gets its verifier, the token usage
kept per request in stage records, the project boundary for private roles
whatever the host's default for external directories, and the `/pr-check`
warning on a host without the permission hook).

The quick review (2026-10-18) adds tests for: one reviewer per shard and no
verifier; REPORTED and NEEDS_INFO decided by the runtime's form and source
checks (deleted, renamed, unchanged and binary files, line ranges, and reads
counted only for the session that made them, never another shard's or the
runtime's own, and only for versions whose source the answer showed, so a
line, column or hunk past the end, an empty file or identical versions are no
read; a diff showing only removed or only added rows, cut before the other
version's rows or showing only folded repeats reads just what it showed, and
an answer cut to the tool-output limit reads nothing);
different defects on the same line kept apart while only
records identical in every field are merged; a parsed answer without a usable
review giving PARTIAL; zero findings with incomplete coverage (a failed shard,
reviewer gaps, a partial change list); a usable PARTIAL answer that names
unfinished work getting one follow-up turn in the same session (completed, a
second PARTIAL that stands, none for COMPLETE answers, without turn budget or
in the verified pipeline, and an unusable, failed or watchdog-stopped
follow-up keeping the answer it followed while an overflow still splits the
shard); the quick disclosure line, report and
receipt; quick inline comments needing a changed HEAD file and an anchor found
in the source; a saved quick review commented on after a restart, and saved
records without a verification field trusted only for review and deep;
quick-then-review publication where only an identical complete marker is
ALREADY_PRESENT (the same anchor with a second defect posts ordinal 1); an
unavailable quick model or a changed quick agent blocking only `/pr-quick`;
the installer adding an empty `models.quick.reviewer`; and the review and deep
system prompts byte-identical to the previous revision (SHA-256 per role).
Combining cross-shard duplicates in comment planning adds tests for: candidate
groups only across sessions, with one severity and overlapping lines (never
within a session, across files, for summary-only or low findings, or beyond a
page); groups kept on one page and oversized groups planned apart; the
combination rules (a chain of overlaps with no common line or two members of
one session refused, a missing reason, an anchor outside the shared lines,
verified reviews never combining); a refused combination keeping valid single
comments and accounting for every ID; separate comments on one line staying
separate; summary rows and counts following accepted combinations only;
`findingIds` in the ledger with older plans still readable; and, end to end,
one comment for a duplicate pair that a refreshed preview and a second
publish leave alone, a later `/pr-review` finding the combined comment by its
ordinal-0 marker, and a combination that never meets the rules leaving both
findings in the summary index.
Planning two pages at a time (2026-10-19) adds tests for: a plan identical to
planning one page at a time, finding by finding and marker by marker, when page
2 finishes first (including two pages quoting the same line, whose ordinals
follow page order); at most `parallel` pages in flight and two lanes that do
overlap; only the first page writing the summary note, a note from another page
dropped without a correction turn while its details stay, and the first page's
continuation still allowed to write it; a continuing page whose checkpoint and
continuation evidence ignore another page's reads and details; after a failure
no new page or continuation, a page still preparing its input starting no model
work, the running page finishing before the failure is thrown, and the lower
page's failure winning; anchor checks that see exactly the HEAD source of the
page's own and earlier pages whichever fetch finishes first (review and quick);
and, in the runtime, two planner sessions at once but one when
`workflow.parallelSessions` is 1, session titles and evidence carrying the page,
a failed page whose running neighbour finishes before INCOMPLETE, and `/pr-stop`
cancelling both running pages and keeping no plan. Removing one rule at a time
from a copy of the code (assembly in page order, the page's own observed
source, page-scoped evidence, the check before a model call, the summary rule,
waiting for running pages, two lanes, the `parallelSessions` cap, page labels,
page-tagged evidence) made the matching tests fail; their waits are bounded, so
a broken lane fails a test instead of hanging it.
Dropping the deep-only prompt text (2026-10-19) changes the prompt test: every
deep role must have the review role's system prompt and permissions with a
different model, and the review roles keep their SHA-256 hashes; the installer
and the manual copy list no longer carry `src/prompts/deep.md` (30 files with
the license). New tests cover `/pr-check` saying that `/pr-deep` is off (no or
only some deep models), would repeat `/pr-review` (the same models in all three
roles, not when one differs) or lacks a model (a WARNING that leaves the check
READY and `/pr-review` running), the command descriptions OpenCode lists and
the error of an unconfigured `/pr-deep`.
The PAT file (2026-10-21) adds tests for: `azure.patFile` as an absolute path in
place of `azure.pat` and never both; a PAT read from an owner-only file that the
fake service accepts, while neither the PAT nor the path appears in a receipt;
a file that is missing, a symbolic link, a folder, readable by others, larger
than 4 KB, empty, holding two tokens or a placeholder stopping the load with an
error that never contains the content; a FIFO refused at once instead of
waiting for a writer, which would hang loading and every later command; a replaced or newly shared file blocking
new commands while the running review completes; and the installer adding an
empty `azure.patFile` without printing the PAT. Removing each check from a copy
of the code (mode, symbolic link, recheck before a command, the file's PAT
used for requests, both settings at once, the content check, the non-blocking
open) made its test fail.
Comments deleted on the PR (2026-10-22) add tests for: a thread recognized as
deleted when Azure DevOps lists it flagged deleted or with its first comment
deleted and without content (a deleted reply leaves it live); a created item
whose thread is deleted reported as `DELETED`, counted as settled and never
posted again, by the same review or another one with the same marker, also
when a run in between saw the comment and when the comment was found without
a record of its own; a thread already deleted at read-back; and the receipt
saying that `DELETED` items are not posted again and that `UNVERIFIED` items are
never posted twice. The host fixture deletes the inline comment after the
re-run and expects `DELETED` without a write. Reading back without the deleted
check, or dropping the record of a comment once it is seen (the earlier
behaviour, which posted it again after a deletion), made the matching tests
fail.
The move to OpenCode 2.1.2 (2026-10-22) adds tests for: a used-up provider
quota (`provider.quota`) or OpenCode free-model limit (`provider.free-limit`)
named in the stage error, with or without a valid HTTP status and without the
provider's own text, classified as permanent, and, end to end, a 429 quota
failure that starts no second session and says why in the receipt; and the
tested host version. Removing the quota rule from a copy of the code made
these tests fail.
The move to OpenCode 2.1.4 (2026-10-24) adds tests for a proxy that refuses
the CONNECT tunnel as Bun 1.4.4 reports it, a rejection with
`ERR_PROXY_TUNNEL` and the proxy's status: 407, 403 and 502 keep the messages
and retry rules of the answers Bun 1.4.2 returned, and a refused tunnel never
makes a write uncertain. Removing the mapping, the not-sent code or the
not-forwarded flag from a copy of the code made these tests fail. Every Azure
DevOps request now also asks the runtime for no idle limit of its own
(`timeout: false`), so `azure.callTimeoutSeconds` alone ends a silent call;
removing the option made its test fail. A refused background summary no longer
marks a stage as overflow: tests cover it followed by an HTTP 401 in the first
turn and in a follow-up (permanent, no split, the earlier answer stands) and a
failed turn with and without the host's compaction message. The previous code
failed them.

## REST API version check

Read-only requests against a live Azure DevOps Services organization: every
resource AZPR uses reports a minimum version of 1.0 or 3.0, a released version
of 7.1 and a maximum of 7.2. The PR, iterations, iteration changes, threads,
item (raw and JSON) and folder requests returned identical fields on 5.0, 5.1,
6.0, 7.0, 7.1 and 7.2-preview. An invalid PAT or a missing credential returns
HTTP 203 with an HTML sign-in page, an out-of-range version returns 400
`VssVersionOutOfRangeException`, and a missing PR returns 404 `TF401180`. Thread
creation with 7.1 was exercised in the live run below.

## Exact-host fixtures

`tests/host-v2-smoke.mjs` (fresh install and `--replace`) runs the real OpenCode
2.0.22 binary with a loopback fake model provider, a loopback fake Azure DevOps
REST service and one foreign stdio MCP server. Both passed:

| Scenario | Observed |
| --- | --- |
| `/pr-check` | READY with zero model requests; REST reads only. |
| `/pr-review` | COMPLETE; reviewers read HEAD through `azpr_read_file` and searched HEAD's file contents through `azpr_search_code` (one repository zip for the run); `shell`, `execute` and the foreign MCP tool were absent from every private model request; the verifier was corrected by one repair turn in the same session; the runtime read the change list and rechecked versions; PROGRESS notices reached the conversation; the review was persisted. |
| `/pr-comment` | PREVIEW, then `--publish` POSTED one summary and one inline comment with markers and file context. |
| Restart | After restarting the host, `/pr-comment --publish` returned POSTED with ALREADY_PRESENT, no new writes and no model request. |
| Deleted comment (2026-10-22, OpenCode 2.0.32) | After the inline comment was deleted the way Azure DevOps deletes one (thread listed, flagged deleted, comment without content), `/pr-comment --publish` returned POSTED with that item `DELETED` and no new write. Fresh and `--replace` runs. |
| Tool scopes | An ordinary conversation's model request carried the foreign MCP tool and no `azpr_*` tool. |
| Unattended approvals | A reviewer's native `grep` on the repository path `/scale_lab` was refused with a pointer to the azpr tools (`permission.rejected`) instead of waiting; no approval request remained open. Since 2026-10-17 the fixture also greps `/etc`, an existing directory outside the project, which is refused with the same pointer on 2.0.22, 2.0.31 and 2.0.32 (see [OpenCode 2.0.32](#opencode-2032-2026-10-17)). |
| `/pr-stop` | A review hanging at the provider was CANCELLED. |
| Provider retry (2026-10-14) | The fake provider answered the risk reviewer's first request with HTTP 503. OpenCode retried it in the same session after its backoff (1.6–2.3 s in eleven runs, two of them in CI); AZPR's `retry` hook allowed it (attempt 2), the resend passed the primary-request check (4 authorized primary requests, none rejected) and the review was COMPLETE without a new session. Fresh and `--replace` runs. |
| Stalled and long streams (fresh run, 2026-10-15) | With `workflow.stageIdleSeconds` 60, two reviews ran at once. In the first, the fake provider sent the functional reviewer's response headers and then nothing. After 60.0 s the watchdog stopped the stage: `failure=idle`, error `Stage inactivity watchdog stopped this stage: no activity for 60 s after model request 1 was sent (workflow.stageIdleSeconds).`, an inactivity notice and a PROGRESS retry notice naming it. AZPR interrupted the session, OpenCode closed the provider stream and confirmed settlement (no cancellation warning), and a new session completed the review. In the second, the functional answer streamed one chunk per second for 66.0 s, longer than the window, and ran on without a stop or a new session. Both were COMPLETE 66.3 s after the commands. |
| Private sessions | Generate and compaction on a private session sent no provider request; ordinary generation still worked. |
| TUI | New and existing TUI sessions kept their origin and cancelled from the same TUI. |
| Proxy (fresh run, 2026-10-13) | The fake service served HTTPS with a certificate from a fixture CA, reachable through a CONNECT proxy that demands Basic credentials. With `azure.proxy` (credentials containing `@` and a space, percent-encoded) and `azure.caFile`, `/pr-check` was READY over one tunnel; the proxy saw the percent-decoded credentials and no `Authorization` header. Without the CA file: NOT_READY with the certificate message, no retry, no request reached the service. Without proxy credentials: NOT_READY explaining HTTP 407. `verifyTls: false`: READY with a WARNING row. The proxy password appeared nowhere in the fixture except the installed `settings.json`. |

The first smoke attempt failed: AZPR's tools were registered without
`codemode: false`, so OpenCode placed them behind CodeMode `execute`, which
private reviewers may not use, and reviewers saw no AZPR tool. The tools are now
registered with `codemode: false`, and the test tool registry applies the same
rule so the offline runtime tests catch a regression.

`tests/host-v2-comment-scale.mjs` passed on the same host:

| Property | Observed |
| --- | --- |
| Changed files | 120, reviewed in 5 shards of 24 per role; functional reviewers read whole files, risk reviewers read diffs |
| Context overflow | One functional shard reported a nearly full context; the host attempted compaction, AZPR refused it, and the shard was split into `1/5a` and `1/5b`, both COMPLETE |
| Verification | 30 findings in 2 verification sessions; the second verifier moves one high finding into a file of the first |
| Duplicate check | One `dedupe` session for that file, which merges the moved duplicate |
| Planning | 8 pages of at most four findings (29 findings); since 2026-10-19 two at a time: the fake provider holds the first page until a second arrives, and at most two planning requests were in flight |
| Publication | 20 threads (19 inline, 1 summary; 10 low findings in the summary); a second publish wrote nothing |
| Largest provider request | 31,136 characters (27,185 before the duplicate rules and the diff and search tools) |
| REST calls | 74 |

## OpenCode 2.1.4, the tested host (2026-10-24)

Since 2026-10-24 the tested host is OpenCode CLI 2.1.4 (`TESTED_HOST_VERSION`;
CI runs the exact-host fixtures with it). 2.1.3 was not tested on its own.
Reviewing the 137 commits from `v2.1.2` to `v2.1.4` of the OpenCode source and
running the fixtures found one change AZPR had to absorb, in the proxy
behaviour of the embedded runtime:

| Area | 2.1.2 → 2.1.4 |
| --- | --- |
| Plugin context | Every method AZPR calls is unchanged; the plugin package changed only its types. |
| Hooks AZPR uses | `prompt`, `context`, `model.request` (kinds `primary`, `compaction`, `generate` and `title`), `retry`, `permission.evaluate` and the tool hooks keep their shapes, as do the token counts on assistant messages. |
| Host constants | The continuation text, the streamed event names and the permission defaults are unchanged. |
| Runtime | The embedded Bun moved from 1.4.2 to 1.4.4. When a proxy refuses the CONNECT tunnel, for example with HTTP 407, `fetch` now rejects with `ERR_PROXY_TUNNEL` and the proxy's status instead of returning the proxy's answer, and it resets the proxy connection. AZPR maps the rejection to the same proxy messages and retry rules as before, and a refused tunnel never makes a write uncertain. A refused connection is now `ECONNREFUSED` rather than `ConnectionRefused`; AZPR already recognized both. |
| Compaction | `experimental.background_compaction` (off by default) prepares summaries through the same `compaction` request, which AZPR refuses for private reviewers before anything is sent; the turn goes on. A compaction the host attempts in the turn opens its message first and ends the turn, so overflow is now read from the failed turn's messages (see below). More provider context-overflow errors now reach AZPR as compaction attempts and therefore split the shard. |
| Models | With a ChatGPT sign-in, the OpenAI context caps moved into a built-in plugin with the same input limits (272,000 tokens; 500,000 for gpt-6.1-sol). A session without its own model now uses its agent's model; AZPR always sets both. |
| New tools | The experimental TUI terminal tools and client-hosted MCP tools are outside the private roles' allowlist, so reviewers neither see nor run them. |

- Exact-host fixtures with 2.1.4 installed into a disposable prefix: with only
  the tested version changed, the fresh and native runs failed in the proxy
  step. The 407 check received `ERR_PROXY_TUNNEL`, AZPR retried it as a
  network error, and the fixture proxy stopped on the reset connection; the
  replacement and comment-scale runs passed. With the mapping and a fixture
  proxy that tolerates a reset, all four passed: fresh, replacement, native
  and comment scale.
- An external review of this revision found that a refused background summary
  still marked its stage as overflow. On the exact host with background
  compaction on, a functional reviewer whose first response passed the
  background threshold and whose next request failed with HTTP 401 was split
  into new sessions that failed the same way: 7 functional sessions for 4
  files. Overflow is now read from the failed turn's messages. The new
  `host-v2-background-compaction.mjs` fixture passes with one functional
  session classified permanent and fails with the previous code; the other
  four fixtures still pass, including the refused foreground compaction and
  split at scale, whose failed turn holds the host's compaction message (still
  `running` when the turn ended).
- A probe in each runtime (`BUN_BE_BUN=1 opencode`) showed the difference: for
  407, 403 and 502 answers to CONNECT, Bun 1.4.2 resolves with that status and
  Bun 1.4.4 rejects with `ERR_PROXY_TUNNEL` carrying it; a proxy that closes
  without an answer gives ECONNRESET in both.
- The same probe found that `fetch` in both runtimes ends a request that
  receives nothing after about 370 seconds unless it passes `timeout: false`.
  `azure.callTimeoutSeconds` accepts up to 1,800 seconds, so a longer setting
  used to end at that point with a retried network error. AZPR now passes
  `timeout: false`, and its own per-call timeout decides. In 2.1.4's runtime,
  AZPR's client sent one comment write to a silent server with a 400-second
  timeout: without the option it ended at 372 seconds with `network error (23)`,
  with it through AZPR's per-call timeout (413 seconds by the wall clock).
- Upgrade: `npm install -g @opencode/cli@2.1.4`; the background service,
  still running 2.1.2, was then stopped and its database copied before 2.1.4
  first opened it, and the service was started on 2.1.4. With this revision
  `/pr-check` on the 1-file PR was READY without a host notice.

Live on the upgraded background service with this revision (gpt-6-luna for
quick and review, `workflow.parallelSessions` 8, each review followed by a
comment preview; nothing was posted):

| PR | Mode | Review | Sessions / requests | Input (cached) | Findings | Preview (inline) |
| --- | --- | --- | --- | --- | --- | --- |
| PR #2, 1 file | quick | COMPLETE, 48 s | 1 / 6 | 39 K (60 %) | the 3 known defects | 7 s (0; the PR's threads already discuss all 3) |
| | review | COMPLETE, 75 s | 3 / 12 | 84 K (52 %) | the 3 known defects | 7 s (0; already discussed) |
| PR #4, 35 files | quick | COMPLETE, 36 s | 2 / 7 | 167 K (52 %) | no candidate for either seeded regression | 3 s (0) |
| | review | COMPLETE, 75 s | 5 / 15 | 309 K (55 %) | the seeded regression in the diff | 10 s (1) |
| PR #3, 316 files | quick | COMPLETE, 136 s | 13 / 51 | 1.81 M (66 %) | all 24 seeded policy defects | 74 s (23) |
| | review | COMPLETE, 297 s | 30 / 128, 1 correction | 4.45 M (72 %) | all 24 seeded policy defects, no other finding | 98 s (30) |

All six reviews and previews completed with no AZPR retry, failed stage,
inactivity stop, tool timeout, blocked tool, host retry, rejected model request
or Azure DevOps retry; one reviewer once called a diff tool without its path
and got the host's argument error. The results stay within gpt-6-luna's range
on 2.1.2: which of the two seeded regressions in the 35-file PR a run finds
still varies between runs. These live runs preceded the `timeout: false`
change, which the fixtures and the probe above cover.

## OpenCode 2.1.2 (2026-10-22)

From 2026-10-22 to 2026-10-24 the tested host was OpenCode CLI 2.1.2, which
the user's company ran then (`TESTED_HOST_VERSION`; CI ran the exact-host
fixtures with it).
2.1.0 and 2.1.1 were not tested. Reviewing the 146 commits from `v2.0.32` to
`v2.1.2` of the OpenCode source found nothing AZPR depends on changed:

| Area | 2.0.32 → 2.1.2 |
| --- | --- |
| Plugin context | `session.list` was added (paged, 50 per page); every method AZPR calls is unchanged. Session archiving exists only in the HTTP API. |
| Hooks AZPR uses | `prompt`, `context`, `model.request` (its `kind`), `retry` (`attempt`, `decision`), `permission.evaluate` and the tool hooks keep their shapes; the retry schedule moved into a shared module with the same event. |
| v2.1 breaking changes | Provider replay data renamed to `native`, compactions referencing kept messages, `session.compacted` removed, credential form answers in `metadata`: AZPR reads none of them. A session that 2.1 compacts cannot be loaded by 2.0.x, so a downgrade needs the database backup taken before the upgrade. |
| Host constants | The continuation text, the streamed event names and the embedded Bun 1.4.2 are unchanged; permission defaults are unchanged. A built-in `todowrite` tool exists behind an experimental flag; private roles see only their allowlist. |
| Errors | Provider session errors may carry `retryAfterMs`, and OpenCode's free models report `provider.free-limit`. AZPR now treats it and `provider.quota` as permanent (see offline tests); before, a 429 status made them look transient and a new session repeated the failure. |
| Idle locations | 2.0.32 interrupted the sessions of a location without session events for 60 minutes; 2.1.2 keeps a location with running sessions or background jobs (`experimental.location_idle_timeout` changes the period). A review's sessions emit events throughout, and AZPR's stage inactivity watchdog stops a silent stage after 600 s by default, long before either host would. |

- Exact-host fixtures: `host-v2-smoke.mjs` fresh and `--replace` and
  `host-v2-comment-scale.mjs` passed on 2.1.2 twice: first with the previous
  revision changed only in its tested version (2.1.2 installed into a
  disposable prefix), then with this revision on the upgraded system
  install. Every scenario passed, including the provider 503 retried in place
  (4 authorized primary requests, none rejected), the inactivity watchdog, the
  refused compaction and shard split, publication with a deleted comment, and
  the proxy.
- Upgrade: with the background service stopped, its database was copied
  first; then `npm install -g @opencode/cli@2.1.2` and a start. The previous
  revision's `/pr-check` on the 1-file PR was READY on 2.1.2 with a host
  notice; with this revision it was READY without one.

Live on the upgraded background service with this revision (gpt-6-luna for
quick and review, `workflow.parallelSessions` 8, each review followed by a
comment preview; nothing was posted):

| PR | Mode | Review | Sessions / requests | Input (cached) | Findings | Preview (inline) |
| --- | --- | --- | --- | --- | --- | --- |
| PR #2, 1 file | quick | COMPLETE, 35 s | 1 / 4 | 26 K (63 %) | the 3 known defects | 20 s (3) |
| | review | COMPLETE, 79 s | 3 / 14, 1 correction | 100 K (72 %) | the 3 known defects | 19 s (3) |
| PR #4, 35 files | quick | COMPLETE, 52 s | 2 / 7 | 176 K (61 %) | the seeded regression in the diff | 8 s (1) |
| | review | COMPLETE, 86 s | 5 / 25 | 684 K (72 %) | no candidate for either seeded regression; the verifier rightly rejected the one other candidate | 3 s (0) |
| PR #3, 316 files | quick | COMPLETE, 134 s | 13 / 56 | 2.07 M (71 %) | policies 23 of 24 (not `queue_priority`), not the configuration defect | 65 s (23, 3 combined) |
| | review | COMPLETE, 370 s | 39 / 151, 2 corrections | 4.68 M (71 %) | policies 24 of 24, not the configuration defect, one false low finding on a test file (summary index only) | 87 s (25; 3 low skipped) |

- The 12 runs had no AZPR retry, failed stage, inactivity stop, tool timeout,
  blocked native tool, host retry, Azure DevOps retry or warning, and every
  session was confirmed stopped; one reviewer tool call on PR #3 returned an
  error. `/pr-check` was READY before each review, without a host notice.
- The results stay within gpt-6-luna's earlier runs on 2.0.32: the PR #4
  regression outside the diff is still missed, and the quick miss of one
  policy and the false test-file finding occurred before. PR #3's review took
  longer than earlier runs (226–300 s); it ran eight duplicate checks, for
  verified findings that ended up in the same files.

## OpenCode 2.0.32 (2026-10-17)

From 2026-10-17 to 2026-10-21 the tested host was OpenCode CLI 2.0.32, the release the
user's company ran (`TESTED_HOST_VERSION` in `src/host.mjs`; CI runs the
exact-host fixtures with it), and receipts add a host notice for any other
version. Other results on this page used 2.0.22 unless noted; 2.0.31 was
checked on the way. The published 2.0.31 and 2.0.32 binaries embed Bun 1.4.2
like 2.0.22:

| Check | Observed |
| --- | --- |
| Exact-host fixtures | `host-v2-smoke.mjs` fresh and `--replace` and `host-v2-comment-scale.mjs` passed on 2.0.32 (and on 2.0.31 and 2.0.22 with the same checks): every scenario of the tables above, plus token usage in the debug stage records for every model request of the review. Since 2026-10-18 the smoke fixture also runs `/pr-quick` (one quick session, no verifier, the session's reads recorded) and its comment preview with the zh-TW quick disclosure line; fresh, `--replace` and the scale fixture passed on 2.0.32. Since the quick follow-up, two more `/pr-quick` runs have a fake reviewer that answers PARTIAL first: its one follow-up prompt reaches the same session and completes the review, or gives no usable answer and the earlier answer with its finding stands (receipt `follow-up=completed` / `unusable`); fresh, `--replace` and the scale fixture passed on 2.0.32. With planning two pages at a time (2026-10-19) fresh, `--replace` and the scale fixture passed on 2.0.32, the scale fixture with two planning requests in flight at once (8 planner sessions, 20 threads, a second publish writing nothing). |
| Project boundary | 2.0.31 dropped the `external_directory: ask` rule that 2.0.22 put in every new agent's default permissions, and 2.0.32 keeps it out, so external paths fall under `*: allow`. AZPR's permission hook only turned `ask` into `deny`, and on 2.0.31 a private reviewer's native `grep` on `/etc` ran and returned file contents. The hook now decides `external_directory` for private roles itself: allowed only when every resource is in AZPR's private data directory, otherwise refused with the pointer to the azpr tools. No live run used a native read tool outside the project; the one live review on 2.0.31 before the fix used only AZPR's tools. |
| Missing local paths | 2.0.31 and 2.0.32 answer a native `grep` on a path that does not exist locally, such as the repository path `/scale_lab`, at once with `Search path does not exist`, before any permission request; 2.0.22 asked, and AZPR refused with the pointer. Neither waits. |
| Host constants | The continuation text, foreign message types and streaming event names in `host.mjs` are unchanged in 2.0.31 and 2.0.32; both send `session-id`, `thread-id` and `x-client-request-id` on the ChatGPT token-sharing route (below). |
| Live, after upgrading the user's background service from 2.0.22 to 2.0.31 | `/pr-check` of the 1-file PR was READY; a review-only `/pr-review` was COMPLETE in 75 s with the same three confirmed findings as on 2.0.22. With the boundary fix installed, `/pr-check` was READY again. |
| Live on 2.0.32 (the service upgraded again, this revision installed) | `/pr-check` was READY without a host notice; a review-only `/pr-review` of the 1-file PR was COMPLETE in 75 s with the same three confirmed findings. The debug stage records held one token row per model request (4, 5 and 4 requests), and 54.4% of the run's input was read from the cache. |

## Prompt cache with a ChatGPT subscription (2026-10-16/17)

OpenCode reports for each assistant message `input` (without cached input),
`cache.read` and `cache.write`; stage records keep these numbers as `tokens`
([debugging](DEBUGGING.md)), and the cached share is
`cache.read / (input + cache.read + cache.write)`. Measured with real models
through the user's OpenCode service, with OpenAI signed in through "Sign in with
ChatGPT" (token sharing: `api.openai.com/v1` over HTTP), gpt-6-luna unless
noted:

| Host and workload | Cache |
| --- | --- |
| 2.0.22, the same 2.8K-token prompt sent four times (`/generate`), on two days | 0 of 3 repeats each time |
| 2.0.22, one ordinary session with 8 growing turns (gpt-6-luna, gpt-5.6-luna, gpt-6.1-sol) | 1, 0 and 1 of 7 follow-up requests read the previous prompt |
| 2.0.22, review-only `/pr-review` of the 1-file PR, two runs | 4.4% and 4.6% of input |
| 2.0.22 with a test build of AZPR that set `session_id` and `session-id` to each private session's ID | 51.9% and 61.4%; 17 of 20 follow-ups read 75–99% of the previous prompt |
| 2.0.31, the same prompt four times | 2 of 3 repeats |
| 2.0.31, one ordinary session with 8 turns | 7 of 7 follow-ups, 92–98% each |
| 2.0.31, the same 1-file PR review with AZPR unchanged | 47.6% of input; 7 of 10 follow-ups |
| 2.0.32, the same prompt four times | 2 of 3 repeats |
| 2.0.32, one ordinary session with 8 turns | 7 of 7 follow-ups, 92–99% each |
| 2.0.32, the same 1-file PR review (this revision, from the debug token records) | 54.4% of input; 7 of 10 follow-ups |

AZPR's requests keep a stable prefix: with a loopback fake Responses provider,
every follow-up's input extended the previous one, and instructions and tools
did not change between requests. The low share came from the host: on 2.0.22
the token-sharing route sent no session headers
([anomalyco/opencode#53765](https://github.com/anomalyco/opencode/issues/53765)),
which [anomalyco/opencode#53767](https://github.com/anomalyco/opencode/pull/53767)
fixed with `session-id`, `thread-id` and `x-client-request-id` before 2.0.31.
The Codex sign-in route (device code, in an isolated environment) already cached
on 2.0.22: 3 of 3 repeats and 50% over 8 turns. Before 2026-10-10 the reviewers
used MCP tools whose definitions formed a long prefix shared by all sessions,
which most likely explains why the earliest live runs read 31–45% from the
cache (their sessions no longer exist, so this was not checked per request).

## Proxy and TLS behaviour of OpenCode's runtime

Measured on 2026-10-13 with the Bun runtime embedded in OpenCode 2.0.22 (Bun
1.4.2, run as `BUN_BE_BUN=1 opencode`), a local CONNECT proxy and a fixture CA;
`azure.proxy`, `azure.caFile` and `azure.verifyTls` are built on these results:

| Behaviour | Observed |
| --- | --- |
| `fetch(url, { proxy })` | HTTPS through a `CONNECT` tunnel and HTTP in absolute form, for loopback targets too; an `https://` proxy works as well. Credentials in the proxy URL are percent-decoded into `Proxy-Authorization: Basic`. |
| `tls: { ca }` | Replaces the built-in roots: with only the fixture CA, dev.azure.com failed with `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`. AZPR therefore appends to `tls.rootCertificates` (121 roots); a two-certificate bundle works. Host names are still verified (`ERR_TLS_CERT_ALTNAME_INVALID`). |
| `tls: { rejectUnauthorized: false }` | Skips verification, also through a proxy. |
| Proxy refusals | A 407 or a refused `CONNECT` (403) comes back as a `Response` with that status, not as an exception; it carries the proxy's headers only. |
| Errors | Thrown with `error.code`: `ConnectionRefused` (also for an unreachable proxy), `ENOTFOUND`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE` and other certificate codes. |
| `NO_PROXY` with `proxy` (2026-10-31, Bun 1.4.4) | A host listed in `NO_PROXY` is fetched directly even when the `proxy` option is set. |
| Environment | `HTTPS_PROXY` and `NO_PROXY` are honoured without the `proxy` option; `NODE_EXTRA_CA_CERTS` and `NODE_TLS_REJECT_UNAUTHORIZED=0` work process-wide. |
| Azure DevOps answers | A 302 sign-in redirect and a 404 for an unknown organization both carried `X-TFS-ProcessId` (and `ActivityId`, `X-VSS-E2EID`); the fixture proxy's answers did not. |

The first symptom that led to this work came from a corporate network: `/pr-check`
reported `Azure DevOps PR failed: network error (ConnectionRefused) after 3
attempts.` because dev.azure.com is reachable there only through a proxy.
On 2026-10-14 `/pr-check` passed on that network with `azure.proxy` set to the
company's HTTP proxy and `azure.verifyTls` false (shown as a WARNING row); no
`azure.caFile` was set.

## Live run (Azure DevOps Services, real model)

Test PR 2 of the maintainer's Azure DevOps test project (one changed file),
`openai/gpt-5.6-luna` for all three roles, `zh-TW`, through the user's OpenCode
service with the installed package, `azure.organization` and an existing PAT
in AZPR's settings. The AZPR comments of earlier runs were deleted first.

| Step | Result |
| --- | --- |
| `/pr-check` | READY, 5 s; 6 REST calls; head, merge base, 1 changed file, HEAD and BASE reads, 156 threads. |
| `/pr-review` | COMPLETE, 75 s; three medium findings confirmed; reviewers made 20 tool calls (file reads and root listings at exact commits) served by 9 REST requests thanks to the run cache; no correction turn, retry or tool error. |
| `/pr-comment --publish` | POSTED 4 items (summary and three inline), 25 s; planning took 1 model request and no tools. |
| Second publish | POSTED, all 4 ALREADY_PRESENT, no write. |

Independent REST read-back found the inline threads on `/fulfillment.py` at
right-side lines 19–24, 29 and 37, each with its marker; Azure DevOps attached
`pullRequestThreadContext` (iteration 1/1, change tracking ID 1) itself. The
four private sessions used about 54,500 input tokens (the two MCP-based runs used
about 241,000 and 80,000). All 34 REST calls of the four commands succeeded on
the first attempt. The test comments were deleted after the read-back.

`/pr-check` of PR #3 (316 changed files) returned READY with all 316 files as a
complete list and the merge base; through MCP 2.9.0 the runtime saw 100.

## Live run: large PR (Azure DevOps Services, real model)

Test PR 3 of the same project (316 changed files), the same models, language
and service; `/pr-review` only, nothing was posted.

The first attempt stalled 45 seconds in: in four reviewer sessions the model ran
native `grep` on the repository path `/scale_lab`, OpenCode asked for
`external_directory` approval, and the unattended private sessions waited for
30 minutes until the run was stopped (about 950,000 input tokens were spent).
Private sessions now refuse at once any request that would wait for an approval
(shell excepted when the `shell` setting allows it) and point the model to the
azpr tools; the exact-host smoke test reproduces the `grep` and passes.

The second attempt was COMPLETE:

| Property | Observed |
| --- | --- |
| Duration | 626 s: initial review 541 s, verification 80 s |
| Initial review | 26 sessions (2 roles × 13 shards of up to 25 files), all COMPLETE; no correction turn, stage retry, overflow, tool failure or blocked tool; about 1,550 tool calls |
| Verification | 4 sessions, all COMPLETE without a correction turn; 48 candidates → 25 confirmed (7 high, 17 medium, 1 low), 23 merged duplicates, none rejected |
| Azure DevOps | 593 REST calls: 587 file versions each fetched once (the run cache served every other read), one 404 for a path the model guessed, no retry needed; median 259 ms, p95 1.0 s |
| Approval prompts | None |
| Tokens | About 7.44 million input tokens (about 280,000 per initial session, 32,000 per verification session) and 79,000 output tokens |

One duplicate remained in the report (`F-2001` and `R-2001`, the same cause in
`worker_capacity.py`): count-based verification shards had put that file's two
findings into different verifiers. Verification shards now end only between
files; a unit test reproduces the 48-finding distribution.

## Live run: large PR with publication (commit 68c1f7e)

Test PR 3 again, at the same head, with the same models, language and
service, running the installed package of commit `68c1f7e` (the revision
before the verifier and planner corrections below). The 24 AZPR comments of an
earlier run were deleted first; the comments of this run were kept on the PR.

| Step | Result |
| --- | --- |
| `/pr-check` | READY, 9 s |
| `/pr-review` | COMPLETE, 719 s: initial review 589 s (26 sessions), verification 129 s (5 sessions); 66 candidates → 26 confirmed (6 high, 19 medium, 1 low), 40 merged duplicates, none rejected; one correction turn |
| `/pr-comment --publish` | POSTED, 157 s: 7 planning pages of one model request each and no tools (147 s), then 25 items (summary and 24 inline) created in about 5 s and all read back as VERIFIED |
| Second publish | POSTED, all 25 ALREADY_PRESENT, no write |

- 681 REST calls over the four commands, none retried; four 404s for paths that
  models guessed.
- About 7.60 million input and 88,000 output tokens; initial review sessions
  used 95 % of the input.
- Independent read-back: 23 of the 24 inline threads sit on changed right-side
  lines; the 24th reports a removed check and sits on the line after the
  removal, where HEAD has no line for it.
- The two `worker_capacity.py` findings that stayed separate in the previous run
  were merged, as file-grouped verification shards intend.
- Initial sessions used on average 3.71 of the 4 `workflow.parallelSessions`
  slots; the 26 sessions ran in about seven waves.

Two observations led to corrections in the current revision:

1. One verifier wrote four merges into `confirmed` (`{"id", "mergedInto",
   "reason"}`). They were treated as incomplete confirmations and cost one
   correction turn. A decision row is now judged by its own fields: an explicit
   status, or a merge target on a row without a finding.
2. A verifier moved R-12001, a test that asserts the wrong result, from the test
   file onto the implementation lines of F-1009 without saying so. The planner
   then skipped R-12001 as covered by F-1009's comment, so the test got no
   comment and the summary index showed the implementation file. A move to
   another file must now be declared with `movedFrom` (otherwise the verifier is
   asked to confirm or undo it, and an unconfirmed move is kept with a warning),
   the report shows the initial location, and the planner may not skip a
   finding because another finding of the review is commented (a prompt rule,
   plus a correction turn when a skip names another finding). Moves stay
   allowed: of the 60 confirmations in the live runs so far, 2 moved to another
   file, and the other one (R-4001, from a region JSON file to the code that
   drops its fields) was correct.

## Live runs: parallelism and the corrections (review only)

Two more `/pr-review` runs of PR #3 at the same head, same models, language and
service, nothing posted (the 25 comments above were unchanged afterwards). The
first used commit `628a78d` with `workflow.parallelSessions` 8 and
`azure.concurrency` 3; the second used this revision with 8 and 6.

| Property | 68c1f7e, 4 / 3 (above) | 628a78d, 8 / 3 | This revision, 8 / 6 |
| --- | --- | --- | --- |
| Review duration | 719 s | 460 s | 393 s |
| Initial review | 589 s; 3.71 sessions on average, peak 4 | 380 s; 6.07, peak 8 | 319 s; 6.71, peak 8 |
| Sum of initial session time | 2,187 s | 2,308 s | 2,143 s |
| Verification | 129 s, 5 sessions in two waves | 79 s, 4 sessions | 72 s, 5 sessions in one wave |
| Candidates → confirmed | 66 → 26 | 53 → 26 | 60 → 26 |
| Correction turns | 1 | 0 | 0 |
| Provider retries, stage retries | 0, 0 | 0, 0 | 0, 0 |
| REST calls (median, p95) | 616 (168 ms, 433 ms) | 646 (432 ms, 2.7 s) | 587 (90 ms, 244 ms) |
| Most REST calls issued in one second | 36 | 86 | 38 |
| Input tokens | 7.60 M | 9.17 M | 7.87 M |

- A call's duration includes waiting for a queue slot. Calls that started with
  fewer than three other calls in flight, so without waiting, took a median of
  73–75 ms in every run, so Azure DevOps did not slow down: with 8 sessions and
  a queue of 3, the queue was the bottleneck, and a queue of 6 removed it. No
  request was throttled.
- Token use varies between runs of the same commit (7.4 M to 9.2 M input so
  far) with the number of model requests and tool calls; it did not follow the
  parallelism.
- In the 628a78d run, a verifier declared two moves to another file with
  `movedFrom` in its first answer (from region JSON files to the normalization
  code that drops their fields); the report showed both initial locations.
- In the second run, a verifier again wrote merges into `confirmed` (nine
  `{"id", "mergedInto", "reason"}` rows and no `merged` list). They were
  classified as merges without a correction turn.
- No file held findings that different verifiers confirmed, so the duplicate
  check did not run; it is validated offline and with the exact-host scale
  fixture.

## Live A/B: reading diffs instead of whole files (review only)

Seven `/pr-review` runs of PR #3 at the same head, with the same models,
language and service; nothing was posted. Baselines A–C read whole files
(commits `68c1f7e`, `628a78d`, `fe0ee7b`; `parallelSessions`/`azure.concurrency`
4/3, 8/3 and 8/6). The variants used `azpr_read_diff`, `azpr_find_files` and the
reading rules, all with 8/6:

- V2 sent the diffs of all assigned files with the assignment;
- V1 let reviewers read diffs themselves, without folding;
- V3 (this revision) folds repeated changes and asks for few reading rounds.

| Run | Review | Input tokens | Requests per initial session | Candidates → confirmed | Policy defects found | Configuration defect |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline A | 719 s | 7.52 M | 5.08 | 66 → 26 | 24/24 | found |
| Baseline B | 460 s | 9.17 M | 5.42 | 53 → 26 | 24/24 | found |
| Baseline C | 393 s | 7.87 M | 5.35 | 60 → 26 | 24/24 | found |
| V2 | 419 s | 15.13 M | 5.31 | 107 → 25 | 24/24 | found |
| V1 | 451 s | 11.73 M | 5.58 | 74 → 27 | 24/24 | found |
| V3 | 381 s | 5.53 M | 5.54 | 84 → 25 | 24/24 | found |
| V3 | 429 s | 5.46 M | 5.54 | 69 → 25 | 24/24 | found |

- Reviewers made about 5.5 model requests per session in every variant; cost
  follows how much each request carries.
- 240 of the 316 files are 300-line JSON region profiles with the same
  migration on every route, so their plain diffs are 80 % of HEAD plus BASE.
  V2 put 25 such diffs into every request of a shard, and reviewers still read
  whole files: tokens roughly doubled, so sending diffs upfront was removed.
  V1's plain diffs and the new reading rules cost 49 % more than baseline C.
- Folding repeated changes brings PR #3's diff volume to 29 % of whole-file
  reads (measured offline over all 316 files). V3 used 27–41 % fewer input
  tokens than the baselines in two runs, with all 24 policy defects and the
  configuration defect found each time. These runs used a diff renderer that
  dropped the middle of long change blocks (see "Diff defect" below); the
  offline ratios here are measured with the corrected renderer.
- Offline over the latest 182 pydantic commits that modified source files (618
  files), diffs are 5.3 % of whole-file HEAD and BASE reads (median per commit 4
  %, 90th percentile 11 %), so code-centric PRs should save more.
- The duplicate check ran on a real model: in V1 it merged five duplicates that
  different verifiers had confirmed in one file and kept two different
  configuration findings apart.
- Severity varies between runs of every variant (high findings: 4 to 12).
  `azpr_find_files` was used 19–28 times per run, but guessed-path 404s did not
  drop (1–5 per run).

## Live run: real code (review only)

Test PR 4 of the same project was created for this test from pydantic (MIT):
a snapshot at `125921fdc9` as the base and the changes of the next 20 upstream
commits as the source (35 files, +1,074/−293 lines, Python and Rust; 13 changed
source files have more than 1,000 lines). Two regressions were seeded: one in a
changed hunk (`json_schema.py` declares millisecond temporal values as strings
although they serialize as numbers) and one outside the diff (a bare
`MutableSequence` still uses the sequence schema while the PR's new test expects
a list; the test and the implementation fell into different shards). Offline,
its diffs are 7.4 % of whole-file HEAD and BASE reads. Both revisions ran with
`parallelSessions` 8 and `azure.concurrency` 6; nothing was posted.

| Property | Whole-file reading (`fe0ee7b`) | This revision (`c1de65c`) |
| --- | --- | --- |
| Review | 331 s | 115 s |
| Initial sessions | 10: three sessions filled their model context and their shards were split | 4 |
| Input tokens | 6.15 M | 0.79 M (−87 %) |
| Seeded regression in a changed hunk | found and confirmed | found and confirmed |
| Seeded regression outside the diff, test and code in different shards | missed | missed |
| Other confirmed findings | none | none |

Diff-based reading kept the result of whole-file reading on real code at an
eighth of the input tokens and without context overflow. Neither revision
connects a new test with unchanged code in another shard.

## Live run: content search and commit messages (PR #4, review only)

`azpr_search_code` (literal search over the repository zip of HEAD or BASE) and
the PR's commit messages were added for the seeded regression outside the diff.
PR #4 has one commit with a generic message, so the messages carried no
evidence here. Two runs, same models and settings, nothing posted:

| Property | Run 1 | Run 2 (diff and argument fixes below) |
| --- | --- | --- |
| Review | 135 s | 135 s |
| Input tokens | 0.64 M | 0.55 M |
| Requests per initial session | 5.25 | 4.25 |
| Tool calls (diff / file / search) | 70 / 52 / 31 | 70 / 29 / 28 |
| Failed tool calls | 5 (4 searches with `path: ""`, one 404) | 0 |
| Repository zips (HEAD, BASE) | 4.10 MB in 1.5 s, 4.09 MB in 1.7 s | same |
| Seeded regression in a changed hunk | found and confirmed | found and confirmed |
| Seeded regression outside the diff | missed | missed |

Reviewers used content search for callers, definitions and the code behind
changed tests (for example `ser_json_temporal`, `as_ser_schema`, `SecretStr`),
but in both runs the reviewers of the test shard read the new
`test_bare_mutable_sequence` and never searched for `MutableSequence`; in run 1
a search for the test's name failed on the blank path. Searching is available
but not applied to every new test. Offline, a lexical cross-reference from the
identifiers on added test lines to the non-test files that use them (identifiers
found in at most three files) points at the seeded line
(`_generate_schema.py:375`, `MutableSequence` mapped to the sequence schema) and
adds about 15,600 characters for the whole PR, along with noise from comments.

## Live run: models and reasoning effort (PR #4, review only)

All three review roles on one model, same revision and settings, nothing
posted. "default" is the model's default variant, which AZPR always used before
`provider/model#variant` was supported; `#high` asks for high reasoning effort.

| Model | Seeded regression outside the diff | In the diff | Other confirmed | Review | Input tokens | Reasoning tokens | Searches |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-5.6-luna (default) | 0 of 2 | 2 of 2 | 0 | 130 s | 0.55–0.64 M | 3.9–5.4 K | 28–31 |
| gpt-6-luna (default) | 0 of 2 | 2 of 2 | 0 | 65–75 s | 0.24–0.27 M | 0.2–0.4 K | 5 |
| gpt-6-luna#high | 0 of 2 | 2 of 2 | 0 | 125–150 s | 0.58–0.79 M | 4.7–4.9 K | 25–27 |
| gpt-6.1-sol (default) | 2 of 2 | 2 of 2 | 3, the same in both runs | 261–306 s | 1.47–1.53 M | 2.1–2.3 K | 49–60 |

- gpt-6.1-sol searched for `MutableSequence` in both runs and explained the
  defect: the bare type is mapped to the sequence schema while the
  parameterized one uses the list schema the new test expects. Its suggested
  fix is the upstream fix.
- Its three other confirmed findings: validation JSON Schemas take the
  serialization temporal format (fixed upstream later in pydantic #13711);
  chained length constraints in the experimental pipeline now overwrite each
  other (the PR dropped the extra length check); and JSON Schema generation
  ignores the core schemas that the PR allows as serialization schemas (still
  so upstream). None is a false positive; the last two are debatable in
  severity.
- gpt-6-luna#high also searched for `MutableSequence` in one run and received
  the defective line next to the parameterized one, then reported no defect.
  A runtime hint would have added exactly that evidence, so the hint was not
  built: the miss is a limit of the model, and a stronger model finds the
  defect with the general tools.
- The default variant reasons little for some models (gpt-6-luna: 193 and 445
  reasoning tokens per review); `#high` raised that tenfold without finding
  the defect.
- Verification does not find what the initial reviews miss: over 21 live runs,
  59 verifier sessions decided 616 candidates and added 1 new finding.

### Diff defect

Run 1 showed `test_list.py` with HEAD lines 297–298 missing. Hunks were built
from the first and the last line of each change block, so a block longer than
the context before and after it (9 lines by default) lost its middle, and a
repeated block that reached into a hunk was cut instead of folded. In PR #4's 32
edited files, 451 of 1,111 changed lines (41 %) were not shown; reviewers
partly compensated with whole-file reads. Every changed block is now shown
whole (long hunks are still cut at 60,000 characters with a pointer to
`azpr_read_file`), a repeat that reaches into a hunk is shown in it, and a test
checks on random inputs that every changed line appears in a hunk or a folded
repeat. The corrected diffs of PR #4 are 23 % larger; run 2 still used fewer
tokens because reviewers made fewer whole-file reads. Tool arguments sent as
`null` or blank text now count as not given.

## Live A/B: filing rules in the reviewer prompts (PR #3 and PR #4, review only)

2026-10-11, OpenCode 2.0.22, api-version 7.1, `parallelSessions` 8,
`azure.concurrency` 6, `outputLanguage` zh-TW, all three review roles on one
model, nothing posted. Baselines are the runs of the sections above (prompts
of commit 56bc5d7).

Cause found before the change: with gpt-6-luna, both roles read all 25 diffs of
PR #3's shard 2 (22 policy modules), but the risk reviewer filed 4 findings and
described five more defects in `report` "because they are outside this
review's focus", and the functional reviewer filed 6 and listed 16 in `report`.
Only `findings` reach verification, so 9 of 24 defects survived; the 15 → 9
step in verification was six functional/risk duplicates merged correctly.

Prompt variants:

- v1: every concrete defect is its own finding (no maximum, one per defect and
  location); a role's focus orders attention and is not a filter; `report`
  never describes a defect; COMPLETE requires following the reading leads;
  "plan reads in few rounds" replaced by "never skip a read to save a round";
  the first verification shard checks defects described only in prose.
- v2: v1 plus "one entry per root cause" (code that is wrong once and affects
  many files or records is one finding at that code; separately wrong modules
  are separate findings).
- v3: v2 with "plan reads in few rounds" restored and the tool prohibition
  that the runtime enforces anyway removed from the prompt.
- v4: v3 without "followed the leads it raised" in the COMPLETE definition of
  the initial roles.
- v5: v4 with the scope rule "every changed file has its own reviewer: follow
  your assigned files' leads wherever they go; a defect you reach in unchanged
  code is yours to file; other changed files are context only", and "in any
  area" replaced by "of any kind".
- final (this revision): v5 without the verifier's prose check (removed after
  review, see below). gpt-6-luna and gpt-5.6-terra ran v5, gpt-5.6-luna ran
  the final revision four times (the last three with the merge-target
  checks), gpt-6.1-sol last ran v3.

PR #3 (316 files, 24 policy defects and one configuration defect):

| Model | Prompts | Policy defects | Config defect | Candidates → confirmed | Duplicate confirmations | Review | Input tokens |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-6-luna | old | 9 of 24 | no | 15 → 9 | 0 | 250 s | 2.85 M |
| gpt-6-luna | v1 | 24 of 24 | no | 76 → 24 | 0 | 316 s | 3.90 M |
| gpt-6-luna | v2 | 24 of 24 | no | 60 → 25 | 0 | 286 s | 3.85 M |
| gpt-6-luna | v3 (2 runs) | 24 of 24 both | 1 of 2 | 65 → 25; 64 → 42 | 0; 17 | 271–296 s | 3.49–3.68 M |
| gpt-6-luna | v4 | 24 of 24 | no | 54 → 24 | 0 | 366 s | 3.94 M |
| gpt-6-luna | v5 | 24 of 24 | no | 56 → 24 | 0 | 321 s | 3.87 M |
| gpt-5.6-luna | old (2 runs) | 24 of 24 both | yes | 69–84 → 25 | 0 | 386–431 s | 5.46–5.53 M |
| gpt-5.6-luna | v1 | 24 of 24 | yes | 200 → 48 | 23 (the config defect once per region file) | 606 s | 7.73 M |
| gpt-5.6-luna | v2 | 24 of 24 | yes | 62 → 26 | 0 | 366 s | 6.30 M |
| gpt-5.6-luna | v3 | 24 of 24 | yes | 104 → 25 | 0 | 446 s | 7.43 M |
| gpt-5.6-luna | final (4 runs) | 22 of 24 (see below); then 24 of 24 three times | yes | 53 → 23; 58 → 26; 65 → 26; 59 → 25 | 0 | 351–406 s | 5.35–6.35 M |
| gpt-5.6-terra | old | 24 of 24 | no | 101 → 24 | 0 | 566 s | 4.59 M |
| gpt-5.6-terra | v2 | 24 of 24 | no | 126 → 24 | 0 | 581 s | 6.18 M |
| gpt-5.6-terra | v3 | 24 of 24 | no | 117 → 24 | 0 | 621 s | 4.92 M |
| gpt-5.6-terra | v5 | 24 of 24 | no | 76 → 24 | 0 | 496 s | 5.33 M |

PR #4 (35 files, two seeded regressions):

| Model | Prompts | In the diff | Outside the diff | Other confirmed | Review | Input tokens |
| --- | --- | --- | --- | --- | --- | --- |
| gpt-6-luna | old (4 runs) | 3 of 4 | 0 | 0 | 65–75 s | 0.22–0.29 M |
| gpt-6-luna | v1, v2 | 0 of 2 | 0 | 0 | 65–70 s | 0.42–0.57 M |
| gpt-6-luna | v3 (2 runs) | 2 of 2 | 0 | 0 | 80 s | 0.39–0.62 M |
| gpt-6-luna | v4 | 1 of 1 | 0 | 0 | 80 s | 0.33 M |
| gpt-5.6-luna | old (2 runs) | 2 of 2 | 0 | 0 | 130 s | 0.55–0.64 M |
| gpt-5.6-luna | v1 / v2 / v3 | 1 / 0 / 1 of 1 | 0 | 0 / 1 / 0 | 120–145 s | 0.76 / 0.92 / 0.86 M |
| gpt-5.6-terra | old (2 runs) | 2 of 2 | 0 | 0 | 180–196 s | 0.69–0.82 M |
| gpt-5.6-terra | v2, v3 (3 runs) | 3 of 3 | 0 | 0 | 170–185 s | 1.01–1.05 M |
| gpt-5.6-terra | v4 (2 runs) | 2 of 2 | 0 | 0 | 186–211 s | 0.96–1.04 M |
| gpt-5.6-terra | v5 (2 runs) | 2 of 2 | 0 | 0 | 180–181 s | 0.69–0.85 M |
| gpt-6.1-sol | old (2 runs) | 2 of 2 | 2 of 2 | 2 | 261–306 s | 1.47–1.53 M |
| gpt-6.1-sol | v2 / v3 | 1 / 1 of 1 | 1 / 1 of 1 | 3 / 5 | 406 / 351 s | 3.50 / 2.14 M |

- The filing rules are what helped. gpt-6-luna's functional reviewer on PR #3's
  shard 2 filed 22 findings in two model requests after the same 25 diff reads
  that had produced 6 findings and 16 sentences of prose; all five new-prompt
  runs of gpt-6-luna on PR #3 found 24 of 24.
- "One per defect and location" made gpt-5.6-luna file the configuration
  defect once per affected region file; "one per root cause" removed those 23
  duplicates and kept the defect at `configuration.py`.
- "Never skip a read to save a round" cost tokens without a measurable gain:
  gpt-6.1-sol 1.5 → 3.5 M on PR #4 (2.1 M after the revert), gpt-5.6-terra
  6.2 → 4.9 M on PR #3 after the revert. No variant made gpt-5.6-luna or
  gpt-6-luna find the regression outside the diff.
- The prose check by the first verification shard added one finding in
  fourteen runs (v5, gpt-6-luna: a pagination defect another candidate
  already covered; the same-file duplicate check merged it). Once reviewers
  file their defects, nothing is left in prose. It was removed after review:
  its work grows with the number of initial reports, not with the shard's
  candidates, and every overflow split of the first shard (labels `1/N`,
  `1/Na`, ...) repeats the same sweep, so an overflow during it would leave
  that shard's candidates UNREVIEWED, and a shard without candidates cannot
  split at all.
- gpt-5.6-terra had no filing problem with the old prompts (both roles filed
  all 22 defects of shard 2) and gains nothing measurable: 24 of 24 and the
  regression inside the diff with every prompt set, the configuration defect
  and the regression outside the diff with none. v3 cost it 7 % more input on
  PR #3 and about 35 % more on PR #4: the sessions assigned the test files
  read and reviewed the implementation of other shards ("in any area"). v4
  changed nothing for it; the scope rule of v5 brought PR #4 back to the old
  0.69–0.85 M and PR #3 candidates from 117 to 76 (verification shards 9 → 6,
  496 s), with input inside the run-to-run spread of the old prompts
  (4.6–5.3 M).
- For gpt-6-luna, "followed the leads it raised" was what made its PR #4
  sessions read more (0.39–0.62 M → 0.33 M without it); PR #3 stayed at
  24 of 24 in v4 and v5. Its PR #3 reviews cost about 35 % more than with the
  old prompts (3.9 M) because they now file 24 defects instead of 9 and
  verification runs in 4–5 shards instead of 1.
- Under the scope rule a defect reaches verification two or three times
  (gpt-6-luna v5: 16 policy files with 2 candidates, 8 with 3; gpt-5.6-luna
  final: exactly 2 for all 24) instead of four, so the verifier has fewer
  same-line duplicates to merge.
- gpt-5.6-luna's final-revision run lost two defects in verification, not in
  review: both roles filed `worker_capacity` and `write_permissions`, and the
  verifier of that shard answered in 2,132 characters, merging R-2001 and
  R-2002 into F-2001 and F-2002 while listing those two under `rejected` with
  the reason "the candidate itself is a valid issue; see the F-2001
  confirmation", which it never wrote. Every assigned ID had one decision
  with a valid status and a reason, so no correction turn ran. It occurred in
  1 of 181 verification shards across all live runs; the runtime now treats a
  merge into a finding the same answer rejected as a contract problem (repair
  turn for the pair, UNREVIEWED if unresolved); a follow-up review showed the
  same gap across shards (a crowded or overflow-split file can put the pair
  in two verifiers), so the combined decisions are settled the same way with
  a warning; a verifier-added finding that survives counts as a confirmed
  target there, since the duplicate check may merge into it. Three repeat
  runs with the checks in place confirmed 24 of 24 and the configuration
  defect with no merge correction needed (58 → 26, 65 → 26 and 59 → 25;
  351–406 s; 5.4–6.1 M; the last one with a duplicate check and no false
  warning). The third run also saw the first provider
  stream interruption in these runs: the host's continuation message after a
  turn that had made tool calls is not accepted as the authorized answer, the
  shard was retried in a new session (`workflow.stageRetries`) and completed.
- Cross-shard discovery did not move with any variant: the regression outside
  PR #4's diff was found by gpt-6.1-sol with the old prompts and with v2/v3
  (4 of 4, filed from the test shard) and by no other model in any run.

### Live publication with this revision (gpt-5.6-terra)

After the earlier 25 comments on PR #3 were deleted, `/pr-review` and
`/pr-comment --publish` ran once per PR with gpt-5.6-terra on all three roles.
PR #3: 24 of 24 policy defects confirmed (57 candidates, 461 s, 4.3 M input);
24 items published, all VERIFIED on read-back (one summary, 23 inline; the
low-severity finding appears in the summary index only); a second
`--publish` reported ALREADY_PRESENT for all 24. PR #4: the regression inside
the diff confirmed (195 s, 0.6 M); 2 items VERIFIED (summary and
`json_schema.py:874`), the second `--publish` ALREADY_PRESENT for both. No
skip relied on another finding. On 2026-10-17 the maintainer inspected these
comments in the Azure DevOps web UI (the summary and 23 inline comments on
PR #3, the summary and the inline comment on PR #4) and found no problems with
their rendering or anchors.
- Risk: those same-line duplicates must be merged by the verifier.
  gpt-5.6-luna and gpt-5.6-terra merged them in every run; gpt-6-luna did in
  three of four runs and in the fourth confirmed 17 duplicates on the same
  lines (two of five verification shards merged nothing). Publishing that
  review would post two to four identical comments per line. A deterministic
  runtime merge of candidates with the same path and lines is the proposed
  fix; it is not part of this revision.
- The regression inside PR #4's diff was missed by gpt-6-luna in three
  consecutive runs around the prompt change (one of them with the old
  prompts) and found in both v3 runs, although every session had read the
  defective lines and the test asserting the opposite: model variance, not a
  prompt effect.
- The configuration defect of PR #3: gpt-5.6-luna 4 of 4 new-prompt runs,
  gpt-6-luna 1 of 4, gpt-5.6-terra 0 of 2.

## Live runs: `/pr-quick` versus `/pr-review` (2026-10-18, review only)

OpenCode 2.0.32, every review role and `models.quick.reviewer` on
`openai/gpt-6-luna` (default variant), `parallelSessions` 8,
`azure.concurrency` 6, debug on. Both modes ran twice on each PR at the same
heads, alternating quick and review, review only; nothing was posted. Time is
from the command to its receipt; requests count model requests of the review
stages; input is uncached plus cached prompt tokens from the debug stage
records.

| PR | Mode | Time | Sessions | Requests | Input (uncached + cached) | Output | Findings |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PR #2, 1 file | quick | 45 s / 30 s | 1 / 1 | 5 / 4 | 32 K / 25 K (8 K uncached each) | 1.5 K / 1.0 K | 3 / 2 of the 3 known defects |
| PR #2 | review | 60 s / 60 s | 3 / 3 | 13 / 12 | 87 K / 82 K (41 K / 30 K) | 2.7 K / 3.0 K | 2 / 2 of the 3 |
| PR #4, 35 files | quick | 45 s / 40 s | 2 / 2 | 8 / 5 | 206 K / 114 K (70 K / 66 K) | 2.4 K / 1.8 K | seeded regression in the diff 1 of 2; outside the diff 0 of 2 |
| PR #4 | review | 70 s / 40 s | 5 / 5 | 15 / 11 | 268 K / 203 K (133 K / 125 K) | 4.4 K / 3.1 K | in the diff 1 of 2; outside 0 of 2 |
| PR #3, 316 files | quick | 115 s / 110 s | 13 / 13 | 60 / 42 | 1.79 M / 1.38 M (0.54 M / 0.56 M) | 23 K / 22 K | 24 of 24 policy defects both times; configuration defect 0 of 2 |
| PR #3 | review | 266 s / 230 s | 31 / 30 | 135 / 106 | 4.25 M / 3.38 M (1.25 M / 1.21 M) | 60 K / 50 K | 24 of 24 both times; configuration defect 1 of 2 |

- Cost: a quick review needed 36–50 % of the review's model requests and
  34–68 % of its input (42 % on the 316-file PR, 24–53 % of the uncached
  input). Time fell to 45–63 % on the 1-file and 316-file PRs; on PR #4 one
  review without candidates verified nothing and took 40 s, like the quick runs.
- Findings: no quick or review run reported a defect outside the known ones.
  Every quick finding passed the runtime's checks (no NEEDS_INFO, no correction
  turn); the location and read checks refused nothing in these runs. Severity
  agreed across all four PR #3 runs for 23 of the 24 policy files (one review
  rated `reservation_atomicity` high, the other runs medium).
- Duplicates across shards: on PR #3 the reviewer of the shard with eight
  policy tests followed them into the policy implementations (changed files of
  another shard) and filed the same defects there, so 7 and 8 of the 32 quick
  findings repeat another finding on the same lines. Restricting where a quick
  reviewer may file is not an option: the same path finds a defect whose test
  and code are in different shards (PR #4's seeded regression outside the
  diff). One review run also kept 13 same-line duplicates that its verifiers
  did not merge (38 confirmed findings for 25 defects); the other merged all
  of them. Single-shard PRs cannot produce cross-shard duplicates.
- Comment preview of a quick PR #4 review: the summary's disclosure line read
  "AI 審查，非人工審查或核准。審查方式：快速審查，未經獨立驗證。模型：" followed by
  the model ID, with the usual index and marker; the planner skipped the inline
  comment because thread 235 (the earlier publication) already covers the
  issue. Nothing was posted.
- Two runs per mode show how much both vary (the 1-file PR: 2 or 3 of 3; PR
  #4's seeded regression in the diff: 1 of 2 in each mode); they do not
  establish a quality difference.

After combining cross-shard duplicates in comment planning was added, two
more quick runs of PR #3 with a comment preview (nothing posted):

| Run | Review | Candidate pairs | Planning | Inline comments | Skipped |
| --- | --- | --- | --- | --- | --- |
| 1 | 160 s, 73 requests | 7 | 9 sessions, 12 requests (two correction turns on one page) | 1 | 31 |
| 2 | 120 s, 51 requests | 0 | 8 sessions, 9 requests | 2 | 30 |

- No combination was made, for two reasons outside the combination rules.
  PR #3 still carries the 24 comments published on 2026-10-11 (threads
  211–233, kept on purpose), and the planner skipped both members of every
  candidate pair because one of those threads already discusses the defect.
  In run 2 the reviewer of the shard with the policy tests located its eight
  findings on the line of a region file that enables each policy instead of
  the policy implementation, so they were in another file than their
  repeats and no candidate. The combination path is therefore covered by
  the offline and host fixtures only; a live check needs a multi-shard PR
  without earlier comments.
- Run 2's eight misplaced findings passed the runtime's checks (the file
  exists, the lines are in range, the session read it): the checks cannot
  tell that a location is the wrong place for a defect. The planner refused
  to anchor four of them on a region file, and the other four duplicate
  existing threads; in a summary index they would show the region file as
  their location. A verifier corrects such locations; a quick review does not.
- Run 1 reported one finding outside the known defects (a region route's
  fallback that differs from its destination), which is unverified. Its
  inline comment was refused after two correction turns because the planner
  quoted lines that are not in the file, so it would appear only in the
  summary index.

Two changes followed: the quick prompts now say to file a defect the
reviewer's files lead it to at that other changed file's defective lines (a
configuration entry, test or caller that only uses the code is evidence, not
the location), and the 24 earlier comments on PR #3 were deleted so that
existing threads no longer cover its defects. Three more quick runs with a
comment preview, nothing posted:

| Run | Review | Findings | Candidate pairs | Combined | Inline comments | Planning |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 130 s, 53 requests | 33: 24 of 24 policy defects and one unconfirmed region-fallback claim | 8 | 6 | 27 | 9 sessions, 10 requests, one correction turn |
| 2 | 120 s, 50 requests | 35: 24 of 24 | 9 | 9 | 25 | 9 sessions, 9 requests |
| 3 | 110 s, 63 requests | 32: 24 of 24 | 8 | 8 | 23 | 8 sessions, 9 requests, one correction turn |

- No finding sat on a line that only uses the defective code.
- 23 of 25 candidate pairs became one comment. In run 1 the planner kept two
  pairs apart, which the prompt allows when it is unsure, so those defects
  would each get two comments. The correction turns added a missing
  `mergeReason`. A combined comment keeps the usual layout and disclosure;
  the summary index lists its IDs in one row, and the counts follow the rows
  (run 3: 32 findings, 24 rows).
- Planning used one request per page of four findings, as without
  candidates: 8–9 sessions and 9–10 requests for 32–35 findings.
- The region-fallback claim (one of these three runs, and one run before) is
  not a planted defect, and neither review run reported it; it is
  unconfirmed.

## Live runs: three modes on main and the quick follow-up (2026-10-18, review only)

OpenCode 2.0.32, every role on `openai/gpt-6-luna`, `parallelSessions` 8,
debug on, nothing posted. Time is from the run's start to its end in the debug
records (without `/pr-check`); input is uncached plus cached prompt tokens.

Main at `33fb851` (the merged `/pr-quick`): quick and review twice per PR (the
first run of each followed by a comment preview), deep once.

| PR | Quick | Review | Deep |
| --- | --- | --- | --- |
| PR #2, 1 file | 34–36 s, 4 requests, 26–27 K input | 64–71 s, 12–13, 82–88 K | 68 s, 11, 77 K |
| PR #4, 35 files | 26–47 s, 4–7, 68–178 K | 60–62 s, 13, 203–212 K | 79 s, 18, 383 K |
| PR #3, 316 files | 119–151 s, 57–58, 2.07–2.18 M | 241–274 s, 127–147, 3.90–4.82 M | 245 s, 142, 4.44 M |

- Comment planning on PR #3: after quick 169 s, 10 sessions, 136 K input, 24
  inline comments (15 of them combined); after review 161 s, 8 sessions,
  162 K, 26 inline comments. On PR #2 and PR #4 existing threads already
  covered every finding (5–8 s).
- Planted defects: PR #3 policies quick 24 and 23, review 24 and 24, deep 24;
  its configuration defect quick 0 of 2, review 1 of 2, deep 0 of 1; PR #4's
  seeded regression in the diff quick 1 of 2, review 2 of 2, deep 1 of 1, the
  one outside the diff in no run.
- In the second PR #4 quick run the reviewer of the 25-file shard read the 25
  diffs in one request and answered PARTIAL in the next ("callers, related
  tests and function context not read") without a tool error, truncation or
  limit; the run reported incomplete coverage and no finding. In all recorded
  PR #4 initial sessions since 2026-10-11, those that answered after two
  requests found the seeded regression in 2 of 24, the others in 85 of 144. On
  PR #3, whose planted defects are visible in the diff, two-request sessions
  found all of theirs.

This revision adds the quick follow-up (a usable PARTIAL answer that names
unfinished work gets one more turn in the same session). The two AZPR comments
on PR #4 were deleted first (one described the seeded regression; earlier
quick runs had not read threads). Ten PR #4 and two PR #3 quick runs each: A
is this revision, B adds one sentence to `quick.md` ("If a check you need is
unfinished and the source it needs is readable with AZPR's tools, continue it
before you answer; if a limit remains, keep PARTIAL and state it in
coverage.gaps.").

| | PR #4 A | PR #4 B | PR #3 A | PR #3 B |
| --- | --- | --- | --- | --- |
| Time (mean) | 40 s | 45 s | 156 s | 116 s |
| Requests (mean) | 5.3 | 6.5 | 73 | 61 |
| Input (mean, uncached) | 124 K (55 K) | 170 K (64 K) | 2.22 M (0.62 M) | 2.27 M (0.58 M) |
| Sessions with at most two requests | 11 of 20 | 7 of 20 | 0 of 26 | 3 of 26 |
| Planted defects | regression 7 of 10 | 8 of 10 | policies 24, 22; configuration 0 of 2 | 24, 24; 0 of 2 |
| PARTIAL answers and follow-ups | 0 | 0 | 0 | 0 |

- No reviewer answered PARTIAL in these 24 runs, so the follow-up never ran
  live; its behaviour rests on the offline and exact-host tests.
- With B the reviewer of PR #4's first shard read past the diffs in every run
  (A: two runs answered after two requests), for 37% more input on PR #4 and
  about the same on PR #3, where B had more two-request sessions. One more
  regression hit in ten runs is within run-to-run variation (one A run on PR
  #3 spent 30 requests in one shard). B is not part of this revision.

## Live runs: skip causes and page-scoped planning input (2026-10-18, preview only)

Same setup. The AZPR comments on PR #2 and PR #4 were deleted first (PR #3 had
none), so every PR's planning writes real comments; nothing was posted. One
quick and one review run per PR with a comment preview, compared with the
preview runs on `33fb851` above (PR #2 and PR #4 skipped every finding there
because earlier threads covered them).

| PR #3 planning | `33fb851` quick | this revision quick | `33fb851` review | this revision review |
| --- | --- | --- | --- | --- |
| Payload per page (mean) | 27.8 K characters | 11.0 K | 27.8 K | 11.1 K |
| Input (uncached + cached) | 136 K (93 K + 43 K) | 67 K (44 K + 23 K) | 162 K (86 K + 76 K) | 80 K (38 K + 42 K) |
| Time | 169 s | 140 s | 161 s | 163 s |
| Sessions, requests, correction turns | 10, 12, 3 | 9, 9, 0 | 8, 13, 1 | 9, 11, 0 |
| Inline comments | 24 (15 combined, 15 candidate pairs) | 24 (10 combined, 10 pairs) | 26 of 30 findings | 33 of 34 |
| Skips | none | 1 `low-severity` | 2 low, 2 "no source passage" with the file in the page | 1 `low-severity` |

- The page-scoped lists halved planning input on the 316-file PR; time did not
  follow the input, since a page's time goes to writing its answer.
- Every planner skip named a valid cause and none needed a correction turn. No
  planner claimed missing source this time, so the cause check did not trigger
  live; the offline tests and the planning test cover it.
- Every candidate pair of the quick runs became one comment, as before.
- PR #2 now gets its three comments in either mode (18 s of planning); PR #4's
  review gets one, and its quick run had no finding to plan.

## Live runs: gpt-6.1-sol on the old and new revision (2026-10-18, preview only)

OpenCode 2.0.32, every role on `openai/gpt-6.1-sol` (default variant), the
same settings, no AZPR comments on the three PRs, nothing posted. Each PR ran
`/pr-quick`, `/pr-review` and `/pr-deep` once on `33fb851` (old) and once on
this revision (new), each followed by a comment preview; old and new were
installed alternately per PR. Cost is the API equivalent at OpenAI's Standard
prices (gpt-6.1-sol $2.00 input, $0.10 cached input, $10.00 output per million
tokens; gpt-6-luna $0.10, $0.01, $0.50; reasoning counted as output); the
ChatGPT sign-in the runs used reports no cost. Every reported finding outside
the planted defects was checked against the source at both commits.

| PR | Mode | Review time (old / new) | Review input | Review cost | Planning (old / new) | Findings |
| --- | --- | --- | --- | --- | --- | --- |
| PR #2 | quick / review / deep | 42 / 43 s, 99 / 100 s, 93 / 93 s | 25 K, 85 K, 87 K | $0.04, $0.13, $0.11–0.13 | 23–24 s, 6 K input | the 3 known defects in every run |
| PR #4 | quick | 132 / 155 s | 0.61 / 1.11 M | $0.41 / $0.52 | 45 s, 15–16 K | both seeded regressions in every run, plus 1–2 confirmed and 1 debatable defect |
| PR #4 | review | 260 / 310 s | 1.74 / 1.87 M | $1.09 / $1.11 | 50 / 54 s | both seeds, plus 3 confirmed and 1–2 debatable |
| PR #4 | deep | 270 / 332 s | 1.82 / 2.25 M | $1.12 / $1.21 | 48 / 57 s | both seeds, plus 1–3 confirmed and 1–2 debatable |
| PR #3 | quick | 191 / 198 s | 2.06 / 2.12 M | $1.75 / $1.79 | 219 / 218 s, 153 / 97 K | 24 of 24 policies (50 findings, planned as 24 comments); configuration 0 |
| PR #3 | review | 355 / 382 s | 4.22 / 4.51 M | $3.81 / $3.84 | 156 / 150 s, 76 / 47 K | 24 of 24 (24 findings); configuration 0 |
| PR #3 | deep | 390 / 371 s | 4.58 / 4.62 M | $4.05 / $3.91 | 154 / 153 s, 82 / 47 K | 24 of 24 (24 findings); configuration 0 |

- Accuracy: none of the 250 reported findings was false. On PR #4 the model
  also found five real regressions of the PR besides the seeds (chained
  pipeline constraints overwrite each other, a case transform exceeds
  max_length, nested serialization schemas disagree with the JSON schema, a
  PEP 585 generic alias skips `__get_pydantic_core_schema__`, a resolved `Self`
  keeps a stale origin) and two real but debatable changes (validation-mode
  schemas follow `ser_json_temporal`, model ser schemas use the prebuilt
  serializer). No verifier rejected a planted or known defect. gpt-6-luna on
  the same day never found PR #4's second seed, reported two false PR #3
  findings on test files (in review and deep) and had one review reject a
  known PR #2 defect.
- Cost and time: each version's nine runs cost about $13.4 with planning
  (luna: under $0.6), a PR #3 review about $3.8 (luna $0.17–0.19). The input
  volume was close to luna's; time was 1.3–1.6 times luna's on PR #2 and PR #3
  and 3–5 times on PR #4, where the model read more (13–41 requests against
  4–18).
- Old against new: the review stages did not differ beyond run-to-run
  variation and no PARTIAL answer occurred, so no follow-up ran. Planning input
  fell by 37–43 % on PR #3 (planning time unchanged), every skip of the new
  revision named a cause (`low-severity`) and none needed a correction turn.

## Live runs: planning two pages at a time (2026-10-19, preview only)

OpenCode 2.0.32, every role on `openai/gpt-6-luna`, nothing posted. Three
saved reviews were planned again with `/pr-comment <review-id>`, which gives
every run the same findings, report and source: two of PR #3 (a quick review
with 35 findings and a review with 34, nine pages each) and one of PR #4 (a
review with 7 findings, two pages). `03fcf8a` (pages one at a time, with
`priorPages`) planned each once; this revision planned each once with
`workflow.parallelSessions` 1 (one page at a time, no `priorPages`) and twice
with the usual 8 (two pages at a time).

| Planning time | `03fcf8a` | this revision, one at a time | this revision, two at a time |
| --- | --- | --- | --- |
| PR #3 quick, 9 pages | 141 s (140 s on 2026-10-18) | 157 s | 76 s, 71 s |
| PR #3 review, 9 pages | 175 s (163 s on 2026-10-18) | 161 s | 90 s, 86 s |
| PR #4 review, 2 pages | 48 s | 47 s | 28 s, 27 s |

- Two pages at a time halved planning on the nine-page plans and cut the
  two-page plan by 42 %. Every two-lane run had two planner sessions in flight
  and never more; with `parallelSessions` 1 the pages ran one at a time, and
  removing `priorPages` alone did not change the time.
- Every two-lane run finished pages out of order (page 2 before page 1, page 4
  before page 3, page 8 before page 7). Rebuilding each plan offline from its
  pages in page order reproduced the saved plan exactly (every finding's
  marker, the comment texts and the summary) for all 14 plans compared,
  including the earlier ones.
- Every finding got the same decision (comment or skip, with the same cause)
  in all plans of a review. Anchor lines agreed on 34 of 34 PR #3 quick
  comments in every pair of plans and on 31–33 of 33 review comments; on PR #4
  the planner chose different lines for 1–5 of 7 comments between any two
  plans, including the two two-lane runs (4 of 7 equal), so this is the
  planner's own variation. The quick plans combined the same 10 candidate
  pairs in the two runs of `03fcf8a` and both two-lane runs; the one-lane run
  combined 6: it left apart the two pairs of page 4 and those of page 1, whose
  input carries nothing from other pages in either version.
- The first page wrote the summary note in every plan; no other page wrote one,
  so the runtime never had to drop one. One correction turn occurred, in the
  one-lane quick run (a page left a finding unaccounted).
- Input and output stayed at 63–80 K and 6–8 K tokens per PR #3 plan. The
  cached share of the input rose from 29–34 % in the first runs to 84–100 % in
  the two-lane runs because the same pages had just been planned, not because
  of the lanes.
- End to end on this revision, a new `/pr-quick` of PR #3 was COMPLETE in
  255 s and its preview planned 8 pages in 62 s (24 inline comments, 6 of them
  combined pairs); a new `/pr-review` was COMPLETE in 223 s and its preview
  planned 8 pages in 80 s (29 inline comments; one correction turn for a skip
  that relied on another finding, after which the planner commented on it).
  Both finished pages out of order and rebuilt exactly. On 2026-10-18 the same
  PR's previews had planned 9 pages in 140 s (quick) and 163 s (review).

## Deep versus review (2026-10-19)

No new runs: this compares the 2026-10-18 runs above. Until this revision a
deep agent's system prompt was the review agent's plus `deep.md` (854
characters, the same text for all four roles) asking for more scrutiny; most of
it restated `common.md`, `functional.md`, `risk.md` and `final.md`. Stages,
inputs, tools, shards and correction turns were already the same. gpt-6-luna
ran `/pr-review` five times per PR (twice on the `/pr-quick` branch, twice on
`33fb851`, once on the following revision) and `/pr-deep` once on `33fb851`;
gpt-6.1-sol ran each twice.

| PR | gpt-6-luna review | gpt-6-luna deep | gpt-6.1-sol review | gpt-6.1-sol deep |
| --- | --- | --- | --- | --- |
| PR #2, 1 file | 57–75 s, 82–93 K input; the 3 known defects in 2 runs, 2 of them in 3 (one rejected by the verifier) | 68 s, 77 K; all 3 | 99–100 s, 85–86 K; all 3 | 93 s, 87–88 K; all 3 |
| PR #4, 35 files | 37–68 s, 203–278 K; seeded regression in the diff 4 of 5, outside the diff 0 of 5 | 79 s, 383 K; in the diff only | 260–310 s, 1.74–1.87 M; both, plus 3 other real regressions in each run | 270–332 s, 1.82–2.25 M; both, plus 1 and 3 |
| PR #3, 316 files | 226–289 s, 3.38–4.82 M; policies 24 of 24, configuration 2 of 5, one false finding in five runs | 245 s, 4.44 M; 24 of 24, no configuration, one false finding | 355–382 s, 4.22–4.51 M; 24 of 24 | 371–390 s, 4.58–4.62 M; 24 of 24 |

- The deep text changed what gpt-6-luna read on PR #4, not what it found: the
  review's functional and risk sessions read the 35 diffs with 0–5 whole files
  and 0–3 searches, while deep's functional reviewer searched 10 times and its
  risk reviewer read 7 files and searched 8 times (8 requests against 4–5).
  That cost 38–89 % more input, and the regression outside the diff stayed
  missed. On PR #2 and PR #3 deep stayed within the review's run-to-run range.
- gpt-6.1-sol already reads past the diffs in a review, and deep made no
  difference beyond run-to-run variation (on PR #3 about 5 % more input).
- What changed results was the model: on 2026-10-18 gpt-6.1-sol found both
  seeded regressions in all six of its runs (quick, review and deep), while
  gpt-6-luna never found the one outside the diff, nor did it with high
  reasoning effort earlier (see the model runs above).

This revision drops `deep.md`: `/pr-deep` runs exactly the review's system
prompts with the models of `models.deep`, so the gpt-6.1-sol review runs above
describe a deep review with that model. Since the models are the only
difference, `models.deep` is for stronger models than `models.review`; with the
same models `/pr-deep` repeats `/pr-review`.

Live check of this revision (2026-10-19, `models.deep` on gpt-6.1-sol, review
and quick on gpt-6-luna, previews only): `/pr-check` was READY and listed the
deep models as checked; every deep stage's system prompt was the review
prompt byte for byte.

| PR | Review | Input (cached) | API cost | Findings | Preview |
| --- | --- | --- | --- | --- | --- |
| PR #2, 1 file | COMPLETE, 86 s, 12 requests | 86 K (58 %) | $0.12 | the 3 known defects | 3 inline comments, 22 s |
| PR #4, 35 files | COMPLETE, 351 s, 41 requests | 2.29 M (83 %) | $1.22 | both seeded regressions, two findings on another real one (chained pipeline constraints) and two debatable ones; none false | 1 inline comment; 5 findings skipped because threads of an earlier publication covered them, 21 s |

No stage was retried, failed, stopped idle or hit a tool error; one PR #4
reviewer answer repeated a JSON key and was fixed in its correction turn.

## Live runs: the three modes after the deep change (2026-10-19, preview only)

Two batches on OpenCode 2.0.32 with `workflow.parallelSessions` 8 and
`azure.concurrency` 6, each review followed by a comment preview; nothing was
posted. `d7cd0ac` ran `/pr-quick` and `/pr-review` with every role on
`openai/gpt-6-luna`; `e673889` ran all three modes, `/pr-deep` with
`openai/gpt-6.1-sol` in `models.deep`. Later revisions changed only how the PAT
is read. The `e673889` batch:

| PR | Mode (model) | Review | Sessions / requests | Input (cached) | API cost | Findings | Preview (inline) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PR #2, 1 file | quick (luna) | COMPLETE, 37 s | 1 / 5 | 32 K (70 %) | < $0.01 | the 3 known defects | 18 s (3) |
| | review (luna) | COMPLETE, 84 s | 3 / 15, 2 corrections | 115 K (66 %) | $0.01 | 2 of the 3; the verifier rejected the partial reservation with a reason that confirms it | 22 s (3) |
| | deep (sol) | COMPLETE, 100 s | 3 / 12 | 86 K (64 %) | $0.11 | the 3 known defects | 22 s (3) |
| PR #4, 35 files | quick (luna) | COMPLETE, 47 s | 2 / 9 | 240 K (70 %) | $0.01 | the seeded regression in the diff only | 10 s (1) |
| | review (luna) | COMPLETE, 58 s | 5 / 14 | 342 K (64 %) | $0.02 | no candidate for either seeded regression | 3 s (0) |
| | deep (sol) | COMPLETE, 249 s | 5 / 36 | 1.61 M (78 %) | $1.07 | both seeded regressions, 2 other real ones, 1 debatable, none false | 32 s (5) |
| PR #3, 316 files | quick (luna) | COMPLETE, 107 s | 13 / 53 | 1.91 M (67 %) | $0.09 | policies 24 of 24, not the configuration defect, nothing else | 56 s (25) |
| | review (luna) | COMPLETE, 239 s | 31 / 143 | 4.60 M (71 %) | $0.19 | 24 of 24 (one rejected candidate was covered by another), not the configuration defect, nothing else | 51 s (23; 1 low skipped) |
| | deep (sol) | COMPLETE, 394 s | 32 / 145 | 4.51 M (70 %) | $3.80 | 24 of 24, not the configuration defect, nothing else | 75 s (24) |

- Execution: the 18 runs of this batch (nine reviews, nine previews) had no
  AZPR retry, failed stage, inactivity stop, PARTIAL answer (so no quick
  follow-up), tool error or timeout, blocked native tool, Azure DevOps retry or
  warning, and every session was confirmed stopped. The only correction turns
  were two for the PR #2 luna verifier: it merged a duplicate into a finding it
  had rejected, then confirmed that finding without its fields. When the eight
  gpt-6.1-sol functional shards of PR #3 started together, OpenCode resent each
  first request once after about 2 s; no stage needed a second attempt.
- All nine plans rebuilt exactly from their pages in page order; four had
  finished pages out of order.
- The `d7cd0ac` batch (12 runs) was as clean, without a correction turn. PR #2
  had the 3 known defects and PR #3 24 of 24 in both modes. On PR #4 quick
  found the seeded regression in the diff; in the review the risk reviewer
  found it too, but the verifier rejected it with a reason ending "so the
  candidate's claim does in fact hold". PR #3's 8–9 planning pages took
  71–72 s (140–175 s one page at a time on 2026-10-18).
- The `e673889` batch took 12.2 minutes and $0.33 API-equivalent for the six
  luna runs (reviews and previews), and 14.5 minutes and $5.19 for the three
  sol runs, $0.20 of it planning.
- Prompt cache: the 316-file PR read 67–71 % of its input from the cache in
  all three modes (11–21 % on OpenCode 2.0.22).

## Verifier decisions on known defects (debug records, 2026-10-10 to 2026-10-19)

The saved results and debug records of the 108 review and deep reviews of the
three test PRs, earlier revisions included, were checked offline: for every
functional or risk candidate that matches a known defect, the verifier's
decision, and whether the defect was still among the publishable findings
afterwards.

| Verifier | Reviews | Known defects among the candidates | Lost at verification |
| --- | --- | --- | --- |
| gpt-6-luna | 48 | 423 | 3, in 3 reviews |
| gpt-6.1-sol | 21 | 158 | none |
| gpt-5.6-luna | 22 | 373 | 2, in 1 review |
| gpt-5.6-terra | 15 | 135 | 5, in 5 reviews |

- gpt-6-luna lost PR #2's partial reservation in 2 of 14 reviews and PR #4's
  regression in the diff in 1 of 18, and none of 371 on PR #3. In two of the
  three the rejection's own reason establishes the defect ("so the candidate's
  claim does in fact hold"; "contradicts the README's contract that a rejected
  batch leaves stock and history unchanged"): the answer filed a defect it had
  checked under `rejected`. In the third the verifier described the base's
  validate-then-deduct order as the head's. All three came from the first
  answer, not from a correction turn. Two reviews with gpt-6-luna#high lost
  none.
- gpt-5.6-luna lost two policies in one review: it rejected two candidates as
  "a valid issue; see the confirmed item with the same root cause" and merged
  their duplicates into them. A merge into a rejected finding now gets a
  correction turn.
- gpt-5.6-terra rejected the configuration defect in all five reviews whose
  reviewers found it, each time because no code reads the routing settings the
  change drops, so no failure is reachable: a stricter bar for evidence, not a
  contradiction.

### A stronger verifier behind gpt-6-luna reviewers (2026-10-22, review only)

OpenCode 2.0.32 with this revision; `models.deep` held gpt-6-luna functional
and risk reviewers and a gpt-6.1-sol verifier, so `/pr-deep` ran the review
with only the verifier changed, alternating with `/pr-review` on gpt-6-luna.
All 28 reviews were COMPLETE; nothing was posted.

| PR | Verifier | Reviews | Review | API cost per review (verifier) | Known defects kept | Correction turns |
| --- | --- | --- | --- | --- | --- | --- |
| PR #2, 1 file | gpt-6-luna | 8 | 58–82 s | $0.006 ($0.002) | all 3 in 7 runs; in the 8th no reviewer proposed the partial reservation | 1 |
| | gpt-6.1-sol | 8 | 75–88 s | $0.049 ($0.046) | all 3 in all 8 | none |
| PR #4, 35 files | gpt-6-luna | 4 | 41–69 s | $0.016 ($0.002) | the regression in the diff in 2 | none |
| | gpt-6.1-sol | 4 | 39–95 s | $0.065 ($0.050) | the regression in the diff in 3 | none |
| PR #3, 316 files | gpt-6-luna | 2 | 245–300 s | $0.19 ($0.02) | policies 24 of 24 | 3 |
| | gpt-6.1-sol | 2 | 266–335 s | $0.66 ($0.41) | policies 24 of 24 | none |

- Neither verifier lost a known defect this time. The gpt-6-luna verifier once
  more rejected PR #2's partial reservation with a reason saying that it should
  not be rejected; a duplicate candidate that it confirmed kept the defect. The
  gpt-6.1-sol verifier rejected no known defect; on PR #3 it rightly rejected a
  luna candidate claiming that schema-1 routes lose their retry fields.
- The PR #4 difference came from the reviewers: in the other runs no candidate
  named the regression in the diff. Neither combination found the one outside
  the diff.
- The gpt-6.1-sol verifier cost 8, 4 and 3.4 times the luna review on the
  three PRs and added 9–29 s; a gpt-6.1-sol deep review costs $0.11, $1.07 and
  $3.80 there.

With the debug records above, the gpt-6-luna verifier lost 3 known defects in
62 reviews and the gpt-6.1-sol verifier none in 35. A stronger model in
`models.review.verifier` keeps more of what the reviewers find at a few times
the luna cost; it does not change what they find.

## Live publication with this revision (2026-10-22)

OpenCode 2.0.32 with this revision, gpt-6-luna for review and quick.

- PR #3, 316 files: `/pr-review` was COMPLETE in 271 s (policies 24 of 24;
  66 candidates, 24 publishable; $0.18 API-equivalent). `/pr-comment
  --publish` planned 6 pages in 67 s without a correction turn and posted the
  summary and 23 inline comments, all VERIFIED; the one low finding went to
  the summary index. No skip relied on another finding (the correction turn
  for one was seen live in a preview on 2026-10-19). A second publish found
  all 24 ALREADY_PRESENT.
- Deleting three of those inline comments in Azure DevOps left their threads
  listed, flagged deleted, with the comments flagged deleted and without
  content. The next publish was POSTED with 21 ALREADY_PRESENT and 3 DELETED,
  using four GET requests and no write.
- PR #2, 1 file: a `/pr-quick` (35 s) planned exactly the four items that AZPR
  had posted there on 2026-10-11 and that were later deleted by hand; on
  2026-10-21 publishing them had given four UNVERIFIED items and FAILED. This
  revision reported four DELETED items, the receipt POSTED, with four GET
  requests and no write. With that PR's publication record moved aside, the
  same quick review then posted its summary and three inline comments, all
  VERIFIED and each naming the quick method in its disclosure line; a second
  publish found all four ALREADY_PRESENT.
- PR #4: two quick reviews (25 and 34 s) reported no finding, so nothing was
  posted there.

## Reviewer rounds and session cleanup (debug records, offline tests)

A stability review proposed batch parameters for `azpr_read_diff` and
`azpr_read_file`, because one gpt-6-luna session under the earlier prompts had
made 28 model requests with about one tool call each. The debug records of all
133 live runs above show that this was an outlier: reviewers already batch by
making several tool calls in one response. With the final prompts:

| Model | Sessions | Model requests per session (most) | Tool calls per round |
| --- | ---: | ---: | ---: |
| gpt-5.6-luna | 123 | 5.4 (10) | 10.5 |
| gpt-5.6-terra | 78 | 4.4 (6) | 12.2 |
| gpt-6-luna | 30 | 4.4 (9) | 9.3 |

The first round reads every assigned diff at once (25 in a full shard); later
rounds follow leads that depend on what was read. gpt-6-luna makes 29 of its 71
later rounds with a single call, so a batch parameter could save it about one
request per session at most. Batch parameters were not added. The comment
planner's forced final answer (tools removed and an instruction added after 12
requests) never triggered in 21 live planning sessions (18 needed one request,
the most was 9), so its effect on prompt caching was left as is. Only 1 of
those 21 sessions returned CONTINUE (an early revision that made the planner
read the PR threads; a second session finished the page). A page now gets at
most three continuation sessions, so a planner that keeps reading without
finishing cannot open sessions without end; an offline test shows the fourth
session ending the page while the next page is planned as usual. Cache reads
stay at 11–21 % of input in these runs; see the roadmap.

Reviewer sessions of an evicted review or an unfinished run are now deleted
eight at a time, each deletion still limited to five seconds. A host that
stalls on deletion delays the receipt by one limit per eight sessions instead
of one per session: about 20 s instead of 2.5 minutes for the 30 sessions of a
PR #3 review. An offline test uses a host that never confirms a deletion.

## Host retries and stage inactivity (OpenCode 2.0.22, debug records)

A stability review asked whether OpenCode's own retry of a failed provider
request is refused by AZPR's `model.request` hook, which accepts a primary
request only after an authorized `context` hook, and noted that a stage could
wait without limit. Checked on 2026-10-14 in the OpenCode 2.0.22 binary, the
debug records of the live runs above and the exact-host fixture:

| Question | Observed |
| --- | --- |
| How OpenCode retries | `SessionRunner.runStep` handles a retry before any output, a continuation after partial output and a WebSocket recovery the same way: it waits, then prepares the request again, and `SessionModelRequest.prepare` triggers `context` and then `model.request`. A resend therefore always follows an authorized context. Backoff starts at 2 s and is capped at 10 s, at most 10 retries; `Retry-After` of rate-limit and provider-internal errors is honoured up to 15 minutes; transport timeouts are retried at most 3 times. |
| Host retries in live runs | 1,101 stage records of 71 live runs (2026-10-10 to 10-14): 10 stages saw a host retry (attempt 2, allowed by the `retry` hook). In each, the authorized primary requests equalled the observed ones and none was rejected; 9 completed and 1 failed for an unrelated reason (a continuation after a turn with tool calls, which is refused by design and retried in a new session). The only rejected requests, in 3 stages, were compaction requests. The stability review had counted no host retry. |
| How long OpenCode waits for a provider | An HTTP (SSE) response is aborted after 5 minutes without headers or data (`headerTimeout` and `chunkTimeout` default to 300,000 ms). OpenCode's OpenAI integration uses the WebSocket session transport by default, whose wait for data defaults to 30 minutes, and a timed-out read can be retried. |
| Normal quiet time | In the 1,097 live stages that ended normally, the longest stretch without a prompt admission, model request, tool start or end or host retry was 151 s, while a final answer was written; the 99th percentile was 120 s and the median 23 s. These stretches include answers being streamed, which count as activity too (next row), so the quiet time the watchdog sees is shorter. The 4 other stages are the 2026-10-10 run in which native `grep` calls waited for an approval for 1,688–1,813 s (such requests are refused at once since). |
| What a plugin sees while a model streams | A probe plugin on OpenCode 2.0.22, while a fixture provider streamed one chunk per second: the projected session context kept the answer text empty until the step ended and `session.get` did not change, but `event.subscribe()` delivered one `session.text.delta` event per chunk, carrying the session ID. The feed also has reasoning and tool-input deltas, tool progress and step events, and `return()` on its iterator ends the subscription at once. An external review of this revision showed why it matters: before streamed output counted as activity, an answer streaming one chunk per second through a 60 s window was stopped at 60.9 s, 0.9 s after its last chunk. AZPR now follows these events while a stage is watched. |
| Reviews without candidates | 3 of 71 runs (PR #4, gpt-6-luna) produced no candidate finding. Their verifier sessions took 6–14 s with 1–3 requests and added no finding, but they condensed the four initial reports into the report's checks and limitations; one checked and relayed a narrowed test assertion, the same advice that comment planning turned into the published PR #4 summary. Without the verifier that section would be empty or four unedited reports, so it still runs. No PR without changed files occurred; such a PR now stops before any session. |

So host retries needed no change. The watchdog's default of 600 s is four
times the longest quiet stretch observed; a stopped stage is retried like a
transient failure, and its error names the last activity.

## The archive as it stood before 2026-12-13

The sections from here on were archived by 2026-10-24, and this was the
page's opening then:

The target environment is `@opencode/cli@2.0.22`, official
`@azure-devops/mcp@2.9.0`, and Ubuntu 22.04. This is a V2-only repository.
Validate the installed package, actual binary, MCP process, resolved dependencies,
permissions, and model services separately; a package label or passing mock suite
is not a live compatibility certificate.

The initial rewrite was tested on Ubuntu 20.04. On 2026-10-04, installer
regressions and installed-package host fixtures also passed on Ubuntu 22.04.5
with Node.js 22.23.3 and OpenCode 2.0.22. No live Azure/model review or PR publication
is implied by the source audit or offline checks. Record any later host smoke
result with its exact scope instead of promoting it to full service acceptance.

## Open items as of 2026-10-23 (archived 2026-10-24)

Until 2026-10-24 the current validation page listed the following items under
"Not yet validated". It now keeps a shorter list of known limitations for
users; the items are preserved here as written.

- Automatic publication from the setting (`afterReview: publish`) with a
  real model: the live publications above used the `--publish` flag, which
  differs only in where the step comes from. The item checks did not trigger
  in any live run, since real comment text had none of the held constructs;
  they were validated with the fixture services and the saved live previews
  only. A quick review's automatic publication has not run live. The
  repeated-summary rule did trigger live (above).
- Azure DevOps's own rendering and sanitizing of comments was not tested
  against the content checks of automatic publication: the fuzzing rendered
  with commonmark.js and markdown-it and read the HTML with parse5.
- A defect whose evidence spans a test and unchanged code in different shards
  is found by gpt-6.1-sol (2 of 2 runs on PR #4) and missed by gpt-5.6-luna and
  gpt-6-luna; other PRs are not yet measured.
- Azure DevOps Server, and repository files that are not UTF-8 text.
- `azure.caFile` with a real proxy: the corporate network above ran with
  `verifyTls: false`; whether its proxy inspects TLS, and trusting its root CA
  instead, were not checked. `azure.caFile` was validated with the fixture
  proxy and CA above only. Proxies that require NTLM or Kerberos are not
  supported directly.
- The stage inactivity watchdog with a real provider: no live stall has
  occurred since it was added. It was validated with the fixture provider's
  stalled HTTP stream; a stalled OpenAI WebSocket stream was not produced on
  purpose.
- Streamed reasoning from a real reasoning model: the fixture streams answer
  text only. A model that thinks without streaming anything looks silent to
  the watchdog for that time.
- Planning more than two pages at a time (not measured), and `/pr-stop` while
  pages are planned side by side with a real provider (only the fixtures and
  offline tests cancel running pages).
- `/pr-quick` beyond these runs on three test PRs with one model: its
  false-positive rate and misses on other PRs and models, a published quick
  review of a multi-shard PR (only the 1-file PR's was posted), and combining
  duplicates on a real multi-shard PR other than the test PR.

## Previous current validation — stability revision fd604a8 (archived 2026-10-10)

This section is the validation page as it stood before AZPR replaced the Azure DevOps MCP server with its own REST client. It describes the MCP-based runtime calls and is kept unchanged below.

This page records what the current revision (branch `stability-hardening`) was
tested with. Host integration, provider admission, source fidelity, model
quality and publication are separate claims; a passing fixture establishes only
the first. Earlier revisions and their live acceptance runs are preserved in
[validation history](VALIDATION_HISTORY.md).

### Environment

Ubuntu 22.04.5 LTS (WSL2, kernel 6.18), Node 22.23.3, OpenCode CLI 2.0.22.
Date: 2026-10-10.

### Offline tests

`npm run check` and `npm test` pass: 225 tests across settings, host helpers,
session transport, the MCP queue, the Azure client and snapshot, output
acceptance and correction prompts, comment validation and markers, planning and
publication, review sharding, persistence, rendering, installation and the
runtime integration (fake host plus fake Azure DevOps MCP).

### Exact-host fixtures

`tests/host-v2-smoke.mjs` (fresh install and `--replace`) runs the real OpenCode
2.0.22 binary with a loopback fake model provider and a stdio fake Azure DevOps
MCP with persistent thread state. Both passed:

| Scenario | Observed |
| --- | --- |
| `/pr-check` | READY with zero model requests; runtime MCP calls only. |
| `/pr-review` | COMPLETE; the verifier missed one decision and was corrected by one repair turn in the same session; `shell` and `execute` were absent from every private model request; the runtime read the snapshot and rechecked versions; PROGRESS notices reached the conversation; the review was persisted. |
| `/pr-comment` | PREVIEW, then `--publish` POSTED one summary and one inline comment with markers and file context. |
| Restart | After restarting the host, `/pr-comment --publish` returned POSTED with ALREADY_PRESENT, no new writes and no model request. |
| `/pr-stop` | A review hanging at the provider was CANCELLED. |
| Private sessions | Generate and compaction on a private session sent no provider request; ordinary generation still worked. |
| TUI | New and existing TUI sessions kept their origin and cancelled from the same TUI. |

`tests/host-v2-comment-scale.mjs` passed on the same host:

| Property | Observed |
| --- | --- |
| Changed files | 120, reviewed in 5 shards of 24 per role |
| Context overflow | One functional shard reported a nearly full context; the host attempted compaction, AZPR refused it, and the shard was split into `1/5a` and `1/5b`, both COMPLETE |
| Functional coverage | All 120 files exactly once across the remaining shards |
| Verification | 30 findings in 2 verification sessions |
| Planning | 8 pages of at most four findings |
| Publication | 21 threads (20 inline, 1 summary; 10 low findings in the summary); a second publish wrote nothing |
| Largest provider request | 25,993 characters |

### Live runs (Azure DevOps, real model)

Test PR 2 of the maintainer's Azure DevOps test project (one changed file),
`openai/gpt-5.6-luna` for all three roles, `zh-TW`, through the user's OpenCode
service with the installed package.

| Run | `/pr-check` | `/pr-review` | `/pr-comment --publish` | Second publish |
| --- | --- | --- | --- | --- |
| 1 (commit 5f23776) | NOT_READY: MCP thread read failed with an empty error | COMPLETE, 186 s; a provider transport error interrupted the verifier, which restarted its answer and needed one correction turn | POSTED 4 items, 125 s; planning took 17 model requests | INCOMPLETE: thread read failed before any write; no duplicates |
| 2 (fixes for run 1) | READY, 5 s | COMPLETE, 75 s | POSTED 4 items, 25 s; planning took 1 request and no tools | POSTED, all 4 ALREADY_PRESENT |

Both runs confirmed the same three seeded defects; inline comments landed on the
expected HEAD lines (24, 29, 37) and were read back independently through the
REST API. Run 2 used about 80,000 input tokens against 241,000 in run 1.

### Not yet validated

- Large PRs on real Azure DevOps: PR #3 (316 files) is untested. Through MCP
  2.9.0 the runtime would see only the first 100 changed files.
- Real-model behavior of correction turns, shard sizes and verifier sharding is
  unmeasured; defaults may need tuning from live evidence.
- Rendered comments and anchors in the Azure DevOps UI were not inspected.

## Previous current validation — revision c450fdd (archived 2026-10-10)

This section is the validation page as it stood before the stability revision. It describes the earlier architecture (model-echoed snapshots, model-driven publication, process-memory retention, no correction turns) and is kept unchanged below.

This page describes the current validation process and the latest recorded
runtime evidence. The target is `@opencode/cli@2.0.22`, official
`@azure-devops/mcp@2.9.0`, and Ubuntu 22.04. Validate host integration, provider
admission, source fidelity, model quality and publication separately.

Earlier counts, retired features, intermediate failures and revision-specific
pending status are preserved in [validation history](VALIDATION_HISTORY.md).
They do not override the current behavior documented in [README](../README.md).
Private raw artifacts, credentials and personal settings stay outside Git.

### Latest validation: background commands and large PR recovery — 2026-10-10

Native commands now acknowledge STARTED promptly and retain workflow ownership
in the plugin until completion, cancellation or unload. Private MCP execution is
serialized without a total call/file budget. Native tools keep host scheduling;
execution exceptions and bounded interruption release abandoned slots. Publisher
failures and native denials revoke the remaining publication grants immediately.

Syntax checks and 480 offline tests passed. Exact OpenCode 2.0.22 fresh and
replacement fixtures passed, including original/other-project permissions,
missing after hooks, a failed MCP read followed by a successful read, publication
failure lockout, cancellation, and restart behavior. Actual PTY/TUI probes passed
for new and existing conversations. A new conversation remained selected for
320 seconds and successfully submitted `/pr-stop` from that same TUI, crossing
the earlier observed approximately 315-second command-disconnect point.

The actual-host scale fixture completed normal and deep review plus
`pr-comment --publish`, each with:

| Observed fixture property | Result |
| --- | --- |
| Retained source characters (UTF-16) | 5,507,869, including individual 3,307,749 and 2,200,000 character responses |
| Changed paths / inline comments | 6,001 / 70, plus one complete general summary |
| Retained distinct report advice | All 400 fixture entries |
| Comment sessions | 45 across planning, checkpoints, publication checks and publishing |
| Largest admitted work payload | 17,621 characters |
| Largest full comment provider request | 64,387 characters, including instructions, tools and accumulated messages |
| Saved source and outgoing text | Exact bytes and every saved comment matched |
| Compaction/rejected private requests | None during either successful comment workflow |

The fixture risk model has a synthetic 400,000-token context limit. Its functional
and verifier models use synthetic 4,000,000-token limits to create large completed
review evidence independently of comment transport. These tests do not measure
real tokenization, reasoning quality, recommendation completeness or Azure limits.

A shortened final snapshot echo now retains the admitted inventory only when
its identity/versions match and every returned path belongs to that inventory.
The original echo and warning remain available. Tests reject unknown paths,
changed identities/versions and malformed snapshots; restoring the inventory
cannot repair evidence, missing decisions or freshness. An earlier live output
was replayed without a model: 31 echoed paths plus two retained admitted paths
passed the original remaining evidence/version checks without changing raw text.
This repair does not claim the omitted paths were reviewed.

Controlled live acceptance on a 316-file PR passed on cycle nine within the
user-authorized ten-cycle limit, using unchanged `openai/gpt-5.6-luna` selections
and `zh-TW`. Existing test comments were cleared before publication. Independent
Azure readback confirmed 23 inline comments and one general summary, including
exact saved text, unique markers, coordinates, immutable HEAD anchors and unchanged
PR versions. The low-severity finding remained in the summary. All 24 seeded
policy defects were confirmed; independent operator execution reproduced their
BASE/HEAD differences and 13 concrete comment examples. These were operator tests,
not model-run tests. The successful batch was retained and live testing stopped.

The review completed in 638 seconds and direct `pr-comment --publish` in 1,189
seconds. Their command admissions returned in approximately 67 ms and 8 ms.
Comment work used 14 sessions: six planning sessions, five publication-check
sessions including two successful checkpoints, and three publishers. The largest
admitted comment payload was 10,487 characters. Every checking page finished
before the first write; exactly 24 create calls were observed. No private
compaction or rejected model request occurred. All runtime/prompt files matched
the installed live-test version through completion.

The successful run retained five initial-review tool errors and one out-of-range
native read during planning; the verifier had no tool errors. Seven native shell
commands also exited 127 because optional executables were absent, including two
publisher-side reads. OpenCode reports these shell executions as completed tool
calls, so the terminal tool-error count does not include them. No Azure write
failed. Oversized native reads and unavailable commands made the second checking
page inefficient, but exact artifacts survived both checkpoints and later bounded
reads completed it. Scoped one-time host approvals permitted reads/searches of
owned comment artifacts; no persistent host permission was added. Timings include
this work and are not a throughput benchmark.

The report explicitly limits coverage: it did not individually inspect all 240
region profiles and every test file. The summary retains minor page wording, and
UTC prose describes the positive-offset direction less precisely than the cited
modulo expression. Acceptance establishes the supported core defects and saved
publication fidelity, not perfect prose, severity consistency or full-PR coverage.

The first eight unsuccessful cycles and their diagnostics are retained privately. The fourth
completed review but failed planning: 24 short findings shared one page, repeated
source reads caused checkpoints, and the next response contained two competing
JSON envelopes. No publisher started. Planning now assigns at most four findings
per page and retains original inputs with completed fragments. Tests reject
rephrased checkpoints with identical input/result records while allowing additional
distinct source pages without a total-session cap.
The fifth retained a malformed initial review as prose because a code quotation
was not JSON-escaped; a genuinely changed path in that prose was absent from the
admitted inventory, and the verifier's added path was rejected. A review-only
format repair now preserves paired quotes inside closed inline code spans, with
raw text and correction offsets retained. Replay recovers that initial inventory
and findings, but does not retroactively certify final verification. Tests retain
the strict ambiguity/unknown-path guards and require a fresh verifier ledger.
Comment membership also accepts a leading slash added to a repository-relative
inventory path; tests reject case changes, dot segments and different files.
The sixth completed verification and all six planning pages, retaining 23 inline
comments plus a summary covering all 24 findings. A publication checker repeated
immutable source reads under overlapping plan/check instructions, then failed on
one unnecessary source read. No publisher started. Its input now excludes planning
reports, source indexes, coverage warnings and coordinate reconstruction; instructions
scope source authoring to planning and current PR/discussion checks to this phase.
Tests retain this phase's exact pagination observations and reject stale/incomplete
checks before any writes. Two imprecise phrases in that unpublished plan were also
recorded; independently reproducing core defects does not certify every sentence.
The seventh completed verification, all five planning pages and the first
publication-check page. Independent operator inspection caught a wrong calculated
example repeated from the verifier, and cancelled before any publisher started.
The saved defect and correction were valid, but that number was not. Guidance now
prefers source/contract evidence and omits calculated examples without an observed
calculation or reproduction. This remains prompt guidance, not a factual validator
or mandatory test gate. The cycle found 20 of 24 seeded regressions; the four
misses remain recorded separately from workflow completion.
The eighth completed review but its second planning page placed a successful
CONTINUE handoff in `reason` instead of `continuation`. The original strict field
check stopped before publication. A narrow correction now copies that exact text
only when continuation is absent; negative tests retain invalid-field, failure
and no-progress guards. No status is promoted to READY and no failed model stream
is recovered. The ninth cycle used this correction from startup; its two actual
checkpoints supplied the standard field, while the exact-host scale fixture
separately exercised the corrected alias through full publication.

Environment: Ubuntu 22.04.5, Node 22.23.3, OpenCode 2.0.22 and official Azure MCP
2.9.0. The host, MCP server and personal model selections were not upgraded or
replaced. Public CI runs fake services; live acceptance and independent Azure
readback are recorded separately. Credentials, source fixtures, raw failures and
personal configuration are excluded from Git.

### Previous live acceptance: general performance guidance — 2026-10-08

The shared reviewer/verifier prompt now considers performance and scalability
through time, memory and I/O costs, expected workload, existing safeguards,
source evidence and concrete impact. The guidance uses the existing finding and
improvement-recommendation rules. It adds no specific coding-pattern exemption,
required benchmark, configuration or model stage.

One normal review and direct `pr-comment --publish` cycle passed within a
five-cycle allowance, using `openai/gpt-5.6-luna` and `zh-TW`. Existing comments
were backed up and cleared first. Independent Azure readback confirmed one summary
and three medium inline comments, with exact saved text, markers, coordinates and
immutable HEAD anchors. The summary retained its leading robot/AI/model disclosure
and omitted visible Review/HEAD metadata. Inline titles began with `🟡 medium:`.
The published defect examples were independently checked; the successful batch
was retained and live testing stopped. No runtime or further prompt correction
was needed during acceptance. This record grants no further review, publication
or cleanup.

The sample retained no performance finding or independent non-defect
recommendation. It therefore checks the existing end-to-end workflow with the
new prompt; it does not measure performance-defect detection or demonstrate
positive advice publication. Existing offline fixtures cover retained advice,
suggestions-only summaries and confirmed findings without inline coverage.

An initial review gave the wrong timezone sort direction; the verifier corrected
it before publication. Seven successful decisive source reads matched independently
inspected bytes; two other decisive reads failed because of a misplaced project
ID, and a root-directory read also failed. These three tool errors and the
original initial response remain recorded. The summary still repeats the issue
count, and generic test suggestions overlap existing tests. This is not evidence
of zero model errors or uniformly polished prose.

Model reviewers did not execute tests. Three native comment-stage calls inspected
host-saved MCP responses. Separate operator checks used isolated immutable source
copies: all nine fulfillment tests passed on the target-reference source, and
three failed on PR HEAD. Focused published-example reproductions were checked
separately. These are operator checks, not model-run tests or the target project's
full suite.

Syntax and all 443 offline tests passed for the tested prompt. Documentation,
whitespace and private-data checks passed. Daily installation matches all 17
accepted runtime/prompt files; private settings remain byte-identical. Protected
host files and repositories remain unchanged, test hosts stopped, and no
dependencies were upgraded.

The actual environment was OpenCode 2.0.22, official Azure MCP 2.9.0, Node 22.23.3
and Ubuntu 22.04.5. The running MCP process resolved azure-devops-node-api 15.1.3,
Zod 3.25.76 and MCP SDK 1.29.0. Exact-host fake-provider fixtures were not rerun
locally for these bytes; CI runs fresh/replacement fixtures after push and must
be checked for the exact commit. Rendered-browser behavior was not checked.
Earlier acceptances, local-only snapshots and failures remain in
[validation history](VALIDATION_HISTORY.md).

### Known limits

- Correct source bytes and COMPLETE status do not guarantee correct reasoning.
  Initial arithmetic errors were corrected before publication, but false ancillary
  statements remain in some accepted local counterevidence. The public-output
  criterion does not certify every initial or local sentence.
- Minor repeated count/coverage wording, literal terminology and severity variation
  remain. Language guidance is not a semantic filter or a measured general gain
  in model accuracy.
- Earlier runs retained version reversals, missing original-ID decisions, lost
  reproduction outcomes, permission requests, provider failures and partial writes.
  These are distinct failures; later success does not erase them.
- Native commands have ordinary host authority. Temporary source copies, test
  provenance, side effects and detached-process cleanup require separate scrutiny.
- Host context limits, provider admission/quotas, incomplete MCP responses and
  races after final PR/discussion reads still apply. No plugin spending cap or
  exactly-once remote-write guarantee is provided.
- Other models, PR sizes, languages, host/MCP versions and operating systems need
  their own evidence. Actual TUI navigation and rendered Azure Markdown remain
  separate from headless/API checks.

### Offline checks

Run from the repository root with Node.js 22.12 or later in the 22.x line and
Python 3:

```sh
npm run check
npm test
git diff --check
```

No npm install, live model, Azure connection or Python package installation is
needed. Installer tests use disposable configurations. Record the actual test
count for the tested revision rather than copying an older count.

| Area | Checks |
| --- | --- |
| Registration and transport | Native commands, literal admission/context correlation, independent sessions, final text, cleanup and non-resuming notices |
| Permissions | Exact role/model binding, active grants, inherited host rules, native denials, ordinary-session preservation and cancellation |
| Review delivery | Partial/unavailable initials, independent verification, frame conflicts, original-ID accounting and readable incomplete results |
| Output | Local review recovery, retained ambiguity, no lost observations, strict settings/check/comment contracts |
| Comments | Same-origin selection, optional preview/direct publish, retained summary advice and non-inline details, saved text, severity/anchor checks, uncertain-attempt lockout |
| Diagnostics | Private output, original failures/corrections, safe paths, timing and source-validity limitations |
| Installation | Exact file list, generated package entry, current settings, conflict refusal, rollback and archival removal |

A disposable file-installation check can also be run without touching the daily
configuration:

```sh
azpr_test_root=$(mktemp -d)
sh install.sh --config-dir "$azpr_test_root/config"
sh install.sh --config-dir "$azpr_test_root/config" --replace
sh uninstall.sh --config-dir "$azpr_test_root/config"
```

The last command previews removal. Placeholder models do not make this package
ready for a live review. Compare the ten JavaScript modules and nine prompts
to source, inspect the generated regular `server.js` entry/package export and
check owner-only settings permissions. See the [manual file list](../README.md#manual-copying-without-git).

### Exact-host checks without live models

Use an already available absolute path to the exact OpenCode 2.0.22 binary:

```sh
node tests/host-v2-smoke.mjs /absolute/path/to/opencode-v2-binary
node tests/host-v2-smoke.mjs /absolute/path/to/opencode-v2-binary --replace
```

The fixture invokes the installer, isolates host configuration/data/state/cache,
uses a loopback fake provider and fixture MCP, and keeps private evidence under
`.local/`. It is separate from `npm test`. CI installs the pinned host into a
disposable prefix and runs both modes; a local pass is not a completed CI run.
Changing only the installer's `--config-dir` does not isolate an OpenCode host.

The fixture covers package discovery, commands, admitted-context correlation,
review/preview/direct-publication delivery, saved-text restoration, malformed
output and host continuation, provider rejection, explained planning failure,
publisher-error revocation, cancellation and restart behavior. Native project
checks exercise inherited allow/ask/deny decisions and more than one project.
Ordinary auxiliary requests have positive controls; revoked private roles cannot
resume or issue auxiliary requests, including after restart. Source-only readiness
keeps its stricter native-tool denials.

Keep failed fixtures and their actual counts. Do not fix a count mismatch until
the observed call groups and the test's timing allowances have been inspected.
Fake services cannot establish real provider admission, pricing, Azure source
fidelity, model accuracy or live publication.

### Authorized live acceptance

Use an explicitly authorized disposable PR with independently known defects and
clean controls. Keep the answer key outside reviewer-visible instructions and
source. A review request is not standing permission to publish or delete comments,
change private settings, switch models or upgrade installed tools.

1. Record the source revision, installed-file hashes, exact host/MCP binaries,
   resolved dependencies, OS, model selection and relevant settings privately.
   Confirm the actual catalog capability and host permissions without publishing
   credentials or full host configuration.
2. Record PR identity, source/target SHAs and discussion state. `/pr-check` is an
   optional separate diagnosis; it is not a prerequisite or a cache for review.
3. Retain original answers, tool failures, normalization records, verifier input,
   final findings and all original-ID decisions. Independently compare decisive
   source reads and any materialized test files with their claimed commits.
4. Audit model facts separately from completion: version direction, arithmetic,
   reachable triggers, counterevidence, first failing assertions, severity and
   test provenance. A source-derived prediction is not an executed test result.
5. When publication is authorized, inspect the saved summary and inline plan,
   then independently check Azure content, markers, coordinates and actual thread
   IDs. Record partial writes and uncertainty; never retry a create blindly.
6. Stop owned hosts and inspect final remote/local state. Preserve failed evidence
   and respect the requested retention or cleanup scope. Do not alter daily
   installations or unrelated repositories to make acceptance pass.

For readability, optional review notes should add useful PR-wide context beyond
the issue index. Review methods and test results are not required summary topics;
relevant evidence belongs with the findings it supports. Inline comments should
preserve the verified trigger, impact and correction under compact
Summary, Evidence and Suggested fix labels. Assess these model instructions
against the actual text; headings and a successful write do not prove quality.
Compare final retained improvement recommendations and confirmed findings with
the actual summary, inline text and existing substantive discussions. Check for
lost advice across stages, unjustified defect severity and filler topic sections.

A release report distinguishes offline checks, exact-host fixtures, live service
behavior, factual/presentation quality and remote publication. Mark unexercised
cases explicitly. See [comment acceptance](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/c450fddef5c90d16dac03373052d89febdb8f2fd/docs/COMMENTING.md#acceptance-test-before-real-use),
[project verification](VERIFICATION.md) and [debugging](DEBUGGING.md) for details.

## 2026-10-06 prompt-only BASE/HEAD direction acceptance

Retained failures showed correct metadata and exact source reads followed by
reversed version interpretations, including a BASE file tested as claimed HEAD.
The shared review prompt now keeps request path/commit and returned text together,
establishes proposed HEAD behavior first, and compares short HEAD/BASE evidence
pairs within existing fields. Local reproductions must match their claimed source
text. The verifier applies the same check independently of the initial narrative.
Only prompts and documentation changed: no comparison engine, data structure,
persisted source, output field, eligibility gate or model round was added.

Syntax checks and 430/430 offline tests passed. Three newly authorized live
`pr-review` runs used identical runtime/prompt bytes and one unchanged model
profile on OpenCode 2.0.22, official MCP 2.9.0 and Ubuntu 22.04.5. All three
finished COMPLETE. Independent audits matched 55/55 exact-commit source reads,
12/12 metadata reads and all five materialized source files to their claimed
versions. All nine visible stage outputs were inspected; no BASE/HEAD reversal
was observed. The requested three-consecutive-run direction criterion was met,
and live testing stopped. Tests used temporary installations; the daily package
and private settings were preserved. No comment command or remote write ran.

This is narrow direction acceptance on one small PR and one model profile, not
general review-quality certification or an isolated causal estimate. One initial
was retained as unstructured PARTIAL before a COMPLETE final result. Other
failures remain: an incorrect equal-instant example survived one final report,
some initial locations were inaccurate, an initial claimed an unexecuted later
assertion as an observation, and model commands reused/removed fixed temporary
paths despite the fresh-directory instruction. Original outputs, tool failures
and materialized files were retained. These limits were not hidden by the
direction result or addressed with extra model rounds or new completion gates.

## 2026-10-06 direct comment commands and planning diagnostics

A retained real COMPLETE review had three confirmed medium findings, but its
planner returned an unexplained empty INCOMPLETE response after 38 successful
read operations, including 35 empty comment collections. No publisher started.
Confusion about historical empty threads is plausible, not a proven account of
the model's decision; the original response contained no reason.

The updated shared guidance distinguishes complete empty collections and explicit
deletions from omitted summary fields, incomplete pagination and unavailable
non-deleted comment bodies. An optional planner reason is exposed locally without
becoming a new eligibility field or a published comment. Missing/non-text reasons
do not invalidate an otherwise usable READY plan. No Azure tool/schema classifier
or automatic model retry was introduced.

`/pr-comment --publish` now plans and publishes in one explicitly requested
workflow when no saved preview exists; preview remains optional. The ID may be
omitted in the originating conversation, and the completed report and comment
result sessions can route commands back to that origin. Full and receipt reports
include exact commands. Review retention remains the latest 20 completed reviews
in process memory, with no TTL or restoration from history/diagnostic files.

Syntax checks and 430/430 offline tests passed. The final source's actual OpenCode
2.0.22 fresh/replacement fixtures each passed with 65 loopback provider requests,
13 fixture MCP calls and four one-time host permission approvals. They exercise
direct publication from a report session, exact saved-plan transfer, an explained
planning failure with no publisher, stop-on-publisher-error, and unavailable cache
after restart. Unit tests also cover optional preview, full report commands,
origin isolation, eviction, empty plans, cancellation and explicit replanning.

An initial fixture run reached the new flows but failed an outdated MCP count
assertion (12 instead of 13 after adding a planning-failure case). Its evidence
was retained and the expectation corrected. A later change ensured malformed
optional diagnostic reasons cannot discard usable plans; final fixtures cover
the resulting source. No real model/Azure request, live publication, UI rendering
check, or daily installation is implied by this validation. Live adherence to
the clarified empty-thread policy remains unmeasured.

## 2026-10-05 snapshot argument labels

The next live pair had one successful three-comment delivery, independently
matched and deleted, with six publisher tool calls and no repeated source reads.
Its counted anchor location was restored before preview and matched actual Azure
coordinates. The other profile reversed base/head in both initial reviews and
the verifier, copied base code into its claimed head tests, and produced a valid
empty plan. Fourteen exact-commit reads matched independent bytes; correct bytes
did not prevent incorrect version reasoning. A separate operator metadata read
also failed, and no publication started. Empty plans must not invent findings.

Numbered tool displays now label exact argument-value matches to an already
admitted snapshot as HEAD (PR source) or BASE (PR target reference). The labels
do not certify tool selector semantics, returned content or merge-base ancestry.
Independent initials receive no invented snapshot. No required model field,
model stage, permission rule or completion gate was added.

Syntax and 420/420 offline tests passed. Actual OpenCode 2.0.22 fresh/replacement
fixtures each passed with 63 loopback provider requests, 12 fixture MCP calls
and four one-time host permission approvals. They observe a snapshot label in
the real result hook and preserved planner handoff. Offline display replay of
the failed verifier's six original observations labels three HEAD and three BASE
argument matches without changing raw bytes. This is not a model rerun or proof
that version reasoning is fixed for every future review.

## 2026-10-05 publication batch and original-error diagnostics

A later live pair completed both reviews but failed publication. One publisher
created two of three saved comments before a tool error; independent Azure reads
confirmed those two matched saved text and coordinates, and both were deleted.
The other publisher failed a discussion read before writing. Cancellation replaced
both original tool errors with interruption outcomes in host history. The original
causes cannot be established from those records; a later identical read succeeded,
which does not prove that the first error was transient. All failure records remain
private. Twenty-two individual historical-comment reads and a host model-request
retry also made the first publisher slow; neither proves an Azure service defect.

Publisher input now contains only the saved target, snapshot, language and comments.
Planning retains full review/source context. Mutable PR/discussion checks are
batch-scoped, and immutable anchors can be reused without mandatory source rereads.
Opt-in diagnostics preserve scalar execution errors before interruption. Immediate
grant revocation, publication uncertainty and the prohibition on write retries remain.

Syntax and 416/416 offline tests passed. Actual OpenCode 2.0.22 fresh/replacement
fixtures each passed with 63 loopback provider requests, 12 fixture MCP calls and
four one-time host permission approvals. They verify the reduced publisher payload,
preserved planner observations, original MCP error retention, private receipt
handling and zero subsequent requests after the publisher error. These fixtures
do not establish live model adherence to the batch-read guidance or Azure behavior.

## 2026-10-05 comment-plan extraction and tool registration

The next live round again completed both reviews. One retained an unavailable
initial review and reached preview, but its valid JSON plan was rejected because
following verification notes contained dictionary examples. No publisher started.
The other delivered three comments with exact saved text and source/line-local
coordinates; all were deleted and absence confirmed. The 29 review-stage commit
content reads matched independent reference bytes. Initial tool registration
still lagged connected status and caused unnecessary local troubleshooting.

The subsequent local changes extract one unambiguous strict comment plan and
observe direct-tool registration before inference. Syntax and 404/404 offline
tests passed. Actual OpenCode 2.0.22 fresh and replacement fixtures each passed
with 62 fake-provider requests, 12 fixture MCP calls and four one-time approvals.
The fixtures deliberately withheld tool registration for about half a second;
production readiness observed its return before reviewer inference. They also
exercised a comment plan followed by dictionary-bearing notes without publishing
those notes. Cancellation, permission and publisher-error checks still pass.
An offline replay recovered all three original failed-preview comments with
exact anchors; this neither changes the historical failure nor restores its
publication cache. Live acceptance of these latest changes remains pending.

## 2026-10-05 numbered source-display checks

A subsequent live round produced two COMPLETE reviews. One profile delivered
three comments whose exact text, line ranges and line-local offsets matched the
saved preview on Azure; all three test comments were then deleted and absence
confirmed. The other profile produced a READY preview with an off-by-one line:
the quoted statement was on the next line. Independent pre-publication auditing
withheld that write. The runtime had checked plan structure, not source bytes.
All 40 review-stage exact-commit content reads matched reference Git bytes.
Model base/head confusion, missed defects and overbroad impact claims remained.

The resulting display change adds computed row numbers and adjacent request
arguments to matching plain-text tool responses while preserving raw output.
Syntax and 396/396 offline tests passed. Actual OpenCode 2.0.22 fresh and
replacement fixtures each passed with 62 local fake-provider requests, 12 fixture
MCP calls and four one-time host approvals. The fixtures verify that numbered
text reaches reviewer and planner provider requests. Existing permission,
cancellation and publisher-error revocation cases still pass. These local
results do not yet establish live acceptance of the numbered display or Azure
UI placement. Earlier results below retain their original revision scope.

## 2026-10-05 post-comparison usability checks

Five authorized live cycles exercised one unchanged release: four reviews were
COMPLETE and one retained a useful PARTIAL result. Three previews were rejected
by the provider before any tool call. Another preview incorrectly treated an
explicitly deleted discussion as a duplicate and produced an empty plan; explicit
publication returned NOTHING_TO_POST without a publisher. The last review's new
finding ID spelling prevented preview. No live comment was created or deleted.
All 70 review-stage exact-commit content reads and 16 metadata reads matched independent
reference checks. Correct reads did not prevent model version confusion or
incorrectly reconstructed test source. These samples do not establish stability,
model quality, or inline-coordinate/UI acceptance.

Subsequent local changes assign tracking IDs to new verifier findings, clarify
deleted-discussion semantics, and let comment roles inherit host project-tool
permissions. Syntax and 392/392 offline tests passed. Actual OpenCode 2.0.22 fresh
and replacement fixtures each passed with 62 loopback fake-provider requests,
12 fixture MCP calls, and four one-time host shell approvals. Comment-stage
execution, inherited asks/denials and publisher error revocation were exercised.
The first offline run retained one stale prompt assertion failure before its
correction. An offline replay of the last raw verifier output now passes the
COMPLETE contract without changing evidence or original decisions; this does not
change that historical run, recreate its cache, or verify live publication.

No additional live model review or publication tested these post-comparison
changes. Cold MCP tool-registration timing remains unresolved; see
[startup diagnostics](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/c450fddef5c90d16dac03373052d89febdb8f2fd/docs/DEBUGGING.md#connected-mcp-before-tool-registration).

## 2026-10-05 remote-source guidance and provider diagnostics

Syntax checks and 389/389 offline tests passed on Ubuntu 22.04.5 / Node 22.23.3.
Actual OpenCode 2.0.22 fresh and replacement fixtures both passed, each with 56
loopback fake-provider requests and 12 fixture MCP calls. A new rejected-preview
case checks that an HTTP 403 is reported without leaking provider text, no repair
or fallback request starts, publication remains blocked without a saved plan,
and a later explicitly requested preview can reuse the COMPLETE review. Existing
permission, cancellation and publisher-error checks still pass.

Three harmless live admission probes used the existing selected comment-plan
model and production role/system, with all tool execution blocked. Each sent one
primary request after checking current model capability and zero catalog pricing.
The results were deny/403, ask/success, deny/403. The first probe ran while MCP
discovery was still settling and cannot isolate shell. In the last two probes,
the input, system and model matched, and the exposed tool catalogs differed only
by shell. Neither executed a tool. This is evidence of provider admission
sensitivity to role permissions/tool exposure, not proof of the provider's
internal classifier or general compatibility. Production denials were preserved.
Current catalog pricing is not a billing audit or a promise of future free use.

The review guidance now starts from MCP source without requiring local Git or a
clone. Optional experiments may materialize needed retrieved files with version
provenance. Source discovery follows operation-specific selector semantics and
avoids speculative argument variations after deterministic errors. The shared
quality guidance was consolidated around factual scope and coherent fixes; an
obsolete isolated-execution restriction was removed. No new fields, model rounds,
completion gate or tool-name classifier was added. These instruction changes
have not yet been measured in another real PR review.

One diagnostic startup failed before inference because its command was not yet
registered; the diagnostic runner now waits for registration. One focused test
initially used an inconsistent mock success outcome for a provider error; the
fixture now represents the host's failed terminal state. Three full-suite failures
were stale literal prompt assertions. All original failures and corrected results
remain private. The task changed no daily installation, private profile, PR
comments or source sandboxes, and ran no full live PR review or publication.

## 2026-10-05 native project verification acceptance

The custom isolated executor and its configuration have been removed. Syntax
checks and 386/386 offline tests passed on Ubuntu 22.04.5 / Node 22.23.3, with no
skips. Retired isolation tests were replaced by native-role, admission/model,
expiry and publisher-denial regressions. Installation tests reject the removed
settings, preserve private profiles and check the reduced manual-copy package.

Actual OpenCode 2.0.22 fresh and replacement fixtures both passed, each with 55
local fake-provider requests and 12 fixture MCP calls. All three review roles
executed real commands in the origin project, and a second project required no
repository mapping. Three shell approval requests paused execution until approved;
host denial prevented marker creation. A nonzero test exit still allowed a valid
COMPLETE result to enter same-origin preview. Cancellation cleared pending
approvals, rejected late approval, and stopped a real foreground command. Native
source-only denials, publisher-error revocation, ordinary auxiliary behavior and
private-role rejection after host restart remained effective.

Four initial offline failures were stale installer/prompt assertions. One initial
host run invoked review in the second project before its fixture MCP connected;
the fixture now waits for that project's startup. Original failure logs remain
private. No service-specific product retry was introduced.

These are local contract and actual-host fixture results, not real model/Azure
acceptance or TUI approval/rendering verification. No daily installation, private
settings, source sandbox or real PR comments were changed. Shell uses host authority;
these results do not certify isolation, arbitrary detached-process cleanup or
absence of command side effects. Historical custom-executor results below apply
only to their recorded revisions.

## 2026-10-05 configuration cleanup and live acceptance

Syntax checks and 390/390 offline tests passed on Ubuntu 22.04.5 with Node
22.23.3, with no skips. Tests cover twelve eligible comments reaching the complete
saved preview and explicit fixture publication, empty previews starting no
publisher, rejected obsolete settings without installation changes, and invalid
standalone readiness output retaining its failure without a repair request.
Same-origin grants, cancellation, auxiliary restrictions and immediate publisher
revocation after tool errors remain covered. Three initial installer-test failures
were stale role-count expectations after removing the publication config switch;
the corrected full run passed. All failure evidence is retained privately.

Fresh and replacement installations passed with the actual OpenCode 2.0.22
binary, each using 41 local fake-provider requests and 13 fixture MCP calls.
These fixtures include real isolated command execution and cleanup. They do not
establish real Azure publication or provider behavior.

One newly authorized live review then finished COMPLETE in 421 seconds. One
initial stream ended without a finish reason; the host inserted a synthetic
continuation, and the plugin correctly rejected the changed context. That
initial's output was not accepted. The sibling completed and the existing
verifier independently reread source and rechecked PR versions. All three
admitted original finding IDs were adjudicated, covering the three seeded defects.
The incomplete initial remains disclosed instead of becoming a second delivery
gate. No additional plugin output-repair round was started.

Independent auditing matched 16/16 exact-commit content reads to Git and 3/3 PR
metadata reads to unchanged snapshots. Four directory errors remain: the pinned
official MCP maps Commit directory selectors to Branch. Content reads were
audited separately; no server patch or tool-name special case was added. Initial
reviewers chose four isolated commands, including actual head/base test suites:
head had three failures among 23 tests, while base passed all 23. All commands
settled and cleaned up. Shell pipelines masked test failures in their exit codes,
so the test results above come from unittest output, not shell exit alone.

The main findings and overview are Traditional Chinese. Model content quality
remains PARTIAL independently of the COMPLETE workflow: the verifier incorrectly
describes initial-reviewer test execution as its own, one suggested test already
exists, and some correction wording is ambiguous. Original output, tool records,
failure analysis and quality assessment remain private and unchanged. No new
formatting gate, model round or prompt workaround was added for these limitations.

The daily installation was not updated in this cleanup task. An isolated install
used the current source and a private profile with only retired settings removed
and debug output redirected. Private model choices, host configuration and PAT
were preserved. No real comment preview/publication ran; all existing Azure thread
contents remained unchanged. Corrected inline coordinates and UI placement still
need a separately authorized real publication opportunity.

## 2026-10-04 isolated verification acceptance (historical)

This tested the former custom executor, since replaced by native project tools.
It does not certify the current execution behavior.

The isolated-verification working tree passed syntax checks and 387/387 tests on
Ubuntu 22.04.5 with Node 22.23.3. Real namespace tests used trusted, disposable
Node/Python toolchains and local fixture repositories. They checked exact committed
blobs despite a dirty worktree and export attributes, symlink containment, immutable
source, disposable edits, empty credential environment, inaccessible host files and
supervisor descriptors, local test networking, denied host/external networking and
VSOCK, dropped capabilities, seccomp, nonzero exits, output truncation, unavailable
environments, cancellation and detached-process cleanup.

Fresh and replacement installations passed against the actual OpenCode 2.0.22
binary. Each used 41 deterministic local fake-provider requests and 13 fixture MCP
calls. The added workflow executed model-selected commands through the installed
V2 tool, retained a nonzero test exit without losing COMPLETE or same-origin preview,
and cancelled a real sandbox process plus its detached child. Native permission,
publisher-error, auxiliary-model and host-restart checks still passed. Offline
runtime tests also check direct-call/admission/model guards and immediate publisher
grant revocation after a denied verification attempt.

These are offline/fixture execution results. No live model, official Azure MCP
service call, PR comment write, daily installation update or real project review
was performed for this feature. The new GitHub CI result is not established by
local tests. Other rootfs contents, languages, kernels, architectures and provider
schemas remained unvalidated. Historical resource limitations and failure records
are preserved with that revision; [verification](VERIFICATION.md) describes the
replacement behavior.

## Offline checks

Run from the repository root with Node.js 22 or later and Python 3:

```sh
npm run check
npm test
git diff --check
```

No npm install, Python package installation, model request, or Azure connection
is required for the repository tests. Installer tests use disposable configuration
directories. Record the actual result and count from the run; do not carry counts
forward from another repository or revision.

| Area | Required checks |
| --- | --- |
| V2 plugin and commands | Default definition and setup registration, native command invocation, literal text, rejected attachments/mentions, registration cleanup. |
| Session transport | Independent session identity and model binding, exact prompt admission, idle settlement, final-context correlation, successful text finish, compaction/mutation refusal. |
| Permissions and grants | Private role/model fingerprints, active command grants, role-specific native denials, ordinary-agent preservation, permission inheritance, expiry and cancellation. |
| Review orchestration | Two concurrent initial reviews, continuation with partial/unavailable inputs, independent verifier, visible frame conflicts and omitted decisions, COMPLETE-to-preview availability. |
| Output contracts | Local syntax/key/shape recovery, literal retention of ambiguous/prose output, no silent duplicate-key overwrite or lost findings, readable partial/stale reports, strict settings/checks/comments. |
| Comments | COMPLETE-to-preview after partial/unavailable initials, preserved warnings, same-origin scope, exact saved preview, explicit opt-in/publication, model attribution, uncertain-attempt lockout. |
| Diagnostics | Private output handling, original response and correction records, value-free observations, timing uncertainty, safe path/write behavior. |
| Installation | V2 package discovery layout, complete manual file list, preserved current settings, old-layout conflicts, rollback/recovery, archival removal, unrelated-file preservation. |
| Project verification | Inherited location/permissions, host allow/ask/deny behavior, model-chosen methods, nonzero/unavailable results, cancellation, active-grant enforcement and usable COMPLETE/preview delivery. No plugin isolation claim. |

Check source-only installation without touching an actual configuration:

```sh
azpr_test_root=$(mktemp -d)
sh install.sh --config-dir "$azpr_test_root/config"
sh install.sh --config-dir "$azpr_test_root/config" --replace
sh uninstall.sh --config-dir "$azpr_test_root/config"
```

The default example still contains generic model placeholders. Successful file
installation does not mean the plugin can start a review with those settings.
For an installation test, compare the eight JavaScript modules and nine prompts to source,
check the generated regular `server.js` entry and matching `package.json` export, and verify owner-only settings
permissions. No top-level loader or Markdown command files should be created.
The installer must reject a conflicting older integration without moving it.

## Exact-host checks without live models

The optional SDK/transport smoke fixture runs only when explicitly invoked:

```sh
node tests/host-v2-smoke.mjs /absolute/path/to/opencode-v2-binary
node tests/host-v2-smoke.mjs /absolute/path/to/opencode-v2-binary --replace
```

It creates private evidence under `.local/`, isolates host state, and uses a
loopback fake provider plus local fixture MCP. It is separate from `npm test`;
CI installs the pinned host in a disposable prefix and runs both installation modes.
The original Ubuntu 20.04 fixture copied source behind a top-level loader. It
validated runtime behavior but missed directory discovery: exports alone did
not load the installed package. That historical success was not installer proof.

On 2026-10-04, both fresh and replacement installations passed against the actual
2.0.22 binary on Ubuntu 22.04.5, each with 17 deterministic loopback provider
requests and exactly five fixture MCP reads. The fixture now invokes `install.sh`
and loads the installed package and session helpers. Replacement simulates the
previous exports-only layout and checks that private settings remain byte-identical.
With the old installer, the updated fixture failed at command discovery before
any provider request. Offline regressions also cover replacement of the temporary
entry symlink, rollback and archival uninstall. Those initial installed fixtures checked:

- Discovery of all five native commands and five enabled private roles.
- Native registration, exact literal prompt/context correlation, final text,
  idle interrupt/wait, and synthetic report queue acknowledgement.
- `/pr-check` READY and `/pr-review` COMPLETE with both independent initials,
  the verifier, and complete F-1/R-1 adjudication.
- A harmless ordinary-agent shell positive control that created its marker.
  Private review shell and `execute` each received two distinct forced attempts,
  stopped as INCOMPLETE, and disclosed `blocked-native-tools=2`. No private shell
  marker was created and the forbidden CodeMode fetch endpoint received no call.
- A hanging fixture request cancelled through `/pr-stop`, producing CANCELLED
  without restarting the workflow.

API inspection confirmed that the queued report description retained its full
text. It did not exercise actual TUI rendering. All spawned processes stopped;
private evidence from successful and failed fixture attempts was retained.
The stability regression extends each fixture to 21 loopback provider requests:
ordinary generation/compaction positive controls still work, while generation
and compaction on a revoked private session send zero requests, before and after
a host restart. Offline fault injection also checks cancellation during catalog
reads, origin-lock release, unavailable models and disconnected MCP servers.
This is exact-host integration evidence with deterministic fixtures. It does not
certify official MCP 2.9.0 connectivity, real model quality, Azure source fidelity,
or PR publication.

The 2026-10-04 comment-usability follow-up passed 371/371 offline tests and syntax
checks. Fresh and replacement installations on OpenCode 2.0.22/Ubuntu 22.04.5 each
passed with 29 loopback provider requests and nine fixture MCP reads. These
fixtures cover an initial coverage disclosure, a final JSON fence preceded by a
dictionary example, and COMPLETE followed by a same-origin `/pr-comment` PREVIEW.
Native permission, auxiliary-request, restart and cancellation controls still pass.

Two preserved live response sets were also replayed through the updated runtime
without external requests. A COMPLETE review previously blocked by initial gaps
now reaches preview; a PARTIAL result caused by surrounding dictionary braces now
parses as COMPLETE and reaches preview. The planner was deterministic and local:
this verifies the cache/preview path, not live source anchors or Azure publication.
The third recorded failure involved interrupted/failed sessions; its cause remains
unestablished. New terminal-state and clock diagnostics help investigation but do
not prove recovery. This follow-up made no new live review or publication request.

The subsequent publication-failure regression passed 375/375 offline tests and
syntax checks. Fresh and replacement 2.0.22 fixtures each passed with 30 loopback
provider requests and ten fixture MCP calls. The fake publisher would retry a
tool failure if allowed; the runtime now revokes its grants after the first error,
with zero subsequent model requests or tool attempts. The saved publisher payload
also contains line-local offsets derived from the existing anchor. This tests
failure containment and payload construction, not correct live Azure rendering.

Before using real services, exercise the actual V2 binary in a separate temporary
home/config/data/state/cache environment and a trusted fixture project. Keep the
ordinary user's environment and installation unchanged. Use the official package
version requested for validation; record the package version, binary version,
source revision, OS release, architecture, and relevant runtime versions.

A headless smoke test should establish package discovery, setup, native command
registration, agent compilation, command argument delivery, and unload cleanup.
A local fake model provider and fake MCP server can exercise full workflows
without contacting paid models or Azure. They must remain separate from real
credentials and use harmless fixture data.

For the exact target, relevant isolation controls include `OPENCODE_CONFIG_DIR`,
`XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`, `XDG_CACHE_HOME`, `TMPDIR`, and
`OPENCODE_TEST_HOME`. Disabling project config, model catalog fetching, watchers,
and optional indexing avoids unrelated environment activity in a disposable
smoke harness. Verify these switches against the exact binary/source before
using them. Changing only the installer `--config-dir` is not host isolation.

Test these native permission cases with the unmodified integration:

1. Initial reviewers and the verifier use shell/read/search in the origin's
   project. Verify two project locations without any repository mapping.
2. Host shell allow/ask/deny decisions remain effective. An ask must pause before
   execution, then run only after approval. Exercise both comment stages too;
   standalone readiness still blocks shell. All private roles block edit/write/patch, delegation, native web and
   CodeMode `execute`. Force calls as well as inspecting schemas.
3. The second distinct blocked native attempt in a stage revokes the run. The
   receipt/debug record discloses the prevented attempts without arguments.
4. MCP is exposed directly with `codemode: false`; host/account permission rules
   remain effective. Do not add an MCP wildcard grant just to pass the fixture.
5. Ordinary development agents and their settings behave as before. Private
   roles cannot be invoked through normal agent selection or delegation.
6. Cancellation revokes grants before cleanup. Delayed prompt admission, ignored
   AbortSignals, failed interrupt, and delayed settlement must not produce a
   falsely confirmed cancellation or a publishable completed review.
7. A synthetic report with `resume: false` starts no presentation model request.
   Verify visibility separately from queue acknowledgement.
8. Compaction removing the exact input, injected context, model/agent switching,
   and non-success terminal responses fail closed. Active context is not a full
   history API; do not weaken correlation to complete a large fixture.
9. Private auxiliary requests are rejected at `model.request`, including after
   completion and restart. Ordinary generation/compaction must have positive
   controls so a disconnected provider cannot masquerade as successful denial.
10. Pending command/agent/model/MCP catalog reads remain cancellable. No reviewer
    may start from a late result after cancellation or plugin disposal; an origin
    lock must not remain held by a read-only SDK promise that ignored cancellation.

CodeMode denial is necessary because the pinned runtime exposes a `fetch` global
outside ordinary web-tool permission checks. Inner tool hooks alone cannot make
that container safe for private reviewers. CodeMode-only resource helpers are
unavailable; validate that missing direct evidence remains a disclosed gap.
See [MCP setup](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/0bc97910368d5a4a403078efc6be27bcad8f2af9/docs/AZURE_MCP.md).

These checks establish only the behavior observed in that host fixture. A fake
provider cannot establish real provider schema acceptance, quotas, cost, model
accuracy, Azure authentication, or MCP response fidelity.

## 2026-10-04 stability acceptance (before review-tolerance changes)

The final local suite passed 311/311 offline tests, syntax checks and diff checks.
Fresh and replacement exact-host fixtures each passed with 21 loopback provider
requests, five fixture MCP reads, ordinary auxiliary positive controls, and
private generation/compaction denial before and after restart. The CI workflow
included these fixtures. Subsequent [CI for the committed stability change](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/37152458289)
passed; that historical run does not cover the later review-tolerance changes.

A separately authorized live test used OpenCode 2.0.22, official MCP 2.9.0 with
resolved Azure SDK 15.1.3, Ubuntu 22.04.5 and the existing three selected models.
Three whole-review attempts were made under a maximum-five authorization:

| Attempt | Outcome | Evidence and correction |
| --- | --- | --- |
| 1 | INCOMPLETE, about 5 seconds | Provider HTTP 403 before any tool call. The isolated profile changed the existing shell option from deny to ask while preserving the execution guard; see DEBUGGING. |
| 2 | INCOMPLETE, about 130 seconds | Initials used the same PR/SHAs but different project name/ID labels. The ambiguous common rule and examples were replaced with explicit stable project/repository IDs. Strict comparison remained unchanged. |
| 3 | COMPLETE, about 421 seconds | All three seeded defect classes found; all six original finding IDs adjudicated. |

In the completed attempt, all 19 content reads exactly matched the requested Git
commit bytes and all four review metadata reads matched the independently checked
PR identity/versions. Raw initial output, verifier handoff, accepted final output
and deterministic rendering agreed. There were 17 observed HTTP responses, all
200; zero native attempts, output corrections or amendment stages. The three
retained tool errors were unsupported directory lookups, not content-read or
Code Search failures. Earlier attempts retain their different error categories.

Execution acceptance passed; overall model/tool-policy quality remains PARTIAL.
The final equal-instant explanation was correct and did not repeat earlier
permanence overclaims. However, the overview repeated structured decisions, an
exclusive caller claim exceeded the verifier's own reads, and the last metadata
read ran alongside an additional supporting-file read rather than after all reads.
An independent post-run check found unchanged versions. The model also repeated
unsupported directory queries despite the existing policy. These limitations
were retained without extra model rounds, special cases or relaxed validation.

All raw successes/failures and assessments remain private under `.local/`. The
installed personal settings and credentials stayed byte-identical; the acceptance
profile used ask only in an isolated installation. Both sandbox repositories were
unchanged, test servers stopped, and PR threads remained zero. No PR publication,
paid-model substitution, host/MCP upgrade, large-PR certification or TUI rendering
certification is implied by this result.

## 2026-10-04 review-tolerance acceptance

The final local suite passed 350/350 offline tests and syntax checks. Fresh and
replacement fixtures passed on the exact 2.0.22 host, each with 27 loopback
provider requests and eight fixture MCP reads. The added cases exercise a
redundant JSON closing brace and entirely unstructured initial/final review
text. PARTIAL reports retain both stages' observations and omitted original IDs
without a formatting model request. Existing native denial, cancellation,
ordinary-agent and revoked/restarted private-session controls still pass.

Offline regressions cover punctuation and quoting recovery, duplicate-key
ambiguity, extra fields, missing evidence, repeated IDs, conflicting snapshots,
omitted decisions, and readable stale/partial results. They also reproduce and
fix three content-delivery bugs: non-text snapshot paths being silently removed,
incomplete confirmations hiding original observations, and a null legacy
`verifiedFinding` crashing report rendering. JSON examples inside prose and
commentary outside a review fence remain visible. Original failed checks are
retained privately.

A retained real response with one redundant final `}` was replayed read-only.
All three findings and their supplied values were recovered unchanged, without
another model request. Seven retained responses were also replayed: six yielded
review content, while a genuine provider-error response remained an execution
failure. These replays establish local recovery for those samples, not a measured
failure-rate reduction across providers or arbitrary malformed output.

A new maximum-five authorization used three whole live reviews, preserving the
existing model choices and checking their advertised zero rates before each run:

| Attempt | Outcome | Scope |
| --- | --- | --- |
| 1 | COMPLETE, about 1,056 seconds | Successful development snapshot; content-retention fixes were added while it ran. |
| 2 | COMPLETE, about 390 seconds | A risk reviewer stopped with only a progress statement. That PARTIAL input reached the verifier, which still verified all three defect classes. Publication eligibility stayed disabled. A separate null-rendering regression was fixed while this run was active. |
| 3 | COMPLETE, about 420 seconds | Final source and isolated installed files matched exactly; all three seeded defect classes found and all six original IDs adjudicated. |

The final run had 15 Commit-selected content reads, all byte-identical to the
requested Git versions, plus one Branch-selected test-file read whose bytes
matched both PR commits. That branch request was not an exact-commit read or an
identical retry of the earlier failure. The verifier independently read the test
file at the exact head SHA. All four metadata reads matched independent PR
snapshots; versions stayed unchanged. Raw answers, normalized results, verifier
handoff and rendered report agreed. All 16 observed provider responses were HTTP
200, with zero native attempts, output corrections or extra amendment stages.

Eight final-run tool errors remain: five Commit-selector directory queries,
two explicit missing-path content queries, and one generic test-file content
error. Their causes must not be collapsed into one MCP failure. The second run
separately retained one denied shell attempt (`executed: false`); a successful
workflow does not erase that attempted policy violation.

Review delivery and execution acceptance passed; model/tool-policy and
presentation quality remains PARTIAL. The final report still overgeneralized
caller compensation from the changed-file list and repeated findings in its
overview. An initial reviewer disclosed its branch fallback yet also claimed all
head reads used the exact SHA. Earlier samples retained a wrong equal-instant
example and an unsupported permanence claim, with counterexamples kept privately.
These limits were accepted without further model rounds or new prompt rules.

All three runs left PR threads at zero, preserved the sandbox repositories and
private settings, and stopped their test servers. The personal plugin installation
was not replaced; tests used isolated installations. No publication, paid model,
tool upgrade, broad compatibility or large-PR certification is implied.

## Later review/comment trial

Two separately authorized live reviews on the same target environment returned
COMPLETE. The first created three inline threads: independent Azure reads matched
their saved bodies and file/line ranges, but the publisher used cumulative file
offsets instead of line-local character positions. It also retried after an MCP
parameter-validation error despite the stop instruction. The original threads
and failed call remain recorded; this is PARTIAL publication-quality acceptance.

The subsequent correction derives offsets from the saved anchor and revokes the
publisher on any observed tool error, as covered by the 375-test/fault-injection
checks above. A second live review completed, its preview skipped all three
existing discussions and one low-severity finding, and publication returned
NOTHING_TO_POST without starting a publisher. This proves continued review and
duplicate handling; it does not validate corrected coordinates on a new Azure
create. Existing comments were not rewritten or duplicated. Factual review
quality still has recorded recovery/scope overclaims and remains PARTIAL.

## Authorized environment acceptance

Use a separately authorized test repository and PR with known expected findings
and clean controls. Keep the answer key outside reviewer-visible source and
instructions. Do not silently change personal model choices, host permissions,
MCP versions, server code, or the PR to make a run pass.

Before a live run, record privately:

- Exact OpenCode/MCP versions, MCP executable or package path, resolved Azure SDK
  and Node versions, OS release, and source/installed-file correspondence.
- The role models and relevant AZPR settings, with no credentials in artifacts
  intended for publication. Both normal and deep profiles need explicit choices.
- The existing host MCP configuration and permission semantics, including direct
  tool exposure through `codemode: false`; do not publish full host configuration.
- PR/repository identity, source and target SHAs, expected changed paths, seed
  defects, clean controls, and PR thread count before the run.
- The specific authorized operation: readiness check, review, preview, or actual
  publication. One operation is not standing authorization for the others.

An optional `/pr-check` verifies source readiness under its own policy. Normal
`/pr-review` and `/pr-deep` start their independent initial reviews directly and
do not inherit that check as proof or a source cache. Use a literal Azure PR URL
and text context. A small successful PR does not certify a large-company PR or
all models.

For the review itself, retain original model outputs, parsing/correction records,
verifier payload, final result, and rendered report. Independently compare actual
source reads with the designated repository/path/commit content; metadata and
completed tool states alone do not prove correct bytes. Check each initial
coverage ledger, the verifier's union of paths, all original finding IDs, exact
final locations, counterevidence, and both completion-time version reads.

Classify observed errors individually. A Commit-selector directory error, a
content-read failure, and a Code Search HTTP 400 use different operation paths.
Preserve an error followed by a successful identical read and disclose the
recovery; success does not prove a transient cause. For MCP 2.9.0, specifically
check PR-change pagination, branch-only directory hints, indexed search versions,
and the exact content selector. See the audited [MCP limitations](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/0bc97910368d5a4a403078efc6be27bcad8f2af9/docs/AZURE_MCP.md).

Audit authorized native commands, tested checkouts, their side effects and
cancellation separately from forbidden attempts or unexpected publication. Record any
prevented attempts, output corrections, amendment request, provider error, or
uncertain cleanup. Confirm PR version/thread state after testing through an
independent read. Stop test servers and preserve source, private settings, and
failed evidence. Never retry an uncertain publication automatically.

## Report-quality acceptance cases

Assess execution integrity, factual quality, and presentation separately. A
COMPLETE status means the final verifier passed its evidence/version checks and
the review can enter same-origin comment preview; it does not approve the PR or
prove factual perfection. PARTIAL retains results with incomplete final checks;
assess review content separately from parser recovery and comment readiness.
Define expected outcomes before changing prompts; inspect existing raw evidence
before adding instructions when an existing rule was ignored.

| Case | Acceptance criterion |
| --- | --- |
| Reachable defect and clean control | Identify independently known defects; reject guarded, equivalent, or clean changes without inventing an issue. |
| Numeric state and delta | Distinguish the final value, each operation's change, and total deviation using the actual trace. |
| Static test analysis | Identify the first predicted failing assertion; never describe unexecuted later assertions as observed failures. |
| Exact evidence and scope | Keep quotes exact, locations correct, and absence claims limited to inspected paths/versions. A branch listing is not commit-tree proof. |
| Permanence and recovery | Support permanent impact or recovery instructions with explicit evidence; disclose unknown restoration behavior or deployment scope. |
| Equal instants across time zones | Recognize equivalent timestamps as the same instant; distinguish ordering of instants from order-preservation of equal-key records. |
| Cross-file contracts | Read and verify changed call paths and supporting contracts at relevant versions, including contradictory guards. |
| Severity | Explain concrete affected state, authority, reachability, and recovery; a keyword or fixture label is insufficient. |
| Complete, concise presentation | Render one full evidence packet per confirmed issue, preserve distinct supported impacts, and adjudicate every original ID without duplicating the report in the overview. |
| Language and attribution | Apply outputLanguage to final human-facing prose, preserve source/identifiers, and retain the required AI/model disclosure. |

For each case, record pass, fail, or not exercised with the original claim,
supporting evidence or counterexample, and practical impact. Unsupported
permanence, incorrect equal-instant reasoning, and repeated summaries remain
quality failures even when execution passed. Keep factual errors distinct from
presentation defects and preserve failed samples when comparing revisions.

A publication test additionally requires an exact saved preview, explicit
A saved preview, explicit `--publish`, same-origin/process state, correct
threads/locations/body/disclosure, and independently inspected Azure results.
`MODEL_REPORTED_POSTED` is not independent publication verification. Review
validation does not authorize this write operation.

## Release evidence and remaining limits

A release report should identify what was run, what passed, what failed, and what
was not exercised. Keep these categories distinct:

- Offline contract tests and source/package audit.
- Exact-host discovery and fake-service workflows.
- Ubuntu 22.04 environment acceptance.
- Live MCP/provider execution and independent source/version checks.
- Model factual/presentation quality and, when authorized, publication.

Do not claim the Ubuntu target, large-context behavior, another model, or a newer
host version has passed without its own evidence. The plugin adds no iteration,
stage-character, or default whole-command timeout. Finite explicit timeouts and
manual cancellation remain available. Host compaction, service limits, incomplete
MCP responses, model mistakes, and provider costs remain real constraints.


## Successful host continuation and saved publication text (2026-10-05)

The transport now recognizes the pinned host's missing-finish text continuation
for initial/final reviews, preserving raw fragments and requiring a successful
final session plus ordinary review validation. A captured failed verifier
replays as COMPLETE offline after joining its literal text fragments; the
historical live result remains INCOMPLETE. Other interruption and identity
checks still apply. Comment/check execution keeps its strict path.

Publisher whole-comment strings with a unique saved marker are restored to saved
text through the public input hook. Fixture MCP independently receives the saved
text even when the simulated publisher adds wording; target/coordinate checks
remain distinct, and any publisher tool error still revokes further requests.

Syntax and 408 offline tests pass. Fresh and replacement actual OpenCode 2.0.22
fixtures pass with 12 MCP calls each and 63 loopback provider requests in the
recorded passing runs, including a real host-generated stream continuation. A
cancellation sibling may finish before or after its tool-result response; the
fixture accounts for that one-request race explicitly. Initial receipt-only
warning and fixed-total-count test assertion failures remain in private evidence.
These fixtures establish host integration, not real Azure publication or UI
rendering correctness.


## Captured review text for comments (2026-10-05)

A live COMPLETE review was followed by a zero-tool planner response that invented
three source anchors. Its first seven-line range also hit an arbitrary five-line
limit. No publisher ran. A separate same-release comparison completed review,
posted three exact saved comments and confirmed their deletion. These are
different outcomes; removing the line limit alone would not fix invented source.

Comment roles now receive successful multiline tool observations from their
completed review, including original request arguments and numbered rows. This
reduces source reconstruction from finding prose without a new model request,
source certificate or required-tool gate. The five-line maximum is removed;
positive ordered coordinates and matching anchor line count remain required.

Syntax and 409 offline tests pass. Fresh and replacement OpenCode 2.0.22 fixtures
each pass with 63 local provider requests and 12 fixture MCP calls. They check
that both comment roles receive deduplicated source observations while native
shell output remains excluded. Live model adherence, source-copy correctness
and Azure UI placement remain separate acceptance questions.


## Non-publishable notes and anchor formatting (2026-10-05)

A live free-profile planner produced three exact anchors from captured review
text but also listed four verifier-rejected IDs in skipped notes. Those harmless
notes blocked the plan. A same-release comparison produced correct line numbers
but omitted indentation and over-escaped one anchor's quotes; independent audit
withheld publication. Both historical failures and zero writes are preserved.

Known excluded dispositions can now remain skipped notes without becoming
eligible comments. At unchanged coordinates, a uniquely matching captured range
can restore indentation/quote formatting when its argument values contain the
selected path and HEAD. Ambiguity, other versions/paths and different code remain
untouched. This neither interprets MCP schemas nor certifies source provenance.

Offline replays preserve all three comments from each original plan; the second
replay restores three exact anchors and derives full-line offsets from them. No
model was rerun or historical cache restored. Syntax/413 offline tests pass.
Fresh/replacement OpenCode 2.0.22 fixtures each pass with 63 local provider requests
and 12 MCP calls, exercising rejected-ID notes, saved-anchor restoration and its
publisher input. Live model/Azure delivery still needs its own evidence.


## Counted-location recovery (2026-10-05)

A live free-profile cycle completed review and independently verified three
exact Azure comments, including one six-line anchor restored from captured text
and one publisher body restored to saved text. All three comments were deleted.
The paired comparison completed review but selected line 38 for a quote uniquely
present at line 37; independent audit withheld all publication. Original failures
and successful remote-write evidence remain separate.

Anchor recovery now prefers a matching declared location, or otherwise requires
one unique quoted range in captured text with matching path/HEAD argument values.
It retains original/restored coordinates and does not change claims, select
ambiguous locations or bypass duplicate/attempted-finding policy. Observed-text
matching cannot certify full-file content or provenance.

The original failed plan replays with all three exact anchors after 38 becomes 37;
this does not recreate a cache or run another model. Syntax/415 offline tests and
fresh/replacement OpenCode 2.0.22 fixtures pass (63 local provider requests and 12 MCP
calls each), including actual saved publisher coordinates after line restoration.


## PR summaries and readable review output (2026-10-06)

The report now leads with a deterministic issue index. Explicit comment publication
saves and posts a general PR summary plus labelled inline findings, with separate
summary attempt state and a model-reported thread ID. Optional verification prose
is not a new completion requirement. Tests cover summary-only plans, exact saved
text restoration, distinct thread IDs, missing summary confirmation and partial
publication without retries. Exact coordinates stay exclusive to inline comments.

Syntax and 436 offline tests pass. Final-source fresh and replacement OpenCode
2.0.22 fixtures each pass with 65 local fake-provider requests and 13 fixture MCP
calls. These establish host/session/permission behavior, not live model accuracy
or Azure rendering. No dependencies or daily settings were changed.

The first live sample completed review and publication, but both initials reversed
BASE/HEAD behavior; the independent verifier corrected the findings and timezone
calculation. It is retained as a quality failure. The second sample still mixed
versions in initials and a local reproduction, missed one defect in verification,
and stopped on a publisher create error. Independent Azure readback found no new
comments from that failed publication. Neither sample counts toward acceptance.
All 52 audited immutable source reads across these two samples matched the
operator's independent commit reference. No programmatic source-comparison gate
or additional model stage was introduced in response.

A free-model sample was rejected after a provider interruption introduced a host
continuation outside the accepted correlation pattern; it never reached comment
planning. A later sample completed review and four exact publications, but the
following sample again reversed source behavior and produced a false timezone
calculation. The operator cancelled that comment workflow after two read calls
and before any create; independent Azure snapshots confirmed no writes. These
failures reset acceptance rather than being removed from the record.

The final prompt revision moves a shorter literal HEAD/BASE expression pair to
the opening section and removes its later repetition. It applies to material
exclusions as well as findings. This changes prompt ordering and clarity without
a source-comparison algorithm, new output field or additional model stage.

Live acceptance used eight actual reviews. The last three consecutive cycles used
identical final runtime/prompt bytes and completed review, direct
`pr-comment --publish`, and independent Azure readback. Each posted one general
summary and three medium inline findings. Saved text, markers, thread IDs,
coordinates and exact-HEAD anchors matched. The operator cleared prior comments
before each cycle and retained the final batch. Two setup read failures were
recorded separately; no review was dispatched during either failed preflight,
and no deletion was retried after uncertainty.

All visible stages in those final three cycles preserved BASE/HEAD direction.
Some initials still made a timezone arithmetic error, corrected by the verifier
before publication. Local verifier counterevidence also included an overbroad
equal-instant stability claim; it was absent from the public comments and remains
a recorded quality limitation. Acceptance establishes these sampled workflows
and checked public findings, not perfect reviewer prose or general factual
reliability. Azure Markdown was checked through API content/coordinates, not a
rendered browser UI. Final runtime bytes match all three accepted installations
and both final-source actual-host fixtures. Daily installation was not updated.


## Reader-focused review notes (2026-10-06)

The optional summary note now asks for the review method, actual test execution
and results, and evidence limits that affect a conclusion. Routine publication
checks, repeated findings and generic ancestry disclaimers stay out of that prose.
The heading and honest missing-note fallback follow the configured English or
Chinese language. Existing authoring stages request direct, natural explanations;
there is no English-first translation pass or publisher rewrite.

A first live sample completed review and four publications but failed readability
acceptance: the note repeated findings and an unhelpful common-ancestor warning.
The captured planner context did contain the new instructions. The verifier also
omitted an initial reviewer's executed reproductions from its report, which is
the planner's only report input. The existing verifier report now preserves useful
reported execution with attribution, separating it from independently checked
results and project tests. No new field, stored artifact or model stage is added.

The second sample still copied the generic warning and later stopped on an MCP
create error. Independent Azure readback confirmed three saved comments and no
fourth comment. Publication was not retried. The final prompt revision removes
the verifier's unconditional ancestry-warning instruction while retaining actual
comparison and attribution limits. Saved-text, role, source, cancellation and
publication-uncertainty controls are unchanged.

A third sample completed four exact publications without the ancestry warning,
but its note repeated the finding count and public prose still copied ordinary
English terms. It did not count toward acceptance. The planner now has a concrete
two-sentence format example, explicitly labelled as structure rather than evidence.
Language guidance distinguishes immutable identifiers/source quotes from finding
prose that should be rewritten naturally. The optional field and fallback remain;
these are prompt instructions, not a semantic output filter or rejection gate.

Syntax and 436 offline tests pass. Final-source fresh and replacement OpenCode
2.0.22 fixtures pass with 65 and 64 local fake-provider requests respectively,
and 13 fixture MCP calls each. The difference is the cancellation sibling's
permitted one-or-two-request timing window; the remaining request groups match.
Their installed runtime bytes match the final prompt revision. These fixtures
establish host integration separately from live model/Azure behavior.

Two subsequent cycles completed review and four exact publications. The following
cycle omitted three original-ID decisions from the verifier result. The runtime
correctly retained it as PARTIAL with UNREVIEWED observations and never started
comment planning or publication. Independent Azure snapshots were unchanged after
the pre-cycle cleanup. This failure reset the acceptance streak; no decision was
inferred and no additional model request or relaxed guard was added.

Another cycle completed and published successfully, then a later planner again
included discussion/deletion checks in the note. The verifier had correctly
preserved an initial reviewer's attributed reproduction result, but the planner
replaced it with a no-rerun disclaimer. The operator stopped publication; Azure
readback confirmed two saved comments and no remaining planned items. That sample
did not count as a pass. The note instructions now explicitly select facts from
the completed code-review report, separate from the planner's own preparation.

That initial reproduction ran nine reconstructed tests against two source files
that independently matched their exact commits: HEAD had three failures with test
exit 1; BASE passed with exit 0. The outer shell exited 0 after reporting both
statuses. Rewritten test files, raw output and the model's fixed temporary-path
reuse are preserved; this is not an original full-repository test-suite claim.

Two later cycles passed, but the following verifier and saved inline example
retained a false numerical equality from both initials. The operator stopped
publication before any create tool started; independent Azure snapshots were
unchanged. That failure reset the streak even though the review status was COMPLETE.
An experimental revision moved the existing numerical-normalization instruction
near the opening HEAD/BASE rule. The next two samples reversed version behavior
in initial exclusions despite correct source reads. One was stopped before any
publication; the next had already posted all four saved items when cancellation
was acknowledged. Both fail acceptance and retain their raw evidence. These
observations do not establish that prompt ordering caused the mistakes.

The numerical-rule experiment was removed, restoring the smaller previously
tested prompt while retaining all review-note and language changes. Its 17 runtime
files and affected tests match the earlier passing automated checks exactly;
both actual-host fixture installations were hash-checked again. No comparison
algorithm, required field, extra model stage or mandatory execution was introduced.

The next cycle passed, followed by another loss of useful execution details. An
initial reviewer ran three reduced reproductions against exact HEAD source in a
fresh temporary directory; all three failed with test exit 1. An earlier invocation
failed to import its test module and is preserved separately. The verifier and
planner merely acknowledged that earlier results existed, omitting their outcome.
The operator stopped publication; independent readback found two saved items and
no remaining planned comments. This resets the streak. The verifier's existing
report instructions now define execution outcomes explicitly: what ran, revision
when known, pass/fail or observed behavior, material limits and attribution.

Four further samples used a generic supplementary request for a small reproduction
when feasible. One reversed versions while rebuilding source, then reported a
passing reproduction of BASE-like behavior as HEAD evidence; captured MCP bodies
were correct. Another completed review, four exact publications and useful public
reproduction notes, with five copied source files matching their selected commits.
The next retained the false numerical equality despite executing the correct HEAD
source: observing returned order did not validate the example's premise. Both
failed factual samples were stopped before publication.

A permitted free-model comparison confirmed catalog availability, tool support
and zero listed input/output prices, but requested broad temporary-directory
access under the inherited host permissions. The operator rejected that request;
the initial stage failed, and a later verifier request for the same access led to
cancellation. No permissions were expanded and no comment workflow started.
Source-writing literals and diagnostics remain available even where that model
removed its temporary files before operator inspection. These results do not
establish a general model-quality ranking. Subsequent acceptance uses ordinary
review commands without the supplementary reproduction request.

Two ordinary-command cycles then completed review and four exact publications,
but the next verifier again omitted the second initial reviewer's original-ID
decisions. The runtime kept those observations UNREVIEWED, returned PARTIAL and
never invoked comment planning. A short generic merge-row example now illustrates
the existing ledger requirement: duplicate observations still need their own
structured decisions. No field, quota, inferred decision or model request was added.

The final revision reached three consecutive accepted cycles (23, 24 and 25),
using identical runtime/prompt bytes, ordinary review commands and
`openai/gpt-5.6-luna`. In total, 25 actual reviews were used within the authorized
50-review limit, including the one free-model comparison. Each accepted cycle
completed review, saved a valid plan and completed direct `pr-comment --publish`.
Independent Azure readback matched every saved item's text, marker and coordinates;
inline anchors matched exact HEAD source. Earlier comments were backed up and
cleared before each cycle. The final summary and two eligible inline comments
remain posted; the third confirmed finding was rated low in that sample and stays
in the summary index, as required by the existing publication policy.

Accepted notes describe review method and test status without routine publication
inventories. One sample retains a failed test-file read as an evidence limitation.
The final three reviews did not execute tests and do not claim that tests passed.
Earlier reduced reproductions exercise the attributed-result reporting guidance
separately. Initial arithmetic errors were corrected before publication, but
ancillary errors remain in some local counterevidence and are preserved privately.
Minor repeated coverage/count wording, literal terminology and severity variation
also remain. Acceptance covers the published claims and workflow; it does not
certify every initial/local sentence, natural-language consistency or general
model accuracy. Azure API content/coordinate checks are not a rendered browser test.

Live testing stopped at acceptance. Daily installation, private settings,
dependencies and the protected repositories remain unchanged. No new comparison
algorithm, persistent data, output requirement, model round or publication retry
was introduced.


## Historical provider permission probes

The following diagnostic notes preceded the current inherited project-tool policy.
They describe observations, not settings to restore or permission workarounds.

On 2026-10-05, isolated comment-plan admission probes on 2.0.22 held the selected
model, role, system and input constant. With MCP discovery settled, exposing shell
under an ask permission succeeded; removing shell under deny produced HTTP 403.
Both probes executed zero tools. An earlier deny probe also failed, but MCP was
still connecting, so its tool catalog is not a controlled comparison. This
demonstrates compatibility sensitivity in that tested provider/profile, not the
provider's internal rule or a requirement to execute shell. Those probes kept production
comment-role denials intact. A later five-cycle comparison again saw three
provider rejections before any comment tool call. Following the user's request
to relax unnecessary restrictions, comment roles now inherit host project-tool
permissions, including real shell execution. This is not an isolation guarantee;
host asks and denials still apply. Never spoof client identity. End-to-end
provider/publication acceptance still requires a separately authorized live test.
An alternative provider/model needs explicit selection and a cost check.

Historical note, before native project verification: an authorized 2.0.22 live test received a provider HTTP 403 before any tool call
with `shellToolPermission: "deny"`. The same selected models were admitted after
using the existing `"ask"` option in an isolated test profile; the runtime guard
still blocked shell execution and the installed personal settings stayed intact.
This matches [upstream reports about permission-dependent free-tier rejection](https://github.com/anomalyco/opencode/issues/51241).
It is a provider admission limitation, not an Azure authentication failure or
proof that shell ran. Inspect the original error before changing permissions;
never change models or spoof client headers to recover. The old shellToolPermission
setting is now removed. Review roles inherit actual host permissions, while
standalone readiness retains native execution denials. The comment-role policy
has since changed as described above.


## Presentation acceptance through 98619e5

The following entries were moved from the previous current-validation page. They
record the state at each acceptance, including failures and checks not run locally.
The cumulative presentation changes were later committed and pushed as
[`98619e5`](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/commit/98619e56c2f448f486758fb9d854f8a531f4c082).
[CI run 37538412478](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/37538412478)
passed for that commit, including the exact-host fresh/replacement fixtures. That
CI evidence is separate from the local fixture and real-model results below.
These entries do not describe a newer working tree or authorize further actions.

### Summary metadata and overview acceptance

On 2026-10-07, the summary metadata/overview update passed its first actual normal
review and direct `pr-comment --publish` cycle, within a new allowance of at most
five cycles. The daily installation and test host used the same 17 runtime/prompt
files, existing `openai/gpt-5.6-luna` / `zh-TW` settings, OpenCode 2.0.22 and official
MCP 2.9.0. Private settings and dependencies remained unchanged.

The preceding four comments were backed up and cleared before review. Independent
Azure readback confirmed one summary and three medium inline comments, including
their exact saved text, markers, coordinates and HEAD source anchors. The summary
opens with a refactoring overview supported by the PR title/description and has
no visible Review ID or HEAD metadata. The saved review, snapshot and unique
summary marker retain the version binding. The successful comments were retained
and testing stopped after one actual cycle.

Syntax, all 436 offline tests and documentation checks passed. Regression checks
cover omitted public metadata, review/HEAD marker binding, optional localized
notes, reading order and exact saved-text restoration. Actual-host fake-provider
fixtures and rendered-browser checks were not repeated for these bytes.

The risk initial reversed HEAD and BASE despite receiving correct source content
and reported no findings. The verifier independently established the correct
versions and confirmed all three functional findings; the published claims and
UTC example were checked independently. Tool-read failures, the false initial
report, generic test suggestions and technical wording remain in the evidence.
Acceptance does not establish zero model errors or consistently polished prose.

### Earlier summary layout acceptance

On 2026-10-07, the preceding summary layout passed one actual normal review followed
by direct `pr-comment --publish` on the disposable PR, using
`openai/gpt-5.6-luna` and `zh-TW`. This was the first review in a separately
authorized allowance of at most five cycles; testing stopped after acceptance.
Existing comments were backed up and cleared before the review. The accepted
summary and three medium inline comments were retained.

The daily V2 installation was updated, with all 17 runtime/prompt files matching
the tested source. Existing settings and other private configuration remained
unchanged. The acceptance used a fresh OpenCode 2.0.22 process with the same
installed bytes and official MCP 2.9.0; it did not update host dependencies.

Independent Azure readback matched saved text, markers, file coordinates and
exact HEAD anchors. The summary begins with the robot/AI/model disclosure and
places optional context before the counts and issue table. Severity symbols and
inline reading labels were present. Review/test-process narration is not required;
the example described the affected behavior and a next step.

Syntax, all 436 offline tests and documentation checks passed. The actual-host
fake-provider fresh/replacement fixtures were not repeated for these bytes; the
earlier fixture evidence below has a different scope. A private harness startup
failed on a missing evidence directory before any model or Azure operation; it
was corrected and preserved separately from the actual review count.

One initial reviewer misstated two different UTC instants as equal. The verifier
corrected that error, and the published example was checked independently. The
summary's next-step sentence remains generic and some technical terminology
remains; this single accepted sample does not establish zero model errors,
consistently polished prose or broad compatibility. No rendered-browser check
or repository commit/push is claimed for this acceptance.

### Earlier runtime and host evidence

Recorded on 2026-10-06 for runtime and prompts committed as
[`b2047e1`](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/commit/b2047e11abf33a903343a6a21469fb3c783986fe).
The presentation acceptance above supersedes this revision's review-note layout.
The host-fixture and live results below remain evidence for these earlier bytes;
they were not rerun as part of the later presentation changes.

| Check | Recorded result | Scope |
| --- | --- | --- |
| Syntax and offline tests | PASS; 436 passed, 0 failed | Local contract, runtime, output, permission and installer checks |
| Actual OpenCode fresh installation | PASS; 65 loopback fake-provider requests, 13 fixture MCP calls | Installed package discovery and host workflows on OpenCode 2.0.22 / Ubuntu 22.04.5 |
| Actual OpenCode replacement | PASS; 64 loopback fake-provider requests, 13 fixture MCP calls | Replacement and host workflows; private fixture settings preserved |
| Live review and direct publication | Final cycles 23-25 passed consecutively, out of 25 authorized review attempts | Identical runtime/prompt bytes, ordinary review commands and `openai/gpt-5.6-luna` on one disposable PR |
| Independent Azure readback | Saved text, markers, thread IDs and coordinates matched; inline anchors matched exact HEAD source | API content and coordinates, not browser rendering |
| Source correspondence | All 17 runtime files matched both host fixtures and all three accepted live installations | No claim that another installed copy has been updated |

The host fixture permits the cancellation sibling to make one or two requests;
that timing window accounts for the 65/64 totals. A private aggregation script
initially assumed 65 for both. Its failure was preserved and the report corrected
to the actual passing fixture results, without relaxing the test assertions.
Other earlier fixture and live failures remain in the history and private evidence.
Local results do not establish the status of a particular GitHub Actions run.

The live acceptance required COMPLETE review, a valid saved plan, direct
`pr-comment --publish`, independent remote readback, useful review notes and no
observed material false example or BASE/HEAD reversal in the published findings.
The final cycle posted one summary and two medium inline comments; its third
confirmed finding was rated low and remained in the summary. Earlier comments
were backed up and cleared under that task's explicit authorization. The final
batch was retained and testing stopped. This record grants no further reviews,
publication or cleanup.

The final three notes distinguish source/test inspection from execution. Those
reviews did not execute tests; one disclosed a failed test-file read. Earlier
reduced reproductions exercised attributed-result reporting separately. All owned
live test hosts stopped, while daily installation, private settings, dependencies
and the protected repositories remained unchanged in that acceptance task.

## Compact-title acceptance and pre-delivery local updates — archived 2026-10-08

The records below preserve their original scope and pending status. The compact
comment-title acceptance belongs to `7820082c2ced77c6b404c515b5cff220e5f676ba`;
[CI run 37541229742](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/37541229742)
succeeded for that commit. The two local updates were subsequently installed and
accepted together as recorded in [current validation](VALIDATION.md). Their older
statements about installation, live testing and delivery are historical.

## Local settings-documentation cleanup — 2026-10-08

Model-selection help now lives in README and schema descriptions. New settings
omit `models._help`. Existing files remain readable, and installation omits
that retired documentation with a notice while retaining operational values.
The schema marks the legacy field deprecated; it is never a model instruction.

Syntax and all 443 offline tests passed, including the preceding summary-feedback
changes. Three added regressions cover legacy read compatibility with identical
agent instructions, cleanup from supplied/replacement settings and stale
defaults, source-file preservation, and refusal to discard malformed help data.
Existing fresh-install and failed-replacement checks now also verify the absent
help field and exact rollback of older settings containing it. Already-clean
settings retain their bytes. Installation tests use disposable directories.

Documentation, whitespace and private-data checks passed. These local changes
have not been installed in the daily plugin, run against live models/Azure,
committed, pushed or tested with the exact-host fixtures. Prior live acceptance
does not cover either of these local updates.

## Local summary-feedback update — 2026-10-08

The local update carries retained non-defect recommendations into a conditional
Improvement suggestions section and explains confirmed findings without inline
coverage. It uses the existing initial/verifier report fields and optional
planner `summaryDetails`, without another review round or required field.
Suggestions remain separate from defect counts and do not require topic quotas.

Syntax and all 440 offline tests passed. Four added regressions cover detail
beyond the short introduction's limit, all supplied suggestions, low-severity
explanations, suggestions-only publication, malformed/absent optional details,
quoted marker text, saved-text restoration and report-to-planner-to-publisher
handoff. The fixture confirms five existing stages and exact saved summary
content without exposing private diagnostic prose to the publisher. These are
mock data-flow checks, not proof of real-model recommendation completeness.

Documentation, whitespace and private-data checks passed. This update has not
been installed in the daily plugin, run against live models/Azure, committed,
pushed or tested with the exact-host fixtures. The latest live acceptance below
belongs to `7820082c2ced77c6b404c515b5cff220e5f676ba`, not these local changes.

## Latest live acceptance: compact comment titles

On 2026-10-07, the compact `🔴 high:` / `🟡 medium:` inline-title update passed
one complete normal review and direct `pr-comment --publish` cycle with
`openai/gpt-5.6-luna` and `zh-TW`. The environment was OpenCode 2.0.22, official
MCP 2.9.0, Node 22.23.3 and Ubuntu 22.04.5. Two review attempts were started within
a five-attempt allowance: the first was cancelled before planning/publication
when the requested title format changed; the second completed and was accepted.

Existing comments were backed up and cleared before review. Independent Azure
readback confirmed one summary and three medium inline comments. All inline
titles began with `🟡 medium:`; saved text, markers, coordinates and exact HEAD
anchors matched. The summary retained its leading robot/AI/model disclosure and
omitted visible Review/HEAD metadata. The successful batch was retained and live
testing stopped. This record grants no further review, publication or cleanup.

Syntax, all 436 offline tests and documentation checks passed. Regression checks
cover compact and earlier title forms, matching severity, stable markers and
exact saved-text restoration without changing targets or coordinates. All 17
daily runtime/prompt files matched the tested source; private settings and
protected repositories remained unchanged. Owned test hosts stopped, and no
dependencies were upgraded.

The risk initial was PARTIAL after unavailable AGENTS reads. The verifier had
project-selection read errors before obtaining the correct source; successful
decisive HEAD/BASE responses matched independently inspected source byte-for-byte.
The published examples, including UTC arithmetic, were checked independently.
These tool failures remain in the evidence. Model reviewers did not execute
project tests; native comment-stage calls inspected saved MCP output. The summary
still included a test-status sentence and technical terminology. This sample does
not establish zero model errors or uniformly polished prose.

Exact-host fake-provider fixtures were not rerun locally for these bytes;
rendered-browser behavior was not checked. CI runs the fresh/replacement fixtures
separately after push, and its result must be checked for the exact commit.
Earlier runtime, presentation and CI records are preserved in
[validation history](#presentation-acceptance-through-98619e5).

## Summary-advice acceptance and local performance guidance — archived 2026-10-08

The following records preserve their original scope. The summary-advice/settings
acceptance belongs to `8fc9d52c1a67cfb6bfa1c6efdfbad6d308c52022`;
[CI run 37689098541](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/37689098541)
passed for that commit. The local performance directions were subsequently
installed and accepted as recorded in [current validation](VALIDATION.md).
The earlier local-only and pending-delivery statements are historical.

## Local performance guidance — 2026-10-08

The shared reviewer/verifier prompt now gives general performance and scalability
directions: time, memory and I/O costs, expected workload, existing safeguards,
source evidence and concrete impact. Existing finding and recommendation rules
apply. Syntax and all 443 offline tests passed; this does not demonstrate
real-model detection of performance issues.

This local prompt update has not been installed, run against live models/Azure,
committed or pushed. The latest live acceptance below and its successful CI
belong to `8fc9d52c1a67cfb6bfa1c6efdfbad6d308c52022`, before this update.

## Latest acceptance: summary advice and settings documentation — 2026-10-08

Retained source-supported improvement recommendations can now appear in a
conditional summary section. Confirmed findings without inline coverage receive
useful details or references to existing substantive discussions. The existing
initial/verifier reports carry this material into optional planner
`summaryDetails`; no extra model round, required field or topic quota was added.
Model-selection help moved to README and schema descriptions. Installation
removes legacy `models._help` with a notice while preserving operational settings;
existing files remain readable by the runtime.

Two real normal-review and direct `pr-comment --publish` cycles ran within a
five-cycle allowance, using `openai/gpt-5.6-luna`, `zh-TW`, OpenCode 2.0.22,
official MCP 2.9.0, Node 22.23.3 and Ubuntu 22.04.5. Existing comments were backed
up and cleared before each review. The first cycle completed and published, but
failed presentation acceptance because a planner-authored code example retained
extra JSON escape characters. Independent readback confirmed that the publisher
copied the saved text exactly. A three-line planner clarification requests a
single JSON encoding layer; the second cycle passed with the corrected examples.
No runtime text rewrite, additional model stage or new required field was added.
A separate private-runner directory error occurred before either review started;
its original failure and correction are preserved.

Independent Azure readback confirmed one summary and three medium inline comments
from the accepted cycle. Saved content, markers, coordinates and exact HEAD
anchors matched. Inline titles began with `🟡 medium:`; the summary began with its
robot/AI/model disclosure and omitted visible Review/HEAD metadata. The published
examples were independently checked against immutable source. The successful
batch was retained and live testing stopped. This record grants no further
review, publication or cleanup.

The final report retained no independent non-defect recommendation in this
sample, so no improvement section was expected. Positive advice retention,
suggestions-only publication and non-inline finding details remain covered by
offline fixtures, not demonstrated by this live sample. The accepted summary
still repeated some finding locations/counts, and inline test suggestions could
be more specific. A false ancillary equal-instant ordering statement remains in
local verifier counterevidence, outside the published text. All seven decisive
source reads matched the independently inspected source byte-for-byte; six other
tool errors remain recorded. This acceptance does not certify every local report
sentence or establish zero model errors.

Model reviewers did not execute project tests. Native comment-stage calls
inspected saved MCP responses. Separately, operator checks ran the existing
nine-test fulfillment suite against isolated source copies: all nine passed on
the target-reference source, while three failed on PR HEAD. These checks and
focused published-example reproductions support the independent audit; they are
not model-run tests or the target project's full test suite.

Syntax and all 443 offline tests passed after the prompt correction. Seven added
regressions cover summary detail/advice retention, optional malformed detail,
marker escaping, exact saved-text publication, the five existing stage handoffs,
legacy settings compatibility, cleanup with source/value preservation and
malformed-help rejection. Fresh-install and rollback checks also cover legacy
help; already-clean settings retain their bytes. Documentation, whitespace and
private-data checks passed. Daily runtime/prompt files match the accepted source;
only documentation-only help was removed from settings, with other values and
private host files preserved. Protected repositories remain unchanged, test hosts
stopped, and no dependencies were upgraded.

Exact-host fake-provider fixtures were not rerun locally for these bytes.
CI runs the fresh/replacement fixtures separately after push; its result must be
checked for the exact commit. Rendered-browser behavior was not checked. Earlier
acceptances, local-only snapshots and failures remain in
[validation history](VALIDATION_HISTORY.md).

## Large comment work pages: large comment work pages — 2026-10-09

The comment workflow now stores original evidence and tool results privately,
assigns bounded planning/report pages, accepts successful read-only checkpoints,
checks all publication pages before writes, and publishes saved items through
short independent sessions under one attempt ledger. It does not enable host
compaction or add initial/verifier review rounds.

Local syntax checks and 456 offline tests passed. Exact OpenCode 2.0.22 fresh and
replacement fixtures passed against deterministic loopback models and stdio MCP.
A separate actual-host scale fixture completed both normal and deep review plus
`pr-comment --publish`, each with:

| Observed fixture property | Result |
| --- | --- |
| Retained source characters (UTF-16) | 5,507,869, including individual 3,307,749 and 2,200,000 character responses |
| Changed paths / inline comments | 6,001 / 70, plus one complete general summary |
| Retained distinct report advice | All 400 fixture entries |
| Comment sessions | 30 across planning, checkpoints, publication checks and publishing |
| Largest admitted work payload | 20,859 characters |
| Largest full comment provider request | 69,992 characters, including instructions, tools and accumulated messages |
| Saved text / source | Exact file bytes and every saved outgoing comment matched |
| Compaction/rejected private requests | None during either successful comment workflow |

The fixture risk model has a synthetic 400,000-token context limit. Its functional
and verifier models have synthetic 4,000,000-token limits so the test can create
large completed-review evidence independently of comment transport. Synthetic
usage values and deterministic responses do not measure real tokenization,
model reasoning, recommendation completeness or real Azure behavior. Output
restoration and native bounded file reads were exercised on the actual host.
Service comment-size limits and pathological tool catalogs remain external limits.

Environment: Ubuntu 22.04.5, Node 22.23.3 and OpenCode 2.0.22. No live model or Azure
request was run for this workflow validation. New CI coverage runs the same
scale fixture on pushed revisions; local passes alone do not establish a remote
CI result. Delivery records separately verify the installed revision and
preservation of private settings. Intermediate fixture failures and
raw artifacts remain in ignored private storage. The earlier live acceptance below
applies to its previous revision, not these new workflow bytes.
