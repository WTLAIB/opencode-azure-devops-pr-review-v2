# AI development guide

This repository targets the OpenCode V2 plugin API (tested with the
`@opencode/cli` release that `TESTED_HOST_VERSION` in `src/host.mjs` names), the
Azure DevOps Services REST API (api-version 7.1) and Ubuntu 22.04. Public
source and documentation use English. Follow the user's conversation language
and current authorization scope.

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

A rule that a check can hold is stated by that check: `npm run check`,
`npm test` and the host fixtures are where it stands. A test's title says the
rule it holds; the tests of a source file are in `tests/` under its name,
those of `runtime.mjs` in `tests/runtime-*.test.mjs`. This file and the area
files under `docs/rules/` state what no check holds: authorizations, judgment,
reasons, stated limits and where things are.
[The architecture](docs/ARCHITECTURE.md) describes each mechanism with its
conditions (its cases and exceptions, the host versions it rests on and its
limits): read a mechanism's section before changing or reviewing it, and
before describing what it guarantees. Where a rule ends in "The conditions:"
and a link, the linked section is part of the rule; write a new condition
there. A defect that comes back becomes a check, not a sentence here.

The rules of seven areas are in files of their own under `docs/rules/`. Read
an area's file in full before changing or reviewing anything the area covers,
and before describing what it guarantees; where it is unclear whether a change
touches an area, read its file. A new rule goes into its area's file, and into
this file only where it belongs to no area. Keep the table current when an
area gains a subject or a source file.

| Area | Its rules are about | Source files they chiefly concern |
| --- | --- | --- |
| [Authorization](docs/rules/authorization.md) | What starts a private session and what it may run; the conversation and its current review; settings; private agents and shell; the reach of `/pr-comment` and `/pr-stop` | `runtime.mjs`, `config.mjs`, `setup.mjs`, `host.mjs`, `store.mjs`, `session.mjs`, `attribution.mjs`, `tui-setup.mjs` |
| [Persistence and privacy](docs/rules/persistence.md) | Saved reviews and the pages of a large private value; the private state directory; a run's record, its sessions and their deletion; what diagnostics may record | `store.mjs`, `comment-data.mjs`, `runtime.mjs`, `host.mjs`, `diagnostics.mjs`, `comment-work.mjs`, `review-tools.mjs`, `review-work.mjs`, `attribution.mjs` |
| [Private sessions](docs/rules/private-sessions.md) | What a private session is told; the tools a request lists; whose messages a turn may receive; where a turn begins and ends; what a session read | `host.mjs`, `session.mjs`, `runtime.mjs`, `review-tools.mjs`, `review-work.mjs`, `config.mjs` |
| [Publication](docs/rules/publication.md) | Posting comments: a PR that moved, automatic publication and what it holds back, a person's adjustments, one comment for several places | `comments.mjs`, `comment-work.mjs`, `attribution.mjs`, `azure.mjs`, `runtime.mjs`, `diff.mjs`, `store.mjs`, `prompts/comment-plan.md` |
| [Reviews made with `--since`](docs/rules/since.md) | What a `--since` review builds on and what becomes of the earlier findings; what every completed review says of wrapping the PR up; the limits of both | `since.mjs`, `wrap-up.mjs`, `fix-check.mjs`, `review-work.mjs`, `comments.mjs`, `attribution.mjs`, `azure.mjs`, `diff.mjs`, `output.mjs`, `runtime.mjs`, `comment-work.mjs` |
| [Terminal panel](docs/rules/terminal-panel.md) | What the panel shows and sends: its steps, clicks and keys; the notices and receipts it reads; what the package ships | `tui-model.mjs`, `tui-actions.mjs`, `tui-view.jsx`, `attribution.mjs`, `runtime.mjs`, `comments.mjs`, `output.mjs`, `session.mjs` |
| [Setup](docs/rules/setup.md) | `/pr-setup`: its rows and dialogs, the token and a first setup | `setup.mjs`, `tui-setup.mjs`, `tui-view.jsx`, `azure.mjs`, `runtime.mjs`, `config.mjs`, `tool-queue.mjs` |

**Deterministic facts are code; judgment is model work.**
- Never log, echo or persist the PAT, and send it only to the organization's
  REST endpoint. `azure.proxy`, `azure.caFile` and `azure.verifyTls` shape
  only that connection; never show proxy credentials.
- Models read the repository only through the read-only tools in
  `review-tools.mjs`. A private role sees an explicit allowlist of tools, and
  an ordinary session never sees AZPR's tools.
- Models review, compare, rate, judge whether an earlier finding was fixed and
  plan comment text. They never write to Azure DevOps.

**Every mode runs one pipeline and differs only in its models.**
- With `--since` every mode runs a fix check beside its passes.
- Add mode-specific or pass-specific instructions only with a measured
  benefit: deep-only prompt text and the split into a functional and a risk
  reviewer were both removed after runs showed no gain over repeating one
  reviewer prompt.
- Judge a change to a prompt, a stage or a check on models of the strength
  people review with. Never add prompt text, a check or a stage to steady a
  weaker model: that cost falls on every review.

**No stage verifies a finding, and every review says so.**
- Never present findings as verified.

**Duplicates: the runtime removes identical records; a model merges repeated reports.**

**A blind rating sets the final severity.**
- It reads the code because, rated from the text alone, a third to three
  fifths of the findings called high were not, depending on whose labels
  decide (docs/VALIDATION.md).
- It is on by default on the evidence of one run (docs/VALIDATION.md): keep
  the default under review.

**Keep useful work; degrade per item.**
- Never invent a decision, evidence or a location.
- A handler whose work is given up says so (`abandoned`), and the stage asks
  it before every further turn: no correction and no follow-up is asked for
  work that will not be used.
- A stage tells its handler of a failure that no new session will be tried
  for (`failed`) the moment it knows, before it awaits anything: the cleanup
  of the failed session takes time in which another stage would still ask.
- Each stage's handler says which answers it can use (`usable`: a reviewer
  answer that reviewed a file or holds a usable finding, a duplicate check
  that returned its list of merges, a rating that rated a finding, a fix check
  that settled a finding, a grouping or planning page that parsed).
- What Azure DevOps lists as changed after a review is advice for a person:
  no model of AZPR's is given it, also not the reviewers of a later review
  made with `--since`.

**Bounded, recoverable execution.**
- There is deliberately no default whole-run timeout and no per-stage step
  cap; see the roadmap's Deferred section before adding either.

**Compatibility.**
- A new host response shape or constant goes into `host.mjs`. Detect
  capabilities; do not assume them. Code and documents carry nothing that only
  an earlier host than the earliest supported one needs.
- Date a host behaviour that AZPR relies on as "OpenCode A to the tested
  version"; one that ended gets a closed range. Keep a measurement as measured
  ("measured on 2.3.0 and 2.4.1") and a change between two releases with both.
  Of a change that every supported release has behind it, the pages a person
  installs and works by say what holds now, without the releases.
- A move of the tested version checks every row of VALIDATION's table of
  dated host behaviour again; the table is changed in place. The study of the
  new release covers every release since the tested one, and VALIDATION
  records it.

## Verification and delivery

Run `npm ci` once, then `npm run check` and `npm test`. A change to hooks,
sessions, tools, Azure access, publication, package entry points, setup, the
settings path, the terminal part or the text of notices and receipts also
needs host fixture runs: [CONTRIBUTING](CONTRIBUTING.md#work-locally) says
which and holds their commands. Before changing what a fixture expects of the
host, and when one of their steps fails on another OpenCode, read
[what the fixtures hold](CONTRIBUTING.md#what-the-host-fixtures-hold).
A replacement by the installer that is interrupted rolls back like one that
failed; no test interrupts one.

Fake-service fixtures and live Azure/model runs establish different claims;
record exact versions, environment and limitations in `docs/VALIDATION.md`. A
superseded validation page leaves `main` as it was written, and
`docs/VALIDATION_HISTORY.md` links it in the last commit that held it; never
rewrite an earlier result.

A release says each thing once; a rule's conditions stand in one document, and
the others link it. `docs/RELEASING.md` lists what a release writes and about
how long each piece is.
