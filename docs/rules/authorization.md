# Authorization

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Private sessions](private-sessions.md) for what a private
session is told and when its turn is open; [Setup](setup.md) for the rows and
dialogs of `/pr-setup`.

**Authorization.**
- A read followed by a write can replace a name that a conversation was given
  in between, and no plugin can rule that out. Say this limit where the naming
  is described; never write "never replaced".
  The conditions: [The name of a
  conversation](../ARCHITECTURE.md#the-name-of-a-conversation).
- After the load that follows a first setup's save, require that the runtime
  read what the files hold and that they hold what was saved, and give way
  when anything else has written either since. A load that answers nothing
  (settings switched off meanwhile) is no load.
  The conditions: [A first setup is loaded at
  once](../ARCHITECTURE.md#a-first-setup-is-loaded-at-once).
- Loading AZPR writes the settings a valid file leaves out into it before the
  runtime reads the file, not after.
  The conditions: [Settings a version
  brings](../ARCHITECTURE.md#settings-a-version-brings).
- Allowed shell has real host authority; never call it a sandbox.
- A save of a review reads the review when it starts, not when it was asked
  for, so overlapping commands never leave an older choice on disk.

The conditions of the rules that this file leaves to their checks: [Commands,
notices and the
preflight](../ARCHITECTURE.md#commands-notices-and-the-preflight),
[Authorization and
isolation](../ARCHITECTURE.md#authorization-and-isolation), [The grant, and
the hooks that enforce
it](../ARCHITECTURE.md#the-grant-and-the-hooks-that-enforce-it), [A command
that arrives as text](../ARCHITECTURE.md#a-command-that-arrives-as-text),
[Settings of 0.4.x are
refused](../ARCHITECTURE.md#settings-of-04x-are-refused).
