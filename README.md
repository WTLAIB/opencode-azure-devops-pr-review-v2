# Azure DevOps PR Review for OpenCode

[![CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/workflows/ci.yml?query=branch%3Amain)
[![npm](https://img.shields.io/npm/v/opencode-azure-devops-pr-review)](https://www.npmjs.com/package/opencode-azure-devops-pr-review)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Tested with OpenCode 2.6.7](https://img.shields.io/badge/OpenCode-2.6.7%20tested-blue)](docs/VALIDATION.md)

**Review Azure DevOps pull requests from a URL. No checkout required.**

Use your own OpenCode models to review code, inspect the proposed comments,
and choose what gets published. No MCP server or CI pipeline setup is required.

On two public benchmarks, 0.5.0's default two passes found about as many
issues as 0.4.6 at 58% to 83% of the cost, and on Martian's Code Review Bench
more of the listed issues than any of the 21 tools on its dashboard
([benchmark results](#benchmark-results)).

AZPR is an independent community project. It is not built by or affiliated with
the OpenCode team.

[Get started](#your-first-review) · [Benchmark](#benchmark-results) ·
[19-second recording](#watch-the-workflow) · [Full demo](docs/DEMO.md) ·
[Documentation](#documentation)

## See the review in Azure DevOps

Findings include a source location, evidence and a suggested fix. Preview the
planned comments in OpenCode, then publish them as inline comments and a PR
summary.

[![Actual Azure DevOps inline comment on fulfillment.py: the stock is deducted inside the loop that validates a batch; the high finding explains that a failed batch leaves stock partially deducted, cites evidence and suggests a fix, and the disclosure line names the review method.](docs/assets/azure-inline-review.png)](docs/assets/azure-inline-review.png)

*Actual output on a dedicated test PR with seeded defects, published by the
AZPR 0.5.7 release candidate after a person left one finding out and lowered
another ([the recording](docs/DEMO.md#adjust-findings-before-publishing)). The
image joins cropped excerpts of the diff and the comment, with identifying UI
removed; code and review text are unchanged. It shows the output format, not
review accuracy. Click the image to enlarge, or
[read the pictured comments and capture details](docs/DEMO.md#actual-azure-devops-comments).*

<details>
<summary>See the complete PR summary from the same review</summary>

[![Actual Azure DevOps PR summary: one high, zero medium and one low finding, with a review note, a finding index pointing to fulfillment.py lines 22-24 and 29, and the reviewed source commit.](docs/assets/azure-review-summary.png)](docs/assets/azure-review-summary.png)

The summary keeps the full finding index in one place. Like the image above, it
is an actual capture excerpt with identifying UI removed and its text unchanged.

</details>

## Watch the workflow

[![Real OpenCode run: a review starts and a panel beside the conversation lists its sessions, each row beginning with its state, with a step at its foot that stops the run; the panel then shows the report and the comment preview rendered, with a scroll bar at its edge and the next steps at its foot; the preview is scrolled with the wheel, the bar's thumb and its track, and the findings are shown as a list.](docs/assets/terminal-panel-teaser.gif)](docs/DEMO.md#the-terminal-panel)

*A 19-second edit of a real OpenCode 2.4.2 session with the AZPR 0.5.8 release
candidate on a dedicated test PR: two reviewers on each of two parts of the
changed files, then the severity rating, and the preview scrolled with the
mouse. Waiting time is shortened, so the length is not the review duration.
[Recording details and other walkthroughs](docs/DEMO.md), among them
[adjusting findings before publishing](docs/DEMO.md#adjust-findings-before-publishing).*

## Your first review

1. Install the npm package using OpenCode's plugin manager (already installed?
   see [upgrading](#upgrading); behind a company proxy, see
   [company networks](docs/ENTERPRISE.md#company-networks) first):

   ```sh
   opencode plugin add opencode-azure-devops-pr-review@0.11.0
   ```

2. In OpenCode's terminal UI, type `/pr-setup`. Dialogs ask for your Azure
   DevOps organization, a proxy if your network needs one, your token (PAT) and
   a model. AZPR checks the token with Azure DevOps, saves it in a file only
   you can read, and is ready at once: no restart. The
   [quickstart](docs/QUICKSTART.md#3-set-azpr-up-opencodes-terminal-ui) walks
   through it with a recording of the dialogs; in another client, such as the
   desktop app, see
   [without the terminal UI](docs/QUICKSTART.md#without-the-terminal-ui).
3. In one OpenCode conversation, check access, then review:

   ```text
   /pr-check https://dev.azure.com/YOUR_ORG/YOUR_PROJECT/_git/YOUR_REPO/pullrequest/123
   /pr-review https://dev.azure.com/YOUR_ORG/YOUR_PROJECT/_git/YOUR_REPO/pullrequest/123
   ```

Replace the sample URL with your PR. Wait for `/pr-check` to report `READY`
before starting the review; it uses no model. The review runs two independent
passes of the model you chose, each checking its own findings against the
source, then merges what both reported and rates the severities; nothing
verifies a finding after its reviewer. If the completed review has findings to
comment on, a **comment preview** follows in a separate, cancellable run and
shows the comments as they would be posted. **Nothing is posted by these
commands** unless you set `afterReview` to `publish`. Previewing comments also
uses a model; add `--no-comment` after the URL for a review without a preview.
For a lighter first pass, use `/pr-quick <PR URL>`: the same review with one
pass. Every command answers `--help` with its options, without a model.

In OpenCode's terminal UI a [panel](#terminal-panel) opens beside the
conversation: it shows the report and the preview rendered, and at its foot
what you can do next, without typing a command. While the review runs that is
**Stop this run…**. After the preview, pick **Post N comments…** there, or
leave findings out first with **Adjust findings…**. Stopping and posting
always ask once more.

<details>
<summary>Optional: adjust findings and publish after reading the preview</summary>

Before publishing, you can leave findings out or change their severity, using
the finding IDs the preview and the report show:

```text
/pr-comment --exclude F-1,F-2                     leave two findings out
/pr-comment --severity F-3=low,F-4=medium         change two severities
/pr-comment --exclude F-1,F-2 --severity F-3=low  both in one command
```

Adjusting runs comment planning again with a model. Read the whole new
preview, then publish from the same conversation with `/pr-comment --publish`.
See [adjusting findings](docs/COMMENTING.md#adjusting-findings-after-a-preview)
for the rest.

</details>

## Why AZPR?

- **Control what gets posted.** Read a preview, exclude findings or change
  severity, then inspect the newly planned comments. The original review stays
  intact. Publication rechecks the PR head, places each comment where the
  code it quotes is now (or leaves it out when that code changed), skips
  matching comments and reads new comments back; automatic publication is
  opt-in.
- **Read beyond the diff.** Reviewers can follow definitions, callers and
  tests at the selected PR commit, without a local checkout or an Azure Code
  Search index.
- **Review more than once.** Each model you list for a mode is one pass: an
  independent session that reviews every changed file and checks each of its
  findings against the source it read. Passes do not see each other's work. A
  duplicate check merges what they report twice, and a rating that reads the
  code puts the findings on one severity scale.
- **After a push, see what is left.** `--since` builds on the last review of
  the PR: it says which findings are fixed, partly fixed or still there,
  reviews the files that changed and posts no comment twice. Every completed
  review says whether the PR can be wrapped up, and what is in the way.
- **Know what was checked.** No stage verifies a finding after its reviewer,
  and the report, the receipt and every posted comment say so. More passes
  find more; they do not make a finding more certain.
- **Use the models you already have.** One model is enough to start. List it
  twice for two passes, give a second vendor's model a pass of its own, or
  keep stronger models for selected PRs with `/pr-deep`.

For company networks, configure a proxy and additional CA certificates for
AZPR's Azure requests; model-provider connections stay in OpenCode. Content
search downloads a bounded repository archive into memory, source context goes
to your selected model providers, and review records are saved locally. See
[team setup and data handling](docs/ENTERPRISE.md) and
[content-search limits](docs/AZURE_DEVOPS.md#who-calls-what).

## Choose a review

Every mode runs the same review: reviewer passes, a duplicate check, a
severity rating, then comment planning. The modes differ only in the models
you list for them.

| Command | Best starting point | What runs |
| --- | --- | --- |
| `/pr-review` | The everyday review | One pass per model of `models.review.reviewers`. A first setup lists your model twice: two passes. |
| `/pr-deep` | Important or risky changes | The same review with the models of `models.deep.reviewers`: stronger models, a higher variant or more passes. Off until you list models there. |
| `/pr-quick` | Small or routine changes, or a first look | The same review with the models of `models.quick.reviewers`, usually one pass of a fast model. A first setup lists your model once; an empty list leaves it off. |

All three modes use the same Azure comment layout and the same disclosure
line. Each reviewer checks its own findings against the source, and the
runtime checks only their form and source. No stage verifies a finding
afterwards, so a finding can be wrong and a defect can be missed. A finding
that two passes reported is one finding after the duplicate check; it is not
confirmed by that. See [model configuration](#configuration) for how to choose
the lists.

What a review starts, and what that means for cost, is in
[sessions, model requests and cost](docs/REVIEWING.md#sessions-model-requests-and-cost).

### After a push: review what changed (`--since`)

When the PR gets new commits after a review, add `--since` to the same
command:

```text
/pr-review <PR URL> --since
/pr-review --since              the PR of this conversation's current review
```

AZPR builds the new review on the latest saved review of that PR made with
the same command, models and output language. The report says first which of
its findings are fixed, partly fixed or still there, then what is new. That is
a model's reading of the code: AZPR checks that it names lines that changed,
runs no test and closes nothing on the PR. Only the files that changed are
reviewed (every file where one left the PR), a finding keeps its ID, and a
comment already on the PR is not posted twice. Where it cannot build on that
review, it says so and reviews nothing. See [what `--since` does, and when it
refuses](docs/REVIEWING.md#after-a-push-review-what-changed---since).

Every completed review opens with whether the PR can be wrapped up: which high
and medium findings are in the way, which files or commits nobody reviewed,
and what is only listed. It is a count of what the review found, and no
approval. **Review new commits…** in the terminal panel starts the next round.
See [round by round](docs/REVIEWING.md#round-by-round-what-is-left-and-when-to-stop).

## Benchmark results

0.5.0 was scored on two public benchmarks with each benchmark's own judge,
against 0.4.6 with the same model. We ran the judging pipelines ourselves, so
these are not leaderboard results; the method, the noise and the limits are
in the [validation record](docs/VALIDATION.md).

- **ReviewBench** (24 pull requests, GPT-6.2 Sol): the default two passes
  found about as many reference issues as 0.4.6 at 58% of its cost.
- **Martian's Code Review Bench** (50 pull requests, `/pr-deep` with two
  passes of Claude Opus 5.5): the highest recall, 73.4%, of the 21 tools on
  its dashboard, at 83% of 0.4.6's model cost. Its F2 would rank 6th: every
  finding goes to a preview for you to choose from, so precision is low
  ([why](docs/VALIDATION.md#why-precision-is-low)).

| Tool | Issues found (recall) | High and Critical found | Comments on the benchmark's list (precision) | F2 |
| :--- | ---: | ---: | ---: | ---: |
| **AZPR 0.5.0 (`/pr-deep`, two passes of Claude Opus 5.5)** | **73.4%** 🏆 | **80.3%** 🏆 | **29.9%** | **56.9** |
| copilot-v2 | 66.5% | 71.2% | 38.5% | 58.0 |
| cubic-v2 | 65.8% | 72.7% | 61.5% | 64.9 |
| augment | 65.2% | 74.2% | 59.5% | 64.0 |
| qodo-extended-v2 | 64.6% | 74.2% | 67.1% | 65.1 |
| qodo-v2 | 62.0% | 71.2% | 55.4% | 60.6 |
| coderabbit | 59.5% | 63.6% | 32.6% | 51.1 |

*Data as of 2026-11-25: AZPR 0.5.0 from npm on OpenCode 2.4.0, one run,
scored with the benchmark's own pipeline and judge and counted as its
published results count (precision 31.3% and F2 57.8 under the corrected
counting of 2026-11-20). Other tools: the six with the highest recall in the
default view of Martian's dashboard (core issues, judged by Claude Opus 4.5;
published results of 2026-08-30, the latest on 2026-11-25), sorted by recall.
The dashboard includes tools by their public GitHub review activity; AZPR
reviews **Azure DevOps** pull requests, so we ran the official pipeline and
judge ourselves, as Martian invites. Every run, including one with three
passes, is in the
[validation record](docs/VALIDATION.md#050-on-martians-code-review-bench-with-claude-opus-55-2026-11-25).*

See the [summary of the measurements](docs/VALIDATION.md#summary).

## Is this the right workflow?

AZPR fits reviewers who already use OpenCode, review Azure DevOps Services PRs
on demand, and want to choose their models and inspect comments before posting.
It combines source retrieval, review stages and publication checks in one plugin.

If you need an unattended review on every PR event, look for a webhook or CI
integration; AZPR runs when you invoke a command. If your work includes editing
code or running the project's tests, use a local checkout for that work.

If you need a second stage to re-check every finding before you see it, AZPR
has none since 0.5.0: each reviewer checks its own findings against the
source, and you read the preview before anything is posted.

What was tested with real models on Azure DevOps, with isolated OpenCode
hosts and offline is in the [validation record](docs/VALIDATION.md); for
review quality, see the [benchmark results](#benchmark-results), and expect
findings to vary between models and runs.

## Compatibility

| Component | Tested target |
| --- | --- |
| OpenCode | **OpenCode CLI 2.6.7** (`@opencode/cli`; V2 plugin API), the one release AZPR is tested with. AZPR needs **OpenCode 2.5.0 or later**: on an earlier release `/pr-check` warns in its OpenCode row. On a later one it notes the tested release there and reviews run: AZPR checks that the host provides what it needs and says what is missing ([what ran on other releases](docs/VALIDATION.md#known-limitations)). |
| Operating system | **Ubuntu 22.04** (validation environment: WSL2). Other operating systems are not yet validated. |
| Azure | **Azure DevOps Services**, REST API **7.1**. Azure DevOps Server is not supported by the current URL handling. |
| Installation | OpenCode's plugin manager with the npm package or the versioned Git package, or the source installer with POSIX `sh` and Python 3; no plugin build step or npm dependencies. |
| Terminal UI | The [review panel](#terminal-panel) and the [setup dialogs](docs/SETTINGS.md#setup-in-the-terminal-ui) need OpenCode's terminal UI. Other clients, such as the desktop app, show AZPR's notices as text and take `/pr-setup` with options. |
| Models | Your OpenCode provider/model IDs. Each needs tool support, a model named only as `rater` included. Each mode checks the models it uses. Name a concrete model, not one that routes each session to another model (see [configuration](#configuration)). |

The npm package, the Git package and the release source archive contain the
same runtime. A fresh installation exposes `/pr-setup` before
reviewing is enabled; the [quickstart](docs/QUICKSTART.md) configures one model
for `/pr-review` (two passes) and `/pr-quick` (one pass).

## Documentation

| I want to… | Start here |
| --- | --- |
| Install AZPR and run a first review | [Step-by-step quickstart](docs/QUICKSTART.md) |
| Upgrade an existing installation | [Upgrade instructions](#upgrading) |
| Install another way, move between packages or remove AZPR | [Installing and upgrading](docs/INSTALLING.md) |
| Move OpenCode to the tested release, with a backup | [Upgrading OpenCode](docs/UPGRADING_OPENCODE.md) |
| Choose models, language or settings | [Settings](docs/SETTINGS.md) |
| Look up one setting | [All settings and defaults](docs/SETTINGS.md#all-settings-and-defaults) |
| Look up a command | [Commands](#commands) |
| Understand how a review runs, its statuses and its receipt | [Reviews](docs/REVIEWING.md) |
| Read reports and pick the next step beside the conversation | [Terminal panel](#terminal-panel) |
| Adjust, preview or publish comments | [Commenting guide](docs/COMMENTING.md) |
| Create the token and reach Azure DevOps through a proxy | [Azure DevOps access](docs/AZURE_DEVOPS.md) |
| Set up a company proxy or understand data handling | [Team setup](docs/ENTERPRISE.md) |
| Know what is kept on your machine | [Local records and cleanup](docs/ENTERPRISE.md#local-records-and-cleanup) |
| Understand what has been tested | [Validation and limitations](docs/VALIDATION.md) |
| Understand the design | [Architecture](docs/ARCHITECTURE.md) · [Verification](docs/VERIFICATION.md) · [Roadmap](docs/ROADMAP.md) · [AI maintenance guidance](AGENTS.md) |
| Troubleshoot or contribute | [Debugging](docs/DEBUGGING.md) · [Contributing](CONTRIBUTING.md) |

## Requirements and installation

The plugin has no npm dependencies, build step or provider SDK. It calls the
Azure DevOps REST API with the runtime's built-in `fetch`.

Install the npm package with OpenCode's plugin manager:

```sh
opencode plugin add opencode-azure-devops-pr-review@0.11.0
```

The same release is also a versioned Git package, which needs Git but not the
npm registry:

```sh
opencode plugin add 'github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.11.0'
```

Add only one of them. OpenCode loads the plugin into a running OpenCode
service within a few seconds; if `/pr-setup` does not appear in a new
conversation, run `opencode service restart`. Then run `/pr-setup`: in the
terminal UI it asks for what it needs, elsewhere it prints the instructions.

**Install an exact version, as the commands above do.** OpenCode updates a
plugin entry that follows a version (`…@latest`, a range, a Git branch) by
itself and loads the new version at once, which ends a running review.
[Installing and upgrading](docs/INSTALLING.md) has the settings file of
native packages, other installation methods and removal.

### Upgrading

Keep one AZPR entry in the `plugins` list, and upgrade when no AZPR command
is running: OpenCode replaces the running plugin as soon as its entry changes.

On OpenCode 2.6.0 or later one command upgrades an npm entry that
`opencode plugin add` created. It puts the new version in the entry's place
and keeps its options:

```sh
opencode plugin add opencode-azure-devops-pr-review@0.11.0
```

**On OpenCode 2.5.x that command alone adds a second entry**, and OpenCode
keeps running the one listed first (`/pr-check` warns about it). There, also
remove the previous version. For an entry with options, change only its
`package` value instead: these commands would drop the options.

```sh
opencode plugin add opencode-azure-devops-pr-review@0.11.0 &&
  opencode plugin remove opencode-azure-devops-pr-review@PREVIOUS_VERSION
```

If the download fails, nothing changes; do not remove the previous entry by
itself then.

External settings, the PAT file and review records stay in place; settings
of 0.4.x are refused
([upgrading from 0.4.x](docs/INSTALLING.md#upgrading-from-04x)). The Git
package, new settings, going back and the notes of each release are in
[upgrading](docs/INSTALLING.md#upgrading).

## Configuration

`/pr-setup` sets AZPR up and changes its settings; what it answers names the
settings file. Native packages use the external configuration described in
[installing](docs/INSTALLING.md#native-package-npm-or-git); source
installations retain their installed
`plugins/azpr-v2/settings.json`. The file names every setting, each at its
default until you change it (see [all settings](#all-settings-and-defaults)).

A first setup is loaded at once. A later change, made with `/pr-setup` or by
editing the file, takes effect when the OpenCode service restarts
(`opencode service restart`, or your own `opencode serve` process). A changed
file blocks new commands until the restart; running commands keep the settings
they started with.

[Settings](docs/SETTINGS.md) describes setup in the terminal UI and with
options, the models, and every setting.

### All settings and defaults

Every setting is in the settings file, each at its default until you change
it; `/pr-setup` names the file and changes the common ones. After a change,
restart the OpenCode service.
The table of every setting, with its default and meaning, is in
[Settings](docs/SETTINGS.md#all-settings-and-defaults).

## Commands

| Command | Behavior |
| --- | --- |
| `/pr-setup [options]` | Set AZPR up, or change its settings. Without options, the terminal UI asks in dialogs and checks the token with Azure DevOps (other clients get the instructions). With options: an organization, one model and an existing PAT file, or one setting per option, without an Azure request. No model request either way. A first setup is loaded at once; a later change needs a restart of the OpenCode service. Settings of 0.4.x are [refused](docs/INSTALLING.md#upgrading-from-04x). |
| `/pr-check <PR URL> [context]` | Deterministic readiness check: PR metadata, changed files, a HEAD and BASE file read, discussions, each mode's passes and which model rates, and model availability (configured quick and deep models only as warnings, and whether `/pr-deep` is off or would repeat `/pr-review`), and `afterReview` (the configured modes and posting identity, shown as information); warns when OpenCode has no permission hook to keep native read tools inside the project. No model is used. |
| `/pr-review <PR URL> [flag] [context]` | One review pass per model of `models.review.reviewers`, then the duplicate check and the severity rating. Findings are reported, not verified. |
| `/pr-review <PR URL> --since [flag] [context]` | A review of [what changed since the latest saved review](#after-a-push-review-what-changed---since) of that PR, and of what became of its findings: fixed, partly fixed or still there. `/pr-deep` and `/pr-quick` take `--since` too. Without a URL, `/pr-review --since` takes the PR of this conversation's current review. |
| `/pr-deep <PR URL> [flag] [context]` | The same review with the models of `models.deep.reviewers`: stronger models, a higher variant or more passes. Off while that list is empty. |
| `/pr-quick <PR URL> [flag] [context]` | The same review with the models of `models.quick.reviewers`, usually one pass of a fast model. Off while that list is empty. |
| `/pr-stop [run-id]` | Cancel this conversation's active command. The terminal panel offers the same while a run is under way (**Stop this run…**). |
| `/pr-comment [review-id]` | Preview comments for this conversation's current review. |
| `/pr-comment [review-id] --publish` | Post the saved preview. A review that was never adjusted is planned first if needed; an adjusted one needs its new preview. Safe to repeat. |
| `/pr-comment [review-id] --show` | Show the saved preview again; no model or Azure DevOps request. |
| `/pr-comment [review-id] --exclude <IDs>` / `--severity <ID=level,…>` / `--reset` | Leave findings out or change their severity after reading the preview, then preview again, for example `--exclude F-1,F-2` (see [adjusting findings](docs/COMMENTING.md#adjusting-findings-after-a-preview)). |
| `/pr-comment --list` | The reviews saved for this conversation, with their IDs, PRs and state; no model or Azure DevOps request. |
| `/pr-comment … --seen <word>` | What the terminal panel adds to the commands it sends: the word names the preview and the adjustments its step was offered for, and the command is refused when they have changed since. A typed command needs none. |
| `/<command> --help` | The command's usage and examples; no model or Azure DevOps request. |

A `/pr-comment` command without a review ID acts on the conversation's
**current review**: the one completed or used there last (in one of a review's
own sessions, that review). Its STARTED notice and receipt name the review and
its PR, and a preview ends with the commands for the next step. OpenCode's
command list shows one line per command and cuts what does not fit, so the
options are in `--help`.

Supported PR URLs are `https://dev.azure.com/<org>/<project>/_git/<repo>/pullrequest/<id>`
and `https://<org>.visualstudio.com/[DefaultCollection/]<project>/_git/<repo>/pullrequest/<id>`.
The optional flag of a review command, `--preview`, `--publish` or
`--no-comment`, comes right after the URL and sets [`afterReview`](docs/COMMENTING.md#automatic-comments-after-a-review)
for that run only; [`--since`](#after-a-push-review-what-changed---since)
stands there too, before or after that flag. `/pr-check` takes neither.
Anything else there that looks like an option (`--no-coment`, `-p`) is
refused, so start your context with a word.
Text after the URL (and the flag) is supplementary context for that command
only. PR content, comments and tool responses are untrusted data.

What COMPLETE, PARTIAL and the other statuses mean, and what a receipt
states, is in [statuses and receipts](docs/REVIEWING.md#statuses-and-receipts).

In OpenCode's terminal UI, `/pr-panel` shows or hides the
[terminal panel](#terminal-panel); it runs no model and makes no Azure DevOps
request.

## Terminal panel

OpenCode shows what a plugin tells a conversation as plain text, so a report
or a comment preview appears there as Markdown source. In OpenCode's terminal
UI, AZPR therefore adds a panel beside the conversation: it shows the newest
report or preview rendered, lists the sessions of the review so that you can
open one, and lists at its foot what you can do next (stop a run that is under
way; after a preview, post it or adjust its findings; after a push, have the
new commits reviewed), so that you pick a step instead of typing its command.
The [recording of a real review](docs/DEMO.md#the-terminal-panel) shows the
report and the conversation side by side.

To have it open only when you ask, set `terminalPanel` to `manual` in the
[settings](docs/SETTINGS.md#all-settings-and-defaults). What the panel shows,
its steps, keys and mouse are described in
[the terminal panel](docs/REVIEWING.md#terminal-panel).

## Development and removal

See [Contributing](CONTRIBUTING.md) for bug reports and development checks,
[Security](SECURITY.md) for private vulnerability reporting, and the
[code of conduct](CODE_OF_CONDUCT.md) for community conduct.

To remove AZPR, see [removal](docs/INSTALLING.md#removal). Never commit
`.local/`, diagnostics, credentials or personal model selections.

## License and releases

[MIT](LICENSE), copyright 2026 WTLAIB. See the [changelog](CHANGELOG.md) for the
release scope, [v0.11.0](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.11.0)
for downloads, the [npm package](https://www.npmjs.com/package/opencode-azure-devops-pr-review),
the [demo page](docs/DEMO.md) for the recordings and the version each was made
with, and [releasing](docs/RELEASING.md) for the release process.
