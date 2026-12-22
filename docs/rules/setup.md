# Setup

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Authorization](authorization.md) for when settings are read
and completed (a first setup, the defaults a version brings) and for settings
of 0.4.x, which are refused; in [AGENTS.md](../../AGENTS.md), the rules on the PAT
("Deterministic facts are code") and on the shared queue ("Bounded,
recoverable execution"), of which setup's token file and its own queue are the
cases this file states.

A rule below that ends in "The conditions:" and one or more links is stated
here in short. Each linked section holds conditions of the rule that this file
leaves out: the cases it lists, its exceptions, the host versions it rests on,
its stated limits and the reasons it gives. They are part of the rule: read
each linked section before changing or reviewing anything the rule covers and
before describing what it guarantees. Change a condition wherever it is
written, and write a new one there, not here.

**Setup has one writer; its dialogs only ask.**
- `/pr-setup` is the one way to set AZPR up: with options, or in the terminal
  UI with dialogs, which open when the command's notice arrives marked
  `metadata.azpr.setup` in the session on screen. Both end in `setup.mjs`,
  which checks every value, is the only writer of the settings file and the
  token file, and is the only one to ask Azure DevOps whether a token works.
- What setup can set is one table (`ROWS` in `setup.mjs`): a row reads, shows,
  accepts and writes its value, and its option of `/pr-setup` and its dialog
  are the same row. Give a setting people change a row; leave the rest to the
  settings file. `shell` and `azure.verifyTls` get none. A row says what it
  is for where its name does not: `hint` in the list, where the host shows it
  between the name and the value and cuts what does not fit, so a few words
  only; `prompt` and `variantPrompt` in the search line of its dialogs, where
  there is room (the deep model: a stronger model, or a higher variant).
- A mode's models are one row whose value is a list (`reviewersFrom` in
  `setup.mjs`): one model alone stands for the mode's usual number of passes
  (`USUAL_PASSES`: two for `/pr-review` and `/pr-deep`, one for `/pr-quick`),
  `MODEL*N` for N passes, and entries separated by commas for different
  models. A first setup asks for one model and writes it twice for
  `/pr-review` and once for `/pr-quick`. The dialog asks for one model first
  and then for the passes, in a list whose first row takes what is shown.
- A variant that no private session can run with (`UNUSABLE_VARIANTS` in
  `host.mjs`: `persistent`, with which OpenCode writes reminders of its own
  into the session) is told by its name, whatever model offers it. Setup
  refuses it in an option and in an answer, and none of its dialogs offers
  it: it is left out of a model's variants, and a saved pass that names it is
  taken with the model's default variant. The server part names those
  variants, since the dialogs import nothing. In a settings file it is a
  problem of the modes that name it, like a model that is not there:
  `/pr-check` says why, and their commands stop before a session starts.
- The dialogs (`src/tui-setup.mjs`, which imports nothing so that its order
  is tested with scripted answers, and the token field in `tui-view.jsx`) use
  the host's own dialogs and hand every answer to the server part over the
  plugin's RPC. They read and write no file, contact neither Azure DevOps nor
  a model, run no command and store nothing.
- A token is typed into AZPR's own field, which takes keys and pastes itself
  and draws only bullets and a count: the host's text prompt shows what is
  typed. The terminal part passes it on once and keeps it nowhere, not in a
  toast, a dialog text, a log or a store. The server part writes it to the
  token file in one step, owner-only, and empties `azure.pat`. Settings name
  that file and settings can be wrong: an existing file is replaced only when
  it is a regular file of the user's own that is empty or holds one token
  (one word of letters, digits, `-` and `_` as long as a token; a line of
  JSON or a KEY=VALUE pair is something else). Setup takes as a token only
  what passes that same test (`TOKEN_WORD`), so that it can replace what it
  wrote.
- A saved token is the one the settings name (`azure.patFile`, else
  `azure.pat`), as the runtime reads it; the default PAT file is none unless
  they name it. It is sent only for the organization it was saved for, like
  every other use of the PAT, and only the way the saved settings send it:
  a check for another organization, or through a proxy or with a CA file
  that the call names, needs a token that was entered with it (a proxy and
  a CA file of the caller's choosing could read a token).
- Organization and token change in one step, the write of the settings
  file. A save names the organization its token was checked for, which must
  still be the one in the settings. A token of the organization the settings
  named already replaces the token file they name. Every other token gets a
  file that did not exist (`createTokenFile`: `pat-<organization>`, or that
  name with the first free number, beside the file the settings name or in
  AZPR's directory; the name is taken in one step that refuses an existing
  one), which the settings name in the same write: a first setup's, another
  organization's, and one for settings that name the default PAT file
  (`azpr/pat`). Setup overwrites no file but the one these settings name for
  this organization: several settings files of one person share AZPR's
  directory and the default PAT file, their setup locks are not one lock,
  and a file's name proves nothing about whose it is. The RPC changes the
  organization of settings that name a token (usable at the moment or not;
  also from no organization to one) only together with a token of the new
  one. Whoever reads the settings and
  then the file they name must have a pair that belongs together, also
  during a save and after one that failed; a file a save made is removed
  when its settings are not written, and no other file is. A write that
  took place is not reported as failed for what could not be cleaned up
  after it: a caller would undo what belongs
  to it. The earlier token's file is left to its
  person, who is told where it is. (The options of `/pr-setup` keep their
  behaviour: there the person keeps the PAT file.)
  The conditions: [The server part knows the
  settings](../ARCHITECTURE.md#the-server-part-knows-the-settings).
- Several server parts share one settings file (one per project directory,
  and other processes). The token file and the settings that name it are
  therefore written under the setup lock, the token first, after the
  settings were compared once more under the lock with what the answers were
  checked against; a save that finds the lock held writes neither.
- The dialogs of one setup talk to one server part: the place is fixed when
  they open, since the session on screen can change while they are open.
- What setup reports as waiting for a restart is the loaded runtime's own
  answer (`settingsDrift` in `runtime.mjs`, the rule of its preflight), so
  that the two never disagree; do not compare texts in `setup.mjs`.
- A process without usable settings registers commands that only say so.
  What the command list says of them must hold for every reason a process
  has none: no settings yet, settings that cannot be used, and settings that
  were saved elsewhere since (another project directory's setup) and wait
  for a restart. It says that AZPR is not ready here and names `/pr-setup`,
  which tells which it is.
  They are AZPR's own: never register one under a name that another plugin
  has taken meanwhile, since adding a command replaces the one of that name.
  A plugin can take a name at any moment, so list the commands again right
  before registering them, at startup as well; where the list cannot be
  read, register none (what was known earlier is no longer known) and try
  again with the next `/pr-setup` or save. A load and putting them back run
  one after another, never interleaved: a load
  must not find them half back, and what was listed for putting them back
  must not be older than a load.
  The conditions: [A first setup is loaded at
  once](../ARCHITECTURE.md#a-first-setup-is-loaded-at-once).
- A setup that is open when the terminal part is unloaded ends at its next
  step: after `stop()` it asks nothing of the server part or the person and
  saves nothing, whatever answer arrives.
- The RPC never throws and never quotes a refused value: its schemas are
  loose, the server part checks every answer itself, and what it returns
  holds neither the token nor a proxy's user name and password (a proxy that
  comes back as it was shown stands for the saved one; for a proxy typed
  with them nothing comes back, and the dialog keeps what was typed).
- A token is checked before it is saved: one request through `azure.mjs`
  (`access`), not repeated, since a person waits. It runs in a queue of
  setup's own with one slot, because it must work before settings, and so
  the runtime and its queue, exist. A check that fails says what was
  refused; the token can still be saved unchecked.
- Ask first for what can make a later step fail, and let it be skipped: the
  proxy before the token is checked, the CA file after a proxy. Offer them
  again when the check cannot reach Azure DevOps.
- A dangerous value is confirmed in a list whose first row keeps the current
  setting, never with the host's confirm dialog, whose default is to confirm.
- Setup changes no settings file of 0.4.x: `/pr-setup` with options and the
  RPC's `validate`, `check` and `save` answer with `EARLIER_SETTINGS` and
  write nothing, `status` names it (`fileProblem`, `editable: false`), and
  the dialogs show such a file as one that needs repair. A
  `save` that carries `migrate`, which the terminal part of 0.5.0 to 0.6.1
  sent to confirm an update, answers `EARLIER_UPDATE` whatever file is
  there. The conditions: [Settings of 0.4.x are
  refused](../ARCHITECTURE.md#settings-of-04x-are-refused).
- When a first setup is loaded, nothing is told to the terminal part: the
  terminal UI reads the changed commands again by itself, and the setup
  fixture holds that on a real host.
  The conditions: [A first setup is loaded at
  once](../ARCHITECTURE.md#a-first-setup-is-loaded-at-once).
