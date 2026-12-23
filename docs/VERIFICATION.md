# Local verification and shell access

Private reviewers read the remote PR through AZPR's REST-backed tools. The current OpenCode project
does not need a checkout or Git history, and reviews never clone or fetch.

This page is about commands a reviewer may run on your machine to check
something. It is not about verifying findings: no stage of a review verifies a
finding after its reviewer, with or without shell (see
[how reviews work](REVIEWING.md#how-reviews-work)).

## The `shell` setting

| Value | Behavior |
| --- | --- |
| `deny` (default) | Shell is removed from private reviewers' tool lists and refused if called, regardless of later host rules (enforced through the `permission` hook). Reviewers still read, glob and grep the current project. |
| `ask` | Shell is offered; every command needs your approval in OpenCode. A background review waits while an approval is pending, up to `workflow.stageIdleSeconds` (the stage is then stopped as inactive, `failure=idle`, and retried). |
| `inherit` | Host permission rules decide, as for any agent. |

Two roles have no shell whatever this setting is. The severity rating reads
only the finding text in its input and has no tools at all. The check of
earlier findings (`--since`) reads the PR's source with AZPR's tools and runs
nothing.

The default protects you from prompt injection: reviewers read untrusted PR
content, and an injected instruction must not be able to run commands on your
machine.

Private reviewers run unattended, so AZPR lets no other request wait for an
approval: anything the host would ask about (for example a native read, glob
or grep outside the local project, which is what a PR repository path like
`/src/app.ts` looks like to OpenCode) is refused at once with an explanation.
Where your organization manages OpenCode's policies, the host can still ask
after AZPR has decided (see the
[team guide](ENTERPRISE.md#what-the-selected-model-receives)).
Reviewers read the PR repository only through AZPR's tools.

When shell is allowed, reviewers may run focused checks — existing tests, a
small reproduction, static analysis — in a fresh temporary directory with files
copied from AZPR tool reads at the exact commit. Commands run with real host
authority; this is not a filesystem, process or network sandbox. Native edit,
write and patch tools stay denied, but those denials do not stop an approved
shell command from writing files. A command that runs longer than
`workflow.stageIdleSeconds` counts as inactivity and stops its stage; raise the
setting (or set `0`) if reviewers need longer checks.

Execution is optional. Failed tests, missing dependencies or unavailable
execution are observations in the report, not a gate on a source-supported
finding.

## Cancellation

`/pr-stop`, a configured `runTimeoutSeconds` and plugin unload revoke grants and
ask OpenCode to interrupt and settle the sessions; the stage inactivity watchdog
does the same for one stalled stage. They do not roll back command side effects
or terminate detached background processes.
