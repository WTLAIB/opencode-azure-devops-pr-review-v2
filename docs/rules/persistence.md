# Persistence and privacy

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Authorization](authorization.md) for what a session on these
records may run, and for the review a conversation's commands act on, which a
run chooses after its record is retired; [Terminal panel](terminal-panel.md)
for the receipts of a run that was replaced or interrupted (`REPLACED`,
`INTERRUPTED`) as the panel reads them.

A rule below that ends in "The conditions:" and one or more links is stated
here in short. Each linked section holds conditions of the rule that this file
leaves out: the cases it lists, its exceptions, the host versions it rests on,
its stated limits and the reasons it gives. They are part of the rule: read
each linked section before changing or reviewing anything the rule covers and
before describing what it guarantees. Change a condition wherever it is
written, and write a new one there, not here.

**Persistence and privacy.**
- Completed reviews, plans and ledgers persist under the private state directory
  (owner-only permissions, newest 20). Clean only stale, unreferenced data.
- A model reads a large private value in pages, with the host's native read,
  one row per line. A row must be one that read returns whole on every host
  AZPR supports: OpenCode through 2.4.2 cuts a longer line and says so only
  inside the line (`HOST_READ_LINE_CHARACTERS` in `host.mjs`); from 2.4.3 it
  returns a line whole where it fits a page of 50 KiB. Measure a row as it is
  written, after escaping (`pageRows` in `comment-data.mjs`), and never rely
  on the prompt to work around a cut row.
  A model reads the pages by itself, row by row, so the layout of a pages
  file must never change under it. This version's pages are therefore a
  file of their own name beside the value's object (`.rows.jsonl`), in one
  layout for one text (`pagesOf`): a pages file is right exactly when it is
  that, by its bytes, and whoever writes it writes the same. A file of the name that
  versions before 0.5.1 gave their pages (`.pages.jsonl`, with rows the
  host's read cuts) is never changed, since a process of such a version may
  be reading it. Such a version hands that name out for every object it
  finds when it opens a store, and writes no pages for them: so a value
  that has no file of that name gets one, before its object is written or
  written again, these rows under that name too, as a link, which is there
  whole or not at all (`settlePages`). A review that this version saved can
  then be planned after going back to such a version. That rests on the
  link having been made: where it cannot be (a file system without hard
  links, something else under that name) the value is ready all the same,
  and going back is provided for only as far as the rows are there under
  the earlier name; say so wherever going back is promised. A version that changes the layout gives its pages
  another name (a test holds the layout).
  A value is ready when its object is what its name says and this version's
  pages are there as it writes them. It is made ready when it is put, from
  the text in hand, at every put; and when a reference that a review saved
  is handed to a model, from its files, each time (`handed`, `holds`): an
  earlier version, or a process that was cut off, may have written them.
  The reference that is handed out names this version's pages, whatever the
  saved one named; the one place that hands a saved review's references to
  a model lists them so, a few values at a time and each value once
  (`observationIndex`). The runtime's own reads need no pages (`read`, a few
  at a time where a list is read: `anchorObservations`). A list that its run
  no longer wants (the run was stopped, a planning page failed) is not
  looked at further and not written; a page whose check of its comments was
  cut short so is taken as it is, since a quote that was not found then says
  nothing, and no correction is asked for a plan that is given up. An
  observation whose arguments cannot be stored is left out of the list like
  one whose output cannot be handed out.
  Between a put and the end of its run a value is what the put made it, and
  is not looked at again when a reference is handed on within the run (the
  retry of a stage, the continuation of a planning page), nor put again
  where the run puts the same value once more (`putOnce`, for a run's
  payloads and for what its sessions' tools returned). Nothing that writes
  those files meanwhile makes them wrong, for two reasons that are not one:
  an earlier version creates its files exclusively, the object under the
  very name this version uses and the pages under its own, so it writes
  into no file that is there; and this version, also in another process
  that works on the same saved review, replaces a file in one step with the
  same content.
  This process does not clean a run's data up before its command has ended.
  Another process that shares the state directory can (it knows only its own
  commands, a known limitation); the command whose data is gone then fails,
  which no look before a reference is handed on would cure.
  Keep no mark that says a store, or a value of a saved review, is ready.
  An object is what its name says by its bytes, not by the text they decode
  to, and a value is the text a file can hold (no lone surrogate), so that
  object and pages are one value. Derive pages only from such an object;
  where the object is damaged or gone and pages are complete, of this
  version or of an earlier one, write the object again from them, after
  its pages, as a put does. Replace a file in one step. A value that cannot be made ready is not handed out,
  and the others are not held back for it: opening a store looks at its
  directory alone and never fails for one value. A file that a reviewer
  reads in several windows is one observation, known by its tool, commit
  and path, and saved once.
- When a run ends, delete its sessions except the one holding the report or
  draft (a comment run keeps none; all stay
  while debugging or after an unconfirmed abort).
  Choose the sessions to delete the moment the run ends, before any await:
  from then on a command typed in one is refused. Put every session on record
  before deleting it, those to delete apart from those kept, and remove a
  review's record only after its sessions were dealt with, so that a process
  ending during a cleanup forgets none and the next one knows which are still to
  go. The conditions: [A run's sessions, and their
  deletion](../ARCHITECTURE.md#a-runs-sessions-and-their-deletion).
- The private state directory is AZPR's own (`privateDirectory` in
  `store.mjs`): a directory of this user that no one else can write to, and
  so are the directories it keeps directly in it, none of them a link; the
  state directory itself may be reached through a link a person made, a
  fallback of the predictable name may not, and one that is not this user's
  own gives way to a private one. A record of a run, a record of sessions and a saved
  review that a load or a recovery reads are each a regular file of this
  user's that no one else can write to (`readOwn`): a file someone else put
  there while the directory was open is no record of AZPR's. What such a file
  names of data is not taken for unreferenced, so that a review that is not
  loaded keeps its data (`sweep`). A record is acted on
  only as this version writes it and as a run is (`usableRun`): a check has
  no stage, a stage is a session of AZPR's roles and neither the
  conversation nor the session the receipt goes to, the fields that decide a
  receipt have the writer's types, and an identity is one `processIdentity`
  makes. The records of runs have a directory of their own; where it cannot
  be made, or is not AZPR's own, no record of a run is read or written and
  the rest of the store works as before.
- A run is on record from its start until its cleanup is done
  (`runs/<id>.json`, `recordRun` in `runtime.mjs`): the run, where its
  receipt goes, the place (directory and workspace), the process (pid, and
  where Linux says them its start time and boot, and the host name), and
  every private session with its role, label, attempt and status. Its first
  write creates the file only where none of that name exists, and STARTED
  waits for that write; a session's prompt waits for its write, and a run
  stopped meanwhile sends none; writes go one after another, and none follows
  the record's retirement. It is retired after cleanup and any
  [counter save](../DEBUGGING.md#performance-counters), before the run
  chooses the current review, so that nothing is
  awaited between that choice and the receipt but its save: it goes where
  every session the run created that is still there is on another record (or
  sessions are not deleted), and otherwise stays, marked as ended. Where a
  session was prompted while no write named it (the record could not be
  made or written), the receipt says so.
- The next load at a run's place deals with a run whose process ended before
  its receipt (`recoverInterrupted`), once, as a job an unload waits for: only
  a record of this place and machine, of a process that ended (its pid is
  gone, or its boot or start time is another). Where only the pid can be
  compared and it is taken, or the identity cannot be read, the record waits.
  The run is claimed by a rename that carries the claimant, so that one
  loader deals with it, and the claimed record is read again: what its
  process wrote last decides, where it is still that process's run. What owns
  sessions is read from disk then (the run's review and every record of
  sessions); where any of it cannot be read nothing is decided, and the claim
  is given back under the run's own name (never over a record of that name),
  as it is wherever the run cannot be dealt with whole. Sessions that the run's
  review keeps (its report sessions) or another record owns are left to them;
  the others, with what an earlier recovery of
  the run left on its records (`<id>i`, which a
  pass leaves alone while it sees the run claimed), go on those records by the loader's
  settings, closed to commands before they are written, like those of a run
  that saved no review. What the run chose to delete (a session of the run
  that its review lists as closing) and what an earlier recovery recorded as
  still to be deleted are deleted also while debugging, where the loader
  deletes sessions at all.
  Then the claim goes, and INTERRUPTED goes where the receipt would have gone,
  except for a run marked as ended. It says no more than the record and the
  disk do: a stage's status where the record has it, a saved review by its
  ID, sessions as gone or as still there. A state directory shared by
  machines, by profiles with other databases or across PID namespaces is not
  told apart, and a record that a machine lost with its power is not there.
  The conditions: [A run whose process
  ended](../ARCHITECTURE.md#a-run-whose-process-ended).
- A receipt names what its run could not save, as it stands when the receipt
  goes out (`unsavedOf` in `runtime.mjs`): each change of the run to a review
  (the review itself, its preview, its publication record, its use as the
  current one) that no save of the whole review that started after it carried,
  whichever command made that save; a source review that has no copy on disk;
  and a run that its record did not cover.
- A session leaves the records only when it is gone: a confirmed deletion, or
  OpenCode's error for a session that does not exist, by either name it has
  had (`isSessionNotFound` in `host.mjs`). What is still to be deleted outside a
  saved review is on a retry record, apart from the sessions a run keeps on
  purpose; it takes no commands, also after a restart, and a background pass
  tries it again after every run and at load, leaving a run whose command
  has not ended to its own cleanup. Deal with a run's records together, so
  that neither list replaces the other, and never make a receipt wait for a
  pass.
- Never delete a session a command needs: the one it answers in, until its
  last notice is out, and its run's conversation and stage sessions. A session
  that is still there after the cleanup is its review's own again. A deletion
  OpenCode never answered may still be carried out: that session stays among
  `closingSessions`, closed to commands also after a restart, and the run that
  asked for the deletion puts it on a retry record of its own (`<id>u`), which
  the pass after every run and at load tries again until OpenCode says it is
  gone; where that record cannot be written, the run's record stays, marked as
  ended, and a later load deletes what the run chose to delete. Nothing else
  goes by what a review's record lists as closing but the review's eviction,
  which takes all its sessions: every process saves the whole review from its
  own copy, so the record on disk can be an older copy that names a session a
  cleanup gave back since. The conditions: [A run's sessions, and their
  deletion](../ARCHITECTURE.md#a-runs-sessions-and-their-deletion).
- Never evict a review, or an unfinished run's record of kept sessions, before
  the command working on it has ended: its run, a comment run's last steps,
  and after a review its cleanup, its receipt and the start of the comment
  step it hands on. A save of an evicted review must not bring its record back.
- Follow the [performance counter rules](../DEBUGGING.md#performance-counters)
  for observations, local writes, cleanup and retention.
- Diagnostics are opt-in and never record reasoning, headers or provider
  configuration.
