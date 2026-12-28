# Publication

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Reviews made with `--since`](since.md) for the limits of telling
whose comment a thread holds.

**Publication is idempotent.**
- The PR's head is read once for a publication. Stated limits: a push after
  that read, and a thread that Azure DevOps puts on another iteration than the
  one of the head it was sent for (no iteration context is sent).
- The order in which the comments are sent is the sending's alone: the plan,
  its ordinals and markers, the preview and each item's request stay as
  planned.
- The checks of automatic publication are deterministic and prefer a false
  alarm; never relax them to model judgment.

The conditions of the rules that this file leaves to their checks:
[Comments](../ARCHITECTURE.md#comments) and
[Publication](../COMMENTING.md#publication).
