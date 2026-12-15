# Authorization

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: which review a conversation's commands act on is also a rule of
[Terminal panel](terminal-panel.md) (a `REPLACED` receipt, `--seen`), of
[Persistence and privacy](persistence.md) (when a run's record is retired) and
of [Reviews made with `--since`](since.md) (a command without a URL); how
`/pr-setup` writes the settings and the token is in [Setup](setup.md); the
records that name a private session are in
[Persistence and privacy](persistence.md), and what such a session is sent in
[Private sessions](private-sessions.md).

A rule below that ends in "The conditions:" and one or more links is stated
here in short. Each linked section holds conditions of the rule that this file
leaves out: the cases it lists, its exceptions, the host versions it rests on,
its stated limits and the reasons it gives. They are part of the rule: read
each linked section before changing or reviewing anything the rule covers and
before describing what it guarantees. Change a condition wherever it is
written, and write a new one there, not here.

**Authorization.**
- Private sessions are sessions of their own, never children of the
  conversation: OpenCode 2.3.0 and later hand a child's answers to its parent
  and wake the parent's own model. Create them at the conversation's location
  with `metadata.azpr`, and tie them to the conversation through AZPR's own
  records (run stages, a saved review's sessions), never the host's session
  tree.
- The conversation is the person's: AZPR leaves its notices there and changes
  nothing else, but the name of a conversation nobody named. It refuses
  nothing a person sends but two kinds of prompt: one that names one of
  AZPR's private agents (they cannot be mentioned or delegated to, see
  below), and one of AZPR's own commands that arrives as a prompt (below). A
  conversation nobody named yet
  (`isUntitledSession` in `host.mjs`) gets a name when a check or a review
  starts in it, made of the PR's number and repository from the URL the
  person typed (`conversationTitle`): no model runs there to name it, and the
  session list would go on calling it "New session". Never put text from the
  PR into a title, and never let a command wait for the update or fail on
  it.
- OpenCode has no rename that applies only to an unnamed conversation, and
  nothing ties a rename it reports to the call that made it: a read followed
  by a write can replace a name given in between, and no plugin can rule
  that out. So AZPR's own name must give way wherever it can tell, and also
  where it cannot (`nameConversation` in `runtime.mjs`). Name a conversation
  only where the host reports renames (`session.renamed`), and follow them
  from before the read. A rename reported during the read stops the naming.
  A report with other words than AZPR wrote is someone else's name; one with
  AZPR's words that follows it may be the write that replaced it, so that
  name is written back: in doubt, the name that is not AZPR's stays. Write
  back the last name reported, after the host has reported no name of that
  conversation for a moment, and never AZPR's own words. Keep
  the watch open for a while after the host answered AZPR's last write,
  never close it while a write is under way or due, bound the number of
  writes, let one watch name a conversation at a time, and let unloading end
  what is under way first. No read of the feed may be left without a
  handler: a feed that fails has ended. A host without that feed names
  nothing, and a name that is not AZPR's own is never recorded. Say this
  limit where the naming is described; never write "never replaced".
  The conditions: [The name of a
  conversation](../ARCHITECTURE.md#the-name-of-a-conversation).
- One of AZPR's commands can reach an ordinary conversation as text: the
  terminal UI submits a startup prompt (`opencode --prompt`, from 2.4.5 also
  `-p`) before it has
  loaded the commands, with OpenCode 2.4.0 and 2.4.1 nearly always, and then
  often to the host's built-in free model. The `prompt` hook refuses such
  a prompt and leaves a notice in the conversation that says what happened.
  Refuse only a prompt that begins with one of AZPR's own command names
  followed by a blank or the end, at its very first character as OpenCode's
  prompt box requires of a command: one that mentions a command, begins with
  another name, or has the command after indentation or a blank line (an
  example, say) is the person's own. The names are every slash command AZPR
  has, whichever part registers it (`COMMAND_NAMES` in `config.mjs`). The
  rule and its words are one (`strayCommand`, `strayNotice`), and it needs
  no settings: a process that has no runtime (before a first setup, with
  settings that cannot be used, with settings of 0.4.x waiting for their
  update) refuses such a prompt too, in a hook that `setup.mjs` registers
  with the commands that say that AZPR is not ready and that stands aside
  once the runtime is loaded, whose own hook also knows the private
  sessions. Switched off (`enabled: false`), the server part registers
  nothing, also not this hook. The
  refusal has a cost that the documentation states (the terminal UI tries
  again in new conversations, which stay empty); never widen it to anything
  else a person types.
  The conditions: [A command that arrives as
  text](../ARCHITECTURE.md#a-command-that-arrives-as-text).
- Only explicit commands start private sessions, and the comment step a
  COMPLETE review hands on when `afterReview` or the review command's flag
  (`--preview`, `--publish`) asks for it; that step is a run of its own with a
  STARTED notice and a receipt. `afterReview` defaults to `preview`, which
  posts nothing; publication is never a default. Every private prompt is the
  exact runtime-pending text with a fresh nonce; private agents cannot be
  mentioned, delegated, compacted or used for auxiliary requests.
- A notice never wakes a model: leave it in the session's inbox with
  `resume: false`, steered, as the host leaves its own notices about
  background shells. The host hands the steered items that wait to the
  session's own model together with its next input, in one request; it gives
  each queued item a turn of its own, so never queue a notice.
- Settings are read once; a changed file blocks new runs only. Hooks check the
  grant, not files or catalogs. A first setup is that one read, not an
  exception to it: a process that found no usable settings has read none, so
  it loads them when a save of its own setup makes them usable (the text
  that save replaced could not be used, it wrote something, and they can be
  used after it). It tries again with that setup's next save when loading
  them failed, but only what this setup wrote is its own to load, the
  settings text and the token. What a save leaves
  is said from what it wrote, never from another look at the files, which
  could be at another writer's work; whether the settings could be used
  before it and which token went with them come from one look at the token
  file. One save has the turn at a time, whichever way it comes in, until the
  load that follows it has ended. Compare both with the files before the load,
  and afterwards require that the runtime read what the files hold
  and that they hold what was saved; give way when anything else has
  written either since. A load that answers nothing (settings switched off meanwhile) is
  no load. Settings
  that anything else made usable (another process's setup, an editor, a
  tool) are read after a restart, as always, also by a process that had
  none, whatever its own setup saves afterwards; and settings that are in
  use wait for the restart, which setup says where the change is made.
  The conditions: [A first setup is loaded at
  once](../ARCHITECTURE.md#a-first-setup-is-loaded-at-once).
- Before that read, loading AZPR writes the settings a valid file leaves out
  into it, at the defaults validation assumes anyway (`SETTING_DEFAULTS` in
  `config.mjs`; the settings example and schema must match it), so a new
  setting shows where its user edits the others. Give every new setting a
  default there. The completion never changes how a file behaves, never
  touches a file that is invalid, disabled, a symbolic link or not safely
  replaceable, replaces the file as `/pr-setup` does (atomic, owner-only,
  under the setup lock) and never fails a load. The lock keeps
  AZPR's own writers apart, not a person's editor: compare the file with the
  text that was read once more, right before the new text replaces it, and
  give way when it changed. Loads that happen together wait for the one that
  writes, so each reads the finished file; a load that stopped waiting accepts
  the completed text when it appears later, so its commands are never refused
  over defaults another load wrote. Any other difference still blocks new runs.
  The conditions: [Settings a version
  brings](../ARCHITECTURE.md#settings-a-version-brings).
- Settings of AZPR 0.4.x (`version: 2`) are no settings of this version. Nothing
  rewrites such a file but the update a person confirms in `/pr-setup`: in the
  terminal UI in a list whose first row keeps the file, elsewhere with
  `/pr-setup --migrate <word>`. The word is a keyed digest of the text the
  update replaces and the text it writes (`migrationOf` in `setup.mjs`, with a
  key of the process), so a confirmation holds only for the change that was
  shown: a file that changed since, or a restart, needs another look. No
  other option, save or load implies that consent. What the update writes is
  `migrateSettings` in `config.mjs`, a pure function that loses and invents no
  value and repairs nothing: a value 0.4.x refused in a slot that still
  exists stays where it goes now, and so does a key it does not know, for the
  settings check to name. What it shows names every change in behaviour, also those nobody
  asked for. A version-2 file with a fault is no exception: the update comes
  first and the repair after it. The conditions:
  [Settings of 0.4.x are updated only on a
  confirmation](../ARCHITECTURE.md#settings-of-04x-are-updated-only-on-a-confirmation).
- The admission hooks treat as private every session that one of AZPR's
  roles runs, also a role of 0.4.x that no longer exists, and every session
  this process created or that a saved review, a session record or the
  record of a run names (`privateSession` in `runtime.mjs`): such a session
  runs nothing without the grant of a command that is under way, and no tool
  call either (`execute.before`), whatever agent the host names. No review or
  check starts in such a session, nor in one whose stored agent is one of
  AZPR's private agents, which no record has to name (`reviewerByAgent`: a
  command is given no agent, so the session's record is read before the
  command starts; where it cannot be read, the command goes on). A session
  still to be deleted refuses the runtime's commands (`closing`), and a
  review's report session keeps its commands. A process without
  usable settings (settings of 0.4.x waiting for their update among them)
  loads no runtime and registers no agent, no tool and no hook but the one
  that refuses one of AZPR's commands sent as a prompt (above): a session an
  earlier process created runs there as it would without AZPR, with nothing
  of AZPR's and no token, and the admission hooks come with the runtime.
- Pin private agent definitions at first use and refuse later host changes.
- Shell for private roles follows the `shell` setting (default deny), enforced
  through the `permission` hook and by hiding the tool. Native edit, write,
  patch, delegation, web, question, session/model control and CodeMode execute
  stay denied. Allowed shell has real host authority; never call it a sandbox.
- `/pr-comment` and `/pr-stop` act only within the caller's conversation (or a
  session of that review). A `/pr-comment` command without a review ID acts on
  the conversation's current review (completed or used there last; in a
  review's own session, that review), and its STARTED notice and receipt name
  the review and its PR, so a wrong pick shows before and after it acts. Save
  the choice when it is made, also for a command that answers at once
  (`--show`, unchanged adjustments): a choice kept only in memory lets a
  command after a restart publish to another PR. A run that ends makes its
  review the current one next to its receipt, after the cleanup of its
  sessions: a choice made before a wait can be overtaken by a command typed
  meanwhile, and the receipt that arrives last then names another review
  than commands act on. Every write of a review's record goes through its
  queue in `store.mjs`, and a save reads the review when it starts, so
  overlapping commands never leave an older choice on disk. A command that
  starts a run registers the run before its first await, so it never waits
  for that save.
