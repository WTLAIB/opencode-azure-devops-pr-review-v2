# Terminal panel

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Authorization](authorization.md) and
[Persistence and privacy](persistence.md) for which review is a conversation's
current one and when a run's record is retired; [Publication](publication.md)
for what the steps of a preview do; [Reviews made with `--since`](since.md)
for the review that the step of the next round starts; [Setup](setup.md) for
the setup dialogs, which run in the same terminal part.

A rule below that ends in "The conditions:" and one or more links is stated
here in short. Each linked section holds conditions of the rule that this file
leaves out: the cases it lists, its exceptions, the host versions it rests on,
its stated limits and the reasons it gives. They are part of the rule: read
each linked section before changing or reviewing anything the rule covers and
before describing what it guarantees. Change a condition wherever it is
written, and write a new one there, not here.

**The terminal panel reads; it sends only the command a person picks.**
- The panel of the package's terminal part (`src/tui-model.mjs`,
  `src/tui-actions.mjs` and `src/tui-view.jsx`)
  shows what the runtime already produced: AZPR's
  notices in the conversation, the report queued to a review session and the
  sessions' `metadata.azpr`. It sends no prompt, makes no Azure DevOps
  request, reads no settings file and keeps no preference of its own. The one
  setting meant for it (`terminalPanel`) reaches it in the metadata of the
  runtime's notices, sent only when it is not the default; a notice that
  offers a next step carries that offer there as well (`azpr.next`), and
  every other notice stays as it was.
- The one thing the panel sends is the command of a step a person picked,
  with a click or with its key while the panel has the keyboard:
  `/pr-comment` for what a review or a preview offers, `/pr-stop` for the run
  under way, and for the next round of a review its own command with
  `--since`. Nothing is sent by itself: not on a notice, not on a timer, and
  the panel looks for no new commit. The first two are made in
  `tui-actions.mjs`, which imports nothing so that its dialogs are tested
  with scripted answers; the third is the runtime's, handed on as it is
  (below). A command is sent in one place of the view, with the host's
  `client.session.command`, to the session on screen. The server part takes
  it like a typed one: its checks, its notices and its receipt are the same.
  Add a step only for one a receipt or a STARTED notice names, and none that
  sends another command without changing this rule and the test that holds it
  (`tests/release.test.mjs`).
- What can be picked is the runtime's word, never worked out from a document:
  `previewActions` (`comments.mjs`) writes it into the metadata of the notice
  that offers it (a preview's receipt, the saved preview shown again, the
  receipt of a COMPLETE review that no preview follows by itself, and that of
  a comment run that ended with no preview saved for its review), and
  `nextOf` (`tui-model.mjs`) checks every value before a command is made of
  it: IDs by their form, levels by name, the review against the one shown.
  Anything unexpected offers nothing, and only the notice that happened last
  offers. Which one that is the notices' IDs say (`byCreation`): they sort by
  time, and the copies that the host makes for a forked conversation, which
  share the fork's ID, by the number behind it, which has no leading zeros.
- The step of the next round ("Review new commits…") sends a command that the
  runtime wrote whole (`nextRound` in `runtime.mjs`, `azpr.next.again`), and
  `againOf` holds it to one form from its first character to its last: one of
  the three review commands, the page of a PR on `dev.azure.com`, `--since`
  and one comment flag. It carries everything it depends on, since a person
  confirms it by what it says: the PR, so that a review of another one used
  meanwhile changes nothing, and always a comment flag, the one typed for the
  review or else the one its setting stands for, so that what follows is what
  the question said, whatever the settings are by then. The question names the
  PR. Its first row reviews nothing, and its second says what becomes of the
  comments, with `--publish` that they are POSTED without another question.
  The host draws a row in one line, its title and then its description, and
  cuts it: the two fit the 52 cells of it that show, which a test counts. A
  person's typed form in a receipt or a preview stays short (`typed`). It is
  offered with what is said last of a finished review: a COMPLETE receipt that
  no comment step follows, a preview's receipt, the saved preview shown again,
  and the receipt of a run that posted or had nothing to post; beside the
  other steps or alone, also where the findings are too many to list. Not
  where the command would be refused for what the process knows then: the
  offer asks what the command asks, by the same functions (the organization of
  the settings, and the review that `--since` would choose now, which can be a
  later one than this, and whether it can be built on). Nor where the review
  says itself that the whole PR has to be reviewed again, or in one of AZPR's
  own sessions, where a review command is refused. What is under way is not
  asked, as it is not for the other steps: a run can begin or end before a
  step is picked, and a command that meets one is refused and says so. It
  carries no `--seen`: it acts on the PR and not on what the panel shows of a
  preview, and `--since` finds the PR's latest review itself.
- A run that starts says with its STARTED notice that it can be stopped
  (`azpr.next.stop`, the run's ID, written where the notice is: `launch` in
  `runtime.mjs`), and `stopOf` holds that to its form and to the run the
  very notice starts. That notice offers from then until the run has a
  receipt, whatever progress the run reports in between, and offers nothing
  but stopping; a preview's steps are gone once a run starts (and back where
  that run is passed over, below). `/pr-stop`
  names its run and carries no word: the runtime stops only a run of the
  caller's conversation that is still under way, so a step that arrives
  late stops nothing, and no other run. What the runtime answers to a stop
  is not the run's end; the receipt is.
- An offer belongs to the document its notice encloses: it is true of the
  review as that document was rendered. Read both before anything is
  awaited, or check first that the review's preview is still the one that
  was rendered and await nothing between that check and the receipt's text and
  offer: whatever is saved then is saved after them.
  Under a report a preview is planned, never posted,
  and only while nothing has acted on that review since; a preview offers
  what is done with that preview. A planning that failed or was stopped and
  left no preview encloses none: its receipt offers what the review's did, and
  nothing where an earlier preview is still saved, which its receipt does not
  show. The command locks are released before a
  run's sessions are cleaned up: a preview that another command adjusted,
  planned again or posted before its receipt is neither enclosed nor
  offered. Its run ends with a receipt of a status of its own (`REPLACED`),
  which does not make its review the current one, and which the panel takes
  for the end of that run but not for what happened last: the other
  command's receipt is, wherever it was answered. So it is with
  `INTERRUPTED`, which a later process delivers for a run whose process ended
  before its receipt: a command typed after the restart may have started
  before it arrived. Where it is all there is (the run ended before it said
  that it started), it is what the panel shows. A run's status is its last
  receipt other than `INTERRUPTED`, and `INTERRUPTED` only where it has no
  other. `buildPanel` holds an offer to its kind of document as well.
  The conditions: [What can be done
  next](../ARCHITECTURE.md#what-can-be-done-next).
- A comment step's command names its review and, with `--seen`, what that
  review's comments were when the step was offered (`commentToken` in `comments.mjs`:
  the saved preview and the adjustments), so that what is on screen is what
  is acted on. A panel knows only what its own conversation was told; a
  command typed in a review's own session, or another client, changes the
  review without a notice there. The runtime refuses a command whose word
  is no longer the review's: when it arrives, before the review becomes
  the current one (a step refused there changes nothing, also not which
  review the next command without an ID acts on), and again under the
  comment lock, before anything is planned, saved or posted. Make the word of
  nothing but what the review's record holds, and never of whether posting
  began: what was shown can be posted again. A typed command carries none
  and keeps its behaviour. A step that posts, stops or loses something, or that
  starts a review, asks first, in a list whose first row leaves everything as
  it is: posting, stopping, the next round, and resetting the adjustments,
  which clears at once what a person may have picked one by one. When a run
  ends, the steps of its review take the place of its Stop, and a click meant
  for that can land on any of them. **Preview comments** is sent at once: it
  posts nothing and loses nothing. What is typed into such a question finds a
  row by the beginning of its title (`byBeginning`), not as the host searches
  (a letter anywhere in a title, the best match selected): the key that opened
  the question, pressed once more than meant, is typed into it and must leave
  no row to take. What is typed into the list of findings answers by AZPR's own
  search (`byWords`): an ID typed in full (ASCII letters, a hyphen and digits,
  which a word such as `UTF-8` is too) lists the finding of that ID alone, and no
  row where the list has none, so that no other finding stands in for one
  that is not offered; anything else lists the rows whose title holds every
  word typed, compared in lower case with a Greek final sigma taken for a
  sigma, in the order the findings are listed. An adjustment gives both lists in
  full, since each replaces the saved one.
  One action runs at a time, and after `stop()` nothing is asked or sent,
  whatever answer arrives. An answer counts only for what the panel still
  offers (`still`): the same panel, drawn and the one the host shows in that
  session, with the same notice offering (`offer`, the notice's ID). A
  dialog stays open for any time, so check it whenever a dialog answers,
  before another one is opened, and right before a command is sent; say
  when nothing was sent, and never post a preview that was planned again
  while its question was open.
  The conditions: [What can be done
  next](../ARCHITECTURE.md#what-can-be-done-next).
- The steps are one row at the panel's foot, on the panel's own ground under
  a line, in place while the text scrolls: where reading ends. A label that
  ends in "…" asks before anything is sent, and one that does not is sent at
  once. A key is drawn in its colour only while it works, which is while the
  panel has the keyboard. A click on a step is a button pressed: stop its
  mouse-down event, since the host gives a panel the keyboard on it, and a
  key of the panel would then act on what a person means to type. The
  release that ends a selection of text is no click (`clicked` in
  `tui-view.jsx`): OpenTUI sends it to whatever lies under the pointer,
  marked as dragging, and a step, a session's row or `close` there must not
  act on it. A click on a step is its press and its release on one step of
  one offer, with the pointer still on that step: the row can come to show
  another notice's steps while the button is held, and OpenTUI sends the
  release of a button that was dragged away to the element it was pressed
  on. A session's row and `close` are clicked the same way, each pressed as
  a thing of its own (`row <session>`, `close`, with no offer to match), and
  a press on either is stopped as a step's is: OpenTUI sends the release of
  a drag to what was pressed and then, unmarked, to what lies under the
  pointer, and without the rule a drag from a step to `close` closes the
  panel and one from a row to another opens both sessions. A press counts
  only where the pointer is on what it presses (`inside`), and a row's only
  where the scroll area shows that row (`shown`): OpenTUI 0.8 (OpenCode
  2.3.x) can send a press made while a drag is held, also one whose release
  was lost long ago, to the element the drag began on, wherever the pointer
  is, and the wheel can move a row out of sight while the button is held. A
  left press that does not count is stopped like one that does: the host
  would give the panel the keyboard for a press made on the bar or the
  conversation. A press is one gesture's: end it with every other press or release
  the panel sees (`forget`), so that a gesture that was given up never makes
  a later release a click. The scroll bar's press and release are among
  them: OpenTUI handles them in the scroll box and stops them there, so the
  scroll box ends what was pressed in its own handlers, which run first
  (OpenCode 2.3.0 to the tested version). The host can also make a release up: OpenTUI 0.9
  (OpenCode 2.4.0 and later) ends a drag whose release it never saw at the
  next press of the button, anywhere and any time later, with a release at
  the place of the pointer's last movement, which the element that was
  pressed receives before anything sees that press, and nothing in that
  event tells it from a real one. So a release is a click, on a step, a
  session's row or `close`, only within a moment of the pointer's last
  movement with the button down (`hold` and `MOVED_MS` in `tui-view.jsx`);
  without a movement the host makes none up, so a button held still is a
  click for any time. Only a press of the left button begins a gesture: the
  host ends a lost one at the next left press, so another button must not
  forget the movement. And only a movement with the left button is one of
  the gesture: the host sends a drag with another button to whatever is
  under the pointer, also to an element that a lost gesture still holds.
  That moment is measured on two clocks, and a release
  is a click only where both call it a moment: the time of day can be set
  back, and the steady clock may stand still while the machine sleeps. A
  click that is refused can be made again; one that is made up cannot be
  taken back. An event carries no time of its own, so the moment is that
  between handling the two events: where the terminal's input waited, a
  made-up release can follow its movement at once. Say that limit where the
  rule is described.
  Draw the steps from their names, as the session
  rows are drawn from their IDs, so that each keeps its element while the
  panel's content is worked out again (with every notice and every answer
  of the server; often while a run is under way): an element made anew is
  not under the pointer until the next frame, and a press or a release in
  that moment goes nowhere.
  What
  applies a list of adjustments stays in view however long the list is (the
  foot of its dialog), and is also the list's last row, for a host that
  draws no such foot. The foot's action closes its dialog itself, since the
  host does not: let it act once, and only while that list is the dialog
  that is open.
- The scroll area has OpenTUI's own vertical bar, shown only while the
  content is taller than the view and drawn over the content's right margin
  (`position: "absolute"`; the margin is the content's, not the column's), so
  that no text moves when it appears; a session's row is cut at its width
  (`overflow: "hidden"`), since what a row cannot fit would otherwise run
  into that margin. Its track is the ground the host draws
  the panel on, chosen as `panel-host.tsx` chooses it and followed when the
  presentation changes, and its thumb has the colour of `close`; where a
  theme lacks those tokens OpenTUI's own colours stand, and over a ground
  that is partly transparent (none of OpenCode's own themes has one) the
  track, painted with that colour once more, is a shade off it. No arrows: OpenTUI
  repeats an arrow until a release reaches it. A notch of the wheel moves
  three rows, OpenCode's own default for its views: a person's speed in the
  TUI's configuration is not the panel's to read. A press on the bar keeps
  the keyboard where it is. Say its limits with it: the rules hold for plain
  left gestures and vertical wheel reports that reach the panel (a dialog
  over it takes them); a press on the track jumps there and does not page;
  the thumb is drawn in half cells and the pointer moves in whole ones; with
  OpenCode's mouse off the bar only shows the position; OpenTUI keeps a press
  on the bar whose release was lost, and a later drag or release that reaches
  the scroll box can move the text until a release reaches it (on OpenTUI 0.8,
  OpenCode 2.3.x, the next press made elsewhere can go to the bar too, where
  it does nothing but give the panel the keyboard); a press whose
  release was lost without a movement stays armed until the panel sees
  another press or release, so a release that reaches the thing pressed with
  nothing seen in between (the next press lost, or on the host's own parts
  outside the panel) is taken for that held click; a release the host
  made up at a press of the bar soon after the last movement is a click as
  anywhere else (`hold`); and a drag that begins in the panel and is let go
  over the conversation can be a release there. OpenCode covers the
  conversation only while the panel has the keyboard, which a press on a
  step, a session's row, `close` or the bar does not give it, and its
  answers to a permission request take a release alone: such a drag let go
  on one can give that answer, as a drag from OpenCode's own sidebar can. The
  tested host's real terminal UI holds the bar's place, visibility and
  colours (in both presentations and after a resize), the wheel's three rows
  over the text and the bar, the keyboard after a drag of the thumb, a press
  on the track and the wheel, a drag of the
  thumb onto a step, onto a step whose press was lost before the pointer
  moved, and onto `close`, and drags that end on or begin at `close` or a
  row (`tests/host-v2-tui-panel.mjs`, which reads the cells' colours). The
  other limits above, and how a press reaches an element on OpenTUI 0.8,
  were read from the sources or seen in the prototype; the unit tests hold
  what the view does with such events.
- A row of a session says `running` while the host says so, then what the
  run's receipt says of its stage, and `finished` until a receipt names it:
  never the host's word for a session at rest, which reads like a fault for
  a reviewer that has answered. The rows stand in the order in which the
  stages run (`PIPELINE`, which a test holds to `ROLES`), after the session
  that holds the report and those of the run under way.
- `/pr-panel` is the terminal part's only slash command. Add another only for
  what neither a setting nor OpenCode's own UI (its session list, say)
  already does; setup is reached through the server part's `/pr-setup` and
  an entry of the command palette.
- What names a session or a status is the runtime's own text only: a
  receipt's lines before the report or preview it encloses, whose text a
  model wrote. A session is listed, and a report read from it, only when its
  own `metadata.azpr` says that it belongs to that run and conversation: a
  session without it is not AZPR's. Look a session up before reading anything it holds: an
  inbox is read only of a session that proved to be ours, or of the
  conversation that the session on screen itself names. A run's notice that
  is neither its start, its progress nor its receipt (a status word followed
  by `;`, a line break or the end) changes nothing shown, and does not make
  its run the current one. Which review a comment run acts on is read only
  where the runtime writes it, right after the fixed sentence of that run's
  STARTED notice (`ACTS_ON`): a STARTED notice also holds names that are not
  AZPR's, a repository's among them.
- What the panel is about is what happened last: a run that started,
  progressed or ended, or a saved preview shown again, which names its review
  (`/pr-comment <review> --show` makes that review the current one, so the
  panel shows that review's status and sessions). A review or a check that did
  not finish and whose receipt brings no document (refused by `--since`,
  stopped, or failed before it had anything) changed no review and no preview
  that was there, and is passed over, from its start to its receipt: the panel
  is about the last of the other notices, with that notice's document and that
  notice's offer, never one worked out anew, so that the two stay of one
  moment. A line under the header names the run and its status, since what
  stands below it must not be taken for that run's result. Do not pass over a
  comment run, which may have changed the review before it failed, nor a run
  that OpenCode ended, whose review may be saved (its receipt says so).
  The conditions: [Terminal panel, "A run with nothing to
  show"](../ARCHITECTURE.md#terminal-panel).
  A status never stands above another review's document: the report of the
  session on screen is shown only for the review shown, or while nothing is
  known of any run yet. A receipt that encloses nothing (a comment run that
  failed before it had a preview) is no document: the review's report stays.
- The panel in a review's own session reads the conversation's notices and
  those of commands typed in that session, which the runtime answers there.
  Wherever it is shown, read the conversation's notices from the server, once:
  the host has them only of the conversation on screen, of open tabs and of
  the few used last, and then only those among its newest messages, of which
  every step of a model is one. Read the inbox first and then the delivered
  messages of the kind AZPR writes, all of them, page by page (a notice is
  delivered once its conversation's model runs, and one delivered between the
  two reads must be in one of them), and keep with the answer what arrives
  while it is under way. Of an inbox, too, hold only that kind: a prompt that
  waits there comes with its attachments. Until that read ends the panel does
  not say that there is no run. When OpenCode says that a person's undo took
  messages away (`session.revert.committed`), drop what was read and read
  again, as after a reconnection, and after both ask again for the sessions of
  the conversation on screen. From the moment a session's notices are asked
  for, every notice the host reports for it is kept, whatever becomes of the
  requests; what the inbox answered is kept when the messages cannot be read; a
  session is not let go, however many others are read meanwhile, while a read
  of it is under way, and such a session takes no place among the ones read
  last, so that what was read stays held while other reads wait; one lookup of
  a session, or its wait for the next attempt, exists at a time however often
  the panel asks. What was asked before a reconnection is dropped when it
  answers. This reading lives in `createReader` (`tui-model.mjs`), not in the
  view, so that its order and its races are tested with delayed answers; keep
  it there.
- The Markdown shown is the Markdown saved: only the cells of the summary
  table are decoded, each character escaped so that it stays literal as on
  the PR, and only AZPR's marker lines are left out. Both only where the
  runtime wrote them (a marker alone between blank lines; a table that
  begins after a blank line with the summary's header and delimiter row),
  never inside code, fenced or in a span over several lines. A preview on
  screen must be the preview that publication posts.
- A notice ends its block at the block's closing tag, so the runtime writes
  that tag inside the block in an escaped form (`enclose` in
  `attribution.mjs`), and the panel takes exactly that off again (`disclose`
  in `tui-model.mjs`). The two are each other's inverse for any text,
  including text that already holds the escaped form: change them together,
  and write every block through `enclose`.
- A session counts as deleted only when the server said so, and then it is
  gone whatever the host still holds of it and whatever answers later, until
  the server reconnects; a request that failed is tried again.
- A step the panel takes a moment after it mounted (handing the keyboard
  back, withdrawing) acts only while that panel is still the one open in
  that session, and no timer outlives the panel.
- The text of notices and receipts is therefore an interface. Change it
  together with `tui-model.mjs`, whose tests run against `renderReceipt` and
  against the notices of a whole run.
- The package ships the view as its JSX source (`src/tui-view.jsx`), which
  OpenCode compiles when it loads it; no compiled copy is kept, and an
  installed directory's `tui.js` is an entry the installer writes, which hands
  on the view. Keep the view importing only what the host provides
  (`@opentui/core`, `solid-js`) and the modules beside it. The compiler stays
  a development dependency at an exact version, for the name check and the
  view's unit tests: the package has no dependency, no lifecycle script and
  no build, in the repository or at installation. What the view shows depends
  on how the host compiles it: a change to the view, and every move of the
  tested host, runs the panel and setup fixtures from the package and from an
  installed directory (see the roadmap on the host's JSX compiler).
- A panel that opens by itself never keeps the keyboard, never takes a screen
  too narrow for two panes and never replaces another plugin's panel; where it
  cannot open like that, it says that something is ready.
- The host drops the data of sessions that are neither on screen nor in a tab,
  and of those that are it loads the newest messages only: read another
  session's inbox, and any conversation's notices, from the server and not
  from the host's cache.
