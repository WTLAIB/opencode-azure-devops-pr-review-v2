# Debugging reviews

Keep a failed run and inspect its original evidence before changing settings or
starting another model request. A passing test does not establish provider
acceptance, Azure source validity or report quality.

## A startup slash command becomes an ordinary prompt

`opencode --prompt "/pr-review ..."` (also its short form `-p`) can submit
before the terminal UI has loaded the commands. The host then
treats the text as an ordinary model prompt; AZPR has not received the command.
This was observed in local native-package TUI acceptance failures on 2.1.2 and
matches the host's
[startup submission](https://github.com/anomalyco/opencode/blob/v2.3.0/packages/tui/src/routes/home.tsx#L68)
and [command classification](https://github.com/anomalyco/opencode/blob/v2.3.0/packages/tui/src/component/prompt/index.tsx#L1150).

OpenCode 2.4.0 and 2.4.1 do this far more often. With a project directory the
service had not loaded yet, the text went out as an ordinary prompt in 14 of
16 terminal UI starts in a fixture (1 of 12 on 2.3.0 and 2.3.2), and in 10 of
those 14 the conversation's model was OpenCode's built-in free model instead
of the configured one, so the PR URL and the context you wrote would be sent
there.

From 0.5.1 AZPR stops such a prompt: a prompt of an ordinary conversation
that begins with one of AZPR's commands is refused before any model gets it,
and the conversation is told:

```text
[AZPR] /pr-review reached OpenCode as an ordinary prompt, not as a command, so AZPR stopped it: nothing ran and no model received it. …
```

The terminal UI then shows `Failed to set up session` and may try again in a
new conversation, which leaves a few empty conversations behind; a retry that
finds the commands loaded runs the command. AZPR stops such a prompt before
a first setup as well, and while its settings cannot be used (settings of
0.4.x among them); a retry that finds the commands loaded then gets
the command's own answer, which says what AZPR still needs. It cannot stop a
prompt where OpenCode has not loaded the plugin (not yet, or because loading
it failed, which OpenCode reports), and it stops none while it is switched
off (`enabled: false`).

Do not start AZPR's commands with `--prompt` (or `-p`). Start the TUI and wait for
`/pr-review` to appear in slash-command completion before submitting it; a
script uses the command endpoint (`POST /api/session/<id>/command`), which
waits for the plugins. A command admitted by AZPR emits its own
`[AZPR ...] STARTED` receipt. Do not treat an ordinary assistant response as that
receipt or repeat a command without checking the original conversation. The
host fixture exercises interactive submission in both new and existing
conversations and verifies that `/pr-stop` cancels from that same TUI.

## Where things are

| Location | Contents |
| --- | --- |
| Receipt in the invoking conversation | Status, coverage and `verification none` in its first line, per-stage rows (role, reviewer and part, session, model, attempts, repair turns, tool errors/timeouts, failure class) and notices. |
| `PROGRESS` notices | Phases of the run: snapshot, session counts, the duplicate check, the severity rating, retries, planning pages, posting. |
| The last review session (a severity rating when one ran, otherwise a duplicate check, a reviewer or, where `--since` found no file to review, a fix check; the receipt names it) | The rendered report (`# AZPR <id> — <status>`). |
| `${XDG_STATE_HOME:-~/.local/state}/opencode/azpr-v2/reviews/` | Persisted completed reviews (plans and publication ledgers included). |
| `…/azpr-v2/receipts/` | Receipts that could not be queued to the conversation after three attempts. |
| `…/azpr-v2/data/` | Private source excerpts and large comment inputs for persisted reviews. |
| `…/azpr-v2/metrics/` | Optional [performance counters](#performance-counters). |
| Debug directory (below) | Optional per-run diagnostics. |

## The terminal panel does not appear

The [terminal panel](REVIEWING.md#terminal-panel) is loaded by OpenCode's
terminal UI, not by the service, and only when the terminal UI starts.

- **After installing or upgrading**, quit the terminal UI and start it again.
  `/pr-panel` then appears among the slash commands.
- **It does not open by itself.** The setting `terminalPanel` may be
  `manual`; set it to `auto` and restart the OpenCode service. In a terminal
  with fewer than 108 columns the panel only announces itself; `/pr-panel`
  shows it. It also
  stays closed while a dialog or another plugin's panel is open, and in a
  conversation that is not on screen when the notice arrives.
- **`/pr-panel` is missing.** Look for `plugin operation failed` in OpenCode's
  log (`${XDG_DATA_HOME:-~/.local/share}/opencode/log/opencode.log`): it names
  the file that did not load and why. `opencode plugin list` shows whether
  the plugin is active; the service lists it with a terminal part
  (`features.tui`).
- **The panel says the report is in its session.** The session that held the
  report was deleted or its report could not be read; the receipt in the
  conversation still names it, and `/pr-comment --show` shows a saved preview
  again.
- **Nothing to pick at the foot of the panel.** The steps are offered by the
  notice that happened last, and only by a comment preview, a publication, a
  review that no preview follows, or a planning that ended without a preview:
  once a run starts or another receipt
  arrives, they are gone, and a run under way offers only **Stop this run…**.
  They are back after a review or a check that ended without a report, which a
  line under the panel's header says; not after a `/pr-comment` command that
  failed or was stopped while an earlier preview was saved: `/pr-comment
  --show` shows that preview as it is now.
  **Review new commits…** is missing where its command would be refused ([when
  `--since` refuses](REVIEWING.md#after-a-push-review-what-changed---since)),
  where the whole PR has to be reviewed again, and in a notice that a version
  before 0.9.0 left; type the command its receipt or report names. A preview
  that an earlier version left in the conversation offers none; `/pr-comment
  --show` shows it again with them. Of a review with more than 200 findings
  only **Review new commits…** can be offered; type the other commands its
  receipt names. A run that a version before 0.4.5 started cannot be stopped
  from the panel; type the `/pr-stop` command its STARTED notice shows.
- **The panel says RUNNING, and stopping answers "No active review in this
  conversation matches that request".** The OpenCode process that ran the
  run was restarted, so the run ended without a receipt. Nothing is running.
  Its receipt (`INTERRUPTED`) comes when OpenCode loads AZPR in that folder
  again, as when you open a conversation there or type a command, and the
  panel then says so.
- **Their keys are dim and do nothing.** The prompt has the keyboard, so `p`
  would type a letter. Click one of them, or click into the panel's text (or
  use OpenCode's "Focus right pane") to give the panel the keyboard.
- **"Nothing was sent: what the panel showed has changed since."** A question
  was open while the preview was planned again, the run it asked about ended,
  another session came on screen or the panel was closed. Read what the
  panel shows now, then pick.
- **"/pr-comment was not started"** (or another command). The reason follows, as
  for a typed command: another AZPR command is running in the conversation or on the PR,
  the review is no longer kept, or the terminal UI could not reach the
  OpenCode server. "Review … is no longer as it was shown" means that the
  preview was planned again or the findings were adjusted somewhere the
  panel was not told of (the review's own session, another client): run
  `/pr-comment --show` and pick from what it shows.
- **Other clients.** The desktop app and other OpenCode clients do not load
  the panel.

The panel reads AZPR's notices as text. A notice that was edited, or another
plugin's message that begins like one, can show up in it; the panel never acts
on what it shows.

## Performance counters

Performance counters are off by default. To enable them, set
`performanceMetrics` to `true` in the settings file and run
`opencode service restart`. AZPR then tries to write one small JSON file
per review or manual comment workflow under `${XDG_STATE_HOME:-~/.local/state}/opencode/azpr-v2/metrics/`.
Look up the eight-character run ID in the receipt. To see the latest on
Ubuntu with the default state directory, run

```sh
ls -1 "${XDG_STATE_HOME:-$HOME/.local/state}/opencode/azpr-v2/metrics" | grep '^azpr-.*\.json$' | sort -r | head -1
```

Writing these files is best effort. Each save waits at most one second
for storage. A refusal or timeout leaves the workflow result and session
cleanup unchanged. A file can be missing or contain just the review.
One writer replaces one file by rename. Concurrent writers prune files
in the same order, assuming a common host clock. An interrupted write can
leave extra records or a temporary file. The next successful save prunes
again and tries to remove abandoned temporary files older than a day.

The latest 20 commands are kept, ordered by the end of the review or manual
comment workflow and then by run ID. An automatic preview or publication
appears under `automaticComment` in the review's file. Each has its own
duration and totals. A check, a refusal before a workflow begins or a command that
only displays a saved review takes no slot. A workflow that fails its
preflight can have a record even if no stage ran.

The summaries contain the command ID, mode, status, timestamps and
aggregate counters. They include no paths, PR text, source, model names,
prompts, answers, credentials, error messages or private session IDs.
Normal review storage and session cleanup are unchanged. Set
`performanceMetrics` to `false` and restart the service to stop saving them. This
leaves earlier summaries in place. You can remove the metrics files
without affecting saved reviews.

`durationMs` runs from the start of the workflow through the report,
before statistics, session cleanup and receipt delivery. See
[phase timings and reads](#where-a-run-spent-time-and-repeated-reads).
`meanFirstStreamMs` uses the requests for which a start was observed.
`tokens` sums the usage OpenCode returned in each turn, including repairs.
No extra model request or session lookup is made. `requests` counts
authorized requests. `requestsWithUsage` counts assistant messages with
token counts, including all-zero counts. With no usage rows the total is
`null`. A stopped run can have missing request counts and partial totals
if stages or messages are still outstanding. These counts do not
measure subscription charges.

## Enable diagnostics

In the settings file shown by `/pr-setup` (external configuration for native
packages, or installed `plugins/azpr-v2/settings.json` for source installs):

```json
{ "debug": { "enabled": true, "directory": "", "keepRuns": 20 }, "returnReport": "full" }
```

Restart the OpenCode service (`opencode service restart`) after editing. An empty directory selects
`${XDG_STATE_HOME:-~/.local/state}/opencode/azpr-v2-debug/`; a relative path is
resolved against the active project. Each run creates a unique owner-only
directory named in the receipt. Debug data can contain source, PR details and
secrets echoed by a service; do not commit or upload it. When a run starts,
AZPR deletes its older run directories beyond `debug.keepRuns` (default 20;
`0` keeps all); a run still active in the same OpenCode process and anything
AZPR did not create are left alone. With debug enabled, private data of failed
runs is kept for inspection (stale scratch data is still removed after 24
hours), and every private session of a run is kept: those of a completed
review and of its comment runs until the review is evicted, those of a review
that did not complete within the same limit of 20 runs. OpenCode lists each
of them next to your conversations (`[AZPR <id>] …`); without debug only the
session holding the report or draft stays.

| File | What it records |
| --- | --- |
| `run.json` | Run identity, relevant settings and start time. |
| `readiness.json` | The models that were checked (`reviewers[0]`, `reviewers[1]`, …, and `rater` when one is named), the Azure DevOps organization and api-version, and host capabilities. |
| `NN-ROLE.request.json` | Stage identity, the literal payload and the role instructions. |
| `NN-ROLE.response.json`, `NN-ROLE.response-repairN.json`, `NN-ROLE.response-follow-upN.json` | Visible answers of the first turn, each correction turn and a reviewer's follow-up turn. |
| `NN-ROLE.result.json` | Status, repairs, unresolved issues, corrections, tool observations, failure class, timing and `tokens`: the token usage OpenCode reported for each model request of the stage (`input` without cached input, `cacheRead`, `cacheWrite`, `output`, `reasoning`), their sums and `cachedInputShare`. |
| `report.md` / `draft.md` | Rendered report or unconfirmed draft. |
| `comment-plan.json` | The saved plan with exact content, anchors, offsets and markers. |
| `azure-calls.jsonl` | Every Azure DevOps REST call, from the runtime and the reviewers' AZPR tools: method, call, file path or change page, attempt, HTTP status or error kind, duration, bytes, and whether it will be retried. Never credentials or comment bodies. |
| `result.json` | Final status, every stage record, Azure call and retry counts, the run's token totals with `cachedInputShare`, and warnings; `searchUnavailable` lists why content search could not run, when it could not. A review records the comment step it hands on (`afterReview`: mode and source, when a step or `--no-comment` applies); an automatic comment run records `automatic` (mode, source, `sourceReview` and the reasons in `heldBack`). |
| `delivery.json` | Whether the final receipt was queued (and how many attempts). |
| `conversation-name.json` | For a check or a review, written a few seconds after the command: how naming the conversation ended. `named` (with AZPR's own name for it), `kept` (it had a name, or got one meanwhile), `restored` (a name given in that moment was written back), `unconfirmed` (a name was written, but OpenCode did not report the rename in time) or `failed` (OpenCode refused the write and reported no rename). A name that is not AZPR's own is never recorded. |

The numeric prefix is stage creation order, which differs from run to run
(a receipt lists the stages by their place in the pipeline instead); the
reviewer sessions of all
passes and shards run in parallel, and so do the duplicate checks and the
rating sessions. `ROLE` is the private agent: `azpr-<mode>-reviewer` for the
first pass, `-reviewerb`, `-reviewerc` and `-reviewerd` for the next ones,
`-fix-check`, `-dedupe`, `-rating` and `-comment-plan`.

### Where a run spent time and repeated reads

With `performanceMetrics` on, the compact summary and, when debugging,
`result.json` group sessions in `phaseTimings` by
`reviewers` (all passes and split attempts), `fix-check`, `dedupe`, `rating`
or `comment-plan` as applicable. The comment command has its own run.
`spanMs` runs from the earliest session start to the last end, including
gaps. `sessionSumMs`, `toolSumMs` and `outsideToolSumMs` add work across
sessions and can exceed that span. `lastEnding` describes a session that
finished last. Its `stageNumber` matches the numeric prefix on that stage's
debug files. Missing measurements are `null`.

In a stage's `timing.modelRounds`, `firstStreamMs` measures from the request
hook to the first observed start of text, reasoning or tool input for that
session. Events can arrive late or be unavailable. With
`workflow.stageIdleSeconds` set to `0`, AZPR does not watch for them.
Neither this interval nor `outsideToolMs` isolates provider queue or
inference time.

The compact summary adds up `readMetrics` across reviewer stages.
Debug records show them per stage. They count file and diff answers
that showed source, including [reused pages](ARCHITECTURE.md#rendered-source-pages).
`repeatedReads` and `repeatedBytes` count further copies
of the same tool output for the same commits, paths and window in one
session. `readRounds` counts rounds returning source, `diffRounds` those
returning diffs and `repeatOnlyRounds` those with only repeats among the
source reads. Other tools may also have run in those rounds.
`replayBytesIfRetained` estimates extra copies in later requests if all
source answers stayed in context after their first send. The run's own
`readMetrics.crossPassReads` and `crossPassBytes` count each additional
reviewer pass receiving an identical page once, even across retries.
These counters use UTF-8 bytes. Consult `tokens` for host-reported usage.
Only the counts and sizes are recorded by these metrics. They give no
session credit for another session's reads.

## Diagnosis order

1. `result.json`: which stage failed and its `failureClass`:
   - `transient` was retried once in a new session (provider 408/409/425/429/5xx,
     a turn that ended without a complete answer, unexpected message in the turn);
   - `overflow` means the session needed compaction; the runtime split the
     shard, or the findings of a fix check or a rating, or failed it where it
     was down to one file or finding. How much a session may use is
     [OpenCode's limit for the model](SETTINGS.md#how-much-context-a-session-may-use),
     and that section says how to have such a file reviewed;
   - `output-limit` means a response of the turn ended with the finish
     `length`, usually the model's output limit, so nothing of that turn was
     taken; where the
     session had no usable answer before it, the runtime split a shard of
     several files, or the findings of a fix check or a rating; one file or
     finding alone, or another stage, was not tried again;
   - `permanent` (authentication, bad request, a turn a person interrupted in the
     reviewer's session or ended by declining one of its shell requests without
     a message) was not retried;
   - `idle` means the stage inactivity watchdog stopped the stage after
     `workflow.stageIdleSeconds` without activity; it was retried once in a new
     session. Its error and `idleStop` name the last activity and when it
     happened: after `model request N was sent` nothing of its answer arrived,
     after `model output was streamed` (or reasoning, or a tool call) the stream
     stopped mid-answer, after `tool X started` a tool did not return, after
     `tool X ended` no next model request came, after `shell asked for
     approval` nobody approved;
   - `cancelled` came from `/pr-stop`, a timeout or unload.
   `requestObservations.retries` lists OpenCode's own retries of a provider
   request (attempt, whether AZPR allowed it, the announced delay), and
   `retriedMarks` the messages of the steps a request of their turn saw marked
   for such a retry (the host clears the mark once the
   retried step starts, so a step counts by that record).
   The receipt counter `step-retries` shows interrupted provider streams that
   OpenCode recovered in the same session by retrying the step. A request to a
   provider host that cannot be reached is retried by OpenCode for up to
   an hour, each retry listed under `requestObservations.retries`; the stage
   waits meanwhile, and `/pr-stop` ends it.
   `requestObservations` also says what AZPR kept from the session's model:
   `placeInstructions` lists the instruction sources of the conversation's
   place that were left out of its requests (`core/instructions` for
   instruction files, `core/mcp-guidance` and so on), `instructionLoads` and
   `instructionUpdates` count the messages that were taken out of its
   requests: those in which OpenCode loaded instruction files beside a file
   the session read (one message can hold several files) and those in which
   it wrote an update, and `placeInstructionsNotToldApart` counts the
   requests in which, when they were prepared, the parts did not have the
   form AZPR knows (or, for the Claude Code provider, its option could not
   be emptied), a message that still had a loaded file's ID was not that
   file as OpenCode builds it, or the list of messages was no ordinary list
   while the session held such a message (a newer OpenCode, or another
   plugin that edited them); AZPR left those as they were. That counter is of what was
   seen while a request was prepared, not of what went out: a request that
   is counted can still be refused when it is sent, and a loaded file that
   another plugin moved elsewhere, or gave another ID, is not seen at all,
   so a counter of zero does not say that no such text went out.
   `shellNotices` on the stage counts the distinct notices of this session's
   background commands in what was looked at for the answers that were
   taken: those in a turn, one that arrived between two turns, and one that
   arrived after a turn's end and woke the session before its answer was
   looked at. A turn that failed after such a notice does not add to it.
   `turnChecks` counts how often the session's messages were read, once
   before every request of an open turn; `refusedOutsideTurn` the requests
   that were refused because they were not a turn's (the notice of a
   background command woke the session after its answer, or before its next
   prompt became a message); and `turnUnreadable` those that were refused
   because the session's messages could not be read, so that nothing was
   known of the turn. `toolsLeftListed` counts the requests whose list of
   tools still held one this role may not call, because another plugin made
   the list something AZPR does not change (a list that cannot be written,
   or one that answers for another object); such a tool is refused when it
   is called. `notesNotAdded` counts the requests of a planning session that
   was to finish without tools in which AZPR could not add its note saying
   so, because the parts were no ordinary list or their place could not be
   written; the tools were unavailable all the same.
2. The failed stage's request, response(s) and result together. `repairs` lists
   what the runtime asked the model to correct; `unresolvedIssues` lists what
   was still wrong after the last turn and therefore downgraded per item. For a
   reviewer, `sessionReads` counts the file contents that session's own
   `azpr_read_diff` and `azpr_read_file` calls showed, the reads its location
   checks accept; the result's `checks` hold each finding's location check,
   under the ID the answer gave it (the review's own IDs, `F-1 … F-n`, are
   given once every session has answered). A duplicate check's result lists
   its `merges` and counts those the runtime `refused` because they would
   have joined two findings of one session; a rating's result lists each
   level with its reason.
   `followUp` records a reviewer's follow-up turn: the turn, the gaps the answer
   named, how many assigned files it did not list as reviewed and the outcome
   (`completed`, `still-partial`, `unusable`, or `failed` with its failure class
   and error); the receipt shows `follow-up=<outcome>`. `repairFailure`
   records a correction turn that failed (its turn, failure class and error)
   or whose answer was not usable (class `unusable`): the stage's latest
   usable answer stands, with the items that turn would have repaired
   degraded, and the receipt shows `repair=failed:<class>`.
3. Cost and prompt cache: `tokens` in each stage record. `cachedInputShare` is
   `cacheRead / (input + cacheRead + cacheWrite)`. On a long session, a request
   whose `cacheRead` is close to the previous request's prompt reused it; a run
   that stays near 0% points at the host's cache affinity rather than at AZPR,
   whose requests keep a stable prefix (OpenCode 2.0.22 with ChatGPT token
   sharing sent no session headers; see
   [validation history](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#prompt-cache-with-a-chatgpt-subscription-2026-10-1617)). Stages
   that a cancellation interrupted have no `tokens`. Where a provider reports
   the size of a request's context, OpenCode records
   the prompt's counts (`input`, `cacheRead`, `cacheWrite`) sized to that
   context, while output and reasoning stay as billed; the cost OpenCode
   shows is the one the provider reports with the response where it reports
   one, and is otherwise computed from the billed counts. So these numbers,
   and `cachedInputShare`, can differ from the provider's bill.
4. For comments: `comment-plan.json` and the publication ledger in the receipt.
   `FAILED` and `UNVERIFIED` items are safe to publish again; existing items are
   skipped by their markers, and an `UNVERIFIED` item is never sent twice.
   `DELETED` items were deleted on the PR after AZPR created them and are not
   posted again.

Common receipts:

| Message | Next step |
| --- | --- |
| `Azure DevOps rejected the PAT for organization …` | Renew or correct the PAT in `azure.pat` or the file named by `azure.patFile` (organization-scoped, Code Read, Pull Request Threads Read & write) and restart the OpenCode service. |
| `The provider reports the usage quota as used up (provider.quota)` / `ChatGPT reports the subscription usage limit as reached (provider.chatgpt-limit)` / `ChatGPT reports the usage limit set by the workspace's admin as reached (provider.chatgpt-workspace-limit)` and the other used-up usage or spend limits (`provider.free-limit`, `provider.go-limit`, `provider.budget-limit`, `provider.model-budget-limit`) | The stage failed without a retry, which would fail the same way; AZPR also refused OpenCode's own retries. Choose another model in the settings, or wait until the limit resets. Where the provider said how long to wait, the failure also names about when that ends, in the time zone of the OpenCode process. |
| `OpenCode refuses its free models while an OpenCode Go plan is active (provider.go-active)` | Waiting does not end this one. Choose another model in the settings, such as one of OpenCode Go. |
| `azure.patFile could not be used …` / `azure.patFile changed since OpenCode loaded it` | Make it a regular file you own with only the PAT (`chmod 600`), or restart the OpenCode service after replacing it. |
| `Azure DevOps refused … (HTTP 403 …)` | Add the missing PAT scope or project/repository access. |
| `network error (ConnectionRefused)` with a hint to set `azure.proxy` | dev.azure.com is reachable only through a proxy; set `azure.proxy` (see [proxies](AZURE_DEVOPS.md#proxies-and-tls-inspection)). |
| `the server's TLS certificate was not accepted (…)` | The proxy inspects HTTPS; set `azure.caFile` to its root CA certificate. |
| `A proxy refused … (HTTP 407)` / `A proxy or gateway answered …` | The proxy wants credentials in `azure.proxy`, or it blocks dev.azure.com. |
| `Content search notice: Content search (azpr_search_code) was unavailable: …` (also among the report's limitations) | The repository archive is over `azure.archiveMegabytes`, or is one AZPR cannot read (ZIP64, encrypted, damaged). The review ran, but sessions could not search file contents, so callers and other uses of changed code may be unchecked. Raise `azure.archiveMegabytes` (at most 1024) where the notice names it and restart the OpenCode service; the archive is held in memory during a review. |
| `azpr_read_file failed: …` in a stage's tool errors | The model asked for a missing path or invalid range; the review continues and reports the gap. |
| `The session received another message during this turn; its output cannot be assigned to the authorized request` (`failure=transient`) | Something other than the reviewer's own prompt arrived in its session while it answered, so the answer is not taken; the stage ran once more in a new session. Known cause: a message someone sent to that session. The instruction files OpenCode loads beside a file a reviewer read, and its notice that a background command ended, no longer count (0.5.1), and neither does what OpenCode writes after a response that reached the model's output limit (0.5.4: see the next row). |
| `A response of this turn reached the model's output limit (finish=length)` (`failure=output-limit`) | A response of that turn ended with the finish `length`, so it is not whole and nothing of that turn was taken. Usually the model's answer was longer than its output limit allows; some providers end a response the same way when the prompt fills the model's context window. Where the session then has no usable answer, a shard of several files is split in two and runs again as two halves (`part 1a of 1`, `part 1b of 1`; before 0.5.7 `shard 1/1a`, `1/1b`); a stage that fails this way is not run again in a new session, as the same input is likely to be cut again, so a shard of one file, a duplicate check or a planning page fails; a fix check or a rating of several findings is split like a shard (`batch 1a of 1`), and one finding alone fails; a correction or follow-up that fails this way leaves the latest usable answer standing, where there is one (`repair=failed:output-limit`, `follow-up=failed:output-limit`). Where the reviewer's shard had several files, a `workflow.shardFiles` below that number gives each shard fewer files, which can shorten its answer and its prompt; a model that allows longer answers can help in any stage where the answer was long, and one with a larger context window where the prompt filled it. The same words with another class (`failure=permanent` for a person's interrupt or a refused key, `failure=transient` for a broken stream, `failure=overflow` where a compaction was attempted) say that a response was cut before something else decided how the turn ended; that class decides what was done. |
| `The admitted prompt is absent or ambiguous in the session context: it is not among the session's messages exactly once` (`failure=permanent`) | The prompt of that turn is gone from the reviewer's session, or is there twice. Someone may have taken it back in that session (in OpenCode 2.4.2's terminal UI, Esc pressed twice before the model answered; or `/undo`), or a compaction may have removed it. `/undo` can also change files in the working directory. Nothing of that turn is accepted and it is not tried again: the stage keeps its latest usable answer if it has one (its line in the receipt then says `repair=failed` or `follow-up=failed`), and fails otherwise. Read the receipt before running the review again. To stop a run, use `/pr-stop` in its conversation (or the panel's stop step), not Esc or `/undo` in one of its reviewer sessions: an interrupted turn fails the same way. |
| `Reviewer execution did not finish successfully (session=…; terminal=interrupted; …; finish=error)` (`failure=permanent`) | OpenCode interrupted a step of that session's turn: a person stopped the session in OpenCode, or, with `shell: "ask"` or `"inherit"`, declined its shell request without a message, as OpenCode's full-screen terminal UI and its desktop app decline in AZPR's sessions. The turn ends there: AZPR takes no answer of it, gives nothing to what OpenCode starts in the session afterwards, and does not try it in a new session. The stage record says whether the stage kept an earlier answer (`repairFailure`, `followUp`) or failed. Where a decline was the cause, approve the command next time, or keep `shell: "deny"` where reviewers should run none. |
| `[AZPR] /pr-review reached OpenCode as an ordinary prompt, not as a command, so AZPR stopped it` (any AZPR command) | The text was sent before OpenCode had loaded its commands, typically with `opencode --prompt` at startup; see [above](#a-startup-slash-command-becomes-an-ordinary-prompt). Nothing ran. Type the command once it shows in the slash-command list. |
| `permission.rejected` … `cannot run a shell command that OpenCode cannot analyze` | With shell allowed, a reviewer's command used something OpenCode's scanner cannot follow (an alias, for instance), for which OpenCode asks for every directory; AZPR refuses that, and the model is told to rewrite the command. |
| `permission.rejected` … `cannot use paths outside the local OpenCode project` | A reviewer used a native tool on a repository path; it was refused instead of waiting for an approval and the model was pointed to the azpr tools. |
| `settings.json changed since OpenCode loaded it` | Restart the OpenCode service. Running commands were unaffected. |
| `/pr-deep is off: models.deep.reviewers names no model` (or `/pr-quick`) | That mode's list of reviewer models is empty, and no mode falls back to another mode's models. List at least one with `/pr-setup` (`--deep-model`, `--quick-model`) or in the settings file, then restart the OpenCode service. |
| `The selected review.reviewers[1] model (…) is unavailable in the host catalog` (or `rater`) | The entry at that position of `models.review.reviewers` (positions count from 0), or the named rater, is not a model OpenCode offers; no fallback was selected. Correct it and restart the OpenCode service. |
| `OpenCode tried to compact this session, as it does when the model's context is full, and AZPR does not allow that` (`failure=overflow`) | The session filled its model's context, or the provider refused a request for its size. A reviewer's files, or the findings of a fix check or a rating, are split in two and run again, down to a single one. Nothing needs doing unless one alone was too much as well. For a file the receipt then has a `Coverage notice`; for a finding of the fix check its `Since notice` says that a session failed; for a finding to rate the report says, among its limitations, that it keeps its reviewer's severity. In another stage a warning says what was kept. |
| `Coverage notice: …` in a receipt | A changed file was not reviewed, or not in every pass: the report names it under its coverage line (a run in which every session failed has no report). The notice says what to change first (the cause of a failed session, or OpenCode's limit for a model that one file was too much for, see [settings](SETTINGS.md#how-much-context-a-session-may-use)) and gives the command that then reviews those files. |
| Review warning: `The review session (reviewer 2 of 2, part 1 of 3) failed (…); its 25 file(s) were not reviewed in this pass` | One reviewer session failed, after a retry where the failure was transient. The other sessions' work is kept: the files count as reviewed when another pass reviewed them, and the second coverage number (files reviewed in every pass) is lower. |
| Review warning: `The duplicate check of /path failed (…); its N findings stay reported and may include duplicates` | The session that compares what different reviewer sessions reported in that file failed. No finding was lost; read those findings for repeats before publishing, or exclude a repeat with `/pr-comment --exclude`. |
| Review warning: `The severity rating failed (…); its N finding(s) keep their reviewer's severity` | A rating session failed, after a retry where the failure was transient; `(batch 2 of 3)` after `rating` says which of several. The findings are complete; their levels are the reviewers' own, which other models may have set on another scale. `/pr-comment --severity` changes a level for publication. |
| `N of the M session(s) that checked the earlier findings failed` in the `Since notice` of a receipt | A session that checks what became of the earlier review's findings failed, could not be started or gave no usable answer; its line in the receipt says why, or the words after `failed` where no line does. Its findings are listed as "cannot tell" and count as not fixed, unless a reviewer reported them again; the review itself is not affected. Where the notice goes on with `To have N finding(s) checked again`, run the command it gives; nothing has to be pushed first. |
| Review warning: `Removed N exact duplicate finding(s)` | Sessions reported records that are identical in every field; the runtime kept one of each. Nothing needs doing. |
| `[AZPR <run>] INCOMPLETE` with `Every review session failed: …` | No reviewer session produced an answer; the reason names the first failures (a provider error, a model that is not available, a file that fills the model's context). Fix the cause and run the review again. |
| `Host configuration changed private agent …` | Another config or plugin changed an `azpr-*` agent; resolve it and reload. |
| `No completed review is available for this conversation` | Run the comment command in the review's conversation, or run a new review. `/pr-comment --list` shows what is saved for a conversation. |
| `Review <id> does not say how its findings were produced in a way this version knows` | The saved review's record is of no kind this version knows (a review that 0.4.x saved, for instance). It can be listed and shown, but not planned, adjusted or published; run a new review. |
| `Review <id> is a /pr-deep review, and models.deep.reviewers names no model to plan its comments with` | Comments are planned by the first reviewer model of the review's mode, and that mode is off now. List a model there and restart the OpenCode service; a saved preview can be posted without one (`/pr-comment <id> --publish`). |
| A `/pr-comment` command acted on another review than you meant | Without an ID it acts on the conversation's current review, the one completed or used there last; the `STARTED` notice and the receipt name it (`Acted on review …`). Put the ID of the one you mean first (`/pr-comment --list` shows them); an adjustment is undone with `--reset`, and a preview posts nothing. |
| `Source notice: the PR source moved during the review (… → …)` or a report that opens with `The PR source moved during the review` | The PR got new commits while it was reviewed. The review is of the commit it read; where it is COMPLETE it is saved and can be commented on as usual (a PARTIAL one cannot, as always). Its report lists what Azure DevOps names as changed after the reviewed commit and the findings there, or says that it could not be listed. Run a new review where you want the new commits reviewed. |
| `The PR's source is not the reviewed commit: …` and `CHANGED` rows in a publication receipt | The PR's source commit is another than the reviewed one (a push during the review or after it, or a force push). Each comment was sent where the lines it quotes are now; a `CHANGED` one was not sent, for the reason its row gives (its quoted lines changed, could not be mapped, repeat, a listed place moved, or its file is gone, binary or too large). A later publication checks them again; a new review covers the changed code. |
| `Automatic publication posted nothing: the PR's source is not the reviewed commit` (status `PREVIEW`) | Automatic publication posts nothing where the source commit it reads is not the reviewed one. Read the preview, then post it with `/pr-comment <id> --publish`, which places each comment as above. |
| `[AZPR <run>] INTERRUPTED` (`AZPR's record of this /pr-… says that it was still under way when its OpenCode process ended.`) | OpenCode ended while that command ran (it was stopped, or the machine or the WSL distribution restarted), and AZPR delivered this receipt where the command would have answered, the next time it loaded in that project folder. Where a receipt of the same run arrived before it (its record could not be removed then), that receipt stands. Otherwise a saved review that it names was saved before OpenCode ended (`/pr-comment <id> --show`), and where it names none, run the review or the check again if you still need its result. For a comment run, read the preview with `/pr-comment <id> --show` before you publish again: comments posted before OpenCode ended stay on the PR, and an automatic publication may have held items for a person. Its `Session notice` says what became of the run's sessions that no saved review keeps. |
| `Save notice: …` or `Record notice: …` in a receipt | Something the run wrote under the private state directory could not be saved (a full or read-only disk, say); the line says what is lost after a restart. Free the space or fix the directory's permissions; the review or preview works in this OpenCode process as long as it runs. |
| `[AZPR <run>] REPLACED; source review=<id>` (`This run's preview was replaced before its receipt: …`) | Another `/pr-comment` command adjusted, planned again or posted this review's preview while that run's sessions were cleaned up. What the run planned is no longer what would be posted, so it is not shown; read the other command's receipt, or `/pr-comment --show`. |
| `Started automatically after review <id> completed (afterReview.review: preview)` or `(--publish)` | This comment run followed a COMPLETE review because of `afterReview` or the review command's flag; it is otherwise an ordinary `/pr-comment` run. |
| `Automatic publication held back N item(s) for a person: …` (status `POSTED` or another publication status) | Those items' text has an `@<…>` mention, an image, HTML that embeds content or runs a script, HTML that hides text (a comment, `<!…>`, `<?…>` or `</` without a tag name), or a `javascript:`, `vbscript:`, `data:` or `file://` link; the other items were published. Literal code counts only for mentions, or where its Markdown could be read another way (a fence in a list or after an HTML line, a backtick after a link, tag or bare address; see [commenting](COMMENTING.md)). Read the preview, then post the held items with `/pr-comment <id> --publish` (posted items are `ALREADY_PRESENT`). `result.json` lists them under `automatic.heldBack`. |
| `Automatic publication held back every item: …` (status `PREVIEW`) | Every item was held for one of those reasons, so nothing was posted. Read the preview, then post it with `/pr-comment <id> --publish`. |
| `Automatic publication found nothing new to post: …` (status `NOTHING_TO_POST`) | The notice says which of two reasons applied. Every finding is already discussed by a live thread of the PR, typically AZPR's own comment from an earlier run, so only a repeated summary would have been posted. Or, for a review made with `--since`, no finding was reported new since the earlier review and the plan holds no inline comment; the PR may then have no summary of AZPR's yet. Nothing was posted. `/pr-comment <id> --publish` posts the summary; after `--since` the notice names that command. Where a summary for the reviewed commit and this set of inline comments is on the PR already, the command finds it and posts none. |
| `Automatic preview skipped: the review has no findings to comment on` (or `publication`) | Nothing was planned, posted or sent to a model. `/pr-comment <id>` still previews a summary-only comment. |
| `Automatic … skipped: another AZPR command is running in this conversation or on this PR` | Wait for that command, then run the `/pr-comment` command the notice names. |
| `Automatic comments are off for this review (stopped: …)` on a COMPLETE receipt | `/pr-stop`, a timeout or an unload arrived while the finished review's report was delivered. The review is kept; no comment step started. Run `/pr-comment <id>` to preview it. |
| `Unknown option after the PR URL` / `Use at most one of --preview, --publish or --no-comment` | After the URL come at most `--since` and one of these three flags, in either order; start your context with a word. Nothing was started. |
| `What follows --since must not begin with an Azure DevOps URL. …` | An Azure DevOps URL came right after `--since` (or after the comment flag that followed it), as in `/pr-review --since <URL>`. Without a URL before it, `--since` takes the PR of the conversation's current review, and an Azure DevOps URL right after it is never taken as context, also not that of a work item. Nothing was started. To review the PR that the URL names, put it first: `/pr-review <URL> --since`. To give the URL as context for the PR of the current review, begin the context with a word: `/pr-review --since see <URL>`. A comment flag goes before that word (`/pr-review --since --no-comment see <URL>`): after it, the flag is part of the context, and what `afterReview` says is done. |
| The command list describes the review commands as `AZPR is not ready here; run /pr-setup to see what it needs` | This OpenCode process found no usable settings for this project directory when it loaded AZPR: none yet, settings it cannot use (settings of 0.4.x among them), or settings that were saved from another project directory since. `/pr-setup` says which, and running a review command answers with one of the next rows. |
| `SETUP REQUIRED` … `Settings at … cannot be used: …` | The reason names the problem the settings have now (no file yet, an unreadable file, invalid JSON, a setting that fails validation, an unusable PAT file or `enabled: false`) without its value. Fix it, then restart the OpenCode service. |
| `SETUP REQUIRED` … `settings.json is from AZPR 0.4.x (settings version 2), which this version does not read or change` | This version neither uses nor changes a settings file of 0.4.x, and `/pr-setup` answers the same. Update the file with AZPR 0.6.1, or move it away and run `/pr-setup` to set AZPR up anew (see [upgrading from 0.4.x](INSTALLING.md#upgrading-from-04x)). |
| `This version of AZPR does not update settings of AZPR 0.4.x.` | The terminal part of an earlier AZPR asked this version to update settings of 0.4.x; nothing was saved. See the row above. |
| `No --pat-file was given, and the default PAT file … could not be used` | `/pr-setup` looked for the PAT in `${XDG_CONFIG_HOME:-~/.config}/azpr/pat` (or, with `--replace`, the PAT file already set). Create it as the [quickstart](QUICKSTART.md#save-the-pat-in-a-private-file-terminal) shows, or name your file with `--pat-file`. Nothing was saved. |
| `RESTART REQUIRED` … `can be used now, but AZPR found no usable settings when OpenCode loaded it for this project directory` | Settings were saved after this OpenCode process loaded AZPR, by a setup in another project directory or by hand. A first setup is loaded at once only where it ran; restart the OpenCode service here. |
| `RESTART REQUIRED` … `are saved, but AZPR could not load them: …` | A first setup was saved, but loading it failed for the reason named (another plugin's command with a reserved name, for example). Remove the cause and run `/pr-setup` again, or restart the OpenCode service. |
| Setup dialog: `That is not an Azure DevOps token: it has characters other than letters, digits, "-" and "_"` | Something came along with the token, such as quotes around it or a name before it. Paste the token alone. |
| Setup dialog: `Azure DevOps did not accept this token for the organization "…"` | The token is mistyped or expired, or was created for another organization. Create one for this organization and paste it again. |
| Setup dialog: `Azure DevOps could not be reached` / `The TLS certificate of the connection was not accepted` / `The proxy asks for a user name and password` | The way to `dev.azure.com`: choose "Set a proxy and try again" (or the CA certificate file) in the dialog; see [company networks](ENTERPRISE.md#company-networks). The same token is then checked again. |
| Setup dialog: `The saved token was saved for the organization "…"` | The organization was changed: the token the settings name is not sent to another organization, and is not saved for one, also while its file cannot be read. Paste a token of the new organization; the two are saved together. |
| Setup dialog: `The saved token is checked only through the saved proxy and with the saved CA certificate file` | A proxy or a CA file was entered that is not saved yet, and the token field was left empty. Paste the token: a saved token is not sent a way the saved settings do not name. |
| Setup dialog: `An earlier token is still on disk` | The new token is in a file made for it (`pat-<organization>` beside the earlier file, with a number where that name was taken), and the settings name that file: the organization was changed, or the settings named the default PAT file `azpr/pat`, which setup only reads because several settings files may use it. The token these settings had before is still in the file the message names: delete that file if you no longer need it. |
| Setup: `The token was checked for the organization "…", but the settings name "…" now` | Another setup (another project directory, another OpenCode process) changed the organization while this one's dialogs were open. Nothing was saved; run `/pr-setup` again. |
| Setup: `Another setup is active, or its lock was left behind` | Two setups saved at the same moment, or a process ended while it held the lock. Neither the token nor the settings were written by this one. Save again; if no setup is running, delete the lock file the message names. |
| `The file that azure.patFile names holds something other than one token; it was left as it is` | The settings name a file that is not a token file, and setup does not replace it. Correct `azure.patFile` in the settings file, or remove that file if it is yours to remove. |
| Setup: `The token was saved, but the settings were not: …` | The token file holds the new token; the settings file could not be written for the reason named (another setup that holds the lock, or the file changed meanwhile). Save the change again. |
| Setup dialog title `AZPR settings · restart needed` | Settings were saved that the loaded runtime has not read. They take effect after `opencode service restart`; until then AZPR refuses new reviews. |
| `/pr-check` row `AZPR` WARNING: `Another AZPR entry is configured but not running` | Two `plugins` entries load AZPR, usually after `opencode plugin add` with a new version on OpenCode 2.5.x, or with a new tag of the Git package; OpenCode runs the first and lists the other as a duplicate. Remove the one you do not want (see [upgrading](INSTALLING.md#upgrading)). |
| `This review's private data is no longer available` | The review was evicted or its data removed; run a new review. |
| `PROGRESS — Planning comments: the grouping failed (…); planning goes on without grouping repeated places.` | The pass that looks for one defect at several places before the planning pages could not run (a provider error, for instance). Nothing else is lost: the comments are planned as before 0.4.6, one per place; `/pr-comment` plans again, with the pass. |
| `PROGRESS — Planning comments: N findings are too many to look through for one defect at several places; planning goes on without grouping them.` | The pass reads its findings inline, and their summaries and suggestions alone are longer than it takes (60,000 characters). No pass ran; the comments are planned one per place. |
| Skipped finding: `… the PR already has a comment of AZPR's on these quoted lines (thread N), and a second one is not put on them` (for a combined comment: `A combined comment for … did not meet the combination rules (…)`) | A comment for several places and a comment for one place do not find each other on the pull request, so neither is planned onto quoted lines that carry the other kind. The planner kept the comment there also after the correction turns. The finding stays in the summary index. `/pr-comment` plans again; where the existing thread covers the finding, the planner should skip it as discussed. |
| Skipped finding: `The comment planner repeated a checkpoint without progress` or `did not finish the page in 4 sessions` | The planner kept asking for more reading on that page; the finding has no inline comment but stays in the summary index, and the other comments were planned as usual. Inspect the page's planning stages; `/pr-comment <id>` (a preview) plans again. |
| `Stage inactivity watchdog stopped this stage: no activity for … s after …` (`failure=idle`, plus an inactivity notice) | AZPR saw no activity for `workflow.stageIdleSeconds` while the stage waited for the model stream, a tool, an approval or OpenCode; it ran again in a new session. Repeated stops after `model request N was sent` point at the provider. Raise the setting only if a model really needs longer for one answer (the live stages recorded before 0.5.0 stayed under 151 s without any event). |
