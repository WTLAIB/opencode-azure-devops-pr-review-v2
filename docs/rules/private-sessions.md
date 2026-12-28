# Private sessions

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Authorization](authorization.md) for the shell a private role
may be allowed.

**A private session is told what AZPR tells it, and runs only for AZPR's prompt.**
- What the host collects for the place a conversation is in stays out of a
  private session's requests. Claim no more than that: the environment still
  names the directory, and a reviewer can read local files on purpose. For
  OpenCode's Claude Code provider it is a rule for what OpenCode hands the
  Claude Code program, and no more is claimed: what that program adds by
  itself is in [the team
  guide](../ENTERPRISE.md#what-the-selected-model-receives).
  The conditions: [What a private session is not
  told](../ARCHITECTURE.md#what-a-private-session-is-not-told).
- What the hook takes out of a request as OpenCode builds it must be exactly
  what `requestReview` takes for no one else's input, or a message that
  someone posted reaches the model and its answer is accepted. What is not
  plain data is not the host's: never add a case for one more shape.
- AZPR does not police other plugins. Say that and no more: its rules hold for
  a request as OpenCode builds it and for a tool's result as AZPR's tool
  returns it. What another plugin's hook makes of either, before or after
  AZPR's own, AZPR neither sees nor corrects.
- Two messages that the model saw pass although nothing proves who wrote
  them: the host's notice of a background shell that a call of the same
  session reported as running, and the host's fixed request for a visible
  answer after a response with nothing to see. Never accept any other message
  by its text or its form alone.
  The conditions: [What the host writes into a running
  session](../ARCHITECTURE.md#what-the-host-writes-into-a-running-session) and
  [Review, "Overflow"](../ARCHITECTURE.md#review).
- A prompt opens a turn only while the call that sent it still waits for that
  turn (`turn`): one the host admits after that call ended, as when the
  inactivity watchdog stopped the stage meanwhile, is refused. The end of the
  wait for the session closes the turn (`open` on the grant). Never tell the
  end of a turn by time or by a hook the host may not run: its idle hook runs
  only when a turn succeeds.
  The conditions: [A turn, and what is open during
  it](../ARCHITECTURE.md#a-turn-and-what-is-open-during-it).
- Of AZPR's own files a private session's native `read`, `glob` and `grep`
  reach the pages its run hands it and nothing else: the state directory holds
  the saved reviews of other PRs and the earlier rounds of this one, which no
  model is to know of but by what AZPR tells it. Its limits: a project that
  holds the state directory itself, as a home directory does; a symbolic link
  in the project that leads there, since OpenCode asks about a path as it is
  written and follows a link without asking; and a shell command that the
  settings allow.
