# Reviews made with `--since`

Design rules of AZPR for one area. [AGENTS.md](../../AGENTS.md) holds the rules
that apply everywhere and lists the other areas' files: read it first.

Read with it: [Publication](publication.md) for publication itself; [Terminal
panel](terminal-panel.md) for the steps the panel may offer, the next round's
among them.

**A review made with `--since` builds on an earlier one; a command without it
does what it did.**
- A stated limit: a change of the target branch between reading the PR and its
  iterations is not seen by that run.
- Whether the lines an earlier finding quotes moved decides nothing of what
  became of it. It decided all in 0.6.0 to 0.7.2: of 57 findings on unmoved
  lines 37 were fixed, by a change elsewhere, and of 136 on changed lines 13
  were not finished (193 findings of this project's own reviews, measured on
  2026-12-23).
- A stated limit of what the fix check is given: what is not given is not
  locked away. Its session may read its own run's data directory.
- A changed line is a necessary condition, never a proof: every text that says
  "fixed" says that a model read the code, that nothing was run and that
  nothing verified it.
- A stated limit of that condition: a file for which Azure DevOps' list of
  changes gives no pair is compared with what stands at its path in the other
  version, also where that is another file. A deleted file then shows less
  than was removed, and one that was renamed onto that path, where there is
  no list, more than was changed.
- A stated limit: where no finding wrote the name of a retired finding that
  holds publication (a model's name in the disclosure, say), there may be
  nothing to exclude to lift the hold.
- Say the limits of `--since` where it is described, these among them: a
  correction that the check and the reviewers misjudge alike is called fixed,
  and nothing judges whether an earlier finding was right.
- Never add state to settle whose comment a thread holds: that is a change to
  the publication of every review.

**Every completed review says whether the PR can be wrapped up; the program
counts it, and it is no approval.**
- A stated limit: where someone opened a thread with a copy of a comment, its
  hidden marker included, and the comment itself no longer carries it, AZPR can
  take the copy for its own.
- The link to a comment on the PR's overview names the second the comment was
  posted in, as that page does, only where no other comment of the PR has
  that second: the page marks them all and stops at one, and a person could
  close the wrong one.
- A bare address after the colon of a Chinese report is no link in OpenCode's
  terminal: Markdown takes one for a link only after a space or one of a few
  signs. A stated limit: an address of more than 512 bytes is text to copy
  there, no link (measured on 2.5.0 and 2.6.7).
- Say the limits of that answer where it is described: nothing verified the
  findings, a review can miss a defect, "fixed" is a model's reading, a change
  can break code it does not touch, which is then reported on unchanged code,
  and what is pushed after the review ended is not seen by it.
