# Reviews made with `--since`

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: the general rules in [AGENTS.md](../../AGENTS.md) on finding
IDs, duplicates, the rating and when a review is COMPLETE, to which this file
adds what holds for an earlier review's findings;
[Publication](publication.md) for publication itself;
[Authorization](authorization.md) for the conversation's current review, whose
PR a command without a URL takes; [Terminal panel](terminal-panel.md) for the
step that sends the next round's command.

A rule below that ends in "The conditions:" and one or more links is stated
here in short. Each linked section holds conditions of the rule that this file
leaves out: the cases it lists, its exceptions, the host versions it rests on,
its stated limits and the reasons it gives. They are part of the rule: read
each linked section before changing or reviewing anything the rule covers and
before describing what it guarantees. Change a condition wherever it is
written, and write a new one there, not here.

**A review made with `--since` builds on an earlier one; a command without it
does what it did.**
- `/pr-review <URL> --since` (also `/pr-deep`, `/pr-quick`) reviews what
  changed since the latest saved review of the PR, carries the files that did
  not, and checks what became of that review's findings: the stages, prompts,
  tools and model snapshot of any review, on fewer files, and beside them one
  stage more, the fix check (`fix-check.mjs`). What decides
  it is `since.mjs`. A command without the flag gives every model and Azure
  DevOps what it gave before there was one. What it tells a person names the
  flag where they go on with it: its usage errors, the receipt of a review
  that left files out, and what every completed review says of wrapping the PR
  up (below). After the URL come at most `--since` and one comment
  flag, in either order. Without a URL (`/pr-review --since`) the PR, and only
  the PR, is that of the conversation's current review; a URL after `--since`
  is refused, so that a URL a person typed never becomes context for another
  PR's review. The STARTED notice names the PR the run took.
- The earlier review R is chosen by the program, never by an ID
  (`earlierReview`): the COMPLETE review completed last among those this
  process holds, in any conversation, that are of this pipeline, this PR and
  this mode and were made with the reviewer list, the rating and the output
  language the settings give now. Older ones are not tried in its place: the
  one chosen is the latest of that kind whatever else its record holds, and
  one without its changed files or its findings is refused (`unfit`), never
  passed over. What the run needs of R is copied when R is chosen, before
  anything is awaited (`earlierCopy`); R's record is never written, nothing of
  R is read after that, and R stays what its conversation has.
- Where a review cannot be built on R, none is made, and never a review of the
  whole PR in its place: the run ends `INCOMPLETE` before any model session,
  saves nothing, and its reason says what was found and gives the command that
  reviews the whole PR, with the comment flag that was typed (`SinceRefusal`;
  the cases in the order `prepareSince` asks them: no such review; R cannot
  serve, as with a record without its files and findings, an incomplete file
  list or coverage that is not known per pass and not whole; another target
  branch; a snapshot whose list is incomplete or gives a path in two entries,
  or that has no merge base; iterations that do not fit; no comparison of R's
  commit with the source's, as where a force push replaced R's commit and
  Azure DevOps no longer has it; a list of R's iteration that gives a path in
  two entries or is not the one R saved; an incomplete comparison of the two
  iterations; a file of R's list, or one that a finding of R's is on, that was
  renamed since; the PR at R's commit, no file left to review and no finding
  left to check). A request that `--since` needs to decide these and that fails
  is none of them: the run fails like any Azure DevOps failure before the
  sessions, and can be run again. A rebase or a force push is a push like any
  other: R's commit need not be in the source's history, since what is decided
  here rests on the lists of the two iterations and on the bytes at the two
  commits, never on history. A stated limit: the PR and its iterations are two
  requests, and a change of the target branch between them is not seen by that
  run; its files are still decided by the two witnesses below, its record names
  the target it read, and the next `--since` refuses.
- A file is carried only where two witnesses call it unchanged and R covered
  it in every pass (`reviewScope`): its entries in the change lists of both
  iterations have the same fingerprint (`sameFingerprint`: path, change types,
  earlier path and the object IDs Azure DevOps gives), and Azure DevOps'
  comparison of the two iterations names it nowhere. Every other file is
  reviewed now, by every pass, as a full review reviews it. A list that
  `--since` relies on is complete only where each of its pages says so
  (`endsPlainly`); a review without the flag reads the same pages by the
  earlier rule. The fingerprints stay where no model input is made from
  (`listingOf`), and only a run with the flag is given them (`listing`): a
  run without it builds none. A list that Azure DevOps cut short and still
  ended plainly is taken for whole: a stated limit.
- Where a file of R's list is not in the PR's now (its change was taken back,
  or an added file was deleted again), no file is carried, and every one is
  reviewed again by every pass: what left can break a file that did not
  change, and no reviewer is given what is not in the PR. Only that changes:
  R's findings are checked as ever, those on that file too, and new findings
  on code that did not change are marked as ever (`sameCode` is asked with the
  coverage R has). The run's progress line says why; the record and the
  reviewers' input do not. A file that was renamed is the one case that is
  refused: where the PR's list or the comparison of the iterations names a
  path that left together with another one that the PR's list has and that is
  not as R's list gave it (Azure DevOps also names files as renamed from one
  another of which none changed). The same problem would be reported at the
  new path while what is known of it stands at the old one, and the duplicate
  check compares one file. So it is for a path outside R's list that a finding
  R reports is on at HEAD: a file can have left in an earlier round. A move
  that Azure DevOps lists as a deletion and an addition cannot be told from
  two changes of their own and is a file that left: a stated limit.
- A finding that R reported leaves N's findings only as fixed; no other change
  retires one. It keeps its ID, its level and a person's word on it, and says
  which review it was carried from (`carried`) and where a reviewer last
  reported it (`origin`: review, commit and place, `originOf`). Its state in N
  is one of four (`check.state`): still there (`open`), partly fixed
  (`partly`), cannot tell (`unclear`), which counts as not fixed, or `fixed`.
  What decides is one of three things: the record, where nothing can have
  changed (`knownState`: a finding whose origin is N's own commit is still
  there; where nothing was pushed since R, R's word stands, but for a "cannot
  tell" that another check of the finding could settle); a session of the fix
  check otherwise; and then what this run's reviewers report. Whether the
  quoted lines moved decides nothing. It decided all in 0.6.0 to 0.7.2: of 57
  findings on unmoved lines 37 were fixed, by a change elsewhere, and of 136
  on changed lines 13 were not finished (193 findings of this project's own
  reviews, measured on 2026-12-23).
- Where a finding stands in N is settled before any session starts, apart from
  its state (`carryFindings`, `placed`). Its lines count as known only where
  they are shown to be the same lines. Which file a finding is on is Azure
  DevOps' word: where the lists give a reason to doubt which file its path
  holds (`replacedFiles`: a rename onto or from the path since R, or entries
  that do not agree on its earlier path), no line of it is known, and a file
  that the later list holds there is reviewed now. On a file with the same
  fingerprint the lines are the ones they were; otherwise publication's mapper
  (`rangeMapper`) follows them, and they are known only where every line is
  unchanged, the lines stay consecutive and the text is the same occurrence.
  On the target's side they are known only where the base or the file's
  fingerprint is R's. Where a push took the PR back to the commit a finding
  was reported at, the finding stands where it was reported (`origin`),
  wherever it stood since: the same commit has the same lines. One that was
  reported on the target's side stands there only where the base is known to be
  the one the PR had then, and is followed like any other where it is not. A
  finding without known lines takes a place the check names for what is left,
  held to the rule for any finding's location, or else its file without lines:
  it then gets no inline comment and stays in the summary. A read that fails
  ends the run: no place is given up because a read failed, so a file counts as
  gone at a commit only where Azure DevOps says that no item is at that path
  there (`noSuchFile` in `azure.mjs`, the word `--since` gives the mapper),
  never for a 404 of the commit or the repository. A row of R that needed
  information is retired, as is one whose location names no file, which no
  review saves, and a merged one goes with the finding it was merged into.
- The fix check is a stage of its own, in the one pool of the reviewers'
  sessions, with the mode's first reviewer model. A session holds findings of
  one origin, at most 20 and at most 60,000 characters of their texts (a
  longer one alone), in the order of their places (`checkTasks`); one that
  fills its context or reaches the output limit is split in half while it
  holds several. It compares the origin's commit (its tools' `base`, labelled
  so) with N's (`head`), and is given the findings' texts and places there and
  every entry that Azure DevOps lists as changed between the two. Where the
  origin is older than R and that list cannot be had, was cut short or did not
  end plainly, the check runs with what there is, and is told so. Nothing else
  is given to it: not the PR's title, description, commit messages or
  discussions, not a person's context, a level, R's ID or states, or what this
  run reports. Its tools are the reviewers' without the discussions, and never
  a shell, whatever the setting says (`roleShell`). No other model is told
  that a review was made with `--since`, what R is, which findings are R's or
  what the check said; of a partly fixed finding the comment planner is given
  what is left as its text (below). A stated limit: what is not given is not
  locked away. The session may read its own run's data directory, where like
  most private sessions it finds what the run hands it by reference.
- "Fixed" and "partly fixed" are the model's judgment, and the program holds
  each to one thing it can show (`citedChange`): at least one range of lines
  the check names holds a line with text that is new at N's commit (`head:`)
  or gone since the origin's (`base:`), by a comparison of the file's two
  versions, in a file that the same session's tools showed at that commit. The
  two versions are the ones Azure DevOps' list pairs, so a rename alone shows
  no change; a file with no other version counts as new or gone only where the
  list calls it added or deleted. A file for which the list gives no pair is
  compared with what stands at its path in the other version, also where that
  is another file: a deleted one then shows less than was removed, and one
  that was renamed onto that path, where there is no list, more than was
  changed (a stated limit). Two versions that could not be compared show
  nothing; the next answer has them read anew. What the comparison shows is
  what the session is shown (`changedLines`), no finer: a line that only moved
  counts, and so may one whose neighbours changed places around it (a stated
  limit); past the comparison's limit a line counts only where its text stands
  nowhere in the other version. Line endings and a byte order mark are not
  compared, as no tool shows them: a correction of them alone is never shown
  (a stated limit). An answer that fails this, leaves a finding out, gives a
  field twice or, for a partly fixed one, does not say what is left, is asked
  for again in the same session within the usual budget. A corrected answer is
  read on its own, as at every stage: what it leaves out has no answer, and
  only one of which nothing can be used leaves the last usable answer
  standing. What stays wrong is "cannot tell" with its cause on record
  (`check.code`), and so is every finding of a session that failed. A failed
  check costs its findings' states and nothing else: neither the review's
  status nor its coverage changes, and a later `--since` checks again those of
  them that are still "cannot tell", also without a push. The receipt gives
  that command as it gives the one for files left out (`sinceCommand`), and
  says why the check failed where no session's line does (`checkFailures`); no
  warning says it, since those go to the comment planner. A changed line is a
  necessary condition, never a proof: every text that says "fixed" says that a
  model read the code, that nothing was run and that nothing verified it.
- No finding is fixed that a reviewer of the same run reported again
  (`settleChecks`): a new finding that the duplicate check merged into it, or
  that repeats it in every field, says so. Such a finding is still there
  whatever the check said, and its origin becomes N, so that no change made
  before can later stand for its correction. What an earlier review's check
  said of it is dropped: no check of N said it. It takes the new finding's
  text and place where the check had called it fixed or its own lines are not
  known; its level stays, and the rating's reason for that level goes with the
  text it was given for. One that is partly fixed stays that, with its text
  and origin. And
  where the comparison did not settle whether it was reported again (it
  failed, or a merge that was not applied names the finding or one of its
  group, or does not name two findings at all), a fixed one is "cannot tell",
  also where the same command checks it alone again, until something is pushed
  (`unsettled`). Only after that do the fixed ones leave the findings, with
  the rows merged into them.
- An ID names one finding along a chain of reviews: new findings are numbered
  after the highest number the chain has used (`since.lastId`, passed on also
  by a review that adds none), and what left the findings stays on record
  (`since.retired`; a fixed one with the check's reason and the lines it
  names), so an ID that a text names is a row of N or a retired one, whatever
  number of reviews lies between. Both are read from the record of a review
  made with `--since` alone (`madeSince`) and each by its form; what any other
  record holds under those names is nothing of a chain. A finding that was
  fixed and is broken again comes back under a new ID.
- All of R's reported findings, also those the check calls fixed, take part in
  the duplicate check as the findings of one source, under a label that no
  session of the run has: no two of them are compared again, no merge removes
  one, and where the check merges one of them with new ones the earlier one
  stays. A new record is an exact duplicate of an earlier finding only where
  it equals it in every field as written, its text holds no finding ID where a
  reference could stand, and no other earlier finding equals it too. The
  earlier one has one place for this: the lines it has now, or where it has
  none, those it had last (in R, or at its last report). The same words at
  another place are another record, so that no two places that a session
  reported become one finding. Every other repeat is the check's. The rating
  is given the new findings alone: an earlier one keeps its level.
- Coverage counts a carried file as R covered it, and N's own `fileCoverage`
  says so per pass, so that the next `--since` can build on N. A gap entry of
  R stays with the files of it that N carries. With no file to review N is
  COMPLETE without a reviewer, whatever became of its earlier findings; where
  no session of it holds the report either (nothing was checked, or every
  check failed), the receipt encloses it. The record's count of files reviewed
  now is of the files that a pass of this run reviewed, not of those the run
  was to review.
- Such a review's record is `method.version` 3 with `method.since`; every
  other review stays version 1. Version 2 is that of 0.6.0 to 0.7.2, which
  this version reads, plans, publishes and builds on: the origin of a finding
  such a record carried is what its row names (`carried`), since no earlier
  one is on record. `reviewMethod` takes either number only with such a
  record, and `sinceRecord` reads it by the form of each value; whether a
  record names the review it builds on and its commit is one rule for both
  (`namesEarlier`), so that a record is such a review for every rule and every
  text or for none. AZPR 0.5.0 to 0.7.2 list and show a review of version 3
  and never plan, adjust, publish or build on it: tests hold the rules those
  versions apply, word for word, against a record this version saves. An
  earlier finding's state and origin in a report are its row's own word, given
  only for a record that reads as such a review; a field of such a name that a
  model wrote in a finding is printed like any other field. The report's
  opening names every earlier finding under its state (below), and after the
  coverage the report lists each of them with what the check said, the fixed
  ones last, before the findings themselves (`renderEarlier`): the runtime's
  words and the check's stand apart in it. The section of other findings that
  N does not hold lists what R reported and left for another reason, and every
  other retired row, but for the fixed ones already listed, that the review's
  report names. It reads that report as `renderFinalReport` renders it, its
  own rows among it (`renderRetired` is given the rest of the text), so that
  nothing of it goes unread and nothing is read that it does not show: never
  keep a list of fields for it. A place that holds an ID names it too, which
  can list rows that nothing refers to. What the runtime puts under the report
  in the document it delivers (how the review was made, the comment commands)
  is not read. The method statement, the report, the receipt and the comment
  disclosure of such a review have words of their own: what this run did, and
  what comes from R. Nothing about a finding's state goes to the PR, but for
  what is left of a partly fixed one (below). The disclosure line of its
  comments is one more fixed wording that `commentAttributionLine` knows. N
  stands alone: once it is saved, nothing is read from R, which may be
  evicted.
- Its comments, kept small on purpose: N is given the rows of R's publication
  ledger that say an inline comment is on the PR, and the rows R was given
  itself (`givenRows`, `postedRows`). A row counts where the PR has its marker
  in the thread it names (`postedCover`). A finding that a counting row names
  is skipped by the runtime (`existing-thread`) and given to no planner
  session, and no comment of the plan takes a counting row's marker: only a
  comment that would take one moves to the first free ordinal (`reserved` in
  `assemblePlan`). No comment on the PR is changed or answered, whatever
  became of its finding. A partly fixed finding that has no comment yet is
  planned, grouped and listed in the summary by what is left of it, at the
  place it has now (`publishableFindings`); its own text, of which a part is
  done, stays in the record and the report. Everything else is planned,
  numbered and published as for any review; N's own ledger is not looked at
  when N is planned; and where N was given rows and the PR's threads cannot be
  read, nothing is planned (a review that was given none is planned without
  them, as every review made without the flag is; the disclosure of a review
  made without the flag is set before that read, as it always was, and that of
  a review made with `--since` after it, once it is known whether a planner
  session runs). R's adjustments are taken over for the findings of R that N
  holds. A review that ever held adjustments, a person's own or those it took
  over (`everAdjusted`, asked when its step takes the comment lock), is never
  posted by itself: the step only previews it. A preview that is held (below)
  ends as a held publication does. Past both, automatic publication of a
  review made with `--since` also ends `NOTHING_TO_POST` where no finding is
  new and no inline comment is planned (`automaticPublicationNothingNew`); its
  receipt names the command that posts the summary whichever rule gave the
  reason (`summaryWaits`), and a receipt that names that command is held to
  its preview like a preview's own (`REPLACED`): only a receipt of that status
  names it, and a step that was stopped after it found nothing new says what
  it found and names none. A receipt calls a plan saved only where this run
  planned it and a save carried it, and adjustments saved only where the
  review is on disk. The summary stays one per plan and names the findings
  reported new since R's commit; where the review reported new ones and the
  summary lists none of them (a person excluded them), it says that of the
  findings it lists, not of the review. A text that names a retired finding
  holds publication like one that names an excluded finding
  (`retiredReferences`), by the same reading of an ID, which prefers a false
  alarm (an ID at the beginning of a longer name counts). No adjustment gives
  a retired finding back, as `--reset` gives back an excluded one: the hold
  lasts while a text that names it is in the plan, and such a text goes when
  the finding that wrote it is excluded; where no finding wrote it (a model's
  name in the disclosure, say) there may be nothing to exclude: a stated
  limit. Both kinds of name are looked for in the rows of the summary's index
  as they are shown, the cells' escapes taken off (`indexAsShown`), so that an
  escape never makes a name.
- Say its limits where it is described. A line that only moved counts as
  changed, and a correction that the check and the reviewers misjudge alike is
  called fixed: the lines each fixed finding names are there for a person to
  read. That a reviewer reported a finding again is known only where one of
  this run reported it as a usable finding on the same side of the same file
  and the duplicate check recognized it; one that wrongly merges a new finding
  into an earlier one hides it behind that one's ID and level, and one new
  finding joins one earlier finding at most. A reviewer that wrongly reports a
  corrected finding keeps it open until its code changes again or a person
  excludes it. Nothing judges whether an earlier finding was right.
- The limits of its comments. A publication ledger knows a comment by its
  marker, and a marker is made of the path, the quoted lines and an ordinal,
  not of the finding: where the comments of two findings quote the same lines
  and the review was planned again in another order between two publications,
  a row can name the other finding, and N goes by the row (one inline comment
  missing, or one posted twice; the summary lists every finding that a person
  did not exclude). What is posted for R after N was made, N does not know.
  The step of such a review is prepared as a command that may plan, so it
  reads the model catalog and pins the agents also where it then only posts a
  saved preview. Never add state to settle whose comment a thread holds: that
  is a change to the publication of every review.

**Every completed review says whether the PR can be wrapped up; the program
counts it, and it is no approval.**
- One function decides it (`wrapUp` in `wrap-up.mjs`), from the review's
  record and a person's adjustments of it and from nothing else. The opening
  of the report (`renderWrapUp`), the receipt's notice and the note of a
  preview (`wrapUpLine`) word its answer and decide nothing: never let a text
  come to a verdict of its own. The preview's is made anew with the
  adjustments of that moment; the report keeps the review's. The line names
  the commit it is about, since a preview can be read long after. The
  program's words and a model's stay apart: what a check says is left of a
  finding is quoted in the opening as literal text.
- No model is asked, and none of AZPR's is told: neither the words nor the
  facts of the record that they are made of reach a request
  (`tests/unchanged-inputs.test.mjs` holds the requests of whole runs to the
  bytes of the version before it). Nothing of it is ever posted to the PR. It
  says that the PR can or cannot be wrapped up, never that it is approved, has
  passed or is free of defects, and the receipt keeps "None of these approves
  the PR".
- In the way are, of the REPORTED findings that no person left out and at the
  level in effect (a person's, else the review's): every high one, and every
  medium one but those on unchanged code (next). A partly fixed one and a
  "cannot tell" count like any that is not fixed. So are changed files that no
  pass reviewed; a list of the changed files that is not shown to be whole
  (`final.listWhole`: it is one iteration's, and its pages led to a plain
  end); a source that moved during the review; and a last look at the PR that
  failed, since nobody knows then whether it moved. Everything else is listed
  beside it: medium ones on unchanged code, low ones, those a person left out,
  how many need more information, and that a reviewer named work it had not
  finished. A target branch that moved and a PR that was completed meanwhile
  are not in the way. A record that does not hold these facts (0.8.0 and
  earlier did not save them) gets no word of it, and so does a review that is
  not COMPLETE.
- A new finding on code that this round's commits did not change was there to
  be found before; whether it belongs to this PR's work is a person's call, so
  a medium one is listed and only a high one is in the way. It takes evidence
  (`sameCode`, `markUnchangedCode`): something was pushed; the finding names
  lines of a HEAD file that R listed and every pass of R reviewed; the lists
  give no reason to doubt which file its path holds; and its lines stand at X
  as they are, with the three lines on each side of them or as near to the
  file's beginning or end, by publication's mapper. Of reports that were
  merged into one finding each has to show it. Whatever does not, a read that
  fails too, counts as changed. The mark is the commit it was shown for
  (`unchangedCode`, on the row and never in the finding), and each later
  review shows it anew for its own commit: for the finding's own lines, where
  the program found them again at Y, and for those of every report merged into
  it. A place that a check or a reviewer names instead shows nothing of them.
  Once lost it does not come back. A mark for another commit than that
  review's counts for nothing, and neither does one in a record without a
  round: 0.8.0 copies rows whole. A marked medium finding is in the way all
  the same where its check says "partly" or "cannot tell", or said anything
  but "still there" of one that a reviewer then reported again.
- The round is the record's own (`method.since.round`, `roundOf`): a review
  made without the flag is the first of its chain, one made at a later commit
  than R's is R's round and one more, and one at R's commit is R's round. R's
  record alone says it; older reviews are not walked back to, since they are
  evicted. A `--since` review of 0.8.0 or earlier says no round: it is at
  least the second, or the first where its commit is that of the review it
  builds on, and the "or later" stays along the chain (`roundAtLeast`).
- A comment on the PR that can be closed is named, for a person to close: AZPR
  closes, answers and changes none. It is one that N knows from R
  (`since.comments`) and all of whose findings the chain found fixed
  (`fixedComments`; a merged finding goes with the one it was merged into), on
  a thread that is active or pending and whose opening comment is still there
  with its marker (`openThreads`; a marker that the opening comments of two
  threads hold is nobody's). The PR's threads are read for it once, and only
  where there is such a comment; a read that fails is said and changes nothing
  else. The report links each thread and says what "fixed" rests on, a model's
  reading in this round or an earlier one; the receipt counts them. Stated
  limits: a comment that quotes the lines of another can be known under the
  other's finding, as above; and where someone opened a thread with a copy of
  a comment, its hidden marker included, and the comment itself no longer
  carries it (its thread deleted, its text edited), AZPR can take the copy for
  its own.
- The link to such a comment (`threadPage`, from what `threadPlaces` put on
  record) goes to its file in the PR's Files tab, which chooses the thread by
  its ID, where the PR changes that file and does not delete it: for a path
  that is not in the PR, the tab shows nothing. Any other comment is linked on
  the PR's overview. That page scrolls once, by the heights it expects the
  comments above to have, and can stop short of one that stands below long
  comments, so the link adds the second in which the comment was posted, which
  is the name the overview gives it. Nothing is added where the date cannot be
  read, nor where another comment on the PR has the same second: the page marks
  them all and stops at one, and a person could close the wrong one. The report
  writes the address between `<` and `>`: Markdown takes a bare one for a link
  only after a space or one of a few signs, and the colon of a Chinese report
  is none of them, so OpenCode's terminal opened nothing there. Stated limits:
  Azure DevOps documents no address of a thread, and these are the ones its own
  pages write; a push while the review runs or after it can take the file out
  of the PR; on a phone the Files tab shows the file and not which comment is
  meant; AZPR can post more than one comment in a second, and an overview link
  then has the thread's ID alone and may stop short; and in OpenCode's terminal
  an address of more than 512 bytes is text to copy, no link (measured on 2.5.0
  and 2.6.7), which a long path can come to whose characters are encoded.
- How to go on is one command, written in one place (`sinceText`): the
  review's own with `--since` and the comment flag that was typed, or, where
  `--since` could not build on this review (`unfit`) or the list of files was
  not whole, the same command for the whole PR. Where only something is in the
  way that nobody looked at, it says that nothing has to be pushed first. The
  report's short command is given with the PR it takes without a URL, that of
  this conversation's current review; the opening does not say that this
  review is the current one, since a report is written before its review has
  ended and a person can use another one meanwhile. That a finding can be left
  out is said without a command: the comment commands stand at the end of the
  report and of the receipt, with what they act on, and a list written here
  would go by adjustments that a person may have changed since.
- Say its limits where it is described: it counts what this review found and
  could settle. Nothing verified the findings, a review can miss a defect,
  "fixed" is a model's reading, a change can break code it does not touch,
  which is then reported on unchanged code, and what is pushed after the
  review ended is not seen by it.
