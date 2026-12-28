# Terminal panel

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Authorization](authorization.md) and [Persistence and
privacy](persistence.md) for which review is a conversation's current one;
[Publication](publication.md) for what the steps of a preview do; [Reviews
made with `--since`](since.md) for the review that the step of the next round
starts; [Setup](setup.md) for the setup dialogs, which run in the same
terminal part.

**The terminal panel reads; it sends only the command a person picks.**
- Add a step to the panel only for a command that a receipt or a STARTED notice
  names.
- The scroll bar has no arrows: OpenTUI repeats an arrow until a release
  reaches it.
- Add another slash command beside `/pr-panel` only for what neither a setting
  nor OpenCode's own UI (its session list, say) already does.

The conditions of the rules that this file leaves to their checks: [What can be
done next](../ARCHITECTURE.md#what-can-be-done-next), [Terminal panel, "A run
with nothing to show"](../ARCHITECTURE.md#terminal-panel).
