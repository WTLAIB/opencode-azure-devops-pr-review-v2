# Contributing

Start with the [quickstart](docs/QUICKSTART.md),
[architecture](docs/ARCHITECTURE.md) and [roadmap](docs/ROADMAP.md). Public
source and documentation use English. Everyone taking part follows the
[code of conduct](CODE_OF_CONDUCT.md), which also says where to report a
conduct problem.

## Report a problem or suggest a change

Use the [issue forms](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/issues/new/choose).

Never attach raw settings, PATs, provider credentials, proxy URLs containing
credentials, `.local/`, state directories or complete diagnostics. Receipts and
screenshots can also contain private organization, repository and source
details; inspect and redact excerpts before sharing. See
[debugging](docs/DEBUGGING.md) and [data handling](docs/ENTERPRISE.md). Report
suspected security vulnerabilities through [private reporting](SECURITY.md).

For a larger feature, describe the use case and proposed behavior in an issue
before investing in an implementation. A documentation fix or small bug fix
can go straight to a pull request.

## Work locally

From your checkout:

```sh
npm ci
npm run check
npm test
```

Read [AGENTS.md](AGENTS.md) for the design rules and change-specific checks,
and the file under `docs/rules/` of each area your change touches, which it
lists. Add a focused regression test when fixing behavior, and update the
relevant documentation when it changes.

Changes to hooks, sessions, tools, Azure access or publication also need the
`host-v2-smoke` run, fresh and with `--replace`, and the
`host-v2-comment-scale`, `host-v2-background-compaction`, `host-v2-decline`,
`host-v2-output-limit` and `host-v2-restart` runs below, the scale and the
background-compaction fixture also with `--cleanup`. Changes to package entry
points, first-run setup or the settings path need the `--native` smoke run;
changes to the terminal panel, or to the text of notices and receipts, which
the panel reads, the two `host-v2-tui-panel` runs; and changes to setup, the
terminal part or the settings path the two `host-v2-tui-setup` runs; these
four drive the real terminal UI in `tmux`, 3.2 or later. Install the tested
host into a disposable local directory without changing your everyday
OpenCode installation:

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

The fixtures use isolated configuration, a fake model provider and fake Azure
services. They do not need your PAT or provider account, consume paid model
quota, or post real comments.

Never replace your personal configuration or run live models or Azure
publication as an incidental test; use a designated test environment with
explicit permission for those actions.

### What the host fixtures hold

The smoke and the scale fixture hold the forms of the host that the
runtime tells things apart by: the sources of a request's instructions (a
configured instruction file reaches an ordinary conversation and no private
session), the message OpenCode leaves after a native read beside an
instruction file and what a request holds of it, the session's messages read
from inside a hook (the prompt is among them by the turn's first request,
with the nonce it was sent with, and no idle marker follows it while the
turn runs), the assistant message that OpenCode names to a tool for a call,
the error types of two used-up limits and the wait that one of them carries,
a prompt that is one of AZPR's commands,
that it asks before a session reads a file outside the project (the smoke
fixture has a reviewer refused AZPR's saved reviews, the scale fixture a
planner answered the data of its own run), and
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

## Open a pull request

Keep the change focused. No special commit format is required. Do not include
generated private records or credentials.

Keep fake-service and live results distinct. Documentation-only changes need
example checks; they do not require live reviews or publication.
