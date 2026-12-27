# Validation

This page holds what is current: a summary of what was tested, the host
behaviour that AZPR dates with what checked it on the tested OpenCode
release, the records of the latest releases, the measurements that the
README, the team guide and the design rules cite, and the known limitations.
Host integration, provider admission, source fidelity, model quality and
publication are separate claims; a passing fixture establishes only the
first.

Earlier records are not kept on `main`; [validation history](VALIDATION_HISTORY.md)
links them as they were written: the acceptance of every release from 0.1.0 to 0.6.4, the
comparisons of OpenCode releases up to 2.4.5, the live runs and measurements
of those versions, and the MCP-based revisions before them. A record names
the version it was made with and is not rewritten; when this page has grown
again, its oldest records leave it unchanged and that page links them.

## Summary

- **Every change, in CI.** `npm run check` and the offline test suite, then
  fourteen runs on the real host of the tested OpenCode release (the README's
  [Compatibility](../README.md#compatibility) row names it) with isolated profiles and
  fake model and Azure DevOps services: fresh, replacement and native
  installation (including an authenticating proxy, a custom CA certificate, a
  foreign MCP server behind CodeMode and an image model), a 120-file review
  in shards and two passes with a context-overflow split and idempotent
  publication, a refused background summary and a pass that fails while the
  other completes, the last two once more with debug off, where a run deletes
  its sessions when it ends, shell requests that a person declines with and
  without a message, a reviewer that a person stops while the notice of its
  background command waits, answers cut by the model's output limit, an OpenCode
  that ends while a review runs, as the managed service and as `opencode
  serve`, and, in the real terminal UI, the review panel and a setup from a
  profile without settings, each installed from source and as OpenCode's
  plugin manager installs the package.
- **Live, with real models on Azure DevOps Services.** Reviews, comment
  previews and publication on three test PRs with 1, 35 and 316 changed
  files. On OpenCode 2.1.4 with gpt-6-luna, all six quick and review runs
  completed without a retry or a failed stage; both modes found all 24 seeded
  policy defects of the 316-file PR and the 3 known defects of the 1-file PR.
  Live automatic publication on the 35-file PR (OpenCode 2.1.2) posted and
  read back its comments, and a second run on the unchanged PR wrote nothing.
  Later releases ran gpt-6-luna reviews there for what they changed: a first
  setup in the dialogs, a review stopped from the terminal panel, a preview
  adjusted and then posted, a preview posted after a push to the PR, the
  order of the posted comments, an OpenCode service upgraded with the release
  notes' commands, and, on a test PR made for it, reviews with `--since`.
  Each is in the records of its release; the list that this summary carried
  through 0.6.1 is in
  [validation history](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#live-runs-by-release-as-the-summary-listed-them-through-061).
  The latest: with 0.11.0 and gpt-6.1-terra, six reviews of a test PR, five of
  them made with `--since`, with the comments of three posted, one of them
  after a forced push: none was posted twice ([the
  record](#comments-of-reviews-made-with---since-on-azure-devops-2026-12-26)).
- **Every release.** Following the [releasing guide](RELEASING.md), the
  candidate is installed from a clean source archive and from its public Git
  commit before it is tagged, and the published npm package is installed from
  the registry; its integrity must match the package built from the tag.
  Since 0.5.7 the tag's own workflow publishes it, once CI has passed on the
  tagged commit, with a provenance attestation.
- **A public benchmark.** On the 50 real pull requests of Martian's
  [Code Review Bench](#martian-code-review-bench-2026-11-05-and-06),
  `/pr-deep` with Claude Opus 5.5 found 67.7% of the issues a reviewer should
  catch and 74.2% of the High and Critical ones, scored with the benchmark's
  own pipeline and judge. That recall is higher than any of the 21 tools on
  the benchmark's dashboard; on its overall F2 score AZPR would place sixth.
  The 0.4.6 candidate, [measured the same way](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#martians-code-review-bench-measured-again)
  on 2026-11-21, found 67.1% and 75.8%, again the highest recall, with an F2
  that would place eighth: one run each, and within one run's sampling error
  of 0.3.5. Both reviewed with two reviewers and a verifier. 0.5.0, with
  [its default two passes of the same model](#050-on-martians-code-review-bench-with-claude-opus-55-2026-11-25),
  found 73.4% and 80.3%, again the highest recall and High and Critical
  recall, with an F2 that would place sixth, at 83% of 0.4.6's model cost; a
  second run, with three passes, found 69.6% and 78.8% at 121%. One run each:
  no difference from 0.4.6 or 0.3.5 is larger than runs of one setup differ.
  On 24 pull requests of ReviewBench's test set,
  [scored by ReviewBench's own judge](#050-against-046-on-reviewbench-with-its-own-judge-2026-11-24)
  against 0.4.6 with GPT-6.2 Sol, 0.5.0's two passes found about as many
  reference issues (49.1% against 51.5%) at 58% of the cost, with 89.7% of
  their findings judged valid against 93.2%; three passes matched 0.4.6, and
  four, at about its cost, found 54.8%, a gain of about one run's variation.

The test-PR runs show that the workflow works and what it found on those PRs;
the benchmark measures how much of a published reference set it finds.
Findings still vary between models and runs; see
[known limitations](#known-limitations).

## Host behaviour that AZPR dates

AZPR dates a host behaviour it relies on as "OpenCode A to the tested
version", or as a change between two releases. This is the one table of
those statements: where AZPR says each, and what checked it on the tested
release. A move of the tested version checks every row again on the new
release and changes, in place, the rows whose behaviour or check changed;
the comparison of that move says which rows those were. As it stands, the
table is the check on OpenCode 2.6.7 that the
[comparison with 2.5.1](#opencode-267-compared-with-251-2026-12-23) made for
0.7.1. A check that a later change of AZPR's made is named in its row, with
its date.

"Said in" names where AZPR says it: AGENTS.md, the rule file of an area
(`rules/setup.md` is `docs/rules/setup.md`), a source file of `src/` (the
terminal part is `src/tui-*.mjs` and `src/tui-view.jsx`), "tests" for the
comments of the unit tests and fixtures, and a document by its name (the
README, CONTRIBUTING, and ARCHITECTURE, AZURE_DEVOPS, DEBUGGING, ENTERPRISE,
INSTALLING, QUICKSTART, REVIEWING, ROADMAP, SETTINGS and VERIFICATION under
`docs/`); dated records (the dated sections of this file, its history, the
changelog, the release notes and ROADMAP's done entries) are left out.
"Fixture", "control" and "probe" are [what ran on 2.6.7](#what-ran-on-267);
"source" is the reading of OpenCode's code (in tag `v2.6.7`, at the path and
the symbols that the row names), where the behaviour is the same at 2.5.1 and
2.6.7 unless the row says otherwise.

| Behaviour | Said in | Checked on 2.6.7 by |
| --- | --- | --- |
| Usage in assistant messages for the simulated review on OpenCode 2.5.1 and 2.6.7, including its overflow attempt | [Performance counters](DEBUGGING.md#performance-counters), `src/host.mjs` | `host-v2-comment-scale.mjs`, which compares the review counters with the debug totals |
| A request's instruction part, built from sources kept as `{ key, text }` and joined with a blank line; what the host adds for a conversation's place to every request, from 2.6.3 with the temporary directory as a source of its own | `host.mjs`; ARCHITECTURE; tests | `ca` and `upd` probes; `parts` and `form` controls; the smoke's step for the configured instruction file; the request comparison; source: `packages/core/src/instructions/builtins.ts` (`core/temp-dir`) |
| The message the host leaves after a native read beside an instruction file, and the files its metadata names; which files it loads (`AGENTS.md`, from 2.3.1 also `CLAUDE.md`, from 2.4.4 at most 512 KiB and also after a read on a paired machine) | `host.mjs`; ARCHITECTURE; tests | `n1` probe; `hide` control; the smoke's step for the nested file; source: `packages/core/src/instruction-discovery.ts` (`filenames`) and `packages/core/src/session/instructions.ts` (`MAX_BYTES`, `SessionInstructions.discover`) for which files are loaded |
| The line of a request's environment that names the project folder ("Workspace root folder: <path>", 2.3.0 to the tested version) | tests | the smoke, which normalises that line in the request bodies it compares; source: `packages/core/src/instructions/builtins.ts` (`environment`) |
| The host's update of an instruction source, a `system` message that nothing else writes (from 2.5.0 with `instructionDelta` in its metadata) | `host.mjs` | `upd` probe; source: `packages/core/src/session/message-updater.ts` (`session.instructions.updated`, `instructionDelta`) |
| The prompt among the session's messages with its nonce, from the execution that takes it; one idle marker per execution, and none for the host's own shutdown | `host.mjs`; ARCHITECTURE | `turn-end` probe; `look` control; the restart fixture; source: `packages/core/src/session/message-updater.ts` (`session.execution.interrupted`, `clearCurrentRetry`) for the shutdown |
| A step the host ended by an interrupt: the error of type `aborted`, or the decline text on the call a person declined; from 2.4.5 also an assistant message the host found unfinished when an execution started or ended; from 2.4.5 a decline ends the execution as a person's stop does, with its marker, and withdraws the session's wakes; where the step's response had failed first, the execution ends as that failure (2.4.2 to the tested version) | `rules/private-sessions.md`; `host.mjs`; ARCHITECTURE; tests | the decline fixture (`plain`, `background`, `mixed`, `message`); source: `packages/core/src/session/runner/step.ts` (`classifyInteraction`), `packages/core/src/session/runner/llm.ts` (`settleStaleToolCalls`) and `packages/core/src/session/message-updater.ts` (`settleAssistant`) for the unfinished message and `packages/core/src/session/runner/step.ts` (`SessionStep.attempt`) for the order of a failure and a decline |
| **Ended:** a step that a person ended by declining one of its tool calls without a message is recorded as a shutdown, which leaves no marker: 2.3.0 through 2.4.4 | `rules/private-sessions.md`; `host.mjs`; ARCHITECTURE; tests | the decline fixture: on 2.6.7, as from 2.4.5, the marker of a person's stop follows such a step |
| The executions the host starts by itself after a turn for a notice that a person's stop or a failure of the turn left waiting, and for one that came after the run; an execution goes on while input reaches the session and leaves its marker when it ends | CONTRIBUTING; tests | the decline fixture (`stop`, `failed`, `late`); the race in `turn-end` |
| The notice that a background command ended, with the shell's ID and state; a command still running at its timeout moves to the background (2.3.1 and later; after 120 seconds by default) | `session.mjs`; ARCHITECTURE; SETTINGS; tests | `shell` and `shell ask` probes; the decline fixture; source: `packages/core/src/tool/plugin/shell.ts` (`DEFAULT_TIMEOUT_MS`) for the timeout and its default |
| A session's messages in a request: every user message with the ID of the stored one | tests | source: `packages/core/src/session/runner/to-llm-message.ts` (`toLLMMessage`); `hide` control, for the ID of a load |
| A broken stream: the step is retried in the same session (2.3.0 to the tested version), and the retry mark is cleared once the retried step starts (2.4.5 to the tested version) | AGENTS.md; `session.mjs`; `runtime.mjs`; ARCHITECTURE; DEBUGGING; tests | the smoke's step for a broken stream (retried in the same session); source: `packages/core/src/session/runner/retry.ts` (`policy`) and `packages/core/src/session/message-updater.ts` (`session.step.started`) |
| The finish of a step whose response reached the output limit, the error on the marker of an execution ended for it, and the notice the host writes after such a step | `host.mjs`; tests | the output-limit fixture; source: `packages/core/src/session/runner/llm.ts` (`CONTINUE_AFTER_OUTPUT_LIMIT`) for the notice |
| The native read returns at most 2,000 characters of a line through 2.4.2, and from 2.4.3 a line whole where it fits a page of 50 KiB | `rules/persistence.md`; `host.mjs`; tests | the comment-scale fixture; `rows` control; source: `packages/core/src/tool/read-filesystem.ts` (`MAX_READ_BYTES`, `textPage`) |
| Compaction in a turn once the context reaches the window less the larger of 15 % of it and, for a window of at least 32,000 tokens, 16,000 tokens, where no buffer is configured (2.3.0 to the tested version); a background summary (`compaction.background`, on by default from 2.3.1; `experimental.background_compaction` from 2.1.4) publishes nothing in the turn | `session.mjs`; `runtime.mjs`; ARCHITECTURE; REVIEWING; tests | source: `packages/core/src/session/compaction.ts` (`calculateCeiling`, `RESERVE_MIN`, `RESERVE_SHARE`); the comment-scale and background-compaction fixtures |
| A used-up limit carries a type of its own: spend limits from 2.2.0, ChatGPT's and OpenCode Go's usage limits from 2.2.3, a ChatGPT workspace's limit from 2.4.0, from 2.5.1 the Claude Code provider's plan limit as `provider.quota`, and from 2.6.0 the refusal of a free model beside an OpenCode Go plan (`provider.go-active`) | `host.mjs`; ARCHITECTURE; tests | the smoke's steps for a ChatGPT workspace's limit and for a Go plan (no new session); `limit` control; source: `packages/core/src/session/to-session-error.ts` (`toSessionError`, `budgetLimit`, `goLimit`, `provider.go-active`) and `packages/core/src/plugin/provider/claude-agent/language-model/convert-claude-stream.ts` (`QuotaExceeded`) for the other types |
| The wait that a provider asks for with a used-up limit (`retryAfterMs`), counted from when the failure was recorded (2.5.0 to the tested version) | `session.mjs`; ARCHITECTURE; tests | the smoke's step for a ChatGPT workspace's limit, also on 2.5.0; a probe with a stand-in for the Claude Code program, also on 2.5.1; source: `packages/core/src/session/to-session-error.ts` (`retryAfterMs`) |
| A provider host that cannot be reached is retried for up to an hour (2.3.0 and later) | DEBUGGING; SETTINGS | source: `packages/core/src/model-retry.ts` (`isUnreachable`, `unreachableSchedule`) |
| A command that throws answers `CommandExecutionError`, which the protocol sends with HTTP 500 (2.3.0 to the tested version) | tests | the smoke's step for a mode without models; source: `packages/protocol/src/errors.ts` (`CommandExecutionError`, `httpApiStatus`) for the status |
| Commands that change after loading are announced without their location (2.3.0 to the tested version); the full-screen terminal UI reads its commands again all the same (2.4.3 to the tested version; measured on 2.4.3, 2.4.5, 2.5.0, 2.5.1 and 2.6.7) | `setup.mjs`; ARCHITECTURE; `rules/setup.md` | source: `packages/core/src/command.ts` (`Command.Event.Updated`) and `packages/client/src/solid/data.ts` (`refreshCatalog`) (both halves); the setup fixture, which waits for the suggestion of the real command after a first setup |
| A startup prompt can reach a conversation as an ordinary prompt (`opencode --prompt`, from 2.1.2; from 2.4.5 also `-p`) | `rules/authorization.md`; ARCHITECTURE; DEBUGGING | `early` and `stray` controls; the smoke's step for a command sent as a prompt; source: `packages/cli/src/commands/commands.ts` (`Flag.withAlias("p")`) for the flag and `packages/tui/src/routes/session/index.tsx` (`catalogReady`) for the submission, which still waits for the model catalog alone |
| The plugin list names a second AZPR entry as a duplicate plugin ID (2.1.4 to the tested version) | `host.mjs`; ARCHITECTURE | the native smoke's duplicate-entry step |
| A plugin is loaded into a running service and replaced when its entry changes (2.3.0 and later); the host updates an entry that follows a version and leaves exact versions and tags pinned (2.4.0 and later) | README; INSTALLING; QUICKSTART | source: `packages/core/src/plugin/supervisor.ts` (`PluginSupervisor.activate`) and `packages/util/src/npm.ts` (`follows`) |
| `opencode plugin add` puts another version of an npm package in the place of its entry and keeps the entry's options (2.6.0 to the tested version); on 2.5.x, with a Git package and between npm and Git it adds a second entry | README; INSTALLING; DEBUGGING | the `plugin add` runs on 2.5.0, 2.5.1 and 2.6.7; source: `packages/cli/src/commands/handlers/plugin/add.ts` (`writePluginConfig`, `configured`) |
| Answer text and reasoning are published as delta events, what is pending within 100 ms (from 2.6.5 the first piece of a part at once) and when a part ends (2.3.0 to the tested version); a subscription gets only the event types it names (2.2.0 and later) | `host.mjs`; ARCHITECTURE | source: `packages/core/src/session/runner/publish-stream-event.ts` (`deltaBatchInterval`), `packages/schema/src/session-event.ts` (each event's `type`) and `packages/core/src/plugin/host.ts` (`subscribe`); the smoke's inactivity step |
| Bun 1.4.4, whose fetch takes per-request `proxy` and `tls` options and rejects a refused tunnel with the proxy's status | `host.mjs`; `azure.mjs` | the binary's own version; the smoke's proxy and CA steps (a 407 explained) |
| The error of `session.get` and `session.remove` for a missing session: `Session.NotFoundError` from 2.2.4 through 2.5.1, `SessionNotFoundError` from 2.6.0 | `host.mjs`; `rules/persistence.md`; ARCHITECTURE; tests | the background-compaction fixture with `--cleanup`, also on 2.5.0; source: `packages/plugin/src/promise/adapter.ts` (`isMissingSession`, `SessionNotFoundError`) |
| A conversation nobody named has no stored title (2.3.0 to the tested version) | `host.mjs`; tests | the smoke's naming step; source: `packages/core/src/session.ts` (`Session.create`) and `packages/util/src/session-title-fallback.ts` (`displayLabel`) |
| A forked conversation holds copies of the messages before the fork, with their texts and metadata, and none of what still waits in the inbox; the ID of a copy is the fork's own and the message's number, which has no leading zeros (seen on 2.5.0 and 2.6.7, 2026-12-24) | `tui-model.mjs`; `rules/terminal-panel.md`; ARCHITECTURE; tests | the panel fixture's fork step, also on 2.5.0; source: `packages/core/src/session/projector.ts` (`projectFork`, `forkedID`) |
| The terminal loads the newest 20 messages of a conversation it opens, and each step of a model is one; a session's messages can be listed by type, page by page, also those from before a compaction (seen on 2.5.0 and 2.6.7, 2026-12-26) | `tui-model.mjs`; `tui-view.jsx`; `rules/terminal-panel.md`; ARCHITECTURE; tests | the panel fixture's conversation that went on after its review, also on 2.5.0; source: `packages/client/src/solid/data.ts` (`messagePageLimit`) and `packages/protocol/src/groups/message.ts` (`SessionMessagesQuery`) |
| Where a person undoes a prompt and writes on, the prompt and the messages after it are taken away, and `session.revert.committed` says so once they are gone (seen on 2.5.0 and 2.6.7, 2026-12-26) | `tui-view.jsx`; `rules/terminal-panel.md`; ARCHITECTURE; tests | the panel fixture's prompt that is taken back, also on 2.5.0; source: `packages/schema/src/session-event.ts` (`RevertEvent`) and `packages/core/src/session/projector.ts` (`SessionEvent.RevertEvent.Committed`) |
| An agent's default `external_directory` permission is `allow` (2.0.31 to the tested version) | `runtime.mjs`; tests | source: `packages/schema/src/agent.ts` (`default`) and `packages/core/src/agent.ts` (`Info.default`) |
| 2.4.0 and later ask for every directory (`*`) for a shell command they cannot analyse | `runtime.mjs`; DEBUGGING | source: `packages/core/src/shell/permissions.ts` (`requests`) |
| A managed `tool.use` deny refuses a permission request before a plugin's hook from 2.4.4 (a hook of its own through 2.4.3); from 2.4.4 a managed `experimental.tool.auto` deny turns a request the hooks did not refuse into a question | `runtime.mjs`; ARCHITECTURE; ENTERPRISE; VERIFICATION | source: `packages/core/src/managed-policy.ts` (`toolPolicy`) and `packages/core/src/permission.ts` (`evaluateInput`) |
| Through 2.4.6 a managed `plugin.use` policy matched a plugin entry as written, less what follows its last `@`, wildcards included; from 2.5.0 it decides on what npm would install: a registry package by its name, and a Git or URL source as npm records it, tag included, which an allow rule must name exactly (or be a bare `*`) | ENTERPRISE | source: `packages/core/src/managed-policy.ts` and `packages/util/src/npm.ts` are the files of 2.5.1, whose rule was run on the two entries under thirteen policies [for 0.6.1](#what-was-run); no host was started with a managed policy |
| Image generation (`generate_image`, from 2.2.2) and video generation (`generate_video`, from 2.4.0) offered to ordinary sessions, as tools of their own through 2.4.1 and as Code Mode tools from 2.4.2; with Code Mode's `execute` denied, a Code Mode MCP server's tools listed directly (2.2.0 and later); the list of Code Mode's tools in the instructions, which 2.6.0 writes another way | tests | the smoke's positive control and its step for tool scopes; source: `packages/core/src/tool/plugin/image-generate.ts` (`generate_image`, `codemode`), `packages/core/src/tool/plugin/video-generate.ts` (`generate_video`, `codemode`) and `packages/core/src/tool.ts` (`codeModeAvailable`, `Tool.snapshot`) |
| What the managed service does at boot in a session whose execution a killed process left under way | CONTRIBUTING | the restart fixture, as the service and as `opencode serve`; source: `packages/core/src/session/execution/restart.ts` (`RESUME_EXHAUSTED`, `CONTINUE_AFTER_SERVER_RESTART`): 2.6.5 also wakes a session whose prompt was admitted and not begun (upstream PR 67630) and leaves this path as it was |
| What the Claude Code provider's own `context` hook leaves in its instructions option before any plugin's hook runs (measured on 2.3.0, 2.4.1, 2.4.2, 2.4.5, 2.5.1 and 2.6.7) | `host.mjs`; ARCHITECTURE; tests | `ca` probe on 2.5.1 and 2.6.7, with a stand-in for the Claude Code program; source: `packages/core/src/plugin/provider/claude-agent/instructions.ts` (`ClaudeInstructions.register`) and `packages/core/src/plugin/provider/claude-agent/language-model/system-prompt.ts` (`INSTRUCTIONS_OPTION`) |
| 2.3.0 and later hand every answer of a child session to its parent and wake the parent's model | `rules/authorization.md`; `session.mjs`; ARCHITECTURE; ENTERPRISE; tests | source: `packages/core/src/session/execution/subagent-report.ts` (`deliverReport`, `wake`), `packages/core/src/session/subagent-completion.ts` (`formatBody`) and `packages/core/src/session/subagent-job.ts` (`start`); a flag that holds the report back (`subagent_join`, 2.6.0) is off in releases |
| The plugin's Promise adapter honours a `signal` in its calls of the host's endpoints from 2.4.2; a tool call's `signal` is aborted when the host interrupts the call, and from 2.3.0 also when a person stops a call whose tool read it | `session.mjs`; `runtime.mjs`; ARCHITECTURE | source: `packages/plugin/src/promise/adapter.ts` (`adaptApiMethod`, `executePromiseTool`) |
| A plugin's `session.update` with `archived` is carried out from 2.4.3 (ignored through 2.4.2) | ARCHITECTURE | source: `packages/core/src/plugin/host.ts` (`update`, `archived`) |
| Token counts: as billed through 2.4.3, and from 2.4.4 the prompt's counts sized to the request's context where the provider reports it | `host.mjs`; DEBUGGING | source: `packages/core/src/session/usage.ts` (`record`, `contextSizedTokens`) |
| A new session that is given no model and whose agent names none takes the configured `model` where it is enabled, and otherwise can take that of the most recently updated top-level session that is not archived, in any project (from 2.4.5) | ENTERPRISE | source: `packages/core/src/model.ts` (`Model.default`) |
| GitHub Copilot's Auto entry lets the provider pick each session's model (2.2.7 and later) | SETTINGS | source: `packages/core/src/github-copilot/models.ts` (`auto`, `autoModel`) (the entry is there; from 2.5.0 it has tier variants, upstream PR 63093) |
| The Claude Code provider's local process ends five minutes after a session's last turn and, from 2.4.0, when the session is deleted; its `configDir` setting (2.4.0 and later) | ENTERPRISE; ROADMAP; SETTINGS | source: `packages/core/src/plugin/provider/claude-agent/claude/sessions.ts` (`IDLE_MS`), `packages/core/src/plugin/provider/claude-agent/index.ts` (`session.deleted`) and `packages/core/src/plugin/provider/claude-agent/provider.ts` (`configDirs`) |
| The `opencode` command adds `127.0.0.1,localhost,::1` to `NO_PROXY` (2.3.0 and later) | `azure.mjs`; ENTERPRISE; AZURE_DEVOPS | source: `packages/cli/src/index.ts` (`noProxy`) |
| Phone notifications (from 2.4.2): the notice of a run that ended carries the last 500 characters of the session's last answer (from 2.4.3); relays that an embedding program names (2.4.4), or any `https` relay without credentials in its address (from 2.4.5); a level for one session, and a pause of the server | ENTERPRISE | source: `packages/core/src/push/watcher.ts` (`PushWatcher.finished`), `packages/core/src/push/list.ts` (`validURL`) and `packages/core/src/push/sender.ts` (`level`, `paused`) |
| `codemode_agents` (2.4.3 and later) refuses to start a primary agent; `home_memory` reads the recent top-level sessions of every directory from 2.4.4 (through 2.4.3 those under the home directory); an ordinary conversation's model can interrupt another session by default from 2.4.6, and start one with a prompt or send one a prompt from 2.6.0 | ENTERPRISE; ARCHITECTURE | source: `packages/core/src/tool/plugin/codemode-agents.ts` (`cannot run as a subagent`), `packages/core/src/plugin/home-memory.ts` (`collect`) and `packages/core/src/tool/plugin/session-interrupt.ts` (`interrupt`, `opencode.session`); the `cross` probe: a prompt into a private session, a session started with `/pr-review` and one started with a private agent, all refused |
| The terminal UI's command palette opens a session by its ID (2.4.4 and later) | REVIEWING | source: `packages/tui/src/component/command-palette.tsx` (`parseSessionID`, `sessionID`) |
| A plugin can put a form to a person in a session (`session.form`, from 2.4.5) | ROADMAP | source: `packages/core/src/plugin/host.ts` (`form`, `sessionForms`) |
| The terminal UI drops what it holds of a session that is neither on screen nor in a tab; the event that tells of a new notice names it beside the item (`inboxID`) (seen on 2.5.0 and 2.6.7, 2026-12-24) | `rules/terminal-panel.md`; ARCHITECTURE; the terminal part; tests | the panel fixture's step in the report session, without tabs, also on 2.5.0; source: `packages/client/src/solid/retention.ts` (`createSessionRetention`) and `packages/schema/src/session-event.ts` (`InboxEnqueued`, `InboxRef`) |
| A list with a search of its own is shown as that search returns it, without category headings and with a row's category in place of its footer; the host's own search finds a letter anywhere in a title (2.3.0 to the tested version) | `rules/terminal-panel.md` (the host's own search); ARCHITECTURE; the terminal part | source: `packages/tui/src/ui/dialog-select.tsx` (`flatten`, `searchFooter`, `fuzzysort`) |
| A row of a list is one line, its title and then its description, cut where the line ends: 52 cells of the dialog AZPR asks in (2.6.7, 2026-12-24) | `tui-actions.mjs`; `rules/terminal-panel.md`; tests | source: `packages/tui/src/ui/dialog-select.tsx` and `packages/tui/src/ui/dialog.tsx` (`dialogWidth`); the panel fixture, once with a row of 51 cells, which showed whole |
| The scroll box handles and stops its bar's press, drag and release in its own handlers, which run first (2.3.0 to the tested version); OpenTUI 0.9 (2.4.0 and later) ends a drag whose release it never saw at the next press, with a release it makes up | `rules/terminal-panel.md`; ARCHITECTURE; the terminal part; tests | source of OpenTUI 0.9.18 (from 2.6.0), whose scroll box, bar and drag handling are those of 0.9.13; the panel fixture (drags of the bar's thumb onto a step, onto `close` and onto rows); `click` control |
| Tables fitted by OpenTUI's code (read in 0.8.4 and 0.9.9); character references decoded as Markdown asks (2.4.0 and later) | ARCHITECTURE; the terminal part | source of OpenTUI 0.9.18, whose table fitters and native Markdown parser are the files of 0.9.13; the panel fixture |
| A key press and a paste are different events of the terminal UI's input parser, which 2.4.0 replaced | tests | the setup fixture, which pastes one token and types another key by key, also with `--native`; source of OpenTUI 0.9.18, whose input parser is that of 0.9.13 |
| OpenCode 2.4.0 to the tested version compile the JSX of an installed package, as which the package carries its terminal part | `rules/terminal-panel.md`; ARCHITECTURE; ROADMAP; the terminal part; tests | source: `packages/tui/src/plugin/runtime-plugin-support.bun.ts` (`ensureRuntimePluginSupport`); the panel and setup fixtures, also with `--native` |
| After a response that finished `stop` with nothing to see, the host writes one fixed message without metadata and asks again in the same execution, which fails after the third such response in a row (2.6.5 to the tested version) | `host.mjs`; `session.mjs`; `rules/private-sessions.md`; ARCHITECTURE; tests | the output-limit fixture's step for an empty answer, also on 2.5.0, where AZPR's correction turn asks; source: `packages/core/src/session/runner/step.ts` (`EmptyResponse`) and `packages/core/src/session/runner/llm.ts` (`CONTINUE_AFTER_EMPTY_RESPONSE`) |
| With the variant `persistent` the host writes reminders into a session without a parent (2.6.0 to the tested version) | `host.mjs`; `rules/setup.md`; SETTINGS; tests | a probe of 0.6.4 with `gpt-6.3-astra#persistent`: no turn was accepted; source: `packages/core/src/plugin/persistent.ts` (`PersistentPlugin`) and `packages/core/src/session/runner/llm.ts` (`recordStep`) |
| A notice that waits when a conversation's turn fails goes to the model in one more request (from 2.6.5; through 2.6.4 it waited for the next prompt) | ARCHITECTURE | the `notices` probe on 2.5.1 and 2.6.7; source: `packages/core/src/session/doorbell.ts` |
| A context limit below the model's own, which OpenCode sets for Claude and GPT models (2.6.0 to the tested version) and a person's configuration overrides | SETTINGS | the model lists of 2.5.1 and 2.6.7, the latter also with the page's example; the `caps` probe on both (one session on 2.5.1, a split shard on 2.6.7); source: `packages/core/src/plugin/provider/claude-context-caps.ts` (`context`) and `packages/core/src/plugin/provider/openai-context-caps.ts` (`standardInput`) |
| A model's limit that a person changes in an ordinary `opencode.json` of the configuration directory is taken without a restart, with the file watcher on as by default: the next session of that model has it, and a review under way goes on. Where the file or the directory is a symbolic link, it is not (2.5.0 to the tested version) | SETTINGS | two probes on 2.6.7 and 2.5.0 (2026-12-23): a review left out a file that filled the context, the limit was raised while OpenCode ran, and the receipt's `--since` reviewed that file; and OpenCode's model list after the file was written in place, replaced by a rename (taken within half a second) or changed behind a link (not taken within ten seconds); source: `packages/core/src/config/watch.ts` (`inputs`) and `packages/core/src/config/plugin/provider.ts` (`ConfigEntryObserver.observe`) |
| **Ended:** the experiment `env_secrets` (2.5.1 through 2.6.6), whose stored values 2.6.7 deletes | ENTERPRISE | source: `packages/core/src/database/migration/20261220221803_clear_env_secret.ts` (`env_secret`) |

Statements about releases before 2.4.5 alone (the continuations of 2.0.x to
2.2.x, OpenTUI 0.8 in 2.3.x, Bun 1.4.2, a compaction message of 2.1.4 to
2.3.0) and records of one earlier release (recordings, the keys of 2.4.2's
terminal UI, the cache of 2.0.22's requests) say nothing of 2.6.7 and were
not checked again. Measurements stay measurements: the forms of a load and
its metadata seen on 2.3.0 and 2.4.1, the startup prompt's frequency on
2.4.0 and 2.4.1, and the cost of reading a session's messages measured on
2.4.1.

## 0.11.2 release candidate acceptance (2026-12-28)

Commit `98caca4` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0. The commits after it in the pull request change the version number
and documents. The change from `83216f2` is an audit that removes code and
tests that did no work, ten fixes of the product, and repairs of tests and host
fixtures. The rows after the first two were measured between 2026-12-26 and 28
on the commits they name. Every run but `npm ci` was made in a sandbox without
network.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 1,115 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. |
| The same 14 host runs on 2.6.7, on the commits before | Passed on each of the audit's thirteen commits, on each of the ten commits after them that change the product or a fixture, and on the merge `daddd4a`: 336 runs. |
| The ten fixes | Each came with a test that fails without it. |
| Deliberately broken copies of the fixes | Of 186 single faults, 184 failed a test. The other two no longer exist: a later fix made one validation of two. |
| The audit, by single-line breaks of `src/` on lines it did not change | 18,461 fail a test both in 0.11.1 and with the audit's code, 4 in neither, and none in 0.11.1 alone. Of 414 breaks that the audit's readers had recorded, all still fail a test. |
| The new matcher of file patterns beside the old one | No difference on 275 million pairs of a pattern and a path in Node.js and on 247 million in the Bun of OpenCode 2.6.7. |
| Single edits of that matcher, made by a script | Of 375, its tests catch 346. The other 29 change no answer. |
| The time tests of that matcher | No failure in 150 runs beside twelve processes that copy memory without pause. The old matcher and three earlier forms of the new one fail them in every run on a quiet machine. |
| Tests that fail now and then | The audit had taken three lines out of a restart test, which then failed by timing; `4dcd323` puts them back. After that, every test file by itself 15 times and `npm test` 30 times, on the audit's tree and on the fixes': no failure. |

### Not verified

- With a real model or on Azure DevOps Services: no review was run and no
  comment was posted. The broken connections were simulated.
- The time tests of the matcher on GitHub's machines before the pull request of
  this release.
- The speed of the matcher as such. Two of the 29 edits that change no answer
  make every pattern 2 to 15 times slower, and its tests pass.
- A write that a proxy or gateway answers with a page of its own, a success
  that is no JSON at all, is still recorded as `FAILED`. That is known from the
  code and was not reproduced.
- No second model reviewed the change.

## 0.11.1 after publication (2026-12-26)

The annotated [`v0.11.1` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.11.1)
points to `7563f13`, whose tree is that of `1d7222e`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51915457530),
and from its archive the installer, `npm run check` and 1,114 tests. CI passed
on main and on the tag. The
[publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51915805601)
published through trusted publishing with npm 11.21.3. The registry's integrity
is that of the downloaded tarball and of a local pack of the tag, its 37 files
are the tag's, and the provenance names the tag, the workflow, the commit and
the package's digest. The release's archive matched `SHA256SUMS` and GitHub's
archive of the tag, and installed.

Registry integrity: `sha512-/M4ynA0GeRlEiQ1RgbIx+mHhQPFG+VdHR1YY0+F+YhAzfiC7lTXiI3CmtMn1Ul9oEkpezgOH8QuaVcxlLfR+/w==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version within eleven minutes of the upload. The
maintainer's machine then moved from npm 0.11.0 to npm 0.11.1 without a restart:
its 37 files are the tag's, its settings unchanged, and `/pr-check` was READY
with every row `ok`.

## 0.11.1 release candidate acceptance (2026-12-26)

Commit `e6891e7` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0. The commits after it in the pull request change the version number,
documents and one unit test. The change from `980ccc5` has the links to the
comments that can be closed go to the comment, and makes them links in a
Chinese report too.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 1,114 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. |
| Links to eleven comments on files of five public pull requests, as this version writes them, opened in Chromium without signing in | The Files tab had the comment chosen, eleven times of eleven. For a path that is not in the pull request, tried because of the rule on such files, it showed nothing. |
| Links to nine comments among long ones on three public pull requests, opened on the overview | As 0.11.0 writes them, five were on the screen and the others 4,338 to 19,330 pixels away. With the second they were posted in, all nine were. Among seven comments of which some share a second, that went to four: the second is then left out. |
| Two links to comments on a test pull request, opened by the maintainer, signed in | One as 0.11.0 writes it did not go to the comment. One in the new form showed it. |
| A Chinese report in the real terminal, with a click on every line of each address | Each click opens the whole address, in the conversation and in the panel, on both releases. Written as before, no line of it opens anything (in the panel, on 2.6.7). |
| A chain of reviews with `--since` over both versions | 0.11.0, this version, 0.11.0 and this version again: each built on the review of the one before. |
| Deliberately broken copies | 42 single faults in the change, one at a time: each failed a unit test. |

### Independent review of the change

GPT-6.3 Astra, at maximum effort, read the design, then the change in two
independent sessions, then the whole pull request. The first asked for a test
and for two limits to be stated. The two sessions named nothing that had to be
fixed; what they noted was taken up: the threads are gone through once for all
links, a date that is no text or half of a character in a path costs no more
than its own link, and three cases got a test. The last found no fault in the
code and two statements in the release documents that were not so; they are
corrected.

### Not verified

- The links of a review that this version made on a real pull request. The
  maintainer opened an address of the new form before the change was written.
  For that comment this version's address names the same file and thread; it
  leaves the path's slashes as they are, which the other one encoded. In
  Chromium both spellings were right for all eleven comments.
- The overview link with the second on a page that is signed in.
- Paths with spaces, signs or Chinese characters in the browser: the eleven were
  plain names. That such an address reads back as the same path is tested.

## Comments of reviews made with `--since`, on Azure DevOps (2026-12-26)

AZPR 0.11.0 from npm on OpenCode 2.6.7, with `/pr-review` on GPT-6.1 Terra
twice. A test pull request was given a small Python package with known defects,
and then five more commits, the second of them by a forced push that rewrote
the history onto a newer commit of the target branch. The first review was a
whole one, the other five were made with `--since`; the comments of the first
three were posted, once through the terminal panel. A script that shares no
code with AZPR read the pull request's threads before the run, after each
posting and at the end.

| Review | Pushed | Earlier findings | New findings | Posted |
| --- | --- | --- | --- | --- |
| 1 | first commit | | 3 high, 1 medium: the four defects | 4 on lines, 1 summary |
| 2 | one defect fixed, one in part, one added | 1 fixed, 1 partly fixed, 2 still there | 1 high | 1 on a line, 1 summary |
| 3 | forced: one fixed, one moved, one added | 1 fixed, 3 still there | 1 high | 1 on a line, 1 summary |
| 4 | the rest fixed | 4 fixed | 2 high | |
| 5 | what those two asked for | 2 fixed | 1 high | |
| 6 | that one fixed | 1 fixed | 3 medium, 1 of them on code that had not changed | |

- Every earlier finding was judged as the commits had it. No finding was posted
  twice, also after the forced push, and no comment that was there changed.
- The six comments that the last three reports list as ones to close are the
  six that stand on lines. The maintainer opened the link to one of them, and
  the page did not go to the comment:
  [0.11.1](#0111-release-candidate-acceptance-2026-12-26) corrects these links.
- One of the six stands one line above its defect: the planner chose the line.
- What each review says of wrapping the pull request up is what a separate
  count from the saved record gives.
- No review said, with no finding left out, that the pull request can be
  wrapped up. Reviews 4 to 6 found every earlier finding fixed and reported six
  new ones: two because the pull request's description, which was not kept
  current, names things that the code did not have, and four defects of the
  package, which were reproduced. Two of these need a caller that opens the
  database in a way of its own.

## 0.11.0 after publication (2026-12-26)

The annotated [`v0.11.0` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.11.0)
points to `7c4c176`, whose tree is that of `fb0157b`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51841953583),
and from its archive the installer, `npm run check` and 1,110 tests. CI passed
on main and on the tag. The
[publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51842857785)
published through trusted publishing with npm 11.21.3. The registry's integrity
is that of the downloaded tarball and of a local pack of the tag, its 37 files
are the tag's, and the provenance names the tag, the workflow, the commit and
the package's digest. The release's archive matched `SHA256SUMS` and GitHub's
archive of the tag, and installed.

Registry integrity: `sha512-aVBtcME8SuaXzwlkEmaXw2qoCyoP899LjC8QD84XU+VehTSKpIUGqGqaryhg77hQLGPfzEh8CEFAJPygYKMh5w==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version under two minutes after the upload. The
maintainer's machine then moved from npm 0.10.1 to npm 0.11.0 without a restart:
its 37 files are the tag's, its settings unchanged, and `/pr-check` was READY
with every row `ok`. The panel opened there on the conversation of an earlier
review.

## 0.11.0 release candidate acceptance (2026-12-26)

Commit `85397d8` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0. The commit after it in the pull request changes documents only. The
change from `3c07d71` lets `--since` go on after a rewritten history and where
a file left the pull request, has the panel find a review that later messages
pushed out of what the terminal loads, keeps a review's models from AZPR's
other saved reviews, and corrects texts.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 1,110 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. |
| A conversation that went on for ten messages after its review, opened again in the real terminal | The panel shows the review and its steps, on both releases. With the notices taken only from what the terminal holds, as before, that step fails on both. |
| A prompt taken back there, with the notices of two previews after it | The panel is about the review again, with its steps, on both releases. Without the change that reads the notices again it goes on showing the preview that is gone. |
| A comment preview stopped there while it was planned | The panel offers to plan it again, on both releases. With its receipt as before it offers nothing. |
| The panel's reads page by page, on both releases | All of a conversation's 450 notices, in three pages. Of 120 sessions the conversation's 70, which were the oldest: before, the panel asked for the newest 50 five times and found none of them. |
| A reviewer that searches AZPR's saved reviews with OpenCode's `grep`, and a comment planner that reads the data of its own run | The first is refused and the second answered, on both releases, in a project that does not contain AZPR's directory. With the whole directory allowed, as before, or none of it, the same runs fail. |
| The same change pushed once in the ordinary way and once with rewritten history | Five cases, among them a rebase onto a changed target branch, two rebases in a row and a conflict on the line of a finding: the files reviewed and carried, the findings with their places and states, what the fix check is told and the requests made were the same both ways. |
| A chain of reviews with `--since` over both versions | 0.10.1, then this version, then 0.10.1 again: each built on the review of the one before, and the last one listed, previewed and posted this version's findings. The round that 0.10.1 had refused after a forced push was made by this version. |
| Files compared line by line, in the new way and the old | The same answers for 60,000 random pairs of files with random ranges. |
| Deliberately broken copies | 88 single faults in the change, one at a time: each failed a unit test. |

### Live, on Azure DevOps Services

Two pushes to a test pull request, and reviews of it by scripted answers in the
place of the models: Azure DevOps was only read, no model ran and no comment was
posted. The first push replaced the history: one new commit on an older commit
of the target branch, with one file changed. The second, an ordinary one, took
two changes back, deleted an added file again and restored a deleted one.

- After the forced push 0.10.1 refuses `--since`. This version reviewed 7 of the
  10 files, carried 3 and checked all 9 earlier findings. From a review that
  real models had made with 0.10.0 it went on as well.
- After the ordinary one four files were no longer in the pull request. The 6
  that are left were all reviewed again, and all 10 earlier findings checked:
  "fixed" was accepted for the 4 on the files that left, since the answer could
  name lines that had changed there. The tested commit gave the same findings,
  places and states; the round after the forced push was made by an earlier
  commit of the change.
- The commit that the forced push replaced was still served, and compared with
  the new one in both directions. For how long Azure DevOps keeps such a commit
  is not known; AZPR says so where it is gone.
- Azure DevOps names some files as renamed from one another although neither
  changed, and lists one that is in the later list only because the other merge
  base is another. Such files are reviewed again; none was overlooked.

### Independent review of the change

Codex with gpt-6.3-astra at its highest effort reviewed the design before the
code was finished, and then the change. Three separate sessions on `209fb28`
found sixteen points, all of which held: among them a finding's place after a
push back to the commit it was reported at, a file renamed after it had left,
two texts whose end was cut, and sessions the panel no longer found after an
undo. `9a65695` corrects them; reading AZPR's files through a symbolic link in
the project stays a stated limit. The round on the corrections found that one of
them lost the lines of findings at the merge base; `e87e021` corrects it, and
the next round found nothing. One review of the whole pull request found no
fault in the program; `85397d8` corrects what three texts and one test promised
beyond what holds.

### Not verified

- No real model ran for this release. No prompt changed, and a review made
  without `--since` sends its models what it did before.
- No comment was posted on a review whose history had been rewritten. The
  comments' lines are found in the contents of two commits, as before.
- A page that a company proxy sends in place of a file was simulated, as was an
  Azure DevOps that no longer has a commit.

## 0.10.1 after publication (2026-12-25)

The annotated [`v0.10.1` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.10.1)
points to `6cc35e2`, whose tree is that of `c90b3ec`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51800573579),
and from its archive the installer, `npm run check` and 1,090 tests. CI passed
on main and on the tag. The
[publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51800979812)
published through trusted publishing with npm 11.21.3. The registry's integrity
is that of the downloaded tarball and of a local pack of the tag, its 37 files
are the tag's, and the provenance names the tag, the workflow, the commit and
the package's digest. The release's archive matched `SHA256SUMS` and GitHub's
archive of the tag, and installed.

Registry integrity: `sha512-s3WVYWiT/MeEFLrARChpq5066tyIvoTQregxKGX1r8ECJfKcm0VtIk1Szq6Ve3TJhOPsUSulcdOdFgtBjFM85A==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version within three minutes of the upload. The
maintainer's machine then moved from npm 0.10.0 to npm 0.10.1 without a restart:
its 37 files are the tag's, its settings unchanged, and `/pr-check` was READY
with every row `ok`.

## 0.10.1 release candidate acceptance (2026-12-25)

Commit `b8ab59a` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0. The commits after it in the pull request change documents only. The
change from `0d956a8` shows the severity rating's reason where it set another
level than the reviewer, and corrects texts that named a command which AZPR
then refused.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 1,090 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. |
| What the stages are given and what is posted, compared with 0.10.0 | The same bytes: system prompts, tools, inputs and comments. |
| Commands given as examples of adjusting findings | Taken as printed from a review's receipt, its report and the previews after it, and run: each was accepted. A unit test runs both on every review of one to five findings, each as reported, with a changed level or left out: where two whose level nobody changed are left, neither takes back what the other did, in either order. |
| A review saved by this version, read by 0.10.0, and the other way round | Listed, planned as a preview, adjusted, posted and built on with `--since`. |
| Deliberately broken copies | 60 single faults in the change, one at a time: each failed a unit test. |
| The report with real reasons | Written by this version from the stored answers of a measured run of 0.10.0: 24 public pull requests, 172 findings, GPT-6.1 Terra as reviewer and rater. 40 findings had another level than their reviewer's, and each shows its reason once, on one line of 189 to 422 characters. |

### What the reasons add

The 40 reasons were read against their findings' own text, by the model that
made this change. Each of the 14 for a level that became low gives a fact the
text does not have: another file handles the case, for example, or there is no
such defect. Of the 13 from high to medium about eight say why, and most of the
13 for a raised level repeat the finding. Where the level stayed, 24 of 132 were
read, and nearly all repeat the finding: those are not shown.

A reason is no verification. GPT-6.3 Astra, which read the same code for
[the comparison below](#the-levels-of-0100-by-another-models-answers-2026-12-25),
called 11 of the 172 findings wrong in fact, 8 of them in part. The reasons say
so of 5.

### Independent review of the change

Codex with gpt-6.3-astra at its highest effort reviewed the design before the
code was finished, and then the change in three rounds. Two separate sessions on
`51fa200` found the same point: following the new advice after `--since` could
lose a comment flag, so that comments could be posted where the person had said
not to. `0363233` corrects it. The full review of `dcc98d7` found that the two
examples of adjusting findings could undo one another where a person had changed
a level, and two instructions of the release notes that AZPR refuses; `b8ab59a`
corrects them, and the round on that correction found nothing to fix.

### Not verified

- No real model ran for this release: no request to a model changed. The reasons
  are those of the run named above.
- That a reason helps the person who decides which findings become comments.

## The levels of 0.10.0 by another model's answers (2026-12-25)

The labels that [the levels of 0.10.0](#the-levels-before-and-after) were held
against are nearly all Claude Opus 5.5's own, with Claude Fable 5.2 deciding
where they differed. GPT-6.3 Astra, at its highest effort, labelled the same
findings again: the same instructions, the code at hand, no level shown, one
label each. How the result would be read was written down before it was there.

Levels that are wrong on high or not, of the findings with both labels:

| Rated by | With | Findings | Labels of 0.10.0 | Astra's labels | Fable 5.2 decides where the two differ |
| --- | --- | ---: | ---: | ---: | ---: |
| Opus 5.5 | 0.9.2 | 182 | 52 | 52 | 54 |
| Opus 5.5 | 0.10.0, two runs | 182 | 29, 29 | 55, 57 | 31, 29 |
| GPT-6.1 Terra | 0.9.2 | 102 | 42 | 27 | 35 |
| GPT-6.1 Terra | 0.10.0 | 102 | 34 | 21 | 27 |
| Opus 5.5, on Terra's findings | 0.10.0 | 102 | 12 | 33 | 17 |

- **All three agree on one thing**: with the code read, fewer findings are rated
  high that are not. For Opus 5.5 that is 50 before and 23 or 20 now, by Astra
  31 and 17 or 15; for Terra 38 and 30, by Astra 19 and 12.
  Terra's levels are also better in all by each of the three (p = 0.04 by the
  first labels and by Fable's decisions, 0.15 by Astra's).
- **They do not agree on what is missed.** Astra calls 128 of the 284 findings
  high, the first labels 67. By its labels Opus 5.5 now rates 38 or 42 findings
  too low instead of 21, all but one of them medium, and is no better in all.
  That it is better holds by the first labels and by Fable's decisions only.
- The two sets of labels agree on high or not for 219 of the 284 findings. Of
  the 65 others Astra alone calls 63 high. Fable had decided 14 of the 65
  before; of the other 51 it sided with Astra in 9.
- **No rater comes out ahead.** On Terra's findings Terra's own levels are wrong
  less often than Opus 5.5's by Astra's labels (24 and 36 of all 172, p = 0.07),
  and more often by the others. Each maker's model agrees most with its own
  maker's labels.

The rules leave room there: high is a failure of a core function in ordinary
use, medium one that people notice and recover from, and a failure that meets
only some of them fits both. These findings were chosen near that line, so 77%
is not how often two models agree on findings in general. Astra labelled once,
and Opus and Fable have the same maker.

## 0.10.0 after publication (2026-12-25)

The annotated [`v0.10.0` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.10.0)
points to `17c5b5d`, whose tree is that of `0539789`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51752481900),
and from its archive the installer, `npm run check` and 1,085 tests. CI passed
on main and on the tag. The
[publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51752926936)
published through trusted publishing with npm 11.21.3. The registry's integrity
is that of the downloaded tarball and of a local pack of the tag, its 37 files
are the tag's, and the provenance names the tag, the workflow, the commit and
the package's digest. The release's archive matched `SHA256SUMS` and GitHub's
archive of the tag, and installed.

Registry integrity: `sha512-Advs2A83JNDMxVhimlYj7E9OMzreDQmixQFgpTNIwPuCq97H1Tl9NgW5DcK6F4E9QeTrr/na89uRVK34X/Ibvg==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version within two and a half minutes of the upload. The
maintainer's machine then moved from the candidate of the live review to npm
0.10.0 without a restart: its 37 files are the tag's, its settings unchanged,
and `/pr-check` was READY with every row `ok`.

## 0.10.0 release candidate acceptance (2026-12-25)

Commit `92ea83e` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0. The commits after it in the pull request change documents only. The
change from `cb15992` lets the severity rating read the code before it sets a
level.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 1,085 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. In both the rating's requests listed AZPR's five tools for the repository and no other, a file it read was that of the reviewed commit, and its calls of the host's `read`, of the PR's discussions and of a shell were refused. |
| What the other stages are given, compared with 0.9.2 | The same bytes for every role but the rating: system prompts, tools and inputs. |
| A review saved by this version, read by 0.9.2 | Listed, planned as a preview, and built on with `--since`. |
| Deliberately broken copies | 67 single faults in the change, one at a time: each failed a unit test. |
| The levels, in the product itself | Better than from the texts alone; see below. |
| A live review on Azure DevOps Services | `aa89361`, the same code: `/pr-review --preview` with gpt-6.1-terra on a test PR of 9 files, complete in 57 seconds. The rating made six calls of AZPR's tools. Nothing was posted: the PR's threads were the same before and after. |

### The levels, before and after

On OpenCode 2.6.7, `/pr-review` rated the same findings with 0.9.2 and with
this change. Local services stood in for Azure DevOps and for the reviewers,
who filed stored findings; the rating was a real model that read the
repositories with AZPR's tools. The conditions for passing were written down
before the first run. The runs were made with `3cadc61`; the corrections after
it change nothing that the rating of these pull requests is given.

The findings are 689 from 172 public pull requests that no earlier work on AZPR
had used, written by Claude Opus 5.5 at medium effort; 675 reached the rating.
The standard is AZPR's own Severity rules, applied with the code at hand and
without any level shown: two or three separate labels by Opus 5.5 for every
finding that some run called high and for a sample of the others. Where they
disagreed on high or not, Claude Fable 5.2 read the code and decided. So the
standard is a model's too. It covers 182 of the 675 findings: the 94 that one of
these runs called high, and 88 others. The last two columns count those 182 only:
a high finding that every run rated lower shows there if it is one of the 88, as
two are.

| Rated by Opus 5.5, medium effort | Rated high | Of these right | Too high | High, rated lower | Wrong in all |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.9.2, from the texts | 88 | 38 (43%) | 50 | 2 | 52 |
| 0.10.0, first run | 57 | 34 (60%) | 23 | 6 | 29 |
| 0.10.0, second run | 51 | 31 (61%) | 20 | 9 | 29 |

Against 0.9.2 the first run corrected 30 levels and spoiled 7, the second 34 and
11 (sign test, p = 0.0002 and 0.0008). Reading misses more: of the 13 findings
whose labels found no other level nearly as good as high, 0.9.2 rated none
lower, the first run none and the second one. The two runs agree on high or not
for 659 of the 675 findings.

GPT-6.1 Terra rated the findings that it had written itself, 172 from 24 other
pull requests, one run each. Of the 102 with a label, 34 levels were wrong
instead of 42 (10 corrected, 2 spoiled, p = 0.039), and of the findings it rated
high 43% were right instead of 38%. With Opus 5.5 as the rater of the same
findings 12 were wrong, and 76% of those it rated high were right; that flatters
it, since the labels of these findings are its own, all but one. In the live
review Terra rated a missing lock high in a class that nothing there uses
concurrently. Given the same input in Claude Code, Opus 5.5 rated it low three
times.

A rating took 16 to 17 seconds in the median session instead of 7, and a review
10 seconds longer in the median. In the study that came before, with Claude
Code instead of OpenCode, the same reading cost about US$0.06 more per pull
request at API prices, with Opus 5.5. A second stage that checks only the
findings called high was measured there too: it was not clearly better, so the
rating stays one stage. Two other wordings of the Severity rules left readers
disagreeing no less than before, so the rules stay as they were.

### Independent review of the change

Codex with gpt-6.3-astra at its highest effort reviewed the design before the
code was finished, and then [#124](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/pull/124)
in three rounds. Two separate sessions on `3cadc61` found that a correction
which filled the session was missing from the record, that the rating did not
know where BASE is no merge base, and two tests that held less than they said.
The corrections went too far in three places, which the round on `fdf6606` found
and `92ea83e` corrects. The full review of `aa89361` found nothing to change in
the code, and three statements of the documents that were corrected after it.

### Not verified

- The findings were rated on a stand-in for Azure DevOps. The levels that a live
  review gives its findings were not compared with labels.
- That the levels suit the person who reads them: the standard is AZPR's rules
  as two models read them.
- Other models as the rater than the two named here.

## 0.9.2 after publication (2026-12-24)

The annotated [`v0.9.2` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.9.2)
points to `b1e0838`, whose tree is that of `c483b43`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51610850448),
and from its archive the installer, `npm run check` and 1,080 tests. CI passed
on main and on the tag. The
[publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51611721713)
published through trusted publishing with npm 11.21.3. The registry's integrity
is that of the downloaded tarball and of a local pack of the tag, its 37 files
are the tag's, and the provenance names the tag, the workflow, the commit and
the package's digest. The release's archive matched `SHA256SUMS` and GitHub's
archive of the tag, and installed.

Registry integrity: `sha512-3O969yQjd0sHVX9u6FzCcF1H6jMJquF4XY/0zwFugJAPoiwQickUE+hZbJbbOf9QUJ59KvS2VnetubWUl5MpKA==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version about three minutes after the upload. The
maintainer's machine then moved from npm 0.9.1 to npm 0.9.2 without a restart:
its 37 files are the tag's, its settings unchanged, and `/pr-check` was READY
with every row `ok`. In a conversation whose review of a real pull request had
its preview on screen, with three findings left out, **Reset adjustments…** was
clicked: "Reset 3 adjustments?" came up, and answered with "No, keep them" it
sent nothing.

## 0.9.2 release candidate acceptance (2026-12-24)

Commit `b6a4ec0` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0. The commits after it in the pull request change documents and the
version number. The change from `30a854f` makes the terminal panel ask before it
resets a person's adjustments. Of the runtime it changes `src/tui-actions.mjs`
alone, so no live review was run for it.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 1,080 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. In both, in a real terminal of 120 columns, a comment run ended while its **Stop this run…** was on screen, and a click at the same place met **Reset adjustments…**, which asked. Enter, the step's key typed into the question and two clicks in a row sent nothing; "Yes, reset them" lifted the adjustments. One of the four panel runs failed at first and passed when it was repeated: on a machine kept busy by other jobs, a click on another step just after the panel had opened did nothing. In a traced copy such a click was sent to OpenCode and never reached the panel. |
| The same steps with 0.9.1's `src/tui-actions.mjs` and its label, on 2.6.7 and 2.5.0 | The click reset the adjustments at once: the fixture fails there. |
| The question in small terminals, on 2.6.7 and 2.5.0 | From 34 to 120 columns and from 12 to 46 rows its title says how many adjustments would go. The host cuts the rows below some 50 columns and shows none of them in 13 rows or fewer. |
| Deliberately broken copies | 25 single faults in the step and its question, one at a time: each failed a unit test. |

### Independent review of the change

Codex with gpt-6.3-astra at its highest effort reviewed the design before the
code was finished, and then [#122](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/pull/122)
in two rounds. Two separate sessions on `5ede037` found the same point: how many
adjustments would go stood in a row of the question, which the host cuts in a
small terminal. The title says it since `b6a4ec0`. One of them also found a case
that no test covered, a review without a preview yet, which has its tests now.
The full review of `b379926` found nothing to fix; two sentences of the
documents were corrected after it.

### Not verified

- On Azure DevOps Services before the release: the question comes before
  anything is sent, and what is sent then is what was sent before. What was
  looked at after it is under "0.9.2 after publication".

## 0.9.1 after publication (2026-12-24)

The annotated [`v0.9.1` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.9.1)
points to `81a2332`, whose tree is that of `e7a8bcc`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51467548423),
and from its archive the installer, `npm run check` and 1,079 tests. CI passed
on main and on the tag. The
[publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51468085945)
published through trusted publishing with npm 11.21.3. The registry's integrity
is that of the downloaded tarball and of a local pack of the tag, its 37 files
are the tag's, and the provenance names the tag, the workflow, the commit and
the package's digest. The release's archive matched `SHA256SUMS` and GitHub's
archive of the tag, and installed.

Registry integrity: `sha512-HXWTyPTlkyv0ETAfHotOJWtVbouRzyPMNFIG4etvqhs5NMTX8LEMvoWgBEVI/eI6JumOzL955X6RBGvZk4c5Vg==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version under two minutes after the upload. The
maintainer's machine then moved from npm 0.9.0 to npm 0.9.1 without a restart:
its 37 files are the tag's, its settings unchanged, and `/pr-check` was READY
with every row `ok`. In a conversation whose review of a real pull request had
its preview on screen, **Review new commits…** was picked with nothing pushed,
declined once and then confirmed: `--since` refused it without a session or a
model, and the panel was back with that preview and its three steps, under the
line that names the run.

## 0.9.1 release candidate acceptance (2026-12-24)

Commit `7c8df91` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0. The change from `e176131` makes the terminal panel pass over a review
or a check that ended without a report and keep up with a conversation that is
open in no tab, and puts the Chinese texts of a report into formal wording.
Nothing else of the runtime changed, so no live review was run for it.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 1,079 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. In both, **Review new commits…** was picked in the real terminal UI with nothing pushed, once from a preview and once from a report: the run ended without a model, and the same document was back with its steps, under the line that names the run. **Post** then asked its question and, confirmed, was refused by the runtime, since the review had been adjusted from another session meanwhile. In the report's own session, without tabs, the panel followed a check that ran in the conversation; with that fix undone it fell back to the preview before it, on both versions. |
| Random conversations | 240,000 random orders of the notices of runs of all five commands, previews shown again and late receipts. Without a run that has nothing to show, the panel is that of 0.9.0's own code, field for field; with one, it is 0.9.0's panel of the same notices without it, plus the line. No difference. |
| What the models are sent | With `outputLanguage: zh-TW` set in every runtime test, the prompts of all roles are the same with 0.9.0's Chinese texts and with these: 2,717 prompts. |
| Deliberately broken copies | 40 single faults in the new rule and its line, one at a time: each failed a unit test. |

### Independent review of the change

Codex with gpt-6.3-astra at its highest effort reviewed the design before the
code, and then [#120](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/pull/120)
in two rounds. Two separate sessions on `b408741` found 8 points; 3 were
corrected as necessary, among them that the panel, in a review's own session,
kept none of the notices that OpenCode's events told of, a fault older than this
release. The full review of `b30c07f` found 5; a Chinese sentence that promised
more than the English one and a check of the panel fixture that could not fail
were corrected in `7c8df91`, without another round. The others are small and
wait; the one a reader should know is in
[ARCHITECTURE](ARCHITECTURE.md#terminal-panel) ("Other sessions' data").

### Not verified

- On Azure DevOps Services before the release: the change reads notices that are
  already in the conversation. What was looked at after it is under "0.9.1 after
  publication".
- A forked conversation shows, as before, a review's status and steps without its
  report, which is in a session of the first conversation.

## 0.9.0 after publication (2026-12-24)

The annotated [`v0.9.0` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.9.0)
points to `0c52b56`, whose tree is that of `69bf40d`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51445008893),
and from its archive the installer, `npm run check` and 1,074 tests. CI passed
on main and on the tag. The
[publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51445656214)
published through trusted publishing with npm 11.21.3. The registry's integrity
is that of the downloaded tarball and of a local pack of the tag, its 37 files
are the tag's, and the provenance names the tag, the workflow, the commit and
the package's digest. The release's archive matched `SHA256SUMS` and GitHub's
archive of the tag, and installed.

Registry integrity: `sha512-hMvo5FpKVujEy40DblzSh9j66MkD9lIWoUlalOYKqF5DTFlwjYTARtcyGQ92CNQAhaWuRmVgNiQHfhbyE804JQ==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version about three minutes after the upload. The
maintainer's machine, which had run the tested commit since the live run, then
moved to npm 0.9.0 without a restart: its 37 files are the tag's, its settings
unchanged, and `/pr-check` was READY with every row `ok`. A terminal screen that
was open meanwhile closed its panel and opened it again with that check.

## 0.9.0 release candidate acceptance (2026-12-24)

Commit `e90edb2` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0. The commits after it in the pull request change documents only. The
change from `d1ccbdd` makes every completed review say whether the pull request
can be wrapped up.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 1,074 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. In both the panel's new step was picked in the real terminal UI, declined once and then sent. |
| What the models are asked | A test holds the prompts, the tools and every request of an ordinary, a `--since` and a comment run to digests taken from 0.8.0's own code: the same bytes. So the ten measured cases of 0.8.0's fix check were not run again. |
| Random chains of reviews | 51,179 chains of up to five reviews on the unit tests' stand-ins, about 204,000 reviews with `--since` in all: the round, the mark on unchanged code, what is in the way, the comments that can be closed and the notices, held to rules written apart from the code. No violation; all thirteen broken versions tried were found. |
| Unchanged code on real file histories | 25,000 line ranges in 1,000 pairs of versions of this repository's own files: none was called unchanged whose lines, with those around them, do not stand in the earlier version. Of 14,370 that git's diff left alone, 147 (1%) counted as changed, which is the careful side: 132 of them in files with more than 2,000 changed lines, which the comparison does not align. |
| Deliberately broken copies | 186 single faults in the new rules, one at a time: each failed a unit test. |
| 0.8.0's own code on what this version saves | It lists, previews, adjusts, posts and builds on such reviews. |
| Three real reviews that 0.8.0 saved, of one test PR | What is in the way was worked out by hand first: the program says the same of a copy that holds the fact 0.8.0 did not save. As saved, they say nothing, which is the rule. |

### Live, on Azure DevOps Services

The tested commit, installed from GitHub on the maintainer's OpenCode 2.6.7
service, on the private test PR of the 0.8.0 run (7 changed files), with
`gpt-6.1-terra` twice, output language zh-TW, previews only. What rounds 2 and
3 should say was written down before their pushes. A script that reads the saved
record and the repository, and uses no code of AZPR, worked the closing line
out again: the same words every time.

| Step | Result |
| --- | --- |
| `/pr-check` | READY, every row `ok` |
| `/pr-review <PR URL> --preview` | COMPLETE in 88 s: round 1, 11 findings, cannot be wrapped up yet: 5 high and 3 medium in the way, 3 low listed |
| **Review new commits…** in the terminal panel, with nothing pushed | "No" sent nothing. "Yes" sent the command; it ended within seconds, before any model ran, and said that nothing changed since that review. |
| A push that corrects five of the 11, then `--since` | COMPLETE in 39 s: round 2, the five fixed, the other six still there, nothing new; cannot be wrapped up yet: 2 high and 3 medium. All of it as written down. |
| A push that corrects the other six, then the panel's step | COMPLETE in 52 s: round 3, all six fixed, as written down. The reviewers reported three new high findings, on lines this push had changed: it had put a file write between a check and the update that relies on it, without a lock. So it still cannot be wrapped up, which is the rule; no third push was made. |
| `/pr-comment --exclude` with those three | Can be wrapped up, with the three named as left out by a person; no model ran. |
| A terminal screen that was open while the candidate replaced 0.8.0 | It showed "Plugin failed: azpr" once, while both stood in the configuration, and then had the new panel: after the next review it offered the new step, without a restart. |
| What was written to the pull request | Nothing: all 95 requests of these runs were GET. Its 16 threads were the same before and after; Azure DevOps added its own entry for each push. |

### Independent review of the change

Codex with gpt-6.3-astra at its highest effort reviewed the design before the
code, and then [#118](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/pull/118)
in four rounds. Two separate sessions on `f4c832b` found 16 points; 8 were
corrected as necessary, among them a question whose row was cut off before it
said that comments would be posted without asking. A round on the corrections
led to 2 more. The full review of `6962cb0` found that a finding could keep its
mark for unchanged code after its lines had changed, and that the report's
opening gave a level a person had set without saying so; both were corrected.
The last round, on those corrections, found texts only, which `e90edb2`
corrected without another round.

### Not verified

- Live, a review that says by itself that the pull request can be wrapped up: the
  third round reported new findings, so the answer came once they were left out.
- The links to comments that can be closed, on Azure DevOps Services: the live
  run posted no comment, so which threads are named was tested on the stand-in
  only. Azure DevOps documents no address of a comment thread, and where such
  a link leads was not looked at.
- That a pull request which can be wrapped up is free of defects. Nothing can
  show that: the answer counts what the review found.
- Other models, and a pull request with hundreds of files.

## 0.8.0 after publication (2026-12-24)

The annotated [`v0.8.0` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.8.0) points to `c5501cd`,
whose tree is that of `4881603`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51395346318), and from its archive
the installer, `npm run check` and 1,034 tests. CI passed on main and on the
tag. The [publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51395977228)
published through trusted publishing with npm 11.21.3. The registry's
integrity is that of the downloaded tarball and of a local pack of the tag,
its 36 files are the tag's, and the provenance names the tag, the workflow,
the commit and the package's digest. The release's archive matched
`SHA256SUMS` and GitHub's archive of the tag, and installed.

Registry integrity: `sha512-dg4NvbwYVe7TNpc0HmHN8riANhKB5MkA2p47oq5OffgPTWeJYLtnJcj3dp/emTr/w+p336in4YeYkPD26O8ycA==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version within three minutes after the publish run
ended. The maintainer's machine, which had run the tested commit for the live
run, then moved to npm 0.8.0 without a restart: its 36 files are the tag's,
its settings unchanged, and `/pr-check` was READY with every row `ok`.

## 0.8.0 release candidate acceptance (2026-12-24)

Commit `b5dbe4d` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0; what follows it in the release changes documents and a unit test.
The change from `4d389f8` makes `--since` say what became of the earlier
review's findings.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 1,034 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. |
| Reviews that 0.7.2 saved | Two records written by that version's runtime, one of them made with `--since`: the new review built on each, and checked every finding from the commit where the record says it was reported. |
| Deliberately broken copies | 228 single faults in the new rules, one at a time: each failed a unit test. |
| Random chains of reviews | About 20,000 chains of up to five reviews on the unit tests' stand-ins, 75,000 reviews with `--since` in all, with failing sessions, corrected and unusable answers, and files renamed, deleted and moved: held to rules written apart from the code, no violation. |
| Prompts and settings | The prompts of the reviewers, the duplicate check, the rating and the comments are those of 0.7.2, and so are the settings example and the defaults. |

### The fix check on ten measured cases

The ten cases come from the first review rounds of six releases of this
project, 0.5.7 to 0.7.2: each is a repository with the commit that was
reviewed, the corrected one, and that round's findings, which another model
had made. Two agents had labelled every finding by reading the code. To have
enough unfinished ones, 26 corrections were taken back and 20 replaced by
wrong ones that look right, while the tests, comments and documents beside
them still said "fixed". That makes 185 findings to judge (105 of them about
documents or tests). The pass line was set before any run: at most 2 of the
63 unfinished ones called fixed, and at least 95 of the 106 fixed ones
recognized.

Each run was the whole command, `/pr-quick <PR URL> --since`, with AZPR's own
stages, prompts and tools on OpenCode 2.6.7 and a stand-in for Azure DevOps
that served the repositories. The models saw no label.

| First model, code | Unfinished, called fixed (of 63) | Partly fixed, called fixed (of 16) | Fixed, recognized (of 106) | One case |
| --- | --- | --- | --- | --- |
| `gpt-6.1-terra`, `1108e5e` | 1 | 5 | 95; 9 were called partly fixed and 2 still there | 29 to 54 s |
| `gpt-6.1-terra`, `7b24dd6` | 1 | 3 | 95; the other 11 were called partly fixed | 29 to 60 s |
| `gpt-6-luna`, `7b24dd6` | 11 | 5 | 103; the other 3 were called partly fixed | 33 to 82 s |

- `7b24dd6` is the change before its reviews, `1108e5e` the one after five of
  them; the prompt is the same. `gpt-6.1-terra` met the line both times, the
  second part of it exactly, and the later run was the one that decided. The
  two runs differ on 6 of the 185 findings. `gpt-6-luna` was run for
  comparison and is far from the line: it believed 10 of the 20 wrong
  corrections, `gpt-6.1-terra` one, the same in both runs.
- After `1108e5e` only two things changed: how AZPR reads an answer, and what
  it asks a model to correct in cases that no session here had. So the tested
  commit was not run again: the stored answers of all three runs, read by it,
  give every finding the state, the lines and the reason on record.
- Every wrong "fixed" named lines that had really changed, and no reviewer
  reported one of those defects again. What AZPR checks stops a "fixed" with
  nothing behind it, not a wrong correction that convinces the model.
- A finding that was fixed in part is the weakest case: a "fixed" can hide
  what is left of it.
- These are one project's findings, more than half of them about documents and
  tests: another project will give other numbers.

### Live, on Azure DevOps Services

The tested commit, installed from GitHub on the maintainer's OpenCode 2.6.7
service, on the private test PR made for `--since` (7 changed files), with
`gpt-6.1-terra` twice, output language zh-TW, previews only.

| Step | Result |
| --- | --- |
| `/pr-check` | READY, every row `ok` |
| `/pr-review <PR URL>` | COMPLETE in 97 s: 12 findings, among them an SQL query put together from two inputs (F-7, high) and LIKE wildcards in one of them taken as a pattern (F-9, medium) |
| A push that binds one of the two inputs, then `--since` | COMPLETE in 33 s, one file reviewed and six carried: F-7 partly fixed, with the input that was left; the other 11 still there. What the reviewers reported was merged into F-7 and F-9, and the comment planned for F-7 was about the rest of it. |
| A push that binds the other input and escapes the wildcards, then `--since` | COMPLETE in 27 s: F-7 and F-9 fixed, with the lines that corrected them; the other 10 still there; one new finding (low) |
| What was posted | Nothing: all 86 requests of the three reviews and their previews were GET, and the PR's comments were the same before and after. |

No answer needed a correction, and no tool failed.

### Independent review of the change

Codex with gpt-6.3-astra at its highest effort reviewed the design before the
code, and then [#116](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/pull/116).
Two separate sessions on `7b24dd6` found 17 points, of which 12 were
corrected as necessary. Most were in what AZPR checks around the model's
answer: which lines count as changed, when a reviewer's report is the earlier
finding again, and how a corrected answer is read. Three rounds on the
corrections ended with a simpler rule for each of the three. The full review
of `bdb061c` found 9 points: 7 were corrected, one is now a stated limit and
one, a slow answer that nobody gives, was left. The review of those
corrections found one document statement that promised too much, which changed
no code, so no further round followed. It also wanted a receipt's `--since`
command to name the pull request always; one without a URL still goes by the
review that is the conversation's current one when it is typed.

### Not verified

- The fix check with other models, among them the one of the maintainer's
  `/pr-deep`, on other projects, and on a pull request with hundreds of files.
- Posting the comments of a review with checked findings on Azure DevOps
  Services: they were posted only on the stand-in.

## 0.7.2 after publication (2026-12-23)

The annotated [`v0.7.2` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.7.2) points to `0525882`,
whose tree is that of `9d138c8`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51301874559), and from its archive
the installer, `npm run check` and 997 tests. CI passed on main and on the
tag. The [publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51302477095)
published through trusted publishing with npm 11.21.3. The registry's
integrity is that of the downloaded tarball and of a local pack of the tag,
its 34 files are the tag's, and the provenance names the tag, the workflow,
the commit and the package's digest. The release's archive matched
`SHA256SUMS` and GitHub's archive of the tag, and installed.

Registry integrity: `sha512-2VT1lLWBNGnlzqq/QasnKWxxqj7aX3/TEGLHRkHuV25hbYw/tzmbweGY3tX1Ipawx9EK44msXiQac0C9x4PeAQ==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version within three minutes after the publish run
ended. The maintainer's machine then moved from npm 0.7.1 to npm 0.7.2 without
a restart: its 34 files are the tag's, its settings unchanged, and `/pr-check`
was READY with every row `ok`.

## 0.7.2 release candidate acceptance (2026-12-23)

Commit `17b5c15` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.0; what follows it in the release changes documents alone. The change
from `fa4b4b7` corrects two texts: what a review says of files it left out, and
the next step after a comment preview that failed.

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 997 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. |
| A file that does not fit, and its way back, 2.6.7 and 2.5.0 | A simulated model whose context one of two files filled: the review was COMPLETE without that file, the report named it and the receipt named the model. The limit was then raised in `opencode.json` while OpenCode ran, and the command of the receipt, typed as it stands, reviewed that one file. A review under way while `opencode.json` was written again was COMPLETE too. |
| Whole runs on a stand-in for the host | A file that fits neither reviewer, or only one of them; a pull request of that one file; a session refused by its provider; a file that a reviewer left out; a review that `--since` cannot build on; a run stopped before its receipt or while its report was delivered; a review typed with `--no-comment` where the settings publish, whose follow-up posted nothing either; and a person who looked at another PR's review while the run ended: the receipt's command took the PR of the receipt. |
| Deliberately broken copies | 65 single faults in the new rules, one at a time: each failed a unit test. |
| Prompts and settings | The prompt files, the settings example and the defaults are those of 0.7.1. |

### Independent review of the change

Codex with gpt-6.3-astra at its highest effort reviewed the design before the
code, and then [#114](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/pull/114).
The design review found that the receipt's command lost the comment flag that
was typed. Two separate sessions on `eea0c5b` found that the command could take
another PR, that a stopped run still gave it, that an adjusted preview whose
posting had begun was told to plan again, and a settings page with the bare
command. The full review of `c97b2f7` found four points. Two were document
statements that promised too much and were corrected, which changed no code, so
no further round followed; two rare cases in which the receipt's command is
refused, at no model session, are left for a later version.

### Not verified

- A real model whose context a file fills. Both the file and the limit were
  simulated, and whether a provider accepts what a raised limit allows is the
  provider's to say.
- A new live review: nothing a model is asked changed since the live run of
  0.7.1, but for one sentence in the failure of a session.

## 0.7.1 after publication (2026-12-23)

The annotated [`v0.7.1` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.7.1) points to `9645dea`,
whose tree is that of `1e4c6ac`. That commit passed
[PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51174150708), and from its archive
the installer, `npm run check` and 991 tests. CI passed on main and on the
tag. The [publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51175416537)
published through trusted publishing with npm 11.21.3. The registry's
integrity is that of the downloaded tarball and of a local pack of the tag,
its 34 files are the tag's, and the provenance names the tag, the workflow,
the commit and the package's digest. The release's archive matched
`SHA256SUMS` and GitHub's archive of the tag, and installed.

Registry integrity: `sha512-TIYLZZtY3WlStddcBiPbH8ZWrprHODf123hpOvUtbetyY8XBgAr0hL0wcXFyGtDJ+mcc6KZ3Y786weGOnQUQdQ==`.

| OpenCode 2.6.7 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate commit, npm version and Git tag, each | Passed | Passed | Passed |

The registry named the version five minutes after the publish run ended. The
maintainer's machine then moved from the candidate to npm 0.7.1 without a
restart: its 34 files are the tag's, its settings unchanged, and `/pr-check`
was READY with every row `ok`.

## 0.7.1 release candidate acceptance (2026-12-23)

Commit `f797117` was tested on Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3,
npm 10.9.9 and tmux 3.2a, on OpenCode CLI 2.6.7 and, where the table says so,
on 2.5.1 and 2.5.0; what follows it in the release changes documents alone.
The change from `9f064a1` moves the tested host to 2.6.7 and
[corrects what no longer fitted it](#what-071-corrects-for-it).

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 991 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services: on 2.6.7, and on 2.5.0, the earliest supported release, in a copy whose `TESTED_HOST_VERSION` names it. |
| An answer with nothing to see, 2.6.7 and 2.5.1 | A first answer of reasoning alone, one with no content, and an empty answer to a correction: COMPLETE in one session each time. OpenCode asked again on 2.6.7, AZPR's correction turn did on 2.5.1. A model that never gave a visible answer left the review INCOMPLETE after two sessions on 2.6.7, and PARTIAL with no file reviewed on 2.5.1. |
| The variant `persistent`, 2.6.7 and 2.5.1 | Where the settings named it, `/pr-quick` ended before a session or a model request and gave the reason. The same model with `high`, in `/pr-deep`, was COMPLETE. |
| A free model beside an OpenCode Go plan, 2.6.7 | Asked once, in one session. The receipt said to choose another model. |
| A used-up limit that names a wait, 2.6.7 and 2.5.1 | A stand-in for Claude Code reported a plan that resets at 07:25:53, and the receipt said about 07:26 with the offset from UTC. An HTTP 429 with `retry-after` gave a time too, also after an answer that the output limit had cut. Without a wait the text was that of 0.7.0. |
| A session that was already gone, 2.6.7 and 2.5.1 | A reviewer's session was deleted through OpenCode's API while the review ran. No record named it afterwards. |
| Deliberately broken copies | 61 single faults in the new rules, one at a time: 60 failed a unit test. The other takes a wait given as text, which OpenCode's type does not allow. The cleanup fixture failed with 0.7.0's rule for a session that does not exist. |
| Installation | `opencode plugin add` and `plugin remove` in eight cases on 2.5.0, 2.5.1 and 2.6.7, and the [upgrade commands](UPGRADING_OPENCODE.md#what-was-run) between 2.5.1 and 2.6.7, as the pages write them. |
| Prompts and settings | The prompt files, the settings example and the defaults are those of 0.7.0. |

### Live, on Azure DevOps Services

- **The upgrade on a real machine.** The maintainer's OpenCode service went
  from 2.5.1 to 2.6.7 with the [upgrade page's](UPGRADING_OPENCODE.md)
  commands as written, with `sudo` before `npm`. They backed up its database
  (171 MB), which then held 80 migrations instead of 75. AZPR 0.7.0 ran on it
  first: `/pr-check` was READY with every row `ok`.
- **The candidate.** `1e4c6ac` was installed from GitHub with the two plugin
  commands and without a restart; its 34 files are those of the commit.
  `/pr-check` was READY in 3 s with every row `ok`, among them "OpenCode
  2.6.7, the tested version."
- **A review, its preview and `--since`.** `/pr-review <URL> --preview` on
  the test PR of 7 files, with gpt-6-luna twice, was COMPLETE in 72 s, every
  file reviewed in both passes. The duplicate check merged four of ten
  findings, and the rating left five medium and one low. The preview followed
  in 45 s with a summary and five inline comments. `--since` right after it
  was refused in 3 s without a session: nothing had changed.
- **Nothing was posted.** The PR's 14 threads were the same before and after,
  and every request to Azure DevOps was a GET. All 17 model requests were
  authorized and checked against their turn; none was retried or refused, and
  no answer needed a correction.

### Independent review of the change

Codex with gpt-6.3-astra at its highest effort reviewed the design before the
code, and then [#112](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/pull/112).
The design review confined the rule for the host's own message to the turn it
stands in. Two separate sessions on `4363820` found two tests that did not
hold their rule and a time that a shortened text cut off. The full review of
`891eeac` found four points: upgrade commands without the case of an entry
with options, that time again after a cut answer, a setup dialog that offered
a saved `persistent` pass, and a promise about private sessions that went too
far. The review of the corrections (`24c7c26`) found nothing to fix.

### Not verified

- How a real model behaves after an answer with nothing to see, and with which
  HTTP status OpenCode refuses a free model beside a Go plan. Both were
  simulated.
- Which providers name a wait. A ChatGPT plan's used-up limit seen in an
  earlier live run named none.
- `/pr-deep`, `/pr-quick` and publication with real models on OpenCode 2.6.7.

## OpenCode 2.6.7 compared with 2.5.1 (2026-12-23)

The baseline is OpenCode 2.5.1, the tested host of 0.6.1 to 0.7.0 and the
last release studied
([OpenCode 2.5.1 compared with 2.4.5](#opencode-251-compared-with-245-2026-12-12)).
The study covers every release since: 2.6.0 (tag `v2.6.0`, commit
`9399e28ed`), 2.6.1 (`a16cfc233`) and 2.6.3 (`af61279cc`) of 2026-12-17,
2.6.4 (`a448ad5c1`, 2026-12-18), 2.6.5 (`224ee6e2b`, 2026-12-19), 2.6.6
(`bd15a6c20`, 2026-12-20) and 2.6.7 (`e78283a22`, 2026-12-22). There is no
2.6.2.

Environment: Ubuntu 22.04.5 under WSL2 with Node.js 22.23.3, npm 10.9.9 and
tmux 3.2a. Each OpenCode was installed from npm into a disposable prefix, and
every run used isolated profiles and stand-ins for the models and Azure
DevOps. No real model or Azure DevOps request was made. The study ran AZPR
0.6.2, 0.6.3 and 0.6.4 in copies whose `TESTED_HOST_VERSION` names the
release under test. "Source" means read in OpenCode's code and not run, and a
change is dated by the first tag whose source has it.

### What 0.7.1 corrects for it

| In OpenCode | AZPR before, on 2.6.7 | AZPR 0.7.1 |
| --- | --- | --- |
| 2.6.5 answers a response with nothing to see by writing one fixed message into the session and asking again (upstream PR 73539). | The turn was refused as if someone else had written to the session. A review whose sessions each answered empty once ended INCOMPLETE; on 2.5.1 it was COMPLETE after AZPR's own correction turn. | That one message is known as the host's, [by its text and its place](ARCHITECTURE.md#what-the-host-writes-into-a-running-session). |
| 2.6.0 has a variant `persistent`, with which it writes reminders into a session (70824). GPT-6.3 Astra offered it in the model list of 2.6.7. | `/pr-setup` offered and saved it, and every review with it ended INCOMPLETE. | Setup neither offers nor accepts it, and a command of a mode that names it stops before a session starts. |
| 2.6.0 refuses a free model beside an OpenCode Go plan with a type of its own, `provider.go-active` (69823). | The stage was tried once more in a new session, and the receipt did not say what to do. | The refusal is not tried again, and the receipt says to choose another model. |
| 2.6.0 gives a plugin's call for a missing session another error, `SessionNotFoundError` (70874). | A session that was already gone counted as there: its deletion was tried again after every run. | Both names are known. |
| 2.6.0 lists the tools of Code Mode another way in a session's instructions. | Only the smoke fixture's positive control failed, which looks a tool up there. | The fixture reads both forms. |

### What else changes around a review

- **Smaller context limits (2.6.0; 69198, 70839).** With dummy API keys the
  model lists gave `anthropic/claude-opus-5-5` 1,000,000 tokens of context on
  2.5.1 and 432,000 on 2.6.7, `openai/gpt-6-luna`, `openai/gpt-6.3-astra` and
  `azure/gpt-6.2-sol` 922,000 and 272,000 tokens of input (2.5.1 lists no
  `gpt-6.3-astra`), and `openai/gpt-6.1-terra` 922,000 and 500,000. A
  simulated shard of two files whose request exceeded the new limit was
  reviewed in one session on 2.5.1 and in two halves on 2.6.7, COMPLETE both
  times; where each file alone exceeded it, the review was INCOMPLETE on
  2.6.7. [Settings](SETTINGS.md#how-much-context-a-session-may-use) says how to
  raise a limit; its example was run.
- **A notice in a turn that fails (2.6.5; 67630).** One that waited then went
  to the model in one more request, where on 2.5.1 it stayed for the next
  prompt.
- **A model can start sessions and prompt them (2.6.0; 69582, 71503).** On
  2.6.7 a model's prompt into a private session, a session it started with
  `/pr-review` and one it started with a private agent were each refused, and
  the review that ran went on.
- **`opencode plugin add` (2.6.0; 70872)** replaces the entry of the same npm
  package in its place and keeps its options. On 2.5.0 and 2.5.1, and for a
  Git package or between npm and Git on 2.6.7, it added a second entry. With a
  version that does not exist it changed nothing.
- **`env_secrets` is gone (2.6.7; 74135)**, and its stored values with it
  (source).
- **What the models are sent.** With 0.6.2, the three smoke runs sent the same
  number of requests on both releases (145, 124 and 151). Private ones differed
  in three host texts alone: the line about a temporary directory is gone
  ([a source of its own from 2.6.3](ARCHITECTURE.md#authorization-and-isolation)),
  and the native `read` and `grep` describe one parameter each another way.
- **The database.** Five migrations, 75 to 80. [Upgrading OpenCode](UPGRADING_OPENCODE.md)
  has the commands with a backup, which were run between the two releases.

### New features looked at for adoption

| Feature | Decision |
| --- | --- |
| The time at which a plan's limit resets (2.6.4; 72241) | Adopted without the new field: the wait in `retryAfterMs`, which both releases give, is enough for the receipt to name a time. |
| `plugin add` that replaces an entry | Adopted in the installation pages; 2.5.x keeps the two commands. |
| A model's default effort (`experimental.defaultVariant`, 2.6.0; 71509) for `/pr-setup` | Left out: 23 of the 677 models in the bundled list name one, and none of `openai`'s does. |
| Plugin parts for the desktop and web applications | Left out: the interface is marked as experimental, and the review panel would exist twice. |
| The session hook `experimental.step`, the tools that start sessions, transcription, company sign-ins | No use: AZPR writes nothing into another's step, and only a person's command starts a review. |

### What ran on 2.6.7

| Run | Result |
| --- | --- |
| The [fourteen host runs](../CONTRIBUTING.md#work-locally) with 0.6.2, 0.6.3 and 0.6.4, the smoke fixture with its reader of Code Mode's tools corrected | Passed; so did ten of them with 0.6.2 on 2.5.1 |
| Nine controls, each a copy of AZPR with one of its answers to the host's forms broken (`parts`, `form`, `hide`, `stray`, `limit`, `rows`, `look`, `early`, `click`) | Each failed where it should |
| Probes on 2.5.1 and 2.6.7: loaded instruction files (`n1`), instruction updates (`upd`), the Claude Code provider's option (`ca`), background commands (`shell`, `shell ask`), the end of a turn (`turn-end`), a refusal | The same outcomes |
| Probes of the changes above on 2.5.1 and 2.6.7: empty answers, `persistent`, a Go plan, a session that is gone, `notices`, `caps`; `cross` on 2.6.7 alone | As described above |
| `opencode plugin add`, eight cases on 2.5.0, 2.5.1 and 2.6.7 | As described above |
| Every screen of the panel and setup fixtures on both | The same layout |

### Not confirmed

- How often a real model answers with nothing to see. None of the 243 finished
  answers in 282 private sessions of earlier live runs was empty.
- The HTTP status with which OpenCode refuses a free model beside a Go plan:
  the stand-in used 429.
- Which providers say how long to wait. Those that do not name no time.
- The context limits of models used through GitHub Copilot, the removal of
  `env_secrets` and OpenTUI 0.9.18's unchanged parts were read, not run.
- 17 lines of the seven releases' notes, on the desktop and web applications,
  have no public source.

## 0.7.0 after publication (2026-12-23)

The annotated [`v0.7.0` tag](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.7.0) points to `bda2dbe`.
Its tree matches `0d25254`, which passed [PR CI](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51133283221),
`npm run check`, 983 tests and all 14 host runs. CI passed on main and the tag.
The [publish run](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/actions/runs/51133983537) and the local pack both used
npm 11.21.3. Their integrity values matched the registry and the downloaded
tarball. All 34 package files matched the tagged source. The provenance
named the tag, workflow, commit and package digest. The downloaded source
archive matched `SHA256SUMS` and GitHub's archive of the tag. Fresh and
replacement installs from that download passed.

Registry integrity was `sha512-mw3UFOV9+1Lo12pNeG0784nu228JxfBGKMruEdBntzwtMlOUwivVFKsRoDXegBnQ0rJXufHgXakMssAtNx2jMg==`.

| OpenCode 2.5.1 with simulated services | Native smoke | Panel | Setup |
| --- | --- | --- | --- |
| Candidate SHA, npm version and Git tag, each | Passed | Passed | Passed |

The npm and Git upgrade commands each left one entry at 0.7.0.
The npm website returned HTTP 403 to the command-line check.

## 0.7.0 release candidate acceptance (2026-12-23)

Tree `7d59354` was tested on Ubuntu 22.04.5 under WSL2 with Node.js
22.23.3, npm 10.9.9, tmux 3.2a and OpenCode CLI 2.5.1. The change from
`853fa3c` adds [optional performance counters](DEBUGGING.md#performance-counters).

| Check | Result |
| --- | --- |
| `npm ci`, `npm run check` and `npm test` | Passed, 982 tests |
| [All 14 host runs](../CONTRIBUTING.md#work-locally) | Passed in isolated profiles with simulated Azure DevOps and model services. |
| 120-file fixture | The review recorded 26 requests, 26 usage rows, 59,025 input tokens and 37 source reads, with debug on and off. The review with debug on matched the debug token totals. The run with cleanup kept just the report session after review. |
| Repeated reads | A simulated runtime review with four reads recorded two repeats and one cross-pass read. The enabled and disabled cases made the same number of host context reads and prompts. |
| Command records | The tests checked the automatic preview in its review's record, the separate manual preview, a check with no record, cancellation, missing usage and the absence of private fixture markers. |
| Local storage | The store tests checked replacement, pruning, stale temporary files, private permissions and symlinks. In a separate local probe 32 Node processes started together, each saving a review and then its automatic step, with four IDs per timestamp. The newest 20 complete pairs remained. |
| Delayed or refused writes | A blocked write reached the controlled one-second deadline after reviewer sessions had already been removed. The receipt was complete. A refused directory also left the review and cleanup intact. |
| Deliberately broken copies | Tests rejected removing the deadline, changing it to 1 or 2,000 ms, omitting the abort signal, dropping stream start events, losing the read round boundary and keeping records in reverse age order. |
| Settings | With debug both on and off, loading complete 0.6.4 settings added just the new default. The 0.6.4 validator rejected the extra key with either value and accepted the file after its removal. |
| User commands | The counter listing printed the latest record in both scale profiles. The service restart command succeeded on an isolated loopback service. |

These observations do not measure provider latency, actual charges or review
accuracy. The usage counts come from a simulated provider.

### Independent review of the change

Three independent Claude Fable 5.2 sessions reviewed [#110](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/pull/110)
at `6b5630f`. None marked a blocker. A local reproduction showed that a
command could enter a session due for deletion during the metrics write.
The author required a fix and tests for the deadline, stream events and
read rounds. Moving the write after cleanup (`4a7fa3a`) and integrating
upstream changes (`249d977`) each passed a correction review. The full
review at `f427f3a` found no blocker. `0d25254` updated tests, comments
and documentation without another review. The tests covered save order
on cancellation and manual preview. Runtime behaviour did not change.

## OpenCode 2.5.1 compared with 2.4.5 (2026-12-12)

The baseline is OpenCode 2.4.5, the tested host of 0.6.0 and the last
version studied ([OpenCode 2.4.5 compared with 2.4.2](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#opencode-245-compared-with-242-2026-12-06)).
The study covers every release since: 2.4.6 (published on 2026-12-08, tag
`v2.4.6`, commit `9f3763614`), 2.5.0 (2026-12-09, `e6b216fd8`) and 2.5.1
(2026-12-09, `d98c6c183`), 389 commits after `v2.4.5`.

Environment: Ubuntu 22.04.5 under WSL2 with 12 CPUs, Node 22.23.3, npm
10.9.9 and tmux 3.2a, on 2026-12-12. OpenCode CLI 2.4.5, 2.4.6, 2.5.0 and
2.5.1 were installed from npm into disposable prefixes, as CI installs
them; all four binaries embed Bun 1.4.4, and the OpenTUI packages that the
terminal UI and its plugins import are 0.9.13 at all four tags. Every run
used isolated profiles and the fake model and Azure DevOps services; no
real model or Azure request was made. The upstream source of the four tags
was read for every host behaviour that AZPR's code and documents date, and
the range's commits for what else changed around a review; a change is
dated by the first tag whose source has it and named by the upstream pull
request of its commit. Every record is of AZPR 0.6.0's code (`6eae143`, the
commit that records 0.6.0's validation, whose code is the release's), in
copies whose `TESTED_HOST_VERSION` names the release under test, since the
smoke fixture requires the host to be the tested one; the `a5` and `goback`
probes also ran an earlier AZPR. Each statement says on which versions it
was measured; "source" means read in OpenCode's code and not run.

### What changed in the host and what AZPR does there

None of the forms that AZPR tells things apart by changed: the admission of
a prompt with its nonce, the inbox and the notices it delivers, the idle
marker and the interrupted step, the decline, the retry mark, the
instruction sources, the loads and the updates, and the assistant message
named to a tool call (the fixtures, probes and controls below). The changes
below change what a person sees with AZPR's code as it is. A class is one
of AZPR's `classifyFailure`. Two kinds of retry are kept apart throughout:
the host's own, in the same session, by its retry schedule; and AZPR's, a
new session for the same work, as many as `workflow.stageRetries` gives
(one by default), for a failure of the class `transient` or `idle` (the
inactivity stop) and no other. An `overflow` splits a reviewer's shard of
several files and is otherwise not tried again, and a `permanent` failure
is not tried again.

Three things are kept apart in the first five rows: what the provider
answers, what the host makes of that before a failure reaches AZPR (its own
resends, a recovery it attempts), and what AZPR finds in the failed turn.
The rows say what a person can meet and what AZPR does then. Which answers
the host recovers from, in which order and how often, is the host's own
rule: the rows give the cases that were measured and, from the source,
examples; they are no list of them, and nothing here promises how long a
host retries. "Measured" there means the runs of the table of outcomes
after the list below. The rows hold with OpenCode's default
`compaction.auto`; where a row names the other case, that is all it claims
of it.

| Host change | Before | From that release, with AZPR's rules as they are |
| --- | --- | --- |
| **A refusal ends the step** (2.5.1, upstream PR 69281). A response that OpenAI's chat or Responses protocol marks as a refusal (a refusal that is not empty), and that would otherwise finish as a normal stop, finishes as `content-filter`, and the step fails as `provider.content-filter`; Anthropic's refusal stop reason did so on 2.4.5 already. Not this change: an HTTP content-policy error, which was `provider.content-filter` on 2.4.5 already, a cut output, and a text that declines without the provider's mark (source). | The refusal's text was an answer: not usable, so corrections were asked in the same session, and the pass ended with no file reviewed (measured: PARTIAL, 3 requests). | The turn fails with neither an HTTP status nor a used-up limit: `transient`, so a stage that fails with it is tried once more in a new session. The host proposed no retry of its own, and the pass failed the same way in the new session (measured: INCOMPLETE where every reviewer is refused, one request in each of the two sessions). This release does not change that class (see the limitation below). |
| **A request too large for the provider** (2.4.6, upstream PR 68824). From 2.4.6 the host tries by itself to recover from more of the rejections that a provider gives for a request's size, before the failure reaches AZPR and while nothing of the step is kept yet: it can send the request again with inline media left out or made smaller, and, where that cannot help, it attempts a compaction, unless `compaction.auto` is off or no attempt is left. A reviewer's request holds media where it read a media file with the native read: an image or a PDF, and from 2.4.6 also audio or video (upstream PR 68388), which the host sends where the model and its route take such media (source). Which rejections the host recovers from is its own rule, read from the provider's status, code and text. Measured: a bare HTTP 413, which 2.4.5 handed to AZPR; and a 413 with the code `request_too_large`, for which 2.4.5 attempted a compaction already, as for whatever it took for a context overflow. | A bare 413 reached AZPR as the provider's error with the status 413: `overflow` by its status (measured). Another size rejection reached AZPR with its status only where 2.4.5 did not take it for a context overflow, and was then classified by that status: `transient` for 408, 409, 425, 429 or 5xx, `permanent` for any other 4xx (AZPR's classes). | Where the host attempts the compaction in a private turn, AZPR's `model.request` hook refuses that dispatch, and the turn fails with a compaction on record: `overflow`. For a bare 413 the class and the consequence stay (measured); the turn's record differs (a refused compaction and a failed marker in place of an assistant message with the provider's error), and so does the receipt's reason (`finish=unknown` where it named HTTP 413). A size rejection that reached AZPR with another status can now be an `overflow` (source); what that changes is the limitation below. Where the host attempts no compaction, what reaches AZPR decides as before. |
| **GitHub Copilot's 408** (2.5.0, upstream PR 69149). From 2.5.0 an HTTP 408 that GitHub Copilot answers for a request it received too slowly is such a size rejection: the code `user_request_timeout` or the text "use a smaller request size" is enough, with any status but 429 (source). | The host sent the request again in the same session (measured: COMPLETE, 2 requests); a 408 that outlasted those resends was `transient` for AZPR: a stage that failed with it was tried once more in a new session (AZPR's rules). | Where the host attempts the compaction: `overflow`, so no new session for the same work, in any stage that would have had one (measured for a shard of two files: split, COMPLETE, 3 requests). What each stage does then is the limitation below. Where the host attempts no compaction (`compaction.auto: false`, say), a 408 that reaches AZPR is `transient`, as before (source). |
| **The Claude Code provider's plan limit** (2.5.1, upstream PR 69369). The Claude Code provider reports a limit of the subscription plan as a used-up quota, `provider.quota`, where Claude Code's result fails with its `rate_limit` error, or a rate-limit event was rejected and the status is 429; with the time it resets where Claude Code gives one. Where the provider is configured with several accounts and another can take over before any output was shown, OpenCode switches to it first, as on 2.4.5, and AZPR sees no failure (source). | An error of no type of its own: `transient` for AZPR, so a stage that failed with it was tried once more in a new session. The host sends such a turn again on neither release: the Claude Code provider lets it replay none of its turns, since Claude Code retries by itself (source). | `provider.quota` is one of AZPR's used-up limits (`USED_UP_LIMITS`), so `permanent`. A stage that fails with it is not tried in a new session, and its line of the receipt names the limit; where it ends a correction or follow-up turn of a session that has a usable answer, that answer stands, and the receipt says only that the turn failed as `permanent`, while the stage's record keeps the error (source; the stand-in for the Claude Code program in the `ca` probe reaches no limit). AZPR's rules need no change for it. |
| **OpenCode Go's refusal of a workspace** (2.4.6, upstream PR 68522). An authentication failure with HTTP 403 in which OpenCode Go names its own reason for refusing a workspace (a subscription that is paused, lapsed or ended, among others) is `provider.go-access`; without that envelope it stays `provider.auth` (source). | `provider.auth` with the status 403. | `permanent` by its status either way (source; not run). |
| **Provider metadata in hooks** (2.4.6, upstream PR 68531). From 2.4.6 the host keeps a model's metadata under `native` inside, and hands the `context`, `compaction`, `generate` and `title` hooks the name they knew, `providerMetadata`: translated on the way in, between hooks and back out, where a `native` that a hook sets wins; a part whose key is moved is a copy, and so is the message that holds it; any other keeps its identity (source). | The host's own field had the name the hooks saw. | Nothing a hook sees is renamed. AZPR reads a request's messages by their own properties, never by identity, and the loads and updates it takes out of a request carry no such metadata and keep their form. Measured: the requests of private sessions are the same on 2.4.5 and 2.5.1, and so are the results of the `n1` and `upd` probes. |
| **The host's update of instruction sources** (2.5.0, upstream PR 69000). The stored update carries `instructionDelta` in its metadata, and a fork or a revert replays the instruction state from its boundary (source). | No such field. | The request still gets a system message of the update's text, which AZPR recognises and keeps from the model (measured with the `upd` probe on 2.4.5 and 2.5.1: one update taken out, the model saw no updated text, the review COMPLETE with 4 requests). AZPR neither forks nor reverts a private session. |
| **Environment secrets** (2.5.1, upstream PR 68325), an experiment that is off unless it is switched on by its name (`experimental.env_secrets`, or its entry in `OPENCODE_FLAGS`; a switch for all experiments leaves it off). Stored secrets, the project's before the global ones, go into the environment of every shell command. Where the host finds a value, or one of some encoded forms of it (no form of fewer than six characters), in the text, structured output, metadata or errors of a tool's result, AZPR's repository tools included, it puts `[REDACTED:<NAME>]` in its place; it does not look in media, in a tool's input, or in text that reaches a prompt another way (as a PR's title and description do). An instruction source `core/secrets` names them, and a tool `request_secret` asks a person for one (source). | — | Source only; not run. `core/secrets` is none of the host facts AZPR keeps, so it leaves a private request with the other sources of the place where the parts can be told apart, and its updates are kept from the model like every update; `request_secret` is on no private role's tool list. A reviewer's shell command, where the `shell` setting lets one run, has the secrets' values in its environment, and a reviewer can be shown source in which a text equal to a secret is replaced, the secret's name included. The replacement is the host's best effort, not confidentiality. AZPR does not read the secrets; a plugin in the same process can (the plugin interface offers the shell's `create.before` hook with the command's environment). The database that the way back to 2.4.5 puts aside can hold the stored secrets. |
| **Interrupting another session** (2.4.6, upstream PR 68976). Code Mode's `opencode.session.interrupt` no longer needs the `full_codemode` experiment: by default the model of an ordinary conversation is offered it through Code Mode's `execute`, or as a tool of its own where `execute` is denied to it; only denying the interrupt tool as a whole takes it away, and it asks no permission for its target. It takes the ID of any existing session but the caller's own and those above it, stops that session's background jobs, interrupts it and goes on to its children (source). | Behind `full_codemode`. | Measured only that the default profile's Code Mode catalog in an ordinary conversation's request lists "opencode (9 tools, 4 shown)" on 2.4.5 and "opencode (10 tools, 4 shown)" on 2.5.1; the interrupt is the one of them that no longer waits for the experiment (source). A running review's private sessions are no children of the conversation: its model can interrupt one given that session's ID, and interrupting the conversation itself does not reach them. The turn ends as interrupted and is not tried in a new session: a reviewer's first turn fails its pass, and after a correction or follow-up turn the latest usable answer stands, as for a person's interrupt (source; not run). No private role can call the tool: it is on no private role's tool list, and the call is refused where it is made. The team guide said that this needs the experiment; 0.6.1 corrects that sentence. |
| **Managed `plugin.use`** (2.5.0, upstream PR 69172). A managed `plugin.use` policy decides on what npm would install: a registry package by its name; a Git or URL source as npm records it, tag included, which an allow rule must name exactly (or be a bare `*`), since a wildcard no longer admits a source with a scheme; a deny also matches the entry as written; the last matching rule decides, and without one this policy lets the plugin load. Through 2.4.6 the entry as written, less what follows its last `@` (a registry version; the README's `github:` entry holds no `@` and was matched whole, tag included, while a source that holds one, such as `git+ssh://git@…`, was cut there), was matched by wildcard (source). | Under `deny *`, `allow github:<owner>/*` admitted the README's Git entry. | It no longer does; the exact source with its tag admits it on every release, so that rule changes with each upgrade of AZPR. The README's npm entry is admitted by its name on every release. An entry that is blocked is left out, so AZPR's commands are not there through it. Source, and the two entries run through each release's rule, copied as written (below); no host was started with a managed policy. |
| **The database** (2.4.6 and 2.5.1). Five migrations are added, four in 2.4.6 and one in 2.5.1 (70 on 2.4.5, 74 on 2.4.6 and 2.5.0, 75 on 2.5.1): 2.4.6 moves the records of artifacts out of the key-value table, where 2.4.5 keeps them, into tables of their own, and adds tables for Code Mode's REPL; 2.5.1 adds one for the secrets of `env_secrets`. 2.5.1 also lets 2.4.4's blob migration stop at a passing read error (`EBUSY`, `EAGAIN`, `EMFILE`, `ENFILE`) and run again at the next start; a database on which it has finished does not run it again (upstream PR 69195; source). | — | 2.4.5 does not refuse a database that 2.5.1 migrated, and nothing shows that it works there: in a sandbox, 2.4.5 started on the database of 2.5.1 (75 migrations) and no longer found the artifact record where it keeps one (measured with bash and with dash; nothing beyond that start was tried). Going back from 2.5.1 to 2.4.5 therefore means restoring the database as it was before the upgrade, not running 2.4.5 on the newer one; the release notes copy the database first and give the way back (a draft of their commands was run in a sandbox, below). |
| **The terminal UI** (2.4.6 and 2.5.0). The JavaScript OpenTUI packages that the terminal UI and its plugins import stay at 0.9.13, with the same integrity hashes at all four tags; only the `opentui` crate of OpenCode's native client, which does not ship yet, moves from 0.9.13 to 0.9.15 (2.4.6). From 2.4.6 a plugin's RPC events are filtered on the server by their type (upstream PR 68027), the slash menu lists a command once and matches its aliases (upstream PR 68880), a `prompt.hints` setting can hide the hints under the prompt (upstream PR 68395), and a media viewer arrives with keys under the leader key (`<leader>i`, and `<leader>p` and `<leader>o` for picture-in-picture video; upstream PRs 63056 and 68860); from 2.5.0 the pane's other keys are off while the viewer is open (upstream PRs 69107 and 69212; source). | — | The terminal UI's plugin interface is the same at both tags, and an RPC event of type `rpc.<id>.<name>` reaches its handler as before (source); `/pr-panel` has no aliases, and AZPR binds no leader sequence. The viewer, like a dialog, puts the keymap in its `modal` mode, so a panel that would open by itself then says that something is ready instead (read from OpenCode's source and AZPR's code; not run). The panel and setup fixtures pass on 2.4.6, 2.5.0 and 2.5.1 in an isolated profile with OpenCode's default settings (measured); `prompt.hints: false` would hide the hint both fixtures wait for. No dated statement about the terminal UI ends. |

Read in the source and recorded, with no consequence for AZPR's rules. This
is a list of what was read, not a claim that nothing else changed:

- From 2.4.6 the Responses protocol replays completed tool calls with a
  status (upstream PR 68992), so the body of a continued turn differs
  there; the fixtures speak the chat protocol and do not show it.
- From 2.4.6 a native read can give media that the host later replaces
  with a text: a PDF with a password, an image whose data it cannot use
  (upstream PRs 68824, 68911 and 69008).
- From 2.4.6 the native read gives audio and video files as media too
  (upstream PR 68388), so a reviewer that reads one on purpose can have it
  sent to its provider; whether audio or video is sent depends on the route
  as well as the model (upstream PR 68384), and media counts in the
  estimate that starts a compaction (upstream PR 68645).
- From 2.4.6 `home_memory`, where it is switched on, keeps the head and the
  tail of a long message and advances its mark only after its prompt was
  admitted (upstream PR 67230). It archived its maintenance session on
  2.4.5 already, and still reads the newest top-level sessions (up to 100)
  of every directory, AZPR's private sessions among them.
- From 2.5.0, where a paired machine refuses to kill a shell, the host
  attaches to it again to learn how the shell ended.
- The model catalog's `model_speeds` experiment leaves in 2.4.6 (upstream
  PR 68766) and returns in 2.5.1, off unless switched on by its name; from
  2.5.0 GitHub Copilot's models are listed for a connection made with
  `COPILOT_GITHUB_TOKEN` (upstream PR 69152). The catalog query that AZPR
  makes is unchanged; what setup and `/pr-check` list can grow.
- From 2.4.6 a managed `experimental.server.pair` deny refuses remote and
  paired clients (upstream PR 68919): a terminal UI that connects so is
  refused, AZPR's terminal part with it, since it talks through the host's
  own client.
- OpenCode's native client, which does not ship yet, replaces a running
  service only where that one is older (2.4.6) and checks again that the
  registration is the service it probed (2.5.0); the `opencode` command
  installed from npm decides on a running service as on 2.4.5.
- From 2.4.6, under `full_codemode`, a background Code Mode job that cannot
  be resumed after a restart can wake its idle owner. The restart fixture
  runs without that experiment.
- From 2.4.6 Code Mode's REPL leaves a notice when it resets (upstream PR
  68685), only with the REPL experiments; AZPR's private agents are denied
  `execute`.
- From 2.5.1 a top-level call of a tool that is no direct tool, where
  `execute` is offered, so that the call goes through Code Mode, reaches
  `execute.before` marked as a Code Mode call (`codemode: true`). AZPR
  does not read that field; a private role is denied `execute`, and the
  assistant message named to its direct call, and AZPR's gate, are as
  before.
- From 2.4.6 publishing an artifact (`artifact_publish`) takes an allow
  rule that names it: a broader allow asks instead, and a deny or an ask
  still applies. It is on no private role's tool list.
- From 2.4.6 a resume that arrives while an execution settles starts a
  fresh execution once it has ended (upstream PR 68568). AZPR's prompts
  resume a session, and its notices are left without a resume and wake
  nothing, as before.
- From 2.4.6 the plugin host is built once per location (upstream PR
  68628), and from 2.5.0 the events of the tool hooks are built in one
  place (upstream PR 68618).
- 2.4.6 adds experimental endpoints for a session's context usage and raw
  context (upstream PR 68429); 2.5.1 adds identities for a company sign-in
  behind the `identities` experiment, which providers and remote MCP
  servers use and for which the plugin interface gained nothing (upstream
  PR 68709).
- From 2.4.6 an Open Responses continuation keeps its checkpoint when only
  the value of `max_output_tokens` changes (upstream PR 68610), and a
  compaction window that a hook supplies is stamped with the session's
  model (upstream PR 68836).
- From 2.5.0 Workers AI's chat replay sends an empty text where a message
  of tool calls alone had none (upstream PR 69017).
- From 2.5.0 managed configuration is found elsewhere on Windows and macOS
  (upstream PRs 69132 and 69173); on Ubuntu it is `/etc/opencode`, as
  before.
- From 2.5.1 the client that feeds the terminal UI cuts a reverted
  conversation at the place of the revert (upstream PR 68219); what the
  panel is given after a person's revert was not compared.
- The ordinary conversation's own system prompt and the description of its
  `execute` tool changed (measured in the smokes' request bodies, below).

The outcomes measured for the first three changes were run on the four
releases with AZPR 0.6.0's code and the constant naming the release: one
pull request of two files in one shard, one reviewer pass, no rating. Where
the fake model answered with a 413 or a 408, it did so to the shard's first
request and answered every later request whole; in the first row every
answer was a refusal. The last figure of a cell is the number of requests
the fake model received.

| The fake model's answer | 2.4.5 | 2.4.6 | 2.5.0 | 2.5.1 |
| --- | --- | --- | --- | --- |
| A refusal in OpenAI's chat protocol, every time | PARTIAL: two corrections in the same session, no file reviewed; 3 | as on 2.4.5 | as on 2.4.5 | INCOMPLETE: `transient` (`finish=content-filter`), tried once more in a new session, which failed the same way; 2 |
| HTTP 413 with the code `request_too_large` | COMPLETE: `overflow` by the refused compaction (`finish=unknown`), the shard split in halves; 3 | as on 2.4.5 | as on 2.4.5 | as on 2.4.5 |
| A bare HTTP 413 | COMPLETE: `overflow` by the status (the error names HTTP 413, `finish=error`), the shard split in halves; 3 | COMPLETE: `overflow` by the refused compaction (`finish=unknown`), the shard split in halves; 3 | as on 2.4.6 | as on 2.4.6 |
| HTTP 408 with the code `user_request_timeout` | COMPLETE: sent again by the host in the same session; 2 | as on 2.4.5 | COMPLETE: `overflow` by the refused compaction (`finish=unknown`), the shard split in halves; 3 | as on 2.5.0 |

### A limitation

From 2.4.6 a request that the provider rejects for its size, and from 2.5.0
also GitHub Copilot's 408 for a request it received too slowly, is an
`overflow` for AZPR wherever the host attempts a compaction for it, and AZPR
tries no `overflow` again in a new session. Where such a rejection reached
AZPR with its status before, this changes what follows (for a bare 413
nothing changes: it was an `overflow` by its status already):

- A stage that had no usable answer yet when the turn failed (its first
  turn, or a correction turn after an answer that could not be used), with a
  status that AZPR takes for `transient` (a 408 that outlasted the host's
  resends, say), was tried once more in a new session. Now a reviewer's
  shard of several files is split instead, a shard of one file fails its
  pass, and each other stage keeps its rule for a failure that is not tried
  again: a failed duplicate check keeps the findings with a warning, a
  failed rating keeps the reviewers' levels, a failed grouping session
  leaves the groups out, and a failed planning page makes no new preview.
- A shard of several files that had no usable answer yet and failed with a
  status that AZPR takes for `permanent` failed its pass. Now it is split.
- A shard of several files whose session had a usable answer when a
  correction or follow-up turn failed kept that answer, whatever the class.
  Now that answer is given up with the shard, which is split and reviewed
  anew.
- Nothing else changes: a shard of one file, or another stage, that had no
  usable answer yet and failed as `permanent` fails as before, and where its
  session has a usable answer, a correction or follow-up turn that fails
  leaves that answer standing, as before.

The host's resend of the 408 on 2.4.5 and 2.4.6 and the split from 2.5.0
were measured, for a shard of two files; the rest is read from OpenCode's
source and AZPR's rules. This release changes no rule of AZPR's, so this
stays. So does the class of `provider.content-filter`, which stays
`transient` in this release: a stage that fails with it is tried once more
in a new session (measured on 2.5.1 for a reviewer, above).

### Which new features were looked at for adoption

| Feature | Decision |
| --- | --- |
| `env_secrets`, or the `identities` experiment, in place of AZPR's PAT | Not adopted. An environment secret goes into the environment of every shell command of every session, a reviewer's included where `shell` lets one run; any plugin in the process can read it; the host blanks it from tool results only where it finds the value; and the experiment is off unless switched on. Identities, an experiment as well, give providers and remote MCP servers the token of a company sign-in, and the plugin interface gained nothing for them. AZPR keeps its PAT in its settings or an owner-only file, which it reads only through its checks, and sends it only to the organization's REST endpoint. |
| `classify` and `request_secret` in AZPR's table of native tool permissions | Not adopted. A private role is offered only the tools on its own list, and neither is on one: `classify` is a Code Mode tool, and private agents are denied `execute`; `request_secret` exists only with `env_secrets`. A call of a tool that is not on the list is refused where it is made, and the private requests of the smokes are the same on 2.5.1 as on 2.4.5. |
| Skipping phone notifications of private sessions (the `experimental.push` hook), and archiving private sessions (`session.update` with `archived`) | Later, as a change of its own: this release changes nothing that AZPR's runtime does. |
| Pairing (`experimental.server.pair`) and OpenCode Go's refusal in the team guide | Not adopted; recorded in this study only. |
| Guidance on `plugin.use` and `env_secrets` | Adopted: the team guide describes both, and the README points to the `plugin.use` rule where it describes the Git installation. |
| The Claude Code provider's plan limit as `provider.quota` | Adopted as a comment in `src/host.mjs`: AZPR already takes `provider.quota` for a used-up limit. |

### What was run

| Check | Observed |
| --- | --- |
| The fixtures | 16 of 16 on each of 2.4.5, 2.4.6, 2.5.0 and 2.5.1, with AZPR 0.6.0's code and the constant naming the release. Every count a fixture reports was the same on all four releases, and the same as in 0.6.0's acceptance on 2.4.5: the smoke 145 model requests and 260 Azure DevOps calls, with `--replace` 124 and 230, with `--native` 151 and 276; the comment-scale fixture 36 and 125, with `--cleanup` 36 and 121; the background-compaction fixture 6 model requests, with `--cleanup` 12; the output-limit fixture 13 and the decline fixture 13 model requests; the panel fixture 47 and 82, the same with `--native`; the setup fixture no model request and 16 calls, the same with `--native`, and with `--migrate` none and 7 in both modes; the restart fixture reports neither count. |
| Model requests | The bodies of every request of the three smokes (145, 124 and 151 on each host) were captured on 2.4.5 and 2.5.1 and compared whole within their groups (the run, the kind of payload and the model), as sets of bodies with the number of times each occurs. Before the comparison, IDs were renumbered per body, and times, version-like strings, eight-digit hex strings, ports and paths were replaced, also inside payload text; the order of a body's own arrays was kept. The 143, 122 and 149 requests of private sessions (414) were the same on both. Not shown: the order of a group's requests, which session a request is of, and a change that the normalisation covers (a version-like or eight-digit hex text inside a payload). The ordinary conversation's two requests in each smoke differ only in OpenCode's own text, in three places: a line on tool calls ("Prefer parallelizing independent tool calls." is "Run independent tool calls in parallel. They run at the same time, so they can't depend on each other.", upstream PR 68947, 2.4.6); Code Mode's catalog, which gains the line "classify (1 tool, none shown)" (upstream PR 68644, 2.4.6) and counts ten `opencode` tools where 2.4.5 counts nine (the interrupt, above); and the description of the `execute` tool, 1,168 characters on 2.4.5 and 1,025 on 2.5.1 (upstream PR 69169, 2.5.0). On changed copies of a recorded run the comparison reported each change in its group: a tool offer dropped from a request or moved to another, results or messages exchanged, a field renamed, a result attributed to another call, and lines put into a body; an unchanged copy and one whose keys were only reordered compared equal, and one that held a placeholder was refused. |
| The controls | In each of nine isolated copies of AZPR 0.6.0's code (the constant naming 2.5.1) one of AZPR's rules was taken out, and the unchanged fixture failed on 2.5.1 at the step that holds that rule, with that step's message: with the system parts left as they were (`parts`), or the host's form no longer recognised (`form`), the smoke's step that requires a reviewer's record to name the instruction files its requests were sent without; with what the host wrote left in the requests (`hide`), the step for the nested instruction file ("Neither that file nor the configured one reached a model."); without the refusal of one of AZPR's commands sent as a prompt (`stray`), and of the same before a first setup (`early`), the smoke's step for such a prompt (OpenCode did not refuse it); without the type of a ChatGPT workspace's limit (`limit`), the step for that limit (the provider was asked again); without the reading of a session's messages before a request (`look`), the step that requires every request of a reviewer to have been looked at so; with a made-up release taken for a click again (`click`), the panel fixture's step for it; and with rows of 2,900 characters (`rows`), the comment-scale fixture's check that every row handed out is within 2,000 characters (it found one of 2,870). |
| The probes | `n1`, `ca`, `upd`, `shell` and `turn-end` on 2.4.5 and 2.5.1, and on 2.5.1 `a5`, `goback` and `shell ask`: all thirteen runs exited with 0, and each probe showed on 2.5.1 what it is for. `n1`: someone else's notice, posted into a reviewer's session during its turn, reached the model, and the answers of both attempts were refused (INCOMPLETE, 8 model requests), while a message of a load's form, posted after the session's own native read, was kept from the model (one load taken out; COMPLETE, 4 requests). `ca`: in a private reviewer's request, the Claude Code provider's instructions option held exactly the place's sources joined (733 characters), and AZPR emptied it with them; no process ran but the stand-in for the Claude Code program. `upd`: the host's update was taken out, and the model saw no updated text. `shell`: the seven scenarios of a session's own background commands ended as on 2.4.5. `turn-end`: every scenario ended with the receipt, the stage record and the number of model requests it has on 2.4.5 (one of them, a race, in the next row). `a5`: a review that an earlier AZPR saved was planned to a preview by 0.6.0's code, with its pages as that code writes them; `goback`: a review that 0.6.0's code saved was planned to a preview again after going back to that earlier AZPR; in both, the rows a model read were whole, the longest of 1,853 characters. `shell ask`: with shell on `ask`, a reviewer's background command that the probe approved, as a person would, ran, and its notice passed (COMPLETE, 4 requests). The records of the five probes run on both releases were also compared leaf by leaf: `n1` 291 leaves, of which only the creation times of the three messages the probe posted differ; `ca` 164 leaves, of which 11 differ: the ordinary conversation's request is longer by OpenCode's changed line on tool calls (58 characters) and by its catalog's new line and count (33, also in its Claude Code option and in what the stand-in was handed), so the probe's excerpts of it moved one line, and the probe's sampling caught 3 Claude processes on 2.4.5 and 2 on 2.5.1 (none but the stand-in on either); `upd` 29 leaves, none differs; `shell` 7 of 7 scenarios the same; `turn-end` 15 of 16 scenarios the same. |
| A race in `turn-end` | The scenario that differed (`own-i`) is a race it is built for: a second plugin admits, one tick after its idle hook returned, a notice in the host's form for the reviewer's own background command, and the host starts another execution for it. Repeated eight times on each release, the review's report, which AZPR leaves in the reviewer's session as a notice, was among the messages of that execution in 3 of 8 runs on 2.4.5 and 2 of 8 on 2.5.1, and in the others not among the session's messages as the probe read them. Both orders occur on both releases. All sixteen runs made three model requests and ended COMPLETE; no request of the execution started for the notice reached the fake model, and it ended with a failed marker. |
| Refused, oversized and timed-out requests | The runs of the table of outcomes above, on all four releases, with AZPR 0.6.0's code and the constant naming the release. |
| `plugin.use` | OpenCode's matching rule of 2.4.5 and 2.4.6 and that of 2.5.0 and 2.5.1, copied as written, run with `npm-package-arg` 13.0.2 (the version 2.5.1 pins) and `hosted-git-info` 9.0.3 on five forms of the two entries the README gives, with the version and tag of 0.6.1 (the npm package with and without its version; the Git source as `github:<owner>/<repository>#<tag>`, without `github:`, and as a `git+https` URL), under thirteen policies. Under `deny *`: the npm entry is admitted by `allow opencode-azure-devops-pr-review` or `allow opencode-*` on all four releases; the `github:` entry by `allow github:<owner>/*` or `allow github:<owner>/<repository>#*` through 2.4.6 and by neither from 2.5.0, by its exact source with the tag on all four, and on none by a rule that names another tag or no tag; the entry without `github:` is matched in its `github:` form from 2.5.0 (so its exact source admits it, and `deny github:*` blocks it), and through 2.4.6 only by its own text; of these policies only `allow *` admitted the `git+https` form (none of them names its URL). `deny opencode-azure-devops-pr-review` alone blocks the npm entry and none of the Git forms. `allow *` admits every form on all four; an allow rule followed by `deny *` admits none. No host was started with a managed policy. |
| The upgrade commands | A draft of the release notes' two blocks (the upgrade, which copies the database first, and the way back), run as written with bash and with dash, each in a home of its own with a managed service on its own port, the real 2.4.5 and 2.5.1, and a stand-in for npm that switches between the two; the way back with its backup line filled in. 20 of 20 checks passed with each shell: the service and the database were the sandbox's; 2.4.5's database had 70 migrations and an artifact record in its key-value table; `NO_COLOR` with `FORCE_COLOR` gave a plain version line, and `opencode debug paths` honoured `OPENCODE_DB` and `XDG_DATA_HOME`, on both releases; the upgrade block ended with 0, named a private backup and left 2.5.1, which served the session 2.4.5 had made, on a database of 75 migrations with the artifact moved out of the key-value table, while the backup held 2.4.5's database as it was; the way back ended with 0 and left 2.4.5 on its restored database (70 migrations, the artifact record back in the key-value table, no artifact table), which served its own session and not the one 2.5.1 had made, with 2.5.1's database put aside together with that session; and nothing listened on the port afterwards. The harness with which the commands of the move to 2.4.5 were tested, moved to these versions and run on a draft of the notes' blocks, passed with each shell as well: its failure cases (no database, or no backup, ends the commands before the service stops; a copy that fails ends the upgrade before anything is installed; an `opencode` that is not the version named, as where npm installs elsewhere, ends the way back before anything is moved), a database and blobs elsewhere or behind links, and its controls (the commands with a line or a flag taken out, and two earlier drafts of them), which failed where they should. In one of those controls, a draft whose version check failed under `FORCE_COLOR=1`, the way back stopped at that check with 2.4.5 installed and nothing moved: the service then started was 2.4.5 on the database of 2.5.1 (75 migrations), and it no longer found the artifact record in its key-value table, in both shells. This holds for an npm installation, a backup that completed, every OpenCode closed and the paths the service really uses. Not shown: a way back that fails after its moves, and a service that does not start. |
| tmux | tmux 3.2a, which the terminal UI fixtures drive, alone and without OpenCode (start a session on a socket, `kill-server`, start the next one at once): 5 of 200 starts failed on the idle machine, and under load, in three rounds of two workers at a time, 43, 36, 36, 45, 41 and 36 of 200; every message kept of a failed start reads "server exited unexpectedly". With a wait until `has-session` says that no server runs (asked every 20 ms) before the next start: 0 of 200 in each of the seven runs, idle and under load, the longest wait one step of 20 ms. tmux stops a server after `kill-server` has returned, and a session started on that socket meanwhile fails. |

### The check of the dated host behaviour

Every host behaviour that AZPR dates was checked on 2.5.1. The table of those
checks is this page's
[Host behaviour that AZPR dates](#host-behaviour-that-azpr-dates), which
stands as this comparison left it until the tested version moves again; what
the check found ended or untrue is said there.

### Not confirmed

- The Responses protocol. The fake model speaks the OpenAI-compatible chat
  protocol, so the request comparison and every measured outcome above hold
  for that protocol. The Responses adapter changed in this range (above),
  and its wire body was not compared.
- The real Claude Code program. The `ca` probe ran a stand-in, and the plan
  limit as `provider.quota`, and the switch to another account before it,
  were read, not run.
- OpenTUI's own source. Its packages are 0.9.13 at all four tags with the
  same integrity hashes; their JavaScript was read in the study of 2.4.5
  and not again, and their native part (hit testing, the Markdown parser,
  the keymap) was never readable as source. The media viewer and the
  picture-in-picture box over the panel were read, not run.
- How often a startup prompt reaches the conversation before the terminal
  UI has loaded the commands on 2.5.1. The code path is the same (source);
  how often it happens was measured on earlier releases only.
- Read and not run: a managed `plugin.use` policy on a real host (only the
  rule, copied, was run); `env_secrets`; the `identities` experiment;
  OpenCode Go's 403; a size rejection with another status than 413, and
  too many media in one request; `compaction.auto: false`; a refusal, a 413
  or a 408 from a real provider; the interrupt tool used on a private
  session; the full-screen terminal UI's own reading of changed commands on
  2.5.1; what the panel is given after a person's revert; and any use of
  2.4.5 on a database that 2.5.1 migrated beyond starting it.
- Settings other than a default profile's, unless a row names one, and
  what another plugin's hook makes of a request.

## Reviewers running code in a sandbox (2026-11-25 and 26)

Whether reviewers find more defects, or file fewer invalid findings, when
they can test a suspicion by running code instead of only reading. A
prototype that gives reviewer passes a sandbox to run commands in was
measured against the same build with shell denied, with two models. Neither
showed a measurable difference, so AZPR has no such mode, and `shell` stays
`deny` by default. These are development measurements scored by our own
judge.

**The prototype.** Two commits on `main` at `be9d608` (0.5.0 and
documentation changes after it), not part of any release and not
published. With `shell: "sandbox"`, each reviewer pass gets a tool,
`azpr_run`, that runs one command under bubblewrap 0.6.1: no network, none
of the host's environment variables and no home directory; `/usr` and the
few system files a program needs, read-only, so the programs installed on
the host can run; a private `/tmp`; and a working directory that holds
copies of the PR files the reviewer names, at the PR's head or base, and
the files it writes. A command has 30 seconds by default and 60 at most,
2 GB of memory and 16 KB of output. Three sentences in the shell section of
the reviewer prompt describe the tool, ask the reviewer to run a small
experiment when reading leaves a suspected defect uncertain and to put what
it ran and the actual result in the evidence, and not to report a defect
its experiment contradicts. OpenCode's own shell stays denied. The other
arm, `shell: "deny"`, is 0.5.0's default, with reviewer prompts
byte-identical to 0.5.0's.

**Setup.** ReviewBench's 24 test pull requests of the earlier pages and the
Git-backed stand-in for Azure DevOps, on OpenCode 2.4.0 with isolated
profiles, Ubuntu 22.04.5 under WSL2. Two passes of one model at the
provider's default effort, which also rated the severities: GPT-6.1 Terra on
2026-11-25 and GPT-6.2 Sol on 2026-11-26. One run per arm; the two arms of a
model ran at the same time. One Sol review without shell failed before it
started, on a Git lock that the other arm's checkout held in the clone both
arms use, and was run again alone.

**Judge and rules.** The local judge of the earlier pages, Claude Opus 5.5
subagents applying ReviewBench's matcher and classifier rubric, with the
arms' names hidden until the scores were in; every finding without a match
was classified. The rules for reading the results were written before the
runs: a difference of 5 points in the share of findings judged valid, or of
4 points of recall, counts; a smaller one is no measurable difference at one
run per arm. In the runs behind 0.5.0, reruns of one setting varied with a
standard deviation of about 1 to 3 points of valid share and 0.4 to 1.5
points of recall. Costs are list prices from the token records of the
review stages.

| | Terra, no shell | Terra, sandbox | Sol, no shell | Sol, sandbox |
| --- | ---: | ---: | ---: | ---: |
| Reviewer passes that ran a command | | 8 of 54 (15%) | | 43 of 54 (80%) |
| Commands per PR | | 0.5 | | 5.9 |
| Findings per PR | 6.6 | 6.9 | 29.4 | 27.7 |
| Judged valid | 89.3% | 91.5% | 84.0% | 86.6% |
| Reference recall (346 issues) | 29.2% | 30.9% | 50.0% | 49.7% |
| High and medium recall (167) | 51.5% | 53.3% | 61.7% | 59.9% |
| Invalid findings | 17 | 14 | 113 | 89 |
| Cost per review | US$0.131 | US$0.127 | US$0.742 | US$0.759 |
| Median time per review | 61 s | 63 s | 264 s | 287 s |

No difference reaches its bar. With the sandbox the share judged valid was
2.2 and 2.6 points higher and recall 1.7 points higher and 0.3 lower, at
3% less and 2% more cost, and a median time 2 and 23 seconds longer.

**What the commands did.** Every command was read against both arms'
findings, without the judge's labels.

- Terra ran 12. Nine supported findings that the arm without shell filed as
  well, from reading and often with the same reasoning; one of them also
  computed a contrast ratio that became a finding of its own, which matched
  a reference issue. One went against a suspicion that the other arm did not
  report either, and one was a baseline. One could show nothing, since the
  files it needed had not been copied; its reviewer did not notice, and no
  finding cites it.
- Sol ran 142: Node and Python scripts, the PR's own packaging and install
  scripts with a stand-in home directory, and the host's `codex` CLI, which
  the read-only `/usr` made available. 92 back 129 of the arm's findings,
  which were judged valid as often as its others (86.8% against 86.6%). Six
  findings that only this arm filed rest on an experiment, and one of them
  was judged valid; the other five describe mechanisms that the experiments
  showed real, rated invalid as unreachable or immaterial in this code.
  Seven went against a suspicion, none of which the arm without shell had
  reported, so they avoided no false report that the other arm made. 14
  could not run what they meant to: Java or Ruby was missing (4), a Python
  module or a feature newer than the host's Python 3.10 (5), a binary file,
  which the sandbox does not copy (3), or the setup was wrong (2), which the
  reviewer's next command corrected. 29 were probes, baselines and steps
  toward another command. No finding relies on the result of a wrong setup.
- One experiment talked Sol out of a claim that the reference set holds
  three times as a true issue: that a token percent-encoded before it is
  assigned to `URL.password` is encoded twice. It is not, as the URL
  standard specifies; neither arm reported it, so no score changed. No other
  experiment of either model talked a reviewer out of an issue that the
  reference set holds as true.

Sol's arm with the sandbox had 24 fewer invalid findings, which the
commands do not explain: where both arms filed a finding at one place, the
same claim was often rated differently by different classifier batches,
with no experiment behind it, and the rest are findings that one arm did
not file, on topics no command touched. With Terra, most findings that the
classifier rejected (10 of 14) state true behaviour that is intended or
does not matter, which running code cannot settle; the other invalid ones
mostly match issues that the reference set itself lists as invalid.

**Limits.** One run per arm, 24 pull requests, our judge, two GPT models at
their default effort; nothing was measured with Claude. The three prompt
sentences cannot be told apart from the tool in this design. The sandbox
needs Linux with bubblewrap. No measurable difference at this size does not
mean no effect.

## 0.5.0 on Martian's Code Review Bench with Claude Opus 5.5 (2026-11-25)

The [public benchmark](#martian-code-review-bench-2026-11-05-and-06) had been
run with 0.3.5 and with the
[0.4.6 candidate](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#martians-code-review-bench-measured-again), both reviewing
with two reviewers and a verifier. 0.5.0 reviews with passes instead, so it
was run again, with the model of those runs: with two passes (the default),
three and four, one run each.

- **Review.** AZPR 0.5.0 as published on npm, `/pr-deep` with
  `claude-agent/opus#medium` (Claude Opus 5.5 at medium effort, Claude Code
  CLI 2.1.314) for every pass, the first reviewer model rating the severities
  (the default), English output, the same 50 pull requests at the same
  commits and the same local implementation of the Azure DevOps calls as
  before. The host was OpenCode 2.4.0, not the tested 2.3.2: on 2.3.2 every
  claude-agent session keeps a local process of about 200 MB until the host
  exits, and the three runs started about 1,200 model sessions; 2.4.0 stops
  the process when its session is deleted, which the runs showed between two
  reviews. (Correction of 2026-11-26: the process ends five minutes after the session's last turn, not when the host exits; on 2.3.2 deleting the session does not end it earlier. See [the comparison of the hosts](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#opencode-231-to-241-compared-with-230-2026-11-24-to-26).) The five pull requests with 30 or more changed files were reviewed
  one at a time and the others two at a time; at most 31 such processes ran at
  once, and at least 1.6 GB of memory stayed free.
- **All runs complete.** All 150 reviews were COMPLETE without a retry.

  | Passes | Findings (high, medium, low) | Median review | Longest | Model cost against 0.4.6 |
  | --- | --- | ---: | ---: | ---: |
  | Two | 348 (48, 151, 149) | 112 s | 282 s | 83% |
  | Three | 371 (56, 167, 148) | 119 s | 285 s | 121% |
  | Four | 406 (69, 167, 170) | 138 s | 338 s | 157% |

  Model cost weighs each run's tokens by the provider's prices relative to
  uncached input: cache reads 0.1, cache writes 1.25, output and reasoning 5;
  0.4.6's run is counted without its comment previews. The runs took 57, 63
  and 70 minutes. In 49 reviews of each of the two- and three-pass runs and in 46 of the
  four-pass run every pass finished its files. In the others a pass still
  named unfinished work after its follow-up: in every run the same
  sentry-greptile pull request, where the passes covered 7 of its 8 files
  (with two passes, no pass reviewed the eighth), and with four passes three
  cal.com pull requests, where every pass still covered every file. As in the
  0.4.6 run, five cal.com pull requests had no content search, since that
  repository's archive is larger than `azure.archiveMegabytes` allows by
  default.
- **Choosing a run to score.** Our own judge (the benchmark's three prompts
  applied by Claude Opus 5.5 subagents, as in the
  [model comparison](#martian-code-review-bench-2026-11-05-and-06)) scored
  the three- and four-pass runs under a rule written before any score was
  seen: the higher core F2 goes to the official judge. Three passes: precision
  27.4, recall 70.9, F2 53.8, with 112 core golden comments matched and 297
  unmatched issues; four passes: 24.2, 70.3 and 50.9, with 111 and 348. The
  two-pass run, the default, was added afterwards and scored officially as
  well; four passes were scored by our judge only.
- **Scoring.** By the benchmark's pipeline (upstream `e616e84` with the
  scoring step of `23a35d0`, which changes only how a repeated match is
  counted) and the dashboard's judge, Claude Opus 4.5
  (`claude-opus-4-5-20251101`, temperature 0), through Anthropic's
  OpenAI-compatible endpoint: 413 extracted issues and 1,745 judged pairs for
  two passes, 434 and 1,844 for three. Eight extractions failed once (three
  refused for too many concurrent requests) and passed when retried, and no
  verdict is missing. Every verdict was recorded, so both ways of counting
  come from the same judging.

| Core golden comments, one run each | Comments | Issues per PR | Precision | Recall | F2 | High and Critical recall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| AZPR 0.3.5 (2026-11-06) | 323 | 7.6 | 30.0 | 67.7 | 54.1 | 74.2 |
| 0.4.6 candidate (2026-11-21) | 341 | 8.1 | 27.2 | 67.1 | 51.9 | 75.8 |
| 0.5.0, two passes (2026-11-25) | 348 | 8.3 | 29.9 | 73.4 | 56.9 | 80.3 |
| 0.5.0, three passes (2026-11-25) | 371 | 8.7 | 27.2 | 69.6 | 53.1 | 78.8 |

Counted as the dashboard's published results count. Under the corrected
counting the 0.4.6 candidate scores 28.5, 67.1 and 52.8, 0.5.0's two passes
31.3, 73.4 and 57.8, and its three passes 28.2, 69.6 and 53.8; 0.3.5's
verdicts were not recorded. The two passes matched 116 of the 158 core golden
comments (0.3.5: 107) and 53 of the 66 High and Critical ones (49); 272
extracted issues matched none (250). On the dashboard's default view that is
the highest recall of its 21 tools (copilot-v2 66.5) and the highest High and
Critical recall (qodo-extended-v2 and augment 74.2), with the sixth F2: after
copilot-v2 (58.0), ahead of gemini-v2 (52.8).

What this shows and what it does not:

- **About the same as before, not better.** One run's recall has a sampling
  error of about 3.7 points and its precision of about 2.3, so a difference
  between two runs has one of about 5 and 3. No difference between these
  four runs is twice that: 0.5.0 finds about as much of the benchmark's list
  as 0.3.5's and 0.4.6's two reviewers and verifier did.
- **Runs vary more than a pass adds.** Counted from the recorded official
  verdicts of the three-pass run, with each extracted issue attributed to the
  finding it most resembles and kept when that finding came from the first
  passes, its first pass alone found about 60.1% (precision 30.4), its first
  two 65.8% (28.7) and all three 69.6% (27.2). Our own judge, scoring the same
  subsets rebuilt from the run's records (the rebuild with all three passes
  reproduces the run's 371 findings), gave 63.3% (33.2), 67.7% (30.1) and
  70.9% (27.4). Within a run each pass found more and lowered precision; the
  separate two-pass run found about 8 points more than the first two passes
  of the three-pass run. By our judge a fourth pass, in its own run, found no
  more than three. On ReviewBench, with GPT-6.2 Sol, three and four passes
  found more than two
  ([0.5.0 against 0.4.6](#050-against-046-on-reviewbench-with-its-own-judge-2026-11-24)).
- **What it saves depends on the model.** With Claude Opus 5.5 here, two
  passes cost 83% of 0.4.6's run, three 121% and four 157%. With GPT-6.2 Sol
  on ReviewBench the same setups cost 58%, 78% and 105%: there 0.4.6 had
  filed about five times as many findings per pull request, and the verifier
  that checked them, which 0.5.0 drops, was a larger part of its cost.
- **Our judge and the official one agreed this time.** For the three passes
  our judge gave F2 53.8 and the official one 53.1 under the dashboard's
  counting (53.8 under the corrected one); for 0.3.5 ours was 2.5 points
  lower.
- **Not on the tested host.** The reviews ran on OpenCode 2.4.0 with AZPR's
  code unchanged; AZPR is tested with 2.3.2. This run is evidence for 0.5.0 on
  2.4.0, and the 2.3.2 process limit above applies to real use with
  claude-agent models there (as corrected above: five minutes after a
  session's last turn).
- **Not a leaderboard result.** We ran the benchmark's pipeline and judge
  ourselves; the dashboard includes tools by their public GitHub activity, and
  AZPR reviews Azure DevOps pull requests.

### Why precision is low

This section stood in the README from 0.5.0 to 0.6.1 and is given here as it
was written. The comparison it explains, with the six tools of the dashboard
that have the highest recall, is in the
[README](../README.md#benchmark-results).

Bots that comment on every pull request usually keep the number of comments
low to avoid noise. AZPR posts nothing until you decide: **you review every
finding in a preview and publish only the comments you want.**

The benchmark's precision also counts accurate comments it does not list:

1. **Unlisted issues count as false positives.** Code Review Bench lists about
   three issues per PR and counts every comment that matches none of them as a
   false positive. 0.5.0's two passes reported 7.0 findings per PR.
2. **Most unmatched findings were accurate.** We checked a random sample of 40
   of 0.3.5's findings that matched no expected issue against the source code:
   **36 were accurate**, and **18 were genuine defects** introduced or exposed
   by the PR that the benchmark's list does not include.
3. **A judge that checks each finding found them valid.** ReviewBench's judge
   checks every finding that matches no listed issue against the code: it
   judged 89.7% to 93.2% of 0.5.0's findings valid ([below](#050-against-046-on-reviewbench-with-its-own-judge-2026-11-24)),
   and 95.6% of 0.3.5's.

## 0.5.0 against 0.4.6 on ReviewBench with its own judge (2026-11-24)

Before the release, 0.5.0 and 0.4.6 reviewed the same pull requests of
ReviewBench's test set with the same model, and ReviewBench's own judging
pipeline scored every run. The configurations, the measures and how a
difference is read were written down before any result, and the results are
reported as they came out.

**Configurations.** GPT-6.2 Sol at its default reasoning effort in every role:

| Run | AZPR | Reviewers |
| :--- | :--- | :--- |
| 0.4.6 | 0.4.6 from npm, run 2026-11-22 | a functional and a risk reviewer and a verifier; no rating |
| Two passes | 0.5.0 at commit `e6f7332`, run 2026-11-24 | two passes and the rating by the first model, the default |
| Three passes | the same | three passes |
| Four passes | the same | four passes, the most a mode takes |

A run with one pass was reviewed as well (23.4 findings and US$0.33 per pull
request, a median of 253 s) but not judged: the judge's budget did not cover
another run.

The three commits from `e6f7332` to the release's `e560de3` change only
`src/attribution.mjs`, `src/comment-work.mjs` and `src/comments.mjs`: how
comment planning and the report read locations that 0.4.x saved, and places
whose path holds a colon. The prompts and the review stages are the
release's, byte for byte, and the scored findings are a review's `REPORTED`
findings (for 0.4.6, its `CONFIRMED` findings in the verifier's wording and
the verifier's own), so they are what the release produces.

Everything else is as on the
[research page](#one-pipeline-passes-instead-of-roles-2026-11-22-and-23):
OpenCode 2.3.2 with an isolated profile, the Git-backed stand-in for Azure
DevOps, four reviews at a time, and 24 of the 25 test pull requests.
`simnaut/emdash#2` was left out of every run: its head merges about 100
upstream commits, 0.4.6 filed 449 findings there (35% of its run) in 52
minutes, and the judge reads all findings of a pull request in one session,
which for that many would pass its model's context window or cost an
estimated US$50 to 300 a run.

**Judge.** ReviewBench's `npm run judge` at its upstream commit `082f65f`
(2026-11-18) rather than the pinned `228f2a8` of the earlier pages: upstream
had removed same-file duplicates from 47 reference files (#107) and made the
judges read JavaScript-style escapes (#117). The judge model is Claude Sonnet
5, the model that judges the leaderboard, four pull requests at a time. Each
run was judged once. These numbers are not compared with those judged with
`228f2a8` (the 0.3.5 to 0.3.7 table).

**Measures.** Per pull request: findings; *judged valid*, the share of
findings that matched a true reference issue or that the judge rated valid
(ReviewBench's augmented precision); *reference issues found*, the share of
the true reference issues that some finding covered (grounded recall, pooled
over the pull requests); the same for the high and medium reference issues;
*inline decisions*, the F1 of AZPR's medium or high against the judge's level
on valid findings; cost at GPT-6.2 Sol's list price (US$2 per million input
tokens, 0.10 cached, 10 output with reasoning) from each run's token counts;
and the median time of a review. A difference is read as one when it is
larger than the falls allowed in the earlier ReviewBench comparisons (2.8
points of reference issues found, 2.0 of judged valid, 3.6 of high and medium
found, 5.8 of inline decisions: twice the variation of two runs of one setup
when their results are swapped pull request by pull request). The plan written
before the results gave 1.3 and 3.9 for the second and third; no reading below
changes with them.

| Per pull request | Findings | Judged valid | Reference issues found | High and medium found | Inline decisions (F1) | Cost | Time |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.4.6 | 34.1 | 93.2% | 51.5% | 60.6% | 75.4 | US$1.30 | 367 s |
| Two passes | 27.8 | 89.7% | 49.1% | 61.9% | 77.2 | US$0.76 | 293 s |
| Three passes | 31.1 | 93.2% | 51.2% | 63.7% | 76.2 | US$1.01 | 290 s |
| Four passes | 33.7 | 91.0% | 54.8% | 65.6% | 78.3 | US$1.36 | 338 s |

The differences to 0.4.6, each with its standard deviation when the two runs
are swapped pull request by pull request (2,000 swaps):

| Against 0.4.6 | Reference issues found | Judged valid | High and medium found | Inline decisions |
| :--- | ---: | ---: | ---: | ---: |
| Two passes | −2.4 (sd 2.3) | −3.5 (2.3) | +1.3 (1.8) | +1.9 (2.4) |
| Three passes | −0.3 (1.8) | 0.0 (0.9) | +3.1 (1.6) | +0.9 (2.9) |
| Four passes | +3.3 (1.6) | −2.2 (1.4) | +5.0 (2.2) | +2.9 (2.5) |

ReviewBench's own four measures, with F1 and F2 computed from them, pooled
over the 24 pull requests; the last column averages F1 per pull request, as
the leaderboard does. Grounded precision counts only the findings that matched
a reference entry, true or false; augmented recall adds each run's own valid
findings to its reference set, so ReviewBench advises against ranking by it.

| | Grounded precision | Grounded recall | F1 | F2 | Augmented precision | Augmented recall | F1 | F2 | Augmented F1 per PR |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.4.6 | 84.7 | 51.5 | 64.0 | 55.9 | 93.2 | 82.5 | 87.5 | 84.5 | 83.2 |
| Two passes | 81.5 | 49.1 | 61.3 | 53.4 | 89.7 | 78.0 | 83.4 | 80.1 | 81.2 |
| Three passes | 83.8 | 51.2 | 63.6 | 55.5 | 93.2 | 81.1 | 86.7 | 83.2 | 84.3 |
| Four passes | 81.0 | 54.8 | 65.3 | 58.6 | 91.0 | 83.0 | 86.8 | 84.4 | 84.5 |

What the runs show:

- **Two passes.** Reference issues found −2.4 and high and medium +1.3: the
  same as 0.4.6, at 58% of its cost and 80% of its time. Judged valid −3.5: a
  difference. All four runs reported one defect at the same 12 places
  (frontmatter that does not parse as YAML, in agent files that
  `scotthamilton77/agents-config#1` moves); the judge accepted the 12 findings
  of 0.4.6 and of three and four passes and rejected those of two passes.
  Decided as in the other runs, they would give two passes 91.5%. Beyond that
  case, the judge's verdicts at one place vary between runs: 44 of the 69
  findings of two passes it rejected lie where 0.4.6 had a finding it
  accepted, and 29 of 0.4.6's 56 where two passes had one.
- **Three passes.** Every difference within the allowed falls: the same as
  0.4.6, at 78% of its cost and 79% of its time.
- **Four passes.** Reference issues found +3.3 and high and medium +5.0, both
  beyond the allowed falls and about two standard deviations of the swap:
  more than 0.4.6, at 105% of its cost and 92% of its time. Judged valid
  −2.2: a difference.
- **More passes find more.** Reference issues found 49.1, 51.2 and 54.8%,
  high and medium 61.9, 63.7 and 65.6% with two, three and four passes. Each
  pass adds US$0.25 to 0.35 per pull request; the passes run side by side, so
  time grows little.
- **Severity.** The rating marks about 20% of 0.5.0's findings high (0.4.6:
  9.3%); of the valid ones, the judge rated 27% to 33% high (0.4.6: 47%). The
  inline decision, medium or high against low, agrees with the judge as well
  as before (F1 76.2 to 78.3 against 75.4), and fewer of the findings the
  judge rated medium or high carry AZPR's low (10.7 to 13.0% against 16.6%).
- **Two roles against one prompt.** 0.4.6's output without the verifier's own
  98 findings is what its two role prompts reported, merged and in the
  verifier's wording: 30.0 findings per pull request, 92.5% judged valid,
  49.7% of the reference issues and 60.6% of the high and medium ones, as
  much as two passes of the one prompt found (49.1% and 61.9%). The verifier's
  own findings covered 6 more reference issues (1.8 points), none of them high
  or medium.

**Cost of judging.** At the judge model's list price, from its session
records: US$38.71 for 0.4.6, and 28.03, 32.95 and 34.35 for two, three and
four passes, plus the matching step, which keeps no record (about US$1 to 2 a
run, from the account's balance). About 98% of the judge's prompt tokens were
read from its cache.

**Limits.**

- One run per configuration. The allowed falls come from an earlier setup
  scored by the local judge; no run-to-run variation of this judge with this
  model is known.
- The judge's verdicts on single findings vary between runs (above), so
  differences of a few points of judged valid are partly the judge's.
- 24 of the 25 test pull requests, one model at its default effort. The 0.4.6
  run was made two days before the 0.5.0 runs, with the same OpenCode,
  profile and stand-in.
- Times depend on four reviews running at once and on the provider's load.
- We ran the judging pipeline ourselves; this is not a leaderboard entry. The
  leaderboard runs on ReviewBench's full set of 219 pull requests, of which
  the test set is a sample of 25, so these numbers do not compare with its
  rows.

**Earlier releases.** 0.3.5, 0.3.6 and 0.3.7, releases of the earlier
pipeline with two reviewers and a verifier, were scored on ReviewBench's test set with its own judging
pipeline, which we ran ourselves, so those are no leaderboard results either.
The
[summary of the three](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#035-to-037-on-reviewbenchs-test-set-as-the-readme-summarized-them)
is in the validation history; the records are those of
[0.3.6's instruction changes](#defects-in-moved-code-and-unknown-intent-2026-11-09)
and of [0.3.7's severity changes](#severity-from-verified-harm-2026-11-11-and-12).

## One pipeline: passes instead of roles (2026-11-22 and 23)

0.5.0 replaces the two reviewer roles and the verifier with independent
passes of one reviewer prompt, a duplicate check across reviewer sessions and
a severity rating. These are the runs that decision rests on. They are
development measurements scored by our own judge: none is a leaderboard
result, and no benchmark's own judge scored any of them.

**Setup.** ReviewBench's test set, 24 of its 25 pull requests: one
(`simnaut/emdash#2`) was left out of every comparison after a single
configuration needed an hour for it. OpenCode 2.3.2 with an isolated profile
and a Git-backed stand-in for Azure DevOps that serves each PR's commits, as
in the earlier ReviewBench runs. Models: GPT-6 Luna, GPT-6.1 Terra and
GPT-6.2 Sol at their default reasoning effort unless a variant is named, and
Claude Sonnet 5.5 at medium effort through OpenCode's `claude-agent`
provider. The pipeline with a verifier ran as AZPR 0.4.6. The new one ran as
development builds of this change: one reviewer prompt (0.4.6's quick prompt
with the guidance paragraphs of the two roles), N passes per shard, a
duplicate check per file and no rating; later builds added a model per pass
and a rating that was only recorded. The release candidate's own run is under
[0.5.0 release candidate acceptance](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#050-release-candidate-acceptance-2026-11-23).

**Judge and measures.** The local judge of the earlier ReviewBench pages:
Claude Opus 5.5 subagents applying ReviewBench's matcher and classifier
rubric. *Reference recall* is the share of the reference issues that a run's
findings matched, *high and medium recall* the same for the reference issues
of those levels, and *judged valid* the share of a run's findings that
matched a reference issue or were rated valid against the code. GPT-6.2 Sol
files about 25 findings per PR, so its findings without a match were sampled
for classification (120 to 170 per run); its valid shares are estimates,
within about 6 points. Costs are list prices from the token records. Each
configuration ran once; single Terra passes differed by 0.4 to 0.8 points of
reference recall.

### What the verifier did

The same model in all three roles of 0.4.6's `/pr-review`:

| Model | Reviewers' candidates | Rejected by the verifier | Added by the verifier | Findings | Judged valid | Reference recall | Verifier's share of cost | Time per PR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| GPT-6.1 Terra | 280 | 0 | 5 | 174 | 90.2% | 29.5 | 30% | 94 s, 42 of them verifying |
| GPT-6.2 Sol | 1,185 | 3 | 98 | 819 | about 74% | 50.6 | 54% | 369 s, 151 of them verifying |

The two reviewers' findings without any verification, after a duplicate
check, were 170 findings at 90.0% and recall 29.2 for Terra, and 728 at about
73% and 48.6 for Sol. So a verifier of the reviewers' own strength rejected
almost nothing; what it contributed was its own additions (0.3 and 2.0 points
of recall), which no stage checked and which were reported as verified.

A verifier stronger than the reviewers did filter, where the reviewers were
weak. With GPT-6 Luna as both reviewers, a Terra verifier raised the valid
share from 59% to 89% and a Sol verifier from 62% to 88%, rejecting about 20
findings each, of which 83% to 90% were rightly rejected. With Terra as the
reviewers, whose findings were about 90% valid already, a Sol verifier
rejected 3 of them, two wrongly, and added 173 findings of its own: the valid
share fell from 89.5% to 86.5% and the review cost 2.3 times as much. The
same money spent on the stronger model as a reviewer bought more: one Terra
pass cost about US$0.06 per PR and reached a reference recall of 25, against
13.4 for Luna reviewers with a Terra verifier at US$0.05.

**What 0.5.0 gives up with the verifier:** those additions; the filter for
reviewers whose own findings often do not hold, for which the answer is now a
better reviewer model; and the verifier's rewrite of each finding. To size
the last one, 104 pairs of a reviewer's text and the verifier's version of
the same finding were judged blind (two versions in random order, against the
code): the verifier moved a finding to a correct place that its reviewer had
missed in 0 of 169 Terra findings and 6 of 721 Sol findings, and its wording
was the better one in about one Sol finding in eight and in no measurable
share of Terra's. The wording comparison rests on small samples: for Sol,
38 pairs stand for the 692 findings whose place had not moved or still
overlapped. No step was added for either.

### Passes of one prompt

| Configuration | Findings per PR | Judged valid | Reference recall | High and medium recall | Cost per PR | Time per PR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.4.6, Terra in three roles | 7.3 | 90.2% | 29.5 | 50.3 | US$0.15 | 94 s |
| Terra, two passes | 7.5 | 91.1% | 29.2 | 48.5 | US$0.13 | 73 s |
| Terra, four passes | 7.8 | about 89% | 30.6 | 52.7 | US$0.23 | 73 s |
| 0.4.6, Sol in three roles | 34.1 | about 74% | 50.6 | 59.9 | US$1.30 | 369 s |
| Sol, two passes | 27.7 | about 86% | 47.7 | 58.1 | US$0.72 | 257 s |
| Terra and Claude Sonnet 5.5, one pass each | 7.3 | 93.7% | 35.0 | 52.1 | US$0.22 | 58 s |
| Claude Sonnet 5.5, two passes | 5.1 | 91.9% | 28.6 | 41.9 | US$0.38 | 53 s |

- Two passes of the one prompt matched Terra's three roles within the
  variation between runs, at 87% of the cost and 78% of the time. With Sol
  the new pipeline reported fewer findings and a larger share of them was
  valid (about 3.7 invalid findings per PR against about 9), for 2.9 points
  less reference recall, 55% of the cost and 70% of the time.
- A single pass of the one prompt found slightly less than a single role
  reviewer (Terra 25.4 against 26.6; Sol 44.5 against 46.1) and, with Sol,
  far more of it was valid (about 85% against 76%): the prompt keeps the
  quick prompt's rule that a reviewer checks each finding against the source
  before filing it, which the role prompts left to the verifier.
- From seven single Terra passes, the union before the duplicate check
  reached 25.4, 28.8, 30.6 and 31.8 points of reference recall with one to
  four passes: the second pass adds about 13%, the third 6%, the fourth 4%.
  The valid share of what is reported fell slightly with more passes (about
  92%, 91% and 89% at one, two and four), because a later pass mostly adds
  findings that only it reports. Passes run side by side, so four took as
  long as two.
- Passes of two vendors' models found more than passes of one: Terra and
  Sonnet together reached 35.0, against 29.2 and 28.6 for two passes of
  either and 30.6 for four Terra passes, at 93.7% valid.
- Whether several passes reported a finding did not tell valid findings from
  invalid ones at two passes (92% against 89% for Terra), so nothing is
  dropped for being reported once, and the rating is not told.

Reasoning effort, one pass each: Luna at its default effort reasoned for
about 200 tokens per session and filed 1.5 findings per PR (reference recall
9.2); at `xhigh` it filed 6.5 (23.1) and took 405 seconds per PR instead
of 33. Terra's `medium` and `high` changed nothing measurable; its `xhigh`
(29.8, 102 s) was worth about a second pass.

### The duplicate check

In four pilot runs the duplicate check merged 1,064 findings. Of the 558
merged findings that matched a reference issue, 556 were merged into a
finding that matched the same issue; two reference issues were lost. It took
5% to 14% of a run's cost.

Reading the 47 merges whose two findings lay on lines that do not overlap
showed 41 that were one defect placed at different lines and 6 that were the
same kind of mistake at several places (three steps of one workflow file,
five `break` statements of one function), which AZPR treats as one finding
per place. The check was then replayed on the stored reviewer findings of
three runs with Terra and Sol (695 merge groups) with four variants of its
instructions:

| Variant | The two wrongly merged Terra findings | Groups unchanged | Findings left | Sound merges across lines kept (of 39) |
| --- | --- | ---: | ---: | ---: |
| 0.4.6's rule, run again | merged again | 99.3% | +0.2% | 37 |
| The rule rewritten around "one change fixes both" | apart | 96.5% | +3.2% | 31 |
| **0.4.6's rule plus one sentence** (released) | apart | 98.7% | +1.1% | 37 |
| Merging only findings on overlapping lines, enforced | apart | 91% (two runs) | +7% | 0 of 26 |

The released sentence is "The same kind of mistake made at several places,
each needing its own change, is several findings, however alike their texts
are." Feeding one PR's stored findings in two random orders gave identical
requests, so the check does not depend on which session finished first. In
the 1,064 merges no two findings of one reviewer session had been merged
with each other; the release refuses such a merge in the program, which on
these runs would have changed nothing. The replays ran on a build that also
split a file's findings into batches of 15; the release does not, since the
control showed no effect of it.

### The rating without the earlier level

117 findings of one mixed run (Terra and Sonnet, one pass each) that matched
a reference issue were rated again by three models that saw the finding's
text and not its level. The inline decision is whether a finding is high or
medium, and so gets an inline comment, or low:

| Level set by | Level equal to the reference | Inline decision (F1) | Reference high or medium issues labelled low |
| --- | ---: | ---: | ---: |
| The reviewers themselves | 63.2% | 87.0 | 12 of 89 |
| Terra | 68.4% | 89.4 | 9 of 89 |
| GPT-6.2 Sol | 61.5% | 90.1 | 7 of 89 |
| Claude Sonnet 5.5 | 65.8% | 87.9 | 13 of 89 |

The models scale severity differently: of the reference's high and medium
issues, Sonnet labelled about a third low in its own findings (10 of 28
here, 21 of 66 in two runs of its own), Terra 2.5% to 4.5% and Sol 7.5%. On
the 44 findings Sonnet wrote, its own blind rating raised the inline F1 from
75.0 to 82.4, Terra's to 84.0 and Sol's to 88.9; on the 73 Terra wrote
(91.5), Terra's rating changed no inline decision, and Sonnet's lowered it
to 90.2. Each rater changed 6 to 10 of the 117 inline decisions (Terra 5
right and 1 wrong, Sol 6 and 1, Sonnet 6 and 4), so this run alone is weak
evidence: Terra's 5 to 1 is within chance (sign test, p = 0.22). The rating
is on by default because three observations point the same way (this run,
Sonnet's second run, and 0.3.7's measurement that a verifier that did not see
the reviewer's level raised the inline F1 from 65.5 to 83.0), it cost
US$0.005 to 0.018 and 6 to 14 seconds per PR, and it did not harm the model
that rated well. A model that underrates lowers other models' findings too,
which is why the first entry of a list, or the named rater, matters.

### Limits

- One benchmark, 24 pull requests with about 14 reference issues each, which
  are larger and hold more issues than most pull requests. One run per
  configuration.
- Our judge, not ReviewBench's; the same judge and procedure for every row,
  so rows compare with each other and not with a leaderboard. The labels of
  the 47 merges across lines are our own reading.
- GPT models of three strengths and one Claude model. Nothing here was
  measured with Claude Opus, the model of the README's benchmark results.
- The pilot builds are not the release: their reviewer prompt was edited
  into the released `review.md`, the duplicate check was regrouped by side
  and file, and the rating was switched on. The acceptance section has one
  run of the release candidate.
- A session of a `claude-agent` model keeps a local process of about 215 MB
  until the OpenCode process ends (OpenCode 2.3.2). A Sonnet run with four
  PRs at a time exhausted the 8 GB of the test machine; the rest of the
  Sonnet runs used a new host process for every one to six PRs. (Correction of 2026-11-26: the process ends five minutes after the session's last turn, not when the host exits; on 2.3.2 deleting the session does not end it earlier. See [the comparison of the hosts](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#opencode-231-to-241-compared-with-230-2026-11-24-to-26).)

## Severity from verified harm (2026-11-11 and 12)

Severity decides where a finding appears: high and medium findings get an
inline comment, low findings only a line in the summary. In the
[0.3.6 measurement](#reviewbench-which-was-not-used-to-write-it), `/pr-deep`
with Claude Opus 5.5 labeled low 96 of the 190 findings that ReviewBench's
judge rated medium or high. 0.3.7 changes how the level is set and tightens a
few rules about what a finding states:

- A change that breaks something the base commit handled is at least medium,
  however rarely it is used, and documented steps that worked before the
  change and fail after it count as such a regression. An easy fix and an
  effect the reviewer could not confirm no longer lower a level.
- The verifier receives candidates without the reviewer's severity and sets
  the level from the harm and trigger it verified.
- An optional severity rating (`models.<mode>.rater`): after verification, a
  session without tools sets each confirmed finding's final level from the
  finding's text and the PR's title and description. It runs only where a
  rater is named.
- A finding states one defect, and a merge in verification keeps a defect that
  only the merged finding named. Before asking the author about intent, a
  reviewer looks for a statement of it; before answering, a reviewer makes the
  read that would settle a suspicion. NEEDS_INFO is for behavior the verifier
  could not establish, not for intent.

Every run below used the 25 pull requests of the public
[ReviewBench](https://github.com/review-bench/ReviewBench) test set, or the
subset named, behind the Azure DevOps fixture of the
[0.3.4 comparison](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#reviewer-instructions-compared-on-the-reviewbench-test-set),
in an isolated profile; nothing was published. What a run was to show, and its
thresholds, were written down before it started, and every configuration ran
once unless stated. ReviewBench's judge scored the Claude Opus 5.5 run, after
the comparisons of the next section had been made; its
[scores](#scored-by-reviewbenchs-judge-2026-11-12) follow them. The other runs
show whether reviews complete, how many findings they report and how the
findings are labeled.

### Claude Opus 5.5 with the release's instructions

`/pr-deep` with Claude Opus 5.5 at medium effort for all three roles, the
setup of the 0.3.6 measurement, ran with the runtime and instructions of the
release: `src/` is the same in the measured commit and in the release.
`models.deep.rater` named the same model, so one run gives every finding two
levels: the verifier's, which is the result when no rater is set, and the
rating's.

All 25 reviews were COMPLETE, with no failed or retried stage. Of 434
candidates the verifier confirmed 270, merged 154 into other findings,
rejected 7 and answered NEEDS_INFO for 3; of the 453 candidates of the 0.3.6
measurement it confirmed 291, merged 158, rejected 3 and answered NEEDS_INFO
for 1. In ReviewBench's format, which needs a line number, the run has 269
findings:

| Claude Opus 5.5, `/pr-deep` | Findings | High | Medium | Low | Inline comment |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.3.6 measurement | 283 | 19 | 83 | 181 | 36% |
| 0.3.7, the verifier's level (no rater) | 269 | 18 | 117 | 134 | 50% |
| 0.3.7, with the rating | 269 | 36 | 117 | 116 | 57% |

**Against the levels of ReviewBench's judge.** ReviewBench's pipeline and
Claude Sonnet 5 had judged every finding of the 0.3.6 measurement. Each
finding of the new run was paired with at most one finding of that run on the
same PR by the overlap of their wording (shared words over all words): in the
same file, on lines within five of each other, with an overlap of at least
12%; in the same file with at least 25%; or anywhere with at least 40%. The
most similar pairs were formed first. The pairing is ours and automatic, not
a judge's. 204 findings of the new run are paired with
a finding the judge had rated valid, and take its judged level (35 high, 118
medium and 51 low):

| On those 204 findings | Judged medium or high, labeled low | Inline decision: precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| 0.3.6 measurement | 67 of 153 (43.8%) | 98.9 | 56.2 | 71.7 |
| 0.3.7, the verifier's level | 45 of 153 (29.4%) | 95.6 | 70.6 | 81.2 |
| 0.3.7, with the rating | 39 of 153 (25.5%) | 93.4 | 74.5 | 82.9 |

Written down beforehand: the share labeled low was to fall by at least 8
points, and F1 was not to fall. The share fell by 14.4 points and F1 rose by
9.5.

**The rating.** Its 27 sessions made no tool call and needed no correction
turn; together they took 6.7 minutes, 3.2% of the run's session time. The
rating changed 46 of the 270 levels: 23 from low to medium, 18 from medium to
high and 5 from medium to low. Against the judged levels it added 1.7 points
of F1. The bar set beforehand for recommending a rater of the reviewers' own
model was 5 points, so the documentation recommends a rater only when it is
stronger than the reviewers' model.

**Documented steps.** Two findings of the kind the regression rule names were
medium in this run: a README whose manual installation steps the PR breaks,
and a Docker example whose `seed` command fails. The 0.3.6 measurement had
labeled the Docker example low.

### Scored by ReviewBench's judge (2026-11-12)

After the release candidate had passed its acceptance, ReviewBench's judging
pipeline (`scripts/eval/eval.ts` at its commit 228f2a8) scored the Claude Opus
5.5 run with Claude Sonnet 5, the model that judges its leaderboard, with the
settings of the
[0.3.6 measurement](#reviewbench-which-was-not-used-to-write-it): the same
golden set, matcher prompt and classifier prompt. We ran the pipeline
ourselves, once, so these are not leaderboard results. The four measures and
the largest falls allowed are those fixed for that measurement:

| Claude Opus 5.5, ReviewBench's judge | Findings | Reference recall | Judged valid | High and medium recall | Inline decision (F1) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.3.6 measurement | 283 | 39.5 | 96.5 | 55.3 | 65.5 |
| 0.3.7, the verifier's level (no rater) | 269 | 37.5 | 97.4 | 54.7 | 83.0 |
| 0.3.7, with the rating | 269 | 37.5 | 97.4 | 54.7 | 84.8 |
| Largest allowed fall | | 2.8 | 2.0 | 3.6 | 5.8 |

All four held. The run matched 132 of the 352 reference issues against 139,
and 93 of the 170 high and medium ones against 94. The judge rated 262 of the
269 findings valid; the seven others match reference issues that the reference
set itself lists as invalid. Of the 175 findings the judge rated medium or
high, 48 were labeled low (27.4%), against 96 of 190 (50.5%); the paired
comparison above, made before the judge ran, had put that share at 29.4% and
the F1 at 81.2. With the rating, 38 of the 175 were labeled low and F1 was 1.8
points higher, again below the 5 points set for recommending a rater of the
reviewers' own model. Scoring cost about US$16.

### GPT-6 Luna with the release's instructions

`/pr-review` with GPT-6 Luna for all three roles and no rater, the default,
ran twice on the 25 PRs: all 50 reviews were COMPLETE with no failed or
retried stage, and no rating session ran. The runs reported 67 findings (2
high, 51 medium and 14 low) and 57 (0, 47 and 10). Single runs of 0.3.6 and of
its measured instructions had reported 82 and 66. With `models.review.rater`
set to the same model, three PRs were COMPLETE; each of the three rating
sessions made one request and no tool call.

### GPT-6.1 Sol

- An earlier build of this change ran `/pr-deep` on the 25 PRs with GPT-6.1
  Sol for all three roles and as the rater: all COMPLETE, 333 findings (324
  in the 0.3.6 measurement). The verifier's levels were 41 high, 171 medium
  and 121 low (54, 134 and 136 in the 0.3.6 measurement) and the rating's 65,
  148 and 120; the two agreed on the inline decision for 318 of the 333
  findings. A model rating its own review changed little about which findings
  get a comment, which is why the rating is off unless a rater is named. That
  build still had the two verifier sentences listed under
  [measured and left out](#severity-changes-measured-and-left-out), and not
  yet the sentences about documented steps and NEEDS_INFO.
- Without those two verifier sentences, five of the PRs: all COMPLETE, 69
  findings.
- With the release's instructions, two of the PRs: both COMPLETE, 25
  findings. The finding about the README's installation steps was medium, and
  the verifier confirmed, as a question to the author, a candidate it had
  answered NEEDS_INFO in earlier runs of that PR.

### A stronger rater

On an experimental build of this change, GPT-6 Luna reviewed the 25 PRs, and
both Luna and GPT-6.1 Sol then rated its 78 findings. Luna's verifier had set
no finding high, 66 medium and 12 low. Luna's own rating gave 2, 59 and 17;
Sol's gave 11, 51 and 16 and differed from the verifier in 17 findings: 11
from medium to high, 5 from medium to low and 1 from low to medium. No judge
scored these levels.

### Severity changes measured and left out

- Two verifier sentences: one to reject a claim that the verifier's own check
  refutes, and one to reject a question about intent that the code, tests or
  documents already answer. With GPT-6.1 Sol the first had nothing to act on
  and the second was used on findings that were valid; with GPT-6 Luna both
  made the verifier file findings it had found support for under rejected.
- Running the rating by default on the verifier's model, for the reasons
  above; with GPT-6 Luna rating its own review, some regressions also went
  from medium to low.
- A reviewer sentence saying that minor issues and edge cases are findings
  too: it added findings without evidence that the additions were valid.

### Limits of the severity runs

- ReviewBench's judge scored only the Claude Opus 5.5 run, once. How much its
  scores vary between runs was not measured; the allowed falls are those of
  the 0.3.6 measurement, which come from two GPT-6.1 Sol runs scored by the
  local judge. Before that, a local judge (Claude Opus 5.5 subagents applying
  ReviewBench's rubric, as in the 0.3.6 record) had scored the same run
  against thresholds fixed in advance for recall and the share of valid
  findings, and they held. Its numbers are not recorded here: in the 0.3.6
  record the two judges differed by as much as the effect measured.
- The paired comparison covers the 204 of 269 findings that could be paired
  with a judged finding of the earlier run, uses the levels of that run's
  findings and depends on our pairing. Each configuration ran once, apart
  from the two GPT-6 Luna runs.
- GPT-6.1 Sol ran the release's instructions on two PRs only; its 25-PR run
  used an earlier build.
- In the Claude Opus 5.5 run, some findings still asked the author about an
  intent that a test, a document or the change description already states.
- `/pr-quick` follows the new reviewer rules too but was not run, and comment
  planning and publication were not exercised in these runs.

## Defects in moved code and unknown intent (2026-11-09)

Two changes to the shared reviewer instructions, released in 0.3.6, follow the
[Martian run](#martian-code-review-bench-2026-11-05-and-06): among the golden
comments that no run posted were defects in code the PR moved unchanged, which
the instructions left out as pre-existing, and findings rejected because the
behavior might be intended.

- Reviewers file a correctness or security defect on lines the PR adds or
  moves even when the base commit had the same code elsewhere, and say that
  the PR carries it over.
- Behavior that is wrong only if the author did not mean it, with nothing in
  the code, tests, documentation or PR text showing whether they did, is a low
  finding whose summary asks whether the author meant it and whose suggested
  fix asks them to confirm or document the intent.
- Neither identical base code nor a possible intention is a reason for the
  verifier to reject a finding.

The question in the summary was added after the measurements below, when a
review of the release candidate found that it could otherwise be lost from
the summary index; see the
[0.3.6 acceptance](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#036-release-candidate-acceptance-2026-11-10).

The runtime changes are in `src/prompts/common.md` and `src/prompts/final.md`
only. `npm run check` and the 424 offline tests passed, with the locked prompt hashes updated
for the functional, risk, verifier and duplicate-check roles in both checked
variants; the comment-plan prompts are unchanged. The four real-host fixtures
passed on OpenCode 2.2.4: fresh installation with 99 model and 180 Azure
DevOps requests and replacement with 83 and 150, as for 0.3.5; comment scale,
whose largest provider request grew from 36,027 to 37,119 characters with the
longer instructions; and background compaction.

The wording was written after reading three of those golden comments: two
defects in moved code and one finding rejected as possibly intended. Scores on
Martian's benchmark can therefore overstate the effect, so the changes were
also run on the [ReviewBench](https://github.com/review-bench/ReviewBench) test
set, which was not used to write them. Every configuration below ran once, and
the pass criteria were written down before the runs. Martian's benchmark was
scored by Claude Opus 5.5 with its own judging prompts (local scores, as in
[choosing models](#choosing-models-for-pr-deep)). On ReviewBench, the Claude
Opus 5.5 runs were scored with ReviewBench's own judging pipeline and the model
that judges its leaderboard, and every run was also scored by the local judge
of the
[0.3.4 comparison](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#reviewer-instructions-compared-on-the-reviewbench-test-set).

### Martian's benchmark, which the wording was written from

`/pr-deep` with Claude Opus 5.5 at medium effort for all three roles, the
recommended setup, on the 50 PRs (core golden comments, local judge):

| Instructions | Comments | Precision | Recall | F2 | High and Critical recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.3.5 | 323 | 28.1 | 65.2 | 51.6 | 72.7 |
| With the changes | 334 | 28.6 | 67.7 | 53.2 | 77.3 |

The 0.3.5 row is the run in [choosing models](#choosing-models-for-pr-deep).
F2 and precision were not to fall by more than 2.5 and 3 points, and comments
were not to grow by more than 15%; all three held. At least two of the three
golden comments the wording was written from were expected to be posted; one
was. The function that computes a new value and returns the old one, which
all twelve 0.3.5 runs had noted and none had filed, was filed and marked as
carried over. This run's reviewers did not mention the other two at all, so
the new rules never came into play for them. Nine findings asked the author to
confirm an intent; in those we checked, behavior changed without a stated
reason.

### ReviewBench, which was not used to write it

The harness is that of the
[0.3.4 comparison](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#reviewer-instructions-compared-on-the-reviewbench-test-set):
`/pr-deep` on the 25 PRs of the public test set behind a fixture of the Azure
DevOps API. Four measures were fixed in advance: recall of the reference
issues, the share of findings judged valid, recall of the high and medium
reference issues, and agreement with the judge on which findings deserve an
inline comment (F1). None was to fall by more than twice the variation between
two runs of the same instructions, found by swapping their results PR by PR;
that variation comes from two runs with GPT-6.1 Sol scored by the local judge.

With Claude Opus 5.5 at medium effort for all three roles, the setup measured
on Martian's benchmark, 0.3.5 and the version with the changes each ran once.
Their findings were scored with ReviewBench's judging pipeline
(`npm run judge` at its commit 228f2a8) and Claude Sonnet 5, the model that
judges its leaderboard. We ran the pipeline ourselves, so these are not
leaderboard results.

| Claude Opus 5.5, ReviewBench's judge | Findings | Reference recall | Judged valid | High and medium recall | Inline decision (F1) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.3.5 | 252 | 35.5 | 95.6 | 55.3 | 70.0 |
| With the changes | 283 | 39.5 | 96.5 | 55.3 | 65.5 |
| Largest allowed fall | | 2.8 | 2.0 | 3.6 | 5.8 |

All four measures held. The run with the changes matched 139 reference issues
against 125: 45 low ones against 31, while the high and medium ones stayed at
94 (21 high against 23). Inline decisions fell by 4.5 points: 96 of the 190
findings the judge rated medium or high were labeled low, against 74 of 164.
Eight of those 96 ask the author to confirm an intent, which the changes rate
low. The reviewers asked the author to confirm an intent in 14 findings,
against 2 in the 0.3.5 run, and the judge rated 13 of the 14 valid.

### ReviewBench scored by the local judge

The same runs, and a pair with GPT-6.1 Sol, the model of the earlier
ReviewBench comparisons, were also scored by the local judge: Claude Opus 5.5
subagents applying ReviewBench's matcher and classifier rubric.

| GPT-6.1 Sol, local judge | Findings | Reference recall | Judged valid | High and medium recall | Inline decision (F1) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.3.5 | 299 | 32.1 | 96.0 | 50.6 | 82.0 |
| With the changes | 324 | 32.7 | 96.3 | 51.2 | 82.2 |

| Claude Opus 5.5, local judge | Findings | Reference recall | Judged valid | High and medium recall | Inline decision (F1) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.3.5 | 252 | 40.1 | 96.0 | 58.8 | 74.7 |
| With the changes | 283 | 40.1 | 93.6 | 56.5 | 75.5 |

With GPT-6.1 Sol all four measures rose slightly, and the run used about as
many tokens as earlier runs with that model. With Claude Opus 5.5 three held,
but the share of findings judged valid fell by 2.4 points, more than the 2.0
allowed: 18 findings were invalid against 10. Five of those 18 report problems
that the 0.3.5 run also reported and the judge also rated invalid. Of the
other 13, two ask the author to confirm an intent that a doc comment or a
commit message in the PR already stated, and two report blank site titles, a
problem the 0.3.5 run also reported but the judge then rated valid. The rest
are of kinds both runs had: findings that match issues the reference set
itself lists as invalid, and others the judge rated invalid; the 0.3.5 run had
five such findings that this run did not. ReviewBench's judge rated those two
intent questions and the two blank-title findings valid.

The two judges moved in opposite directions on the share of valid findings
and on inline decisions: the difference between judges is as large as the
effect of the changes.

- 0.3.5's verifier rejected 9 findings, 6 of which the local judge rated
  valid, including two it rejected as an intended, documented fallback. With
  the changes the verifier rejected 3, none of them valid, and that run filed
  one of the two fallback problems, which matched a reference issue.
- Both Claude Opus 5.5 runs used about as many tokens.

### Limits

- One run per configuration. On Martian's benchmark one run's recall varies
  by about 3.7 points. The allowed falls on ReviewBench come from two runs
  with GPT-6.1 Sol scored by the local judge; how much Claude Opus 5.5, or
  ReviewBench's judge, varies between runs was not measured.
- On Martian's benchmark the scores are local; the dashboard's judge scored
  0.3.5, not the changes. On ReviewBench, the leaderboard's judge scored only
  the Claude Opus 5.5 runs. Its bundled model list did not include Claude
  Sonnet 5 yet, so a model setting was added as ReviewBench's documentation
  describes, with adaptive thinking, the only thinking mode Sonnet 5 accepts.
  The pipeline ran outside this repository, because the judge's agent library
  adds AGENTS.md files from its working directory's parents to the judge's
  instructions. Scoring both runs cost about US$35.
- ReviewBench's test set holds 36 high reference issues. The Sol run with the
  changes matched 16 of them, against 20 for 0.3.5 and 18 and 19 for two runs
  of earlier instructions. Of the five that 0.3.5 matched and it did not,
  three, covering two defects that span two files, were reported in the other
  file, which ReviewBench's per-file matching cannot count. One was noted only
  in a part of the finding that does not reach the comment, and one was not
  noticed, as in one of the earlier runs. It also matched one that 0.3.5 had
  missed.
- `/pr-quick` follows the new reviewer rules too but was not measured, and
  comment planning and publication were not exercised.

### A second initial-review round, measured and removed

A second round was built and measured with the changes: each shard was
reviewed again in a new session that saw the findings already filed on its
files and was asked only for defects they miss. On Martian's benchmark with
the setup above it raised recall from 67.7 to 74.1 and High and Critical
recall from 77.3 to 80.3, but precision fell from 28.6 to 23.4 and F2 from
53.2 to 51.6, comments grew by 38% and the tokens about doubled. Its criteria
asked for no fall in F2 and at most twice the tokens, so it was removed (see
the [roadmap](ROADMAP.md#a-second-initial-review-round)).

## Martian Code Review Bench (2026-11-05 and 06)

[Code Review Bench](https://github.com/withmartian/code-review-benchmark) is
Martian's open benchmark for AI code review. Its offline set holds 50 real pull
requests from cal.com, Discourse, Grafana, Keycloak and Sentry, each with
golden comments: the issues a reviewer should catch, each with a severity and
a category. Its [dashboard](https://codereview.withmartian.com) ranks tools by
F2, which weighs recall above precision, on the 158 core golden comments
(bugs, security, concurrency, data, API, performance, test gaps and
documentation defects; style and speculative remarks are left out).

AZPR is not on that dashboard. Its inclusion criteria count a tool's reviews on
public GitHub pull requests, and AZPR reviews Azure DevOps pull requests.
For tools that do not meet them, Martian invites running the public harness
and publishing the results, which is what this section records. We ran the
offline benchmark (repository commit e616e84 of 2026-08-30, the latest on
2026-11-06) with AZPR 0.3.5 from npm on OpenCode 2.2.4. AZPR's prompts and
code were not changed for it.

- **Review.** The benchmark's PRs are GitHub pull requests, so each was served
  at its base and head commits through a local implementation of the Azure
  DevOps REST calls AZPR makes; the review stages, prompts and models are the
  ones AZPR uses on Azure DevOps. Every PR ran `/pr-deep` with English output
  and eight sessions in parallel (the default is four, which changes only
  speed). The comments are AZPR's confirmed findings, the ones it would comment
  on, each as one inline comment with its summary, evidence and suggested fix;
  comment planning and publication were not run.
- **Scoring.** The benchmark's pipeline extracts the issues in a tool's
  comments, merges duplicates and has a judge model decide which issues match
  which golden comments. Every extracted issue that matches no golden comment
  counts against precision, whether or not it is a real problem.

### Choosing models for `/pr-deep`

The models matter more than any setting, so we compared model and
reasoning-effort combinations on all 50 PRs to choose what to recommend for
`/pr-deep`. Each combination ran once and was scored with the benchmark's
pipeline and prompts, judged by Claude Opus 5.5 instead of the dashboard's
judge (local scores). With 158 golden comments, one run's recall has a
sampling error of about 3.7 points, so differences of a point or two are not
meaningful.

| Models: functional / risk / verifier (reasoning effort) | Comments | Precision | Recall | F2 | High and Critical recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Claude Opus 5.5 ×3 (medium) | 323 | 28.1 | 65.2 | **51.6** | 72.7 |
| Claude Opus 5.5 ×3 (high) | 388 | 25.5 | 68.4 | 51.2 | 74.2 |
| Claude Opus 5.5 ×3 (high / high / extra high) | 381 | 25.9 | 66.5 | 50.6 | 69.7 |
| Claude Opus 5.5 ×3 (low) | 174 | 41.2 | 50.6 | 48.4 | 63.6 |
| Claude Opus 5.5 ×3 (extra high) | 483 | 22.0 | 69.0 | 48.4 | 75.8 |
| Claude Opus 5.5 / GPT-6 Astra / Claude Opus 5.5 (high) | 489 | 21.5 | 69.6 | 48.1 | 80.3 |
| Claude Opus 5.5 ×3 (extra high / extra high / high) | 473 | 21.3 | 69.0 | 47.7 | 75.8 |
| Claude Opus 5.5 / GPT-6 Astra / Claude Opus 5.5 (extra high / extra high / high) | 604 | 18.5 | 73.4 | 46.0 | 80.3 |
| Claude Opus 5.5 / Claude Opus 5.5 / GPT-6 Astra (extra high / extra high / high) | 470 | 21.0 | 63.9 | 45.4 | 72.7 |
| GPT-6.1 Sol ×3 (model default) | 334 | 24.9 | 52.5 | 43.0 | 62.1 |
| GPT-6 Astra / GPT-6 Astra / Claude Opus 5.5 (extra high / extra high / high) | 561 | 17.5 | 62.0 | 41.1 | 72.7 |
| GPT-6 Luna ×3 (model default), `/pr-review` | 91 | 46.8 | 27.8 | 30.3 | 42.4 |

The model IDs were `claude-agent/opus` (OpenCode's claude-agent provider with
Claude Code CLI 2.1.314, which ran Claude Opus 5.5), `openai/gpt-6-astra`,
`openai/gpt-6.1-sol` and `openai/gpt-6-luna`; the reasoning effort is the
model variant, such as `claude-agent/opus#medium`.

- Medium and high effort scored best, within each other's sampling error.
  Extra-high effort found about as much but also reported more marginal issues.
  Low effort posted about half as many comments as medium and found about a
  fifth fewer of the golden issues.
- The verifier's effort made no measurable difference in two comparisons. In
  these runs the verifier rejected only 1 to 5% of the findings and merged 30
  to 40% into others as duplicates, so precision is set mainly by the
  reviewers.
- GPT-6 Astra as the second reviewer found the most High and Critical golden
  issues (80.3%) but added more unmatched issues than matches; as the verifier,
  or as both reviewers, it scored below Claude alone.
- We recommend Claude Opus 5.5 at medium effort for all three deep roles: the
  best score and, apart from low effort, the shortest run. The 50 PRs took 35
  minutes, four at a time; the median PR took 153 seconds and the longest 301.

### Scored by the dashboard's judge

The recommended combination's comments were then scored with the benchmark's
pipeline and the dashboard's default judge, Claude Opus 4.5
(`claude-opus-4-5-20251101`, temperature 0 as the pipeline sets it), called
through Anthropic's OpenAI-compatible endpoint instead of the pipeline's
default, Martian's model router. No PR was reviewed again for this.

| | Precision | Recall | F2 | High and Critical recall | Issues per PR |
| --- | ---: | ---: | ---: | ---: | ---: |
| AZPR 0.3.5 `/pr-deep`, Claude Opus 5.5 (medium) | 30.0 | 67.7 | 54.1 | 74.2 | 7.6 |

On the dashboard's default view (core golden comments, the same judge), this
is the highest recall of its 21 tools (next: copilot-v2 66.5, cubic-v2 65.8),
the highest High and Critical recall, shared with qodo-extended-v2 and augment
(74.2), and the sixth F2: after qodo-extended-v2 (65.1), cubic-v2 (64.9),
augment (64.0), qodo-v2 (60.6) and copilot-v2 (58.0), and ahead of gemini-v2
(52.8), gitlab (52.7) and coderabbit (51.1). With the strict profile (bugs,
security, concurrency, data and API) recall is again the highest (68.3) and F2
tenth (52.7); with all categories recall is second (65.9) and F2 sixth (54.0).
Martian's published results also hold 28 tools and versions that the dashboard
does not show; three of them, cubic-dev and two qodo variants, have a higher
core recall (68.4 to 76.5) and F2 scores of 53.0 to 58.4.

The local judge had scored the same comments 51.6 (precision 28.1, recall
65.2). The two judges agreed on 101 of the 109 golden comments that either of
them matched, so the local scores above are likely slightly below what the
dashboard's judge would give.

### What the unmatched comments are

The golden comments average about three per PR. AZPR posted 6.5 comments per
PR, and every issue in them that matches no golden comment lowers precision.
To see what those issues are, we checked a random sample of 40 of the 264
unmatched issues (local judge), stratified by repository, against the code at
each PR's head:

| Verdict | Issues |
| --- | ---: |
| A defect the PR introduces or exposes, worth raising | 18 |
| Accurate, but of low value (naming, wording, a missing test with no known bug behind it) | 18 |
| Depends on the author's intent | 1 |
| Wrong or overstated | 3 |

Examples of the 18: a Webex token refresh that validates the reply of the PR's
new sync endpoint against the full provider schema, so the minimal reply that
endpoint is meant to return is rejected; a cancellation of a recurring booking
that deletes the series only through the organizer's credential, leaving the
copies the PR adds for other hosts; and an unsubscribe link that changes state
on GET, so reloading it lowers the notification level again. A reviewer
decides in the comment preview what to post.

### Golden comments that no combination matched

Across the twelve runs, 129 of the 158 core golden comments were matched at
least once (local judge). We read the code at the PR head for the other 29:

- 8 are contradicted by the code, for example an import of a class described
  as missing that the same PR defines, and orphaned rows that a cascading
  delete removes.
- 9 describe no practical effect, for example a nil request that an outer
  layer already rejects.
- 1 was raised in eight runs, but the local judge did not count it.
- Of the other 11, the reviewers of at least one run had noted 10 in the
  review report and explained why they did not file them. Most were defects in
  code that the PR moved unchanged from elsewhere, which AZPR's instructions
  leave out as pre-existing, or issues judged harmless or intended. Such notes
  appear in AZPR's report, not in the PR comments the benchmark reads.

### Limits

- One run per combination; the dashboard's judge scored one run of one
  combination.
- Comment planning and publication were not exercised: each confirmed finding
  counted as one inline comment, and the PRs were served by a local
  implementation of AZPR's Azure DevOps calls, not by Azure DevOps Services.
- With OpenCode 2.2.4's claude-agent provider, the Claude CLI process behind
  each finished private session (about 200 MB) stayed alive for minutes after
  the session was deleted. The low-effort run, which finishes PRs fastest, ran
  out of memory on the 8 GB test machine and was completed in chunks, each
  ending its OpenCode server to release the memory; its results were not
  affected.

## PAT scopes and `azure.patFile` (2026-10-21)

A new PAT for the test organization, organization-scoped with an expiry and only
**Code (Read)** and **Pull Request Threads (Read & write)**, replaced the earlier
token on OpenCode 2.0.32 with `e673889` installed.

- Reads: `/pr-check` was READY on PR #2 (PR metadata, changed files, HEAD and
  BASE reads, 164 threads), and `/pr-quick` with a comment preview was COMPLETE
  (PR, iterations, changes, commits, files and a folder listing). The repository
  archive that content search downloads answered HTTP 200 with a zip.
- Write: thread creation, the only Azure DevOps write AZPR makes, answered
  HTTP 200 on the same PR; the comment read back and was then deleted, which
  the same scope allows. `/pr-comment --publish` could not show the write on
  that PR: AZPR records each thread it created by marker and never sends that
  marker again, and the PR's earlier AZPR comments had been deleted by hand, so
  all four items stayed UNVERIFIED without a request.
- `azure.patFile`: with this revision installed, `settings.json` set `pat` to
  empty and `patFile` to the PAT file (mode 600). `/pr-check` was READY and
  showed "PAT from azure.patFile" without the path, `/pr-quick` with a preview
  was COMPLETE, and a scan of the configuration, state and OpenCode data
  directories found the PAT only in that file.
- An external review found that a FIFO named by `azure.patFile` made opening it
  wait for a writer, so loading hung (even process exit waited for the blocked
  thread). Opened without blocking, a FIFO is now refused in 5 ms under
  OpenCode's Bun 1.4.2 and 7 ms under Node 22, and `/pr-check` with the PAT
  file stayed READY on OpenCode 2.0.32.

## Known limitations

- **Tested environment.** The OpenCode CLI release that the README's
  [Compatibility](../README.md#compatibility) row names (V2 plugin API), on
  Ubuntu 22.04 under WSL2; each release's record names the one it was tested
  with. Another OpenCode release gets a note in the OpenCode row of
  `/pr-check` from the earliest supported one on, which the same row of the
  README names, and a WARNING before it. None of them is validated, apart
  from what a release's record says was run there: with 0.8.0, all fourteen
  host runs on 2.5.0, the earliest supported release
  ([its acceptance](#080-release-candidate-acceptance-2026-12-24)).
  OpenCode 1.x is not supported. Other operating systems are not validated
  yet.
- **Phone notifications, from OpenCode 2.4.2 on.** OpenCode's mobile app can
  be told of every top-level session's run that ends, and AZPR's private
  sessions are top-level sessions, so a paired phone at the default level
  (`all`) can get several notices for one review, and from OpenCode 2.4.3
  the notice of a run that ended carries the last 500 characters of that
  session's last answer, a reviewer's or a planner's. AZPR leaves the
  phone's settings alone: its server part has no access to them, and its
  terminal part, whose client could change them, does not; nor does it use
  the hook through which a server plugin can skip a notice (2.4.4 on). Read
  from OpenCode's source (`packages/core/src/push/`): a run that succeeded
  after a model step sends "Finished", one that failed sends "Failed", an
  interrupted one sends none, `attention` keeps only questions and
  permission requests, a level set for one session (on the phone or on the
  server) decides before the phone's default, and a pause of the server
  stops every notice. Not measured: through 2.4.4 OpenCode accepts only its
  own relays as a phone's address (2.4.4 also those a program embedding it
  names), and a relay of one's own, which 2.4.5 accepts, was not tried.
- **OpenCode's default model, from OpenCode 2.4.5.** A new session that
  names no model (`opencode run` without `-m`, an ACP or API client), and
  whose agent names none, gets the `model` of `opencode.json` where that
  model is enabled, and otherwise can get the model of the most recently
  updated top-level session that is not archived, in any project. AZPR
  creates each of its sessions with the model of its stage, so during a
  review, and afterwards through the session that keeps its report, that
  can be the model of one of AZPR's stages; the team guide says to set `model`
  to a model that is enabled. Read from OpenCode's source; not run.
- **Managed policies can hold a review, from OpenCode 2.4.4.** Where an
  organization manages OpenCode's policies, a managed
  `experimental.tool.auto` deny turns a call of a private session that
  AZPR's permission hook did not refuse into a question for a person, after
  the hook. That question is asked, but nobody watches a private session to
  answer it, so the review waits until someone answers it in that session or
  the stage's inactivity watchdog (`workflow.stageIdleSeconds`) stops the
  stage, and the new session it is tried in meets the same policy. Read from
  OpenCode's source; not run.
- **0.5.1 with real models.** No review with a real model ran on the 0.5.1
  candidate. Its review prompts are those of 0.5.0, but its private sessions
  no longer get the local instructions OpenCode collects, and what a real
  model does after the notice of a background command was not seen. The
  benchmark runs of 0.5.0 were made in directories without such instructions,
  which is the state of a review whose requests AZPR could tell apart; where
  it could not (the stage record counts those requests), the instructions go
  out as OpenCode collects them.
- **What a private session is told rests on OpenCode's interface.** Keeping
  local instructions out of private requests uses a field OpenCode marks as
  experimental (for `claude-agent` models, also the text that provider keeps
  in a request's options), and recognising a background command's notice uses
  the metadata OpenCode writes on it. Where a later OpenCode changes either,
  AZPR falls back: the system parts go out as OpenCode builds them (the stage
  record counts those requests), and such a notice fails the turn again, as
  before 0.5.1. With shell allowed, a notice is taken for the host's own by
  that metadata alone, once for each command the session started in the
  background; whoever can write to the session and sends such a notice before
  the host does is believed. The default, `shell: "deny"`, accepts none. This
  keeps OpenCode's collected instructions out of a review; it does not make a
  review the same in every directory: the environment names the directory,
  and a reviewer can read local files on purpose. For `claude-agent` models
  it is established for what OpenCode hands the Claude Code program, with a
  stand-in for that program. OpenCode turns that program's own instruction
  files off (`claude/query-options.ts`), and one session with the real one
  held none; what it adds instead is in [the team
  guide](ENTERPRISE.md#what-the-selected-model-receives).
- **With shell allowed, a command that ends after the session went idle.**
  A command that ends after the answer and before OpenCode's idle marker is
  still part of the turn: the model is told, and what it answers then is the
  turn's answer. One that ends after the marker wakes the session by itself;
  that session gets no model request and no tool, so the command's result is
  not looked at, and OpenCode leaves the session in a failed state, which is
  the state of the session that keeps the report when it was the last one. A
  request that nobody approves (`shell: "ask"`) stops the stage after
  `workflow.stageIdleSeconds`, in its retry too.
- **A shell request declined without a message fails its turn.** With
  `shell: "ask"` or `"inherit"`, a person can decline a shell request of one
  of AZPR's sessions (a reviewer's, say). Declined without a message
  (OpenCode's full-screen terminal UI and its desktop app give none in
  AZPR's sessions), OpenCode interrupts that step, and the turn ends there:
  AZPR takes no answer of it and does not try it in a new session (a
  reviewer's first turn fails its pass; after a correction or follow-up
  turn, the latest usable answer stands where there is one), and nothing
  OpenCode starts in that
  session afterwards is authorized. A decline with a message (`opencode
  mini` asks for one) is the command's result instead: the model receives
  the message and goes on.
- **An answer that reaches the model's output limit is not taken.** Since
  0.5.4 such a turn fails as `output-limit`, where nothing else decided how
  it ended (a compaction attempted in it, a person's interrupt, a later
  provider error, another failure of its execution: these decide as for any
  turn). Where a turn fails as
  `output-limit` and an earlier answer of that session is usable, that answer
  stands. Where none is, AZPR splits a reviewer shard of several files, a fix
  check or (since 0.10.0) a rating of several findings, and the halves run
  instead; one file or finding alone, a duplicate check or a planning page
  fails then, without a new session, and degrades as any of its failures
  does (the file stays unreviewed in that pass, findings are
  kept, levels kept, a planning page failed). Usually the answer was longer
  than the model allows; some providers end a response the same way when the
  prompt fills the model's context window. Where a reviewer's shard has
  several files, fewer files per shard (`workflow.shardFiles`) can shorten
  its answer and its prompt; a model that allows longer answers can help
  with the first cause, and one with a larger context window with the
  second.
- **A request that the provider rejects for its size, from OpenCode 2.4.6.**
  From 2.4.6 a request that the provider rejects for its size, and from 2.5.0
  also GitHub Copilot's 408 for a request it received too slowly, is an
  `overflow` for AZPR wherever OpenCode attempts a compaction for it, and
  AZPR tries no `overflow` again in a new session. Where such a rejection
  reached AZPR with its status before, this changes what follows (for a bare
  HTTP 413 nothing changes: it was an `overflow` by its status already). In
  short: no stage is given a new session for such a rejection any more, and
  a reviewer's shard of several files, like a fix check or a rating of several
  findings, is split, also where its session already had a usable answer.
  [The comparison](#a-limitation) says what changes for each stage and turn.
  Where a stage fails with such a rejection,
  its line of the receipt says `failure=overflow`, and its error says that
  OpenCode tried to compact the session and names no HTTP status; where a
  correction or follow-up turn fails with one and the answer before it stands,
  that line says `repair=failed:overflow` or `follow-up=failed:overflow`. Where
  OpenCode attempts no compaction (`compaction.auto: false`, say), what reaches
  AZPR decides as before.
  OpenCode's resend of the 408 on 2.4.5 and 2.4.6 and the split from 2.5.0
  were measured, for a shard of two files
  ([comparison](#opencode-251-compared-with-245-2026-12-12)); the rest is read
  from OpenCode's source and AZPR's rules. 0.6.1 changes none of AZPR's rules
  for it, so this stays.
- **A note that does not reach `claude-agent` models.** When a comment
  planning session has made twelve requests or read much, AZPR takes its
  tools away for the next request and adds a note to the request's system
  parts that tells it to finish the page or to return a checkpoint.
  OpenCode's Claude Code provider does not send what a plugin adds to those
  parts, so with such a model the planner loses its tools without being told
  why. This was so in 0.5.0; it was seen when 0.5.1 was written and is not
  changed by it.
- **Several OpenCode processes and one state directory.** Each process knows
  only its own running commands. One that saves a twenty-first review can
  remove the oldest saved review, with its private data, while another
  process is planning or posting that review's comments, and the sweep a
  process runs when it starts can remove the data of another process's run
  that has gone on for more than a day. The command that loses its data
  fails. This is so in every version; no check before a value is handed to a
  model would cure it.
- **A command sent as a prompt at startup.** AZPR stops one of its commands
  that reaches OpenCode as an ordinary prompt only where OpenCode has loaded
  the plugin (before a first setup too, but not while AZPR is switched off),
  and the terminal UI answers the refusal by trying again in new
  conversations, which stay empty (two to four in the fixture runs). How the
  desktop app and other clients show the refusal was not tried.
- **0.5.0 with real models.** The candidate's real-model runs reviewed public
  pull requests against a local stand-in for Azure DevOps (see
  [the record](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#050-release-candidate-acceptance-2026-11-23)); no 0.5.0 review
  has run against Azure DevOps Services or posted there. Its review quality
  rests on one benchmark,
  scored by our local judge.
- **OpenCode 2.3.0 with real models.** On 2.3.0, AZPR 0.4.1 has reviewed and
  previewed the 1-file and the 35-file test PR with gpt-6-luna, once each
  (see [the record](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#041-after-publication-live-reviews-and-session-cleanup-on-real-hosts-2026-11-16)).
  The 316-file PR, `/pr-quick`, `/pr-deep`, publication and other models have
  not run there, and the effect of sessions of their own on a provider's
  prompt cache is not measured: one run per case cannot separate it from the
  variation between runs.
- **The terminal panel.** It is part of OpenCode's terminal UI and was
  exercised on OpenCode 2.3.0, 2.3.2 and, since 0.5.1, 2.4.1 in its new and
  its classic design, inside tmux with fake services (see
  [the record](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#042-release-candidate-acceptance-2026-11-17) and
  [the comparison of the hosts](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#opencode-231-to-241-compared-with-230-2026-11-24-to-26)).
  On 2.4.1 no review with a real model has run with it; other terminal
  emulators and their mouse reporting are untested, and the desktop app does
  not load it. Through 0.6.1 the package carried its view compiled, which
  loaded on OpenCode 2.3.0 to 2.4.1; it now carries the view's JSX, which the
  host compiles (the table of dated host behaviour above has the row).
  Two things are as they were on 2.3.0: a panel that fills a narrow terminal
  shows bands of the Markdown's background, and the second line of a
  question's row is cut at the dialog's width. (Until 0.5.4, what was typed
  into the list that adjusts findings went to the host's fuzzy search; in a
  preview of twelve findings, `F-1` selected `F-11` on OpenCode 2.3.0 and
  2.4.1.)
- **A release the terminal UI makes up.** On OpenCode 2.4.0 and later a step,
  a session's row or `close` that was pressed and moved on, and whose release
  never arrived, gets a release at the next press anywhere. AZPR takes a
  release as a click only within a second of the pointer's last movement, so
  a second press within that second can still pick what was pressed, and a
  click whose release comes more than a second after a movement does nothing
  and must be made again, also on OpenCode 2.3.x, which makes no release up
  (the terminal part is not told the host's version there, and does not
  guess it). The second is measured between handling the two
  events, since an event carries no time of its own: where the terminal's
  input waited (the process was stopped or busy), a made-up release that is
  handled right after its movement is taken for a click. The questions that a
  step opens, and the foot of the list of adjustments, are the host's own
  lists, which act on a release alone. Whether and how often real terminals
  lose a release was not measured: every gesture here was injected in tmux.
- **The panel's scroll bar.** It answers the left button and the vertical
  wheel where they reach the panel; a dialog open over the panel takes them.
  A press on the track jumps there rather than paging, the thumb is drawn in
  half cells while the pointer moves in whole ones, and with the mouse turned
  off in OpenCode's TUI configuration (`mouse: false`) the bar only shows
  where the text is. Where a terminal loses the release of a press on the
  bar, OpenTUI keeps that press, and a later drag or release in the panel's
  text can move the text until a release reaches it; on OpenCode 2.3.x the
  next press made elsewhere can go to the bar as well, where it does nothing
  but give the panel the keyboard (press again). A press on a step, a
  session's row or `close` whose release was lost before the pointer moved
  stays pressed until the panel sees another press or release, so a release
  over it with nothing the panel sees in between is taken for a click. A
  drag that begins in the panel and is released over the conversation can
  be a release there: OpenCode covers the conversation only while the panel
  has the keyboard, which a press on a step, a session's row, `close` or the
  bar does not give it, and its answers to a permission request take a
  release alone, so such a drag let go on one can give that answer (read
  from OpenCode 2.4.2's source, where a drag from its own sidebar's scroll
  bar can do the same; not tried). Finish a drag inside the panel. Over a theme
  whose panel colour is partly transparent (none of OpenCode's own themes
  has one) the track, painted with that colour once more, is a shade off
  the panel. The bar ran on OpenCode 2.4.2 only; for 2.3.x, which draws it
  with OpenTUI 0.8, only that version's source was read.
- **Setup in the terminal UI.** The dialogs of `/pr-setup` exist in
  OpenCode's terminal UI only; the desktop app and other clients get the
  instructions and the options. They were exercised on OpenCode 2.3.0, 2.3.2
  and 2.4.1 inside
  tmux with fake services (see
  [the record](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#043-release-candidate-acceptance-2026-11-18)): pasting and
  typing in other terminal emulators are untested, Page Up and Page Down
  close the token dialog as they close OpenCode's own dialogs (nothing is
  saved then), and the dialogs have not
  been used against a live Azure DevOps organization, only the one request
  they make was. The check tells that Azure DevOps accepts the token for the
  organization and lets it read code; it cannot tell whether the token may
  write pull request threads or reach a particular repository, which
  `/pr-check` and the first publication show. A first setup is loaded at once
  in the project directory where it ran; a change to settings that are in
  use, and another project directory that the OpenCode service had already
  opened without settings, still need a restart of the OpenCode service. After a first setup, a client other than the terminal UI
  with AZPR's part may go on suggesting the review commands as "setup
  required" until it reconnects, because OpenCode 2.3.0 to the tested version announce
  that change of commands without a location; the commands themselves work. The token
  passes through the terminal UI's memory and its connection to the OpenCode
  server on its way to the token file.
- **Notices and the conversation's own model.** AZPR leaves its notices in
  the conversation's inbox without waking it, so a review costs the
  conversation's model nothing while the conversation is idle. When a person
  later prompts that same conversation, its model reads the notices that
  wait together with the prompt, in one request (until 0.4.2 each notice
  took a request of its own; see
  [0.4.3](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md#043-release-candidate-acceptance-2026-11-18)). The text of the
  notices still enters that conversation's context once; a conversation used
  only for AZPR's commands never sends it to a model. A notice that arrives
  while the conversation's model is working is handed to it during that
  work, or in one request right after it, without a prompt: OpenCode offers
  a plugin no notice that a session's model never reads.
  `progressNotices: false` leaves fewer notices.
- **Private sessions in the session list.** OpenCode lists AZPR's private
  sessions next to conversations, and AZPR does not archive them (OpenCode's
  plugin API cannot through 2.4.2, and can from 2.4.3).
  AZPR deletes all but the report session when a run ends; with debug enabled
  every session stays until its review is evicted. Their titles
  (`[AZPR <id>] …`) and `metadata.azpr` identify them. Since 0.5.5 a command
  that OpenCode's end interrupted is dealt with when AZPR loads again in that
  project folder on that machine, which needs something to open that folder
  (the terminal UI, another client); until then its sessions stay. A session
  that OpenCode created in the moment before the run's record named it stays
  in the list, and so do the sessions that an earlier version left behind at
  such an end. A state directory shared by several machines, by OpenCode
  profiles with other databases or across PID namespaces is not told apart,
  and a run's record that the machine had not written to disk when it lost
  its power is not there.
- **Where the summary stands on the Overview.** AZPR posts its summary last
  because the Azure DevOps web UI lists a pull request's newest thread
  first. Microsoft does not document that order: it rests on what the
  Overview showed on the maintainer's pull requests, before 0.5.9 and after
  a publication by its candidate on a test pull request, and on a
  third-party report. After a publication of the whole preview the summary
  stands on top, where each comment's create landed in the order it was
  sent: one whose create Azure DevOps completed only after the summary's
  (its sending timed out) stands above it. A comment that a later
  publication posts (one that failed and is sent again, one that automatic
  publication held for a person, one placed after the source moved) stands
  above a summary that is already on the pull request. A publication that
  stopped before its summary posts none; a later one that sends it sends it
  after the comments that are left. A thread someone replies to or changes
  may move, and the order in other clients was not looked at. A filter of
  the Overview (What's new, a comment status, a person) shows only the
  threads it selects; only the default filter was looked at. Pull requests
  commented on by an earlier version keep their order: AZPR changes no
  comment it posted.
- **Azure DevOps Services only.** Azure DevOps Server (on-premises) is not
  supported by the current URL handling.
- **File encoding and size.** Files are read as UTF-8, so text in another
  encoding, such as Big5 or Shift_JIS, reaches the reviewers with replacement
  characters. Binary files and files over 10 MB are reported but not shown,
  and content search covers a commit archive of at most
  `azure.archiveMegabytes` (100 MB by default).
- **Corporate proxies.** AZPR has run live through a company HTTP proxy with
  `azure.verifyTls: false`. Trusting an inspecting proxy's root CA with
  `azure.caFile` is verified with a test proxy only, and proxies that require
  NTLM or Kerberos authentication are not supported directly.
- **No review is independently verified.** Every mode reports what its
  reviewer sessions found and says so in its report and comments; a mode with
  more passes has more reviewers look, and none of them checks what another
  found.
- **Findings depend on the model.** Results vary between models and between
  runs of the same model, and so do severities: another run can label the same
  issue differently. On the 35-file test PR, gpt-6.1-sol found a defect
  whose evidence spans a test and unchanged code in another shard, which
  gpt-6-luna missed; `/pr-deep` runs the same review with stronger models. On
  the 50 PRs of Martian's benchmark, recall ranged from 27.8% to 73.4% across
  the [model combinations we compared](#choosing-models-for-pr-deep).
- **Claude through the claude-agent provider.** The Claude CLI process behind
  each private session (about 200 MB) stays for five minutes after the
  session's last turn; OpenCode 2.4.0 and later end it when AZPR deletes the
  session, earlier versions do not. Many reviews in quick succession can
  therefore hold several gigabytes, on 2.4.x with `debug.enabled` too, which
  keeps every session; restarting the OpenCode service releases them. Claude
  Code also keeps a transcript of each session under its own configuration
  directory, which AZPR does not remove.
