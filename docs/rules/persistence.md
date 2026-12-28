# Persistence and privacy

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Authorization](authorization.md) for a save of a review, which
reads the review when it starts.

**Persistence and privacy.**
- Between a put and the end of its run a value is what the put made it, and
  is not looked at again when a reference is handed on within the run (the
  retry of a stage, the continuation of a planning page), nor put again
  where the run puts the same value once more (`putOnce`, for a run's
  payloads and for what its sessions' tools returned).
- Choose the sessions to delete the moment a run ends, before any await and
  before a record names them: from then on a command typed in one is refused.
  A comment run and an unfinished review do so too, and a recovery closes the
  sessions it puts on its records before it writes them.
- Never delete a session a command needs: the one it answers in, until its
  last notice is out (the receipt, for a command that starts a run).
- Never evict a review, or an unfinished run's record of kept sessions, before
  the command working on it has ended: its run, a comment run's last steps,
  and after a review its cleanup, its receipt and the start of the comment
  step it hands on. That holds for the commands of one process: processes that
  share a state directory know nothing of each other's reviews, and the
  eviction of one can remove a review that another still holds.
  The conditions: [A run's sessions, and their
  deletion](../ARCHITECTURE.md#a-runs-sessions-and-their-deletion).
- The record of a run whose command failed unexpectedly stays, marked as
  ended, where the run had created a session. Where a session was prompted
  while no write named it, the receipt says so, also where the record could
  not be made because the plugin serves no location.
  The conditions: [The record of a run](../ARCHITECTURE.md#the-record-of-a-run).
- Where the identity of a run's process cannot be read (its pid is taken, its
  start time cannot be read), the record waits: taken for a process that
  ended, a run under way would lose its sessions to the next load.
  The conditions: [A run whose process
  ended](../ARCHITECTURE.md#a-run-whose-process-ended).
- A receipt names each change of its run to a review that no save of the whole
  review carried. A save carries a change only where it started after the
  change, whichever command made it (`unsavedOf` in `runtime.mjs`).
- Follow the [performance counter rules](../DEBUGGING.md#performance-counters)
  for observations, local writes, cleanup and retention.

The conditions of the rules that this file leaves to their checks: [The state
directory](../ARCHITECTURE.md#the-state-directory).
