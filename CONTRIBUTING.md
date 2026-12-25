# Contributing

Bug reports, focused fixes and documentation improvements are welcome. Start
with the [quickstart](docs/QUICKSTART.md), [architecture](docs/ARCHITECTURE.md)
and [roadmap](docs/ROADMAP.md). Public source and documentation use English.
Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md), which
also says where to report a conduct problem.

## Report a problem or suggest a change

Use the [issue forms](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/issues/new/choose).
Include the AZPR tag or commit, OpenCode version, operating system, command and
a small reproduction. For a review failure, the sanitized error and relevant
receipt stage are usually enough to start. Describe the PR's approximate file
and changed-line counts if its size matters. You do not need to share a company
repository or run a paid review again to file a report.

Issues are public. Never attach raw settings, PATs, provider credentials,
proxy URLs containing credentials, `.local/`, state directories or complete
diagnostics. Receipts and screenshots can also contain private organization,
repository and source details; inspect and redact excerpts before sharing.
See [debugging](docs/DEBUGGING.md) and [data handling](docs/ENTERPRISE.md).
Report suspected security vulnerabilities through [private reporting](SECURITY.md).

For a larger feature, describe the use case and proposed behavior in an issue
before investing in an implementation. A documentation fix or small bug fix
can go straight to a pull request.

## Work locally

Use Node.js 22.12 or later, POSIX `sh`, Python 3 and Git. The current host
acceptance target is the OpenCode V2 `@opencode/cli` release that `TESTED_HOST_VERSION` in
`src/host.mjs` names (the README's [Compatibility](README.md#compatibility) row shows it), on Ubuntu
22.04; other environments are not yet validated. The installed plugin has no npm
dependencies and is not built at installation. The checkout has one
development dependency, the compiler of the terminal panel's JSX, which
`npm ci` installs. From your checkout:

```sh
npm ci
npm run check
npm test
```

The terminal panel's view is `src/tui-view.jsx`, which OpenCode loads as it is
and compiles itself (see [architecture](docs/ARCHITECTURE.md#terminal-panel)):
nothing is built after changing it. `npm run check` parses it, and fails on a
name that a file reads but declares
nowhere, which `node --check` does not see: a test that calls a helper nobody
defined could otherwise pass where the code under test swallows the error. What the panel shows is worked out in `src/tui-model.mjs`,
what the steps at its foot do in `src/tui-actions.mjs` and what the setup dialogs ask in
`src/tui-setup.mjs`; all three import nothing and have ordinary unit tests. `tests/tui-view.test.mjs` compiles the
view in memory as the host does and loads it, with stand-ins for what the host provides, for the wiring that
draws nothing (which server part the dialogs talk to, when they open).

Read [AGENTS.md](AGENTS.md) for the design rules and change-specific checks,
and the file under `docs/rules/` of each area your change touches, which it lists.
Keep deterministic PR facts and Azure writes in the runtime; models supply
review judgment and comment text. Never present findings as verified: every
mode runs one pipeline in which a reviewer checks its own findings and no
stage verifies them afterwards, and reports, receipts and comments say so.
The review system prompts are locked by a hash test
(`tests/config.test.mjs`), so a change to them is deliberate: update the
hashes together with the validation notes. Add a focused regression test
when fixing behavior, and update the relevant documentation when it changes.

Changes to hooks, sessions, tools, Azure access or publication also need the
first ten host fixture runs below. Changes to package entry points,
first-run setup or the settings path need the `--native` smoke run; changes
to the terminal panel, or to the text of notices and receipts, which the
panel reads, the two `host-v2-tui-panel` runs; and changes to setup, the
terminal part or the settings path the two `host-v2-tui-setup` runs. Install the tested host into a disposable local directory
without changing your everyday OpenCode installation:

```sh
AZPR_HOST_VERSION=$(node --input-type=module -e "import('./src/host.mjs').then(m => process.stdout.write(m.TESTED_HOST_VERSION))") &&
  test -n "$AZPR_HOST_VERSION" &&
  npm install --prefix "$PWD/.local/contributor-host" --no-audit --no-fund "@opencode/cli@$AZPR_HOST_VERSION"
AZPR_TEST_HOST="$PWD/.local/contributor-host/node_modules/.bin/opencode"
node tests/host-v2-smoke.mjs "$AZPR_TEST_HOST"
node tests/host-v2-smoke.mjs "$AZPR_TEST_HOST" --replace
node tests/host-v2-smoke.mjs "$AZPR_TEST_HOST" --native
node tests/host-v2-comment-scale.mjs "$AZPR_TEST_HOST"
node tests/host-v2-background-compaction.mjs "$AZPR_TEST_HOST"
node tests/host-v2-decline.mjs "$AZPR_TEST_HOST"
node tests/host-v2-output-limit.mjs "$AZPR_TEST_HOST"
node tests/host-v2-restart.mjs "$AZPR_TEST_HOST"
node tests/host-v2-comment-scale.mjs "$AZPR_TEST_HOST" --cleanup
node tests/host-v2-background-compaction.mjs "$AZPR_TEST_HOST" --cleanup
node tests/host-v2-tui-panel.mjs "$AZPR_TEST_HOST"
node tests/host-v2-tui-panel.mjs "$AZPR_TEST_HOST" --native
node tests/host-v2-tui-setup.mjs "$AZPR_TEST_HOST"
node tests/host-v2-tui-setup.mjs "$AZPR_TEST_HOST" --native
```

The two `--cleanup` runs and the `opencode serve` scenario of
`host-v2-restart` have debug off. Debug keeps every private session, so only
these runs exercise the deletion of a run's sessions on the host. The
`host-v2-tui-panel` and `host-v2-tui-setup` runs start the real terminal UI
in a detached `tmux` session, read its screen and drive its keyboard and
mouse; they need `tmux` (3.2 or later), each once installed from source and
once as OpenCode's plugin manager installs the package. The setup runs start
without usable settings and set AZPR up through its dialogs.

The fixtures need `openssl` and use isolated configuration, a fake model
provider and fake Azure services. They do not need your PAT or provider account,
consume paid model quota, or post real comments. Their records stay under the
ignored `.local/` directory. Passing them establishes host integration, not
real-model review quality or live Azure acceptance.

Installer changes must preserve unrelated files and private settings, reject
conflicts, and cover rollback and archival uninstall. Keep the manual-copy
file list of `docs/INSTALLING.md` accurate. Never replace your personal configuration or
run live models or Azure publication as an incidental test; use a designated
test environment with explicit permission for those actions.

### What the host fixtures hold

The scale fixture checks [performance counters](docs/DEBUGGING.md#performance-counters)
against the review, including a shard that overflows.

The smoke and the scale fixture also hold the forms of the host that the
runtime tells things apart by: the sources of a request's instructions (a
configured instruction file reaches an ordinary conversation and no private
session), the message OpenCode leaves after a native read beside an
instruction file and what a request holds of it, the session's messages read
from inside a hook (the prompt is among them by the turn's first request,
with the nonce it was sent with, and no idle marker follows it while the
turn runs), the assistant message that OpenCode names to a tool for a call,
the error types of two used-up limits and the wait that one of them carries,
a prompt that is one of AZPR's commands,
the resource with which it asks for a file outside the project (the file's
directory, with `/*`: the smoke fixture has a reviewer refused AZPR's saved
reviews, the scale fixture a planner answered the data of its own run), and
the line length the native read returns; the decline fixture holds the
form of a step that a person ended by declining a shell request without a
message (the host's error on its message, the marker of a person's stop
after it, and a notice that waited then and starts no execution), and the
executions the host starts by itself after a turn for a notice that a
person's stop or a failure of the turn left waiting, and for one that came
after the run; the
output-limit fixture holds the finish the host records on a step whose
response reached the model's output limit, the error it records on the
marker of an execution it ended because its answers kept reaching the limit,
and the words with which it asks again after an answer with nothing to see;
the background-compaction fixture with `--cleanup` holds its error for a
session that does not exist;
the panel fixture holds what a forked conversation has of the notices (copies
with their texts and metadata, and IDs that end in a number, by which the
panel knows the last one), that the terminal loads the newest messages of a
conversation only while the server lists all of its notices, and what is
left of them, and which event says so, once a person has taken a prompt back;
the restart fixture holds what the managed service (`opencode serve
--service`) does at boot in a session whose execution a killed process left
under way (its restart message, and the failed marker of the request AZPR
refused), and runs the host both as that service and as `opencode serve`.
When one of these steps fails
on another OpenCode, read that version's source before changing the step.

Two kinds of fallback are behind them. Where the parts of a request cannot
be told apart, or a message is not what the host builds of its own, the
runtime leaves them as they are, which such a step is there to notice. Where
the session's messages cannot be read, or do not say that a request is its
turn's, the runtime refuses the request, and a review fails instead of going
on unchecked.

One refused request fails at most the turn it belongs to. What becomes of the
stage and its review then is in the rules on turns
([private sessions](docs/rules/private-sessions.md)) and on keeping useful
work ([AGENTS.md](AGENTS.md)): a pass can run again in a new session and its
review be COMPLETE. The last sentence above is about a host whose form makes
the runtime refuse every request.

## Open a pull request

Keep the change focused. Explain the problem, resulting behavior and checks
run; name anything you could not verify. A short title such as
`fix: preserve comment recovery after restart` is useful, but no special commit
format is required. Do not include generated private records or credentials.

CI runs `npm run check`, `npm test` and each host fixture run above, in jobs
side by side. The check that `main` requires, `Ubuntu 22.04 / Node 22`, is
the last job of a pull request's run, and passes only where every one of them
passed.

For host compatibility or live acceptance evidence, record exact versions,
environment and limitations in [current validation](docs/VALIDATION.md). Superseded
results are never rewritten; [validation history](docs/VALIDATION_HISTORY.md) links them.
Keep fake-service and live results distinct. Documentation-only changes need
link and example checks; they do not require live reviews or publication.
