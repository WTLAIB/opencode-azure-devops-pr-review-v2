# Private sessions

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: in [AGENTS.md](../../AGENTS.md), the rules on tools
("Deterministic facts are code"), on the source of a finding ("No stage
verifies a finding"), on stage attempts and recovered streams ("Keep useful
work") and on compaction ("Bounded, recoverable execution");
[Authorization](authorization.md) for what starts a private session and what
it may run.

A rule below that ends in "The conditions:" and one or more links is stated
here in short. Each linked section holds conditions of the rule that this file
leaves out: the cases it lists, its exceptions, the host versions it rests on,
its stated limits and the reasons it gives. They are part of the rule: read
each linked section before changing or reviewing anything the rule covers and
before describing what it guarantees. Change a condition wherever it is
written, and write a new one there, not here.

**A private session is told what AZPR tells it, and runs only for AZPR's prompt.**
- A private role works from AZPR's own instructions and the host's date and
  environment. What the host collects for the place a conversation is in stays
  out of its requests: instruction files (AGENTS.md, CLAUDE.md, configured
  ones), and what MCP servers, references, skills and CodeMode say of
  themselves (`withoutPlaceInstructions` and `HOST_FACT_SOURCES` in
  `host.mjs`). Those speak of the local directory, which is not the PR's
  repository, and are no instructions for a review. Claim no more than that:
  the environment still names the directory, and a reviewer can read local
  files on purpose. Ordinary sessions are never touched.
- The host's parts are told apart by a field it marks as experimental. Where
  they cannot be, the system parts stay as they are and the stage record counts
  the request (`placeInstructionsNotToldApart`); never tell them apart by their
  text. OpenCode's Claude Code provider (`claude-agent`) does not send the
  parts: it hands the model a text it made of them before any plugin's hook
  ran, in the request's options, when the parts were not yet what a plugin
  sees. For a request to that provider, leave the sources out only where
  that option holds exactly what they give (`claudeInstructions`), and empty
  it with them; where it holds anything else, or is missing, the parts and
  the option stay as they are. That is a rule for what OpenCode hands the
  Claude Code program, and no more is claimed: what that program adds by
  itself is in [the team
  guide](../ENTERPRISE.md#what-the-selected-model-receives). An option of that name on another provider's
  request decides nothing. The messages below are taken out either way.
  The conditions: [What a private session is not
  told](../ARCHITECTURE.md#what-a-private-session-is-not-told).
- What the host writes of instructions into a running private session by
  itself is kept from the model: the instruction files it loads beside a
  file the native read tool read (`isInstructionLoad`), and its updates of
  the sources (`isInstructionUpdate`), whatever source an update is of.
  Which messages those are is the session's own word, not a request's
  (`hostInstructions`): an update is a `system` message, which only the
  host writes; a load is a synthetic message that names the files it holds,
  which is what the host itself goes by, and like the notice of a
  background command it is the late result of the session's own tool call:
  it counts only after an assistant message of the session called the
  native read tool. The `context` hook reads the session's messages and
  takes out of the request what is such a message as the host builds it
  (`withoutHostMessages`): the user message with a load's ID and the load's
  text as one text part, and a system message of the host's form that holds
  exactly an update's text (another plugin's system message that is the
  same in form and text cannot be told from it). As the host builds it means
  the whole message, each field of it, and what the host builds is plain
  data. A message, a part or metadata that carries anything the host did not
  give it holds what a hook added, and
  taking it out would drop that. Ask it of an
  object's own properties, each taken once from its descriptor, so that
  nothing of the object's own is ever called and looking changes nothing:
  every one of them is listed, has a string for its name and holds its
  value itself (an array's length aside). A field that is not listed, one
  under a symbol, an accessor, an array or an object of another class, an
  object that answers for another (a proxy), metadata that is other data
  than the stored message's are each no longer the host's, and the message
  stays. The list of a request's messages is looked at like its items, and
  left whole where it is no ordinary list. Ask whether a value answers for
  another before anything else is asked of it: a proxy that was revoked
  throws at any question, also at whether it is a list. Never read a message through its properties (not its ID either),
  and compare metadata to its end, without a limit that data can exceed:
  what the hook takes out of a request as OpenCode builds it must be
  exactly what `requestReview` takes for no one else's input, or a message
  that someone posted reaches the model and its answer is accepted. That is
  the whole rule, so never add a case for one more shape: what is not plain
  data is not the host's. The same rule reads a request's system parts
  (`withoutPlaceInstructions`): a part that is no plain data is not looked
  into, and the instructions part is made anew only from plain data, with
  what a hook added to it in plain sight kept; where no source of it stays
  the part goes, so only a part that holds nothing but what the host gave
  it, and that part is a text part. The Claude provider's option is emptied
  only where it is a text that plain options hold of their own
  (`claudeOption`) and take the empty one, and a tool is taken out of a request's list
  only where the list lets it: a tool is what the list lists under a name
  (what a hook keeps there unlisted is none), and one that cannot be taken
  out stays listed, since whether a tool may run is decided where it is
  called, and the stage's record counts the request (`toolsLeftListed`). A
  planning session that is told to finish without tools is held to that
  where a tool is called too, since a list that could not be emptied still
  offers them. A part of AZPR's own is added after a request's system
  parts as a new list, where they are an ordinary one (`withPart`). A source
  that goes takes with it what it holds, so only one that holds nothing but
  its key and its text. The event itself is read the same way: what it holds
  under `system`, `messages`, `options` and `tools` is taken once from its
  own descriptors (`requestSlots`), and a place is given another value only
  where it can be written; make a change only where it can be made whole,
  and look at what a write answers (the parts and the Claude option
  together, the option put back where the parts took no new value; the
  messages before anything is recorded as taken out; a note that could not
  be added is counted, `notesNotAdded`). Whose request it is (session, agent, model) is
  read as the host reads it. None of these refuses a request, and these are
  all the places where the `context` hook touches one. Its limit is said with it: a
  message is what it holds of its own, what an object inherits is not
  looked at, and an update is an object of the host's own class, which a
  plugin cannot name. Never tell them by what a request message looks like
  alone, never take a message out for the ID it has alone (one that a hook
  before AZPR's changed may hold what is not the host's), and never take a
  message of the load's form for the host's in a session that did not read.
  Beyond that nothing proves who wrote a message, and the text of a load
  proves nothing more than its metadata: one of that form that someone
  posts after such a read is kept from the model like the host's, so its
  text reaches no answer.
  The conditions: [What the host writes into a running
  session](../ARCHITECTURE.md#what-the-host-writes-into-a-running-session).
- What AZPR cannot identify in a request stays as it is, and no request is
  refused for what it holds. AZPR does not police other plugins.
  Say that and no more: AZPR's rules hold for a request as OpenCode builds
  it and for a tool's result as AZPR's tool returns it. What another
  plugin's hook makes of either, before or after AZPR's own, AZPR neither
  sees nor corrects, and a plugin in the same process can do anything. So
  `requestReview` asks for no proof of what a model saw: what the host
  wrote of instructions is no step of a turn and no one else's input,
  wherever it stands.
  The conditions: [What the host writes into a running
  session](../ARCHITECTURE.md#what-the-host-writes-into-a-running-session).
- `requestReview` fails a turn that received anyone else's message, wherever
  the turn's model was sent it: after the prompt, and between the turn
  before and the prompt (`since`; before a session's first prompt too). A
  turn that did not succeed fails by its own outcome first, which decides
  whether it is tried again. A response of the turn that reached the model's
  output limit is its own outcome too: AZPR goes by the finish the host
  records on that assistant message (`OUTPUT_LIMIT_FINISH`), not by what the
  host writes into the session after it, and the turn fails as
  `output-limit`. A compaction attempted in the turn makes it `overflow`
  instead, as for a full context; a person's interrupt, which can end the turn
  by its marker alone, a later response that ended it otherwise (a provider's
  error, a broken stream) and a failure that the turn's marker records other
  than OpenCode's own for the limit (`OUTPUT_LIMIT_ERROR`; a request after the
  cut response that was refused, say) decide as before. A message of the host
  passes only where it is one of those above, or one of these two. The first
  is the late result of the session's own tool call:
  the host's notice that a background command ended, which names a shell
  that a shell call of this same session reported as running, once for each
  such shell (`ownShellNotices`); that can only be with shell allowed, and
  it rests on the host's metadata, since nothing proves who wrote a message.
  The second is the host's request for a visible answer after a response with
  nothing to see (`hostContinuations`): exactly the host's words
  (`HOST_CONTINUE_TEXT`), without metadata, directly after such a response of
  the same turn. It passes by its text and its place although nothing proves
  who wrote it, because that text is a constant that says nothing of the
  review. Never accept any other message that the model saw by its text or
  its form alone.
  The conditions: [What the host writes into a running
  session](../ARCHITECTURE.md#what-the-host-writes-into-a-running-session) and
  [Review, "Overflow"](../ARCHITECTURE.md#review).
- A turn is the admitted prompt up to the end of the execution that took
  it, and its answer is the last assistant message before that end. A prompt
  becomes a message of the session only in the execution that takes it, and
  the turn ends at the first of these after it (`endsExecution` in
  `host.mjs`): the idle marker of that execution, or a step the host ended
  by an interrupt. Such a step's message carries the host's error of type
  `aborted`, or, where another error came first in that step, the call a
  person declined carries the host's decline (`HOST_DECLINE_TEXT`). Through
  2.4.4 the host gives that type to such a step alone; from 2.4.5 an
  assistant message it finds unfinished when an execution starts or ends
  can carry it too, which ends an execution all the same (a turn it ends
  fails as interrupted). A person's stop and a failure leave their marker
  after such a step; for an end the host records as a shutdown it leaves
  none: its own, which ends the run with the process, and, through 2.4.4,
  that of a step that a person ended by declining one of its tool calls
  without a message (shell `ask` or `inherit`), after which the host runs
  on and, where something woke the session meanwhile, starts another
  execution at once. From 2.4.5 such a decline ends the execution as a
  person's stop does, with its marker, and withdraws the wakes the session
  had then. Where the step's response had failed first, the execution ends
  as that failure instead and withdraws none (OpenCode 2.4.2 to the tested
  version). What follows the first such end
  after the prompt is no part of the turn, and a marker after an interrupted
  step may be a later execution's and says nothing of the turn. The
  session's own outcome is the one its latest marker recorded, which can be
  a later execution's. Never skip an end: one before any answer is the
  turn's own end, not an earlier execution's. What follows it is no part of
  the turn; someone else's message there still fails it. A turn that ended at
  an interrupted step fails as interrupted and is not tried in a new session
  (a reviewer's first turn fails its pass; after a correction or follow-up
  turn the latest usable answer stands, where there is one), and none of its
  answers is taken.
  A host that wrote such a signal and went on would end a turn early, which
  fails it; one that ended an execution with neither a marker nor such a
  signal would leave the turn open until a later marker. The decline fixture
  holds these forms on the tested host.
- A private session gets a model request, a retry and a tool only while a
  turn of it is open (`open` on the grant). A prompt opens it, and only
  while the call that sent it still waits for that turn (`turn`): one the
  host admits after that call ended, as when the inactivity watchdog stopped
  the stage meanwhile, is refused. The end of the wait for the session
  closes it. Neither end is the turn's own. So before every request of
  a private session, read the session's messages (`turnState`): the request
  is the turn's only while the turn's prompt is among them and nothing that
  ends its execution follows it (an idle marker, or a step the host
  interrupted), which is the line `requestReview` draws afterwards. The
  prompt is known among them by the nonce it was sent with (`promptOf`),
  not by what a hook's event says. Before the prompt is a message, the
  request is refused and the turn is still to come; after that end the
  turn has ended, the grant closes, and what the host does now gets nothing.
  Where the messages cannot be read, refuse: there is no weaker rule to fall
  back on. Never tell the end of a turn by time, by a hook the host may not
  run (its idle hook runs only when a turn succeeds), or by the wait alone.
  What follows a request (the request itself, a retry of it, the tool calls
  of its answer) needs a request of this very turn that was looked at so
  (`inTurn`), and a request of the turn that is refused, when it is
  prepared or when it is sent and whatever for (the turn, the session's
  agent or model, a look that failed, a dispatch that was not prepared),
  ends what an earlier one allowed; a summary or a generation that the host
  attempts beside the turn is none of its requests. What a hook reads of the host, it reads until the stage ends
  (`signal` on the grant), not the run: a stage that was stopped waits for
  its session to settle.
  The conditions: [A turn, and what is open during
  it](../ARCHITECTURE.md#a-turn-and-what-is-open-during-it).
- Of AZPR's own files a private session's native `read`, `glob` and `grep`
  reach the pages its run hands it and nothing else: the `permission` hook
  allows a path outside the project (`external_directory`) only below the data
  directory of the run that the session's grant names (a comment run's is its
  review's), never the state directory as a whole. That one holds the saved
  reviews of other PRs and the earlier rounds of this one, which no model is
  to know of but by what AZPR tells it. Its limits: a project that holds the
  state directory itself, as a home directory does; a symbolic link in the
  project that leads there, since OpenCode asks about a path as it is written
  and follows a link without asking; and a shell command that the settings
  allow.
- What a session read is what its turns read, by the host's record and not
  by the time of a call: OpenCode names to a tool the assistant message that
  asked for the call, and a read counts for a finding only once the turn of
  that message is looked at and its answer taken (`readsBy` on the grant,
  `assistants` of the answer). So nothing is added to an answer that was
  taken: not a file the session reads later, and not one that a call read
  which names no message of the turn.
