# Setup

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Authorization](authorization.md) (when settings are read and
completed; settings of 0.4.x); in AGENTS.md, the rules on the PAT and the
shared queue.

**Setup has one writer; its dialogs only ask.**
- Give a setting people change a row (`ROWS` in `setup.mjs`); leave the rest to
  the settings file.
- Never use the host's confirm dialog for a dangerous value: its default is to
  confirm.

The conditions of the rules that this file leaves to their checks: [The server
part knows the
settings](../ARCHITECTURE.md#the-server-part-knows-the-settings),
[A first setup is loaded at
once](../ARCHITECTURE.md#a-first-setup-is-loaded-at-once), [Settings of 0.4.x
are refused](../ARCHITECTURE.md#settings-of-04x-are-refused).
