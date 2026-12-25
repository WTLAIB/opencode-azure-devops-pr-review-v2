# Settings

This page describes how to set AZPR up and every setting it has. The
[README](../README.md#configuration) gives the short version.

`/pr-setup` sets AZPR up and changes its settings; what it answers names the
settings file. Native packages use the external configuration described in
[installing](INSTALLING.md#native-package-npm-or-git); source
installations retain their installed
`plugins/azpr-v2/settings.json`. The file names every setting, each at its
default until you change it (see [all settings](#all-settings-and-defaults)).

A first setup is loaded at once. A later change, made with `/pr-setup` or by
editing the file, takes effect when the OpenCode service restarts
(`opencode service restart`, or your own `opencode serve` process). A changed
file blocks new commands until the restart; running commands keep the settings
they started with.

## Setup in the terminal UI

In OpenCode's terminal UI, `/pr-setup` without options opens dialogs. The
command palette has them too ("AZPR: settings").

The [quickstart](QUICKSTART.md#3-set-azpr-up-opencodes-terminal-ui) shows a
recording of the dialogs of a first setup.

- **First setup.** Your organization (its name, or the URL of a pull request);
  a proxy, only if your network needs one (Enter skips it; after a proxy, the
  CA certificate file of a company that inspects HTTPS, which Enter skips
  too); your token; and a model from OpenCode's list, which AZPR lists twice
  for `/pr-review` (two passes) and once for `/pr-quick`. The proxy is asked
  before the token because the token is checked over the network.
- **The token** is typed or pasted into a field that shows only how many
  characters it holds. AZPR asks Azure DevOps once whether the token works for
  your organization, and says what was refused when it does not: the token,
  the organization, or the way there. If Azure DevOps cannot be reached, you
  can set the proxy or the CA file right there and try the same token again,
  or save it unchecked. The token is then saved alone in a file only you can
  read (mode 600): a new file, `${XDG_CONFIG_HOME:-~/.config}/azpr/pat-<organization>`
  (with a number where that name is taken), or the token file your settings
  name already for that organization. Setup overwrites no other file. The
  token is in no conversation, notice or log, and is not shown again.
- **Afterwards** `/pr-setup` lists the settings with their values:
  organization, token, proxy, CA certificate file, the review, quick and deep
  models, output language, what follows a review, the report in the
  conversation, progress notices, the review panel and debug records. Choose
  one to change it. It is saved at once, and the list says that a restart is
  needed. Posting comments without a preview asks once more, with "no" first.
  Another organization asks for a token of its own, since the saved one was
  saved for the organization it was checked for; the two are saved together,
  the new token in a new file beside the first, and AZPR says where the
  earlier token still is.
  The list says what each model row is for and shows its passes: `MODEL ×2`
  for two passes of one model, `A + B` for one pass each of two. A model row
  asks for one model and then for the passes: take what is shown (two passes
  for `/pr-review` and `/pr-deep`, one for `/pr-quick`), add a pass of the
  same or of another model, or take the last one away, up to four passes.
  The dialog of the deep models says what makes them: a model stronger than
  the review model, or the same model with a higher variant.
  The other settings are in the settings file, which the list names together
  with the section that describes them all:
  [all settings and defaults](#all-settings-and-defaults).
- **Settings of 0.4.x.** A settings file of 0.4.x is refused: `/pr-setup`
  changes nothing in it and says what to do (see
  [upgrading from 0.4.x](INSTALLING.md#upgrading-from-04x)).

![OpenCode's terminal UI with the list of AZPR's settings open: the organization, the access token, the proxy and the CA certificate file, then the review, quick and deep models, each with what it is for and its value.](assets/setup-settings.png)

*The list goes on below what is shown: the settings of reviews, of the terminal
UI and of diagnostics, and the settings file. Recorded like the
[recording of the dialogs](QUICKSTART.md#3-set-azpr-up-opencodes-terminal-ui), with test values; `large ×2` is a model of the recording's configuration for
two reviewers.*

The dialogs only ask. The plugin's server part checks every answer, writes
the two files, and is the only part that contacts Azure DevOps. Other OpenCode
clients, such as the desktop app, do not load the dialogs; there `/pr-setup`
prints the instructions and takes options.

## Setup with options

Without the terminal UI, or from a script, one command sets the organization,
an existing PAT file and one model, listed twice for `/pr-review` (two passes)
and once for `/pr-quick`, without calling a model or Azure:

```text
/pr-setup --organization YOUR_ORG --model YOUR_PROVIDER/YOUR_MODEL --pat-file "/absolute/path/to/pat"
```

`--organization` also accepts a PR or organization URL. Without `--pat-file`,
setup uses `${XDG_CONFIG_HOME:-~/.config}/azpr/pat`, the file the
[quickstart](QUICKSTART.md#save-the-pat-in-a-private-file-terminal)
creates. An existing file requires `--replace`, which keeps the PAT file
already set unless you name another; unrelated advanced settings and deep
models are preserved. Setup checks the model catalog and PAT file before
saving. It never accepts the PAT itself as a command argument. A first setup
is loaded at once; run `/pr-check` to verify Azure read access.

Each of these options changes one setting of existing settings, without
`--replace`, and several can be given together:

| Option | Sets |
| --- | --- |
| `--proxy URL` (or `none`) | `azure.proxy` |
| `--ca-file PATH` (or `none`) | `azure.caFile` |
| `--review-model MODELS` | `models.review.reviewers` |
| `--quick-model MODELS` (or `off`) | `models.quick.reviewers` |
| `--deep-model MODELS` (or `off`) | `models.deep.reviewers` |
| `--language TAG` | `outputLanguage` |
| `--after-review preview`, `none` or `publish` | `afterReview` of every mode |
| `--report receipt` or `full` | `returnReport` |
| `--progress on` or `off` | `progressNotices` |
| `--panel auto` or `manual` | `terminalPanel` |
| `--debug on` or `off` | `debug.enabled` |

`MODELS` is a mode's review passes, in order:

```text
/pr-setup --review-model YOUR_PROVIDER/YOUR_MODEL                  two passes of one model
/pr-setup --review-model YOUR_PROVIDER/YOUR_MODEL*1                one pass
/pr-setup --review-model PROVIDER_A/MODEL_A,PROVIDER_B/MODEL_B     one pass each of two models
/pr-setup --review-model PROVIDER_A/MODEL_A*2,PROVIDER_B/MODEL_B   three passes
/pr-setup --deep-model YOUR_PROVIDER/YOUR_STRONGER_MODEL#high      two passes of a stronger model for /pr-deep
/pr-setup --quick-model off                                        /pr-quick off
```

A model named alone gets the mode's usual number of passes: two for
`/pr-review` and `/pr-deep`, one for `/pr-quick`. `MODEL*N` sets the number,
and entries separated by commas run different models, at most four passes in
all. With another option in the same command:

```text
/pr-setup --language zh-TW --deep-model YOUR_PROVIDER/YOUR_STRONGER_MODEL
```

They also go with the options of a first setup, for example `--proxy` behind
a company proxy. After a change to settings that are in use, restart the
OpenCode service. `rater` has no option: like every setting without one, it
is changed in the settings file, where the models look like this:

```json
{
  "version": 3,
  "models": {
    "review": {
      "reviewers": [
        "YOUR_PROVIDER/YOUR_MODEL",
        "YOUR_PROVIDER/YOUR_MODEL"
      ],
      "rater": ""
    },
    "deep": {
      "reviewers": [],
      "rater": ""
    },
    "quick": {
      "reviewers": [
        "YOUR_PROVIDER/YOUR_MODEL"
      ],
      "rater": ""
    }
  },
  "azure": {
    "organization": "YOUR_ORGANIZATION",
    "patFile": "/absolute/path/to/your/pat-file"
  }
}
```

## Models

Model IDs use `provider/model` form and must exist in OpenCode. To choose a
model variant such as a reasoning effort, use OpenCode's `provider/model#variant`
form (for example `provider/model#high`); `/pr-check` reports a variant the
model does not offer. Without a variant the model's default is used. The
variant `persistent` cannot be used, whatever model offers it: with it
OpenCode writes messages of its own into the session while the model works,
which AZPR does not accept in a review session. `/pr-setup` refuses it, and a
command of a mode that names it stops before a session starts.

Each entry of `reviewers` is one review pass: an independent session per shard
that reviews every changed file. A list holds one to four entries, and an
entry may repeat. `/pr-review` needs at least one. An empty list leaves
`/pr-deep` or `/pr-quick` off, and no mode falls back to another mode's
models; a command checks only the models it uses, so an unavailable quick
model never blocks `/pr-review`. The first entry also runs the duplicate
check and plans the comments.

`rater` says which model rates the severities of a mode's findings:

| `rater` | Who rates |
| --- | --- |
| `""` (the default) | The mode's first reviewer model. |
| `"provider/model"` | That model. It reads the code like a reviewer: it needs tool support, and its provider receives the PR's source. |
| `false` | Nobody: the reviewers' own levels stay. |

Name the model that should do the work. AZPR binds every private session to
the exact model in its settings and refuses a request that OpenCode sends on
another one, so an entry that lets the provider pick the model for each
session, such as GitHub Copilot's **Auto**, cannot be an AZPR model: its
sessions fail with `Model mismatch`. `/pr-check` finds
such an entry in the model catalog and does not detect this.

How to choose the lists:

- **Start with one model.** `/pr-setup` lists it twice for `/pr-review` and
  once for `/pr-quick`.
- **Two passes for `/pr-review`.** Passes are independent, so a second pass
  finds defects the first one missed, also with the same model. More passes
  find more; they do not make a finding more certain.
- **Two vendors, one pass each.** With models of two vendors, one pass each
  tends to find more than two passes of one model.
- **A sound severity scale first.** The first entry also checks duplicates
  and, by default, rates every finding, those of the other models included.
  Put a model whose severity levels you trust first, or name a `rater`.
- **`/pr-deep` is the same review** with stronger models, a higher variant
  (`provider/model#high`, which reasons longer) or more passes, for the PRs
  that need it.
- **More passes mainly cost more.** They run side by side, within
  `workflow.parallelSessions`.
- **`claude-agent` models need memory.** Each session of OpenCode's
  `claude-agent` provider has a local `claude` process of about 200 MB, which
  ends five minutes after the session's last turn. OpenCode also ends it
  when the session is deleted, so after a run whose sessions AZPR
  deleted only the session that holds the report still has one. Where the
  sessions stay (`debug.enabled`, `deletePrivateSessions: false`, or a run
  whose stop OpenCode did not confirm), each keeps its process for those
  five minutes. A review starts one session per pass and shard, plus its
  duplicate checks, its rating and its comment planning, and they run side
  by side: leave memory for them.

What was measured about these choices, with which models, judge and version,
is in the [validation record](VALIDATION.md).

### How much context a session may use

A shard whose session fills the model's context is split in half, down to a
single file. A file that still does not fit is not reviewed in that pass, and
AZPR does not try it again by itself: the same file would meet the same limit.
The rest of the review stays; the report names the file under its coverage
line (at most 20 files a row), and the receipt says how to have it reviewed.

What counts is the limit OpenCode sets for the model: a session is full at
about 85 % of it. OpenCode can set that limit far below the model's own. From
2.6.0 on Claude models get at most 432,000 tokens, and most GPT models 272,000
tokens of input, as those of a ChatGPT sign-in did before. A large pull
request can take more sessions there than on OpenCode 2.5.x.

To let a model use more, name its limits in `opencode.json`; for a GPT model
name `input` as well:

```json
{
  "providers": {
    "anthropic": { "models": { "claude-opus-5-6": { "limit": { "context": 1000000 } } } },
    "openai": { "models": { "gpt-6-luna": { "limit": { "context": 1050000, "input": 922000 } } } }
  }
}
```

With its defaults, OpenCode takes a change of an ordinary `opencode.json` in its
configuration directory within seconds. In any other case, as where that file or
directory is a symbolic link, restart its service (`opencode service restart`)
once no review is running. Then run the command that the receipt's
`Coverage notice` gives, as it stands there: it reviews the files that were
left out and what changed since, and keeps the rest, or it reviews the whole PR
where there is no review to build on. It carries the comment flag you typed;
without that flag, `afterReview` decides whether comments are posted. Another
model with a larger context is the other way; `--since` builds only on a review
by the same models, so that takes a review of the whole PR.

Every step of a session sends its whole conversation again, and some providers
charge more for each token of a large request, so a higher limit can cost more
than the sessions it saves.

## All settings and defaults

Every setting is in the settings file, each at its default until you change
it; `/pr-setup` names the file and changes the common ones. After a change,
restart the OpenCode service.

| Setting | Default and meaning |
| --- | --- |
| `version` | `3`, the settings layout of 0.5.0 and later. A file with `2` (AZPR 0.4.x) is refused; see [upgrading from 0.4.x](INSTALLING.md#upgrading-from-04x). |
| `models.review.reviewers` | Required: the review passes of `/pr-review`, in order, as a list of 1 to 4 models (`provider/model` or `provider/model#variant`; an entry may repeat). Each needs tool support. The first entry also checks duplicates, says with `--since` what became of earlier findings, and plans the comments. See [setup with options](#setup-with-options). |
| `models.deep.reviewers` | `[]`: `/pr-deep` is off. Otherwise its passes, as for `/pr-review`: stronger models, a higher variant or more passes. |
| `models.quick.reviewers` | `[]`: `/pr-quick` is off. Otherwise its passes, usually one fast model. |
| `models.review.rater` / `.deep.rater` / `.quick.rater` | Which model rates the severities of that mode's findings; `""` each.<br>`""`: the mode's first reviewer model.<br>`"provider/model"`: that model (it needs tool support and receives source code).<br>`false`: no rating; the reviewers' own levels stay. |
| `enabled` | `true`; `false` registers nothing. |
| `returnReport` | `receipt`; `full` also encloses the rendered report in the receipt. |
| `outputLanguage` | `en`; used by reviews, the report and comments. `zh-TW` for Traditional Chinese. |
| `runTimeoutSeconds` | `null` (no whole-command timer); an integer 10–7200 enables one. |
| `shell` | For the sessions that read the source, but for the check of earlier findings (`--since`), which never has a shell. `deny`: private reviewers cannot run shell commands (the tool is hidden). `ask`: each command needs your approval in OpenCode; the request is the reviewer session's, one that nobody answers stops the stage after `workflow.stageIdleSeconds`, and where one declined without a reason ends that session's turn, the turn fails and is not tried again (the full-screen terminal UI and the desktop app give none; a reason given in `opencode mini` reaches the model as the command's result, and the session goes on). `inherit`: host permissions decide. A command that goes on in the background (OpenCode moves one there when its timeout runs out, after 120 seconds by default) tells its reviewer when it has ended, and the pass goes on. One that ends after the reviewer's session has gone idle is not waited for; one that ends right after the answer, while the session is still at work, is still handed to the reviewer, which may answer once more. A mode in which reviewers run code in an isolated sandbox was prototyped and measured with two models; it changed neither recall nor the share of valid findings measurably, so there is none ([validation](VALIDATION.md#reviewers-running-code-in-a-sandbox-2026-11-25-and-26)). |
| `progressNotices` | `true`: short PROGRESS notices in the invoking conversation. |
| `deletePrivateSessions` | `true`: when a command ends, AZPR deletes its private reviewer sessions except the one that holds the review's report (see [retention](ENTERPRISE.md#local-records-and-cleanup)); `false` keeps every session. |
| `terminalPanel` | `auto`: the [terminal panel](REVIEWING.md#terminal-panel) opens by itself when a review or comment run starts and when a report or preview arrives.<br>`manual`: it opens only with `/pr-panel`. |
| `afterReview.quick` / `.review` / `.deep` | What follows a COMPLETE review of that mode; `preview` each.<br>`preview`: plan a comment preview (a model runs; nothing is posted).<br>`none`: nothing follows; run `/pr-comment` yourself.<br>`publish`: plan the comments and post them as the PAT owner; a comment that a safeguard holds back waits for a person.<br>A flag after the PR URL (`--preview`, `--publish`, `--no-comment`) overrides it for one run. See [automatic comments](COMMENTING.md#automatic-comments-after-a-review). |
| `azure.organization` | Required. The `<org>` of `https://dev.azure.com/<org>`; PR URLs of other organizations are refused. |
| `azure.pat` | A personal access token for that organization with **Code (Read)** and **Pull Request Threads (Read & write)**, or `""` when `azure.patFile` is set. Sent only to `https://dev.azure.com/<org>` and never logged. |
| `azure.patFile` | `""`. Recommended: the absolute path of a file that holds only the PAT, so `settings.json` holds no secret. It must be a regular file you own that only you can access (mode 600, not a symbolic link). AZPR reads it at start and before each command; after replacing it, restart the OpenCode service. Set either this or `azure.pat`. |
| `azure.concurrency` | `6` (1–8) simultaneous Azure DevOps calls across all AZPR commands. |
| `azure.callTimeoutSeconds` | `120`; a hung call is aborted and its slot released (reads are retried). |
| `azure.archiveMegabytes` | `100` (1–1024): the largest repository zip that content search downloads per run and commit; a larger repository is not searched, and the review's report and receipt say so. It is held in memory during a review. |
| `azure.proxy` | `""`: no AZPR proxy (`HTTPS_PROXY` and `NO_PROXY` in OpenCode's environment still apply; a host in `NO_PROXY` bypasses a set proxy too). A forward proxy for AZPR's Azure DevOps calls only, such as `http://proxy.example.com:8080`; credentials go in the URL as `http://user:password@host:port` (percent-encoded) and are never shown. See [proxies](AZURE_DEVOPS.md#proxies-and-tls-inspection). |
| `azure.caFile` | `""`. The absolute path of a PEM file with CA certificates AZPR trusts in addition to the built-in roots, for a proxy that inspects HTTPS. |
| `azure.verifyTls` | `true`. `false` skips certificate checks for AZPR's Azure DevOps calls (like `curl -k`), so anyone who can intercept the connection can read the PAT; prefer `azure.caFile`. `/pr-check` warns while it is off. |
| `workflow.shardFiles` | `25` (1–1000) changed files per reviewer session. A shard that fills [its model's context](#how-much-context-a-session-may-use) is split in half. |
| `workflow.parallelSessions` | `8` (1–16) private sessions at once within a command. Every pass of every shard shares it, so two passes over one shard run side by side. Lower it, to `4` for example, when the provider limits your request rate. It limits how many sessions run at once, not how many a review starts: with OpenCode's `claude-agent` provider each session has a local process of about 200 MB that outlives its last turn by five minutes (OpenCode ends it when AZPR deletes the session), so a review with many passes and shards can need more memory than this setting suggests. Comment planning runs at most two pages at once (one when this is `1`). |
| `workflow.repairAttempts` | `2` correction turns when an answer breaks the output contract. A reviewer's one follow-up turn for unfinished work uses the same budget. |
| `workflow.stageRetries` | `1` new-session retry after a transient failure (provider 429/5xx, an interrupted stream that OpenCode did not recover by itself) or an inactivity stop. While the provider's host cannot be reached (no DNS answer, no route), OpenCode retries the request by itself for up to an hour; AZPR allows that, so the review waits instead of failing, and `/pr-stop` ends it. A used-up usage or spend limit (provider quota; a ChatGPT usage limit, also the one a workspace's admin sets; an OpenCode Go usage limit; an OpenCode free-model or spend limit) is named and not retried, whatever its status, and AZPR refuses OpenCode's own retries of it. |
| `workflow.stageIdleSeconds` | `600` (`0` turns it off, otherwise 60–7200): a reviewer stage that shows no activity this long while it waits on OpenCode (the model stream, a tool or the host stopped responding) is stopped with `failure=idle` and an error naming its last activity, then retried in a new session. Any progress AZPR receives restarts the window: a model request, a tool start or end, an announced host retry, and streamed answer text or reasoning, which reaches AZPR only through OpenCode's session events. A stage whose progress keeps arriving, including a long answer that keeps streaming, is not cut; a model that streams nothing but one tool call's arguments that long shows none. With shell allowed, an approval or a command that takes longer counts as inactivity. |
| `performanceMetrics` | `false`. Collect [local performance counters](DEBUGGING.md#performance-counters). |
| `debug.enabled` / `debug.directory` / `debug.keepRuns` | `false` / `""` / `20` run directories kept (`0` keeps all); see [debugging](DEBUGGING.md). |

`steps`, `maxStageCharacters`, `structuredOutput`, `comments`,
`auxiliaryModels`, `outputRetries`, `verification` and `shellToolPermission`
are unsupported and rejected. `mcp` is retired: a file that still has it is
refused, with what to move into `azure`. The model settings of 0.4.x
(`models.<mode>.functional`, `risk` and `verifier`, `models.quick.reviewer`,
`models._help`) and `workflow.shardFindings` are unknown settings in a
version-3 file, and a version-2 file is refused (see
[upgrading from 0.4.x](INSTALLING.md#upgrading-from-04x)). There is deliberately no
per-stage step cap; see the
[roadmap](ROADMAP.md#deferred) for why. The inactivity watchdog
(`workflow.stageIdleSeconds`) is not one: it stops only a stage that stopped
working.
