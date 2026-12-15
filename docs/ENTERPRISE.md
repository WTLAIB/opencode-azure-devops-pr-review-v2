# Using AZPR with your team

AZPR runs inside your OpenCode process and reads Azure DevOps Services directly.
You choose the models in OpenCode; AZPR has no separate hosted review service or
MCP dependency. Start with the [quickstart](QUICKSTART.md), then use
this page to understand access, data flow and local retention before reviewing
your team's repositories.

The tested environment is **OpenCode V2 `@opencode/cli` at the release the
README's [Compatibility](../README.md#compatibility) row names, on Ubuntu
22.04**. Azure DevOps Server URLs are not supported. See
[current validation](VALIDATION.md) for the distinction between isolated tests
with fake services and runs against real Azure DevOps and model providers.

## Azure access and credentials

Configure an organization-scoped PAT, preferably alone in a file that only its
owner can read, named by `azure.patFile` in AZPR's settings (otherwise in
`azure.pat`), alongside `azure.organization`. `/pr-setup` shows the active
settings path: native packages use an external configuration file, while
source installations keep `plugins/azpr-v2/settings.json`. Neither a package
update nor removal deletes the native installation's external configuration.
The recommended scopes are:

| Scope | Used for |
| --- | --- |
| Code: Read (`vso.code`) | PR metadata, changes, commits, source files and repository archives. |
| Pull Request Threads: Read & write (`vso.threads_full`) | Reading discussions and creating review comments. |

These correspond to Microsoft's documented [source read](https://learn.microsoft.com/en-us/rest/api/azure/devops/git/items/get?view=azure-devops-rest-7.1#security)
and [thread creation](https://learn.microsoft.com/en-us/rest/api/azure/devops/git/pull-request-threads/create?view=azure-devops-rest-7.1#security)
scopes. A live check on 2026-10-21 confirmed that this combination covers
every read AZPR makes, including repository archives, and thread creation (see
[validation](VALIDATION.md#pat-scopes-and-azurepatfile-2026-10-21)).
The PAT owner also needs access to the project and repository. AZPR does not
need permission to push code or merge PRs.

In OpenCode's terminal UI, `/pr-setup` takes the PAT in a dialog whose field
shows only its length. The terminal UI hands it once to AZPR's server part
over its connection to the OpenCode server (the plugin's RPC), which asks
Azure DevOps whether the token works (one `GET` for at most one pull request
of the organization) and then writes it to the PAT file: created or replaced
in one step, mode `600`, in a directory only its owner can write to. A path
that exists is replaced only when it is a regular file of that user that is
empty or holds one token, so settings that name another file cannot make
setup overwrite it. The PAT
is not kept by the terminal UI and appears in no conversation, notice, log or
answer of that RPC. Where PATs are provisioned by other means, keep doing so:
`/pr-setup` with options takes only the path of an existing PAT file.

`/pr-check <PR URL>` makes read requests and checks configured models without
calling a model. A successful check confirms read access, not permission to
publish. Test publication separately on a suitable PR when you intend to post.

AZPR's REST client uses the PAT only for the configured organization's
`https://dev.azure.com/<organization>` endpoint, and refuses PR URLs for another
organization. Credentials are not included in AZPR's model payloads or
diagnostic settings. With `azure.patFile`, `settings.json` holds no secret:
AZPR opens the PAT file without following symbolic links and refuses it unless
it is a regular file owned by the OpenCode user with no group or other access,
and it reads the file at start and before each command, so a replaced PAT
needs a restart of the OpenCode service. The installer and `/pr-setup` create
`settings.json` with mode `600`, and source replacement preserves it. AZPR
itself writes to the file in two cases only: `/pr-setup` (its options or its
dialogs), and the first time
OpenCode loads a version that brings a setting the file leaves out, which is
then added at its default (the file is replaced atomically, with mode `600`).
A settings file of 0.4.x (`"version": 2`) is the exception: 0.5.0 leaves it
byte for byte and does not use it until someone confirms its update in
`/pr-setup`, which shows the change first (see
[upgrading from 0.4.x](INSTALLING.md#upgrading-from-04x)).
A settings file that configuration management owns can stay untouched: keep
it complete (the settings example names every setting), or make it a symbolic
link, which AZPR reads and never replaces; `/pr-check` then names the
settings it leaves out. Setup does not replace a symbolic link either, so
where such a file is still of 0.4.x, ship a version-3 file in its place; the
settings example shows the layout. Keep the file outside shared profiles and Git, and
restart the OpenCode service (`opencode service restart`) after changing it. A file only its owner can read protects the
PAT from other accounts, not from programs that run as the same user (an
agent's shell commands, for example), so keep the PAT's scopes minimal and its
lifetime short, and keep it out of repositories, shared settings profiles,
chat and environment variables that child processes inherit. Only a PAT is supported (in `azure.pat` or `azure.patFile`); there is
no Azure CLI, Entra token or environment-variable credential setting. See
[Azure DevOps access](AZURE_DEVOPS.md).

## What the selected model receives

The model connections use your existing OpenCode providers and authentication.
Use providers whose data handling fits the repositories you review; AZPR does
not control their retention or training policies.

| Route | Data involved |
| --- | --- |
| Azure DevOps → AZPR runtime | PR identity and description, changed-file inventory, commit messages, discussions, source files at exact commits, and a repository archive when content search needs one. |
| AZPR → selected models through OpenCode | PR context, assigned paths, commit messages for reviewers, supplementary text after the PR URL, tool results and findings. Planning also receives source excerpts and existing-discussion digests, including author names and comment excerpts. |
| AZPR runtime → Azure DevOps | Saved summary and inline comment text, including AI/model disclosure and anchors, only during publication you asked for: `/pr-comment --publish`, or automatic publication after a COMPLETE review when `afterReview` or the review command's `--publish` flag says so. |

Every model in a mode's list (`models.<mode>.reviewers`) is one review pass
over every changed file, so each of those providers receives the PR's source.
The first model of the list also receives the other passes' findings: it runs
the duplicate check, which may read the source again, and plans the comments.

The severity rating runs unless `models.<mode>.rater` is `false`, with the
first reviewer model or with the model `rater` names. It
receives only the reported findings' text and the PR title and description; it
has no tools, so it reads nothing else. A finding's text quotes the source it
is about.

Reviewers can follow definitions, callers and tests outside the changed files.
Content search downloads a repository archive into runtime memory, searches it
locally, and returns bounded matches to the model; it does not upload the zip as
a model attachment. Later tool reads can expose additional source. Source and
discussion text are not automatically scrubbed for secrets before being used
as model context.

AZPR's six repository tools are read-only and bound to the review's repository.
Private sessions also have native `read`, `glob` and `grep` for local files and
AZPR's private data. Keep sensitive unrelated files out of the active project.
With `permission.hook`, AZPR refuses native access outside that project except
to its own state directory. Without the hook, `/pr-check` shows **Project
boundary WARNING** while keeping reviews available; the host's permission
rules then decide which paths native tools can reach. A READY result does not
remove that warning.

Keep `shell: "deny"` (the default) unless reviewers need commands.
`shell: "ask"` requests approval; `"inherit"` follows host permissions. Allowed
shell has real host authority and is not a sandbox. Native edit/write tools,
web access, delegation and other MCP tools are excluded from private sessions.
See [authorization and isolation](ARCHITECTURE.md#authorization-and-isolation).

**Your local project's instructions are not sent along.** OpenCode adds to
every request of an ordinary session what it collects for the conversation's
directory: instruction files (`AGENTS.md`, `CLAUDE.md`, the ones a
configuration lists) and what MCP servers, references and skills say of
themselves. AZPR keeps these out of its private sessions, which get AZPR's own
instructions and OpenCode's date and environment (your own conversations are
not touched), and it also keeps from the
model the instruction files OpenCode loads when a reviewer's native `read`
reads a file beside one. With a `claude-agent` model this holds for what
OpenCode hands the Claude Code program: the date and the environment are
then Claude Code's own, and what that program reads from the
working directory by itself (it has instruction files of its own, such as
`CLAUDE.md`) is outside AZPR, and was not tried with the real program. A reviewer can
still read the instruction files of the PR's repository with AZPR's tools, at
the reviewed commit, and such a local file on purpose, like any other file of
the active project. This relies on a field of
OpenCode's plugin interface that OpenCode marks as experimental: where AZPR
cannot tell the parts of a request apart (another plugin rewrote them, or a
later OpenCode builds them another way), it sends those parts as it received
them, with whatever they hold of what OpenCode collected for the directory,
and the stage's
[debug record](DEBUGGING.md) says so (`placeInstructionsNotToldApart`). The
instruction files loaded beside a file are taken out of the request either
way, where they are as OpenCode builds them; one that another plugin changed
first goes out as that plugin left it. The same record counts such a request
only where the changed message still has the loaded file's ID; text that a
plugin moved into another message is not seen at all. AZPR does not police
other plugins: what another plugin's hook adds
to a request, takes from it or makes of a tool's result, before or after
AZPR's own hook, AZPR neither sees nor corrects. List AZPR first among the
plugins of your `opencode.json`: its hook then runs before those of the
plugins listed after it. It does not run before the hooks of a plugin that
OpenCode loads from a configuration directory's `plugin/` or `plugins/`
folder, which are loaded first, nor before any other plugin's where AZPR's
runtime starts late (after a first `/pr-setup` in a running OpenCode). So
install only plugins you trust with what a review reads.

**Experiments of OpenCode that reach these sessions.** Four opt-in
experiments of OpenCode concern AZPR's private sessions; all are off unless
you turn them on. With `codemode_agents`
(OpenCode 2.4.3 and later) and Code Mode on, the model of an ordinary
conversation can start a session with any agent that is not a primary one.
AZPR's private agents are primary ones, which OpenCode refuses there, and
AZPR would refuse such a session's requests and tool calls all the same,
since no command of AZPR's granted them. With `sqlite_fts`, sessions are indexed for
search and ordinary conversations get tools that search and read them, among
them the session that keeps a review's report (every session of a run while
`debug.enabled` is on). With `home_memory`, a daily maintenance session reads
recent conversations: through OpenCode 2.4.3 those under your home
directory, from 2.4.4 those of every directory, which can include what AZPR's
private sessions hold (a review's prompts, its reviewers' answers, the
session that keeps its report). With `env_secrets` (OpenCode 2.5.1 and
later), the secrets stored in OpenCode reach every shell command (below).
`full_codemode` concerned them through OpenCode 2.4.5, since only it let the
model of an ordinary conversation interrupt another session; from 2.4.6 that
needs no experiment (below). This is read from OpenCode's source, not
exercised.

**Interrupting a review's sessions.** OpenCode has a tool with which a model
interrupts another session. Through OpenCode 2.4.5 the model of an ordinary
conversation is offered it only with the experiment `full_codemode`; from
2.4.6 it is offered by default, through Code Mode's `execute`, or as a tool
of its own where `execute` is denied to that model. The tool asks no
permission for the session it stops, so only a permission rule that denies
the tool as a whole takes it away. It takes the ID of any session but the
caller's own and those above it, and stops that session's background jobs
and its child sessions too. A running review's private sessions are no
children of your conversation: interrupting the conversation does not reach
them, but its model can interrupt one whose ID it is given. That session's
turn then ends as interrupted and is not tried in a new session: a
reviewer's first turn fails its pass, and after a correction or follow-up
turn the latest usable answer stands, as for a person's interrupt. AZPR's
private roles cannot call the tool: it is on none of their tool lists, and
its call is refused where it is made. This is read from OpenCode's source,
not exercised.

**Environment secrets.** OpenCode's experiment `env_secrets` (OpenCode 2.5.1
and later) is off unless it is switched on by its name
(`experimental.env_secrets: true`, or `env_secrets` in `OPENCODE_FLAGS`; a
switch for all experiments leaves it off). With it, the secrets stored in
OpenCode for the project and the global ones (a project's secret in place of
a global one of the same name) go into the environment of every shell
command: also of a command that one of AZPR's private roles runs where the
`shell` setting lets it. Where OpenCode finds a secret's value, or one of
some encoded forms of it (none of fewer than six characters), in the text,
structured output, metadata or errors of a tool's result, AZPR's repository
tools included, it puts `[REDACTED:<NAME>]` in its place, so a reviewer can
be shown source in which a text equal to a secret is replaced, the secret's
name included. It does not look in media, in a tool's input, or in text that
reaches a model another way, as a PR's title and description do: this is
OpenCode's best effort, not confidentiality. OpenCode also tells the model
the secrets' names: AZPR leaves that list out of its private sessions'
requests where it can tell the parts of a request apart (see above), and
keeps OpenCode's updates of it from the model like every update. Private
roles are not offered OpenCode's `request_secret` tool, which asks a person
for a secret. AZPR does not read the secrets; a plugin in the same process
can. Do not store the PAT there: AZPR reads it only from its own settings
(`azure.pat`, or the file `azure.patFile` names). The database that
[going back to an earlier OpenCode](UPGRADING_OPENCODE.md#going-back) puts
aside can hold the stored secrets. This is read from
OpenCode's source, not exercised.

**Managed policies.** Where your organization manages OpenCode's policies,
they decide on the permission requests of OpenCode's own tools (a reviewer's
native read or search, say): a managed `tool.use` deny refuses such a
request, from OpenCode 2.4.4 before AZPR's permission hook is asked (through
2.4.3 the deny is a permission hook of its own, beside AZPR's). AZPR's own
repository tools (`azpr_read_file` and the others) ask for no permission, so
no managed policy stops them. From OpenCode 2.4.4 a managed
`experimental.tool.auto` deny also turns a request that AZPR's hook did not
refuse (a reviewer's read of the project, say) into a question for a person,
after the hook. AZPR's reviewers run unattended and wait for an approval only
there and for a shell request that the `shell` setting leaves to a person
(`"ask"`, or `"inherit"` where OpenCode's own rules ask): such a question
holds the review until someone answers it in the reviewer's session, or
until the stage's inactivity watchdog (`workflow.stageIdleSeconds`) stops the
stage as `idle`; the new session it is tried in once more meets the same
question. What the managed policies do is read from OpenCode's source, not
exercised.

A managed `plugin.use` policy decides whether OpenCode loads a plugin. From
OpenCode 2.5.0 it decides on what npm would install: a package of the npm
registry by its name, and a Git or URL source as npm records it, tag
included. An allow rule admits such a source only where it names it exactly
or is a bare `*`: a wildcard no longer admits a source with a scheme. A deny
rule also matches the entry as it is written. The last matching rule
decides, and without a matching rule the policy lets the plugin load. Through
OpenCode 2.4.6 the entry as written, less what follows its last `@` (a
registry version; AZPR's `github:` entry below holds no `@` and was matched
whole, tag included, while a source that holds one, such as
`git+ssh://git@…`, was cut there), was matched by wildcard. For AZPR's two
entries under `deny *`: the npm entry
(`opencode-azure-devops-pr-review@<version>`) is admitted by its name on
every release, by `allow opencode-azure-devops-pr-review` or
`allow opencode-*`; the Git entry
(`github:WTLAIB/opencode-azure-devops-pr-review-v2#v<version>`) is admitted
by `allow github:WTLAIB/*` through 2.4.6 and not from 2.5.0, and on every
release by a rule that names it exactly, tag included, which therefore has to
change with each upgrade of AZPR; a rule that names another tag or no tag
admits it on none; a rule on the npm package's name is the simpler one.
`deny opencode-azure-devops-pr-review` blocks the npm
entry and not the Git entry, and an allow rule followed by `deny *` admits
neither. An entry that the policy blocks is left out, so AZPR's commands are
not there through it. This was read from OpenCode's source, and each
release's rule, copied as written, was run on the two entries with the
parser that OpenCode 2.5.1 uses (`npm-package-arg` 13.0.2); no OpenCode was
started with a managed policy.

## Preview, cost and publication

Start in one OpenCode conversation with a small PR:

```text
/pr-check <PR URL>
/pr-quick <PR URL>
/pr-comment
```

Every mode runs the same review with the models listed for it: `/pr-quick`
usually one pass of a fast model, `/pr-review` the passes of
`models.review.reviewers` (two after a first setup), and `/pr-deep` the
stronger models, or the additional passes, of `models.deep.reviewers`. In
every mode findings are **reported, not verified**: each reviewer checks its
own findings against the source, the runtime checks only their form and
source, and no stage re-checks them. Inspect the coverage and limitations
as well as the findings. None of these commands
posts to Azure DevOps by default: a COMPLETE review is followed by a comment
preview, which uses a model and posts nothing. `afterReview` (per mode) or a
flag after the PR URL changes that to nothing (`none`, `--no-comment`) or to
publication (`publish`, `--publish`); see
[automatic comments](COMMENTING.md#automatic-comments-after-a-review).

**Cost follows the lists.** Each entry of a mode's list is one more reviewer
session per shard, and the duplicate checks, the rating and comment planning
run with the first entry (the rating with `rater`, where one is named).
Passes run side by side, so more passes mainly cost more. With OpenCode's
`claude-agent` provider, each session has a local `claude` process of about
200 MB that ends five minutes after the session's last turn; OpenCode 2.4.0
and later also end it when AZPR deletes the session. A service that runs many
passes over many shards with such models needs memory for the sessions that
run at once and for those of the last five minutes.

**Preview uses a model.** `/pr-comment` reads live discussions and plans the
comments; each new preview replans and can incur provider charges. One session
can contain several requests, and larger PRs, repairs, retries and overflow
splits add work. `workflow.parallelSessions` controls concurrency, not a token
or spending limit. There is no built-in monetary cap; `runTimeoutSeconds` is
`null` by default, and `/pr-stop <run-id>` cancels a run. See
[debugging](DEBUGGING.md#diagnosis-order) for provider-reported token usage.

After inspecting a preview, explicitly publish it. The command acts on the
conversation's current review, and its start notice and receipt name the
review and its PR; a review ID before the option names another one:

```text
/pr-comment --publish
/pr-comment <review-id> --publish
```

Teams that want comments without that step can set `afterReview` to `publish`
for a mode, or add `--publish` after the PR URL for one review. Automatic
publication posts under the PAT owner's identity without anyone reading the
text first. It holds back, item by item, a comment whose text would notify
people, load or run something when viewed, or hide text from readers: an
`@<…>` mention, an image, HTML that embeds content, runs a script or hides
text, or a `javascript:`, `vbscript:`, `data:` or `file://` link (script links
and mentions also when encoded with escapes or character references, and
script links also with a tab or line break inside, which a browser drops from
a URL). Literal code is skipped where its reading is certain,
except for mentions. Held items wait in the saved preview for a person; the
others, ordinary web links included, are posted. Every comment carries the
disclosure that its findings were checked by their reviewer and that no
separate verification ran; teams that want a person to read comments first
leave `afterReview` at `preview`.
Automatic publication posts nothing for a review without findings to comment
on, or when every finding is already discussed on the PR. `/pr-check` lists
the `afterReview` setting of each mode and who posts. An automatic preview
still uses a model.

The runtime posts the saved preview and skips existing comment markers. It
reads the PR's source commit first: where that is not the reviewed commit,
automatic publication posts nothing, and a publication a person starts posts
the summary and only the inline comments it can place on that commit (each
where the lines it quotes are unchanged). A comment it cannot place is left
out, `CHANGED`, also where its file is gone, binary or too large at either
commit; one whose file it could not read for another reason (a timeout, a
refused permission) is `FAILED`, and publishing again retries it. A completed or abandoned PR
takes comments like an active one; the receipt names that status. If no
preview is saved, `--publish` plans and publishes in the same command; run the
preview first when you want to inspect the text. Publication uses the PAT
owner's Azure identity. Models themselves have no Azure write tool. Repeating publication
recovers partial results; avoid publishing the same PR concurrently from
different OpenCode processes. See [commenting](COMMENTING.md).

## Local records and cleanup

AZPR stores reviews, previews, publication ledgers and observed source under
`${XDG_STATE_HOME:-~/.local/state}/opencode/azpr-v2/`, with owner-only permissions
on the files and directories it creates. A relative `XDG_STATE_HOME` is ignored
in favor of `~/.local/state`. If the normal state directory cannot be created,
AZPR falls back to `azpr-v2-state-<uid>` in the system temporary directory;
include that location when locating or removing records.
The newest **20 completed reviews** are retained across restarts. This is a
count limit, not an expiry period; a quiet installation can retain them
indefinitely. Unreferenced scratch data becomes eligible for cleanup after
24 hours. Fallback receipts have a separate limit of 50. Publication recovery
records under `attempts/` are separate; entries older than 90 days are ignored
when accessed and removed when that PR's record is next rewritten.

AZPR's private review sessions are sessions of their own, listed by OpenCode
next to a person's conversations and titled `[AZPR <id>] …`. With
`deletePrivateSessions: true` (default), AZPR requests deletion of a run's
sessions when the run ends, except the one that holds the review's report or
draft; a comment run keeps none. The kept session is deleted when its
completed review is evicted, or, for an unfinished review, within a separate
limit of 20 runs. Diagnostics or an unconfirmed cancellation retain all of a
run's sessions until then. Deletion depends on host support and is best
effort: a session whose deletion failed stays on record and is requested
again with the review. Setting this option to `false` keeps the sessions. Your own conversations are never
deleted by AZPR, and deleting local records does not delete provider records
or published Azure comments.

They are sessions of their own, not children of your conversation: OpenCode
2.3.0 and later hand every answer of a child session to its parent and let the
parent's model respond to it. OpenCode does not delete sessions by itself, so
AZPR removes them. A session whose deletion OpenCode refused stays a session
of its review and goes with it. A session that should be gone and is not
(OpenCode never answered its deletion, or refused it where no saved review
keeps the session) stays on record, takes none of the runtime's commands and
is tried again after every later run; one whose deletion AZPR 0.5.4 or earlier
asked for and never saw answered goes with its review instead. While debug is
enabled every session is kept until its review is evicted, so turn
`debug.enabled` off for everyday use if the list gets long.

From OpenCode 2.4.5 a new session that is given no model
(`opencode run` without `-m`, an ACP or API client), and whose agent names
none, takes the `model` of `opencode.json` where that model is enabled, and
otherwise can take the model of the most recently updated top-level session
that is not archived, in any project. AZPR gives each of its sessions the
model of its stage, so during a review, and afterwards through the session
that keeps its report, that can be the model of one of AZPR's stages. Set
`model` in `opencode.json` to a model that is enabled to keep that default
your own.

When OpenCode ends while a command runs (it is stopped, or the machine or the WSL
distribution restarts), the next time AZPR loads in that project folder on
that machine (in the same OpenCode workspace, where the command ran in one)
it deletes that command's sessions that no saved review or other
record keeps (while debugging it keeps on record those the command had not
already chosen to delete), and the receipt
`INTERRUPTED` goes where the command would have answered (or to the private
receipt file, where it cannot be delivered). Where a receipt of that command
arrived before it, that receipt stands; otherwise, where the receipt names a
saved review, `/pr-comment <id> --show` shows its saved preview or says how
to plan one, and where it names none, run the review or the check again if
you still need its result.
For a comment run, read the preview with `/pr-comment <id> --show` before you
publish again: comments posted before OpenCode ended stay on the PR, and
publishing skips those it finds there.

A conversation nobody named yet, which OpenCode lists as **New session**, is
named after the PR when its first check or review starts
(`AZPR: PR #123 (repository)`): an AZPR command never makes the conversation's
own model run, which is what names a conversation otherwise. A conversation
that has a name keeps it. OpenCode has no rename that applies only to an
unnamed conversation, so AZPR follows the renames OpenCode reports: a name
that you or OpenCode's model give in that very moment is written back where
AZPR's own may have replaced it. What that cannot rule out is said in
[the architecture](ARCHITECTURE.md#authorization-and-isolation).
In the terminal UI you need not look for these sessions in the list: the
[terminal panel](REVIEWING.md#terminal-panel) names those of the latest review and opens
the one you click.

With a `claude-agent` model there is one more local record, which AZPR does
not manage: Claude Code keeps a transcript of every session under its own
configuration directory (`~/.claude/projects/<working directory>/` by default;
OpenCode 2.4.0 and later can name another directory for that provider). It
holds what AZPR sent, source excerpts of the PR included, in files only the
user can read. Deleting the OpenCode session does not delete the transcript.
Claude Code's own cleanup removes it (after 30 days by default). Do not delete
the folder of a working directory to be rid of a review's transcripts sooner:
the same folder holds the transcripts of every Claude Code conversation in
that working directory, your own included. For code that must not stay that
long, delete only the transcript files you have identified as a review's, or
keep OpenCode's transcripts apart from your own from the start, in a
configuration directory that only that provider uses (its `configDir`
setting, OpenCode 2.4.0 and later); what lies there belongs to every OpenCode
conversation that uses the provider, not only to reviews.

The [terminal panel](REVIEWING.md#terminal-panel) runs in OpenCode's terminal
UI. It reads AZPR's notices and the report queued to a review session from the
OpenCode server that terminal UI is connected to, and keeps what it read in
memory only; it stores nothing. It sends nothing to a model or to Azure
DevOps, and reads neither AZPR's settings file nor the PAT: the one
setting meant for it, `terminalPanel`, reaches it as metadata of AZPR's
notices, and so does what a notice offers as a next step. The one thing it
sends is to that same OpenCode server: the command of a step a person picked
at the panel's foot (`/pr-comment`, or `/pr-stop` for a run under way), which
AZPR's server part takes like a typed command; posting comments or stopping a
run that way asks once more first. The [setup dialogs](SETTINGS.md#setup-in-the-terminal-ui) of the
same terminal part talk to AZPR's server part only: they read and write no
file, contact neither Azure DevOps nor a model, and store nothing. What they
are told of the settings never includes the PAT or a proxy's user name and
password.

Diagnostics are off by default (`debug.enabled: false`). When enabled, they
can include source, PR details, prompts, answers and secrets echoed in them.
The default location is `…/opencode/azpr-v2-debug/`, separate from review state;
`debug.directory` changes it and `debug.keepRuns` defaults to 20 (`0` keeps all).
Inspect and redact records before sharing them. See [debugging](DEBUGGING.md).
Uninstall archives the installed package, including its private settings, and
leaves review state in place. To remove local copies, stop OpenCode and handle
the installed settings/backups, state, diagnostics and OpenCode conversations
according to your team's retention needs.

## Company networks

Three kinds of connection leave your machine, and each is configured where it
is made; a fourth leaves only where a phone is paired with OpenCode (below).
Set up the first before `opencode plugin add`:

| Connection | Made by | Configure |
| --- | --- | --- |
| Package download for `opencode plugin add` | The `opencode` command in your terminal | `HTTPS_PROXY` (and `HTTP_PROXY`, `NO_PROXY`) in that terminal, or `https-proxy` in your user `~/.npmrc`. OpenCode does not read a project's `.npmrc` or, by default, npm's global configuration. |
| Package download when a changed `plugins` entry or a start finds a version that is not installed yet | The OpenCode background service | The service's environment, set with `opencode service set env` |
| Model providers | The OpenCode background service | The service's environment, as in OpenCode's [network guide](https://opencode.ai/v2/docs/network) |
| Azure DevOps | AZPR, inside the OpenCode service | `azure.proxy` and `azure.caFile` below; with an empty `azure.proxy`, the service environment's proxy variables apply |

- The `opencode` command reaches the background service over the loopback
  interface. OpenCode 2.3.0 adds `127.0.0.1,localhost,::1` to `NO_PROXY`
  itself, so a terminal proxy no longer catches that connection; keep your
  organization's existing exceptions in `NO_PROXY`.
- A variable set with `opencode service set env` applies when the service
  starts; setting one stops the running service, so start it again with
  `opencode service start`. Exports in a terminal do not change a service that
  is already running. Do not share the output of `opencode service get env`:
  it shows the values, including proxy credentials.
- For a company CA, OpenCode reads a PEM file named by `NODE_EXTRA_CA_CERTS`
  (in the terminal, and in the service environment); see OpenCode's
  [network guide](https://opencode.ai/v2/docs/network). `azure.caFile` applies
  only to AZPR's Azure DevOps requests and cannot fix a package-download
  certificate error.
- Keep TLS verification on. A failed package download leaves nothing changed
  when `opencode plugin add` makes it; when the service makes it, AZPR's
  commands disappear until the package is available and the service restarts
  (see [upgrading](INSTALLING.md#upgrading)).
- OpenCode 2.4.2 and later can notify a phone paired with OpenCode's mobile
  app, through OpenCode's own relay (2.4.4 also through relays that a program
  embedding OpenCode names; from 2.4.5 through any `https` relay a phone is
  registered with, with no credentials in its address).
  Only with a paired phone, the background service sends each notice there,
  sealed for that phone: the session's title and what the notice is about (a
  run that ended, a question, a permission request), for a question its text
  (AZPR's private sessions ask none), for a permission request what it asks
  for, such as a reviewer's shell command under `shell: "ask"`, and from
  OpenCode 2.4.3 for a run that ended the last 500 characters of the
  session's last answer, which for AZPR's sessions is a reviewer's or a
  planner's (the host leaves it out where the notice would be too large).
  AZPR's private sessions are top-level ones, so one review can send several
  such notices (a phone newly registered without settings gets them all).
  AZPR's `azure.proxy` and `azure.caFile` do not apply to it, and AZPR leaves
  the phone's settings alone: set the phone to notify only when attention is
  needed, or mute the `[AZPR …]` sessions there (see
  [phone notifications](VALIDATION.md#known-limitations)): a level set for
  one session, on the phone or on the server, decides before the phone's
  default, and a pause of the server stops every notice.

### Azure DevOps requests

The following settings affect **AZPR's Azure DevOps requests only**. Configure
model-provider connectivity separately in the OpenCode environment.

| Setting | Behavior |
| --- | --- |
| `azure.proxy` | Forward proxy URL; Basic proxy credentials may be percent-encoded in the URL. NTLM/Kerberos requires a separate local forwarder. |
| `azure.caFile` | Absolute path to PEM CA certificates, added to the built-in trusted roots. Use this for your organization's TLS inspection CA. |
| `azure.verifyTls` | Defaults to `true`. Disabling certificate verification exposes the PAT to intercepted connections and produces a `/pr-check` warning. |

Restart the OpenCode service after changing transport settings or the CA file. These
options depend on Bun's per-request transport support; an unsupported runtime
refuses to load them. If `azure.proxy` is empty, process-wide proxy environment
settings can still apply. A host listed in the service environment's `NO_PROXY`
bypasses `azure.proxy` too, because Bun applies `NO_PROXY` to an explicit proxy;
keep `dev.azure.com` out of it when Azure DevOps must go through the proxy. A TLS-inspecting proxy can see the PAT and source
traffic. See [proxies and TLS inspection](AZURE_DEVOPS.md#proxies-and-tls-inspection)
for setup and connection troubleshooting.
