# See a review before installing

The terminal panel on this page was recorded with the 0.5.8 release candidate
on 2026-12-04; the Azure DevOps captures, the adjustment of findings and the
setup dialogs with the 0.5.7 release candidate on 2026-12-02. The earlier recording further down was made with AZPR 0.1.0
and the illustrative example with 0.4.6; each section names its version. A
review is made differently since 0.5.0:

| | In the earlier recording (0.1.0) | Since 0.5.0 |
| --- | --- | --- |
| Who reviews | A functional and a risk reviewer, then a verifier that confirmed or rejected their findings | One or more independent reviewers, each checking its own findings against the source; then a duplicate check and a severity rating. No verifier |
| Finding IDs | `F-1` and `R-1` by reviewer, `V-1` for the verifier's additions | `F-1 … F-n` for the whole review |
| Disclosure line of comments | `AI-generated review; not human review or approval. Models: …` | The same, with the method named: `Review method: findings checked by their reviewer against the source, no separate verification.` |

Where a caption below speaks of verified or confirmed findings, it describes
what that version did. No finding of a review since 0.5.0 is verified after
its reviewer, and its report and comments say so. Since 0.5.7 the panel names
a review's sessions `Review (reviewer 1 of 2)` and so on, with
`part 1 of 2` where the changed files are reviewed in parts; before that they
were `Review pass 1/2 shard 1/2`.

## Actual Azure DevOps comments

These are **real Azure DevOps browser captures** of the two comments that the
[adjustment recording](#adjust-findings-before-publishing) below posted, on a
dedicated test PR that changes one `fulfillment.py` file with three
deliberately seeded regressions.

### Inline comment with code context

[![Actual inline comment: in fulfillment.py the stock is deducted inside the loop that validates a batch; AZPR explains, as a high finding, that a failed batch leaves stock partially deducted, with evidence, a suggested fix and the disclosure line that names the review method.](assets/azure-inline-review.png)](assets/azure-inline-review.png)

### Complete PR summary

[![Actual PR summary: the disclosure line, a review note, one high, zero medium and one low finding, both findings with their source locations, and the reviewed source commit.](assets/azure-review-summary.png)](assets/azure-review-summary.png)

The review and publication ran on **2026-12-02 (Asia/Taipei)** with the
**AZPR 0.5.7** release candidate, **OpenCode CLI 2.4.2** and
`openai/gpt-6-luna` for every stage: two reviewers, the duplicate check, the
severity rating and comment planning. Before publication a person left one
finding out and lowered another to low, as the recording shows; the runtime
then posted one summary and one inline comment and read both back from Azure
DevOps. Model IDs identify the configured selection, not an independently
attested provider backend. The browser captures were taken the same day; no
review or publication was rerun to create them.

The images compose actual screenshot excerpts inside a presentation frame.
Author rows, timestamps, account and organization details, unrelated
navigation and action buttons are omitted; the inline image joins the file
header, the diff and the comment. Titles, background and spacing are added
outside those excerpts. The source code, line numbers, finding text, counts and
AI/model disclosures are preserved at the captures' original pixel resolution;
the page was zoomed out to 70% so that Azure DevOps laid it out as on a wide
screen. Raw captures and private evidence stay outside the public assets.

This synthetic test demonstrates the workflow and output format. It is not a
review-accuracy benchmark or a promise about another PR's findings, latency or
cost. See [validation and limitations](VALIDATION.md).

<details>
<summary>Read the pictured comments as text</summary>

Each block is a published comment body exactly as posted, in Azure DevOps
Markdown, read back through the Azure DevOps REST API; the hidden publication
markers are omitted. In the summary table, `&#96;` is an escaped backtick,
which Azure DevOps shows as `` ` ``. The disclosure line names the review
method (see [commenting](COMMENTING.md#the-disclosure-line)).

**Inline comment** at `fulfillment.py:24`:

```markdown
🔴 high: Failed batches can leave stock partially deducted

**📝 Summary**
When a later item in a batch is invalid or unavailable, earlier items have already been deducted, so the rejected batch still changes stock.

**🔎 Evidence**
The loop deducts stock at line 24 before validating the remaining items.

**💡 Suggested fix**
Validate every item before deducting any stock. Run `test_failed_later_item_preserves_entire_batch` with a later invalid item to cover this case.

---
AI-generated review; not human review or approval. Review method: findings checked by their reviewer against the source, no separate verification. Models: `openai/gpt-6-luna`
```

**PR summary**:

```markdown
🤖 AI-generated review; not human review or approval. Review method: findings checked by their reviewer against the source, no separate verification. Models: `openai/gpt-6-luna`

## PR Review Summary

**Review notes**

The refactor changes reservation batch handling and snapshot behavior; preserve the documented atomicity and isolation guarantees when updating these helpers.

high: 1 · medium: 0 · low: 1

| Severity | Summary | Location |
| --- | --- | --- |
| 🔴 high | F-1 — &#96;reserve()&#96; mutates stock while validating the batch, so a later invalid item leaves earlier deductions applied. | head:/fulfillment.py:22-24 |
| 🔵 low | F-3 — &#96;snapshot&#96; returns shallow copies that expose the live stock and batch structures instead of isolated snapshots. | head:/fulfillment.py:29 |

Reviewed source commit: `f23fd81310c0`
```

</details>

## The terminal panel

![Real OpenCode terminal recording: a review starts and a panel opens beside the conversation; each session's row says first that it is running, and a step at the panel's foot stops the run; two reviewers on each of two parts of the changed files, one of whose sessions runs again in a new one, and the severity rating finish; the panel shows the report rendered while the comment preview is planned, then the preview with a scroll bar at its edge and the next steps at its foot; the preview is scrolled with the wheel, by dragging the bar's thumb and by a click on its track, and the findings are shown as a list.](assets/terminal-panel-teaser.gif)

The 19-second teaser uses a **real OpenCode 2.4.2 session and real configured
model calls**; nothing was posted to Azure DevOps. The PR is a dedicated test
PR of 35 files: a snapshot of pydantic (MIT) as the base, the changes of the
next 20 upstream commits as the source, and two deliberately seeded
regressions. It demonstrates the workflow; it is not a benchmark of review
accuracy or a promise about the time or cost of another PR.

Recorded on **2026-12-04**, on Ubuntu 22.04 under WSL2, using
`openai/gpt-6-luna` for both reviewers, the severity rating and comment
planning. OpenCode's plugin manager had installed the plugin from public Git
commit [`89d6d5c`](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/commit/89d6d5c1fc2f5b25624071455fbf9364ec3b612a)
of the 0.5.8 release candidate; the settings were `afterReview: preview`,
`returnReport: receipt`, `outputLanguage: en` and no debug records. Model IDs
identify the configured selection, not an independently attested provider
backend.

The recording follows one conversation, to which `/pr-review <test-pr-url>`
was sent twice. The teaser shows the second review; the first one was stopped
from the panel, which the first picture below shows.

1. A first review starts and the panel opens by itself beside the
   conversation, which the review names after the PR. It lists four sessions,
   two reviewers on each of two parts of the changed files, each row beginning
   with `running`, and its foot offers **Stop this run…**. A click on that
   step asks first, with "No, let it run" first; "Yes, stop it" ends the run:
   within a second the panel shows `CANCELLED` and says that the four sessions
   were deleted and that the run ended with no report or preview to show.
2. The second review completes in 71 seconds. While it runs, the foot offers
   to stop it, and a row changes from `running` to `finished` once its session
   has answered. One reviewer session failed for a transient reason (the
   model's answer ended with an error) and ran again in a new session, listed
   as `attempt 2`, as the receipt says; the severity rating follows. The
   review reports one of the seeded regressions (medium, in
   `json_schema.py`).
3. The automatic preview is planned in a run of its own, which can be stopped
   as well. Meanwhile the panel shows the report rendered, names the session
   that holds it and says that five sessions were deleted when their run
   ended. The report is longer than the panel, so a scroll bar shows at the
   panel's edge. With `returnReport: receipt` the conversation shows the
   receipt, not the report.
4. The preview arrives 7 seconds later, with a summary and one inline comment,
   and takes the report's place. The foot now offers **Post 2 comments…** and
   **Adjust findings…**. Nothing is posted.
5. The preview is longer than the panel too. Four notches of the wheel over
   the text move it twelve rows, a drag of the bar's thumb to the end of its
   track shows the end of the preview, and a click on the track's first row
   jumps back to the top. The prompt keeps the keyboard throughout.
6. A click on **Adjust findings…** opens the findings as a list. It is left
   with Escape, and nothing is changed.

![Actual question before a stop: "Stop this run?", with "No, let it run" and the run's ID and command selected first, and "Yes, stop it" below; behind it the panel with four reviewer sessions running, each row beginning with its state.](assets/terminal-panel-stop.png)

![Actual review result in the panel: the comment run's status and sessions, the report with its summary table rendered and a scroll bar at the panel's edge, and the step that stops the run at the panel's foot, beside the receipt in the conversation.](assets/terminal-panel-report.png)

![Actual comment preview in the panel: the disclosure line, the review notes and the summary table, with a scroll bar at the panel's edge and "Post 2 comments…" and "Adjust findings…" at the panel's foot, beside the preview's receipt in the conversation.](assets/terminal-panel-preview.png)

These are faithful rendered frames from one terminal capture, **not Azure
DevOps browser screenshots**, and they show the whole terminal: nothing is
cropped. The commands were submitted through OpenCode's native command API to
the session shown in the attached TUI, so they appear as AZPR's notices and a
segment caption rather than as typed input; the clicks, the wheel, the drag
and the keys were sent to the terminal itself. The input box names the conversation's model, which
was set to the model the review used and never ran, and the status bar names
the directory the conversation was created in for the recording. The report
was not scrolled, since its scope section names the Azure DevOps organization;
the preview, which does not, was scrolled to its end and back. No session row
was opened, since a reviewer session names the organization too. The original private cast is unchanged.
The renderer draws block and box-drawing characters to the edges of their
cells, as a terminal does, so the scroll bar and the borders are unbroken.
Every other picture and video below that shows such characters was rendered
again with that change from its original cast for 0.5.8: only cells of those
characters changed.

## Adjust findings before publishing

![Real OpenCode terminal recording: a review and its preview with three findings; the findings as a list in the panel, where F-5 is left out and F-3 lowered to low; the new preview, which names both adjustments; posting asks first; the summary and the F-1 comment are read back from Azure DevOps as VERIFIED, and posting again finds both on the PR.](assets/adjust-findings-teaser.gif)

The 17-second teaser uses a **real OpenCode 2.4.2 session, real configured
model calls and real Azure DevOps publication** on the dedicated test PR of
the [Azure DevOps captures](#actual-azure-devops-comments) above: one
`fulfillment.py` file with three deliberately seeded regressions. It
demonstrates the workflow; it is not a benchmark of review accuracy or a
promise about the time or cost of another PR.

Recorded on **2026-12-02** with plugin commit
[`9e2c511`](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/commit/9e2c51198552387c8b7464e6275618f5903b9fe6)
of the 0.5.7 release candidate, and the models and settings of the panel
recording above. The recording follows one conversation:

1. `/pr-review <test-pr-url>` completes the review in 42 seconds: two
   reviewers, a duplicate check and the severity rating. It reports three
   findings, one for each seeded regression: F-1 as high, F-3 and F-5 as
   medium. The automatic preview, 12 seconds later, prepares a summary and
   three inline comments; nothing is posted.
2. **Adjust findings…** in the panel lists the findings. F-5 is left out and
   F-3 lowered to low; applying the list plans a new preview, which names
   both adjustments and lists F-3 in the summary only, as a low finding.
3. **Post 2 comments…** asks first, with a first row that posts nothing.
   Posting creates the summary and the F-1 comment, and both are read back
   from Azure DevOps as `VERIFIED`.
4. `/pr-comment --publish`, sent once more, reports `ALREADY_PRESENT=2`:
   nothing is posted twice. The two comments were kept; they are the ones in
   the captures above.

![Actual new preview after leaving F-5 out and lowering F-3 to low: the adjustments, the summary counts and the index with F-1 as high, with the panel's steps at its foot.](assets/adjust-preview.png)

![Actual publication receipt: F-3 is skipped as a low finding, and the summary and the F-1 comment are read back as VERIFIED.](assets/adjust-publication.png)

These are faithful rendered frames from one terminal capture, **not Azure
DevOps browser screenshots**, and they show the whole terminal: nothing is
cropped. The commands were submitted through OpenCode's native command API to
the session shown in the attached TUI, so they appear as AZPR's notices and
segment captions rather than as typed input; the clicks and the keys in the
panel were sent to the terminal itself. The original private cast is
unchanged.

## The setup dialogs

The [quickstart](QUICKSTART.md#3-set-azpr-up-opencodes-terminal-ui) shows a
first setup in OpenCode's terminal UI ([`setup-dialogs.gif`](assets/setup-dialogs.gif))
and the list of settings afterwards ([`setup-settings.png`](assets/setup-settings.png)).
Both were recorded on **2026-12-02** in a disposable OpenCode 2.4.2 profile on
Ubuntu 22.04 under WSL2, with the 0.5.7 release candidate installed by its
source installer (a working tree of `9bd03c3` or `a1f7ab8`; neither changed
setup), and rendered from one terminal capture with shortened waiting time.
Unlike the recordings above, they are not made against Azure DevOps: the
organization (`contoso`) and the token are test values, a stand-in on the same
machine answered the one request that checks the token, and the models listed
are entries of the recording's configuration; no model ran. The line above the
terminal and the line below it say so, and the terminal's status bar, which
names the recording's directory, is cropped.

## Earlier recording: review, preview and publication

[Watch the 73-second walkthrough (MP4)](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/download/v0.5.8/azpr-live-demo.mp4)

![Real OpenCode terminal recording: inspect an independently verified finding, preview its comment, and repeat publication without duplicate comments.](assets/live-review-teaser.gif)

The 12-second teaser and full walkthrough use a **real OpenCode 2.1.2 session,
real configured model calls, and real Azure DevOps publication**. The dedicated
test PR changes one `fulfillment.py` file with three deliberately seeded
regressions. It is a reproducible workflow demonstration, not a benchmark of
review accuracy or a promise about the time or cost of another PR.

Recorded on **2026-10-22**, on Ubuntu 22.04 under WSL2, using
`openai/gpt-6-luna` for the functional reviewer, risk reviewer, verifier, and
comment planner. The installed plugin matched all 27 runtime and prompt files
in commit [`f323aaa`](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/commit/f323aaab31e98da0ffed08a8f54fca94c7caf651),
the v0.1.0 release candidate. Model IDs identify the configured selection, not
an independently attested provider backend. The v0.2.0 release reuses this
recording unchanged; it demonstrates the manual workflow, not the new automatic
comment step.

The recording follows one conversation:

1. `/pr-check <test-pr-url>` confirms access and model readiness.
2. `/pr-review <test-pr-url>` runs two reviewers and an independent verifier.
   The verifier confirms three findings and merges the three duplicate
   candidates from the other reviewer.
3. `/pr-comment 268cc3f3` prepares a summary and three inline comments. The
   receipt explicitly says that nothing was posted.
4. `/pr-comment 268cc3f3 --publish` creates four comments. Each is read back
   from Azure DevOps and reported as `VERIFIED`.
5. Repeating the publication command reports `ALREADY_PRESENT=4`. A separate
   Azure REST read confirms the same four active threads, with no extra
   comments. The successful demonstration comments were retained when this
   recording was made.

Measured command durations were 64.95 seconds for review, 15.63 seconds for
preview, 1.52 seconds for publication, and 0.51 seconds for repeated publication.
The video includes reading pauses and cuts waiting and navigation time; its
length is **not** a latency measurement.

### Inspect the actual output

![Actual OpenCode review: the verifier confirms that a shallow snapshot shares nested state, with source location, evidence, counterevidence and a correction.](assets/live-review.png)

![Actual comment preview: the shallow-copy finding includes a summary, evidence, suggested fix and AI disclosure before publication.](assets/live-preview.png)

![Actual Azure DevOps REST read-back: four active threads and the unchanged published shallow-copy comment.](assets/live-azure-readback.png)

These are faithful rendered frames from terminal captures, **not Azure DevOps
browser screenshots**. Commands were submitted through OpenCode's native
command API to the same session shown in the attached TUI. The separate
read-back clip executes an actual Azure DevOps GET and displays the returned
comment; author details, deleted history and hidden publication markers are
omitted, while the comment wording stays unchanged. The TUI frames preserve
the displayed review text; only the bottom status/path row and its blank margin
are cropped to avoid exposing the local workspace path. The original private
cast is unchanged. Captions and the editing disclosure are outside the terminal
content. The teaser, the review and preview pictures and the video were
rendered again for 0.5.8 with the renderer they were made with and only the
change that draws block and box-drawing characters to the edges of their
cells; the read-back clip at the video's end and its picture hold no such
characters and are unchanged. The video attached to the v0.2.0 release is the
earlier rendering.

No credential, provider configuration, or private reasoning is included in the
published media. Raw recordings and connection files remain private. See the
[capture and editing guide](assets/RECORDING.md) to reproduce this process, and
[validation](VALIDATION.md) for the broader test evidence and limitations.

## Illustrative quick-review example

The example below is an **illustrative example / synthetic PR**, not an Azure
DevOps screenshot or an OpenCode session recording. A hand-written pagination
defect shows the comment format of a `/pr-quick` review as 0.4.x posted it.
No live model was called and no
Azure comment was published to make these illustrations; they are separate
from the real reviews above. In 0.5.0 the layout is the same; the finding ID
and the disclosure line differ, as [said below](#what-the-comments-look-like).

### A short walkthrough

The animation shows four steps, takes 21 seconds and plays twice. Its pacing is
for reading; it does not measure review latency. Prefer no animation? Use the
[static walkthrough](assets/walkthrough.svg) or the text below.

![Illustrative example / synthetic PR: check setup, run a quick review, preview comments, and optionally publish.](assets/quick-review-demo.gif)

1. **Check setup and PR access:** run `/pr-check <azure-pr-url>`, replacing the
   placeholder with a real PR you are authorized to review. The command checks
   PR, source and discussion access, plus plugin configuration and model
   readiness. Resolve errors and inspect warnings. This deterministic check
   does not call a review model.
2. **Review:** run `/pr-quick <azure-pr-url>` for the same PR in your OpenCode
   conversation.
   Wait for completion, then inspect findings and coverage gaps. `/pr-quick`
   runs the same review as `/pr-review` with the models listed for it,
   usually one pass. Findings are `REPORTED`, and verification is `none`: no
   stage re-checks a finding after its reviewer. A session can make multiple
   model requests.
3. **Preview:** run `/pr-comment` in the same conversation. A model plans the
   inline comments and summary; the preview does not write to Azure. Read the
   proposed text and skips before deciding whether to publish.
4. **Publish only when ready:** `/pr-comment --publish` uses the saved preview.
   The runtime rechecks the PR, skips existing markers and writes the comments.
   Inspect the publication receipt for results. This optional step writes to
   Azure; it was not executed for this demo.

The example is one small PR and one finding, not a promise about the number of
sessions, requests, findings or cost for your PR. See [Commenting](COMMENTING.md)
for publication details, retries, markers and their limits.

### What the comments look like

![Illustrative Azure DevOps-style layout: a medium pagination finding with Summary, Evidence and Suggested fix, followed by a PR summary index. Both show that quick review was not independently verified.](assets/review-example.svg)

The illustration was generated with the 0.4.6 source and shows a quick review
of that version: the finding ID `Q-1` and the disclosure line `Review method:
quick review, not independently verified`. In 0.5.0 the ID is `F-1` and the
line reads `Review method: findings checked by their reviewer against the
source, no separate verification`.

The layout, colors and spacing are illustrative. The comment text and summary
index come from the project's comment-plan validator and renderer, supplied
with a hand-written fixture. `example/model`, the repository, PR, code and
finding are synthetic. The illustration simplifies formatting; read the
[exact generated comment bodies](assets/example-comments.md) for accessible
Markdown, including the disclosure and headings. Hidden publication markers
are omitted from that document.

The example code passes the page size as `Array.slice`'s end index. For page
size 2 and offset 1, both the start and end are 2, yielding an empty array.
The suggested change is `items.slice(start, start + size)`. This is a teaching
example, not evidence of review accuracy. [Validation](VALIDATION.md) records
actual tests and distinguishes simulated services from live runs.

### Reproduce these illustrations

The generator checks for the disclosure line of 0.4.x, so it reproduces these
illustrations from a checkout of tag `v0.4.6`. Run on the 0.5.0 source it
stops at that check, before it writes anything. From the root of that
checkout, with Node.js 22.12 or later:

```sh
node docs/assets/generate-demo.mjs
```

This uses only Node.js and the existing source modules. It validates the
synthetic plan, assembles the real comment text and regenerates
`review-example.svg`, `walkthrough.svg` and `example-comments.md`. It makes no
network requests, starts no model session and needs no credentials.

Regenerating the optional GIF also needs existing installations of
[Sharp](https://sharp.pixelplumbing.com/) for SVG rendering and
[Pillow](https://pillow.readthedocs.io/) for GIF encoding. These are documentation
tools, not plugin dependencies. With Sharp resolvable by Node and Pillow
available in Python:

```sh
node docs/assets/generate-demo.mjs --frames
python3 docs/assets/generate-demo-gif.py
```

For a separately installed Sharp package, set `AZPR_DEMO_SHARP` to its absolute
package directory when running the first command. Intermediate PNGs go only to
`.local/project-launch-demo-assets/`; they must not be committed. The checked-in
SVG, GIF and Markdown files can be viewed without these optional tools.
