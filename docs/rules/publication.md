# Publication

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Reviews made with `--since`](since.md) for the comments of such
a review; [Terminal panel](terminal-panel.md) for the steps a preview offers
and the word they carry (`--seen`); [Authorization](authorization.md) for
which review `/pr-comment` acts on.

A rule below that ends in "The conditions:" and one or more links is stated
here in short. Each linked section holds conditions of the rule that this file
leaves out: the cases it lists, its exceptions, the host versions it rests on,
its stated limits and the reasons it gives. They are part of the rule: read
each linked section before changing or reviewing anything the rule covers and
before describing what it guarantees. Change a condition wherever it is
written, and write a new one there, not here.

**Publication is idempotent.**
- Read the PR's head once before writing; skip existing markers; save each
  result immediately; read markers back. Where the head is the reviewed
  commit, every item is sent as planned, each with the request it always made.
  Where it moved, a person's publication places each inline item that is to
  be sent on the head it read, after the markers on the PR and the earlier
  attempts were looked at (`placeComments` in `comment-work.mjs`): its file
  is read at both commits under the saved path, and its saved range is sent
  on the lines it maps to only where every line of
  it is unchanged, the lines stay consecutive and its text is the same
  occurrence of a text that occurs as often as before; a comment for several
  places also needs every place it lists unchanged on the same lines, since
  its text names them. Any other item is `CHANGED`: nothing is sent and no
  attempt is recorded for it, its row says why, and every publication decides
  it again. A read that fails for another reason than a missing, binary or
  too large file fails the item instead. The attempt record of a placed item,
  whose write must succeed before anything is sent, names the head and lines
  it is sent on; a later row of that same thread or attempt keeps them, and no
  other is given any. What a person approves in
  a preview is its items' text: a publication to a PR that moved may post
  fewer of them, never more and never other text, and its receipt says which
  and why. The status counts the items delivered, found or failed; a
  `CHANGED` item is none of them and does not start publication. The head is
  read once: a push after that read is a stated limit, as is a thread that
  Azure DevOps puts on another iteration than the one of the head it was sent
  for (no iteration context is sent). The summary names the reviewed commit
  under its index, since the places it lists are that commit's. Posting a saved preview runs no
  model: it reads neither the model catalog nor the private agents (the step
  that follows a review made with `--since` by itself reads both, since it may
  have to plan: see that review's rules). Re-running is safe. The PR's
  status stops nothing: a completed or abandoned PR (merged before its review
  was commented on, say) is checked, reviewed and commented on like an active
  one, and the check and the publication receipt name that status.
  The conditions: [Comments](../ARCHITECTURE.md#comments) and
  [Publication](../COMMENTING.md#publication).
- A publication first records, in the plan's order, what needs no request:
  an item whose marker is on the PR, one an earlier attempt created, and one
  whose earlier attempt has an outcome still unknown; and it saves that
  before it reads or sends anything else. So the order of the requests, and
  a halt or a stop among them, changes how no such item is recorded. It
  sends the others one at a time, each create answered before
  the next, in an order of its own (`sendingOrder` in `comments.mjs`): the
  inline comments in the reverse of the order of the rows of the plan's
  summary index that their findings stand on, and the summary last, since the
  Azure DevOps web Overview lists newer threads first. The rows are the ones
  the summary was rendered with (`summaryRows` in `attribution.mjs`: the
  findings as a person adjusted them), the whole index's also where only
  some items are sent; a
  comment's row is that of the finding it stands at (`findingId`), also for
  one defect at several places, whose other places keep rows of their own. A
  comment with no row, and every comment of a plan without a summary, goes
  first. The order is the sending's alone: the plan, its ordinals and
  markers, the preview and each item's request stay as planned; a receipt
  lists the ledger in the plan's order (`publicationEntries`), the rows of an
  earlier plan after it, and so the list of comments a moved PR did not
  place. Never derive the order from a comment's text or the summary's
  Markdown. What the Overview shows is the host's, and AZPR controls only the
  order of its requests: the Overview follows it for the threads one
  publication creates where each create lands in the order it was sent (one
  whose outcome was unknown, `UNCERTAIN`, may land after the summary). A
  thread someone replies to or changes may move, and AZPR writes nothing to move
  a thread. The conditions: [Comments](../ARCHITECTURE.md#comments) and
  [Publication](../COMMENTING.md#publication).
- Automatic publication (`afterReview: publish` or `--publish` after the PR
  URL) follows only a COMPLETE review with findings to comment on that nothing
  stopped, and posts nothing, not even the summary, where the head it reads is
  not the reviewed commit: the preview waits for a person. It posts item by item: an item whose text has an `@<…>` mention,
  an image, HTML that embeds content, runs a script or hides text, or a `javascript:`,
  `vbscript:`, `data:` or `file://` link (mentions and script links also after
  decoding escapes and character references, script links also without tabs
  and line breaks) waits for a person, and the
  receipt names it; ordinary links are posted, and literal code is skipped
  (except for mentions) only where every reading of the Markdown agrees. A
  plan that would post only a
  repeated summary (every finding skipped as already discussed on the PR) is
  `NOTHING_TO_POST`. Its checks are deterministic and prefer a false alarm;
  never relax them to model judgment. Commands the user types keep their
  behavior.
- Inline markers are stable (PR, path, normalized anchor, ordinal); do not put a
  review ID or model wording into them. A comment for several places has a
  marker of its own instead, which also takes its other places (see below).
  A marker on the PR is the thread's whose opening comment holds it
  (`markerPlaces` in `azure.mjs`: comment 1, or a comment without a parent
  where the comments carry no number); a reply that quotes it decides only
  where no opening comment does, whatever order Azure DevOps lists threads
  in. Where two opening comments hold one marker (a thread someone opened
  with a quote of AZPR's comment, say), the first one listed counts.
- A person's adjustments (`/pr-comment [review-id] --exclude`, `--severity`,
  `--reset`) change only the findings handed to comment planning, and what a
  preview says is left of them ([wrapping the PR up](since.md)), never the
  review record or a prompt file; the planner input carries `adjustments` only
  when some exist, so unadjusted reviews plan exactly as before. A review
  adjusted once is posted only from a preview planned after its latest
  adjustment (an adjustment drops the earlier preview in the same save) and is
  neither adjusted nor planned again once its publication started. That save
  and the new preview's save must succeed; never let a failed save report an
  adjustment as applied. Text the runtime renders that names an excluded
  finding, or a finding merged into one (through every link of a chain),
  holds publication. Items an earlier
  publication already put on the
  PR are skipped as always; its receipt names those whose text differs, since
  posted comments are never changed.
- A command that a text of AZPR's gives as an example of adjusting findings is
  one that AZPR takes: a review's receipt and report and a preview give those
  of `adjustExamples`, which name findings that this review can publish and
  repeat what is saved, since each list replaces the saved one. Both take
  findings whose level nobody changed, and the first leaves one of those to
  the second: typed one after the other, neither takes back what is saved or
  what the other did. Where fewer than two such findings are left, both are of
  one finding. Where no finding is left, and in a preview once the review's
  publication has started, none is given. An example is of the moment its text
  was made: a command that saves or posts something afterwards is not known to
  it.
- The receipt of a comment run that failed names `--publish` as its next step
  only where that run was to post, or where the publication of an adjusted
  preview has begun, since nothing else goes on from there. A run that was to
  plan a preview can end beside an earlier one, which nobody asked to post.
- Comment planning pages run side by side, so nothing a page sees or produces
  may depend on which page finishes first: only the first page writes the
  summary note, each page keeps its own continuation state and evidence, and
  pages are assembled in page order (ordinals follow page order).
- One defect made at several places is several findings and may be one
  comment. Whether findings are the same defect is the planner's judgment (a
  grouping pass before the pages, then the page that writes the comment).
  Where the comment stands and what it lists is the runtime's: a comment for
  one finding stands in that finding's own file (a quote of another file is
  another place, sent back to the planner), a comment for several places at
  the finding whose lines hold the anchor, and under the planner's text the other
  findings' own locations (`renderOtherPlaces`), never locations a model
  wrote, as a plain list (nothing collapsed or linked: automatic publication
  holds text that hides). Settle the groups before the pages are made, so
  that no page depends on another; a grouping pass that fails costs only the
  grouping, and a stopped run starts no page. The review keeps every finding:
  each place keeps its row in the summary index, its ID and its adjustments.
  The list is read back (`listedPlaces`) only to tell a later plan which
  places a thread says it covers (`alsoAt`), as the start of a thread's text
  tells it: nothing is posted or skipped because of it. Read it only in the
  form the runtime writes: in the comment that opened a thread on a file and
  carries AZPR's marker, under the list's own heading, in rows of a place and
  a finding ID, followed by nothing but the attribution and the comment's two
  markers; a reply that quotes such a comment says nothing about its thread,
  and a planner's text that writes the heading is refused. Change
  `renderOtherPlaces`, the form of `commentAttribution` and `listedPlaces`
  together (a test reads back what the first two write), and list only a
  place that reads back as it was written (`listablePlace`).
  The runtime checks only the rules of a combination (`repeatProblems` and
  the page: one severity, high or medium, different lines that changed files
  have in the HEAD text the runtime read, an anchor found in that text,
  within the file and on the lines of exactly one member); it never combines
  findings by itself, never chooses between two places an anchor touches and
  never proposes a group from how alike two texts are. The grouping pass has
  one answer and reads its findings inline: no continuation, no reference it
  would need a tool for; it is asked only about findings that could share a
  page with another one (`pairable`), and no file is read ahead of the pages
  for any other. The files it needs are read a few at a time, like the
  pages'.
- A comment for several places is a comment of its own, so it has a marker
  of its own (`sharedMarker`: PR, path, normalized anchor, the other places,
  ordinal). Publication, its ledger and its attempt records know it by that
  marker alone and skip it only when that marker is on the PR: the comment
  found there is then this very comment, and a receipt never has to work out
  what a posted comment covers. Never infer that from a comment's text, a
  thread's position or an attempt's record, and never give publication a
  second marker to go by. A comment for several places and a comment for
  one place do not find each other by marker, so planning keeps them off
  each other's quoted lines (`occupiedLines` in `comments.mjs`, with the
  markers the PR had when planning began; the prompt says so too): the
  shared comment carries a second marker for this, made of the PR, its path
  and its quoted lines only (`linesMarker`), which nothing but that rule reads.
